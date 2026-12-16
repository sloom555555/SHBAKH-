const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { exec } = require('child_process');
const { WebSocketServer } = require('ws');

const { store } = require('./store');
const { HuaweiClient } = require('./huaweiClient');
const { DnsSinkhole, getLocalLanIp } = require('./dnsSinkhole');
const { PcAppBlocker } = require('./pcAppBlocker');
const { PacketEnforcer } = require('./packetEnforcer');
const { SecondaryRouterClient } = require('./secondaryRouterClient');
const { discoverRelatedDomains, inspectDomainLive, extractCleanDomain } = require('./domainIntelligence');
const { runPingRadar, getLocationAndWeather, runSpeedTest, makeQrDataUrl } = require('./networkTools');
const { AdBlocker, normalizeDomain } = require('./adBlocker');
const { checkPcNetworkHealth, ensurePortalFirewallAndHosts, optimizeWindowsNetwork, optimizeRouterFastPath, autoTuneBest5GBands } = require('./networkOptimizer');
const { runSmartTune } = require('./smartTuner');
const {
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
} = require('./shbakhTech');
const {
  MikroTikClient,
  OpenWrtClient,
  NokiaFastMileClient,
  HuaweiHarmonyClient,
  Zte5gClient,
  detectRouterFamily,
  getRouterCatalogPayload
} = require('./routerAdapters');
const towerLock = new TowerLockEngine();
let pingWatchdog = null;
let lastDetectedRouter = null;
let portal80Listening = false;
let portal80Error = null;
function getPortalStatus() {
  return { port80Listening: portal80Listening, port80Error: portal80Error };
}
const {
  emergencyRestoreAll,
  computeBandwidthRadar,
  runNetworkDoctor,
  createRouterSnapshot,
  applyRouterSnapshot,
  AutoGameGuard,
  runDnsBenchmark,
  applyDnsServersToSystem,
  flushAllNetworkCaches,
  SceneSchedulerDaemon
} = require('./smartFeatures');

let activePort = Number(process.env.SHBAKH_PORT || 3888);
let windowShowHandler = null;
function setWindowShowHandler(fn) {
  windowShowHandler = fn;
}

const ROOT_DIR = path.join(__dirname, '..');
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');
const APK_FILE_PATH = path.join(ROOT_DIR, 'SHBAKH-Android.apk');

const huawei = new HuaweiClient(store);
const secondaryRouter = new SecondaryRouterClient(store);
const packetEnforcer = new PacketEnforcer(store, huawei, secondaryRouter, getLocalLanIp);
const adBlocker = new AdBlocker(store);
const wssClients = new Set();

let cachedPortalDevices = [];
let cachedPortalDevicesAt = 0;
async function getCachedDevicesForPortal() {
  if (Date.now() - cachedPortalDevicesAt < 10000 && cachedPortalDevices.length > 0) {
    return cachedPortalDevices;
  }
  try {
    const d = await huawei.getDevices();
    if (Array.isArray(d)) {
      cachedPortalDevices = d;
      cachedPortalDevicesAt = Date.now();
      dnsSinkhole.updateDeviceDirectory(d);
    }
  } catch {}
  return cachedPortalDevices;
}

function broadcast(type, payload) {
  const msg = JSON.stringify({ type, payload, ts: Date.now() });
  for (const ws of wssClients) {
    if (ws.readyState === 1) {
      try { ws.send(msg); } catch {}
    }
  }
}

const dnsSinkhole = new DnsSinkhole(store, (ev) => {
  broadcast('dns-blocked', ev);
  if (ev.ruleType !== 'app-subfeature' && ev.ruleType !== 'adblock' && ev.ruleType !== 'self-app' && ev.ruleType !== 'self-domain') {
    packetEnforcer.harvestBlockedSubdomain(ev.domain, ev.ruleMode, ev.ruleDevices).catch(() => {});
  }
}, adBlocker);

const pcBlocker = new PcAppBlocker(store, (ev) => {
  broadcast('pc-app-killed', ev);
});

const autoGameGuard = new AutoGameGuard(store, huawei, (st) => {
  broadcast('autogame-updated', st);
});

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.apk': 'application/vnd.android.package-archive'
};

function sendJson(res, status, data) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(JSON.stringify(data));
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (c) => {
      raw += c;
      if (raw.length > 1e6) req.destroy();
    });
    req.on('end', () => {
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error('تنسيق الطلب غير صالح'));
      }
    });
    req.on('error', reject);
  });
}

// Unified App & Web Security: Session Tokens + Password Lock + Remote PIN
const authFailures = new Map();
const authSessions = new Map(); // token -> expiresAt

function clientIpOf(req) {
  return String(req.socket?.remoteAddress || '').replace(/^::ffff:/, '');
}

function isTrustedLocal(req) {
  const ip = clientIpOf(req);
  return ip === '127.0.0.1' || ip === '::1' || ip === getLocalLanIp();
}

function isValidSessionToken(tok) {
  if (!tok) return false;
  const exp = authSessions.get(tok);
  if (!exp) return false;
  if (Date.now() > exp) {
    authSessions.delete(tok);
    return false;
  }
  return true;
}

function createSessionToken() {
  const tok = crypto.randomBytes(24).toString('hex');
  authSessions.set(tok, Date.now() + 7 * 24 * 60 * 60 * 1000);
  if (authSessions.size > 50) {
    const oldest = authSessions.keys().next().value;
    authSessions.delete(oldest);
  }
  return tok;
}

function checkRequestAuth(req, urlObj) {
  const sec = store.data.security || {};
  const lockOn = !!(sec.lockEnabled && sec.passwordHash);
  const token = String(req.headers['x-shbakh-token'] || (urlObj && urlObj.searchParams.get('token')) || '');

  if (isValidSessionToken(token)) return { ok: true };

  // When App Password Lock is enabled, BOTH PC EXE and Web UI require unlocking with password!
  if (lockOn) {
    return { ok: false, code: 'LOCKED' };
  }

  // When App Password Lock is disabled, local PC passes directly; remote devices use 6-digit PIN
  if (isTrustedLocal(req)) return { ok: true };

  const ip = clientIpOf(req);
  const rec = authFailures.get(ip) || { count: 0, until: 0 };
  if (rec.until > Date.now()) return { ok: false, code: 'RATE_LIMITED' };
  const givenPin = String(req.headers['x-shbakh-pin'] || (urlObj && urlObj.searchParams.get('pin')) || '');
  if (givenPin && givenPin === String(sec.pin || '')) {
    authFailures.delete(ip);
    return { ok: true };
  }
  return { ok: false, code: 'PIN_REQUIRED' };
}

function isLanClient(req) {
  const ip = clientIpOf(req).toLowerCase();
  return ip === '127.0.0.1' || ip === '::1' || ip.startsWith('192.168.') || ip.startsWith('10.') || /^172\.(1[6-9]|2\d|3[0-1])\./.test(ip) || ip.startsWith('fe80:') || ip.startsWith('fc') || ip.startsWith('fd');
}

function isAllowedHost(req) {
  const hostNoPort = String(req.headers.host || '').toLowerCase().split(':')[0];
  return [
    '127.0.0.1', 'localhost', getLocalLanIp(),
    'shbakh', 'www.shbakh', 'admin.shbakh',
    'my.shbakh', 'www.my.shbakh', 'me.shbakh', 'shbakh.lan', 'portal.shbakh', 'shbakh.local', 'my.shbakh.local'
  ].includes(hostNoPort);
}

function getCombinedFilterStatus() {
  return {
    ...dnsSinkhole.getStatus(),
    ...packetEnforcer.getStatus(),
    adBlock: adBlocker.getStatus(),
    networkFreeze: store.data.networkFreeze || { active: false, frozenMacs: [] }
  };
}

async function syncAllFilterTargets() {
  dnsSinkhole.cache.clear();
  dnsSinkhole.syncWindowsHostsFile();

  if (store.data.dnsGuard.syncRouterUrlFilter) {
    const globalDomains = store.data.domainRules
      .filter((r) => r.enabled && r.mode === 'all')
      .map((r) => r.domain);

    for (const app of store.getNetworkAppsWithState()) {
      if ((app.mode || 'all') === 'all') {
        if (app.blockRun) globalDomains.push(...app.runDomains.slice(0, 2));
        if (app.blockDownload) globalDomains.push(...app.downloadDomains.slice(0, 2));
      }
    }
    await huawei.syncUrlFilters(globalDomains);
  }

  await packetEnforcer.syncNow(dnsSinkhole.running);
}

async function applySmartScene(sceneId) {
  store.data.activeScene = sceneId;
  const updateIds = ['steam', 'psn', 'epic', 'winupdate', 'appleupdates', 'googleplay'];
  const distractIds = ['tiktok', 'youtube', 'instagram', 'snapchat', 'roblox', 'netflix', 'twitch'];

  for (const id of [...updateIds, ...distractIds]) {
    if (store.data.networkAppStates[id]?.sceneManaged) {
      store.data.networkAppStates[id].blockRun = false;
      store.data.networkAppStates[id].blockDownload = false;
      store.data.networkAppStates[id].sceneManaged = false;
    }
  }
  store.data.dnsGuard.familySafeMode = false;

  if (sceneId === 'gaming') {
    for (const id of updateIds) {
      store.data.networkAppStates[id] = {
        ...(store.data.networkAppStates[id] || {}),
        blockRun: false,
        blockDownload: true,
        mode: 'all',
        devices: [],
        sceneManaged: true
      };
    }
  } else if (sceneId === 'focus') {
    const localIp = getLocalLanIp();
    for (const id of distractIds) {
      store.data.networkAppStates[id] = {
        ...(store.data.networkAppStates[id] || {}),
        blockRun: true,
        blockDownload: true,
        mode: 'except',
        devices: [localIp],
        sceneManaged: true
      };
    }
  } else if (sceneId === 'family') {
    store.data.dnsGuard.familySafeMode = true;
    for (const id of ['tiktok', 'snapchat']) {
      store.data.networkAppStates[id] = {
        ...(store.data.networkAppStates[id] || {}),
        blockRun: true,
        blockDownload: true,
        mode: 'all',
        devices: [],
        sceneManaged: true
      };
    }
  }

  store.save();
  await syncAllFilterTargets();
}

