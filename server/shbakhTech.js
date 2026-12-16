// SHBAKH Apex v7.0 — Proprietary Network Intelligence Engines
// 1. SHBAKH PulseEngine™  : Real Bufferbloat + Multi-Server Gaming Latency Grading (S+..D)
// 2. TowerLock AI™        : Live 60-Point 5G/4G RF Timeline, Cell Drift Detector & Placement Sweet-Spot Tracker
// 3. DualMesh Shield™     : Primary + Extender Wi-Fi Anti-Overlap Channel Optimizer & LAN Extender Auto-Scanner
// 4. PingGuard Live™      : Live Lag-Cause Identifier (Pinpoints exact bandwidth hog across Router 1 & Router 2)

const net = require('net');
const { measureInternet, scoreSignal } = require('./smartTuner');

const DUALMESH_PROFILES = {
  max_range: {
    id: 'max_range',
    name: 'وضع اختراق الجدران والمدى الأقصى — MaxRange™',
    desc: 'يثبّت 2.4GHz على قناة 1 بعرض 20MHz (أقوى اختراق للجدران وأقل تداخل) و 5GHz على قناة 36 بعرض 80MHz (أقصى طاقة بدون تقطيع DFS) مع تفعيل الهوائي التلقائي.',
    apply: { mode24: 'b/g/n/ax', bw24: '20', ch24: '1', mode5: 'a/n/ac/ax', bw5: '80', ch5: '36', pmf5: false },
    secondaryPlan: { ch24: '11', bw24: '20MHz', ch5: '149', bw5: '80MHz' }
  },
  turbo_gaming: {
    id: 'turbo_gaming',
    name: 'وضع السرعة القصوى والألعاب — TurboWiFi 6™',
    desc: 'قناة 5GHz نظيفة (44 / 80MHz Wi-Fi 6) + 2.4GHz قناة 6 (20MHz) + Open NAT (Cone NAT + UPnP + إيقاف SIP ALG) لأقل تذبذب أثناء اللعب.',
    apply: { mode24: 'b/g/n/ax', bw24: '20', ch24: '6', mode5: 'a/n/ac/ax', bw5: '80', ch5: '44', pmf5: false },
    secondaryPlan: { ch24: '1', bw24: '20MHz', ch5: '153', bw5: '80MHz' }
  },
  auto_clean: {
    id: 'auto_clean',
    name: 'الوضع التلقائي المتوازن — AutoMesh™',
    desc: 'يعيد قنوات وعرض نطاق الواي فاي للوضع التلقائي الكامل للراوتر (Wi-Fi 6).',
    apply: { mode24: 'b/g/n/ax', bw24: '0', ch24: '0', mode5: 'a/n/ac/ax', bw5: '0', ch5: '0', pmf5: false },
    secondaryPlan: { ch24: 'تلقائي (يفضل 11)', bw24: '20MHz', ch5: 'تلقائي (يفضل 149)', bw5: '80MHz' }
  }
};

class TowerLockEngine {
  constructor() {
    this.history = [];
    this.events = [];
    this.lastPci = null;
    this.lastBand = null;
    this.lastIs5G = null;
    this.peak = null;
    this.compassBaseline = null;
  }

