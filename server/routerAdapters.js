// SHBAKH Apex v7.5 — RouterCore™ Multi-Router Driver Engine & Support Matrix
// Supports:
//   1. Huawei 5G CPE / HiLink (H122-373, H112-370/372, B818, B535) — FULL (كامل)
//   2. Brovi / Zowee 5G CPE 5 (H155-381, H155-382, H158-381)      — FULL (كامل)
//   3. ZTE 5G CPE (MC801A, MC888, MC888 Pro, MC889, MU5001)       — MEDIUM (متوسط)
//   4. TP-Link 5G & Archer (NX200, NX510v, Archer AX, MR600)      — MEDIUM (متوسط)
//   5. Universal / Any Home Router (Fiber ONT, ASUS, Linksys...)  — LIMITED (قليل)

const crypto = require('crypto');

const SUPPORTED_ROUTERS_CATALOG = [
  {
    id: 'huawei_hilink',
    brand: 'Huawei',
    name: 'Huawei 5G CPE Pro 2 / HiLink',
    models: ['H122-373', 'H112-370', 'H112-372', 'B818-263', 'B535', 'B525'],
    status: 'supported',
    level: 'full',
    levelAr: 'دعم كامل',
    coveragePct: 100,
    protocol: 'Huawei HiLink SCRAM-SHA256 / XML API',
    features: {
      rf5g: true,
      bandLock: true,
      wifiControl: true,
      dualMesh: true,
      devices: true,
      hwFirewall: true,
      natGaming: true,
      dhcpDns: true,
      apnIpv4: true,
      schedules: true,
      sms: true,
      reboot: true
    },
    summary: 'دعم كامل 100%: قفل ترددات 5G/4G، قراءة SINR/RSRP، جدار الحماية العتادي (IP/URL/MAC)، DualMesh Wi-Fi 6، Open NAT، DHCP DNS، IPv4-Only APN، الجدولة، ورسائل SMS.'
  },
  {
    id: 'brovi_zowee',
    brand: 'Brovi / Zowee',
    name: 'Brovi / Zowee 5G CPE 5 Series',
    models: ['H155-381', 'H155-382', 'H158-381', 'CPE 5s (H153-381)'],
    status: 'supported',
    level: 'full',
    levelAr: 'دعم كامل',
    coveragePct: 95,
    protocol: 'Brovi HiLink SCRAM-SHA256 + Harmony JSON Hybrid',
    features: {
      rf5g: true,
      bandLock: true,
      wifiControl: true,
      dualMesh: true,
      devices: true,
      hwFirewall: true,
      natGaming: true,
      dhcpDns: true,
      apnIpv4: true,
      schedules: true,
      sms: true,
      reboot: true
    },
    summary: 'دعم كامل للجيل الجديد من راوترات Brovi و Zowee (مثل H155-381): قراءة إشارة 5G/4G، قفل الترددات، ضبط الواي فاي 6، الأجهزة المتصلة، Open NAT، وإعادة التشغيل.'
  },
  {
    id: 'zte_5g',
    brand: 'ZTE',
    name: 'ZTE 5G CPE Series (STC / Zain / Mobily)',
    models: ['MC801A', 'MC801A1', 'MC888', 'MC888 Pro', 'MC889', 'MU5001'],
    status: 'supported',
    level: 'medium',
    levelAr: 'دعم متوسط',
    coveragePct: 75,
    protocol: 'ZTE GoForm HTTP JSON API (SHA-256 Challenge)',
    features: {
      rf5g: true,
      bandLock: true,
      wifiControl: true,
      dualMesh: false,
      devices: true,
      hwFirewall: false,
      natGaming: false,
      dhcpDns: false,
      apnIpv4: false,
      schedules: false,
      sms: false,
      reboot: true
    },
    summary: 'دعم متوسط متقدم: قراءة إشارة 5G/4G (RSRP/SINR/PCI/Band)، قفل الترددات عبر GoForm، عرض الأجهزة المتصلة، حالة الواي فاي، وإعادة التشغيل + كافة تقنيات SHBAKH على الكمبيوتر.'
  },
  {
    id: 'tplink',
    brand: 'TP-Link',
    name: 'TP-Link 5G & Archer Wi-Fi 6 Series',
    models: ['Archer NX200', 'Archer NX510v', 'Deco X50-5G', 'Archer AX55 / AX73', 'MR600'],
    status: 'supported',
    level: 'medium',
    levelAr: 'دعم متوسط',
    coveragePct: 60,
    protocol: 'TP-Link WebUI HTTP / JSON Status & Gateway Adapter',
    features: {
      rf5g: false,
      bandLock: false,
      wifiControl: true,
      dualMesh: true,
      devices: true,
      hwFirewall: false,
      natGaming: false,
      dhcpDns: false,
      apnIpv4: false,
      schedules: false,
      sms: false,
      reboot: true
    },
    summary: 'دعم متوسط: اكتشاف تلقائي، فحص الحالة والأجهزة المتصلة، توصيات DualMesh ومنع تداخل القنوات، إعادة التشغيل + كامل حزمة PulseEngine و DNS Sinkhole و AdBlocker و NovaPortal.'
  },
  {
    id: 'universal',
    brand: 'Universal',
    name: 'أي راوتر منزلي أو ألياف (Universal Mode)',
    models: ['STC / Mobily / Zain Fiber ONT', 'ASUS', 'Linksys', 'D-Link', 'Netgear'],
    status: 'supported',
    level: 'low',
    levelAr: 'دعم قليل',
    coveragePct: 35,
    protocol: 'Universal Gateway Ping + PC DNS/Firewall/PulseEngine',
    features: {
      rf5g: false,
      bandLock: false,
      wifiControl: false,
      dualMesh: false,
      devices: false,
      hwFirewall: false,
      natGaming: false,
      dhcpDns: false,
      apnIpv4: false,
      schedules: false,
      sms: false,
      reboot: false
    },
    summary: 'دعم أساسي/قليل من جهة الراوتر، لكنه يشغّل بالكامل: PulseEngine™ للبنق و Bufferbloat، أسرع DNS، تحسين كرت ويندوز، مانع الإعلانات، حظر تطبيقات PC، وبوابة http://my.shbakh.'
  }
];