const server = http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    return res.end();
  }
  if (!isAllowedHost(req)) {
    res.writeHead(421);
    return res.end('Misdirected Request');
  }

  const urlObj = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const pathname = urlObj.pathname;

  try {
    // Public endpoints allowed before unlocking: window wakeup, auth status, login, and APK download
    if (pathname === '/api/window/show' && req.method === 'POST') {
      if (!isTrustedLocal(req)) return sendJson(res, 403, { ok: false });
      if (windowShowHandler) {
        try { windowShowHandler(); } catch {}
      }
      return sendJson(res, 200, { ok: true, version: '5.0', hasWindow: !!windowShowHandler });
    }

    if (pathname === '/api/auth/status' && req.method === 'GET') {
      const sec = store.data.security || {};
      const auth = checkRequestAuth(req, urlObj);
      return sendJson(res, 200, {
        ok: true,
        authenticated: auth.ok,
        reason: auth.code || null,
        lockEnabled: !!(sec.lockEnabled && sec.passwordHash),
        hasPassword: !!sec.passwordHash,
        isLocal: isTrustedLocal(req)
      });
    }

    if (pathname === '/api/auth/login' && req.method === 'POST') {
      const ip = clientIpOf(req);
      const rec = authFailures.get(ip) || { count: 0, until: 0 };
      if (rec.until > Date.now()) {
        return sendJson(res, 429, { ok: false, error: 'تم إيقاف المحاولات مؤقتاً لمدة 5 دقائق بسبب تكرار الخطأ' });
      }
      const body = await readJsonBody(req);
      const sec = store.data.security || {};
      const lockOn = !!(sec.lockEnabled && sec.passwordHash);
      const secret = String(body.password || body.pin || '').trim();

      let valid = false;
      if (lockOn) {
        valid = store.verifyAppPassword(secret);
      } else {
        valid = (sec.passwordHash && store.verifyAppPassword(secret)) || (secret && secret === String(sec.pin || ''));
      }

      if (!valid) {
        rec.count += 1;
        if (rec.count >= 8) {
          rec.until = Date.now() + 5 * 60 * 1000;
          rec.count = 0;
        }
        authFailures.set(ip, rec);
        return sendJson(res, 401, { ok: false, error: 'كلمة المرور أو رمز الدخول غير صحيح' });
      }

      authFailures.delete(ip);
      const token = createSessionToken();
      return sendJson(res, 200, { ok: true, token });
    }

    if ((pathname === '/get' || pathname === '/get/') && req.method === 'GET') {
      const html = `<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>تحميل تطبيق SHBAKH</title><style>body{margin:0;background:#0b0f17;color:#e5e7eb;font-family:Segoe UI,Tahoma,sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;padding:18px}.card{max-width:420px;width:100%;background:#111827;border:1px solid #1f2937;border-radius:16px;padding:22px;text-align:center}h1{font-size:20px;margin:10px 0 6px}p{font-size:13px;color:#9ca3af;line-height:1.6}.btn{display:block;padding:12px 16px;border-radius:10px;text-decoration:none;font-weight:700;margin-top:10px}.primary{background:#2563eb;color:#fff}.ghost{background:#1f2937;color:#e5e7eb}</style></head><body><div class="card"><img src="/icon.svg" style="width:62px;height:62px;border-radius:14px"><h1>شَبَكَة — SHBAKH Apex v8.0</h1><p>حمّل تطبيق الأندرويد المستقل (يعمل مع الراوتر حتى والكمبيوتر مطفأ)، أو افتح لوحة التحكم عبر المتصفح برمز الدخول.</p><a class="btn primary" href="/download">تحميل تطبيق الأندرويد (.APK) الآن</a><a class="btn ghost" href="http://shbakh">فتح لوحة التحكم (برمز PIN)</a><a class="btn ghost" href="http://my.shbakh">فتح بوابة العائلة (my.shbakh)</a></div></body></html>`;
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' });
      return res.end(html);
    }

    if ((pathname === '/download' || pathname === '/download/' || pathname === '/apk' || pathname === '/download/SHBAKH-Android.apk') && req.method === 'GET') {
      if (!fs.existsSync(APK_FILE_PATH)) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        return res.end('ملف تطبيق الأندرويد قيد التجهيز');
      }
      const stat = fs.statSync(APK_FILE_PATH);
      res.writeHead(200, {
        'Content-Type': 'application/vnd.android.package-archive',
        'Content-Length': stat.size,
        'Content-Disposition': 'attachment; filename="SHBAKH-Android.apk"',
        'Cache-Control': 'no-store'
      });
      return fs.createReadStream(APK_FILE_PATH).pipe(res);
    }

    // =========================================================================
    // PUBLIC SELF-SERVICE PERSONAL PORTAL (/api/me/*) — Isolated Per Visitor IP
    // Accessible to anyone on the local Wi-Fi without Admin Password/PIN!
    // =========================================================================
    if (pathname.startsWith('/api/me/')) {
      if (!isLanClient(req)) return sendJson(res, 403, { ok: false, error: 'متاح لأجهزة الشبكة المحلية فقط' });
      if (store.data.memberPortal?.enabled === false) {
        return sendJson(res, 403, { ok: false, error: 'بوابة الأعضاء متوقفة حالياً من قِبل مدير الشبكة' });
      }
      const rawIp = clientIpOf(req);
      const visitorIp = (rawIp === '127.0.0.1' || rawIp === '::1') ? getLocalLanIp() : rawIp;
      const allDevs = await getCachedDevicesForPortal();
      const liveDev = allDevs.find((d) => d.ip === visitorIp) || null;
      const prof = store.getMemberProfile(visitorIp, liveDev, req.headers['user-agent'] || '');

      if (pathname === '/api/me/ping' && req.method === 'GET') {
        const snap = await getPingGuardSnapshot(huawei, secondaryRouter);
        return sendJson(res, 200, {
          ok: true,
          visitorIp,
          lanMs: snap.lanMs,
          ispMs: snap.ispMs,
          gameMeMs: snap.gameMeMs,
          viaSecondaryRouter: !!liveDev?.viaSecondaryRouter,
          connectionBadge: liveDev?.connectionBadge || 'Wi-Fi'
        });
      }

      if (pathname === '/api/me/state' && req.method === 'GET') {
        const adminRestrictions = [];
        if (liveDev?.blocked) adminRestrictions.push('الإنترنت مقطوع إدارياً عن هذا الجهاز');
        if (store.data.networkFreeze?.active && visitorIp !== getLocalLanIp()) {
          adminRestrictions.push('وضع تجميد الشبكة العام نشط حالياً');
        }
        for (const app of store.getNetworkAppsWithState()) {
          const inList = (app.devices || []).includes(visitorIp) || (liveDev?.mac && (app.devices || []).includes(liveDev.mac));
          const applies = (app.mode || 'all') === 'all' || (app.mode === 'except' && !inList) || (app.mode === 'only' && inList);
          if (applies && app.blockRun) adminRestrictions.push(`محظور من الإدارة: ${app.name}`);
        }
        for (const dr of store.data.domainRules) {
          if (!dr.enabled) continue;
          const inList = (dr.devices || []).includes(visitorIp) || (liveDev?.mac && (dr.devices || []).includes(liveDev.mac));
          const applies = dr.mode === 'all' || (dr.mode === 'except' && !inList) || (dr.mode === 'only' && inList);
          if (applies) adminRestrictions.push(`موقع محظور إدارياً: ${dr.domain}`);
        }

        return sendJson(res, 200, {
          ok: true,
          visitorIp,
          profile: prof,
          liveDevice: liveDev
            ? {
                hostname: liveDev.hostname,
                displayName: liveDev.displayName,
                mac: liveDev.mac,
                connectionBadge: liveDev.connectionBadge,
                viaSecondaryRouter: liveDev.viaSecondaryRouter,
                downMbps: +(liveDev.downKbps / 1000).toFixed(2),
                upMbps: +(liveDev.upKbps / 1000).toFixed(2),
                rxMB: liveDev.rxMB,
                txMB: liveDev.txMB,
                onlineSeconds: liveDev.onlineSeconds,
                blocked: liveDev.blocked
              }
            : null,
          globalAdBlock: {
            enabled: !!store.data.adBlock?.enabled,
            allowUserOverride: store.data.adBlock?.allowUserOverride !== false,
            totalLoadedDomains: adBlocker.getTotalLoadedDomains()
          },
          portalPermissions: store.data.memberPortal,
          adminRestrictions,
          appsCatalog: store.getAllNetworkAppDefs().map((a) => ({
            id: a.id,
            name: a.name,
            category: a.category,
            icon: a.icon,
            subFeatures: (a.subFeatures || []).map((sf) => ({ id: sf.id, label: sf.label }))
          })),
          theme: store.data.ui?.theme || 'dark'
        });
      }

      if (pathname === '/api/me/profile' && req.method === 'POST') {
        const body = await readJsonBody(req);
        if (store.data.memberPortal?.allowCustomName !== false && body.customName !== undefined) {
          prof.customName = String(body.customName || '').trim().slice(0, 32);
          if (liveDev?.mac) {
            store.data.deviceMeta[liveDev.mac] = {
              ...(store.data.deviceMeta[liveDev.mac] || {}),
              nickname: prof.customName || liveDev.hostname
            };
            if (liveDev.id && prof.customName) {
              huawei.renameDeviceOnRouter(liveDev.id, prof.customName).catch(() => {});
            }
          }
        }
        if (body.icon) prof.icon = String(body.icon).slice(0, 20);
        if (body.bio !== undefined) prof.bio = String(body.bio || '').trim().slice(0, 160);
        if (Array.isArray(body.notes)) {
          prof.notes = body.notes
            .slice(0, 30)
            .map((n) => ({
              id: String(n.id || crypto.randomUUID().slice(0, 8)),
              text: String(n.text || '').trim().slice(0, 240),
              done: !!n.done,
              at: Number(n.at || Date.now())
            }))
            .filter((n) => n.text);
        }
        store.save();
        cachedPortalDevicesAt = 0;
        broadcast('portal-updated', { memberProfiles: store.data.memberProfiles });
        return sendJson(res, 200, { ok: true, profile: prof });
      }

      if (pathname === '/api/me/adblock' && req.method === 'POST') {
        if (store.data.memberPortal?.allowSelfAdBlock === false) {
          return sendJson(res, 403, { ok: false, error: 'تخصيص مانع الإعلانات الفردي مقفل من الإدارة' });
        }
        const body = await readJsonBody(req);
        if (body.mode && ['auto', 'on', 'off'].includes(body.mode)) prof.adBlock.mode = body.mode;
        if (body.aggressiveness && ['light', 'balanced', 'strict'].includes(body.aggressiveness)) {
          prof.adBlock.aggressiveness = body.aggressiveness;
        }
        if (body.categories && typeof body.categories === 'object') {
          prof.adBlock.categories = { ...(prof.adBlock.categories || {}), ...body.categories };
        }
        if (Array.isArray(body.whitelist)) {
          prof.adBlock.whitelist = [...new Set(body.whitelist.map(normalizeDomain).filter(Boolean))].slice(0, 80);
        }
        store.save();
        dnsSinkhole.cache.clear();
        packetEnforcer.scheduleSync(400);
        broadcast('portal-updated', { memberProfiles: store.data.memberProfiles });
        return sendJson(res, 200, { ok: true, profile: prof });
      }

      if (pathname === '/api/me/selfblock' && req.method === 'POST') {
        if (store.data.memberPortal?.allowSelfAppBlock === false) {
          return sendJson(res, 403, { ok: false, error: 'الحظر الشخصي غير متاح حالياً' });
        }
        const body = await readJsonBody(req);
        if (body.safeSearch !== undefined) prof.selfBlock.safeSearch = !!body.safeSearch;
        if (body.youtubeRestricted !== undefined) prof.selfBlock.youtubeRestricted = !!body.youtubeRestricted;
        if (Array.isArray(body.apps)) prof.selfBlock.apps = body.apps.slice(0, 30);
        if (body.subFeatures && typeof body.subFeatures === 'object') prof.selfBlock.subFeatures = body.subFeatures;
        if (Array.isArray(body.domains)) {
          prof.selfBlock.domains = [...new Set(body.domains.map(normalizeDomain).filter((d) => d && d.includes('.')))].slice(0, 50);
        }
        if (body.startTimerMinutes !== undefined) {
          const mins = Number(body.startTimerMinutes || 0);
          if (mins > 0) {
            prof.selfBlock.timerEndsAt = Date.now() + Math.min(720, mins) * 60000;
            prof.selfBlock.timerLabel = String(body.timerLabel || 'جلسة تركيز شخصية').slice(0, 40);
          } else {
            prof.selfBlock.timerEndsAt = null;
            prof.selfBlock.timerLabel = '';
          }
        }
        if (body.clearStats) {
          prof.stats = { adsBlocked: 0, rulesBlocked: 0, totalQueries: prof.stats?.totalQueries || 0, recentEvents: [] };
        }
        store.save();
        dnsSinkhole.cache.clear();
        packetEnforcer.scheduleSync(400);
        broadcast('portal-updated', { memberProfiles: store.data.memberProfiles });
        return sendJson(res, 200, { ok: true, profile: prof });
      }
    }

    if (pathname.startsWith('/api/')) {
      const auth = checkRequestAuth(req, urlObj);
      if (!auth.ok) {
        return sendJson(res, 401, { ok: false, error: auth.code || 'LOCKED' });
      }
      if (req.method === 'POST' && !String(req.headers['content-type'] || '').includes('application/json')) {
        return sendJson(res, 415, { ok: false, error: 'JSON body required' });
      }
    }

    if (pathname === '/api/auth/logout' && req.method === 'POST') {
      const token = String(req.headers['x-shbakh-token'] || '');
      if (token) authSessions.delete(token);
      return sendJson(res, 200, { ok: true });
    }

    if (pathname === '/api/auth/config' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const sec = store.data.security || {};
      if (sec.lockEnabled && sec.passwordHash) {
        if (!store.verifyAppPassword(body.currentPassword || '')) {
          return sendJson(res, 403, { ok: false, error: 'كلمة المرور الحالية غير صحيحة' });
        }
      }
      if (body.regeneratePin) {
        store.data.security.pin = String(crypto.randomInt(100000, 1000000));
        store.save();
      }
      if (body.newPassword !== undefined || body.lockEnabled !== undefined) {
        const wantEnable = body.lockEnabled !== undefined ? !!body.lockEnabled : !!sec.lockEnabled;
        if (wantEnable && !body.newPassword && !sec.passwordHash) {
          return sendJson(res, 400, { ok: false, error: 'عيّن كلمة مرور أولاً (4 خانات على الأقل) لتفعيل قفل الحماية' });
        }
        if (body.newPassword) {
          store.setAppPassword(body.newPassword, wantEnable);
        } else {
          store.data.security.lockEnabled = wantEnable;
          store.save();
        }
      }
      const token = createSessionToken();
      return sendJson(res, 200, {
        ok: true,
        token,
        security: {
          lockEnabled: !!(store.data.security.lockEnabled && store.data.security.passwordHash),
          hasPassword: !!store.data.security.passwordHash,
          pin: store.data.security.pin
        }
      });
    }

    if (pathname === '/api/bootstrap' && req.method === 'GET') {
      const localIp = getLocalLanIp();
      const pin = store.data.security.pin;
      const lockOn = !!(store.data.security.lockEnabled && store.data.security.passwordHash);
      const adminFriendlyUrl = 'http://shbakh';
      const mobileUrl = adminFriendlyUrl; // Protected by PIN/Password (برمز)
      const mobileCleanUrl = adminFriendlyUrl;
      const portalUrl = `http://${localIp}:${activePort}/me`;
      const portalFriendlyUrl = 'http://my.shbakh';
      const apkDownloadUrl = 'http://shbakh/download';
      const apkAvailable = fs.existsSync(APK_FILE_PATH);
      const apkSizeMB = apkAvailable ? +(fs.statSync(APK_FILE_PATH).size / (1024 * 1024)).toFixed(2) : 0;

      const [telemetry, devices, wifiSec, schedules, geoWeather, qrDataUrl, portalQrDataUrl, apkQrDataUrl, isAdmin, pcHealth] = await Promise.all([
        huawei.getFullTelemetry().catch((e) => ({ error: e.message })),
        huawei.getDevices().catch(() => []),
        huawei.getWifiAndSecurity(localIp).catch(() => null),
        huawei.getTimeSchedules().catch(() => []),
        getLocationAndWeather(store.data.ui.cityOverride),
        makeQrDataUrl(mobileUrl),
        makeQrDataUrl(portalFriendlyUrl).catch(() => null),
        apkAvailable ? makeQrDataUrl(apkDownloadUrl).catch(() => null) : Promise.resolve(null),
        pcBlocker.checkAdmin(),
        checkPcNetworkHealth().catch(() => ({}))
      ]);
      if (Array.isArray(devices)) {
        cachedPortalDevices = devices;
        cachedPortalDevicesAt = Date.now();
        dnsSinkhole.updateDeviceDirectory(devices);
      }
      let guestQrDataUrl = null;
      if (wifiSec?.guestWifi?.ssid) {
        guestQrDataUrl = await makeQrDataUrl(`WIFI:T:NOPASS;S:${wifiSec.guestWifi.ssid};;`).catch(() => null);
      }
      if (telemetry && !telemetry.error) towerLock.ingest(telemetry);
      return sendJson(res, 200, {
        ok: true,
        serverInfo: {
          version: '8.5',
          localIp,
          pcHealth,
          port: activePort,
          pcUrl: `http://127.0.0.1:${activePort}`,
          adminFriendlyUrl,
          mobileFallbackUrl: `http://${localIp}:${activePort}/mobile`,
          apkFallbackUrl: `http://${localIp}:${activePort}/download`,
          mobileUrl: mobileCleanUrl,
          portalUrl,
          portalFriendlyUrl,
          portalQrDataUrl,
          port80Listening: portal80Listening,
          port80Error: portal80Error,
          pin,
          lockEnabled: lockOn,
          hasPassword: !!store.data.security.passwordHash,
          qrDataUrl,
          guestQrDataUrl,
          apkAvailable,
          apkSizeMB,
          apkDownloadUrl,
          apkQrDataUrl,
          isAdmin,
          startupEnabled: pcBlocker.isStartupEnabled(),
          routerHost: store.data.router.host,
          routerUser: store.data.router.username
        },
        telemetry,
        devices,
        wifiSec,
        schedules,
        geoWeather,
        dnsStatus: getCombinedFilterStatus(),
        adBlock: adBlocker.getStatus(),
        memberPortal: store.data.memberPortal,
        memberProfiles: store.data.memberProfiles || {},
        networkFreeze: store.data.networkFreeze,
        routerCatalog: getRouterCatalogPayload(store.data.router?.driver || 'auto', lastDetectedRouter),
        secondaryRouter: {
          config: { enabled: !!store.data.secondaryRouter?.enabled, host: store.data.secondaryRouter?.host || 'http://192.168.8.2', username: store.data.secondaryRouter?.username || 'admin' },
          topology: secondaryRouter.summarizeTopology(Array.isArray(devices) ? devices : [])
        },
        domainRules: store.data.domainRules,
        networkApps: store.getNetworkAppsWithState(),
        pcAppRules: store.data.pcAppRules,
        watchdog: store.data.watchdog,
        autoGameBoost: autoGameGuard.getStatus(),
        bandwidthRadar: computeBandwidthRadar(Array.isArray(devices) ? devices : [], telemetry),
        routerSnapshots: store.data.routerSnapshots || [],
        sceneSchedules: store.data.sceneSchedules || [],
        activeScene: store.data.activeScene,
        focusTimer: store.data.focusTimer,
        ui: store.data.ui
      });
    }

    if (pathname === '/api/telemetry' && req.method === 'GET') {
      const telemetry = await huawei.getFullTelemetry();
      return sendJson(res, 200, { ok: true, telemetry, dnsStatus: getCombinedFilterStatus() });
    }

    if (pathname === '/api/devices' && req.method === 'GET') {
      const devices = await huawei.getDevices();
      dnsSinkhole.updateDeviceDirectory(devices);
      return sendJson(res, 200, { ok: true, devices, topology: secondaryRouter.summarizeTopology(devices), networkFreeze: store.data.networkFreeze });
    }

    if (pathname === '/api/devices/meta' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const mac = String(body.mac || '').toUpperCase();
      if (!mac) return sendJson(res, 400, { ok: false, error: 'عنوان MAC مطلوب' });
      store.data.deviceMeta[mac] = {
        ...(store.data.deviceMeta[mac] || {}),
        ...(body.nickname !== undefined ? { nickname: body.nickname } : {}),
        ...(body.icon !== undefined ? { icon: body.icon } : {}),
        ...(body.trusted !== undefined ? { trusted: !!body.trusted } : {})
      };
      if (body.trusted && !store.data.knownMacs.includes(mac)) store.data.knownMacs.push(mac);
      store.save();
      if (body.id && body.nickname) {
        await huawei.renameDeviceOnRouter(body.id, body.nickname);
      }
      const devices = await huawei.getDevices();
      dnsSinkhole.updateDeviceDirectory(devices);
      broadcast('devices-updated', devices);
      return sendJson(res, 200, { ok: true, devices, topology: secondaryRouter.summarizeTopology(devices) });
    }

    if (pathname === '/api/devices/block' && req.method === 'POST') {
      const body = await readJsonBody(req);
      await huawei.setDeviceBlock(body.mac, body.hostname, !!body.blocked);
      await secondaryRouter.syncMacBlock(body.mac, !!body.blocked).catch(() => {});
      const devices = await huawei.getDevices();
      dnsSinkhole.updateDeviceDirectory(devices);
      dnsSinkhole.cache.clear();
      broadcast('devices-updated', devices);
      return sendJson(res, 200, { ok: true, devices, topology: secondaryRouter.summarizeTopology(devices) });
    }

    if (pathname === '/api/network/freeze' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const localIp = getLocalLanIp();
      const networkFreeze = await huawei.setNetworkFreeze(!!body.enabled, localIp);
      dnsSinkhole.cache.clear();
      await packetEnforcer.syncNow(dnsSinkhole.running).catch(() => {});
      const devices = await huawei.getDevices().catch(() => []);
      dnsSinkhole.updateDeviceDirectory(devices);
      const dnsStatus = getCombinedFilterStatus();
      broadcast('freeze-updated', { networkFreeze, devices, dnsStatus });
      return sendJson(res, 200, { ok: true, networkFreeze, devices, dnsStatus });
    }

    if (pathname === '/api/secondary-router/config' && req.method === 'POST') {
      const body = await readJsonBody(req);
      store.data.secondaryRouter = {
        ...(store.data.secondaryRouter || {}),
        enabled: body.enabled !== undefined ? !!body.enabled : true,
        host: body.host || store.data.secondaryRouter?.host || 'http://192.168.8.2',
        username: body.username || 'admin',
        ...(body.password !== undefined && body.password !== '' ? { password: body.password } : {})
      };
      store.save();
      const status = await secondaryRouter.connectAndProbe();
      if (status.reachable) await packetEnforcer.syncNow(dnsSinkhole.running).catch(() => {});
      const devices = await huawei.getDevices().catch(() => []);
      return sendJson(res, 200, {
        ok: true,
        status,
        topology: secondaryRouter.summarizeTopology(devices)
      });
    }

    if (pathname === '/api/router/bands' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const telemetry = await huawei.setBands({
        networkMode: body.networkMode || '00',
        bands: body.bands,
        rawHex: body.rawHex
      });
      broadcast('telemetry', { telemetry, dnsStatus: getCombinedFilterStatus() });
      return sendJson(res, 200, { ok: true, telemetry, watchdog: store.data.watchdog });
    }

    if (pathname === '/api/router/data-plan' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const telemetry = await huawei.setDataPlan(body);
      broadcast('telemetry', { telemetry, dnsStatus: getCombinedFilterStatus() });
      return sendJson(res, 200, { ok: true, telemetry });
    }

    if (pathname === '/api/router/clear-traffic' && req.method === 'POST') {
      const telemetry = await huawei.clearTrafficStats();
      broadcast('telemetry', { telemetry, dnsStatus: getCombinedFilterStatus() });
      return sendJson(res, 200, { ok: true, telemetry });
    }

    if (pathname === '/api/router/wifi' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const localIp = getLocalLanIp();
      if (body.enable24 !== undefined || body.enable5 !== undefined) {
        await huawei.setWifiRadios({ enable24: body.enable24, enable5: body.enable5 }, localIp);
      }
      const wifiSec = await huawei.updateWifiAdvanced(body, localIp);
      return sendJson(res, 200, { ok: true, wifiSec });
    }

    if (pathname === '/api/router/wifi-credentials' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const wifiSec = await huawei.updateWifiCredentials(body, getLocalLanIp());
      return sendJson(res, 200, { ok: true, wifiSec });
    }

    if (pathname === '/api/router/security' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const wifiSec = await huawei.updateSecuritySetting(body.type, body, getLocalLanIp());
      return sendJson(res, 200, { ok: true, wifiSec });
    }

    if (pathname === '/api/router/hardware' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const wifiSec = await huawei.updateHardwareControl(body.action, body, getLocalLanIp());
      const guestQrDataUrl = wifiSec?.guestWifi?.ssid
        ? await makeQrDataUrl(`WIFI:T:NOPASS;S:${wifiSec.guestWifi.ssid};;`).catch(() => null)
        : null;
      return sendJson(res, 200, { ok: true, wifiSec, guestQrDataUrl });
    }

    if (pathname === '/api/schedules' && req.method === 'GET') {
      const schedules = await huawei.getTimeSchedules();
      return sendJson(res, 200, { ok: true, schedules });
    }

    if (pathname === '/api/schedules/add' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const schedules = await huawei.addTimeSchedule(body);
      return sendJson(res, 200, { ok: true, schedules });
    }

    if (pathname === '/api/schedules/delete' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const schedules = await huawei.deleteTimeSchedule(body.id);
      return sendJson(res, 200, { ok: true, schedules });
    }

    if (pathname === '/api/router/change-ip' && req.method === 'POST') {
      const resIp = await huawei.changeWanIp();
      const telemetry = await huawei.getFullTelemetry();
      broadcast('telemetry', { telemetry, dnsStatus: getCombinedFilterStatus() });
      return sendJson(res, 200, { ok: true, ...resIp, telemetry });
    }

    if (pathname === '/api/router/reboot' && req.method === 'POST') {
      await huawei.rebootRouter();
      return sendJson(res, 200, { ok: true });
    }

    if (pathname === '/api/router/credentials' && req.method === 'POST') {
      const body = await readJsonBody(req);
      if (body.host) store.data.router.host = body.host;
      if (body.username) store.data.router.username = body.username;
      if (body.password) store.data.router.password = body.password;
      store.save();
      await huawei.login(true);
      let autoActions = [];
      let bestBand = null;
      if (body.autoOptimize !== false) {
        try {
          const lip = getLocalLanIp();
          const rActs = await optimizeRouterFastPath(huawei, lip, 'D8:5E:D3:79:25:22', dnsSinkhole.hasActiveFilteringRules());
          autoActions.push(...rActs);
          const curTel = await huawei.getFullTelemetry();
          // If router was factory reset to Auto/Band 40, automatically lock strongest 4G+ & 5G combo!
          if (curTel.bandConfig.isDefaultAll || curTel.rf.band4G === '40' || !curTel.is5G) {
            const tuned = await autoTuneBest5GBands(huawei, store);
            if (tuned?.chosen) {
              bestBand = tuned.chosen;
              autoActions.push(`تم تثبيت أقوى دمج 4G+ و 5G تلقائياً: ${tuned.chosen.label}`);
            }
          }
        } catch {}
      }
      const [telemetry, wifiSec, devices] = await Promise.all([
        huawei.getFullTelemetry(),
        huawei.getWifiAndSecurity(getLocalLanIp()).catch(() => null),
        huawei.getDevices().catch(() => [])
      ]);
      broadcast('telemetry', { telemetry, dnsStatus: getCombinedFilterStatus() });
      return sendJson(res, 200, { ok: true, telemetry, wifiSec, devices, autoActions, bestBand, watchdog: store.data.watchdog });
    }

    if (pathname === '/api/sms' && req.method === 'GET') {
      const sms = await huawei.getSms(25);
      return sendJson(res, 200, { ok: true, ...sms });
    }

    if (pathname === '/api/sms/send' && req.method === 'POST') {
      const body = await readJsonBody(req);
      if (!body.phone || !body.content) return sendJson(res, 400, { ok: false, error: 'الرقم ونص الرسالة مطلوبان' });
      await huawei.sendSms(body.phone, body.content);
      return sendJson(res, 200, { ok: true });
    }

    if (pathname === '/api/sms/delete' && req.method === 'POST') {
      const body = await readJsonBody(req);
      await huawei.deleteSms(body.index);
      return sendJson(res, 200, { ok: true });
    }

    if (pathname === '/api/domains/discover' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const discovery = await discoverRelatedDomains(body.domain);
      return sendJson(res, 200, { ok: true, ...discovery });
    }

    if (pathname === '/api/domains/inspect' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const report = await inspectDomainLive(body.domain, dnsSinkhole, huawei, getLocalLanIp());
      return sendJson(res, 200, { ok: true, report });
    }

    if (pathname === '/api/domains' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const cleanDomain = extractCleanDomain(body.domain);
      if (!cleanDomain) {
        return sendJson(res, 400, { ok: false, error: 'أدخل اسم نطاق أو رابطاً صحيحاً مثل tiktok.com' });
      }

      let relatedDomains = Array.isArray(body.relatedDomains)
        ? body.relatedDomains.map(extractCleanDomain).filter((d) => d && d !== cleanDomain)
        : [];
      if (body.autoDiscoverRelated && relatedDomains.length === 0) {
        try {
          const disc = await discoverRelatedDomains(cleanDomain);
          relatedDomains = disc.related.map((x) => x.domain);
        } catch {}
      }

      const existing = store.data.domainRules.find((r) => r.domain === cleanDomain);
      if (existing) {
        existing.mode = body.mode || 'all';
        existing.devices = Array.isArray(body.devices) ? body.devices : [];
        existing.note = body.note ?? existing.note;
        if (relatedDomains.length || body.relatedDomains !== undefined) existing.relatedDomains = relatedDomains;
        existing.enabled = body.enabled !== undefined ? !!body.enabled : true;
      } else {
        store.data.domainRules.unshift({
          id: crypto.randomUUID().slice(0, 8),
          domain: cleanDomain,
          relatedDomains,
          note: body.note || '',
          enabled: true,
          mode: body.mode || 'all',
          devices: Array.isArray(body.devices) ? body.devices : [],
          hits: 0,
          createdAt: Date.now()
        });
      }
      store.save();
      await syncAllFilterTargets();
      const dnsStatus = getCombinedFilterStatus();
      const wifiSec = await huawei.getWifiAndSecurity(getLocalLanIp()).catch(() => null);
      broadcast('rules-updated', { domainRules: store.data.domainRules, networkApps: store.getNetworkAppsWithState(), dnsStatus, wifiSec });
      return sendJson(res, 200, { ok: true, domainRules: store.data.domainRules, dnsStatus, wifiSec });
    }

    if (pathname === '/api/domains/toggle' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const rule = store.data.domainRules.find((r) => r.id === body.id);
      if (rule) {
        if (body.enabled !== undefined) rule.enabled = !!body.enabled;
        if (body.mode) rule.mode = body.mode;
        if (Array.isArray(body.devices)) rule.devices = body.devices;
        store.save();
        await syncAllFilterTargets();
      }
      const dnsStatus = getCombinedFilterStatus();
      broadcast('rules-updated', { domainRules: store.data.domainRules, networkApps: store.getNetworkAppsWithState(), dnsStatus });
      return sendJson(res, 200, { ok: true, domainRules: store.data.domainRules, dnsStatus });
    }

    if (pathname === '/api/domains/delete' && req.method === 'POST') {
      const body = await readJsonBody(req);
      store.data.domainRules = store.data.domainRules.filter((r) => r.id !== body.id);
      store.save();
      await syncAllFilterTargets();
      const dnsStatus = getCombinedFilterStatus();
      broadcast('rules-updated', { domainRules: store.data.domainRules, networkApps: store.getNetworkAppsWithState(), dnsStatus });
      return sendJson(res, 200, { ok: true, domainRules: store.data.domainRules, dnsStatus });
    }

    if (pathname === '/api/dns/clear-logs' && req.method === 'POST') {
      dnsSinkhole.clearLogs();
      return sendJson(res, 200, { ok: true, dnsStatus: getCombinedFilterStatus() });
    }

    if (pathname === '/api/adblock/status' && req.method === 'GET') {
      return sendJson(res, 200, { ok: true, adBlock: adBlocker.getStatus() });
    }

    if (pathname === '/api/adblock/settings' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const ab = store.data.adBlock;
      if (body.enabled !== undefined) ab.enabled = !!body.enabled;
      if (body.aggressiveness && ['light', 'balanced', 'strict'].includes(body.aggressiveness)) {
        ab.aggressiveness = body.aggressiveness;
      }
      if (body.responseMode && ['zero_ip', 'nxdomain'].includes(body.responseMode)) {
        ab.responseMode = body.responseMode;
      }
      if (body.upstreamProfile) ab.upstreamProfile = body.upstreamProfile;
      if (body.mode && ['all', 'except', 'only'].includes(body.mode)) ab.mode = body.mode;
      if (Array.isArray(body.devices)) ab.devices = body.devices;
      if (body.allowUserOverride !== undefined) ab.allowUserOverride = !!body.allowUserOverride;
      if (body.categories && typeof body.categories === 'object') {
        ab.categories = { ...(ab.categories || {}), ...body.categories };
      }
      if (Array.isArray(body.enabledLists)) {
        ab.enabledLists = [...new Set(body.enabledLists.map(String))];
      }
      if (Array.isArray(body.whitelist)) {
        ab.whitelist = [...new Set(body.whitelist.map(normalizeDomain).filter(Boolean))];
      }
      if (Array.isArray(body.customBlacklist)) {
        ab.customBlacklist = [...new Set(body.customBlacklist.map(normalizeDomain).filter(Boolean))];
      }
      if (body.addCustomList && body.addCustomList.url) {
        const cleanUrl = String(body.addCustomList.url).trim();
        if (/^https?:\/\//i.test(cleanUrl)) {
          const id = 'cust_' + crypto.randomUUID().slice(0, 6);
          ab.customLists = [
            ...(ab.customLists || []),
            {
              id,
              name: String(body.addCustomList.name || 'قائمة مخصصة').trim().slice(0, 50),
              category: body.addCustomList.category || 'ads_core',
              url: cleanUrl,
              enabled: true
            }
          ];
        }
      }
      if (body.toggleCustomList) {
        const t = (ab.customLists || []).find((x) => x.id === body.toggleCustomList.id);
        if (t) t.enabled = !!body.toggleCustomList.enabled;
      }
      if (body.deleteCustomListId) {
        ab.customLists = (ab.customLists || []).filter((x) => x.id !== body.deleteCustomListId);
        adBlocker.externalSets.delete(body.deleteCustomListId);
      }

      store.save();
      dnsSinkhole.cache.clear();
      adBlocker.ensureEnabledListsCached().then(() => {
        broadcast('adblock-updated', { adBlock: adBlocker.getStatus(), dnsStatus: getCombinedFilterStatus() });
      }).catch(() => {});
      await syncAllFilterTargets();
      const adStatus = adBlocker.getStatus();
      const dnsStatus = getCombinedFilterStatus();
      broadcast('adblock-updated', { adBlock: adStatus, dnsStatus });
      return sendJson(res, 200, { ok: true, adBlock: adStatus, dnsStatus });
    }

    if (pathname === '/api/adblock/refresh-lists' && req.method === 'POST') {
      const adStatus = await adBlocker.refreshLists();
      dnsSinkhole.cache.clear();
      const dnsStatus = getCombinedFilterStatus();
      broadcast('adblock-updated', { adBlock: adStatus, dnsStatus });
      return sendJson(res, 200, { ok: true, adBlock: adStatus, dnsStatus });
    }

    if (pathname === '/api/portal/settings' && req.method === 'POST') {
      const body = await readJsonBody(req);
      if (body.enabled !== undefined) store.data.memberPortal.enabled = !!body.enabled;
      if (body.allowSelfAdBlock !== undefined) store.data.memberPortal.allowSelfAdBlock = !!body.allowSelfAdBlock;
      if (body.allowSelfAppBlock !== undefined) store.data.memberPortal.allowSelfAppBlock = !!body.allowSelfAppBlock;
      if (body.allowCustomName !== undefined) store.data.memberPortal.allowCustomName = !!body.allowCustomName;
      if (body.deleteProfileIp && store.data.memberProfiles?.[body.deleteProfileIp]) {
        delete store.data.memberProfiles[body.deleteProfileIp];
      }
      store.save();
      dnsSinkhole.cache.clear();
      broadcast('portal-updated', { memberPortal: store.data.memberPortal, memberProfiles: store.data.memberProfiles });
      return sendJson(res, 200, { ok: true, memberPortal: store.data.memberPortal, memberProfiles: store.data.memberProfiles });
    }

    if (pathname === '/api/portal/fix-domain' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const localIp = getLocalLanIp();
      const fwRes = await ensurePortalFirewallAndHosts().catch((e) => ({ ok: false, error: e.message, pcHealth: {} }));
      let routerDhcpOk = false;
      let apnIpv4Only = false;
      let routerError = null;
      try {
        await huawei.login();
        if (dnsSinkhole.running) {
          routerDhcpOk = await packetEnforcer._steerDhcpToLocal(localIp);
        }
        if (body.fixIpv6Apn !== false) {
          apnIpv4Only = await huawei.ensureApnIpv4Only(true);
        } else {
          const w0 = await huawei.getWifiAndSecurity(localIp).catch(() => null);
          apnIpv4Only = !!w0?.apnIpv4Only;
        }
        const wAfter = await huawei.getWifiAndSecurity(localIp).catch(() => null);
        if (wAfter) {
          routerDhcpOk = !!wAfter.dhcp?.routerDnsPointedToApp;
          apnIpv4Only = !!wAfter.apnIpv4Only;
        }
      } catch (e) {
        routerError = e.message;
      }
      const pcHealth = fwRes.pcHealth || (await checkPcNetworkHealth().catch(() => ({})));
      const issues = [];
      if (!portal80Listening) issues.push(`المنفذ 80 غير مفتوح${portal80Error ? ' (' + portal80Error + ')' : ''}`);
      if (!dnsSinkhole.running) issues.push('خادم DNS المحلي متوقف');
      if (!pcHealth.portalFirewallOpen) issues.push('جدار الحماية لم يُفتح بعد');
      if (!pcHealth.portalHostsOk) issues.push('ملف hosts لم يُحدّث بعد');
      if (!routerDhcpOk) issues.push('DHCP الراوتر لا يشير لهذا الكمبيوتر');
      if (!apnIpv4Only) issues.push('IPv6 DNS لا يزال مفعلاً بالراوتر');
      return sendJson(res, 200, {
        ok: issues.length === 0,
        portal: {
          ok: issues.length === 0,
          url: 'http://my.shbakh',
          directUrl: `http://${localIp}/me`,
          port80Listening: portal80Listening,
          dnsRunning: dnsSinkhole.running,
          firewallOpen: !!pcHealth.portalFirewallOpen,
          hostsOk: !!pcHealth.portalHostsOk,
          routerDhcpOk,
          apnIpv4Only,
          routerError,
          issues
        },
        pcHealth
      });
    }

    if (pathname === '/api/network-apps/update' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const cur = store.data.networkAppStates[body.id] || { blockRun: false, blockDownload: false, blockedFeatures: [], mode: 'all', devices: [], hits: 0 };
      store.data.networkAppStates[body.id] = {
        ...cur,
        ...(body.blockRun !== undefined ? { blockRun: !!body.blockRun } : {}),
        ...(body.blockDownload !== undefined ? { blockDownload: !!body.blockDownload } : {}),
        ...(Array.isArray(body.blockedFeatures) ? { blockedFeatures: body.blockedFeatures } : {}),
        ...(body.mode !== undefined ? { mode: body.mode } : {}),
        ...(Array.isArray(body.devices) ? { devices: body.devices } : {}),
        sceneManaged: false
      };
      store.save();
      await syncAllFilterTargets();
      const networkApps = store.getNetworkAppsWithState();
      const dnsStatus = getCombinedFilterStatus();
      const wifiSec = await huawei.getWifiAndSecurity(getLocalLanIp()).catch(() => null);
      broadcast('rules-updated', { domainRules: store.data.domainRules, networkApps, dnsStatus, wifiSec });
      return sendJson(res, 200, { ok: true, networkApps, dnsStatus, wifiSec });
    }

    if (pathname === '/api/network-apps/custom' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const name = String(body.name || '').trim();
      const parseList = (v) => String(v || '').split(/[\s,،]+/).map((x) => x.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '')).filter(Boolean);
      const runDomains = parseList(body.runDomains);
      const downloadDomains = parseList(body.downloadDomains);
      if (!name || (!runDomains.length && !downloadDomains.length)) {
        return sendJson(res, 400, { ok: false, error: 'أدخل اسم التطبيق ونطاقاً واحداً على الأقل' });
      }
      if (!Array.isArray(store.data.customNetworkApps)) store.data.customNetworkApps = [];
      const id = 'custom_' + crypto.randomUUID().slice(0, 6);
      store.data.customNetworkApps.unshift({
        id,
        name,
        category: body.category || 'social',
        icon: body.icon || 'layers',
        runDomains: runDomains.length ? runDomains : downloadDomains,
        downloadDomains: downloadDomains.length ? downloadDomains : runDomains
      });
      store.save();
      await syncAllFilterTargets();
      const networkApps = store.getNetworkAppsWithState();
      broadcast('rules-updated', { domainRules: store.data.domainRules, networkApps });
      return sendJson(res, 200, { ok: true, networkApps });
    }

    if (pathname === '/api/network-apps/custom/delete' && req.method === 'POST') {
      const body = await readJsonBody(req);
      store.data.customNetworkApps = (store.data.customNetworkApps || []).filter((a) => a.id !== body.id);
      delete store.data.networkAppStates[body.id];
      store.save();
      await syncAllFilterTargets();
      const networkApps = store.getNetworkAppsWithState();
      broadcast('rules-updated', { domainRules: store.data.domainRules, networkApps });
      return sendJson(res, 200, { ok: true, networkApps });
    }

    if (pathname === '/api/dns/settings' && req.method === 'POST') {
      const body = await readJsonBody(req);
      if (body.enabled !== undefined) store.data.dnsGuard.enabled = !!body.enabled;
      if (body.familySafeMode !== undefined) store.data.dnsGuard.familySafeMode = !!body.familySafeMode;
      if (body.forceSafeSearch !== undefined) store.data.dnsGuard.forceSafeSearch = !!body.forceSafeSearch;
      if (body.youtubeRestricted !== undefined) store.data.dnsGuard.youtubeRestricted = !!body.youtubeRestricted;
      if (body.ipv6Shield !== undefined) store.data.dnsGuard.ipv6Shield = !!body.ipv6Shield;
      if (body.quicBlock !== undefined) store.data.dnsGuard.quicBlock = !!body.quicBlock;
      if (body.restoreDnsOnExit !== undefined) store.data.dnsGuard.restoreDnsOnExit = !!body.restoreDnsOnExit;
      if (body.apnIpv4Lock !== undefined) {
        store.data.dnsGuard.apnIpv4Lock = !!body.apnIpv4Lock;
        huawei.ensureApnIpv4Only(!!body.apnIpv4Lock).catch(() => {});
      }
      if (body.upstreamPrimary) store.data.dnsGuard.upstreamPrimary = body.upstreamPrimary;
      if (body.upstreamSecondary) store.data.dnsGuard.upstreamSecondary = body.upstreamSecondary;
      store.save();
      await syncAllFilterTargets();

      let wifiSec = null;
      if (body.activateOnRouterDhcp !== undefined) {
        if (body.activateOnRouterDhcp && !dnsSinkhole.running) {
          return sendJson(res, 400, {
            ok: false,
            error: 'خادم الفلترة المحلي (المنفذ 53) غير نشط لأن التطبيق لا يعمل بصلاحية المسؤول. شغّل التطبيق كمسؤول أولاً قبل توجيه DNS الراوتر إليه.'
          });
        }
        const localIp = getLocalLanIp();
        wifiSec = await huawei.updateSecuritySetting('dhcpDns', {
          useCustomDns: !!body.activateOnRouterDhcp,
          primaryDns: localIp,
          secondaryDns: localIp
        }, localIp);
      }
      return sendJson(res, 200, { ok: true, dnsStatus: getCombinedFilterStatus(), wifiSec });
    }

    if (pathname === '/api/pc-apps/running' && req.method === 'GET') {
      const isAdmin = await pcBlocker.checkAdmin();
      const apps = await pcBlocker.listPcApps();
      return sendJson(res, 200, { ok: true, apps, rules: store.data.pcAppRules, isAdmin });
    }

    if (pathname === '/api/pc-apps/browse' && req.method === 'POST') {
      const picked = await pcBlocker.browseForExe();
      return sendJson(res, 200, { ok: true, ...picked });
    }

    if (pathname === '/api/pc-apps/rule' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const norm = pcBlocker.normalizeExeInput(body);
      if (body.blockInternet && !norm.exePath) {
        return sendJson(res, 400, { ok: false, error: 'لحظر الإنترنت عبر جدار الحماية يجب تحديد المسار الكامل لملف البرنامج (.exe) عبر زر الاستعراض.' });
      }
      let rule = store.data.pcAppRules.find((r) =>
        (norm.exePath && r.exePath && r.exePath.toLowerCase() === norm.exePath.toLowerCase()) ||
        r.exeName.toLowerCase() === norm.exeName.toLowerCase()
      );
      const prevInternet = rule ? rule.blockInternet : false;
      const isNew = !rule;
      if (!rule) {
        rule = {
          id: crypto.randomUUID().slice(0, 8),
          name: norm.name,
          exePath: norm.exePath,
          exeName: norm.exeName,
          blockInternet: !!body.blockInternet,
          blockRun: !!body.blockRun,
          killCount: 0,
          createdAt: Date.now()
        };
        store.data.pcAppRules.unshift(rule);
      } else {
        if (body.blockInternet !== undefined) rule.blockInternet = !!body.blockInternet;
        if (body.blockRun !== undefined) rule.blockRun = !!body.blockRun;
        if (norm.exePath) rule.exePath = norm.exePath;
      }

      const fwResult = await pcBlocker.syncFirewallForRule(rule);
      if (!fwResult.ok) {
        rule.blockInternet = prevInternet;
        if (isNew && !rule.blockRun) {
          store.data.pcAppRules = store.data.pcAppRules.filter((r) => r.id !== rule.id);
        }
        store.save();
        return sendJson(res, 403, { ok: false, error: fwResult.error, needAdmin: !!fwResult.needAdmin, rules: store.data.pcAppRules });
      }

      store.save();
      broadcast('pc-apps-updated', store.data.pcAppRules);
      return sendJson(res, 200, { ok: true, rules: store.data.pcAppRules, fwResult });
    }

    if (pathname === '/api/pc-apps/delete' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const target = store.data.pcAppRules.find((r) => r.id === body.id);
      if (target) await pcBlocker.removeRuleFirewall(target);
      store.data.pcAppRules = store.data.pcAppRules.filter((r) => r.id !== body.id);
      store.save();
      broadcast('pc-apps-updated', store.data.pcAppRules);
      return sendJson(res, 200, { ok: true, rules: store.data.pcAppRules });
    }

    if (pathname === '/api/system/startup' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const enabled = await pcBlocker.setStartupEnabled(!!body.enabled);
      return sendJson(res, 200, { ok: true, startupEnabled: enabled });
    }

    if (pathname === '/api/system/elevate' && req.method === 'POST') {
      if (!isTrustedLocal(req)) return sendJson(res, 403, { ok: false, error: 'متاح من جهاز الكمبيوتر فقط' });
      const packagedExe = process.env.SHBAKH_EXE_PATH || path.join(ROOT_DIR, 'release', 'SHBAKH-win32-x64', 'SHBAKH.exe');
      const cmdLauncher = path.join(ROOT_DIR, 'Start-SHBAKH.cmd');
      const target = fs.existsSync(packagedExe) ? packagedExe : cmdLauncher;
      const workDir = path.dirname(target);
      // Do NOT kill current process before user accepts UAC — let the elevated script replace it safely!
      const elevatedCmd = `Get-Process SHBAKH -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue; Start-Sleep -Milliseconds 700; Start-Process -FilePath ''${target.replace(/'/g, "''''")}'' -WorkingDirectory ''${workDir.replace(/'/g, "''''")}''`;
      exec(`powershell -NoProfile -ExecutionPolicy Bypass -Command "Start-Process powershell.exe -Verb RunAs -WindowStyle Hidden -ArgumentList '-NoProfile -ExecutionPolicy Bypass -Command ${elevatedCmd}'"`, { windowsHide: true });
      return sendJson(res, 200, { ok: true });
    }

    if (pathname === '/api/scenes/activate' && req.method === 'POST') {
      const body = await readJsonBody(req);
      await applySmartScene(body.scene || 'normal');
      const dnsStatus = getCombinedFilterStatus();
      broadcast('scene-updated', {
        activeScene: store.data.activeScene,
        networkApps: store.getNetworkAppsWithState(),
        dnsStatus
      });
      return sendJson(res, 200, {
        ok: true,
        activeScene: store.data.activeScene,
        networkApps: store.getNetworkAppsWithState(),
        dnsStatus
      });
    }

    if (pathname === '/api/timer/start' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const minutes = Math.max(1, Math.min(720, Number(body.minutes || 30)));
      const scene = body.scene || 'focus';
      await applySmartScene(scene);
      store.data.focusTimer = {
        active: true,
        endsAt: Date.now() + minutes * 60 * 1000,
        scene,
        label: body.label || (scene === 'gaming' ? 'وضع الألعاب' : scene === 'family' ? 'الدرع العائلي' : 'وضع التركيز')
      };
      store.save();
      broadcast('timer-updated', { focusTimer: store.data.focusTimer, activeScene: store.data.activeScene, networkApps: store.getNetworkAppsWithState() });
      return sendJson(res, 200, { ok: true, focusTimer: store.data.focusTimer, activeScene: store.data.activeScene, networkApps: store.getNetworkAppsWithState() });
    }

    if (pathname === '/api/timer/stop' && req.method === 'POST') {
      store.data.focusTimer = { active: false, endsAt: null, scene: 'normal', label: '' };
      await applySmartScene('normal');
      broadcast('timer-updated', { focusTimer: store.data.focusTimer, activeScene: store.data.activeScene, networkApps: store.getNetworkAppsWithState() });
      return sendJson(res, 200, { ok: true, focusTimer: store.data.focusTimer, activeScene: store.data.activeScene, networkApps: store.getNetworkAppsWithState() });
    }

    if (pathname === '/api/watchdog' && req.method === 'POST') {
      const body = await readJsonBody(req);
      if (body.enabled !== undefined) store.data.watchdog.enabled = !!body.enabled;
      if (body.preferredLteBand) store.data.watchdog.preferredLteBand = body.preferredLteBand;
      store.save();
      return sendJson(res, 200, { ok: true, watchdog: store.data.watchdog });
    }

    if (pathname === '/api/backup/export' && req.method === 'GET') {
      return sendJson(res, 200, { ok: true, backup: store.exportBackup() });
    }

    if (pathname === '/api/backup/import' && req.method === 'POST') {
      const body = await readJsonBody(req);
      store.importBackup(body.backup || body);
      await syncAllFilterTargets();
      await pcBlocker.syncAllFirewallRules();
      const networkApps = store.getNetworkAppsWithState();
      broadcast('rules-updated', { domainRules: store.data.domainRules, networkApps });
      return sendJson(res, 200, { ok: true, domainRules: store.data.domainRules, networkApps, pcAppRules: store.data.pcAppRules });
    }

    if (pathname === '/api/tools/ping' && req.method === 'GET') {
      const pings = await runPingRadar();
      return sendJson(res, 200, { ok: true, pings });
    }

    if (pathname === '/api/tools/speedtest' && req.method === 'POST') {
      const result = await runSpeedTest((prog) => broadcast('speedtest-progress', prog));
      return sendJson(res, 200, { ok: true, result });
    }

    if (pathname === '/api/tools/optimize-network' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const result = await runSmartTune({
        huawei,
        secondaryRouter,
        store,
        dnsSinkhole,
        packetEnforcer,
        optimizeWindowsNetwork,
        checkPcNetworkHealth,
        runPingRadar,
        broadcast,
        localIp: getLocalLanIp(),
        getPortalStatus
      }, body);
      return sendJson(res, 200, result);
    }

    // ==================== SHBAKH APEX v7.0 SIGNATURE TECHNOLOGIES ====================
    if (pathname === '/api/apex/towerlock' && req.method === 'GET') {
      const t = await huawei.getFullTelemetry().catch(() => null);
      if (t) towerLock.ingest(t);
      return sendJson(res, 200, { ok: true, towerLock: towerLock.getSnapshot() });
    }

    if (pathname === '/api/apex/towerlock/reset' && req.method === 'POST') {
      const t = await huawei.getFullTelemetry().catch(() => null);
      if (t) towerLock.ingest(t);
      return sendJson(res, 200, { ok: true, towerLock: towerLock.resetCompass() });
    }

    if (pathname === '/api/apex/pulse-bloat' && req.method === 'POST') {
      const result = await runPulseBufferbloatTest(huawei, secondaryRouter);
      return sendJson(res, 200, { ok: true, pulse: result });
    }

    if (pathname === '/api/apex/dualmesh' && req.method === 'GET') {
      const localIp = getLocalLanIp();
      const [wifiSec, devices] = await Promise.all([
        huawei.getWifiAndSecurity(localIp).catch(() => null),
        huawei.getDevices().catch(() => [])
      ]);
      const topology = secondaryRouter.summarizeTopology(devices);
      return sendJson(res, 200, {
        ok: true,
        profiles: Object.values(DUALMESH_PROFILES),
        wifiSec,
        topology
      });
    }

    if (pathname === '/api/apex/dualmesh/apply' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const localIp = getLocalLanIp();
      await huawei.login();
      const out = await applyDualMeshProfile(huawei, body.profileId || 'max_range', localIp);
      broadcast('wifi-updated', { wifiSec: out.wifiSec });
      return sendJson(res, 200, out);
    }

    if (pathname === '/api/apex/dualmesh/scan' && req.method === 'POST') {
      const scan = await scanForSecondaryRouters(huawei, getLocalLanIp());
      return sendJson(res, 200, { ok: true, scan });
    }

    if (pathname === '/api/apex/pingguard' && req.method === 'GET') {
      const snap = await getPingGuardSnapshot(huawei, secondaryRouter);
      return sendJson(res, 200, {
        ok: true,
        pingGuard: {
          ...snap,
          watchdog: pingWatchdog ? pingWatchdog.getSummary() : null
        }
      });
    }

    if (pathname === '/api/apex/pingguard/config' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const summary = pingWatchdog ? pingWatchdog.setConfig(body) : null;
      return sendJson(res, 200, { ok: true, watchdog: summary });
    }

    if (pathname === '/api/apex/games-ping' && req.method === 'GET') {
      const games = await runGameServerRadar();
      return sendJson(res, 200, { ok: true, games });
    }

    if (pathname === '/api/apex/intruder-scan' && req.method === 'GET') {
      const scan = await scanNetworkIntruders(huawei, store);
      return sendJson(res, 200, { ok: true, scan });
    }

    if (pathname === '/api/apex/intruder-trust' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const mac = String(body.mac || '').trim().toUpperCase();
      if (!mac) return sendJson(res, 400, { ok: false, error: 'عنوان MAC مطلوب' });
      if (!store.data.deviceMeta[mac]) store.data.deviceMeta[mac] = {};
      store.data.deviceMeta[mac].trusted = body.trusted !== false;
      if (body.name && !store.data.deviceMeta[mac].nickname) store.data.deviceMeta[mac].nickname = String(body.name).slice(0, 32);
      if (body.trusted !== false && !store.data.knownMacs.includes(mac)) store.data.knownMacs.push(mac);
      store.save();
      const scan = await scanNetworkIntruders(huawei, store);
      return sendJson(res, 200, { ok: true, scan });
    }

    if (pathname === '/api/apex/leak-check' && req.method === 'GET') {
      const leak = await runLeakShieldCheck({
        huawei,
        dnsSinkhole,
        checkPcNetworkHealth,
        getPortalStatus,
        localIp: getLocalLanIp()
      });
      return sendJson(res, 200, { ok: true, leak });
    }

    // ==================== SHBAKH ROUTERCORE™ MULTI-ROUTER & REPORTCARD™ ====================
    if (pathname === '/api/routers/catalog' && req.method === 'GET') {
      if (!lastDetectedRouter) {
        lastDetectedRouter = await detectRouterFamily(store.data.router?.host || 'http://192.168.8.1').catch(() => null);
      }
      return sendJson(res, 200, {
        ok: true,
        routerCatalog: getRouterCatalogPayload(store.data.router?.driver || 'auto', lastDetectedRouter)
      });
    }

    if (pathname === '/api/routers/detect' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const targetHost = body.host || store.data.router?.host || 'http://192.168.8.1';
      lastDetectedRouter = await detectRouterFamily(targetHost);
      return sendJson(res, 200, {
        ok: true,
        detected: lastDetectedRouter,
        routerCatalog: getRouterCatalogPayload(store.data.router?.driver || 'auto', lastDetectedRouter)
      });
    }

    if (pathname === '/api/routers/driver' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const allowed = ['auto', 'huawei_hilink', 'brovi_zowee', 'mikrotik_ros7', 'openwrt_glinet', 'huawei_harmony_ax', 'nokia_fastmile', 'zte_5g', 'tplink', 'universal'];
      if (body.driver && allowed.includes(body.driver)) store.data.router.driver = body.driver;
      if (body.host) store.data.router.host = body.host;
      if (body.username) store.data.router.username = body.username;
      if (body.password) store.data.router.password = body.password;
      store.save();
      lastDetectedRouter = await detectRouterFamily(store.data.router.host).catch(() => lastDetectedRouter);
      let driverPreview = null;
      const effDrv = store.data.router.driver === 'auto' ? lastDetectedRouter?.driverId : store.data.router.driver;
      try {
        if (effDrv === 'zte_5g') {
          const z = new Zte5gClient(store.data.router.host, store.data.router.password);
          await z.login().catch(() => {});
          driverPreview = await z.getTelemetry().catch(() => null);
        } else if (effDrv === 'mikrotik_ros7') {
          const mk = new MikroTikClient(store.data.router.host, store.data.router.username, store.data.router.password);
          driverPreview = await mk.getTelemetry().catch(() => null);
        } else if (effDrv === 'openwrt_glinet') {
          const ow = new OpenWrtClient(store.data.router.host, store.data.router.username || 'root', store.data.router.password);
          driverPreview = await ow.getTelemetry().catch(() => null);
        }
      } catch {}
      return sendJson(res, 200, {
        ok: true,
        routerCatalog: getRouterCatalogPayload(store.data.router.driver || 'auto', lastDetectedRouter),
        driverPreview
      });
    }

    if (pathname === '/api/apex/report-card' && req.method === 'GET') {
      const localIp = getLocalLanIp();
      const [tel, wifiSec, pg] = await Promise.all([
        huawei.getFullTelemetry().catch(() => null),
        huawei.getWifiAndSecurity(localIp).catch(() => null),
        getPingGuardSnapshot(huawei, secondaryRouter).catch(() => null)
      ]);
      const rf = tel?.rf || {};
      const lines = [
        '=== SHBAKH Apex v7.5 — تقرير فني حي للشبكة ===',
        `التاريخ: ${new Date().toLocaleString('ar-SA')}`,
        `الراوتر الأساسي: ${tel?.device?.name || 'Unknown'} (${store.data.router?.host || '192.168.8.1'})`,
        `الشبكة: ${tel?.networkBadge || '--'} | المشغل: ${rf.carrier || '--'} | التردد: Band ${rf.band4G || '--'} (${rf.nrdlbandwidth || '--'})`,
        `البرج: eNB ${rf.enodeb || '--'} | PCI ${rf.pci || '--'} | CellID ${rf.cellId || '--'}`,
        `إشارة 5G: SINR ${rf.nrsinr ?? '--'} dB | RSRP ${rf.nrrsrp ?? '--'} dBm | الجودة: ${tel?.qualityScore ?? '--'}/100`,
        `إشارة 4G: SINR ${rf.sinr ?? '--'} dB | RSRP ${rf.rsrp ?? '--'} dBm | CA: ${rf.sccPci ? 'مفعّل' : 'غير مفعّل'}`,
        `البنق الحي: الراوتر ${pg?.lanMs ?? '--'}ms | STC ${pg?.ispMs ?? '--'}ms | ألعاب الخليج ${pg?.gameMeMs ?? '--'}ms`,
        `DNS المستخدم: ${store.data.dnsGuard?.upstreamPrimary || '--'} / ${store.data.dnsGuard?.upstreamSecondary || '--'}`,
        `حالة الواي فاي: 2.4G Ch ${wifiSec?.wifi24?.channel || '0'} | 5G Ch ${wifiSec?.wifi5?.channel || '0'} | BandSteering: ${wifiSec?.bandSteering ? 'ON' : 'OFF'}`,
        `الراوتر المقوي: ${pg?.topology?.extenderPortSpeedMbps ? `مربوط بسرعة ${pg.topology.extenderPortSpeedMbps}Mbps (${pg.topology.extenderActiveCount} جهاز)` : 'وضع الجسر (Bridge)'}`,
        `بوابة العائلة: http://my.shbakh (${portal80Listening ? 'Port 80 شغّال' : 'Port 80 متوقف'})`
      ];
      return sendJson(res, 200, { ok: true, text: lines.join('\n'), generatedAt: Date.now() });
    }

    if (pathname === '/api/emergency/restore' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const resRestore = await emergencyRestoreAll({
        huawei,
        store,
        pcBlocker,
        dnsSinkhole,
        resetBandsToFactory: !!body.resetBandsToFactory,
        restorePcNetwork: body.restorePcNetwork !== false
      });
      packetEnforcer.lastAppliedCount = 0;
      packetEnforcer.routerDhcpAutoEnabled = false;
      const [telemetry, wifiSec, devices] = await Promise.all([
        huawei.getFullTelemetry().catch(() => null),
        huawei.getWifiAndSecurity(getLocalLanIp()).catch(() => null),
        huawei.getDevices().catch(() => [])
      ]);
      const dnsStatus = getCombinedFilterStatus();
      const networkApps = store.getNetworkAppsWithState();
      broadcast('emergency-restored', {
        telemetry,
        wifiSec,
        devices,
        dnsStatus,
        networkApps,
        domainRules: store.data.domainRules,
        adBlock: adBlocker.getStatus(),
        networkFreeze: store.data.networkFreeze,
        activeScene: store.data.activeScene,
        watchdog: store.data.watchdog
      });
      return sendJson(res, 200, {
        ...resRestore,
        telemetry,
        wifiSec,
        devices,
        dnsStatus,
        networkApps,
        domainRules: store.data.domainRules,
        adBlock: adBlocker.getStatus(),
        networkFreeze: store.data.networkFreeze,
        activeScene: store.data.activeScene,
        watchdog: store.data.watchdog
      });
    }

    if (pathname === '/api/tools/doctor' && req.method === 'POST') {
      const report = await runNetworkDoctor({ huawei, store });
      return sendJson(res, 200, { ok: true, report });
    }

    if (pathname === '/api/tools/bandwidth-radar' && req.method === 'GET') {
      const [devices, telemetry] = await Promise.all([
        huawei.getDevices().catch(() => []),
        huawei.getFullTelemetry().catch(() => null)
      ]);
      return sendJson(res, 200, { ok: true, radar: computeBandwidthRadar(devices, telemetry) });
    }

    if (pathname === '/api/autogame/settings' && req.method === 'POST') {
      const body = await readJsonBody(req);
      if (!store.data.autoGameBoost) store.data.autoGameBoost = { enabled: true, autoSyncDmz: true, autoHealNic: true, customExes: [] };
      const ag = store.data.autoGameBoost;
      if (body.enabled !== undefined) ag.enabled = !!body.enabled;
      if (body.autoSyncDmz !== undefined) ag.autoSyncDmz = !!body.autoSyncDmz;
      if (body.autoHealNic !== undefined) ag.autoHealNic = !!body.autoHealNic;
      if (body.addExe) {
        let exe = String(body.addExe).trim().replace(/^.*[\\/]/, '');
        if (exe && !/\.exe$/i.test(exe)) exe += '.exe';
        if (exe && !ag.customExes.some((x) => x.toLowerCase() === exe.toLowerCase())) {
          ag.customExes.push(exe);
        }
      }
      if (body.removeExe) {
        ag.customExes = (ag.customExes || []).filter((x) => x.toLowerCase() !== String(body.removeExe).toLowerCase());
      }
      store.save();
      await autoGameGuard.tick().catch(() => {});
      const status = autoGameGuard.getStatus();
      broadcast('autogame-updated', status);
      return sendJson(res, 200, { ok: true, autoGameBoost: status });
    }

    if (pathname === '/api/snapshots/create' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const routerSnapshots = await createRouterSnapshot(huawei, store, body.name || '');
      return sendJson(res, 200, { ok: true, routerSnapshots });
    }

    if (pathname === '/api/snapshots/apply' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const applied = await applyRouterSnapshot(huawei, store, body.id);
      const [telemetry, wifiSec] = await Promise.all([
        huawei.getFullTelemetry().catch(() => null),
        huawei.getWifiAndSecurity(getLocalLanIp()).catch(() => null)
      ]);
      broadcast('telemetry', { telemetry, dnsStatus: getCombinedFilterStatus() });
      return sendJson(res, 200, { ok: true, applied, telemetry, wifiSec, watchdog: store.data.watchdog });
    }

    if (pathname === '/api/snapshots/delete' && req.method === 'POST') {
      const body = await readJsonBody(req);
      store.data.routerSnapshots = (store.data.routerSnapshots || []).filter((s) => s.id !== body.id);
      store.save();
      return sendJson(res, 200, { ok: true, routerSnapshots: store.data.routerSnapshots });
    }

    if (pathname === '/api/tools/dns-benchmark' && req.method === 'POST') {
      const results = await runDnsBenchmark();
      return sendJson(res, 200, { ok: true, results });
    }

    if (pathname === '/api/tools/apply-dns' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const applied = await applyDnsServersToSystem(store, dnsSinkhole, body.primary, body.secondary);
      const pcHealth = await checkPcNetworkHealth().catch(() => ({}));
      return sendJson(res, 200, { ok: true, applied, pcHealth, dnsStatus: getCombinedFilterStatus() });
    }

    if (pathname === '/api/tools/flush-cache' && req.method === 'POST') {
      const result = await flushAllNetworkCaches(dnsSinkhole);
      return sendJson(res, 200, result);
    }

    if (pathname === '/api/scene-schedules/add' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const scene = ['gaming', 'focus', 'family', 'normal'].includes(body.scene) ? body.scene : 'gaming';
      const startTime = String(body.startTime || '16:00').trim();
      const endTime = String(body.endTime || '23:00').trim();
      if (!/^\d{2}:\d{2}$/.test(startTime) || !/^\d{2}:\d{2}$/.test(endTime) || startTime === endTime) {
        return sendJson(res, 400, { ok: false, error: 'اختر وقت بداية ونهاية مختلفين بصيغة صحيحة' });
      }
      if (!Array.isArray(store.data.sceneSchedules)) store.data.sceneSchedules = [];
      store.data.sceneSchedules.unshift({
        id: 'sc_' + crypto.randomUUID().slice(0, 8),
        label: String(body.label || '').trim().slice(0, 40) || (scene === 'gaming' ? 'فترة الألعاب اليومية' : scene === 'family' ? 'فترة الدرع العائلي' : 'فترة التركيز والدراسة'),
        scene,
        startTime,
        endTime,
        enabled: true
      });
      store.save();
      return sendJson(res, 200, { ok: true, sceneSchedules: store.data.sceneSchedules });
    }

    if (pathname === '/api/scene-schedules/toggle' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const item = (store.data.sceneSchedules || []).find((x) => x.id === body.id);
      if (item) {
        item.enabled = body.enabled !== undefined ? !!body.enabled : !item.enabled;
        store.save();
      }
      return sendJson(res, 200, { ok: true, sceneSchedules: store.data.sceneSchedules || [] });
    }

    if (pathname === '/api/scene-schedules/delete' && req.method === 'POST') {
      const body = await readJsonBody(req);
      store.data.sceneSchedules = (store.data.sceneSchedules || []).filter((x) => x.id !== body.id);
      store.save();
      return sendJson(res, 200, { ok: true, sceneSchedules: store.data.sceneSchedules });
    }

    if (pathname === '/api/ui/preferences' && req.method === 'POST') {
      const body = await readJsonBody(req);
      if (body.theme && ['dark', 'light'].includes(body.theme)) store.data.ui.theme = body.theme;
      if (body.cityOverride !== undefined) store.data.ui.cityOverride = body.cityOverride;
      store.save();
      const geoWeather = await getLocationAndWeather(store.data.ui.cityOverride);
      broadcast('ui-updated', { ui: store.data.ui, geoWeather });
      return sendJson(res, 200, { ok: true, ui: store.data.ui, geoWeather });
    }

    const hostHeader = String(req.headers.host || '').toLowerCase().split(':')[0];
    const ua = String(req.headers['user-agent'] || '');
    const isMobileUa = /Android|iPhone|iPad|iPod|Mobile/i.test(ua);
    const isAdminDomain = ['shbakh', 'www.shbakh', 'admin.shbakh'].includes(hostHeader);
    const isPortalHost = ['my.shbakh', 'www.my.shbakh', 'me.shbakh', 'shbakh.lan', 'portal.shbakh', 'shbakh.local', 'my.shbakh.local'].includes(hostHeader);
    let relPath = pathname;
    if (pathname === '/me' || (pathname === '/' && isPortalHost)) {
      relPath = '/me.html';
    } else if (pathname === '/mobile' || (pathname === '/' && isAdminDomain && isMobileUa)) {
      relPath = '/mobile.html';
    } else if (pathname === '/admin' || (pathname === '/' && isAdminDomain)) {
      relPath = '/index.html';
    } else if (pathname === '/' && req._isPort80) {
      relPath = '/me.html';
    } else if (pathname === '/') {
      relPath = '/index.html';
    }
    const safePath = path.normalize(path.join(PUBLIC_DIR, relPath));
    if (!safePath.startsWith(PUBLIC_DIR)) {
      res.writeHead(403);
      return res.end('Forbidden');
    }
    if (fs.existsSync(safePath) && fs.statSync(safePath).isFile()) {
      const ext = path.extname(safePath).toLowerCase();
      res.writeHead(200, {
        'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
        'Cache-Control': 'no-cache'
      });
      return fs.createReadStream(safePath).pipe(res);
    }

    res.writeHead(404);
    res.end('Not Found');
  } catch (err) {
    console.error('[Server Error]', pathname, err.message);
    sendJson(res, 500, { ok: false, error: err.message });
  }
});