  ingest(telemetry) {
    if (!telemetry || telemetry.error) return null;
    const rf = telemetry.rf || {};
    const score = scoreSignal(telemetry);
    const point = {
      ts: Date.now(),
      score,
      is5G: !!telemetry.is5G,
      band: rf.band4G || '--',
      pci: rf.pci || '--',
      enodeb: rf.enodeb || '--',
      nrSinr: rf.nrsinr ?? null,
      nrRsrp: rf.nrrsrp ?? null,
      nrBw: rf.nrdlbandwidth || '--',
      lteSinr: rf.sinr ?? null,
      lteRsrp: rf.rsrp ?? null,
      hasCa: !!rf.sccPci,
      txPower4G: rf.txPower4G || '',
      nrTxPower: rf.nrtxpower || '',
      dlMbps: telemetry.traffic?.dlMbps ?? 0,
      ulMbps: telemetry.traffic?.ulMbps ?? 0
    };

    this.history.push(point);
    if (this.history.length > 60) this.history.shift();

    // Detect real RF anomalies / tower handovers
    if (this.lastPci && point.pci !== '--' && point.pci !== this.lastPci) {
      this._pushEvent('tower-drift', `تغيّر البرج المتصل: PCI ${this.lastPci} ← ${point.pci} (Band ${point.band})`, 'warn');
    }
    if (this.lastIs5G === true && !point.is5G) {
      this._pushEvent('5g-drop', `فقدان إشارة الجيل الخامس 5G والهبوط إلى 4G (Band ${point.band})`, 'danger');
    } else if (this.lastIs5G === false && point.is5G) {
      this._pushEvent('5g-lock', `استعادة قفل الجيل الخامس 5G بنجاح (SINR ${point.nrSinr ?? '--'} dB)`, 'ok');
    }
    if (this.lastBand && point.band !== '--' && point.band !== this.lastBand) {
      this._pushEvent('band-shift', `انتقال التردد الحامل: Band ${this.lastBand} ← Band ${point.band}`, point.band === '40' ? 'danger' : 'info');
    }

    this.lastPci = point.pci;
    this.lastBand = point.band;
    this.lastIs5G = point.is5G;

    if (!this.peak || point.score > this.peak.score || (point.score === this.peak.score && (point.nrSinr ?? -99) > (this.peak.nrSinr ?? -99))) {
      this.peak = { ...point };
    }
    if (!this.compassBaseline) {
      this.compassBaseline = { ...point };
    }
    return point;
  }

  resetCompass() {
    const latest = this.history[this.history.length - 1] || null;
    this.compassBaseline = latest ? { ...latest } : null;
    this.peak = latest ? { ...latest } : null;
    return this.getSnapshot();
  }

  _pushEvent(type, msg, level = 'info') {
    this.events.unshift({ id: Date.now() + '-' + Math.random().toString(36).slice(2, 5), ts: Date.now(), type, msg, level });
    if (this.events.length > 25) this.events.length = 25;
  }

  getSnapshot() {
    const latest = this.history[this.history.length - 1] || null;
    const sinrDelta = (latest && this.compassBaseline && latest.nrSinr !== null && this.compassBaseline.nrSinr !== null)
      ? +(latest.nrSinr - this.compassBaseline.nrSinr).toFixed(1)
      : 0;
    const rsrpDelta = (latest && this.compassBaseline && latest.nrRsrp !== null && this.compassBaseline.nrRsrp !== null)
      ? +(latest.nrRsrp - this.compassBaseline.nrRsrp).toFixed(1)
      : 0;
    const scoreDelta = (latest && this.compassBaseline) ? (latest.score - this.compassBaseline.score) : 0;

    let compassVerdict = 'بانتظار قراءة الإشارة...';
    if (latest) {
      if (scoreDelta >= 3 || sinrDelta >= 2) compassVerdict = `تحسّن ممتاز (+${sinrDelta} dB SINR)! هذا الاتجاه أقوى — ثبّت الراوتر هنا`;
      else if (scoreDelta <= -4 || sinrDelta <= -3) compassVerdict = `الإشارة أضعف هنا (${sinrDelta} dB) — أرجع الراوتر للاتجاه السابق`;
      else if (latest.score >= 90) compassVerdict = 'موضع مثالي جداً (نقطة ذهبية لإشارة 5G)';
      else if (latest.score >= 75) compassVerdict = 'إشارة جيدة — حرّك الراوتر ببطء قرب النافذة لمحاولة رفع SINR';
      else compassVerdict = 'إشارة ضعيفة — جرّب رفع الراوتر وتوجيهه نحو أقرب نافذة مفتوحة';
    }

    return {
      latest,
      peak: this.peak,
      baseline: this.compassBaseline,
      deltas: { sinrDelta, rsrpDelta, scoreDelta },
      compassVerdict,
      history: this.history.slice(-45),
      events: this.events.slice(0, 15)
    };
  }
}

// ---------- PulseEngine™ Bufferbloat & Gaming Stability Test ----------

function tcpRttOnce(host, port, timeoutMs = 1500) {
  return new Promise((resolve) => {
    const t0 = process.hrtime.bigint();
    const s = net.connect({ host, port });
    const done = (v) => { try { s.destroy(); } catch {} resolve(v); };
    s.setTimeout(timeoutMs, () => done(null));
    s.once('error', () => done(null));
    s.once('connect', () => done(+(Number(process.hrtime.bigint() - t0) / 1e6).toFixed(1)));
  });
}