const UPCOMING_ROUTERS_ROADMAP = [
  {
    id: 'mikrotik_ros7',
    brand: 'MikroTik',
    name: 'MikroTik RouterOS v7 (REST API)',
    models: ['hAP ax²', 'hAP ax³', 'RB5009', 'Chateau 5G ax'],
    status: 'upcoming',
    expectedLevel: 'full',
    expectedLevelAr: 'دعم كامل (قريباً)',
    eta: 'الإصدار v8.0',
    plannedFeatures: 'تحكم كامل عبر REST API + تفعيل CAKE SQM لإلغاء Bufferbloat نهائياً + قراءة إشارة 5G + حظر الأجهزة والـ DNS.'
  },
  {
    id: 'openwrt_glinet',
    brand: 'OpenWrt / GL.iNet',
    name: 'OpenWrt & GL.iNet Wi-Fi 6/7 Routers',
    models: ['GL-MT6000 Flint 2', 'GL-X3000 Spitz AX', 'GL-MT3000 Beryl AX', 'OpenWrt 23+'],
    status: 'upcoming',
    expectedLevel: 'full',
    expectedLevelAr: 'دعم كامل (قريباً)',
    eta: 'الإصدار v8.0',
    plannedFeatures: 'ربط مباشر بـ LuCI/ubus + SQM Anti-Bufferbloat + AdGuard Home + قفل ترددات المودم + WireGuard للألعاب.'
  },
  {
    id: 'nokia_fastmile',
    brand: 'Nokia',
    name: 'Nokia FastMile 5G Gateway',
    models: ['FastMile 5G 3.1', 'FastMile 5G 3.2', 'FastMile 5G Receiver'],
    status: 'upcoming',
    expectedLevel: 'medium',
    expectedLevelAr: 'دعم متوسط (قريباً)',
    eta: 'الإصدار v8.1',
    plannedFeatures: 'قراءة إشارة 5G/4G التفصيلية، قائمة الأجهزة، إعادة التشغيل، وتوجيه موضع البرج TowerLock AI.'
  },
  {
    id: 'oppo_5g_cpe',
    brand: 'OPPO',
    name: 'OPPO 5G CPE Series',
    models: ['OPPO 5G CPE T1a', 'OPPO 5G CPE T2'],
    status: 'upcoming',
    expectedLevel: 'medium',
    expectedLevelAr: 'دعم متوسط (قريباً)',
    eta: 'الإصدار v8.1',
    plannedFeatures: 'قراءة جودة إشارة 5G، عرض الأجهزة، إعدادات الواي فاي، وإعادة التشغيل.'
  },
  {
    id: 'huawei_harmony_ax',
    brand: 'Huawei Mesh',
    name: 'Huawei AX3 / WS5200 / Mesh 3 (HarmonyOS)',
    models: ['AX3 Quad-Core', 'AX3 Pro', 'Mesh 3', 'Mesh 7', 'WS5200'],
    status: 'upcoming',
    expectedLevel: 'medium',
    expectedLevelAr: 'دعم متوسط (قريباً)',
    eta: 'الإصدار v8.2',
    plannedFeatures: 'تزامن مباشر لقنوات DualMesh Shield™ وحظر الأجهزة مع الراوتر الأساسي عبر HarmonyOS JSON API.'
  }
];

