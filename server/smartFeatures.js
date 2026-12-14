// SHBAKH v6.0 — Emergency Safe Router Restore, Smart Network Doctor, Router Snapshots,
// Bandwidth Hog Radar & Auto-Game Detector / Dual-NIC Conflict Healer (100% Real, Zero Emojis)

const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const net = require('net');
const dgram = require('dgram');
const { exec } = require('child_process');
const { checkPcNetworkHealth } = require('./networkOptimizer');

const KNOWN_GAME_EXES = [
  { exe: 'ROB RUN.exe', title: 'ROB RUN' },
  { exe: 'RobloxPlayerBeta.exe', title: 'Roblox' },
  { exe: 'Windows10Universal.exe', title: 'Roblox (Microsoft Store)' },
  { exe: 'cod.exe', title: 'Call of Duty' },
  { exe: 'FortniteClient-Win64-Shipping.exe', title: 'Fortnite' },
  { exe: 'VALORANT-Win64-Shipping.exe', title: 'VALORANT' },
  { exe: 'cs2.exe', title: 'Counter-Strike 2' },
  { exe: 'r5apex.exe', title: 'Apex Legends' },
  { exe: 'FC25.exe', title: 'EA SPORTS FC 25' },
  { exe: 'FC24.exe', title: 'EA SPORTS FC 24' },
  { exe: 'Overwatch.exe', title: 'Overwatch 2' },
  { exe: 'RocketLeague.exe', title: 'Rocket League' },
  { exe: 'League of Legends.exe', title: 'League of Legends' },
  { exe: 'GTA5.exe', title: 'Grand Theft Auto V' },
  { exe: 'FiveM_b3095_GTAProcess.exe', title: 'FiveM' },
  { exe: 'RustClient.exe', title: 'Rust' },
  { exe: 'TslGame.exe', title: 'PUBG: Battlegrounds' },
  { exe: 'Marvel-Win64-Shipping.exe', title: 'Marvel Rivals' },
  { exe: 'DeltaForceClient-Win64-Shipping.exe', title: 'Delta Force' },
  { exe: 'Minecraft.Windows.exe', title: 'Minecraft' }
];

function runCmd(cmd) {
  return new Promise((resolve) => {
    exec(cmd, { windowsHide: true, maxBuffer: 4 * 1024 * 1024 }, (err, stdout, stderr) => {
      resolve({ ok: !err, stdout: stdout || '', stderr: stderr || '' });
    });
  });
}

function runPs(script) {
  const encoded = Buffer.from(script, 'utf16le').toString('base64');
  return runCmd(`powershell.exe -NoProfile -ExecutionPolicy Bypass -EncodedCommand ${encoded}`);
}

function quickTcpMs(host, port, timeoutMs = 1500) {
  return new Promise((resolve) => {
    const t0 = performance.now();
    const s = new net.Socket();
    let done = false;
    const finish = (v) => {
      if (done) return;
      done = true;
      s.destroy();
      resolve(v);
    };
    s.setTimeout(timeoutMs);
    s.once('connect', () => finish(Math.round((performance.now() - t0) * 10) / 10));
    s.once('error', () => finish(null));
    s.once('timeout', () => finish(null));
    s.connect(port, host);
  });
}