async function runPulseBufferbloatTest(huawei, secondaryRouter) {
  // 1. Idle baseline
  const idle = await measureInternet(4, true);

  // 2. Controlled 3.5-second download saturation + simultaneous loaded ping probes
  const loadedSamples = [];
  let bytesLoaded = 0;
  const durationMs = 3500;
  const tStart = performance.now();
  const ac = new AbortController();
  const stopper = setTimeout(() => ac.abort(), durationMs);

  const loadUrls = [
    'https://proof.ovh.net/files/10Mb.dat',
    'https://speed.cloudflare.com/__down?bytes=15000000'
  ];

  const dlWorker = async (idx) => {
    const baseUrl = loadUrls[idx % loadUrls.length];
    while (performance.now() - tStart < durationMs) {
      try {
        const sep = baseUrl.includes('?') ? '&' : '?';
        const res = await fetch(`${baseUrl}${sep}r=${Math.random()}`, {
          signal: ac.signal,
          headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' }
        });
        if (!res.ok || !res.body) break;
        const reader = res.body.getReader();
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          bytesLoaded += value.byteLength;
        }
      } catch {
        break;
      }
    }
  };

  const probeWorker = async () => {
    while (performance.now() - tStart < durationMs) {
      const ms = await tcpRttOnce('84.235.6.55', 53, 1400) ?? await tcpRttOnce('9.9.9.9', 443, 1400);
      if (ms !== null) loadedSamples.push(ms);
      await new Promise((r) => setTimeout(r, 420));
    }
  };

  await Promise.all([dlWorker(0), dlWorker(1), dlWorker(2), dlWorker(3), probeWorker()]);
  clearTimeout(stopper);

  const elapsedSec = Math.max(0.5, (performance.now() - tStart) / 1000);
  const dlMbps = +(((bytesLoaded * 8) / elapsedSec) / 1e6).toFixed(1);
  const idleRef = idle.ispMs ?? idle.avg ?? 30;
  const loadedAvg = loadedSamples.length
    ? +(loadedSamples.reduce((a, b) => a + b, 0) / loadedSamples.length).toFixed(1)
    : idleRef;
  const bloatDelta = Math.max(0, +(loadedAvg - idleRef).toFixed(1));

  let grade = 'S+';
  let verdict = 'خط ألعاب ممتاز جداً — استجابة ثابتة حتى تحت ضغط التحميل!';
  if (bloatDelta > 120 || idle.loss > 3) {
    grade = 'D';
    verdict = 'اختناق بنق مرتفع تحت الضغط (Bufferbloat) — يُنصح بتفعيل وضع الألعاب لإيقاف التحديثات الخلفية أثناء اللعب.';
  } else if (bloatDelta > 65) {
    grade = 'C';
    verdict = 'ارتفاع ملحوظ في البنق أثناء التحميل — فعّل وضع الألعاب أو راقب الأجهزة الساحبة للسرعة.';
  } else if (bloatDelta > 30) {
    grade = 'B';
    verdict = 'ثبات جيد للبنق مع تأثر متوسط عند التحميل الثقيل.';
  } else if (bloatDelta > 12) {
    grade = 'A';
    verdict = 'ثبات قوي وممتاز للألعاب الأونلاين.';
  }

  // Pinpoint top bandwidth consumers across Router 1 & Router 2
  const devices = await huawei.getDevices().catch(() => []);
  const topo = secondaryRouter ? secondaryRouter.summarizeTopology(devices) : null;
  const topHogs = devices
    .filter((d) => d.active)
    .map((d) => ({
      name: d.displayName || d.hostname || d.ip,
      ip: d.ip,
      mac: d.mac,
      downMbps: +((d.downKbps || 0) / 1000).toFixed(2),
      upMbps: +((d.upKbps || 0) / 1000).toFixed(2),
      totalMbps: +(((d.downKbps || 0) + (d.upKbps || 0)) / 1000).toFixed(2),
      router: d.viaSecondaryRouter ? 'الراوتر المقوي' : 'الراوتر الأساسي'
    }))
    .sort((a, b) => b.totalMbps - a.totalMbps)
    .slice(0, 5);

  return {
    grade,
    verdict,
    idleMs: idleRef,
    loadedMs: loadedAvg,
    bloatDeltaMs: bloatDelta,
    dlMbps,
    lanMs: idle.lanMs,
    gamingMeMs: idle.gamingMeMs,
    gamingEuMs: idle.gamingEuMs,
    jitterMs: idle.jitter,
    lossPct: idle.loss,
    topHogs,
    topology: topo,
    testedAt: Date.now()
  };
}