function cleanBaseUrl(raw = 'http://192.168.8.1') {
  const s = String(raw || 'http://192.168.8.1').trim();
  const withProto = /^https?:\/\//i.test(s) ? s : `http://${s}`;
  return withProto.replace(/\/+$/, '');
}

function parseNum(v) {
  if (v === undefined || v === null || v === '') return null;
  const m = String(v).match(/-?\d+(\.\d+)?/);
  return m ? parseFloat(m[0]) : null;
}

// ---------- ZTE 5G CPE Real GoForm Driver (MC801A / MC888 / MC888 Pro / MC889) ----------
class Zte5gClient {
  constructor(host, password = '') {
    this.baseUrl = cleanBaseUrl(host);
    this.password = password;
    this.cookie = '';
  }

  _headers(isPost = false) {
    const h = {
      Referer: `${this.baseUrl}/index.html`,
      'X-Requested-With': 'XMLHttpRequest'
    };
    if (this.cookie) h.Cookie = this.cookie;
    if (isPost) h['Content-Type'] = 'application/x-www-form-urlencoded; charset=UTF-8';
    return h;
  }

  _captureCookie(res) {
    const setCookies = res.headers.getSetCookie ? res.headers.getSetCookie() : (res.headers.get('set-cookie') ? [res.headers.get('set-cookie')] : []);
    for (const c of setCookies) {
      const kv = c.split(';')[0].trim();
      if (kv) this.cookie = kv;
    }
  }

  async getCmd(cmdList) {
    const url = `${this.baseUrl}/goform/goform_get_cmd_process?isTest=false&cmd=${encodeURIComponent(cmdList)}&multi_data=1&_=${Date.now()}`;
    const res = await fetch(url, { headers: this._headers(false), signal: AbortSignal.timeout(4500) });
    this._captureCookie(res);
    return res.json();
  }

  async setCmd(params = {}) {
    const body = new URLSearchParams({ isTest: 'false', ...params }).toString();
    const res = await fetch(`${this.baseUrl}/goform/goform_set_cmd_process`, {
      method: 'POST',
      headers: this._headers(true),
      body,
      signal: AbortSignal.timeout(5000)
    });
    this._captureCookie(res);
    return res.json().catch(() => ({ result: res.ok ? 'success' : 'failure' }));
  }

  async login() {
    if (!this.password) return false;
    const ldRes = await this.getCmd('LD').catch(() => ({}));
    const ld = ldRes.LD || '';
    const passSha = crypto.createHash('sha256').update(this.password).digest('hex').toUpperCase();
    const finalPass = ld
      ? crypto.createHash('sha256').update(passSha + ld).digest('hex').toUpperCase()
      : Buffer.from(this.password).toString('base64');
    const r = await this.setCmd({ goformId: 'LOGIN', password: finalPass });
    return r.result === '0' || r.result === 'success';
  }

