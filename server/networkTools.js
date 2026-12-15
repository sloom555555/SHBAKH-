const net = require('net');
const QRCode = require('qrcode');

const PING_TARGETS = [
  { id: 'router', name: 'بوابة الراوتر (Huawei 5G)', region: 'LAN', host: '192.168.8.1', port: 80 },
  { id: 'stc', name: 'مقسم STC الرياض المباشر', region: 'KSA Core', host: '84.235.6.55', port: 53 },
  { id: 'steam_me', name: 'سيرفر ألعاب Steam الخليج (دبي)', region: 'ME Gaming', host: '185.25.183.52', port: 27031 },
  { id: 'eos_game', name: 'سيرفر ROB RUN / Epic Online', region: 'Game Relay', host: '15.207.127.255', port: 443 },
  { id: 'gulf', name: 'سيرفر الخليج السريع (Quad9 ME)', region: 'ME Edge', host: '9.9.9.9', port: 443 },
  { id: 'discord', name: 'سيرفر الألعاب والصوت (Discord)', region: 'Gaming Voice', host: '162.159.135.42', port: 443 },
  { id: 'cloudflare', name: 'Cloudflare العالمي', region: 'Global CDN', host: '1.1.1.1', port: 443 },
  { id: 'eu', name: 'سيرفر ألعاب أوروبا — فرانكفورت', region: 'EU Gaming', host: 'dynamodb.eu-central-1.amazonaws.com', port: 443 }
];

function tcpPingOnce(host, port, timeoutMs = 2500) {
  return new Promise((resolve) => {
    const start = performance.now();
    const socket = new net.Socket();
    let settled = false;
    const finish = (ms) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve(ms);
    };
    socket.setTimeout(timeoutMs);
    socket.once('connect', () => finish(Math.round((performance.now() - start) * 10) / 10));
    socket.once('timeout', () => finish(null));
    socket.once('error', () => finish(null));
    socket.connect(port, host);
  });
}

async function runPingRadar() {
  const results = await Promise.all(
    PING_TARGETS.map(async (t) => {
      const s1 = await tcpPingOnce(t.host, t.port);
      const s2 = await tcpPingOnce(t.host, t.port);
      const samples = [s1, s2].filter((x) => x !== null);
      if (samples.length === 0) {
        return { ...t, ms: null, jitter: null, status: 'offline' };
      }
      const avg = Math.round((samples.reduce((a, b) => a + b, 0) / samples.length) * 10) / 10;
      const jitter = samples.length > 1 ? Math.round(Math.abs(samples[0] - samples[1]) * 10) / 10 : 0;
      const status = avg <= 35 ? 'excellent' : avg <= 85 ? 'good' : 'high';
      return { ...t, ms: avg, jitter, status };
    })
  );
  return results;
}

const WEATHER_LABELS = {
  0: { label: 'سماء صافية', icon: 'sun' },
  1: { label: 'صافي غالباً', icon: 'sun' },
  2: { label: 'غائم جزئياً', icon: 'cloud-sun' },
  3: { label: 'غائم', icon: 'cloud' },
  45: { label: 'ضباب خفيف', icon: 'cloud' },
  51: { label: 'رذاذ مطر', icon: 'cloud-rain' },
  61: { label: 'أمطار خفيفة', icon: 'cloud-rain' },
  63: { label: 'أمطار متوسطة', icon: 'cloud-rain' },
  65: { label: 'أمطار غزيرة', icon: 'cloud-rain' },
  95: { label: 'عاصفة رعدية', icon: 'cloud-lightning' }
};

let cachedGeoWeather = null;
let cachedAt = 0;

async function getLocationAndWeather(cityOverride = '') {
  if (cachedGeoWeather && Date.now() - cachedAt < 10 * 60 * 1000 && !cityOverride) {
    return cachedGeoWeather;
  }
  let city = cityOverride || 'الرياض';
  let region = 'المملكة العربية السعودية';
  let country = 'SA';
  let lat = 24.7136;
  let lon = 46.6753;
  let isp = 'STC Saudi Telecom';

  try {
    const geoRes = await fetch('https://ipwho.is/?lang=ar', { signal: AbortSignal.timeout(4000) });
    if (geoRes.ok) {
      const g = await geoRes.json();
      if (g && g.success !== false) {
        city = cityOverride || g.city || city;
        region = g.region || g.country || region;
        country = g.country_code || country;
        lat = g.latitude || lat;
        lon = g.longitude || lon;
        isp = (g.connection && (g.connection.isp || g.connection.org)) || isp;
      }
    }
  } catch {}

  let tempC = 26;
  let windKmh = 11;
  let humidity = 30;
  let weather = { label: 'أجواء معتدلة', icon: 'sun' };

  try {
    const wRes = await fetch(
      `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,relative_humidity_2m,weather_code,wind_speed_10m`,
      { signal: AbortSignal.timeout(4000) }
    );
    if (wRes.ok) {
      const w = await wRes.json();
      if (w && w.current) {
        tempC = Math.round(w.current.temperature_2m);
        humidity = Math.round(w.current.relative_humidity_2m || 30);
        windKmh = Math.round(w.current.wind_speed_10m || 10);
        const code = w.current.weather_code;
        weather = WEATHER_LABELS[code] || (code >= 60 ? WEATHER_LABELS[61] : WEATHER_LABELS[1]);
      }
    }
  } catch {}

  cachedGeoWeather = {
    city,
    region,
    country,
    lat,
    lon,
    isp,
    tempC,
    humidity,
    windKmh,
    condition: weather.label,
    weatherIcon: weather.icon,
    updatedAt: Date.now()
  };
  cachedAt = Date.now();
  return cachedGeoWeather;
}