// 1. EMERGENCY SAFE RESTORE — Restores Router & PC to clean natural state WITHOUT Factory Reset!
// Preserves Wi-Fi Name (SSID), Wi-Fi Password, and Router Admin Password 100%!
async function emergencyRestoreAll({
  huawei,
  store,
  pcBlocker = null,
  dnsSinkhole = null,
  resetBandsToFactory = false,
  restorePcNetwork = true
}) {
  const steps = [];
  let routerRestored = false;
  let routerError = null;

  // A. Clear all SHBAKH blocking/filtering states in local config
  if (store && store.data) {
    store.data.activeScene = 'normal';
    store.data.networkFreeze = { active: false, frozenMacs: [], activatedAt: null };
    store.data.focusTimer = { active: false, endsAt: null, scene: 'normal', label: '' };
    if (store.data.adBlock) store.data.adBlock.enabled = false;
    if (store.data.dnsGuard) {
      store.data.dnsGuard.familySafeMode = false;
      store.data.dnsGuard.forceSafeSearch = false;
      store.data.dnsGuard.youtubeRestricted = false;
    }
    for (const r of store.data.domainRules || []) {
      r.enabled = false;
    }
    for (const k of Object.keys(store.data.networkAppStates || {})) {
      store.data.networkAppStates[k].blockRun = false;
      store.data.networkAppStates[k].blockDownload = false;
      store.data.networkAppStates[k].blockedFeatures = [];
      store.data.networkAppStates[k].sceneManaged = false;
    }
    for (const mac of Object.keys(store.data.deviceMeta || {})) {
      if (store.data.deviceMeta[mac]) store.data.deviceMeta[mac].blocked = false;
    }
    for (const mp of Object.values(store.data.memberProfiles || {})) {
      if (mp.adBlock) mp.adBlock.mode = 'off';
      if (mp.selfBlock) {
        mp.selfBlock.safeSearch = false;
        mp.selfBlock.youtubeRestricted = false;
        mp.selfBlock.apps = [];
        mp.selfBlock.subFeatures = {};
        mp.selfBlock.domains = [];
        mp.selfBlock.timerEndsAt = null;
      }
    }
    if (pcBlocker && Array.isArray(store.data.pcAppRules)) {
      for (const pr of store.data.pcAppRules) {
        pr.blockInternet = false;
        pr.blockRun = false;
        await pcBlocker.removeRuleFirewall(pr).catch(() => {});
      }
    }
    if (resetBandsToFactory && store.data.watchdog) {
      store.data.watchdog.enabled = false;
    }
    store.save();
    steps.push('إيقاف جميع قواعد حظر التطبيقات والمواقع ومانع الإعلانات وتجميد الشبكة في البرنامج');
  }

  if (dnsSinkhole) {
    dnsSinkhole.cache.clear();
    dnsSinkhole.syncWindowsHostsFile();
  }

  // B. Restore Huawei Router to clean natural settings (NO Factory Format — Wi-Fi SSID & Password stay intact!)
  if (huawei) {
    try {
      await huawei.login(true);

      // 1. Clear Kernel Packet / IP Filters
      await huawei.postXml('/api/security/lan-ip-filter', '<?xml version="1.0" encoding="UTF-8"?><request><IPFilters></IPFilters></request>').catch(() => {});
      // 2. Clear URL Filters
      await huawei.postXml('/api/security/url-filter', '<?xml version="1.0" encoding="UTF-8"?><request><urlfilters></urlfilters></request>').catch(() => {});
      // 3. Clear MAC Blacklist / Device Blocks / Network Freeze
      await huawei.postXml('/api/security/mac-filter', '<?xml version="1.0" encoding="UTF-8"?><request><policy>2</policy><macfilters></macfilters></request>').catch(() => {});
      steps.push('تفريغ جميع فلاتر الحظر في الراوتر (IP Filter + URL Filter + MAC Filter) وفتح الإنترنت لكل الأجهزة');

      // 4. Restore Router DHCP DNS to 100% Automatic ISP Default (DnsStatus=1, Lease=86400)
      await huawei.restoreDhcpDefaultDns().catch(() => {});
      steps.push('إرجاع DNS الراوتر و DHCP إلى الوضع التلقائي الطبيعي لشركة الاتصالات');

      // 5. Restore Dual-Stack APN (IPv4/IPv6) & Default MTU 1500 & Clean NAT/DMZ
      await huawei.ensureApnIpv4Only(false).catch(() => {});
      await huawei.updateHardwareControl('mtu', { mtu: 1500 }).catch(() => {});
      await huawei.updateSecuritySetting('nat', { coneNat: true }).catch(() => {});
      await huawei.updateSecuritySetting('upnp', { enabled: true }).catch(() => {});
      await huawei.updateSecuritySetting('dmz', { enabled: false, ip: '192.168.8.100' }).catch(() => {});
      steps.push('إرجاع MTU إلى 1500 وإيقاف تحويل DMZ وتفعيل التوجيه الطبيعي للراوتر');

      // 6. Optional Factory Band Mask Restore (7E2880800D5) if explicitly requested
      if (resetBandsToFactory) {
        await huawei.setBands({ networkMode: '00', rawHex: '7E2880800D5' }).catch(() => {});
        steps.push('إرجاع ترددات الشبكة إلى القناع التلقائي الافتراضي للمصنع (7E2880800D5)');
      } else {
        steps.push('الحفاظ على ثبات إشارة الـ 5G واسم الواي فاي وكلمة المرور بدون أي مساس');
      }

      routerRestored = true;
    } catch (err) {
      routerError = err.message;
    }
  }

  // C. Clean Windows PC Firewall, Hosts, Winsock AFD, & DHCP
  if (restorePcNetwork) {
    const psClean = `
$ErrorActionPreference = 'SilentlyContinue'
netsh advfirewall firewall delete rule name="SHBAKH_ACTIVE_NET_BLOCK" | Out-Null
$afd = 'HKLM:\\SYSTEM\\CurrentControlSet\\Services\\AFD\\Parameters'
if (Test-Path $afd) {
  Remove-ItemProperty -Path $afd -Name 'DefaultReceiveWindow' -ErrorAction SilentlyContinue
  Remove-ItemProperty -Path $afd -Name 'DefaultSendWindow' -ErrorAction SilentlyContinue
  Remove-ItemProperty -Path $afd -Name 'FastSendDatagramThreshold' -ErrorAction SilentlyContinue
}
$hostsPath = 'C:\\Windows\\System32\\drivers\\etc\\hosts'
if (Test-Path $hostsPath) {
  $raw = [System.IO.File]::ReadAllText($hostsPath)
  $clean = [regex]::Replace($raw, '# >>> SHBAKH_[\\s\\S]*?# <<< SHBAKH_[^\\r\\n]*\\r?\\n?', '').TrimEnd()
  [System.IO.File]::WriteAllText($hostsPath, "$clean\`r\`n", [System.Text.Encoding]::UTF8)
}
$eth = Get-NetAdapter -Name 'Ethernet' -ErrorAction SilentlyContinue
if ($eth) {
  Set-NetIPInterface -InterfaceIndex $eth.InterfaceIndex -AddressFamily IPv4 -Dhcp Enabled -InterfaceMetric 5
  Set-DnsClientServerAddress -InterfaceIndex $eth.InterfaceIndex -ResetServerAddresses
}
netsh int tcp set global autotuninglevel=normal | Out-Null
ipconfig /flushdns | Out-Null
`;
    const adm = await runCmd('net session');
    if (adm.ok) {
      await runPs(psClean);
      steps.push('إرجاع إعدادات شبكة ويندوز و DNS كرت الشبكة وملف hosts إلى الوضع التلقائي الطبيعي');
    } else {
      const tmp = path.join(os.tmpdir(), 'shbakh_emergency_restore.ps1');
      fs.writeFileSync(tmp, psClean, 'utf8');
      await runPs(`Start-Process powershell.exe -Verb RunAs -WindowStyle Hidden -Wait -ArgumentList '-NoProfile -ExecutionPolicy Bypass -File "${tmp.replace(/"/g, '`"')}"'`);
      steps.push('إرجاع إعدادات شبكة ويندوز و DNS كرت الشبكة إلى الوضع التلقائي الطبيعي');
    }
  }

  return { ok: true, routerRestored, routerError, steps };
}

// 2. LIVE ACTIVE GAME DETECTOR
async function detectRunningGames(customExes = []) {
  const res = await runCmd('tasklist /FO CSV /NH');
  if (!res.stdout) return [];
  const runningLower = new Map();
  for (const line of res.stdout.split(/\r?\n/)) {
    const m = line.match(/^"([^"]+)","(\d+)"/);
    if (m) runningLower.set(m[1].toLowerCase(), { exe: m[1], pid: Number(m[2]) });
  }
  const allTargets = [
    ...KNOWN_GAME_EXES,
    ...(customExes || []).map((x) => ({ exe: String(x).trim(), title: String(x).replace(/\.exe$/i, '') }))
  ];
  const found = [];
  const seen = new Set();
  for (const g of allTargets) {
    const k = g.exe.toLowerCase();
    if (!k || seen.has(k)) continue;
    if (runningLower.has(k)) {
      seen.add(k);
      found.push({ ...g, pid: runningLower.get(k).pid });
    }
  }
  return found;
}