  async getTelemetry() {
    const keys = [
      'network_type', 'network_provider', 'wa_inner_version', 'model_name',
      'wan_ipaddr', 'wan_active_band', 'lte_pci', 'cell_id',
      'lte_rsrp', 'lte_rsrq', 'lte_snr', 'nr5g_rsrp', 'nr5g_snr', 'nr5g_rsrq',
      'nr5g_action_band', 'nr5g_pci', 'realtime_rx_thrpt', 'realtime_tx_thrpt',
      'monthly_rx_bytes', 'monthly_tx_bytes', 'ppp_status', 'wifi_onoff_state'
    ].join(',');
    const d = await this.getCmd(keys);
    const nrrsrp = parseNum(d.nr5g_rsrp);
    const nrsinr = parseNum(d.nr5g_snr);
    const rsrp = parseNum(d.lte_rsrp);
    const sinr = parseNum(d.lte_snr);
    const is5G = String(d.network_type || '').toUpperCase().includes('5G') || nrrsrp !== null;
    let qualityScore = 60;
    if (is5G && nrsinr !== null && nrrsrp !== null) {
      const s1 = Math.max(0, Math.min(100, ((nrsinr + 5) / 30) * 100));
      const s2 = Math.max(0, Math.min(100, ((nrrsrp + 115) / 55) * 100));
      qualityScore = Math.round(s1 * 0.65 + s2 * 0.35);
    } else if (sinr !== null && rsrp !== null) {
      const s1 = Math.max(0, Math.min(100, ((sinr + 10) / 30) * 100));
      const s2 = Math.max(0, Math.min(100, ((rsrp + 115) / 55) * 100));
      qualityScore = Math.max(10, Math.round(s1 * 0.65 + s2 * 0.35) - 18);
    }
    return {
      timestamp: Date.now(),
      driver: 'zte_5g',
      connected: d.ppp_status === 'ipv4_connected' || d.ppp_status === 'ipv4_ipv6_connected' || !!d.wan_ipaddr,
      is5G,
      networkBadge: is5G ? '5G NSA/SA (ZTE)' : (d.network_type || '4G LTE'),
      qualityScore,
      device: {
        name: d.model_name || 'ZTE 5G CPE',
        model: d.model_name || 'ZTE 5G CPE',
        software: d.wa_inner_version || '',
        wanIp: d.wan_ipaddr || ''
      },
      rf: {
        carrier: d.network_provider || '5G Carrier',
        band4G: d.wan_active_band || '',
        pci: d.lte_pci || d.nr5g_pci || '',
        cellId: d.cell_id || '',
        rsrp,
        sinr,
        rsrq: parseNum(d.lte_rsrq),
        nrrsrp,
        nrsinr,
        nrrsrq: parseNum(d.nr5g_rsrq),
        nrBand: d.nr5g_action_band || ''
      },
      traffic: {
        dlMbps: +(((parseNum(d.realtime_rx_thrpt) || 0) * 8) / 1e6).toFixed(2),
        ulMbps: +(((parseNum(d.realtime_tx_thrpt) || 0) * 8) / 1e6).toFixed(2),
        monthGB: +(((parseNum(d.monthly_rx_bytes) || 0) + (parseNum(d.monthly_tx_bytes) || 0)) / 1e9).toFixed(1)
      }
    };
  }

  async getDevices() {
    const d = await this.getCmd('station_list').catch(() => ({}));
    const list = Array.isArray(d.station_list) ? d.station_list : [];
    return list.map((s) => ({
      ip: s.ip_addr || '',
      mac: String(s.mac_addr || '').toUpperCase(),
      hostname: s.hostname || s.ip_addr || 'Device',
      displayName: s.hostname || s.ip_addr || 'Device',
      active: true,
      interfaceType: 'Wireless',
      connectionBadge: 'Wi-Fi (ZTE)',
      downKbps: 0,
      upKbps: 0
    }));
  }

  async lockBands(lteBands = ['1', '3']) {
    await this.login().catch(() => {});
    const mask = lteBands.join('+');
    return this.setCmd({ goformId: 'SET_LOCK_BAND', is_lte_band_lock: '1', lte_band_lock: mask });
  }

  async reboot() {
    await this.login().catch(() => {});
    return this.setCmd({ goformId: 'REBOOT_DEVICE' });
  }
}

// ---------- TP-Link Probe & Gateway Adapter (NX200 / NX510v / Archer AX / MR600) ----------
class TpLinkClient {
  constructor(host, password = '') {
    this.baseUrl = cleanBaseUrl(host);
    this.password = password;
  }

  async probe() {
    try {
      const res = await fetch(`${this.baseUrl}/`, { signal: AbortSignal.timeout(3000) });
      const html = await res.text();
      const isTp = /tp-link|tplink|archer|deco|su\.min\.js|webpages\/login/i.test(html);
      const titleM = html.match(/<title>([^<]+)<\/title>/i);
      return {
        detected: isTp,
        model: titleM ? titleM[1].trim() : 'TP-Link Router',
        status: res.status
      };
    } catch {
      return { detected: false };
    }
  }
}

