// Secondary Router / Extender (المقوي) Multi-Protocol Client & Topology Analyzer
// Supports:
// 1. Automatic Layer-2 Bridge / AP Mode detection (identifying all devices connected via the secondary router port)
// 2. Direct management & filter sync if the secondary router has a reachable LAN IP across:
//    - Huawei HiLink SCRAM-SHA256 (H122-373 / H112-372 / H112-370 newer FW)
//    - Huawei HiLink Legacy SHA256-Base64 (H112-370 STC / B818 / B535 / B315)
//    - Huawei EMUI / HarmonyOS JSON API (AX3 / WS5200 / Mesh)

const crypto = require('crypto');
const { buildIpFilterItemXml } = require('./packetEnforcer');

function getTag(xml, tag) {
  const m = String(xml).match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`, 'i'));
  return m ? m[1].trim() : '';
}

function escapeXml(str = '') {
  return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

class SecondaryRouterClient {
  constructor(store) {
    this.store = store;
    this.cookie = '';
    this.tokens = [];
    this.detectedProtocol = null; // 'hilink-scram' | 'hilink-sha256' | 'harmony-json'
    this.lastStatus = null;
  }

  get cfg() {
    return this.store.data.secondaryRouter || { enabled: false, mode: 'bridge', host: 'http://192.168.8.2', username: 'admin', password: '' };
  }

  get baseUrl() {
    const raw = String(this.cfg.host || 'http://192.168.8.2').trim();
    const withProto = /^https?:\/\//i.test(raw) ? raw : `http://${raw}`;
    return withProto.replace(/\/+$/, '');
  }

  // Analyzes primary router's HostInfo to identify devices connected through the secondary extender router
  summarizeTopology(devices = []) {
    // On user's setup: Primary PC is on Gigabit LAN (1000 Mbps), while the Secondary Router (المقوي) connects via Fast Ethernet (100 Mbps) bridging wireless devices!
    const extenderDevices = devices.filter((d) => d.active && d.interfaceType === 'Ethernet' && d.ethernetSpeed && Number(d.ethernetSpeed) <= 100);
    const primaryDirectDevices = devices.filter((d) => d.active && !extenderDevices.includes(d));

    return {
      mode: this.cfg.enabled && this.lastStatus?.reachable ? 'direct-synced' : 'bridge-governed',
      extenderActiveCount: extenderDevices.length,
      primaryDirectCount: primaryDirectDevices.length,
      extenderPortSpeedMbps: extenderDevices.length ? 100 : null,
      allGovernedByPrimaryFirewall: true,
      secondaryDirectStatus: this.lastStatus
    };
  }

  _captureHeaders(res) {
    const setCookies = res.headers.getSetCookie ? res.headers.getSetCookie() : (res.headers.get('set-cookie') ? [res.headers.get('set-cookie')] : []);
    for (const c of setCookies) {
      const kv = c.split(';')[0].trim();
      if (kv.startsWith('SessionID=')) this.cookie = kv;
    }
    const t1 = res.headers.get('__requestverificationtokenone');
    const t = res.headers.get('__requestverificationtoken');
    if (t1) this.tokens = [t1.trim()];
    else if (t) this.tokens = t.split('#').map((s) => s.trim()).filter(Boolean);
  }

  async connectAndProbe() {
    if (!this.cfg.enabled || !this.cfg.host) {
      this.lastStatus = { enabled: false, reachable: false };
      return this.lastStatus;
    }

    if (this.baseUrl === (this.store.data.router.host || 'http://192.168.8.1').replace(/\/+$/, '')) {
      throw new Error('عنوان الراوتر الثاني يجب أن يختلف عن عنوان الراوتر الأساسي (192.168.8.1)');
    }

    try {
      // Check Huawei HiLink XML (/api/webserver/SesTokInfo) vs HarmonyOS JSON (/api/system/deviceinfo)
      const sesRes = await fetch(`${this.baseUrl}/api/webserver/SesTokInfo`, { signal: AbortSignal.timeout(3500) }).catch(() => null);
      if (sesRes && sesRes.ok) {
        const xml = await sesRes.text();
        if (xml.includes('<SesInfo>')) {
          return await this._loginHiLink(xml);
        }
      }

      const devInfoRes = await fetch(`${this.baseUrl}/api/system/deviceinfo`, { signal: AbortSignal.timeout(3500) }).catch(() => null);
      if (devInfoRes && devInfoRes.ok) {
        const info = await devInfoRes.json().catch(() => null);
        if (info && info.DeviceName) {
          this.detectedProtocol = 'harmony-json';
          this.lastStatus = {
            enabled: true,
            reachable: true,
            protocol: 'Huawei HarmonyOS / EMUI Router',
            deviceName: info.DeviceName,
            serial: info.SerialNumber || '',
            syncedAt: Date.now()
          };
          return this.lastStatus;
        }
      }

      this.lastStatus = {
        enabled: true,
        reachable: false,
        error: 'لم يتم العثور على واجهة راوتر على هذا العنوان؛ الراوتر المقوي يعمل حالياً كجسر شفاف (Bridge) وتخضع جميع أجهزته تلقائياً لفلتر الراوتر الأساسي.'
      };
      return this.lastStatus;
    } catch (err) {
      this.lastStatus = { enabled: true, reachable: false, error: err.message };
      return this.lastStatus;
    }
  }

  async _loginHiLink(sesXml) {
    const ses = getTag(sesXml, 'SesInfo');
    const tok1 = getTag(sesXml, 'TokInfo');
    this.cookie = ses.includes('=') ? ses : `SessionID=${ses}`;
    this.tokens = [tok1];

    const stateRes = await fetch(`${this.baseUrl}/api/user/state-login`, {
      headers: { Cookie: this.cookie },
      signal: AbortSignal.timeout(4000)
    });
    this._captureHeaders(stateRes);
    const stateXml = await stateRes.text();

    const username = this.cfg.username || 'admin';
    const password = this.cfg.password || this.store.data.router.password || '';

    // Try SCRAM first if supported, else password_type=4 SHA256-Base64 (used on H112-370 / B818 / B535!)
    const firstNonce = crypto.randomBytes(32).toString('hex');
    const chTok = this.tokens.shift() || tok1;
    const chRes = await fetch(`${this.baseUrl}/api/user/challenge_login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
        __RequestVerificationToken: chTok,
        Cookie: this.cookie
      },
      body: `<?xml version="1.0" encoding="UTF-8"?><request><username>${escapeXml(username)}</username><firstnonce>${firstNonce}</firstnonce><mode>1</mode></request>`,
      signal: AbortSignal.timeout(5000)
    });
    this._captureHeaders(chRes);
    const chXml = await chRes.text();

    if (chXml.includes('<salt>')) {
      this.detectedProtocol = 'hilink-scram';
      const salt = Buffer.from(getTag(chXml, 'salt'), 'hex');
      const iter = parseInt(getTag(chXml, 'iterations'), 10) || 1000;
      const serverNonce = getTag(chXml, 'servernonce');
      const authMsg = `${firstNonce},${serverNonce},${serverNonce}`;
      const saltedPwd = crypto.pbkdf2Sync(password, salt, iter, 32, 'sha256');
      const clientKey = crypto.createHmac('sha256', 'Client Key').update(saltedPwd).digest();
      const storedKey = crypto.createHash('sha256').update(clientKey).digest();
      const signature = crypto.createHmac('sha256', authMsg).update(storedKey).digest();
      const proof = Buffer.alloc(clientKey.length);
      for (let i = 0; i < clientKey.length; i++) proof[i] = clientKey[i] ^ signature[i];

      const authRes = await fetch(`${this.baseUrl}/api/user/authentication_login`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
          __RequestVerificationToken: this.tokens.shift() || tok1,
          Cookie: this.cookie
        },
        body: `<?xml version="1.0" encoding="UTF-8"?><request><clientproof>${proof.toString('hex')}</clientproof><finalnonce>${serverNonce}</finalnonce></request>`,
        signal: AbortSignal.timeout(5000)
      });
      this._captureHeaders(authRes);
    } else if (getTag(stateXml, 'password_type') === '4') {
      this.detectedProtocol = 'hilink-sha256';
      const rTok = await (await fetch(`${this.baseUrl}/api/webserver/SesTokInfo`, { headers: { Cookie: this.cookie } })).text();
      const freshTok = getTag(rTok, 'TokInfo');
      const pwdShaHex = crypto.createHash('sha256').update(password).digest('hex');
      const pwdB64 = Buffer.from(pwdShaHex).toString('base64');
      const finalHashHex = crypto.createHash('sha256').update(username + pwdB64 + freshTok).digest('hex');
      const finalB64 = Buffer.from(finalHashHex).toString('base64');

      const loginRes = await fetch(`${this.baseUrl}/api/user/login`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
          __RequestVerificationToken: freshTok,
          Cookie: this.cookie
        },
        body: `<?xml version="1.0" encoding="UTF-8"?><request><Username>${escapeXml(username)}</Username><Password>${finalB64}</Password><password_type>4</password_type></request>`,
        signal: AbortSignal.timeout(5000)
      });
      this._captureHeaders(loginRes);
    }

    const infoRes = await fetch(`${this.baseUrl}/api/device/information`, {
      headers: { Cookie: this.cookie },
      signal: AbortSignal.timeout(4000)
    });
    this._captureHeaders(infoRes);
    const infoXml = await infoRes.text();

    this.lastStatus = {
      enabled: true,
      reachable: true,
      protocol: this.detectedProtocol === 'hilink-sha256' ? 'Huawei HiLink SHA256' : 'Huawei HiLink SCRAM',
      deviceName: getTag(infoXml, 'DeviceName') || 'Huawei Secondary Router',
      software: getTag(infoXml, 'SoftwareVersion') || '',
      syncedAt: Date.now()
    };
    return this.lastStatus;
  }

  async _postHiLink(endpoint, xmlBody) {
    if (!this.cfg.enabled || !this.lastStatus?.reachable || !this.detectedProtocol?.startsWith('hilink')) return false;
    const sesTxt = await (await fetch(`${this.baseUrl}/api/webserver/SesTokInfo`, { headers: { Cookie: this.cookie } })).text();
    const tok = this.tokens.shift() || getTag(sesTxt, 'TokInfo');
    const res = await fetch(`${this.baseUrl}${endpoint}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
        __RequestVerificationToken: tok,
        Cookie: this.cookie
      },
      body: xmlBody,
      signal: AbortSignal.timeout(6000)
    });
    this._captureHeaders(res);
    return res.ok;
  }

  async syncPacketFilters(entries = []) {
    if (!this.cfg.enabled || !this.lastStatus?.reachable) return false;
    const xmlItems = entries.slice(0, 16).map(buildIpFilterItemXml).join('');
    return this._postHiLink('/api/security/lan-ip-filter', `<?xml version="1.0" encoding="UTF-8"?><request><IPFilters>${xmlItems}</IPFilters></request>`);
  }

  async syncMacBlock(mac, blocked) {
    if (!this.cfg.enabled || !this.lastStatus?.reachable) return false;
    const curRes = await fetch(`${this.baseUrl}/api/security/mac-filter`, { headers: { Cookie: this.cookie } });
    const curXml = await curRes.text();
    const cleanMac = mac.toUpperCase();
    const items = [...String(curXml).matchAll(/<macfilter>([\s\S]*?)<\/macfilter>/gi)]
      .map((m) => ({ value: getTag(m[1], 'value').toUpperCase(), status: '1' }))
      .filter((x) => x.value && x.value !== cleanMac);
    if (blocked) items.push({ value: cleanMac, status: '1' });
    const itemsXml = items.map((it) => `<macfilter><value>${escapeXml(it.value)}</value><status>1</status></macfilter>`).join('');
    return this._postHiLink('/api/security/mac-filter', `<?xml version="1.0" encoding="UTF-8"?><request><policy>2</policy><macfilters>${itemsXml}</macfilters></request>`);
  }
}

module.exports = { SecondaryRouterClient };