const wss = new WebSocketServer({ server, path: '/ws' });
wss.on('connection', (ws, req) => {
  const u = new URL(req.url, 'http://localhost');
  if (!isAllowedHost(req) || !checkRequestAuth(req, u).ok) {
    ws.close(4401, 'AUTH_REQUIRED');
    return;
  }
  wssClients.add(ws);
  ws.on('close', () => wssClients.delete(ws));
  ws.on('error', () => wssClients.delete(ws));
});

// Background polls automatically yield whenever a user write is in flight so button clicks are instant and error-free!
setInterval(async () => {
  if (wssClients.size === 0 || huawei.isBusyWriting()) return;
  try {
    const telemetry = await huawei.getFullTelemetry();
    const tlPoint = towerLock.ingest(telemetry);
    broadcast('telemetry', { telemetry, towerLockPoint: tlPoint, dnsStatus: getCombinedFilterStatus() });
  } catch {}
}, 2800);

setInterval(async () => {
  if (!store.data.watchdog.enabled || huawei.isBusyWriting()) return;
  try {
    const t = await huawei.getFullTelemetry();
    const targetHex = (store.data.watchdog.preferredLteBand || '1').toUpperCase();
    const currentHex = (t.bandConfig.lteBandHex || '').toUpperCase();
    if (currentHex && currentHex !== targetHex && t.rf.band4G === '40') {
      await huawei.setBands({
        networkMode: store.data.watchdog.preferredNetworkMode || '00',
        rawHex: targetHex
      });
      store.data.watchdog.rescueCount = (store.data.watchdog.rescueCount || 0) + 1;
      store.data.watchdog.lastRescueAt = Date.now();
      store.data.watchdog.history.unshift({
        time: Date.now(),
        msg: `تمت استعادة التثبيت على القناع ${targetHex} تلقائياً بعد رصد انتقال إلى Band 40`
      });
      store.data.watchdog.history = store.data.watchdog.history.slice(0, 20);
      store.save();
      broadcast('watchdog-rescue', store.data.watchdog);
    }
  } catch {}
}, 30000);