// ---------- Auto-Detector across all supported router families ----------
async function detectRouterFamily(host = 'http://192.168.8.1') {
  const base = cleanBaseUrl(host);

  // 1. Check Huawei / Brovi / Zowee HiLink XML API
  try {
    const r = await fetch(`${base}/api/webserver/SesTokInfo`, { signal: AbortSignal.timeout(2800) });
    if (r.ok) {
      const xml = await r.text();
      if (xml.includes('<SesInfo>')) {
        let model = 'Huawei HiLink Router';
        try {
          const bRes = await fetch(`${base}/api/device/basic_information`, { signal: AbortSignal.timeout(2200) });
          const bXml = await bRes.text();
          const m = bXml.match(/<devicename>([^<]+)<\/devicename>/i);
          if (m) model = m[1].trim();
        } catch {}
        const isBrovi = /h155|h158|h153|zowee|brovi/i.test(model);
        const cat = SUPPORTED_ROUTERS_CATALOG.find((c) => c.id === (isBrovi ? 'brovi_zowee' : 'huawei_hilink'));
        return {
          reachable: true,
          host: base,
          driverId: cat.id,
          brand: cat.brand,
          model,
          level: cat.level,
          levelAr: cat.levelAr,
          coveragePct: cat.coveragePct,
          protocol: cat.protocol,
          features: cat.features
        };
      }
    }
  } catch {}

  // 2. Check Brovi / Huawei HarmonyOS JSON API
  try {
    const r = await fetch(`${base}/api/system/deviceinfo`, { signal: AbortSignal.timeout(2500) });
    if (r.ok) {
      const info = await r.json().catch(() => null);
      if (info && info.DeviceName) {
        const cat = SUPPORTED_ROUTERS_CATALOG.find((c) => c.id === 'brovi_zowee');
        return {
          reachable: true,
          host: base,
          driverId: 'brovi_zowee',
          brand: cat.brand,
          model: info.DeviceName,
          level: cat.level,
          levelAr: cat.levelAr,
          coveragePct: cat.coveragePct,
          protocol: 'Brovi / HarmonyOS JSON API',
          features: cat.features
        };
      }
    }
  } catch {}

  // 3. Check ZTE 5G CPE GoForm API
  try {
    const r = await fetch(`${base}/goform/goform_get_cmd_process?isTest=false&cmd=model_name,network_type&multi_data=1`, {
      headers: { Referer: `${base}/index.html` },
      signal: AbortSignal.timeout(2800)
    });
    if (r.ok) {
      const j = await r.json().catch(() => null);
      if (j && (j.model_name !== undefined || j.network_type !== undefined)) {
        const cat = SUPPORTED_ROUTERS_CATALOG.find((c) => c.id === 'zte_5g');
        return {
          reachable: true,
          host: base,
          driverId: 'zte_5g',
          brand: 'ZTE',
          model: j.model_name || 'ZTE 5G CPE',
          level: cat.level,
          levelAr: cat.levelAr,
          coveragePct: cat.coveragePct,
          protocol: cat.protocol,
          features: cat.features
        };
      }
    }
  } catch {}

  // 4. Check TP-Link WebUI
  const tp = await new TpLinkClient(base).probe();
  if (tp.detected) {
    const cat = SUPPORTED_ROUTERS_CATALOG.find((c) => c.id === 'tplink');
    return {
      reachable: true,
      host: base,
      driverId: 'tplink',
      brand: 'TP-Link',
      model: tp.model,
      level: cat.level,
      levelAr: cat.levelAr,
      coveragePct: cat.coveragePct,
      protocol: cat.protocol,
      features: cat.features
    };
  }

  // 5. Fallback Universal Mode
  const uni = SUPPORTED_ROUTERS_CATALOG.find((c) => c.id === 'universal');
  let reachable = false;
  try {
    const r = await fetch(`${base}/`, { signal: AbortSignal.timeout(2200) });
    reachable = r.status < 500;
  } catch {}
  return {
    reachable,
    host: base,
    driverId: 'universal',
    brand: 'Universal',
    model: reachable ? `راوتر عام (${base})` : 'غير متصل بالراوتر',
    level: uni.level,
    levelAr: uni.levelAr,
    coveragePct: uni.coveragePct,
    protocol: uni.protocol,
    features: uni.features
  };
}

function getRouterCatalogPayload(activeDriver = 'auto', detected = null) {
  return {
    activeDriver,
    detected,
    supported: SUPPORTED_ROUTERS_CATALOG,
    upcoming: UPCOMING_ROUTERS_ROADMAP,
    counts: {
      supported: SUPPORTED_ROUTERS_CATALOG.length,
      full: SUPPORTED_ROUTERS_CATALOG.filter((r) => r.level === 'full').length,
      medium: SUPPORTED_ROUTERS_CATALOG.filter((r) => r.level === 'medium').length,
      low: SUPPORTED_ROUTERS_CATALOG.filter((r) => r.level === 'low').length,
      upcoming: UPCOMING_ROUTERS_ROADMAP.length
    }
  };
}

module.exports = {
  SUPPORTED_ROUTERS_CATALOG,
  UPCOMING_ROUTERS_ROADMAP,
  Zte5gClient,
  TpLinkClient,
  detectRouterFamily,
  getRouterCatalogPayload
};

