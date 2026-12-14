const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { DATA_DIR } = require('./store');

const SESSION_CACHE_PATH = path.join(DATA_DIR, 'router-session.json');

const BAND_CATALOG = [
  { band: 1, hex: 0x1n, label: 'Band 1 — 2100 MHz FDD', note: 'التردد الأساسي الأفضل لحمل الجيل الخامس في برجك (+26 dB SINR)', supports5g: true },
  { band: 3, hex: 0x4n, label: 'Band 3 — 1800 MHz FDD', note: 'يربط الجيل الخامس بتردد 3850 MHz (مناسب قرب النافذة فقط)', supports5g: true },
  { band: 5, hex: 0x10n, label: 'Band 5 — 850 MHz FDD', note: 'تردد تغطية بعيدة المدى', supports5g: false },
  { band: 7, hex: 0x40n, label: 'Band 7 — 2600 MHz FDD', note: 'تردد سعة إضافي للدمج الرباعي', supports5g: true },
  { band: 8, hex: 0x80n, label: 'Band 8 — 900 MHz FDD', note: 'تردد تغطية داخلية', supports5g: false },
  { band: 20, hex: 0x80000n, label: 'Band 20 — 800 MHz FDD', note: 'تردد اختراق الجدران', supports5g: false },
  { band: 28, hex: 0x8000000n, label: 'Band 28 — 700 MHz FDD', note: 'غير موصى به: لا يحمل 5G في برجك ويسحب الاتصال للـ 4G', supports5g: false },
  { band: 38, hex: 0x2000000000n, label: 'Band 38 — 2600 MHz TDD', note: 'تردد رباعي TDD لا يحمل 5G NSA', supports5g: false },
  { band: 40, hex: 0x8000000000n, label: 'Band 40 — 2300 MHz TDD', note: 'محظور: تشويش مرتفع (-4 dB) ويفصل الجيل الخامس فوراً', supports5g: false },
  { band: 41, hex: 0x10000000000n, label: 'Band 41 — 2500 MHz TDD', note: 'تردد TDD إضافي', supports5g: false }
];

const ROUTER_ERROR_LABELS = {
  '9003': 'صيغة البيانات المرسلة لا تتطابق مع قيود الراوتر',
  '100002': 'هذه الوظيفة غير مدعومة في إصدار الراوتر الحالي',
  '100003': 'انتهت جلسة الراوتر وجرت إعادة المصادقة',
  '100004': 'الراوتر مشغول بتنفيذ عملية سابقة، حاول بعد ثوانٍ',
  '100005': 'خطأ في تنسيق بيانات الطلب المرسل للراوتر',
  '108005': 'تم تجاوز عدد جلسات الدخول للراوتر مؤقتاً، انتظر دقيقة',
  '108006': 'كلمة مرور الراوتر غير صحيحة',
  '125002': 'انتهت صلاحية رمز الحماية للراوتر، أعد المحاولة',
  '125003': 'انتهت صلاحية رمز الجلسة، أعد المحاولة'
};