setInterval(async () => {
  if (huawei.isBusyWriting()) return;
  try {
    const devices = await huawei.getDevices();
    dnsSinkhole.updateDeviceDirectory(devices);
  } catch {}
}, 16000);

setInterval(async () => {
  const ft = store.data.focusTimer;
  if (ft && ft.active && ft.endsAt && Date.now() >= ft.endsAt) {
    store.data.focusTimer = { active: false, endsAt: null, scene: 'normal', label: '' };
    await applySmartScene('normal');
    broadcast('timer-updated', {
      focusTimer: store.data.focusTimer,
      activeScene: store.data.activeScene,
      networkApps: store.getNetworkAppsWithState(),
      expired: true
    });
  }
}, 5000);

let shuttingDown = false;
async function gracefulShutdown() {
  if (shuttingDown) return;
  shuttingDown = true;
  if (store.data.dnsGuard?.restoreDnsOnExit !== false) {
    await Promise.race([
      huawei.restoreDhcpDefaultDns(),
      new Promise((r) => setTimeout(r, 1800))
    ]).catch(() => {});
  }
}

process.on('SIGINT', async () => {
  await gracefulShutdown();
  process.exit(0);
});
process.on('SIGTERM', async () => {
  await gracefulShutdown();
  process.exit(0);
});