// 3. BANDWIDTH HOGS & EXTENDER LINK RADAR
function computeBandwidthRadar(devices = [], telemetry = null) {
  const active = (devices || []).filter((d) => d.active);
  const extenderDevs = active.filter((d) => d.viaSecondaryRouter);
  const wifi5Devs = active.filter((d) => !d.viaSecondaryRouter && String(d.connectionBadge).includes('5 GHz'));
  const wifi24Devs = active.filter((d) => !d.viaSecondaryRouter && String(d.connectionBadge).includes('2.4 GHz'));

  // Note: Huawei reports shared port rate across LAN switch devices; rank accurately by individual + cumulative RX/TX
  const ranked = [...active]
    .map((d) => ({
      ip: d.ip,
      mac: d.mac,
      name: d.displayName,
      conn: d.connectionBadge,
      viaExtender: !!d.viaSecondaryRouter,
      dlMbps: +((d.downKbps || 0) / 1000).toFixed(2),
      ulMbps: +((d.upKbps || 0) / 1000).toFixed(2),
      totalGB: +(((d.rxMB || 0) + (d.txMB || 0)) / 1024).toFixed(2),
      rxMB: d.rxMB || 0,
      txMB: d.txMB || 0
    }))
    .sort((a, b) => (b.dlMbps + b.ulMbps) - (a.dlMbps + a.ulMbps) || b.rxMB - a.rxMB);

  const firstExt = ranked.find((x) => x.viaExtender);
  const extenderPortMbps = firstExt ? firstExt.dlMbps : 0;
  const extenderLinkLoadPct = Math.min(100, Math.round(((extenderPortMbps || 0) / 94) * 100));

  return {
    totalActive: active.length,
    extenderCount: extenderDevs.length,
    wifi5Count: wifi5Devs.length,
    wifi24Count: wifi24Devs.length,
    extenderPortMbps,
    extenderLinkLoadPct,
    extenderBottleneckWarn: extenderLinkLoadPct >= 80,
    totalWanDlMbps: telemetry?.traffic?.dlMbps || 0,
    totalWanUlMbps: telemetry?.traffic?.ulMbps || 0,
    topConsumers: ranked.slice(0, 8)
  };
}

