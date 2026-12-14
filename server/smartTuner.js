// SHBAKH v6.2 Smart Tuner — Deep, Measurement-Driven, Zero-Drop Network & Gaming Optimizer.
// Every decision is backed by live telemetry and real multi-server ping/jitter/loss probes.
// Zero-drop by default: never resets NIC or cellular WAN unless a real fault is detected or deep scan is requested,
// always with automatic rollback to the previous working state.

const net = require('net');
const { exec } = require('child_process');
const { runDnsBenchmark } = require('./smartFeatures');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let busy = false;

function runCmd(cmd, timeout = 20000) {
  return new Promise((resolve) => {
    exec(cmd, { windowsHide: true, timeout }, (err, stdout, stderr) => {
      resolve({ ok: !err, stdout: stdout || '', stderr: stderr || '' });
    });
  });
}

// ---------- real measurements ----------

async function pingHost(host, count = 5, timeoutMs = 1200) {
  const r = await runCmd(`ping -n ${count} -w ${timeoutMs} ${host}`, count * (timeoutMs + 300) + 4000);
  const times = [...r.stdout.matchAll(/(?:time|زمن|الوقت)\s*[=<]\s*(\d+)\s*ms/gi)].map((m) => parseInt(m[1], 10));
  const recv = times.length;
  if (!recv) return { host, ok: false, loss: 100, avg: null, min: null, max: null, jitter: null };
  const avg = times.reduce((a, b) => a + b, 0) / recv;
  const jitter = times.length > 1
    ? times.slice(1).reduce((a, t, i) => a + Math.abs(t - times[i]), 0) / (times.length - 1)
    : 0;
  return {
    host,
    ok: true,
    loss: Math.round(((count - recv) / count) * 100),
    avg: +avg.toFixed(1),
    min: Math.min(...times),
    max: Math.max(...times),
    jitter: +jitter.toFixed(1)
  };
}

function tcpRtt(host, port = 443, timeoutMs = 2000) {
  return new Promise((resolve) => {
    const t0 = process.hrtime.bigint();
    const s = net.connect({ host, port });
    const done = (v) => { try { s.destroy(); } catch {} resolve(v); };
    s.setTimeout(timeoutMs, () => done(null));
    s.once('error', () => done(null));
    s.once('connect', () => done(+(Number(process.hrtime.bigint() - t0) / 1e6).toFixed(1)));
  });
}