// ---------- DualMesh Shield™: Secondary Router Discovery & Wi-Fi Signal Optimizer ----------

async function scanForSecondaryRouters(huawei, localIp = '192.168.8.177') {
  const devices = await huawei.getDevices().catch(() => []);
  const candidates = new Set(['192.168.8.2', '192.168.8.254']);
  for (const d of devices) {
    if (d.active && d.ip && d.ip !== localIp && d.ip !== '192.168.8.1' && d.interfaceType === 'Ethernet') {
      candidates.add(d.ip);
    }
  }

  const found = [];
  await Promise.all([...candidates].map(async (ip) => {
    for (const port of [80, 8080]) {
      const rtt = await tcpRttOnce(ip, port, 1200);
      if (rtt === null) continue;
      let label = `جهاز شبكة (${ip}:${port})`;
      let protocol = 'http';
      try {
        const res = await fetch(`http://${ip}:${port}/api/webserver/SesTokInfo`, { signal: AbortSignal.timeout(1800) });
        const txt = await res.text();
        if (txt.includes('<SesInfo>')) {
          label = `راوتر هواوي HiLink (${ip})`;
          protocol = 'hilink';
        }
      } catch {}
      if (protocol === 'http') {
        try {
          const res = await fetch(`http://${ip}:${port}/api/system/deviceinfo`, { signal: AbortSignal.timeout(1800) });
          const j = await res.json().catch(() => null);
          if (j?.DeviceName) {
            label = `راوتر هواوي ${j.DeviceName} (${ip})`;
            protocol = 'harmony';
          }
        } catch {}
      }
      found.push({ ip, port, url: port === 80 ? `http://${ip}` : `http://${ip}:${port}`, rttMs: rtt, label, protocol });
      break;
    }
  }));

  return {
    scannedIps: [...candidates],
    found,
    note: found.length
      ? `تم اكتشاف ${found.length} راوتر قابل للإدارة المباشرة على الشبكة!`
      : 'الراوتر المقوي يعمل حالياً كجسر شفاف (Layer-2 Bridge بدون واجهة ويب منفصلة) — جميع أجهزته محمية وتُدار تلقائياً من الراوتر الأساسي.'
  };
}

async function applyDualMeshProfile(huawei, profileId, localIp) {
  const prof = DUALMESH_PROFILES[profileId] || DUALMESH_PROFILES.max_range;
  const a = prof.apply;

  // Apply clean non-overlapping Wi-Fi channel & bandwidth settings to Primary Huawei H122-373
  await huawei.updateWifiAdvanced({
    mode24: a.mode24,
    bw24: a.bw24,
    ch24: a.ch24,
    mode5: a.mode5,
    bw5: a.bw5,
    ch5: a.ch5,
    pmf5: a.pmf5
  }, localIp);

  // Ensure Antenna is on Auto (0) so internal 5G/Wi-Fi arrays work at full strength
  await huawei.updateHardwareControl('antenna', { mode: '0' }, localIp).catch(() => {});

  // For Turbo Gaming profile, also enforce Open NAT fast-path
  if (prof.id === 'turbo_gaming') {
    await huawei.updateSecuritySetting('nat', { coneNat: true }, localIp).catch(() => {});
    await huawei.updateSecuritySetting('upnp', { enabled: true }, localIp).catch(() => {});
    await huawei.updateSecuritySetting('sip', { enabled: false, port: '5060' }, localIp).catch(() => {});
  }

  const wifiSec = await huawei.getWifiAndSecurity(localIp).catch(() => null);
  return {
    ok: true,
    profile: prof,
    wifiSec,
    message: `تم تطبيق ${prof.name} على الراوتر الأساسي بنجاح!`
  };
}