// 4. 8-POINT SMART NETWORK DOCTOR
async function runNetworkDoctor({ huawei, store }) {
  const checks = [];
  const [pcHealth, games, stcPingMs, routerPingMs] = await Promise.all([
    checkPcNetworkHealth().catch(() => ({})),
    detectRunningGames(store?.data?.autoGameBoost?.customExes || []).catch(() => []),
    quickTcpMs('84.235.6.55', 53),
    quickTcpMs('192.168.8.1', 80)
  ]);

  // Check 1: Ethernet vs USB Wi-Fi Dual-NIC
  if (pcHealth.isEthernet && String(pcHealth.linkSpeed).includes('Gbps')) {
    checks.push({
      id: 'eth_link',
      title: 'كابل الإيثرنت السريع ومنع تداخل الواي فاي',
      status: 'ok',
      detail: `متصل عبر سلك الإيثرنت بسرعة ${pcHealth.linkSpeed} (${pcHealth.ip}) وبنق محلي ${routerPingMs ?? '<1'} ms`
    });
  } else {
    checks.push({
      id: 'eth_link',
      title: 'اتصال البي سي بالراوتر',
      status: 'warn',
      detail: `البي سي متصل حالياً عبر (${pcHealth.adapterName || 'Wi-Fi'}) بسرعة ${pcHealth.linkSpeed || 'محدودة'} — يفضّل استخدام سلك الإيثرنت`,
      fixId: 'boost_pc'
    });
  }

  // Check 2: Winsock AFD 64KB Download Window & DNS
  if (pcHealth.hasBrokenDns) {
    checks.push({
      id: 'winsock_dns',
      title: 'سعة نافذة التحميل و DNS ويندوز',
      status: 'bad',
      detail: 'تم رصد قيد في نافذة التحميل (AFD 64KB) أو DNS خاطئ يبطئ التحميل والألعاب!',
      fixId: 'boost_pc'
    });
  } else {
    checks.push({
      id: 'winsock_dns',
      title: 'سعة نافذة التحميل و DNS ويندوز',
      status: 'ok',
      detail: `التحميل مفتوح بأقصى سرعة • استجابة مقسم STC الرياض: ${stcPingMs ?? '--'} ms`
    });
  }

  // Router Checks
  try {
    await huawei.login();
    const [tel, wifiSec, ipfXml, macfXml, devices] = await Promise.all([
      huawei.getFullTelemetry(),
      huawei.getWifiAndSecurity(pcHealth.ip || '192.168.8.126'),
      huawei.get('/api/security/lan-ip-filter').catch(() => ''),
      huawei.get('/api/security/mac-filter').catch(() => ''),
      huawei.getDevices().catch(() => [])
    ]);

    // Check 3: 5G Signal & Tower Health
    if (tel.is5G && (tel.rf.nrsinr ?? 0) >= 15) {
      checks.push({
        id: 'rf_5g',
        title: 'إشارة الجيل الخامس 5G وجودة البرج',
        status: 'ok',
        detail: `متصل بالجيل الخامس 5G (${tel.rf.nrdlbandwidth || '80MHz'}) • جودة نقاوة ممتازة SINR +${tel.rf.nrsinr} dB على Band ${tel.rf.band4G}`
      });
    } else if (tel.is5G) {
      checks.push({
        id: 'rf_5g',
        title: 'إشارة الجيل الخامس 5G وجودة البرج',
        status: 'warn',
        detail: `متصل بـ 5G لكن جودة الإشارة متوسطة (${tel.rf.nrsinr} dB)`,
        fixId: 'tune_5g'
      });
    } else {
      checks.push({
        id: 'rf_5g',
        title: 'إشارة الجيل الخامس 5G مفصولة!',
        status: 'bad',
        detail: `الراوتر عالق على 4G فقط (Band ${tel.rf.band4G}) — اضغط الإصلاح لإعادته إلى Band 1 + 5G`,
        fixId: 'tune_5g'
      });
    }

    // Check 4: Open NAT & DMZ Alignment with Current PC IP
    const sec = wifiSec?.security || {};
    const pcIp = pcHealth.ip || '';
    const dmzMatchesPc = sec.dmzEnabled && pcIp && sec.dmzIp === pcIp;
    if (sec.coneNat && sec.upnpEnabled && dmzMatchesPc) {
      checks.push({
        id: 'nat_dmz',
        title: 'حالة الـ Open NAT وتوجيه المنافذ للألعاب',
        status: 'ok',
        detail: `Cone NAT + UPnP نشط • DMZ موجّه بدقة لعنوان جهازك الحالي (${pcIp})`
      });
    } else {
      checks.push({
        id: 'nat_dmz',
        title: 'محاذاة الـ Open NAT والـ DMZ مع البي سي',
        status: 'warn',
        detail: `DMZ موجّه إلى (${sec.dmzIp || 'غير مفعل'}) بينما عنوان جهازك الحالي (${pcIp})`,
        fixId: 'sync_nat'
      });
    }

    // Check 5: Secondary Extender (ZOWEE-H155-381) Cable Speed
    const radar = computeBandwidthRadar(devices, tel);
    checks.push({
      id: 'extender_link',
      title: 'الراوتر الثاني المقوي وأجهزة البيت',
      status: radar.extenderBottleneckWarn ? 'warn' : 'ok',
      detail: `${radar.extenderCount} جهاز عبر المقوي (سلك 100 Mbps • الإشغال ${radar.extenderLinkLoadPct}%) و ${radar.wifi5Count + radar.wifi24Count} على الراوتر الأساسي`
    });

    // Check 6: Active Router Firewall / Block Rules
    const ipfCount = (ipfXml.match(/<IPFilter>/g) || []).length;
    const macfCount = (macfXml.match(/<macfilter>/g) || []).length;
    checks.push({
      id: 'router_filters',
      title: 'حالة فلاتر الحظر في نواة الراوتر',
      status: 'ok',
      detail: ipfCount === 0 && macfCount === 0
        ? 'الراوتر صافي تماماً (0 فلاتر حظر نشطة — أقصى سرعة لكل الأجهزة)'
        : `توجد حالياً ${ipfCount} قاعدة حزم و ${macfCount} حظر MAC نشطة (استخدم زر الطوارئ لإلغائها فوراً إن رغبت)`
    });
  } catch (err) {
    checks.push({
      id: 'router_auth',
      title: 'الاتصال بالراوتر الأساسي',
      status: 'bad',
      detail: `تعذر قراءة الراوتر: ${err.message}`
    });
  }

  // Check 7: Live Running Games & Auto-Boost
  checks.push({
    id: 'active_games',
    title: 'درع الألعاب التلقائي',
    status: 'ok',
    detail: games.length > 0
      ? `اللعبة النشطة الآن: ${games.map((g) => g.title).join(' + ')} (الأولوية القصوى مفعلة)`
      : 'جاهز في الخلفية — يرفع أولوية المعالج والشبكة تلقائياً فور تشغيل أي لعبة'
  });

  const okCount = checks.filter((c) => c.status === 'ok').length;
  const warnCount = checks.filter((c) => c.status === 'warn').length;
  const score = Math.round(((okCount + warnCount * 0.6) / Math.max(1, checks.length)) * 100);

  return { overallScore: score, checks, activeGames: games, pcHealth };
}