async function runSpeedTest(onProgress) {
  const basePing = await tcpPingOnce('1.1.1.1', 443);
  onProgress({ phase: 'ping', basePingMs: basePing || 45, dlMbps: 0, ulMbps: 0, progress: 10 });

  // Multi-stream download test (4 parallel chunks from Cloudflare CDN for 6 seconds)
  let totalDlBytes = 0;
  let loadedPingSamples = [];
  const dlStart = performance.now();
  const dlDuration = 6000;
  const abortCtrl = new AbortController();
  const stopTimer = setTimeout(() => abortCtrl.abort(), dlDuration);

  const dlUrls = [
    'https://proof.ovh.net/files/10Mb.dat',
    'https://speed.cloudflare.com/__down?bytes=25000000'
  ];
  const worker = async (idx) => {
    const baseU = dlUrls[idx % dlUrls.length];
    while (performance.now() - dlStart < dlDuration) {
      try {
        const sep = baseU.includes('?') ? '&' : '?';
        const res = await fetch(`${baseU}${sep}r=${Math.random()}`, {
          signal: abortCtrl.signal,
          headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' }
        });
        if (!res.ok || !res.body) break;
        const reader = res.body.getReader();
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          totalDlBytes += value.byteLength;
        }
      } catch {
        break;
      }
    }
  };

  const progressTicker = setInterval(async () => {
    const elapsed = (performance.now() - dlStart) / 1000;
    if (elapsed > 0.3) {
      const mbps = +(((totalDlBytes * 8) / elapsed) / 1e6).toFixed(1);
      const p = await tcpPingOnce('1.1.1.1', 443, 900);
      if (p !== null) loadedPingSamples.push(p);
      onProgress({
        phase: 'download',
        basePingMs: basePing || 45,
        dlMbps: mbps,
        ulMbps: 0,
        progress: Math.min(60, 10 + Math.round((elapsed / 6) * 50))
      });
    }
  }, 600);

  await Promise.all([worker(0), worker(1), worker(2), worker(3)]);
  clearTimeout(stopTimer);
  clearInterval(progressTicker);

  const dlElapsed = Math.max(0.5, (performance.now() - dlStart) / 1000);
  const finalDlMbps = +(((totalDlBytes * 8) / dlElapsed) / 1e6).toFixed(1);

  // Upload test (parallel 2MB POST bursts for 4 seconds)
  let totalUlBytes = 0;
  const ulPayload = Buffer.alloc(1500000, 0x61);
  const ulStart = performance.now();
  const ulDuration = 4000;

  const ulWorker = async () => {
    while (performance.now() - ulStart < ulDuration) {
      try {
        const r = await fetch(`https://speed.cloudflare.com/__up?r=${Math.random()}`, {
          method: 'POST',
          headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' },
          body: ulPayload,
          signal: AbortSignal.timeout(4000)
        });
        if (r.ok) totalUlBytes += ulPayload.byteLength;
      } catch {
        break;
      }
    }
  };

  const ulTicker = setInterval(() => {
    const elapsed = (performance.now() - ulStart) / 1000;
    if (elapsed > 0.3) {
      const ulMbps = +(((totalUlBytes * 8) / elapsed) / 1e6).toFixed(1);
      onProgress({
        phase: 'upload',
        basePingMs: basePing || 45,
        dlMbps: finalDlMbps,
        ulMbps,
        progress: Math.min(95, 60 + Math.round((elapsed / 4) * 35))
      });
    }
  }, 500);

  await Promise.all([ulWorker(), ulWorker()]);
  clearInterval(ulTicker);

  const ulElapsed = Math.max(0.5, (performance.now() - ulStart) / 1000);
  const finalUlMbps = +(((totalUlBytes * 8) / ulElapsed) / 1e6).toFixed(1);
  const avgLoadedPing = loadedPingSamples.length
    ? Math.round(loadedPingSamples.reduce((a, b) => a + b, 0) / loadedPingSamples.length)
    : (basePing || 45);
  const bufferbloatMs = Math.max(0, Math.round(avgLoadedPing - (basePing || avgLoadedPing)));

  const summary = {
    phase: 'done',
    basePingMs: basePing || 45,
    loadedPingMs: avgLoadedPing,
    bufferbloatMs,
    dlMbps: finalDlMbps,
    ulMbps: finalUlMbps,
    progress: 100,
    completedAt: Date.now()
  };
  onProgress(summary);
  return summary;
}

async function makeQrDataUrl(text) {
  return QRCode.toDataURL(text, {
    margin: 1,
    width: 280,
    color: { dark: '#e6f7ff', light: '#00000000' }
  });
}

module.exports = {
  runPingRadar,
  getLocationAndWeather,
  runSpeedTest,
  makeQrDataUrl
};