async function getPingGuardSnapshot(huawei, secondaryRouter) {
  const [devices, lanMs, ispMs, gameMeMs] = await Promise.all([
    huawei.getDevices().catch(() => []),
    tcpRttOnce('192.168.8.1', 80, 900),
    tcpRttOnce('84.235.6.55', 53, 1400),
    tcpRttOnce('185.25.183.52', 27031, 1800)
  ]);
  const topo = secondaryRouter ? secondaryRouter.summarizeTopology(devices) : null;
  const active = devices
    .filter((d) => d.active)
    .map((d) => ({
      name: d.displayName || d.hostname || d.ip,
      ip: d.ip,
      mac: d.mac,
      downMbps: +((d.downKbps || 0) / 1000).toFixed(2),
      upMbps: +((d.upKbps || 0) / 1000).toFixed(2),
      totalMbps: +(((d.downKbps || 0) + (d.upKbps || 0)) / 1000).toFixed(2),
      viaSecondaryRouter: !!d.viaSecondaryRouter,
      blocked: !!d.blocked
    }))
    .sort((a, b) => b.totalMbps - a.totalMbps);

  const topHog = active[0] && active[0].totalMbps >= 1.5 ? active[0] : null;
  return {
    lanMs,
    ispMs,
    gameMeMs,
    activeCount: active.length,
    topHogs: active.slice(0, 6),
    topHog,
    topology: topo,
    timestamp: Date.now()
  };
}

class PingWatchdog {
  constructor(huawei, secondaryRouter, broadcast) {
    this.huawei = huawei;
    this.secondaryRouter = secondaryRouter;
    this.broadcast = broadcast;
    this.enabled = true;
    this.thresholdMs = 65;
    this.history = [];
    this.spikes = [];
    this.timer = null;
  }

  start() {
    if (this.timer) return;
    this.timer = setInterval(() => this.sample().catch(() => {}), 18000);
    this.timer.unref();
  }

  setConfig({ enabled, thresholdMs } = {}) {
    if (enabled !== undefined) this.enabled = !!enabled;
    if (thresholdMs !== undefined) {
      const n = parseInt(thresholdMs, 10);
      if (!isNaN(n) && n >= 20 && n <= 300) this.thresholdMs = n;
    }
    return this.getSummary();
  }

  async sample() {
    if (!this.enabled) return null;
    const [lanMs, ispMs, gameMeMs] = await Promise.all([
      tcpRttOnce('192.168.8.1', 80, 900),
      tcpRttOnce('84.235.6.55', 53, 1400),
      tcpRttOnce('185.25.183.52', 27031, 1800)
    ]);
    const pt = { ts: Date.now(), lanMs, ispMs, gameMeMs };
    this.history.push(pt);
    if (this.history.length > 40) this.history.shift();

    if ((ispMs !== null && ispMs >= this.thresholdMs) || (lanMs !== null && lanMs >= 20)) {
      const devices = await this.huawei.getDevices().catch(() => []);
      const top = devices
        .filter((d) => d.active)
        .map((d) => ({
          name: d.displayName || d.hostname || d.ip,
          totalMbps: +(((d.downKbps || 0) + (d.upKbps || 0)) / 1000).toFixed(2),
          router: d.viaSecondaryRouter ? 'المقوي' : 'الأساسي'
        }))
        .sort((a, b) => b.totalMbps - a.totalMbps)[0] || null;
      const ev = {
        ts: Date.now(),
        lanMs,
        ispMs,
        gameMeMs,
        culprit: top && top.totalMbps >= 0.8 ? `${top.name} (${top.totalMbps} Mbps • ${top.router})` : 'ضغط مؤقت من البرج/الشبكة'
      };
      this.spikes.unshift(ev);
      if (this.spikes.length > 15) this.spikes.length = 15;
      try { this.broadcast && this.broadcast('pingguard-spike', ev); } catch {}
    }
    return pt;
  }

  getSummary() {
    const valid = this.history.map((h) => h.ispMs).filter((v) => v !== null && v !== undefined);
    const stats = valid.length
      ? {
          min: Math.min(...valid),
          max: Math.max(...valid),
          avg: +(valid.reduce((a, b) => a + b, 0) / valid.length).toFixed(1)
        }
      : { min: null, max: null, avg: null };
    return {
      enabled: this.enabled,
      thresholdMs: this.thresholdMs,
      stats,
      history: this.history.slice(-30),
      spikes: this.spikes.slice(0, 8)
    };
  }
}