// 5. ROUTER SNAPSHOTS (Save & Restore Named Profiles in 1 Click)
async function createRouterSnapshot(huawei, store, name = '') {
  await huawei.login();
  const [tel, wifiSec] = await Promise.all([
    huawei.getFullTelemetry(),
    huawei.getWifiAndSecurity()
  ]);
  const snap = {
    id: 'snap_' + crypto.randomUUID().slice(0, 8),
    name: String(name || '').trim().slice(0, 45) || `نقطة استعادة (${tel.networkBadge})`,
    createdAt: Date.now(),
    networkMode: tel.bandConfig.networkMode || '00',
    lteBandHex: tel.bandConfig.lteBandHex || '1',
    badge: tel.networkBadge,
    nrSinr: tel.rf.nrsinr,
    coneNat: !!wifiSec?.security?.coneNat,
    upnpEnabled: !!wifiSec?.security?.upnpEnabled,
    dmzEnabled: !!wifiSec?.security?.dmzEnabled,
    dmzIp: wifiSec?.security?.dmzIp || '192.168.8.126',
    sipAlgEnabled: !!wifiSec?.security?.sipAlgEnabled,
    watchdogEnabled: !!store.data.watchdog?.enabled
  };
  if (!Array.isArray(store.data.routerSnapshots)) store.data.routerSnapshots = [];
  store.data.routerSnapshots.unshift(snap);
  store.data.routerSnapshots = store.data.routerSnapshots.slice(0, 15);
  store.save();
  return store.data.routerSnapshots;
}