const sceneScheduler = new SceneSchedulerDaemon(store, applySmartScene, (scene) => {
  broadcast('scene-updated', {
    activeScene: scene,
    networkApps: store.getNetworkAppsWithState(),
    dnsStatus: getCombinedFilterStatus()
  });
});

let serverStarted = false;
async function startServer(customPort) {
  if (customPort) activePort = Number(customPort);
  if (serverStarted) return { port: activePort, localIp: getLocalLanIp() };
  serverStarted = true;
  const dnsRes = await dnsSinkhole.start();
  await pcBlocker.syncAllFirewallRules();
  pcBlocker.startProcessGuard();
  autoGameGuard.start();
  sceneScheduler.start();
  if (!pingWatchdog) {
    pingWatchdog = new PingWatchdog(huawei, secondaryRouter, broadcast);
    pingWatchdog.start();
  }
  if (store.data.secondaryRouter?.enabled) {
    secondaryRouter.connectAndProbe().catch(() => {});
  }
  huawei.login().catch(() => {}).then(() => syncAllFilterTargets().catch(() => {}));
  huawei.getDevices().then((d) => dnsSinkhole.updateDeviceDirectory(d)).catch(() => {});
  pcBlocker.checkAdmin().then((adm) => {
    if (adm) {
      const ups = [store.data.dnsGuard?.upstreamPrimary || '84.235.6.55', store.data.dnsGuard?.upstreamSecondary || '84.235.57.230'];
      optimizeWindowsNetwork(dnsRes.running, ups).catch(() => {});
    }
  }).catch(() => {});

  // Keep router DHCP DNS pointed at this PC even if its LAN IP changes,
  // so http://my.shbakh keeps working on phones.
  const portalDnsGuard = setInterval(() => {
    const p = store.data.memberPortal || {};
    if (!dnsSinkhole.running || p.enabled === false || p.routerDns === false || store.data.dnsGuard?.autoRouterDhcp === false) return;
    packetEnforcer._steerDhcpToLocal(getLocalLanIp()).catch(() => {});
  }, 90000);
  portalDnsGuard.unref();

  // Direct Port 80 Server so http://my.shbakh, http://shbakh.local, and http://<localIp> open directly without :3888!
  try {
    const portal80 = http.createServer((req, res) => {
      req._isPort80 = true;
      server.emit('request', req, res);
    });
    portal80.on('error', (err) => {
      portal80Listening = false;
      portal80Error = err.code || err.message;
      console.warn(`  Port 80 (my.shbakh): FAILED (${portal80Error})`);
    });
    portal80.listen(80, '0.0.0.0', () => {
      portal80Listening = true;
      portal80Error = null;
    });
  } catch (err) {
    portal80Listening = false;
    portal80Error = err.message;
  }

  return new Promise((resolve) => {
    server.listen(activePort, '0.0.0.0', () => {
      const localIp = getLocalLanIp();
      console.log('====================================================');
      console.log('  SHBAKH Apex v8.5 Control Engine Running');
      console.log(`  Main Admin    : http://shbakh  (PIN Protected | Local: http://127.0.0.1:${activePort})`);
      console.log(`  Android APK   : http://shbakh/download  (Install Hub: http://shbakh/get)`);
      console.log(`  Member Portal : http://my.shbakh  (or http://${localIp}:${activePort}/me)`);
      console.log(`  DNS Filter(53): ${dnsRes.running ? 'ACTIVE on ' + localIp + ':53' : 'INACTIVE (' + dnsRes.error + ')'}`);
      console.log('====================================================');
      resolve({ port: activePort, localIp, dnsRunning: dnsRes.running });
    });
  });
}

if (require.main === module) {
  startServer();
}

module.exports = { startServer, gracefulShutdown, setWindowShowHandler, applySmartScene, getPort: () => activePort };