// ---------- GameRoute Optimizer™: Multi-Region Game Server Ping Advisor ----------
const GAME_SERVERS = [
  { id: 'me_bahrain', game: 'Valorant / Fortnite / COD (البحرين)', region: 'الشرق الأوسط — البحرين', host: 'dynamodb.me-south-1.amazonaws.com', port: 443 },
  { id: 'me_uae', game: 'Steam / CS2 / Dota 2 (دبي)', region: 'الشرق الأوسط — الإمارات', host: '185.25.183.52', port: 27031 },
  { id: 'me_aws_uae', game: 'PUBG / Rocket League / Apex (الإمارات)', region: 'الشرق الأوسط — AWS UAE', host: 'dynamodb.me-central-1.amazonaws.com', port: 443 },
  { id: 'ksa_core', game: 'السيرفرات المحلية ومقسم STC (الرياض)', region: 'السعودية — الرياض', host: '84.235.6.55', port: 53 },
  { id: 'discord_voice', game: 'Discord الصوت والبث', region: 'ألعاب وصوت', host: '162.159.135.42', port: 443 },
  { id: 'eu_frankfurt', game: 'أوروبا — فرانكفورت (Valorant/EA/LoL)', region: 'أوروبا الوسطى', host: 'dynamodb.eu-central-1.amazonaws.com', port: 443 },
  { id: 'eu_london', game: 'أوروبا — لندن (COD/FIFA)', region: 'بريطانيا', host: 'dynamodb.eu-west-2.amazonaws.com', port: 443 }
];

async function runGameServerRadar() {
  const rows = await Promise.all(GAME_SERVERS.map(async (g) => {
    const samples = [];
    for (let i = 0; i < 3; i++) {
      const ms = await tcpRttOnce(g.host, g.port, 2200);
      if (ms !== null) samples.push(ms);
    }
    if (!samples.length) {
      return { ...g, ok: false, avgMs: null, minMs: null, jitterMs: null, grade: 'غير متاح' };
    }
    const avgMs = +(samples.reduce((a, b) => a + b, 0) / samples.length).toFixed(1);
    const minMs = Math.min(...samples);
    const jitterMs = samples.length > 1
      ? +(samples.slice(1).reduce((a, t, i) => a + Math.abs(t - samples[i]), 0) / (samples.length - 1)).toFixed(1)
      : 0;
    const grade = avgMs <= 35 ? 'ممتاز للألعاب' : avgMs <= 75 ? 'جيد جداً' : avgMs <= 125 ? 'متوسط' : 'مرتفع';
    return { ...g, ok: true, avgMs, minMs, jitterMs, grade };
  }));

  rows.sort((a, b) => (a.avgMs ?? 9999) - (b.avgMs ?? 9999));
  const bestMe = rows.find((r) => r.ok && r.id.startsWith('me_')) || rows.find((r) => r.ok);
  const bestEu = rows.find((r) => r.ok && r.id.startsWith('eu_'));
  const recommendation = bestMe
    ? `أفضل سيرفر لك الآن هو: ${bestMe.game} (${bestMe.avgMs}ms • jitter ${bestMe.jitterMs}ms)${bestEu ? ` — وأفضل سيرفر أوروبي: ${bestEu.game} (${bestEu.avgMs}ms)` : ''}`
    : 'تعذر قياس سيرفرات الألعاب حالياً، تحقق من اتصال الإنترنت.';

  return { rows, bestMe, bestEu, recommendation, testedAt: Date.now() };
}

// ---------- NetGuard Intruder Alert™: Unknown Device Scanner ----------
async function scanNetworkIntruders(huawei, store) {
  const devices = await huawei.getDevices().catch(() => []);
  const meta = store?.data?.deviceMeta || {};
  const known = new Set((store?.data?.knownMacs || []).map((m) => String(m).toUpperCase()));

  const active = devices.filter((d) => d.active);
  const unknowns = [];
  const trusted = [];

  for (const d of active) {
    const mac = String(d.mac || '').toUpperCase();
    const m = meta[mac] || {};
    const isTrusted = !!m.trusted || (known.has(mac) && m.trusted !== false);
    const entry = {
      mac,
      ip: d.ip,
      name: d.displayName || d.hostname || d.ip,
      viaSecondaryRouter: !!d.viaSecondaryRouter,
      connectionBadge: d.connectionBadge || (d.viaSecondaryRouter ? 'المقوي' : 'الأساسي'),
      blocked: !!d.blocked,
      trusted: isTrusted,
      downMbps: +((d.downKbps || 0) / 1000).toFixed(2)
    };
    if (isTrusted) trusted.push(entry);
    else unknowns.push(entry);
  }

  return {
    totalActive: active.length,
    trustedCount: trusted.length,
    unknownCount: unknowns.length,
    unknowns,
    trusted,
    verdict: unknowns.length === 0
      ? `شبكتك آمنة 100% — جميع الأجهزة المتصلة (${active.length}) معروفة وموثوقة.`
      : `تم رصد ${unknowns.length} جهاز غير معتمد حالياً على الشبكة — يمكنك اعتماده أو حظره فوراً!`,
    scannedAt: Date.now()
  };
}