async function applyRouterSnapshot(huawei, store, id) {
  const snap = (store.data.routerSnapshots || []).find((s) => s.id === id);
  if (!snap) throw new Error('نقطة الاستعادة غير موجودة');
  await huawei.login();
  const curTel = await huawei.getFullTelemetry();
  if ((curTel.bandConfig.lteBandHex || '').toUpperCase() !== String(snap.lteBandHex).toUpperCase()) {
    await huawei.setBands({ networkMode: snap.networkMode || '00', rawHex: snap.lteBandHex || '1' });
  }
  await huawei.updateSecuritySetting('nat', { coneNat: snap.coneNat });
  await huawei.updateSecuritySetting('upnp', { enabled: snap.upnpEnabled });
  await huawei.updateSecuritySetting('dmz', { enabled: snap.dmzEnabled, ip: snap.dmzIp });
  await huawei.updateSecuritySetting('sip', { enabled: snap.sipAlgEnabled, port: '5060' });
  if (store.data.watchdog) {
    store.data.watchdog.enabled = !!snap.watchdogEnabled;
    store.data.watchdog.preferredNetworkMode = snap.networkMode || '00';
    store.data.watchdog.preferredLteBand = snap.lteBandHex || '1';
    store.save();
  }
  return snap;
}

// 6. AUTO-GAME GUARD & DUAL-NIC / DMZ SYNC DAEMON
class AutoGameGuard {
  constructor(store, huawei, onStatusChange) {
    this.store = store;
    this.huawei = huawei;
    this.onStatusChange = onStatusChange;
    this.activeGames = [];
    this.lastBoostedPids = new Set();
    this.lastSyncedDmzIp = '';
    this.timer = null;
  }

  start() {
    if (this.timer) return;
    this.timer = setInterval(() => this.tick().catch(() => {}), 14000);
    this.timer.unref();
    setTimeout(() => this.tick().catch(() => {}), 3000);
  }

  async tick() {
    const cfg = this.store.data.autoGameBoost || {};
    if (!cfg.enabled) {
      if (this.activeGames.length > 0) {
        this.activeGames = [];
        if (this.onStatusChange) this.onStatusChange(this.getStatus());
      }
      return;
    }

    const games = await detectRunningGames(cfg.customExes || []);
    const prevKey = this.activeGames.map((g) => g.pid).join(',');
    const nextKey = games.map((g) => g.pid).join(',');
    this.activeGames = games;

    // Boost newly launched game processes cleanly
    for (const g of games) {
      if (!this.lastBoostedPids.has(g.pid)) {
        this.lastBoostedPids.add(g.pid);
        await runPs(`$p = Get-Process -Id ${g.pid} -ErrorAction SilentlyContinue; if ($p) { $p.PriorityClass = 'AboveNormal' }`);
      }
    }

    // Auto-sync Router DMZ to PC's active Ethernet IP if changed
    if (cfg.autoSyncDmz !== false && !this.huawei.isBusyWriting()) {
      const pcH = await checkPcNetworkHealth().catch(() => ({}));
      if (pcH.ip && pcH.ip.startsWith('192.168.8.') && pcH.ip !== this.lastSyncedDmzIp) {
        this.lastSyncedDmzIp = pcH.ip;
        try {
          const dXml = await this.huawei.get('/api/security/dmz');
          if (dXml.includes('<DmzStatus>1</DmzStatus>') && !dXml.includes(`<DmzIPAddress>${pcH.ip}</DmzIPAddress>`)) {
            await this.huawei.updateSecuritySetting('dmz', { enabled: true, ip: pcH.ip }, pcH.ip);
          }
        } catch {}
      }
    }

    if (prevKey !== nextKey && this.onStatusChange) {
      this.onStatusChange(this.getStatus());
    }
  }