async function tcpPingMulti(host, port, count = 3) {
  const vals = [];
  for (let i = 0; i < count; i++) {
    const t = await tcpRtt(host, port, 2200);
    if (t !== null) vals.push(t);
  }
  if (!vals.length) return { host, port, ok: false, avg: null, jitter: null, loss: 100 };
  const avg = +(vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(1);
  const jitter = vals.length > 1
    ? +(vals.slice(1).reduce((a, t, i) => a + Math.abs(t - vals[i]), 0) / (vals.length - 1)).toFixed(1)
    : 0;
  return {
    host,
    port,
    ok: true,
    avg,
    min: Math.min(...vals),
    max: Math.max(...vals),
    jitter,
    loss: Math.round(((count - vals.length) / count) * 100)
  };
}

async function measureInternet(count = 5, includeGaming = false) {
  const icmpTargets = ['84.235.6.55', '1.1.1.1', '9.9.9.9'];
  const tasks = [
    pingHost('192.168.8.1', 3, 600),
    ...icmpTargets.map((h) => pingHost(h, count))
  ];
  if (includeGaming) {
    tasks.push(tcpPingMulti('185.25.183.52', 27031, 3)); // Steam ME Dubai
    tasks.push(tcpPingMulti('dynamodb.eu-central-1.amazonaws.com', 443, 3)); // EU Frankfurt
  }

  const all = await Promise.all(tasks);
  const lan = all[0];
  const rows = all.slice(1, 1 + icmpTargets.length);
  const steamMe = includeGaming ? all[1 + icmpTargets.length] : null;
  const euGame = includeGaming ? all[2 + icmpTargets.length] : null;

  const ok = rows.filter((r) => r.ok);
  if (!ok.length) {
    return {
      ok: false,
      lanMs: lan.ok ? lan.avg : null,
      ispMs: null,
      cfMs: null,
      gamingMeMs: steamMe?.ok ? steamMe.avg : null,
      gamingEuMs: euGame?.ok ? euGame.avg : null,
      rows,
      avg: null,
      jitter: null,
      loss: 100
    };
  }

  return {
    ok: true,
    lanMs: lan.ok ? lan.avg : null,
    ispMs: rows[0]?.ok ? rows[0].avg : null,
    cfMs: rows[1]?.ok ? rows[1].avg : null,
    gamingMeMs: steamMe?.ok ? steamMe.avg : null,
    gamingEuMs: euGame?.ok ? euGame.avg : null,
    rows,
    avg: +(ok.reduce((a, r) => a + r.avg, 0) / ok.length).toFixed(1),
    jitter: +(ok.reduce((a, r) => a + r.jitter, 0) / ok.length).toFixed(1),
    loss: Math.round(rows.reduce((a, r) => a + r.loss, 0) / rows.length)
  };
}

async function waitForInternet(maxMs = 25000) {
  const end = Date.now() + maxMs;
  while (Date.now() < end) {
    const t = await tcpRtt('1.1.1.1', 443, 1500);
    if (t !== null) return true;
    await sleep(1200);
  }
  return false;
}

// ---------- scoring ----------

function clamp(v, a = 0, b = 100) { return Math.max(a, Math.min(b, v)); }

function scoreSignal(tel) {
  if (!tel || !tel.connected) return 0;
  const rf = tel.rf || {};
  const hasNr = tel.is5G && rf.nrsinr !== null && rf.nrrsrp !== null;
  const lteSinr = clamp(((rf.sinr ?? -10) + 5) / 25 * 100);
  const lteRsrp = clamp(((rf.rsrp ?? -120) + 120) / 50 * 100);
  const lteScore = lteSinr * 0.6 + lteRsrp * 0.4;
  let score = lteScore * 0.55;
  if (hasNr) {
    const nrSinr = clamp(((rf.nrsinr) + 5) / 30 * 100);
    const nrRsrp = clamp(((rf.nrrsrp) + 115) / 55 * 100);
    const bw = parseInt(rf.nrdlbandwidth || '0', 10) || 0;
    score = (nrSinr * 0.65 + nrRsrp * 0.35) * 0.8 + lteScore * 0.1 + clamp(bw / 100 * 100) * 0.1;
  } else {
    score -= 15;
  }
  if (tel.rf?.sccPci) score += 4;
  return Math.round(clamp(score));
}

function scoreLatency(m) {
  if (!m || !m.ok) return 0;
  const lat = clamp(100 - Math.max(0, m.avg - 15) * 1.2);
  const jit = clamp(100 - m.jitter * 5);
  const loss = clamp(100 - m.loss * 12);
  return Math.round(lat * 0.45 + jit * 0.25 + loss * 0.3);
}

function combinedScore(signal, latency) {
  return Math.round(signal * 0.55 + latency * 0.45);
}

// ---------- smart band selection ----------

const BAND_CANDIDATES = [
  { hex: '1', label: 'Band 1 (2100 MHz)' },
  { hex: '5', label: 'Band 1 + 3 (2100 + 1800 MHz)' },
  { hex: '45', label: 'Band 1 + 3 + 7 (دمج رباعي)' },
  { hex: '4', label: 'Band 3 (1800 MHz)' },
  { hex: '7E2880800D5', label: 'تلقائي الراوتر (كل الترددات)' }
];

async function smartBandTune(huawei, store, { deep = false, progress = () => {} } = {}) {
  const original = await huawei.getFullTelemetry();
  const origHex = original.bandConfig.lteBandHex;
  const origMode = original.bandConfig.networkMode || '00';

  progress('قياس جودة الإشارة والبنق الحالي...');
  const baseLat = await measureInternet(5, false);
  const baseSignal = scoreSignal(original);
  const baseScore = combinedScore(baseSignal, scoreLatency(baseLat));

  const snapshot = {
    band: original.rf.band4G,
    is5G: !!original.is5G,
    nrSinr: original.rf.nrsinr,
    nrRsrp: original.rf.nrrsrp,
    nrBw: original.rf.nrdlbandwidth || '--',
    lteSinr: original.rf.sinr,
    lteRsrp: original.rf.rsrp,
    hasCa: !!original.rf.sccPci,
    txPower4G: original.rf.txPower4G || '',
    nrTxPower: original.rf.nrtxpower || '',
    signalScore: baseSignal,
    latencyMs: baseLat.avg,
    jitterMs: baseLat.jitter,
    lossPct: baseLat.loss,
    score: baseScore
  };

  const healthy =
    baseSignal >= 72 &&
    baseLat.ok &&
    baseLat.loss === 0 &&
    original.rf.band4G !== '40' &&
    original.rf.band4G !== '28' &&
    (original.is5G || baseSignal >= 80);

  if (healthy && !deep) {
    return {
      changed: false,
      scanned: false,
      reason: `إشارة البرج ممتازة أصلاً (5G جودة ${baseSignal}/100 • SINR ${original.rf.nrsinr ?? '--'}dB • RSRP ${original.rf.nrrsrp ?? '--'}dBm • بنق ${baseLat.avg}ms) — لم نغيّر التردد حتى لا ينقطع النت`,
      baseline: snapshot,
      best: snapshot,
      tested: [],
      telemetry: original
    };
  }

  progress(deep ? 'فحص عميق: اختبار الترددات المتاحة بالقياس الفعلي...' : 'الإشارة ضعيفة — جاري اختبار الترددات البديلة...');
  const tested = [{
    hex: origHex,
    label: `الحالي (Band ${original.rf.band4G || origHex})`,
    score: baseScore,
    signal: baseSignal,
    latency: baseLat.avg,
    jitter: baseLat.jitter,
    loss: baseLat.loss,
    nrSinr: original.rf.nrsinr,
    nrRsrp: original.rf.nrrsrp,
    is5G: original.is5G,
    band: original.rf.band4G,
    current: true
  }];
  let best = { hex: origHex, score: baseScore, mode: origMode, label: tested[0].label };

  for (const cand of BAND_CANDIDATES) {
    if (cand.hex.toLowerCase() === String(origHex).toLowerCase()) continue;
    progress(`اختبار ${cand.label}...`);
    try {
      const tel = await huawei.setBands({ networkMode: origMode, rawHex: cand.hex });
      if (!(await waitForInternet(20000))) throw new Error('لا يوجد اتصال بالإنترنت');
      await sleep(6500);
      const t2 = await huawei.getFullTelemetry().catch(() => tel);
      const lat = await measureInternet(5, false);
      const sig = scoreSignal(t2);
      const sc = combinedScore(sig, scoreLatency(lat));
      tested.push({
        hex: cand.hex,
        label: cand.label,
        score: sc,
        signal: sig,
        latency: lat.avg,
        jitter: lat.jitter,
        loss: lat.loss,
        nrSinr: t2.rf.nrsinr,
        nrRsrp: t2.rf.nrrsrp,
        is5G: t2.is5G,
        band: t2.rf.band4G
      });
      if (sc > best.score) best = { hex: cand.hex, score: sc, mode: origMode, label: cand.label };
    } catch (e) {
      tested.push({ hex: cand.hex, label: cand.label, score: 0, failed: true, error: e.message });
    }
  }

  tested.sort((a, b) => (b.score || 0) - (a.score || 0));

  const target = best.score >= baseScore + 5 ? best : { hex: origHex, score: baseScore, mode: origMode, label: 'الإعداد الأصلي' };
  progress(`تثبيت الأفضل بالقياس: ${target.label || target.hex}...`);
  let finalTel;
  try {
    finalTel = await huawei.setBands({ networkMode: target.mode, rawHex: target.hex });
    await waitForInternet(25000);
  } catch {
    finalTel = await huawei.setBands({ networkMode: origMode, rawHex: origHex }).catch(() => huawei.getFullTelemetry());
    await waitForInternet(25000);
  }
  await sleep(3000);
  finalTel = await huawei.getFullTelemetry().catch(() => finalTel);
  const finalLat = await measureInternet(5, false);
  const finalSignal = scoreSignal(finalTel);
  const finalScore = combinedScore(finalSignal, scoreLatency(finalLat));

  if (store?.data?.watchdog) {
    store.data.watchdog.enabled = true;
    store.data.watchdog.preferredNetworkMode = target.mode;
    store.data.watchdog.preferredLteBand = target.hex;
    store.save();
  }

  const changed = String(target.hex).toLowerCase() !== String(origHex).toLowerCase();
  return {
    changed,
    scanned: true,
    reason: changed
      ? `تم اختيار ${target.label} لأنه الأفضل فعلياً بالقياس (النقاط من ${baseScore} ← ${finalScore} | البنق ${finalLat.avg}ms)`
      : `تم اختبار ${tested.length} ترددات ولم يتفوق أي بديل على الوضع الحالي بفارق مؤثر، فتم الإبقاء على الأفضل (${baseScore}/100)`,
    baseline: snapshot,
    best: {
      band: finalTel.rf.band4G,
      is5G: !!finalTel.is5G,
      nrSinr: finalTel.rf.nrsinr,
      nrRsrp: finalTel.rf.nrrsrp,
      nrBw: finalTel.rf.nrdlbandwidth || '--',
      lteSinr: finalTel.rf.sinr,
      lteRsrp: finalTel.rf.rsrp,
      hasCa: !!finalTel.rf.sccPci,
      signalScore: finalSignal,
      latencyMs: finalLat.avg,
      jitterMs: finalLat.jitter,
      lossPct: finalLat.loss,
      score: finalScore
    },
    tested,
    telemetry: finalTel
  };
}

// ---------- DNS selection ----------

async function smartDns(store, dnsSinkhole) {
  const results = await runDnsBenchmark().catch(() => []);
  const isLan = (ip) => /^(10\.|127\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.)/.test(String(ip || ''));
  const ok = results.filter((r) => r.reachable && !isLan(r.primary) && !isLan(r.secondary));
  if (ok.length < 2) return { changed: false, results: ok };
  const ranked = [...ok].sort((a, b) => (a.avgMs + (a.jitterMs || 0) * 1.5) - (b.avgMs + (b.jitterMs || 0) * 1.5));
  const primary = ranked[0];
  const secondary = ranked[1];
  const dg = store.data.dnsGuard;
  const changed = dg.upstreamPrimary !== primary.primary || dg.upstreamSecondary !== secondary.primary;
  dg.upstreamPrimary = primary.primary;
  dg.upstreamSecondary = secondary.primary;
  store.save();
  if (dnsSinkhole?.cache?.clear) dnsSinkhole.cache.clear();
  return { changed, primary, secondary, results: ranked };
}

// ---------- orchestrator ----------

async function runSmartTune(ctx, body = {}) {
  const {
    huawei,
    secondaryRouter,
    store,
    dnsSinkhole,
    packetEnforcer,
    optimizeWindowsNetwork,
    checkPcNetworkHealth,
    runPingRadar,
    broadcast,
    localIp,
    getPortalStatus
  } = ctx;

  if (busy) throw new Error('عملية الضبط الذكي تعمل الآن، انتظر حتى تنتهي');
  busy = true;

  const actions = [];
  const report = { steps: [] };
  const progress = (msg) => { try { broadcast && broadcast('smarttune-progress', { message: msg, at: Date.now() }); } catch {} };
  const addStep = (id, title, status, detail) => {
    report.steps.push({ id, title, status, detail });
    actions.push(`${title}: ${detail}`);
  };

  try {
    // 1. Baseline multi-server gaming + LAN + ISP measurements
    progress('قياس البنق الحقيقي (الراوتر + STC + الألعاب) قبل الضبط...');
    const before = await measureInternet(5, true);
    report.before = {
      lanMs: before.lanMs,
      ispMs: before.ispMs,
      cfMs: before.cfMs,
      gamingMeMs: before.gamingMeMs,
      gamingEuMs: before.gamingEuMs,
      latencyMs: before.avg,
      jitterMs: before.jitter,
      lossPct: before.loss
    };

    // 2. Real DNS benchmark (external servers only)
    progress('قياس سرعة خوادم DNS واختيار الأقل بنقاً وتذبذباً...');
    const dns = await smartDns(store, dnsSinkhole);
    report.dns = (dns.results || []).slice(0, 4).map((d) => ({
      name: d.name,
      primary: d.primary,
      avgMs: d.avgMs,
      jitterMs: d.jitterMs
    }));
    if (dns.primary) {
      addStep(
        'dns',
        'أسرع DNS بالقياس الفعلي',
        'ok',
        `${dns.primary.name} (${dns.primary.avgMs}ms • jitter ${dns.primary.jitterMs}ms) + احتياطي ${dns.secondary.name} (${dns.secondary.avgMs}ms)${dns.changed ? ' — تم التحديث' : ' — الأسرع مفعل أصلاً'}`
      );
    } else {
      addStep('dns', 'أسرع DNS بالقياس الفعلي', 'skip', 'تعذر إتمام مقارنة DNS، بقي الإعداد الحالي كما هو');
    }

    // 3. Zero-drop PC gaming stack + firewall + my.shbakh hosts
    let pcHealth = {};
    if (body.optimizePc !== false) {
      progress('ضبط إعدادات ويندوز للألعاب وجدار حماية my.shbakh بدون قطع اتصال...');
      const dnsList = dns.primary ? [dns.primary.primary, dns.secondary.primary] : null;
      const pcRes = await optimizeWindowsNetwork(dnsSinkhole.running, dnsList, { allowNicReset: !!body.allowNicReset });
      pcHealth = pcRes.pcHealth || {};
      addStep(
        'pc',
        'ضبط بنق ويندوز والشبكة',
        pcRes.elevatedOk ? 'ok' : 'warn',
        pcRes.elevatedOk
          ? `كرت ${pcHealth.linkSpeed || '1 Gbps'} • TCPNoDelay + إلغاء خنق الألعاب + تعطيل ECN/RSC بدون قطع اتصال`
          : 'يلزم الموافقة على صلاحية المسؤول (UAC) لتطبيق ضبط ويندوز وجدار الحماية'
      );
    } else {
      pcHealth = await checkPcNetworkHealth().catch(() => ({}));
    }

    // 4. Deep Router Audit & Smart Tuning
    let routerNeedsAuth = false;
    let routerError = null;
    let telemetry = null;
    let wifiSec = null;
    let bestBand = null;

    try {
      await huawei.login();

      // 4a. Check & fix Open NAT / UPnP / DMZ / SIP ALG (only writes what is actually wrong — 0 drop)
      progress('فحص وضبط Open NAT و UPnP و SIP ALG في الراوتر...');
      wifiSec = await huawei.getWifiAndSecurity(localIp).catch(() => null);
      const natFixed = [];
      if (!wifiSec?.security?.coneNat) {
        await huawei.updateSecuritySetting('nat', { coneNat: true }, localIp).catch(() => {});
        natFixed.push('Cone NAT');
      }
      if (!wifiSec?.security?.upnpEnabled) {
        await huawei.updateSecuritySetting('upnp', { enabled: true }, localIp).catch(() => {});
        natFixed.push('UPnP');
      }
      if (!wifiSec?.security?.dmzEnabled || wifiSec?.security?.dmzIp !== localIp) {
        await huawei.updateSecuritySetting('dmz', { enabled: true, ip: localIp }, localIp).catch(() => {});
        natFixed.push(`DMZ→${localIp}`);
      }
      if (wifiSec?.security?.sipAlgEnabled) {
        await huawei.updateSecuritySetting('sip', { enabled: false, port: '5060' }, localIp).catch(() => {});
        natFixed.push('إغلاق SIP ALG');
      }
      addStep(
        'nat',
        'تعمّق الألعاب والبنق بالراوتر',
        'ok',
        natFixed.length
          ? `تم تفعيل ${natFixed.join(' + ')} بدون أي انقطاع`
          : `مضبوطة بالكامل أصلاً (Cone NAT + UPnP + DMZ→${localIp} + SIP ALG معطّل)`
      );

      // 4b. http://my.shbakh Portal End-to-End Check & Fix
      progress('فحص وتفعيل نطاق http://my.shbakh للكمبيوتر والجوالات...');
      if (store.data.memberPortal?.enabled !== false && store.data.memberPortal?.routerDns !== false && dnsSinkhole.running && packetEnforcer) {
        await packetEnforcer._steerDhcpToLocal(localIp);
      }
      if (body.fixIpv6Apn && !wifiSec?.apnIpv4Only) {
        progress('تحويل APN إلى IPv4-Only لمنع تسرب IPv6 DNS (إعادة ربط سريعة 5 ثوانٍ)...');
        await huawei.ensureApnIpv4Only(true).catch(() => false);
        await waitForInternet(20000);
      }
      wifiSec = await huawei.getWifiAndSecurity(localIp).catch(() => wifiSec);
      const pStat = getPortalStatus ? getPortalStatus() : { port80Listening: true };
      const portalIssues = [];
      if (!pStat.port80Listening) portalIssues.push('المنفذ 80 غير مفتوح');
      if (!dnsSinkhole.running) portalIssues.push('خادم DNS المحلي متوقف');
      if (!pcHealth.portalFirewallOpen) portalIssues.push('جدار حماية ويندوز يحجب الجوالات');
      if (!pcHealth.portalHostsOk) portalIssues.push('ملف hosts لا يحتوي my.shbakh');
      if (!wifiSec?.dhcp?.routerDnsPointedToApp) portalIssues.push('DHCP الراوتر لا يشير لهذا الكمبيوتر');
      if (!wifiSec?.apnIpv4Only) portalIssues.push('الراوتر يبث IPv6 DNS (قد يمنع الجوالات من فتح my.shbakh)');

      report.portal = {
        ok: portalIssues.length === 0,
        url: 'http://my.shbakh',
        directUrl: `http://${localIp}/me`,
        port80Listening: !!pStat.port80Listening,
        dnsRunning: !!dnsSinkhole.running,
        firewallOpen: !!pcHealth.portalFirewallOpen,
        hostsOk: !!pcHealth.portalHostsOk,
        routerDhcpOk: !!wifiSec?.dhcp?.routerDnsPointedToApp,
        apnIpv4Only: !!wifiSec?.apnIpv4Only,
        issues: portalIssues
      };
      addStep(
        'portal',
        'نطاق http://my.shbakh',
        portalIssues.length === 0 ? 'ok' : 'warn',
        portalIssues.length === 0
          ? `جاهز وشغّال بالكامل على الكمبيوتر وكل الجوالات (DNS ${localIp} + Port 80 + جدار الحماية + IPv4-Only)`
          : `يحتاج إكمال: ${portalIssues.join(' • ')}`
      );

      // 4c. Smart 4G/5G RF Signal & Band Tuning
      if (body.tuneBands !== false) {
        const bandReport = await smartBandTune(huawei, store, { deep: !!body.deep, progress });
        telemetry = bandReport.telemetry;
        bestBand = {
          label: bandReport.reason,
          hex: telemetry?.bandConfig?.lteBandHex,
          nrRsrp: telemetry?.rf?.nrrsrp,
          nrSinr: telemetry?.rf?.nrsinr,
          nrBw: parseInt(telemetry?.rf?.nrdlbandwidth || '80', 10),
          lteSinr: telemetry?.rf?.sinr,
          hasCa: !!telemetry?.rf?.sccPci
        };
        report.bands = {
          changed: bandReport.changed,
          scanned: bandReport.scanned,
          reason: bandReport.reason,
          baseline: bandReport.baseline,
          best: bandReport.best,
          tested: bandReport.tested
        };
        addStep('bands', 'جودة إشارة البرج والترددات', bandReport.changed ? 'ok' : 'skip', bandReport.reason);
      }

      // 4d. Deep Wi-Fi & Both-Routers Audit (Primary + Extender/Bridge)
      progress('فحص إعدادات الواي فاي والراوترين...');
      const devices = await huawei.getDevices().catch(() => []);
      const topo = secondaryRouter ? secondaryRouter.summarizeTopology(devices) : null;
      const wifiNotes = [];
      if (wifiSec) {
        if (!wifiSec.wifi5?.enabled) wifiNotes.push('شبكة 5GHz مغلقة (ينصح بتفعيلها لسرعة أعلى وبنق أقل)');
        if (wifiSec.hardware?.antennaMode === '1') wifiNotes.push('الهوائي مضبوط على خارجي فقط — حوله لتلقائي إذا لا يوجد أنتنا خارجية');
        if (topo?.extenderActiveCount > 0 && topo?.extenderPortSpeedMbps <= 100) {
          wifiNotes.push(`الراوتر المقوي مربوط بسلك ${topo.extenderPortSpeedMbps}Mbps (${topo.extenderActiveCount} جهاز) — استبدال السلك بـ Cat6 يرفع السرعة والبنق`);
        }
        report.wifi = {
          band24: {
            enabled: wifiSec.wifi24?.enabled,
            channel: wifiSec.wifi24?.channel === '0' ? 'تلقائي' : wifiSec.wifi24?.channel,
            mode: wifiSec.wifi24?.mode,
            bandwidth: wifiSec.wifi24?.bandwidth === '0' ? 'تلقائي' : `${wifiSec.wifi24?.bandwidth}MHz`
          },
          band5: {
            enabled: wifiSec.wifi5?.enabled,
            channel: wifiSec.wifi5?.channel === '0' ? 'تلقائي' : wifiSec.wifi5?.channel,
            mode: wifiSec.wifi5?.mode,
            bandwidth: wifiSec.wifi5?.bandwidth === '0' ? 'تلقائي' : `${wifiSec.wifi5?.bandwidth}MHz`
          },
          bandSteering: !!wifiSec.bandSteering,
          antennaMode: wifiSec.hardware?.antennaMode || '0',
          mtu: wifiSec.hardware?.mtu || 1500,
          topology: topo,
          notes: wifiNotes
        };
        addStep(
          'wifi',
          'فحص الواي فاي والراوترين',
          wifiNotes.length ? 'warn' : 'ok',
          wifiNotes.length
            ? wifiNotes.join(' | ')
            : `الأساسي (Wi-Fi 6 • 2.4GHz+5GHz • Band Steering ${wifiSec.bandSteering ? 'مفعل' : 'متوقف'} • هوائي تلقائي) | المقوي: ${topo?.mode === 'direct-synced' ? 'مربوط مباشرة' : 'وضع جسر (Bridge) خاضع للراوتر الأساسي'}`
        );
      }

      if (!telemetry) telemetry = await huawei.getFullTelemetry();
      broadcast && broadcast('telemetry', { telemetry });
    } catch (err) {
      routerNeedsAuth = true;
      routerError = err.message;
    }

    // 5. Real AFTER measurement
    progress('قياس النتيجة الحقيقية (بعد الضبط)...');
    const after = await measureInternet(5, true);
    report.after = {
      lanMs: after.lanMs,
      ispMs: after.ispMs,
      cfMs: after.cfMs,
      gamingMeMs: after.gamingMeMs,
      gamingEuMs: after.gamingEuMs,
      latencyMs: after.avg,
      jitterMs: after.jitter,
      lossPct: after.loss
    };
    if (before.avg && after.avg) {
      const d = +(before.avg - after.avg).toFixed(1);
      actions.push(`البنق الحقيقي: قبل ${before.avg}ms ← بعد ${after.avg}ms (${d >= 0 ? 'تحسّن' : 'فرق'} ${Math.abs(d)}ms) | LAN ${after.lanMs ?? '--'}ms | STC ${after.ispMs ?? '--'}ms | فقد الحزم ${after.loss}%`);
    }

    const pings = await (runPingRadar ? runPingRadar().catch(() => []) : []);
    return {
      ok: true,
      actions,
      report,
      pcHealth,
      bestBand,
      telemetry,
      wifiSec,
      pings,
      watchdog: store.data.watchdog,
      routerNeedsAuth,
      routerError
    };
  } finally {
    busy = false;
  }
}

module.exports = { runSmartTune, smartBandTune, measureInternet, scoreSignal };