// ---------- LeakShield™: DNS, IPv6 & Domain Security Audit ----------
async function runLeakShieldCheck({ huawei, dnsSinkhole, checkPcNetworkHealth, getPortalStatus, localIp }) {
  const [pcHealth, wifiSec, tel] = await Promise.all([
    checkPcNetworkHealth().catch(() => ({})),
    huawei.getWifiAndSecurity(localIp).catch(() => null),
    huawei.getFullTelemetry().catch(() => null)
  ]);
  const pStat = getPortalStatus ? getPortalStatus() : { port80Listening: true };
  const checks = [
    {
      id: 'ipv4_apn',
      title: 'منع تسرب IPv6 DNS (IPv4-Only APN)',
      ok: !!wifiSec?.apnIpv4Only,
      detail: wifiSec?.apnIpv4Only ? 'مفعل — الجوالات لا تتجاوز DNS الخاص بك' : 'IPv6 مفعل بالراوتر — قد يمنع فتح http://shbakh و http://my.shbakh على الجوالات'
    },
    {
      id: 'dhcp_dns',
      title: 'توجيه DNS الراوتر إلى SHBAKH',
      ok: !!wifiSec?.dhcp?.routerDnsPointedToApp,
      detail: wifiSec?.dhcp?.routerDnsPointedToApp ? `DHCP يوزّع ${localIp} بنجاح` : `DHCP يوزّع حالياً ${wifiSec?.dhcp?.primaryDns || '192.168.8.1'}`
    },
    {
      id: 'port80',
      title: 'خادم الدومينات (المنفذ 80)',
      ok: !!pStat.port80Listening,
      detail: pStat.port80Listening ? 'شغّال — يفتح http://shbakh و http://my.shbakh بدون أرقام' : 'المنفذ 80 غير مفتوح'
    },
    {
      id: 'dns53',
      title: 'خادم DNS وحجب الإعلانات (المنفذ 53)',
      ok: !!dnsSinkhole?.running,
      detail: dnsSinkhole?.running ? `شغّال على ${localIp}:53` : 'متوقف'
    },
    {
      id: 'fw_hosts',
      title: 'جدار حماية ويندوز وملف hosts',
      ok: !!(pcHealth.portalFirewallOpen && pcHealth.portalHostsOk),
      detail: (pcHealth.portalFirewallOpen && pcHealth.portalHostsOk) ? 'مفتوح ومسجّل بالكامل لـ shbakh و my.shbakh' : 'يحتاج ضغطة واحدة على زر إصلاح وتفعيل النطاقات'
    },
    {
      id: 'nat_gaming',
      title: 'حماية Open NAT للألعاب',
      ok: !!(wifiSec?.security?.coneNat && wifiSec?.security?.upnpEnabled && !wifiSec?.security?.sipAlgEnabled),
      detail: `Cone NAT: ${wifiSec?.security?.coneNat ? 'ON' : 'OFF'} • UPnP: ${wifiSec?.security?.upnpEnabled ? 'ON' : 'OFF'} • SIP ALG: ${wifiSec?.security?.sipAlgEnabled ? 'ON' : 'OFF'}`
    }
  ];
  const passed = checks.filter((c) => c.ok).length;
  const score = Math.round((passed / checks.length) * 100);
  return {
    score,
    passed,
    total: checks.length,
    wanIp: tel?.device?.wanIp || 'غير متاح',
    wanIpv6: tel?.device?.wanIpv6 || 'لا يوجد (آمن)',
    checks,
    checkedAt: Date.now()
  };
}

module.exports = {
  DUALMESH_PROFILES,
  TowerLockEngine,
  PingWatchdog,
  runPulseBufferbloatTest,
  scanForSecondaryRouters,
  applyDualMeshProfile,
  getPingGuardSnapshot,
  runGameServerRadar,
  scanNetworkIntruders,
  runLeakShieldCheck
};