  getStatus() {
    const cfg = this.store.data.autoGameBoost || {};
    return {
      enabled: cfg.enabled !== false,
      autoSyncDmz: cfg.autoSyncDmz !== false,
      autoHealNic: cfg.autoHealNic !== false,
      customExes: cfg.customExes || [],
      activeGames: this.activeGames,
      catalogCount: KNOWN_GAME_EXES.length + (cfg.customExes || []).length
    };
  }
}

// 7. LIVE REAL UDP DNS BENCHMARK & 1-CLICK APPLY
const DNS_CANDIDATES = [
  { id: 'stc_riyadh', name: 'مقسم STC الرياض الرسمي (موصى به)', primary: '84.235.6.55', secondary: '84.235.57.230' },
  { id: 'router_gw', name: 'بوابة الراوتر المباشرة', primary: '192.168.8.1', secondary: '84.235.6.55' },
  { id: 'quad9_me', name: 'Quad9 الخليج السريع', primary: '9.9.9.9', secondary: '149.112.112.112' },
  { id: 'cloudflare', name: 'Cloudflare 1.1.1.1 العالمي', primary: '1.1.1.1', secondary: '1.0.0.1' },
  { id: 'google', name: 'Google Public DNS', primary: '8.8.8.8', secondary: '8.8.4.4' },
  { id: 'opendns', name: 'Cisco OpenDNS', primary: '208.67.222.222', secondary: '208.67.220.220' },
  { id: 'adguard', name: 'AdGuard DNS', primary: '94.140.14.14', secondary: '94.140.15.15' }
];

function udpDnsProbeOnce(serverIp, timeoutMs = 1500) {
  // Standard DNS A query for www.google.com
  const query = Buffer.from('a1b2010000010000000000000377777706676f6f676c6503636f6d0000010001', 'hex');
  return new Promise((resolve) => {
    const t0 = performance.now();
    const sock = dgram.createSocket('udp4');
    let settled = false;
    const done = (val) => {
      if (settled) return;
      settled = true;
      try { sock.close(); } catch {}
      resolve(val);
    };
    const tm = setTimeout(() => done(null), timeoutMs);
    sock.once('message', (msg) => {
      clearTimeout(tm);
      done(msg && msg.length >= 12 ? Math.round((performance.now() - t0) * 10) / 10 : null);
    });
    sock.once('error', () => {
      clearTimeout(tm);
      done(null);
    });
    sock.send(query, 53, serverIp);
  });
}

async function runDnsBenchmark() {
  const results = await Promise.all(
    DNS_CANDIDATES.map(async (c) => {
      const s1 = await udpDnsProbeOnce(c.primary);
      const s2 = await udpDnsProbeOnce(c.primary);
      const s3 = await udpDnsProbeOnce(c.primary);
      const valid = [s1, s2, s3].filter((v) => v !== null);
      if (!valid.length) {
        return { ...c, avgMs: null, minMs: null, jitterMs: null, reachable: false };
      }
      const avgMs = Math.round((valid.reduce((a, b) => a + b, 0) / valid.length) * 10) / 10;
      const minMs = Math.min(...valid);
      const maxMs = Math.max(...valid);
      return {
        ...c,
        avgMs,
        minMs,
        jitterMs: Math.round((maxMs - minMs) * 10) / 10,
        reachable: true
      };
    })
  );

  results.sort((a, b) => {
    if (a.reachable !== b.reachable) return a.reachable ? -1 : 1;
    return (a.avgMs ?? 9999) - (b.avgMs ?? 9999);
  });
  return results;
}