function decodeHtmlEntities(str = '') {
  return String(str)
    .replace(/&#x2F;/gi, '/')
    .replace(/&#40;/g, '(')
    .replace(/&#41;/g, ')')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/>/g, '>')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

function escapeXml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function getTag(xml, tag) {
  const m = String(xml).match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`, 'i'));
  return m ? decodeHtmlEntities(m[1].trim()) : '';
}

function parseNum(val) {
  if (val === undefined || val === null || val === '') return null;
  const m = String(val).match(/-?\d+(\.\d+)?/);
  return m ? parseFloat(m[0]) : null;
}

function hexToBase64Url(hex) {
  const clean = hex.length % 2 === 1 ? '0' + hex : hex;
  return Buffer.from(clean, 'hex').toString('base64url');
}

function decodeBandMask(hexStr) {
  try {
    const clean = (hexStr || '0').trim();
    const isDefaultAll = clean.toLowerCase() === '7e2880800d5' || clean.toLowerCase() === '7fffffffffffffff';
    const mask = BigInt('0x' + clean);
    if (isDefaultAll) {
      return {
        isDefaultAll: true,
        bands: BAND_CATALOG.filter((b) => (mask & b.hex) !== 0n).map((b) => b.band)
      };
    }
    const bands = [];
    for (let i = 1; i <= 64; i++) {
      if ((mask & (1n << BigInt(i - 1))) !== 0n) bands.push(i);
    }
    return { isDefaultAll: false, bands };
  } catch {
    return { isDefaultAll: false, bands: [] };
  }
}

class HuaweiClient {
  constructor(store) {
    this.store = store;
    this.sessionCookie = '';
    this.tokens = [];
    this.loggedInAt = 0;
    this.loginPromise = null;
    this.lastTelemetry = null;
    this._writeQueue = Promise.resolve();
    this.activeWrites = 0;
    this.rsaPubCache = null;
    this._loadPersistedSession();
  }

  isBusyWriting() {
    return this.activeWrites > 0;
  }

  _enqueueWrite(fn) {
    this.activeWrites += 1;
    const next = this._writeQueue.then(fn, fn);
    this._writeQueue = next.catch(() => {});
    return next.finally(() => {
      this.activeWrites = Math.max(0, this.activeWrites - 1);
    });
  }

  _loadPersistedSession() {
    try {
      if (fs.existsSync(SESSION_CACHE_PATH)) {
        const s = JSON.parse(fs.readFileSync(SESSION_CACHE_PATH, 'utf8'));
        if (s.cookie && Date.now() - (s.at || 0) < 240000) {
          this.sessionCookie = s.cookie;
          this.tokens = Array.isArray(s.tokens) ? s.tokens : [];
          this.loggedInAt = s.at;
        }
      }
    } catch {}
  }

  _savePersistedSession() {
    try {
      if (!this.sessionCookie) return;
      fs.writeFileSync(
        SESSION_CACHE_PATH,
        JSON.stringify({ cookie: this.sessionCookie, tokens: this.tokens.slice(0, 2), at: Date.now() }),
        'utf8'
      );
    } catch {}
  }

  get baseUrl() {
    return (this.store.data.router.host || 'http://192.168.8.1').replace(/\/+$/, '');
  }

  _captureHeaders(res) {
    const setCookies = res.headers.getSetCookie
      ? res.headers.getSetCookie()
      : res.headers.get('set-cookie')
        ? [res.headers.get('set-cookie')]
        : [];
    for (const c of setCookies) {
      const kv = c.split(';')[0].trim();
      if (kv.startsWith('SessionID=')) this.sessionCookie = kv;
    }
    const tOne = res.headers.get('__requestverificationtokenone');
    const tTwo = res.headers.get('__requestverificationtokentwo');
    const tStd = res.headers.get('__requestverificationtoken');
    if (tOne) {
      this.tokens = [tOne.trim()];
      if (tTwo) this.tokens.push(tTwo.trim());
    } else if (tStd) {
      const parts = tStd.split('#').map((s) => s.trim()).filter(Boolean);
      if (parts.length) this.tokens = parts;
    }
  }

  async _nextToken(forceFresh = false) {
    if (!forceFresh && this.tokens.length > 0) return this.tokens.shift();
    const r = await fetch(`${this.baseUrl}/api/webserver/SesTokInfo`, {
      headers: this.sessionCookie ? { Cookie: this.sessionCookie } : {},
      signal: AbortSignal.timeout(5500)
    });
    this._captureHeaders(r);
    const xml = await r.text();
    const tok = getTag(xml, 'TokInfo');
    const ses = getTag(xml, 'SesInfo');
    if (!this.sessionCookie && ses) {
      this.sessionCookie = ses.includes('=') ? ses : `SessionID=${ses}`;
    }
    return tok;
  }

  async login(force = false) {
    if (!force && this.sessionCookie && Date.now() - this.loggedInAt < 260000) {
      return true;
    }
    if (this.loginPromise) return this.loginPromise;

    this.loginPromise = (async () => {
      try {
        this.sessionCookie = '';
        this.tokens = [];
        const r1 = await fetch(`${this.baseUrl}/api/webserver/SesTokInfo`, {
          signal: AbortSignal.timeout(5500)
        });
        this._captureHeaders(r1);
        const xml1 = await r1.text();
        const ses = getTag(xml1, 'SesInfo');
        const tok1 = getTag(xml1, 'TokInfo');
        this.sessionCookie = ses.includes('=') ? ses : `SessionID=${ses}`;

        const username = this.store.data.router.username || 'admin';
        const password = this.store.data.router.password || '';
        const firstNonce = crypto.randomBytes(32).toString('hex');

        const chRes = await fetch(`${this.baseUrl}/api/user/challenge_login`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
            __RequestVerificationToken: tok1,
            Cookie: this.sessionCookie
          },
          body: `<?xml version="1.0" encoding="UTF-8"?><request><username>${escapeXml(username)}</username><firstnonce>${firstNonce}</firstnonce><mode>1</mode></request>`,
          signal: AbortSignal.timeout(6500)
        });
        this._captureHeaders(chRes);
        const chXml = await chRes.text();
        const errCode = getTag(chXml, 'code');
        if (errCode) throw new Error(ROUTER_ERROR_LABELS[errCode] || `تعذر بدء المصادقة مع الراوتر (رمز ${errCode})`);

        const salt = Buffer.from(getTag(chXml, 'salt'), 'hex');
        const iterations = parseInt(getTag(chXml, 'iterations'), 10) || 1000;
        const serverNonce = getTag(chXml, 'servernonce');
        const authMsg = `${firstNonce},${serverNonce},${serverNonce}`;

        const saltedPwd = crypto.pbkdf2Sync(password, salt, iterations, 32, 'sha256');
        const clientKey = crypto.createHmac('sha256', 'Client Key').update(saltedPwd).digest();
        const storedKey = crypto.createHash('sha256').update(clientKey).digest();
        const signature = crypto.createHmac('sha256', authMsg).update(storedKey).digest();
        const clientProof = Buffer.alloc(clientKey.length);
        for (let i = 0; i < clientKey.length; i++) {
          clientProof[i] = clientKey[i] ^ signature[i];
        }

        const tok2 = await this._nextToken();
        const authRes = await fetch(`${this.baseUrl}/api/user/authentication_login`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
            __RequestVerificationToken: tok2,
            Cookie: this.sessionCookie
          },
          body: `<?xml version="1.0" encoding="UTF-8"?><request><clientproof>${clientProof.toString('hex')}</clientproof><finalnonce>${serverNonce}</finalnonce></request>`,
          signal: AbortSignal.timeout(6500)
        });
        this._captureHeaders(authRes);
        const authXml = await authRes.text();
        const authErr = getTag(authXml, 'code');
        if (authErr && authErr !== '108003') {
          throw new Error(ROUTER_ERROR_LABELS[authErr] || `فشلت مصادقة الراوتر (رمز ${authErr})`);
        }
        this.loggedInAt = Date.now();
        this.rsaPubCache = null;
        this._savePersistedSession();
        return true;
      } finally {
        this.loginPromise = null;
      }
    })();

    return this.loginPromise;
  }

  async get(endpoint, retry = true) {
    await this.login(false);
    const res = await fetch(`${this.baseUrl}${endpoint}`, {
      headers: { Cookie: this.sessionCookie },
      signal: AbortSignal.timeout(7000)
    });
    this._captureHeaders(res);
    const text = await res.text();
    if (retry && /<code>(100003|125002|125003)<\/code>/.test(text)) {
      await this.login(true);
      return this.get(endpoint, false);
    }
    this.loggedInAt = Date.now();
    this._savePersistedSession();
    return text;
  }

  // Serialized, auto-retrying POST to eliminate CSRF race conditions & 100004/125003 red error toasts!
  async postXml(endpoint, xmlBody, retriesLeft = 2, extraHeaders = {}) {
    return this._enqueueWrite(async () => {
      for (let attempt = 0; attempt <= retriesLeft; attempt++) {
        try {
          await this.login(false);
          const token = await this._nextToken(attempt > 0);
          const res = await fetch(`${this.baseUrl}${endpoint}`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
              __RequestVerificationToken: token,
              Cookie: this.sessionCookie,
              ...extraHeaders
            },
            body: xmlBody,
            signal: AbortSignal.timeout(10000)
          });
          this._captureHeaders(res);
          const text = await res.text();
          const err = getTag(text, 'code');
          if (err) {
            if (attempt < retriesLeft && ['100003', '125002', '125003'].includes(err)) {
              await this.login(true);
              continue;
            }
            if (attempt < retriesLeft && err === '100004') {
              await new Promise((r) => setTimeout(r, 650));
              continue;
            }
            const label = ROUTER_ERROR_LABELS[err] || `رفض الراوتر العملية (رمز ${err})`;
            throw new Error(label);
          }
          this.loggedInAt = Date.now();
          this._savePersistedSession();
          return text;
        } catch (e) {
          const isTimeout = e && (e.name === 'TimeoutError' || e.name === 'AbortError' || String(e.message).includes('fetch'));
          if (isTimeout && attempt < retriesLeft) {
            await new Promise((r) => setTimeout(r, 500));
            continue;
          }
          throw e;
        }
      }
    });
  }

  async _getRsaPublicKey() {
    if (this.rsaPubCache && Date.now() - this.rsaPubCache.at < 180000) {
      return this.rsaPubCache;
    }
    const [stateXml, pubXml] = await Promise.all([
      this.get('/api/user/state-login'),
      this.get('/api/webserver/publickey')
    ]);
    const nHex = getTag(pubXml, 'encpubkeyn');
    const eHex = getTag(pubXml, 'encpubkeye') || '010001';
    const oaep = getTag(stateXml, 'rsapadingtype') === '1';
    if (!nHex) throw new Error('تعذر جلب مفتاح التشفير العام من الراوتر');
    const keyObj = crypto.createPublicKey({
      key: { kty: 'RSA', n: hexToBase64Url(nHex), e: hexToBase64Url(eHex) },
      format: 'jwk'
    });
    this.rsaPubCache = { keyObj, oaep, modHexLen: nHex.length, at: Date.now() };
    return this.rsaPubCache;
  }

  async rsaEncrypt(plainStr) {
    const { keyObj, oaep, modHexLen } = await this._getRsaPublicKey();
    const b64 = Buffer.from(plainStr, 'utf8').toString('base64');
    const chunkSize = oaep ? 214 : 245;
    let outHex = '';
    for (let offset = 0; offset < b64.length; offset += chunkSize) {
      const sliceBuf = Buffer.from(b64.slice(offset, offset + chunkSize), 'utf8');
      const encrypted = crypto.publicEncrypt(
        oaep
          ? { key: keyObj, padding: crypto.constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha1' }
          : { key: keyObj, padding: crypto.constants.RSA_PKCS1_PADDING },
        sliceBuf
      );
      outHex += encrypted.toString('hex').padStart(modHexLen, '0');
    }
    return outHex;
  }

  async postEncryptedXml(endpoint, xmlBody) {
    const encHex = await this.rsaEncrypt(xmlBody);
    return this.postXml(endpoint, encHex, 2, {
      'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8;enc'
    });
  }

  // Ensures active WAN APN profile uses IPv4-Only (<iptype>0</iptype>) so Huawei stops advertising fe80::1 IPv6 RDNSS to phones!
  async ensureApnIpv4Only(enable = true) {
    try {
      const profXml = await this.get('/api/dialup/profiles');
      const curIdx = getTag(profXml, 'CurrentProfile') || '1';
      const profiles = [...String(profXml).matchAll(/<Profile>([\s\S]*?)<\/Profile>/gi)].map((m) => ({
        index: getTag(m[1], 'Index'),
        name: getTag(m[1], 'Name'),
        apn: getTag(m[1], 'ApnName'),
        dialupNum: getTag(m[1], 'DialupNum') || '*99#',
        authMode: getTag(m[1], 'AuthMode') || '0',
        iptype: getTag(m[1], 'iptype')
      }));

      const current = profiles.find((p) => p.index === curIdx) || profiles[0];
      if (!current) return false;

      if (!enable) {
        if (current.iptype === '0' && curIdx !== '1') {
          await this.postEncryptedXml('/api/dialup/profiles', '<?xml version="1.0" encoding="UTF-8"?><request><Delete>0</Delete><SetDefault>1</SetDefault><Modify>0</Modify></request>');
        }
        return true;
      }

      if (current.iptype === '0') return true;

      const existingV4 = profiles.find((p) => p.iptype === '0' && p.apn.toLowerCase() === (current.apn || 'jawalnet.com.sa').toLowerCase());
      if (existingV4) {
        await this.postEncryptedXml(
          '/api/dialup/profiles',
          `<?xml version="1.0" encoding="UTF-8"?><request><Delete>0</Delete><SetDefault>${escapeXml(existingV4.index)}</SetDefault><Modify>0</Modify></request>`
        );
      } else {
        const targetApn = current.apn || 'JAWALNET.COM.SA';
        const createXml =
          `<?xml version="1.0" encoding="UTF-8"?><request>` +
          `<Delete>0</Delete><SetDefault>0</SetDefault><Modify>1</Modify>` +
          `<Profile><Index></Index><IsValid>1</IsValid><Name>SHBAKH-IPv4</Name>` +
          `<ApnIsStatic>1</ApnIsStatic><ApnName>${escapeXml(targetApn)}</ApnName>` +
          `<DialupNum>*99#</DialupNum><Username></Username><Password></Password>` +
          `<AuthMode>0</AuthMode><IpIsStatic></IpIsStatic><IpAddress></IpAddress>` +
          `<DnsIsStatic>0</DnsIsStatic><PrimaryDns></PrimaryDns><SecondaryDns></SecondaryDns>` +
          `<ReadOnly>0</ReadOnly><iptype>0</iptype></Profile></request>`;
        await this.postEncryptedXml('/api/dialup/profiles', createXml);

        const afterCreate = await this.get('/api/dialup/profiles');
        const created = [...String(afterCreate).matchAll(/<Profile>([\s\S]*?)<\/Profile>/gi)]
          .map((m) => ({ index: getTag(m[1], 'Index'), name: getTag(m[1], 'Name') }))
          .find((p) => p.name === 'SHBAKH-IPv4');
        if (created && created.index) {
          await this.postEncryptedXml(
            '/api/dialup/profiles',
            `<?xml version="1.0" encoding="UTF-8"?><request><Delete>0</Delete><SetDefault>${escapeXml(created.index)}</SetDefault><Modify>0</Modify></request>`
          );
        }
      }

      // Verify carrier connects within 16s; if not, immediately restore previous profile!
      const deadline = Date.now() + 16000;
      let ok = false;
      while (Date.now() < deadline) {
        await new Promise((r) => setTimeout(r, 1500));
        const st = await this.get('/api/monitoring/status').catch(() => '');
        if (getTag(st, 'ConnectionStatus') === '901') {
          ok = true;
          break;
        }
      }
      if (!ok) {
        await this.postEncryptedXml(
          '/api/dialup/profiles',
          `<?xml version="1.0" encoding="UTF-8"?><request><Delete>0</Delete><SetDefault>${escapeXml(curIdx)}</SetDefault><Modify>0</Modify></request>`
        ).catch(() => {});
        return false;
      }
      return true;
    } catch {
      return false;
    }
  }

  // Safely restores router DHCP DNS to 192.168.8.1 when PC app exits so phones never lose DNS while PC is off!
  async restoreDhcpDefaultDns() {
    try {
      const dXml = await this.get('/api/dhcp/settings');
      if (getTag(dXml, 'DnsStatus') === '0') {
        await this.updateSecuritySetting('dhcpDns', { useCustomDns: false, leaseTime: '86400' });
      }
      return true;
    } catch {
      return false;
    }
  }

  async getFullTelemetry() {
    const [statusXml, signalXml, infoXml, trafficXml, monthXml, netModeXml, dataSwitchXml, startDateXml] = await Promise.all([
      this.get('/api/monitoring/status'),
      this.get('/api/device/signal'),
      this.get('/api/device/information'),
      this.get('/api/monitoring/traffic-statistics'),
      this.get('/api/monitoring/month_statistics'),
      this.get('/api/net/net-mode'),
      this.get('/api/dialup/mobile-dataswitch'),
      this.get('/api/monitoring/start_date').catch(() => '')
    ]);

    const endcStatus = parseInt(getTag(statusXml, 'EndcStatus') || '0', 10);
    const nrrsrp = parseNum(getTag(signalXml, 'nrrsrp'));
    const nrsinr = parseNum(getTag(signalXml, 'nrsinr'));
    const nrrsrq = parseNum(getTag(signalXml, 'nrrsrq'));
    const rsrp = parseNum(getTag(signalXml, 'rsrp'));
    const sinr = parseNum(getTag(signalXml, 'sinr'));
    const rsrq = parseNum(getTag(signalXml, 'rsrq'));
    const rssi = parseNum(getTag(signalXml, 'rssi'));
    const cellIdNum = parseInt(getTag(signalXml, 'cell_id') || '0', 10);
    const enodeb = getTag(signalXml, 'enodeb_id') || (cellIdNum ? String(cellIdNum >> 8) : '');
    const sector = cellIdNum ? (cellIdNum & 0xff) : null;
    const is5G = endcStatus === 1 || nrrsrp !== null;

    const lteBandHex = getTag(netModeXml, 'LTEBand') || '0';
    const networkMode = getTag(netModeXml, 'NetworkMode') || '00';
    const decodedMask = decodeBandMask(lteBandHex);

    let qualityScore = 50;
    if (is5G && nrsinr !== null && nrrsrp !== null) {
      const sinrScore = Math.max(0, Math.min(100, ((nrsinr + 5) / 30) * 100));
      const rsrpScore = Math.max(0, Math.min(100, ((nrrsrp + 115) / 55) * 100));
      qualityScore = Math.round(sinrScore * 0.65 + rsrpScore * 0.35);
    } else if (sinr !== null && rsrp !== null) {
      const sinrScore = Math.max(0, Math.min(100, ((sinr + 10) / 30) * 100));
      const rsrpScore = Math.max(0, Math.min(100, ((rsrp + 115) / 55) * 100));
      qualityScore = Math.round(sinrScore * 0.65 + rsrpScore * 0.35) - 20;
    }
    qualityScore = Math.max(5, Math.min(100, qualityScore));

    const dlRateBps = parseInt(getTag(trafficXml, 'CurrentDownloadRate') || '0', 10) * 8;
    const ulRateBps = parseInt(getTag(trafficXml, 'CurrentUploadRate') || '0', 10) * 8;
    const maxDlBps = parseInt(getTag(trafficXml, 'MaxDownloadRate') || '0', 10) * 8;
    const maxUlBps = parseInt(getTag(trafficXml, 'MaxUploadRate') || '0', 10) * 8;

    const monthDl = parseInt(getTag(monthXml, 'CurrentMonthDownload') || '0', 10);
    const monthUl = parseInt(getTag(monthXml, 'CurrentMonthUpload') || '0', 10);
    const todayBytes = parseInt(getTag(monthXml, 'CurrentDayUsed') || '0', 10);
    const totalDl = parseInt(getTag(trafficXml, 'TotalDownload') || '0', 10);
    const totalUl = parseInt(getTag(trafficXml, 'TotalUpload') || '0', 10);

    const rawLimit = getTag(startDateXml, 'DataLimit') || '0MB';
    const limitMatch = rawLimit.match(/^(\d+)(MB|GB|TB)$/i);
    const limitVal = limitMatch ? parseInt(limitMatch[1], 10) : 0;
    const limitUnit = limitMatch ? limitMatch[2].toUpperCase() : 'GB';
    const unitBytes = limitUnit === 'TB' ? 1024 ** 4 : limitUnit === 'GB' ? 1024 ** 3 : 1024 ** 2;
    const limitBytes = limitVal * unitBytes;
    const setMonthData = getTag(startDateXml, 'SetMonthData') === '1';
    const usedMonthBytes = monthDl + monthUl;

    const telemetry = {
      timestamp: Date.now(),
      connected: getTag(statusXml, 'ConnectionStatus') === '901',
      connectionStatus: getTag(statusXml, 'ConnectionStatus'),
      dataEnabled: getTag(dataSwitchXml, 'dataswitch') === '1',
      networkBadge: is5G ? (getTag(signalXml, 'scc_pci') ? '5G + 4G+' : '5G NSA') : (getTag(signalXml, 'scc_pci') ? '4G+' : '4G LTE'),
      is5G,
      endcStatus,
      bars4G: parseInt(getTag(statusXml, 'SignalIcon') || '0', 10),
      bars5G: parseInt(getTag(statusXml, 'SignalIconNr') || '0', 10),
      qualityScore,
      device: {
        name: getTag(infoXml, 'DeviceName') || 'H122-373',
        model: 'HUAWEI 5G CPE Pro 2',
        serial: getTag(infoXml, 'SerialNumber'),
        imei: getTag(infoXml, 'Imei'),
        imsi: getTag(infoXml, 'Imsi'),
        iccid: getTag(infoXml, 'Iccid'),
        software: getTag(infoXml, 'SoftwareVersion'),
        webui: getTag(infoXml, 'WebUIVersion'),
        mac: getTag(infoXml, 'MacAddress1'),
        wanIp: getTag(infoXml, 'WanIPAddress'),
        wanIpv6: getTag(infoXml, 'WanIPv6Address'),
        wanDns: getTag(infoXml, 'wan_dns_address')
      },
      rf: {
        plmn: getTag(signalXml, 'plmn'),
        carrier: getTag(signalXml, 'plmn') === '42001' ? 'STC KSA' : getTag(signalXml, 'plmn'),
        band4G: getTag(signalXml, 'band'),
        pci: getTag(signalXml, 'pci'),
        sccPci: getTag(signalXml, 'scc_pci'),
        cellId: getTag(signalXml, 'cell_id'),
        enodeb,
        sector,
        tac: getTag(signalXml, 'tac'),
        earfcn: getTag(signalXml, 'earfcn'),
        dlBandwidth4G: getTag(signalXml, 'dlbandwidth'),
        ulBandwidth4G: getTag(signalXml, 'ulbandwidth'),
        rsrp,
        rsrq,
        sinr,
        rssi,
        txPower4G: getTag(signalXml, 'txpower'),
        cqi0: getTag(signalXml, 'cqi0'),
        dlMcs: getTag(signalXml, 'dl_mcs'),
        ulMcs: getTag(signalXml, 'ul_mcs'),
        transmode: getTag(signalXml, 'transmode'),
        nrrsrp,
        nrsinr,
        nrrsrq,
        nrearfcn: getTag(signalXml, 'nrearfcn'),
        nrdlbandwidth: getTag(signalXml, 'nrdlbandwidth'),
        nrulbandwidth: getTag(signalXml, 'nrulbandwidth'),
        nrdlfreq: getTag(signalXml, 'nrdlfreq'),
        nrtxpower: getTag(signalXml, 'nrtxpower')
      },
      bandConfig: {
        networkMode,
        lteBandHex,
        lockedBands: decodedMask.bands,
        isDefaultAll: decodedMask.isDefaultAll,
        catalog: BAND_CATALOG.map((b) => ({ ...b, hex: b.hex.toString(16).toUpperCase() }))
      },
      traffic: {
        dlMbps: +(dlRateBps / 1e6).toFixed(2),
        ulMbps: +(ulRateBps / 1e6).toFixed(2),
        peakDlMbps: +(maxDlBps / 1e6).toFixed(1),
        peakUlMbps: +(maxUlBps / 1e6).toFixed(1),
        sessionSeconds: parseInt(getTag(trafficXml, 'CurrentConnectTime') || '0', 10),
        sessionBytes: parseInt(getTag(trafficXml, 'CurrentDownload') || '0', 10) + parseInt(getTag(trafficXml, 'CurrentUpload') || '0', 10),
        todayGB: +(todayBytes / 1e9).toFixed(2),
        monthGB: +(usedMonthBytes / 1e9).toFixed(1),
        monthTB: +(usedMonthBytes / 1e12).toFixed(2),
        monthDlGB: +(monthDl / 1e9).toFixed(1),
        monthUlGB: +(monthUl / 1e9).toFixed(1),
        lifetimeTB: +((totalDl + totalUl) / 1e12).toFixed(2),
        lastClearTime: getTag(monthXml, 'MonthLastClearTime') || '',
        quota: {
          enabled: setMonthData && limitVal > 0,
          startDay: parseInt(getTag(startDateXml, 'StartDay') || '1', 10),
          limitValue: limitVal || 500,
          limitUnit: limitVal ? limitUnit : 'GB',
          threshold: parseInt(getTag(startDateXml, 'MonthThreshold') || '90', 10),
          usedPercent: setMonthData && limitBytes > 0 ? Math.min(100, Math.round((usedMonthBytes / limitBytes) * 100)) : 0
        }
      }
    };

    this.lastTelemetry = telemetry;
    return telemetry;
  }

  async setDataPlan({ enabled, startDay = 1, limitValue = 500, limitUnit = 'GB', threshold = 90 }) {
    const dayStr = String(Math.max(1, Math.min(31, parseInt(startDay, 10) || 1))).padStart(2, '0');
    const valNum = Math.max(1, Math.min(99999, parseInt(limitValue, 10) || 500));
    const unit = ['MB', 'GB', 'TB'].includes(String(limitUnit).toUpperCase()) ? String(limitUnit).toUpperCase() : 'GB';
    const thresh = Math.max(10, Math.min(100, parseInt(threshold, 10) || 90));
    const setFlag = enabled ? '1' : '0';
    await this.postXml(
      '/api/monitoring/start_date',
      `<?xml version="1.0" encoding="UTF-8"?><request><StartDay>${dayStr}</StartDay><DataLimit>${valNum}${unit}</DataLimit><MonthThreshold>${thresh}</MonthThreshold><SetMonthData>${setFlag}</SetMonthData></request>`
    );
    return this.getFullTelemetry();
  }

  async clearTrafficStats() {
    await this.postXml('/api/monitoring/clear-traffic', '<?xml version="1.0" encoding="UTF-8"?><request><ClearTraffic>1</ClearTraffic></request>');
    return this.getFullTelemetry();
  }

  async setBands({ networkMode = '00', bands = [], rawHex = null }) {
    const prevXml = await this.get('/api/net/net-mode');
    const prevMode = getTag(prevXml, 'NetworkMode') || '00';
    const prevBand = getTag(prevXml, 'NetworkBand') || '3FFFFFFF';
    const prevLte = getTag(prevXml, 'LTEBand') || '1';

    let targetHex = rawHex;
    if (!targetHex) {
      if (!bands || bands.length === 0) {
        targetHex = '7E2880800D5';
      } else {
        let mask = 0n;
        for (const b of bands) mask |= 1n << BigInt(Number(b) - 1);
        targetHex = mask.toString(16).toUpperCase();
      }
    }

    const xml = `<?xml version="1.0" encoding="UTF-8"?><request><NetworkMode>${escapeXml(networkMode)}</NetworkMode><NetworkBand>${prevBand === '0' ? '3FFFFFFF' : prevBand}</NetworkBand><LTEBand>${escapeXml(targetHex)}</LTEBand></request>`;
    await this.postXml('/api/net/net-mode', xml);

    const deadline = Date.now() + 22000;
    let connected = false;
    while (Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 1500));
      try {
        const stXml = await this.get('/api/monitoring/status');
        if (getTag(stXml, 'ConnectionStatus') === '901') {
          connected = true;
          break;
        }
      } catch {}
    }

    if (!connected) {
      const rollbackXml = `<?xml version="1.0" encoding="UTF-8"?><request><NetworkMode>${prevMode}</NetworkMode><NetworkBand>${prevBand === '0' ? '3FFFFFFF' : prevBand}</NetworkBand><LTEBand>${prevLte}</LTEBand></request>`;
      await this.postXml('/api/net/net-mode', rollbackXml);
      throw new Error('التردد المحدد لا تتوفر عليه تغطية حالياً في برجك؛ تمت استعادة الإعداد السابق تلقائياً.');
    }

    this.store.data.watchdog.preferredNetworkMode = networkMode;
    this.store.data.watchdog.preferredLteBand = targetHex;
    this.store.save();

    return this.getFullTelemetry();
  }

  _guessDeviceIcon(name) {
    const n = String(name || '').toLowerCase();
    if (n.includes('iphone') || n.includes('honor') || n.includes('note') || n.includes('galaxy') || n.includes('pixel') || n.includes('android')) return 'smartphone';
    if (n.includes('ipad') || n.includes('tab')) return 'tablet';
    if (n.includes('mac') || n.includes('laptop')) return 'laptop';
    if (n.includes('pc') || n.includes('desktop') || n.includes('جهازي')) return 'desktop';
    if (n.includes('tv') || n.includes('lg') || n.includes('screen')) return 'tv';
    if (n.includes('play') || n.includes('ps5') || n.includes('xbox')) return 'gamepad';
    return 'cpu';
  }

  async getDevices() {
    const [hostRaw, macFilterXml, timeRuleXml] = await Promise.all([
      this.get('/api/system/HostInfo'),
      this.get('/api/security/mac-filter').catch(() => ''),
      this.get('/api/timerule/timerule').catch(() => '')
    ]);

    let hosts = [];
    try {
      hosts = JSON.parse(hostRaw);
    } catch {
      hosts = [];
    }

    const blockedMacs = new Set();
    if (getTag(macFilterXml, 'policy') === '2') {
      for (const m of String(macFilterXml).matchAll(/<macfilter>([\s\S]*?)<\/macfilter>/gi)) {
        if (getTag(m[1], 'status') !== '0') {
          const val = getTag(m[1], 'value').toUpperCase();
          if (val) blockedMacs.add(val);
        }
      }
    }
    for (const m of String(timeRuleXml).matchAll(/<TimeControlRule>([\s\S]*?)<\/TimeControlRule>/gi)) {
      if (getTag(m[1], 'Enable') === '1' && getTag(m[1], 'StartTime') === '00:00' && getTag(m[1], 'EndTime') === '23:59') {
        const dmac = getTag(m[1], 'DevicesMAC').toUpperCase();
        if (dmac) blockedMacs.add(dmac);
      }
    }

    let storeDirty = false;
    const isInitialBaseline = this.store.data.knownMacs.length <= 3;
    const mapped = hosts.map((h) => {
      const mac = (h.MACAddress || '').toUpperCase();
      const meta = this.store.data.deviceMeta[mac] || {};
      if (isInitialBaseline && mac && !this.store.data.knownMacs.includes(mac)) {
        this.store.data.knownMacs.push(mac);
        storeDirty = true;
      }
      let connLabel = h.InterfaceType || 'Wi-Fi';
      let speedBottleneck = false;
      if (h.InterfaceType === 'Ethernet') {
        connLabel = h.EthernetSpeed ? `LAN ${h.EthernetSpeed} Mbps` : 'LAN';
        if (h.EthernetSpeed && Number(h.EthernetSpeed) <= 100) speedBottleneck = true;
      } else if (h.Frequency) {
        connLabel = h.Frequency.includes('5') ? 'Wi-Fi 5 GHz' : 'Wi-Fi 2.4 GHz';
      }

      return {
        id: h.ID,
        mac,
        ip: h.IPAddress || '',
        ipv6: h.IPv6Address || '',
        hostname: h.ActualName || h.HostName || 'جهاز متصل',
        nickname: meta.nickname || '',
        displayName: meta.nickname || h.ActualName || h.HostName || mac,
        icon: meta.icon || this._guessDeviceIcon(h.ActualName || h.HostName || ''),
        active: !!h.Active,
        interfaceType: h.InterfaceType,
        connectionBadge: connLabel,
        ethernetSpeed: h.EthernetSpeed || null,
        speedBottleneck,
        viaSecondaryRouter: speedBottleneck,
        upKbps: Number(h.UpRate || 0) * 8,
        downKbps: Number(h.DownRate || 0) * 8,
        txMB: +(Number(h.TxKBytes || 0) / 1024).toFixed(1),
        rxMB: +(Number(h.RxKBytes || 0) / 1024).toFixed(1),
        onlineSeconds: Number(h.AssociatedTime || 0),
        isNewIntruder: !!h.Active && !this.store.data.knownMacs.includes(mac) && !meta.trusted,
        trusted: !!meta.trusted || this.store.data.knownMacs.includes(mac),
        blocked: blockedMacs.has(mac) || !!meta.blocked
      };
    });

    if (storeDirty) this.store.save();
    mapped.sort((a, b) => Number(b.active) - Number(a.active) || b.rxMB - a.rxMB);
    return mapped;
  }

  async renameDeviceOnRouter(deviceId, newName) {
    if (!deviceId || !newName) return false;
    try {
      await this.postXml(
        '/api/lan/changedevicename',
        `<?xml version="1.0" encoding="UTF-8"?><request><ID>${escapeXml(deviceId)}</ID><ActualName>${escapeXml(newName.slice(0, 30))}</ActualName></request>`
      );
      return true;
    } catch {
      return false;
    }
  }

  // Real multi-layer router block: Huawei Firewall MAC Blacklist + Parental 24/7 Internet Cut + DNS Sinkhole
  async setDeviceBlock(mac, hostname, blocked) {
    const cleanMac = String(mac || '').trim().toUpperCase();
    if (!cleanMac) throw new Error('عنوان MAC غير صالح');

    if (blocked && cleanMac === 'D8:5E:D3:79:25:22') {
      throw new Error('لا يمكن قطع الإنترنت عن جهاز التحكم الرئيسي هذا');
    }

    if (!this.store.data.deviceMeta[cleanMac]) this.store.data.deviceMeta[cleanMac] = {};
    this.store.data.deviceMeta[cleanMac].blocked = !!blocked;
    this.store.save();

    const currentXml = await this.get('/api/security/mac-filter');
    const items = [...String(currentXml).matchAll(/<macfilter>([\s\S]*?)<\/macfilter>/gi)]
      .map((m) => ({
        value: getTag(m[1], 'value').toUpperCase(),
        status: getTag(m[1], 'status') || '1'
      }))
      .filter((x) => x.value && x.value !== cleanMac);

    if (blocked) {
      items.push({ value: cleanMac, status: '1' });
    }

    const itemsXml = items
      .slice(0, 32)
      .map((it) => `<macfilter><value>${escapeXml(it.value)}</value><status>${it.status}</status></macfilter>`)
      .join('');
    await this.postXml(
      '/api/security/mac-filter',
      `<?xml version="1.0" encoding="UTF-8"?><request><policy>2</policy><macfilters>${itemsXml}</macfilters></request>`
    );

    try {
      const trXml = await this.get('/api/timerule/timerule');
      const existingRules = [...String(trXml).matchAll(/<TimeControlRule>([\s\S]*?)<\/TimeControlRule>/gi)].map((m) => ({
        id: getTag(m[1], 'ID'),
        enable: getTag(m[1], 'Enable'),
        timeMode: getTag(m[1], 'TimeMode') || '2',
        mac: getTag(m[1], 'DevicesMAC').toUpperCase(),
        name: getTag(m[1], 'DevicesName') || hostname || cleanMac,
        week: getTag(m[1], 'WeekEnable') || '1111111',
        start: getTag(m[1], 'StartTime') || '00:00',
        end: getTag(m[1], 'EndTime') || '23:59'
      }));

      const match = existingRules.find((r) => r.mac === cleanMac && r.start === '00:00' && r.end === '23:59');
      if (blocked && !match) {
        const safeName = escapeXml((hostname || cleanMac).slice(0, 28));
        await this.postXml(
          '/api/timerule/timerule',
          `<?xml version="1.0" encoding="UTF-8"?><request><TimeControlRules><TimeControlRule><Action>create</Action><Enable>1</Enable><TimeMode>2</TimeMode><ID></ID><DevicesMACs><DevicesMAC>${cleanMac}</DevicesMAC></DevicesMACs><DevicesNames><DevicesName>${safeName}</DevicesName></DevicesNames><WeekEnable>1111111</WeekEnable><StartTime>00:00</StartTime><EndTime>23:59</EndTime></TimeControlRule></TimeControlRules></request>`
        );
      } else if (!blocked && match) {
        await this.postXml(
          '/api/timerule/timerule',
          `<?xml version="1.0" encoding="UTF-8"?><request><TimeControlRules><TimeControlRule><Action>delete</Action><Enable>${match.enable}</Enable><TimeMode>${match.timeMode}</TimeMode><ID>${escapeXml(match.id)}</ID><DevicesMACs><DevicesMAC>${cleanMac}</DevicesMAC></DevicesMACs><DevicesNames><DevicesName>${escapeXml(match.name)}</DevicesName></DevicesNames><WeekEnable>${match.week}</WeekEnable><StartTime>${match.start}</StartTime><EndTime>${match.end}</EndTime></TimeControlRule></TimeControlRules></request>`
        );
      }
    } catch {}

    return true;
  }

  // Instant 1-Click Network Freeze: pauses WAN internet on all active phones/tablets/extender devices except the control PC!
  async setNetworkFreeze(enable, controlIp = '') {
    const devices = await this.getDevices();
    const curXml = await this.get('/api/security/mac-filter');
    let macItems = [...String(curXml).matchAll(/<macfilter>([\s\S]*?)<\/macfilter>/gi)]
      .map((m) => ({ value: getTag(m[1], 'value').toUpperCase(), status: getTag(m[1], 'status') || '1' }))
      .filter((x) => x.value);

    if (enable) {
      const targets = devices
        .filter((d) => d.active && !d.blocked && d.mac && d.mac !== 'D8:5E:D3:79:25:22' && d.ip !== controlIp)
        .map((d) => d.mac);
      for (const mac of targets) {
        if (!macItems.some((x) => x.value === mac)) macItems.push({ value: mac, status: '1' });
      }
      this.store.data.networkFreeze = { active: true, frozenMacs: targets, activatedAt: Date.now() };
    } else {
      const prevFrozen = new Set((this.store.data.networkFreeze?.frozenMacs || []).map((m) => m.toUpperCase()));
      macItems = macItems.filter((x) => !prevFrozen.has(x.value));
      this.store.data.networkFreeze = { active: false, frozenMacs: [], activatedAt: null };
    }
    this.store.save();

    const itemsXml = macItems
      .slice(0, 32)
      .map((it) => `<macfilter><value>${escapeXml(it.value)}</value><status>${it.status}</status></macfilter>`)
      .join('');
    await this.postXml(
      '/api/security/mac-filter',
      `<?xml version="1.0" encoding="UTF-8"?><request><policy>2</policy><macfilters>${itemsXml}</macfilters></request>`
    );
    return this.store.data.networkFreeze;
  }

  async getWifiAndSecurity(localIp = '') {
    const [secExXml, basicXml, statusSwXml, natXml, dmzXml, upnpXml, sipXml, fwXml, dhcpXml, dbhoXml, antXml, ledXml, rebXml, connXml, guestTimeXml, profXml] = await Promise.all([
      this.get('/api/wlan/multi-security-settings-ex'),
      this.get('/api/wlan/multi-basic-settings'),
      this.get('/api/wlan/status-switch-settings'),
      this.get('/api/security/nat'),
      this.get('/api/security/dmz'),
      this.get('/api/security/upnp').catch(() => ''),
      this.get('/api/security/sip').catch(() => ''),
      this.get('/api/security/firewall-switch').catch(() => ''),
      this.get('/api/dhcp/settings').catch(() => ''),
      this.get('/api/wlan/wlandbho').catch(() => ''),
      this.get('/api/device/antenna_set_type').catch(() => ''),
      this.get('/api/led/appctrlled').catch(() => ''),
      this.get('/api/diagnosis/time_reboot').catch(() => ''),
      this.get('/api/dialup/connection').catch(() => ''),
      this.get('/api/wlan/guesttime-setting').catch(() => ''),
      this.get('/api/dialup/profiles').catch(() => '')
    ]);

    const ssidSecBlocks = [...String(secExXml).matchAll(/<ssid>([\s\S]*?)<\/ssid>/gi)].map((m) => m[1]);
    const ssidBasicBlocks = [...String(basicXml).matchAll(/<Ssid>([\s\S]*?)<\/Ssid>/gi)].map((m) => m[1]);
    const radioBlocks = [...String(statusSwXml).matchAll(/<radio>([\s\S]*?)<\/radio>/gi)].map((m) => m[1]);

    const s24Sec = ssidSecBlocks.find((b) => getTag(b, 'Index') === '0') || ssidSecBlocks[0] || '';
    const s5Sec = ssidSecBlocks.find((b) => getTag(b, 'ID').includes('Radio.2.Ssid.1')) || ssidSecBlocks[2] || ssidSecBlocks[1] || '';
    const s24Basic = ssidBasicBlocks.find((b) => getTag(b, 'Index') === '0') || ssidBasicBlocks[0] || '';
    const s5Basic = ssidBasicBlocks.find((b) => getTag(b, 'ID').includes('Radio.2.Ssid.1')) || ssidBasicBlocks[2] || ssidBasicBlocks[1] || '';
    const guestBasic = ssidBasicBlocks.find((b) => getTag(b, 'wifiisguestnetwork') === '1') || '';

    const dnsStatus = getTag(dhcpXml, 'DnsStatus');
    const primaryDns = getTag(dhcpXml, 'PrimaryDns') || '192.168.8.1';
    const secondaryDns = getTag(dhcpXml, 'SecondaryDns') || '192.168.8.1';

    const curProfIdx = getTag(profXml, 'CurrentProfile') || '1';
    const curProfBlock = [...String(profXml).matchAll(/<Profile>([\s\S]*?)<\/Profile>/gi)]
      .map((m) => m[1])
      .find((b) => getTag(b, 'Index') === curProfIdx) || '';

    return {
      bandSteering: getTag(dbhoXml, 'dbho_enable') === '1' || /"DbhoEnable"\s*:\s*true/i.test(String(dbhoXml)),
      apnIpv4Only: getTag(curProfBlock, 'iptype') === '0',
      wifi24: {
        enabled: getTag(radioBlocks[0] || '', 'wifienable') !== '0',
        ssid: getTag(s24Basic, 'WifiSsid') || 'KSA_STC',
        mode: getTag(s24Sec, 'WifiMode') || 'b/g/n/ax',
        bandwidth: getTag(s24Sec, 'wifibandwidth') || '0',
        channel: getTag(s24Sec, 'WifiChannel') || '0',
        pmf: getTag(s24Sec, 'pmf_switch') === '1'
      },
      wifi5: {
        enabled: getTag(radioBlocks[1] || '', 'wifienable') !== '0',
        ssid: getTag(s5Basic, 'WifiSsid') || 'KSA_STC_5G',
        mode: getTag(s5Sec, 'WifiMode') || 'a/n/ac/ax',
        bandwidth: getTag(s5Sec, 'wifibandwidth') || '80',
        channel: getTag(s5Sec, 'WifiChannel') || '0',
        pmf: getTag(s5Sec, 'pmf_switch') === '1'
      },
      guestWifi: {
        supported: !!guestBasic,
        enabled: getTag(guestBasic, 'WifiEnable') === '1',
        ssid: getTag(guestBasic, 'WifiSsid') || 'KSA_STC_Guest',
        authMode: getTag(guestBasic, 'WifiAuthmode') || 'OPEN',
        offTimeHours: getTag(guestBasic, 'wifiguestofftime') || '4',
        remainSeconds: parseInt(getTag(guestTimeXml, 'remaintime') || '0', 10)
      },
      hardware: {
        antennaMode: getTag(antXml, 'antennasettype') || '0',
        mtu: parseInt(getTag(connXml, 'MTU') || '1500', 10),
        ledNightOff: getTag(ledXml, 'ledctrlswitch') === '1',
        ledStart: getTag(ledXml, 'starttime') || '00:00',
        ledEnd: getTag(ledXml, 'endtime') || '06:00',
        autoRebootEnabled: getTag(rebXml, 'enable') === '1',
        autoRebootDays: parseInt(getTag(rebXml, 'dayinterval') || '7', 10)
      },
      security: {
        coneNat: getTag(natXml, 'NATType') === '1',
        natRaw: getTag(natXml, 'NATType'),
        dmzEnabled: getTag(dmzXml, 'DmzStatus') === '1',
        dmzIp: getTag(dmzXml, 'DmzIPAddress') || '192.168.8.3',
        upnpEnabled: getTag(upnpXml, 'UpnpStatus') !== '0',
        sipAlgEnabled: getTag(sipXml, 'SipStatus') === '1',
        sipPort: getTag(sipXml, 'SipPort') || '5060',
        firewallEnabled: getTag(fwXml, 'FirewallMainSwitch') !== '0',
        wanPingEnabled: getTag(fwXml, 'FirewallWanPortPingSwitch') === '1',
        urlFilterEnabled: getTag(fwXml, 'firewallurlfilterswitch') !== '0'
      },
      dhcp: {
        gateway: getTag(dhcpXml, 'DhcpIPAddress') || '192.168.8.1',
        startIp: getTag(dhcpXml, 'DhcpStartIPAddress') || '192.168.8.100',
        endIp: getTag(dhcpXml, 'DhcpEndIPAddress') || '192.168.8.200',
        leaseTime: getTag(dhcpXml, 'DhcpLeaseTime') || '86400',
        dnsStatus,
        primaryDns,
        secondaryDns,
        routerDnsPointedToApp: dnsStatus === '0' && localIp && primaryDns === localIp
      }
    };
  }

  async updateWifiAdvanced({ mode24, bw24, ch24, mode5, bw5, ch5, pmf24, pmf5 }, localIp = '') {
    const secExXml = await this.get('/api/wlan/multi-security-settings-ex');
    let updated = secExXml.replace(/^[\s\S]*?<ssids>/i, '<ssids>').replace(/<\/response>[\s\S]*$/i, '');

    updated = updated.replace(/<ssid>([\s\S]*?)<\/ssid>/gi, (full, inner) => {
      const id = getTag(inner, 'ID');
      let block = inner;
      if (id.includes('Radio.1.Ssid.1')) {
        if (mode24) block = block.replace(/<WifiMode>[\s\S]*?<\/WifiMode>/, `<WifiMode>${escapeXml(mode24)}</WifiMode>`);
        if (bw24 !== undefined) block = block.replace(/<wifibandwidth>[\s\S]*?<\/wifibandwidth>/, `<wifibandwidth>${escapeXml(bw24)}</wifibandwidth>`);
        if (ch24 !== undefined) block = block.replace(/<WifiChannel>[\s\S]*?<\/WifiChannel>/, `<WifiChannel>${escapeXml(ch24)}</WifiChannel>`);
        if (pmf24 !== undefined) block = block.replace(/<pmf_switch>[\s\S]*?<\/pmf_switch>/, `<pmf_switch>${pmf24 ? '1' : '0'}</pmf_switch>`);
      } else if (id.includes('Radio.2.Ssid.1')) {
        if (mode5) block = block.replace(/<WifiMode>[\s\S]*?<\/WifiMode>/, `<WifiMode>${escapeXml(mode5)}</WifiMode>`);
        if (bw5 !== undefined) block = block.replace(/<wifibandwidth>[\s\S]*?<\/wifibandwidth>/, `<wifibandwidth>${escapeXml(bw5)}</wifibandwidth>`);
        if (ch5 !== undefined) block = block.replace(/<WifiChannel>[\s\S]*?<\/WifiChannel>/, `<WifiChannel>${escapeXml(ch5)}</WifiChannel>`);
        if (pmf5 !== undefined) block = block.replace(/<pmf_switch>[\s\S]*?<\/pmf_switch>/, `<pmf_switch>${pmf5 ? '1' : '0'}</pmf_switch>`);
      }
      return `<ssid>${block}</ssid>`;
    });

    await this.postXml('/api/wlan/multi-security-settings-ex', `<?xml version="1.0" encoding="UTF-8"?><request>${updated}</request>`);
    return this.getWifiAndSecurity(localIp);
  }

  // Real Wi-Fi SSID & Password editor using authentic Huawei RSA-OAEP encrypted multi-basic-settings!
  async updateWifiCredentials({ ssid24, password24, ssid5, password5 }, localIp = '') {
    if (password24 && password24.length < 8) throw new Error('كلمة مرور الواي فاي 2.4GHz يجب ألا تقل عن 8 خانات');
    if (password5 && password5.length < 8) throw new Error('كلمة مرور الواي فاي 5GHz يجب ألا تقل عن 8 خانات');

    const basicXml = await this.get('/api/wlan/multi-basic-settings');
    let body = basicXml.replace(/^[\s\S]*?<Ssids>/i, '<Ssids>').replace(/<\/response>[\s\S]*$/i, '');
    body = body.replace(/<Ssid>([\s\S]*?)<\/Ssid>/gi, (full, inner) => {
      const id = getTag(inner, 'ID');
      const idx = getTag(inner, 'Index');
      let b = inner;
      const is24 = idx === '0' || id.includes('Radio.1.Ssid.1');
      const is5 = id.includes('Radio.2.Ssid.1');

      if (is24) {
        if (ssid24) b = b.replace(/<WifiSsid>[\s\S]*?<\/WifiSsid>/, `<WifiSsid>${escapeXml(ssid24.trim())}</WifiSsid>`);
        else b = b.replace(/<WifiSsid>[\s\S]*?<\/WifiSsid>/, '');
        if (password24) {
          b = b.replace(/<WifiWpapsk>[\s\S]*?<\/WifiWpapsk>/, `<WifiWpapsk>${escapeXml(password24)}</WifiWpapsk>`);
          b = b.replace(/<MixWifiWpapsk>[\s\S]*?<\/MixWifiWpapsk>/, `<MixWifiWpapsk>${escapeXml(password24)}</MixWifiWpapsk>`);
        } else {
          b = b.replace(/<(WifiWpapsk|MixWifiWpapsk)>[\s\S]*?<\/\1>/gi, '');
        }
      } else if (is5) {
        if (ssid5) b = b.replace(/<WifiSsid>[\s\S]*?<\/WifiSsid>/, `<WifiSsid>${escapeXml(ssid5.trim())}</WifiSsid>`);
        else b = b.replace(/<WifiSsid>[\s\S]*?<\/WifiSsid>/, '');
        if (password5) {
          b = b.replace(/<WifiWpapsk>[\s\S]*?<\/WifiWpapsk>/, `<WifiWpapsk>${escapeXml(password5)}</WifiWpapsk>`);
          b = b.replace(/<MixWifiWpapsk>[\s\S]*?<\/MixWifiWpapsk>/, `<MixWifiWpapsk>${escapeXml(password5)}</MixWifiWpapsk>`);
        } else {
          b = b.replace(/<(WifiWpapsk|MixWifiWpapsk)>[\s\S]*?<\/\1>/gi, '');
        }
      } else {
        b = b.replace(/<(WifiSsid|WifiWpapsk|MixWifiWpapsk)>[\s\S]*?<\/\1>/gi, '');
      }
      b = b.replace(/<(WifiRadiusKey|WifiWepKey\d|WifiWep128Key\d)>[\s\S]*?<\/\1>/gi, '');
      return `<Ssid>${b}</Ssid>`;
    });

    await this.postEncryptedXml(
      '/api/wlan/multi-basic-settings',
      `<?xml version="1.0" encoding="UTF-8"?><request>${body}<WifiRestart>1</WifiRestart></request>`
    );
    return this.getWifiAndSecurity(localIp);
  }

  async setWifiRadios({ enable24, enable5 }, localIp = '') {
    const curXml = await this.get('/api/wlan/status-switch-settings');
    let body = curXml.replace(/^[\s\S]*?<radios>/i, '<radios>').replace(/<\/response>[\s\S]*$/i, '');
    body = body.replace(/<radio>([\s\S]*?)<\/radio>/gi, (full, inner) => {
      const idx = getTag(inner, 'index');
      let b = inner;
      if (idx === '0' && enable24 !== undefined) {
        b = b.replace(/<wifienable>\d<\/wifienable>/, `<wifienable>${enable24 ? '1' : '0'}</wifienable>`);
      } else if (idx === '1' && enable5 !== undefined) {
        b = b.replace(/<wifienable>\d<\/wifienable>/, `<wifienable>${enable5 ? '1' : '0'}</wifienable>`);
      }
      return `<radio>${b}</radio>`;
    });
    await this.postXml('/api/wlan/status-switch-settings', `<?xml version="1.0" encoding="UTF-8"?><request>${body}</request>`);
    return this.getWifiAndSecurity(localIp);
  }

  async updateSecuritySetting(type, payload, localIp = '') {
    if (type === 'nat') {
      await this.postXml('/api/security/nat', `<?xml version="1.0" encoding="UTF-8"?><request><NATEnable>1</NATEnable><NATType>${payload.coneNat ? '1' : '0'}</NATType></request>`);
    } else if (type === 'dmz') {
      await this.postXml('/api/security/dmz', `<?xml version="1.0" encoding="UTF-8"?><request><DmzStatus>${payload.enabled ? '1' : '0'}</DmzStatus><DmzIPAddress>${escapeXml(payload.ip || '192.168.8.3')}</DmzIPAddress></request>`);
    } else if (type === 'upnp') {
      await this.postXml('/api/security/upnp', `<?xml version="1.0" encoding="UTF-8"?><request><UpnpStatus>${payload.enabled ? '1' : '0'}</UpnpStatus></request>`);
    } else if (type === 'sip') {
      await this.postXml('/api/security/sip', `<?xml version="1.0" encoding="UTF-8"?><request><SipStatus>${payload.enabled ? '1' : '0'}</SipStatus><SipPort>${escapeXml(payload.port || '5060')}</SipPort></request>`);
    } else if (type === 'firewall') {
      const fwXml = await this.get('/api/security/firewall-switch');
      const main = payload.firewallEnabled !== undefined ? (payload.firewallEnabled ? '1' : '0') : (getTag(fwXml, 'FirewallMainSwitch') || '1');
      const ping = payload.wanPingEnabled !== undefined ? (payload.wanPingEnabled ? '1' : '0') : (getTag(fwXml, 'FirewallWanPortPingSwitch') || '0');
      const urlf = payload.urlFilterEnabled !== undefined ? (payload.urlFilterEnabled ? '1' : '0') : (getTag(fwXml, 'firewallurlfilterswitch') || '1');
      const macf = '1';
      const ipf = '1';
      await this.postXml(
        '/api/security/firewall-switch',
        `<?xml version="1.0" encoding="UTF-8"?><request><FirewallMainSwitch>${main}</FirewallMainSwitch><FirewallIPFilterSwitch>${ipf}</FirewallIPFilterSwitch><FirewallWanPortPingSwitch>${ping}</FirewallWanPortPingSwitch><firewallmacfilterswitch>${macf}</firewallmacfilterswitch><firewallurlfilterswitch>${urlf}</firewallurlfilterswitch></request>`
      );
    } else if (type === 'dhcpDns') {
      const dXml = await this.get('/api/dhcp/settings');
      const gw = getTag(dXml, 'DhcpIPAddress') || '192.168.8.1';
      const mask = getTag(dXml, 'DhcpLanNetmask') || '255.255.255.0';
      const start = getTag(dXml, 'DhcpStartIPAddress') || '192.168.8.100';
      const end = getTag(dXml, 'DhcpEndIPAddress') || '192.168.8.200';
      const custom = !!payload.useCustomDns;
      const lease = custom ? (payload.leaseTime || '3600') : (payload.leaseTime || '86400');
      const homeurl = getTag(dXml, 'homeurl') || 'homerouter.cpe';
      const pDns = custom ? (payload.primaryDns || localIp || '192.168.8.3') : gw;
      const sDns = custom ? (payload.secondaryDns || pDns) : gw;
      await this.postXml(
        '/api/dhcp/settings',
        `<?xml version="1.0" encoding="UTF-8"?><request><DhcpIPAddress>${gw}</DhcpIPAddress><DhcpLanNetmask>${mask}</DhcpLanNetmask><DhcpStatus>1</DhcpStatus><DhcpStartIPAddress>${start}</DhcpStartIPAddress><DhcpEndIPAddress>${end}</DhcpEndIPAddress><DhcpLeaseTime>${lease}</DhcpLeaseTime><DnsStatus>${custom ? '0' : '1'}</DnsStatus><PrimaryDns>${escapeXml(pDns)}</PrimaryDns><SecondaryDns>${escapeXml(sDns)}</SecondaryDns><homeurl>${escapeXml(homeurl)}</homeurl></request>`
      );
    }
    return this.getWifiAndSecurity(localIp);
  }

  async getTimeSchedules() {
    const trXml = await this.get('/api/timerule/timerule');
    return [...String(trXml).matchAll(/<TimeControlRule>([\s\S]*?)<\/TimeControlRule>/gi)]
      .map((m) => ({
        id: getTag(m[1], 'ID'),
        enabled: getTag(m[1], 'Enable') !== '0',
        timeMode: getTag(m[1], 'TimeMode') || '0',
        mac: getTag(m[1], 'DevicesMAC').toUpperCase(),
        deviceName: getTag(m[1], 'DevicesName') || getTag(m[1], 'DevicesMAC').toUpperCase(),
        week: getTag(m[1], 'WeekEnable') || '1111111',
        startTime: getTag(m[1], 'StartTime') || '22:00',
        endTime: getTag(m[1], 'EndTime') || '06:00'
      }))
      .filter((r) => !(r.startTime === '00:00' && r.endTime === '23:59'));
  }

  async addTimeSchedule({ mac, deviceName, startTime, endTime, week = '1111111' }) {
    const cleanMac = String(mac || '').trim().toUpperCase();
    if (!cleanMac) throw new Error('اختر الجهاز المراد جدولته أولاً');
    if (!/^\d{2}:\d{2}$/.test(startTime) || !/^\d{2}:\d{2}$/.test(endTime) || startTime === endTime) {
      throw new Error('حدد وقت بداية ونهاية مختلفين بصيغة صحيحة');
    }
    const safeWeek = /^[01]{7}$/.test(week) && week !== '0000000' ? week : '1111111';
    const timeMode = safeWeek === '1111111' ? '0' : '1';
    const safeName = escapeXml((deviceName || cleanMac).slice(0, 28));
    await this.postXml(
      '/api/timerule/timerule',
      `<?xml version="1.0" encoding="UTF-8"?><request><TimeControlRules><TimeControlRule><Action>create</Action><Enable>1</Enable><TimeMode>${timeMode}</TimeMode><ID></ID><DevicesMACs><DevicesMAC>${cleanMac}</DevicesMAC></DevicesMACs><DevicesNames><DevicesName>${safeName}</DevicesName></DevicesNames><WeekEnable>${safeWeek}</WeekEnable><StartTime>${startTime}</StartTime><EndTime>${endTime}</EndTime></TimeControlRule></TimeControlRules></request>`
    );
    return this.getTimeSchedules();
  }

  async deleteTimeSchedule(ruleId) {
    const trXml = await this.get('/api/timerule/timerule');
    const match = [...String(trXml).matchAll(/<TimeControlRule>([\s\S]*?)<\/TimeControlRule>/gi)]
      .map((m) => m[1])
      .find((inner) => getTag(inner, 'ID') === String(ruleId));
    if (!match) return this.getTimeSchedules();

    const mac = getTag(match, 'DevicesMAC').toUpperCase();
    const name = escapeXml(getTag(match, 'DevicesName') || mac);
    const enable = getTag(match, 'Enable') || '1';
    const tm = getTag(match, 'TimeMode') || '0';
    const wk = getTag(match, 'WeekEnable') || '1111111';
    const st = getTag(match, 'StartTime');
    const et = getTag(match, 'EndTime');
    await this.postXml(
      '/api/timerule/timerule',
      `<?xml version="1.0" encoding="UTF-8"?><request><TimeControlRules><TimeControlRule><Action>delete</Action><Enable>${enable}</Enable><TimeMode>${tm}</TimeMode><ID>${escapeXml(ruleId)}</ID><DevicesMACs><DevicesMAC>${mac}</DevicesMAC></DevicesMACs><DevicesNames><DevicesName>${name}</DevicesName></DevicesNames><WeekEnable>${wk}</WeekEnable><StartTime>${st}</StartTime><EndTime>${et}</EndTime></TimeControlRule></TimeControlRules></request>`
    );
    return this.getTimeSchedules();
  }

  async updateHardwareControl(action, payload, localIp = '') {
    if (action === 'antenna') {
      const val = ['0', '1', '2', '3'].includes(String(payload.mode)) ? String(payload.mode) : '0';
      await this.postXml('/api/device/antenna_set_type', `<?xml version="1.0" encoding="UTF-8"?><request><antennasettype>${val}</antennasettype></request>`);
    } else if (action === 'mtu') {
      const mtu = Math.max(1280, Math.min(1500, parseInt(payload.mtu || '1500', 10)));
      const cXml = await this.get('/api/dialup/connection');
      const roam = getTag(cXml, 'RoamAutoConnectEnable') || '0';
      const idle = getTag(cXml, 'MaxIdelTime') || '0';
      const mode = getTag(cXml, 'ConnectMode') || '0';
      const autoDial = getTag(cXml, 'auto_dial_switch') || '1';
      const pdp = getTag(cXml, 'pdp_always_on') || '0';
      await this.postXml(
        '/api/dialup/connection',
        `<?xml version="1.0" encoding="UTF-8"?><request><RoamAutoConnectEnable>${roam}</RoamAutoConnectEnable><MaxIdelTime>${idle}</MaxIdelTime><ConnectMode>${mode}</ConnectMode><MTU>${mtu}</MTU><auto_dial_switch>${autoDial}</auto_dial_switch><pdp_always_on>${pdp}</pdp_always_on></request>`
      );
    } else if (action === 'led') {
      const sw = payload.enabled ? '1' : '0';
      const st = payload.start || '00:00';
      const et = payload.end || '06:00';
      await this.postXml(
        '/api/led/appctrlled',
        `<?xml version="1.0" encoding="UTF-8"?><request><ledctrlswitch>${sw}</ledctrlswitch><starttime>${escapeXml(st)}</starttime><endtime>${escapeXml(et)}</endtime></request>`
      );
    } else if (action === 'autoReboot') {
      const curXml = await this.get('/api/diagnosis/time_reboot');
      const begin = getTag(curXml, 'begintime') || '60';
      const end = getTag(curXml, 'endtime') || '300';
      const days = Math.max(1, Math.min(30, parseInt(payload.days || '7', 10)));
      const en = payload.enabled ? '1' : '0';
      await this.postXml(
        '/api/diagnosis/time_reboot',
        `<?xml version="1.0" encoding="UTF-8"?><request><enable>${en}</enable><begintime>${begin}</begintime><endtime>${end}</endtime><dayinterval>${days}</dayinterval></request>`
      );
    } else if (action === 'guestWifi') {
      const basicXml = await this.get('/api/wlan/multi-basic-settings');
      let body = basicXml.replace(/^[\s\S]*?<Ssids>/i, '<Ssids>').replace(/<\/response>[\s\S]*$/i, '');
      const hasModifyGuest = basicXml.includes('<modify_guest_ssid>');
      body = body.replace(/<Ssid>([\s\S]*?)<\/Ssid>/gi, (full, inner) => {
        let b = inner;
        if (getTag(inner, 'wifiisguestnetwork') === '1') {
          if (payload.enabled !== undefined) {
            b = b.replace(/<WifiEnable>\d<\/WifiEnable>/, `<WifiEnable>${payload.enabled ? '1' : '0'}</WifiEnable>`);
          }
          if (payload.offTimeHours !== undefined) {
            b = b.replace(/<wifiguestofftime>\d+<\/wifiguestofftime>/, `<wifiguestofftime>${escapeXml(String(payload.offTimeHours))}</wifiguestofftime>`);
          }
        }
        b = b.replace(/<(WifiSsid|WifiWpapsk|MixWifiWpapsk|WifiRadiusKey|WifiWepKey\d|WifiWep128Key\d)>[\s\S]*?<\/\1>/gi, '');
        return `<Ssid>${b}</Ssid>`;
      });
      await this.postEncryptedXml(
        '/api/wlan/multi-basic-settings',
        `<?xml version="1.0" encoding="UTF-8"?><request>${body}<WifiRestart>1</WifiRestart>${hasModifyGuest ? '<modify_guest_ssid>1</modify_guest_ssid>' : ''}</request>`
      );
    } else if (action === 'apnIpv4Only') {
      await this.ensureApnIpv4Only(!!payload.enabled);
    } else if (action === 'forceClientRefresh') {
      const curXml = await this.get('/api/wlan/status-switch-settings');
      const r0On = [...String(curXml).matchAll(/<radio>([\s\S]*?)<\/radio>/gi)].map((m) => getTag(m[1], 'wifienable'));
      await this.setWifiRadios({ enable24: false, enable5: false }, localIp);
      await new Promise((r) => setTimeout(r, 1800));
      await this.setWifiRadios({ enable24: r0On[0] !== '0', enable5: r0On[1] !== '0' }, localIp);
    }
    return this.getWifiAndSecurity(localIp);
  }

  async ensureStaticIpBinding(mac = 'D8:5E:D3:79:25:22', ip = '192.168.8.3') {
    const cleanMac = String(mac || '').trim().toUpperCase().replace(/-/g, ':');
    const cleanIp = String(ip || '').trim();
    if (!cleanMac || !cleanIp) return false;
    try {
      const curXml = await this.get('/api/dhcp/static-addr-info');
      if (curXml.toUpperCase().includes(cleanMac) && curXml.includes(cleanIp)) {
        return true;
      }
      const existingHosts = [...String(curXml).matchAll(/<Host>([\s\S]*?)<\/Host>/gi)]
        .map((m) => ({
          ip: getTag(m[1], 'HostIpAddress'),
          mac: getTag(m[1], 'HostMacAddress').toUpperCase(),
          enabled: getTag(m[1], 'HostEnabled') || '1'
        }))
        .filter((h) => h.ip && h.mac && h.mac !== cleanMac && h.ip !== cleanIp);

      existingHosts.push({ ip: cleanIp, mac: cleanMac, enabled: '1' });
      const itemsXml = existingHosts
        .slice(0, 16)
        .map((h) => `<Host><HostIpAddress>${escapeXml(h.ip)}</HostIpAddress><HostMacAddress>${escapeXml(h.mac)}</HostMacAddress><HostEnabled>${h.enabled}</HostEnabled></Host>`)
        .join('');

      await this.postXml(
        '/api/dhcp/static-addr-info',
        `<?xml version="1.0" encoding="UTF-8"?><request><Hosts>${itemsXml}</Hosts></request>`
      );
      return true;
    } catch {
      return false;
    }
  }

  async syncUrlFilters(domains = []) {
    try {
      const clean = [...new Set(
        domains
          .map((d) => String(d).trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, ''))
          .filter((d) => d.length >= 3 && d.length <= 63 && /^[\x21-\x7e]+$/.test(d))
      )].slice(0, 16);

      const items = clean.map((d) => `<urlfilter><value>${escapeXml(d)}</value><status>1</status></urlfilter>`).join('');
      await this.postXml('/api/security/url-filter', `<?xml version="1.0" encoding="UTF-8"?><request><urlfilters>${items}</urlfilters></request>`);
      return { ok: true, syncedCount: clean.length };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  }

  async changeWanIp() {
    const beforeInfo = await this.get('/api/device/information');
    const oldIp = getTag(beforeInfo, 'WanIPAddress');
    await this.postXml('/api/dialup/mobile-dataswitch', '<?xml version="1.0" encoding="UTF-8"?><request><dataswitch>0</dataswitch></request>');
    await new Promise((r) => setTimeout(r, 3200));
    await this.postXml('/api/dialup/mobile-dataswitch', '<?xml version="1.0" encoding="UTF-8"?><request><dataswitch>1</dataswitch></request>');

    let newIp = '';
    const deadline = Date.now() + 20000;
    while (Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 1500));
      const inf = await this.get('/api/device/information');
      newIp = getTag(inf, 'WanIPAddress');
      if (newIp) break;
    }
    return { oldIp, newIp };
  }

  async rebootRouter() {
    await this.postXml('/api/device/control', '<?xml version="1.0" encoding="UTF-8"?><request><Control>1</Control></request>');
    return true;
  }

  async getSms(count = 20) {
    const [cntXml, listXml] = await Promise.all([
      this.get('/api/sms/sms-count'),
      this.postXml('/api/sms/sms-list', `<?xml version="1.0" encoding="UTF-8"?><request><PageIndex>1</PageIndex><ReadCount>${Math.min(50, count)}</ReadCount><BoxType>1</BoxType><SortType>0</SortType><Ascending>0</Ascending><UnreadPreferred>0</UnreadPreferred></request>`)
    ]);
    const messages = [...String(listXml).matchAll(/<Message>([\s\S]*?)<\/Message>/gi)].map((m) => ({
      index: getTag(m[1], 'Index'),
      phone: getTag(m[1], 'Phone'),
      content: getTag(m[1], 'Content'),
      date: getTag(m[1], 'Date'),
      unread: getTag(m[1], 'Smstat') === '0'
    }));
    return {
      unreadCount: parseInt(getTag(cntXml, 'LocalUnread') || '0', 10),
      totalInbox: parseInt(getTag(cntXml, 'LocalInbox') || '0', 10),
      messages
    };
  }

  async sendSms(phone, content) {
    const now = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    const dateStr = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;
    await this.postXml('/api/sms/send-sms', `<?xml version="1.0" encoding="UTF-8"?><request><Index>-1</Index><Phones><Phone>${escapeXml(phone)}</Phone></Phones><Sca></Sca><Content>${escapeXml(content)}</Content><Length>${content.length}</Length><Reserved>1</Reserved><Date>${dateStr}</Date></request>`);
    return true;
  }

  async deleteSms(index) {
    await this.postXml('/api/sms/delete-sms', `<?xml version="1.0" encoding="UTF-8"?><request><Index>${escapeXml(index)}</Index></request>`);
    return true;
  }
}

module.exports = { HuaweiClient, BAND_CATALOG };