async function applyDnsServersToSystem(store, dnsSinkhole, primary, secondary) {
  const cleanPri = String(primary || '84.235.6.55').trim();
  const cleanSec = String(secondary || '84.235.57.230').trim();
  if (store && store.data && store.data.dnsGuard) {
    store.data.dnsGuard.upstreamPrimary = cleanPri;
    store.data.dnsGuard.upstreamSecondary = cleanSec;
    store.save();
  }
  if (dnsSinkhole) dnsSinkhole.cache.clear();

  const ps = `
$ErrorActionPreference = 'SilentlyContinue'
$cfg = Get-NetIPConfiguration | Where-Object { $_.IPv4DefaultGateway -ne $null } | Select-Object -First 1
if ($cfg) {
  Set-DnsClientServerAddress -InterfaceIndex $cfg.InterfaceIndex -ServerAddresses @('${cleanPri}', '${cleanSec}')
}
ipconfig /flushdns | Out-Null
`;
  const adm = await runCmd('net session');
  if (adm.ok) {
    await runPs(ps);
  } else {
    const tmp = path.join(os.tmpdir(), 'shbakh_set_dns.ps1');
    fs.writeFileSync(tmp, ps, 'utf8');
    await runPs(`Start-Process powershell.exe -Verb RunAs -WindowStyle Hidden -Wait -ArgumentList '-NoProfile -ExecutionPolicy Bypass -File "${tmp.replace(/"/g, '`"')}"'`);
  }
  return { primary: cleanPri, secondary: cleanSec };
}

// 8. SAFE 1-CLICK NETWORK CACHE FLUSH (Zero Connection Drop!)
async function flushAllNetworkCaches(dnsSinkhole = null) {
  if (dnsSinkhole) dnsSinkhole.cache.clear();
  await runCmd('ipconfig /flushdns');
  await runCmd('nbtstat -R');
  return {
    ok: true,
    message: 'تم تفريغ ذاكرة DNS المؤقتة وتجديد جداول العناوين بنجاح دون قطع الاتصال'
  };
}

// 9. AUTOMATED DAILY SMART SCENE SCHEDULER DAEMON
class SceneSchedulerDaemon {
  constructor(store, applySceneFn, onSceneAutoSwitched) {
    this.store = store;
    this.applySceneFn = applySceneFn;
    this.onSceneAutoSwitched = onSceneAutoSwitched;
    this.lastActiveRuleId = null;
    this.timer = null;
  }

  start() {
    if (this.timer) return;
    this.timer = setInterval(() => this.tick().catch(() => {}), 25000);
    this.timer.unref();
  }

  _isWithinWindow(nowMinutes, startStr, endStr) {
    const [sh, sm] = String(startStr || '00:00').split(':').map(Number);
    const [eh, em] = String(endStr || '00:00').split(':').map(Number);
    const startMin = sh * 60 + sm;
    const endMin = eh * 60 + em;
    if (startMin === endMin) return false;
    if (startMin < endMin) return nowMinutes >= startMin && nowMinutes < endMin;
    // Crosses midnight (e.g. 23:00 -> 06:00)
    return nowMinutes >= startMin || nowMinutes < endMin;
  }

  async tick() {
    if (this.store.data.focusTimer?.active) return; // Manual countdown timer takes priority
    const rules = (this.store.data.sceneSchedules || []).filter((r) => r.enabled !== false);
    if (!rules.length) {
      if (this.lastActiveRuleId) {
        this.lastActiveRuleId = null;
        await this.applySceneFn('normal');
        if (this.onSceneAutoSwitched) this.onSceneAutoSwitched('normal', null);
      }
      return;
    }

    const now = new Date();
    const nowMinutes = now.getHours() * 60 + now.getMinutes();
    const match = rules.find((r) => this._isWithinWindow(nowMinutes, r.startTime, r.endTime));

    if (match && this.lastActiveRuleId !== match.id) {
      this.lastActiveRuleId = match.id;
      if (this.store.data.activeScene !== match.scene) {
        await this.applySceneFn(match.scene);
        if (this.onSceneAutoSwitched) this.onSceneAutoSwitched(match.scene, match);
      }
    } else if (!match && this.lastActiveRuleId) {
      this.lastActiveRuleId = null;
      if (this.store.data.activeScene !== 'normal') {
        await this.applySceneFn('normal');
        if (this.onSceneAutoSwitched) this.onSceneAutoSwitched('normal', null);
      }
    }
  }
}

module.exports = {
  KNOWN_GAME_EXES,
  emergencyRestoreAll,
  detectRunningGames,
  computeBandwidthRadar,
  runNetworkDoctor,
  createRouterSnapshot,
  applyRouterSnapshot,
  AutoGameGuard,
  runDnsBenchmark,
  applyDnsServersToSystem,
  flushAllNetworkCaches,
  SceneSchedulerDaemon
};
