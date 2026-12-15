// SHBAKH v5.5 — Multi-Engine, Multi-Category & Multi-List Network AdBlocker
// Supports:
// 1. Instant Built-in Category Engines (Core Web Ads, Mobile/Game In-App Ads, Trackers & OEM Telemetry, Smart TV Ads, Malware/Phishing, Push/Social Annoyances)
// 2. Multi-Source Live Blocklist Downloader & Disk Cache (AdAway, StevenBlack, Peter Lowe, URLHaus, OISD Small + Custom URLs)
// 3. Per-Device & Global Whitelists, Custom Blacklists, Aggressiveness Levels (Light / Balanced / Strict), and Upstream AdGuard DNS Profiles!

const fs = require('fs');
const path = require('path');
const { DATA_DIR } = require('./store');

const ADLISTS_DIR = path.join(DATA_DIR, 'adlists');

const BUILTIN_ADLIST_SOURCES = [
  {
    id: 'adaway',
    name: 'AdAway Official — إعلانات الجوال والأندرويد',
    category: 'mobile_game_ads',
    url: 'https://adaway.org/hosts.txt',
    description: 'قائمة متخصصة في حجب خوادم إعلانات تطبيقات الهواتف الذكية والألعاب دون تعطيل التطبيقات'
  },
  {
    id: 'peterlowe',
    name: 'Peter Lowe AdServers — خوادم الإعلانات والتتبع',
    category: 'ads_core',
    url: 'https://pgl.yoyo.org/adservers/serverlist.php?hostformat=hosts&showintro=0&mimetype=plaintext',
    description: 'قائمة موثوقة وسريعة لأشهر شبكات الإعلانات والنوافذ المنبثقة العالمية'
  },
  {
    id: 'stevenblack',
    name: 'StevenBlack Unified — الدرع الموحد الشامل',
    category: 'ads_core',
    url: 'https://raw.githubusercontent.com/StevenBlack/hosts/master/hosts',
    description: 'تجميعة ضخمة تضم عشرات آلاف نطاقات الإعلانات والمتتبعات المحدثة باستمرار'
  },
  {
    id: 'urlhaus',
    name: 'Abuse.ch URLHaus — الحماية من المواقع الخبيثة والتصيد',
    category: 'malware_phishing',
    url: 'https://urlhaus.abuse.ch/downloads/hostfile/',
    description: 'قائمة أمنية محدثة لحجب روابط البرمجيات الضارة والاحتيال والتصيد'
  },
  {
    id: 'oisd_small',
    name: 'OISD Balanced — حجب ذكي متوازن بدون كسر المواقع',
    category: 'trackers_telemetry',
    url: 'https://small.oisd.nl/domainswild',
    description: 'قائمة مصممة للشبكات المنزلية لمنع الإعلانات والمتتبعات مع أقل نسبة تعارض ممكنة'
  }
];

const BUILTIN_CATEGORY_DOMAINS = {
  ads_core: [
    'doubleclick.net', 'googlesyndication.com', 'googleadservices.com', 'adservice.google.com',
    'adservice.google.com.sa', 'pagead2.googlesyndication.com', 'tpc.googlesyndication.com',
    '2mdn.net', 'adnxs.com', 'ib.adnxs.com', 'criteo.com', 'criteo.net', 'taboola.com',
    'trc.taboola.com', 'outbrain.com', 'widgets.outbrain.com', 'mgid.com', 'revcontent.com',
    'pubmatic.com', 'ads.pubmatic.com', 'rubiconproject.com', 'fastlane.rubiconproject.com',
    'openx.net', 'smartadserver.com', 'casalemedia.com', 'advertising.com', 'popads.net',
    'popcash.net', 'propellerads.com', 'onclickads.net', 'adsterra.com', 'exoclick.com',
    'syndication.exoclick.com', 'juicyads.com', 'trafficjunky.net', 'a-ads.com', 'zedo.com',
    'bidswitch.net', 'teads.tv', 'sharethrough.com', '3lift.com', 'indexww.com', 'sovrn.com',
    'lijit.com', 'amazon-adsystem.com', 'aax.amazon-adsystem.com', 'an.yandex.ru',
    'ads.yahoo.com', 'gemini.yahoo.com', 'media.net', 'adform.net', 'serving-sys.com',
    'flashtalking.com', 'yieldmo.com', 'gumgum.com', 'kargo.com', 'adroll.com', 'zemanta.com'
  ],
  mobile_game_ads: [
    'unityads.unity3d.com', 'ads.prd.ie.internal.unity3d.com', 'webview.unityads.unity3d.com',
    'auction.unityads.unity3d.com', 'config.unityads.unity3d.com', 'applovin.com', 'applvn.com',
    'd.applovin.com', 'rt.applovin.com', 'ms.applovin.com', 'ironsrc.com', 'supersonicads.com',
    'init.supersonicads.com', 'outcome-ssp.supersonicads.com', 'vungle.com', 'ads.api.vungle.com',
    'config.ads.vungle.com', 'chartboost.com', 'live.chartboost.com', 'rayjump.com',
    'net.rayjump.com', 'mtgglobals.com', 'hb.mtgglobals.com', 'inmobi.com', 'config.inmobi.com',
    'adcolony.com', 'ads30.adcolony.com', 'events3alt.adcolony.com', 'fyber.com',
    'inner-active.mobi', 'tapjoy.com', 'rpc.tapjoy.com', 'ws.tapjoyads.com',
    'startappservice.com', 'req.startappservice.com', 'pangle.io', 'pangleglobal.com',
    'api-access.pangolin-sdk-toutiao.com', 'ads-api.tiktok.com', 'business-api.tiktok.com',
    'admob.com', 'media.admob.com', 'appnext.com', 'smaato.net', 'ogury.io', 'bidmachine.io'
  ],
  trackers_telemetry: [
    'appsflyer.com', 'launches.appsflyer.com', 'inapps.appsflyer.com', 'adjust.com',
    'app.adjust.com', ' kochava.com', 'control.kochava.com', 'singular.net', 'sdk-api-v1.singular.net',
    'mixpanel.com', 'api.mixpanel.com', 'segment.io', 'api.segment.io', 'hotjar.com',
    'vars.hotjar.com', 'mouseflow.com', 'clarity.ms', 'scorecardresearch.com',
    'sb.scorecardresearch.com', 'quantserve.com', 'pixel.quantserve.com', 'moatads.com',
    'z.moatads.com', 'omtrdc.net', 'demdex.net', 'krxd.net', 'bluekai.com', 'bkrtx.com',
    'ad.xiaomi.com', 'sdkconfig.ad.xiaomi.com', 'tracking.miui.com', 'data.mistat.xiaomi.com',
    'ads.oppomobile.com', 'adx.ads.oppomobile.com', 'iot-eu-logser.realme.com',
    'iadsdk.apple.com', 'metrics.icloud.com', 'vortex.data.microsoft.com',
    'settings-win.data.microsoft.com', 'telemetry.microsoft.com', 'watson.telemetry.microsoft.com'
  ],
  smart_tv_ads: [
    'samsungads.com', 'ads.samsung.com', 'config.samsungads.com', 'gpm.samsungqbe.com',
    'log-config.samsungacr.com', 'samsungacr.com', 'ads.lgappstv.com', 'ad.lgappstv.com',
    'lgad.cjpowercast.com', 'yumenetworks.com', 'smartclip.net', 'smartclip.com',
    'ads.roku.com', 'scribe.logs.roku.com', 'cooper.logs.roku.com', 'spotxchange.com',
    'search.spotxchange.com', 'innovid.com', 's.innovid.com', 'alphonso.tv'
  ],
  malware_phishing: [
    'coinhive.com', 'coin-hive.com', 'crypto-loot.com', 'jsecoin.com', 'minero.cc',
    'webminepool.com', 'authedmine.com', 'cryptoloot.pro', 'monerominer.rocks',
    'ppoi.org', 'projectpoi.com', 'inwemo.com', 'afminer.com'
  ],
  annoyances_social: [
    'pushcrew.com', 'pushengage.com', 'izooto.com', 'webpushs.com', 'notix.io',
    'richpush.co', 'evadav.com', 'rollerads.com', 'pushground.com', 'pixel.facebook.com',
    'an.facebook.com', 'analytics.tiktok.com', 'ads-sg.tiktok.com', 'tr.snapchat.com',
    'sc-analytics.appspot.com', 'ads-twitter.com', 'analytics.twitter.com', 'ads-api.twitter.com'
  ]
};

// Strict-only domains (can break affiliate/short links if enabled in light mode, so applied in 'strict' mode)
const STRICT_EXTRA_DOMAINS = [
  'branch.io', 'api2.branch.io', 'app.link', 'google-analytics.com', 'ssl.google-analytics.com',
  'googletagmanager.com', 'stats.g.doubleclick.net', 'connect.facebook.net', 'bat.bing.com',
  'pinimg.com/ct', 'ct.pinterest.com', 'snap.licdn.com', 'px.ads.linkedin.com'
];

// Essential domains & root suffixes that must NEVER be blocked by AdBlocker to guarantee zero breakage for games, CDNs, & apps
const SAFE_CORE_ALLOWLIST = new Set([
  'localhost', 'homerouter.cpe', 'shbakh', 'www.shbakh', 'admin.shbakh', 'my.shbakh', 'www.my.shbakh', 'me.shbakh', 'shbakh.lan', 'portal.shbakh', 'shbakh.local',
  'google.com', 'www.google.com', 'googleapis.com', 'gstatic.com', 'www.gstatic.com',
  'apple.com', 'icloud.com', 'microsoft.com', 'msftconnecttest.com', 'captive.apple.com',
  'connectivitycheck.gstatic.com', 'clients3.google.com', 'whatsapp.net', 'g.whatsapp.net',
  'onesignal.com', 'fcm.googleapis.com', 'mtalk.google.com'
]);

const SAFE_ROOT_SUFFIXES = [
  'akamaized.net', 'akadns.net', 'edgekey.net', 'edgesuite.net', 'cloudfront.net', 'fastly.net',
  'cloudflare.com', 'cloudflare-dns.com', 'gstatic.com', 'googleapis.com', 'googlevideo.com',
  'apple.com', 'icloud.com', 'mzstatic.com', 'microsoft.com', 'live.com', 'office.com', 'windowsupdate.com',
  'xboxlive.com', 'playstation.net', 'playstation.com', 'sonyentertainmentnetwork.com',
  'steampowered.com', 'steamcontent.com', 'steamcommunity.com', 'epicgames.com', 'unrealengine.com',
  'ea.com', 'origin.com', 'riotgames.com', 'pvp.net', 'activision.com', 'demonware.net', 'battle.net', 'blizzard.com',
  'discord.com', 'discordapp.com', 'discord.gg', 'discord.media', 'roblox.com', 'rbxcdn.com',
  'whatsapp.net', 'whatsapp.com', 'tiktok.com', 'tiktokv.com', 'tiktokcdn.com', 'snapchat.com', 'sc-cdn.net',
  'instagram.com', 'cdninstagram.com', 'fbcdn.net'
];

function isProtectedCoreDomain(d) {
  if (!d) return true;
  if (SAFE_CORE_ALLOWLIST.has(d)) return true;
  // Allow explicit ad subdomains like googleadservices/ads-api while protecting CDN/app infrastructure
  if (/^(ads|adservice|pagead2|analytics|ads-api|ads-sg|pixel|tr)\./i.test(d)) return false;
  return SAFE_ROOT_SUFFIXES.some((s) => d === s || d.endsWith('.' + s));
}

const UPSTREAM_DNS_PROFILES = {
  isp_fast: {
    id: 'isp_fast',
    label: 'السرعة القصوى (STC الرياض المباشر) مع محرك SHBAKH المحلي',
    primary: '84.235.6.55',
    secondary: '84.235.57.230'
  },
  adguard_ads: {
    id: 'adguard_ads',
    label: 'مضاعف الإعلانات (AdGuard DNS السحابي + محرك SHBAKH)',
    primary: '94.140.14.14',
    secondary: '94.140.15.15'
  },
  adguard_family: {
    id: 'adguard_family',
    label: 'حجب إعلانات + حماية عائلية (AdGuard Family Shield)',
    primary: '94.140.14.15',
    secondary: '94.140.15.16'
  },
  cloudflare_malware: {
    id: 'cloudflare_malware',
    label: 'حماية البرمجيات الضارة السريعة (Cloudflare 1.1.1.2)',
    primary: '1.1.1.2',
    secondary: '1.0.0.2'
  }
};

function normalizeDomain(raw = '') {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/\/.*$/, '')
    .replace(/^\*\./, '')
    .replace(/\.$/, '');
}

function parseBlocklistText(text = '') {
  const domains = new Set();
  const lines = String(text).split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    let line = lines[i].trim();
    if (!line || line.startsWith('#') || line.startsWith('!') || line.startsWith('[')) continue;
    const hashIdx = line.indexOf('#');
    if (hashIdx !== -1) line = line.slice(0, hashIdx).trim();
    if (!line) continue;

    // AdBlock Plus ||domain.com^ syntax
    if (line.startsWith('||')) {
      const m = line.match(/^\|\|([a-z0-9._-]+\.[a-z]{2,})\^?$/i);
      if (m) {
        const d = m[1].toLowerCase();
        if (!isProtectedCoreDomain(d)) domains.add(d);
      }
      continue;
    }

    // Standard hosts file "0.0.0.0 domain.com" or "127.0.0.1 domain.com" or wildcard "*.domain.com" or plain domain
    const parts = line.split(/\s+/);
    let candidate = parts.length >= 2 && (parts[0] === '0.0.0.0' || parts[0] === '127.0.0.1' || parts[0] === '::1')
      ? parts[1]
      : parts[0];
    candidate = candidate.replace(/^\*\./, '').toLowerCase();
    if (
      candidate.length >= 4 &&
      candidate.length <= 120 &&
      candidate.includes('.') &&
      /^[a-z0-9.-]+$/.test(candidate) &&
      !isProtectedCoreDomain(candidate)
    ) {
      domains.add(candidate);
    }
  }
  return domains;
}

class AdBlocker {
  constructor(store) {
    this.store = store;
    if (!fs.existsSync(ADLISTS_DIR)) fs.mkdirSync(ADLISTS_DIR, { recursive: true });

    // Pre-build Set per category for instant O(1) suffix lookup
    this.categorySets = {};
    for (const [cat, list] of Object.entries(BUILTIN_CATEGORY_DOMAINS)) {
      this.categorySets[cat] = new Set(list.map((d) => d.trim().toLowerCase()).filter(Boolean));
    }
    this.strictSet = new Set(STRICT_EXTRA_DOMAINS);

    // External downloaded list Sets: sourceId -> Set<domain>
    this.externalSets = new Map();
    this.listStats = {};
    this.syncing = false;
    this.totalAdsBlocked = 0;
    this.categoryHits = {
      ads_core: 0,
      mobile_game_ads: 0,
      trackers_telemetry: 0,
      smart_tv_ads: 0,
      malware_phishing: 0,
      annoyances_social: 0,
      external_list: 0,
      custom_blacklist: 0
    };

    this._loadCachedListsFromDisk();
    // Auto-fetch enabled lists on first startup if not cached yet
    setTimeout(() => {
      this.ensureEnabledListsCached().catch(() => {});
    }, 2500);
  }

  _cacheFileFor(id) {
    const safeId = String(id).replace(/[^a-zA-Z0-9_-]/g, '_');
    return path.join(ADLISTS_DIR, `${safeId}.txt`);
  }

  _loadCachedListsFromDisk() {
    this.externalSets.clear();
    const allSources = this.getAllSources();
    for (const src of allSources) {
      const fp = this._cacheFileFor(src.id);
      if (fs.existsSync(fp)) {
        try {
          const raw = fs.readFileSync(fp, 'utf8');
          const parsed = parseBlocklistText(raw);
          this.externalSets.set(src.id, parsed);
          const stat = fs.statSync(fp);
          this.listStats[src.id] = { count: parsed.size, updatedAt: stat.mtimeMs };
        } catch {}
      }
    }
  }

  getAllSources() {
    const ab = this.store.data.adBlock || {};
    const enabledIds = new Set(ab.enabledLists || ['adaway', 'peterlowe']);
    const customList = Array.isArray(ab.customLists) ? ab.customLists : [];
    return [
      ...BUILTIN_ADLIST_SOURCES.map((s) => ({
        ...s,
        isCustom: false,
        enabled: enabledIds.has(s.id),
        count: this.listStats[s.id]?.count || 0,
        updatedAt: this.listStats[s.id]?.updatedAt || null
      })),
      ...customList.map((c) => ({
        id: c.id,
        name: c.name || c.url,
        category: c.category || 'ads_core',
        url: c.url,
        description: 'قائمة حجب خارجية مضافة يدوياً',
        isCustom: true,
        enabled: c.enabled !== false,
        count: this.listStats[c.id]?.count || 0,
        updatedAt: this.listStats[c.id]?.updatedAt || null
      }))
    ];
  }

  async ensureEnabledListsCached() {
    const toFetch = this.getAllSources().filter((s) => s.enabled && !this.externalSets.has(s.id));
    if (toFetch.length > 0) {
      await this.refreshLists(toFetch.map((s) => s.id));
    }
  }

  async refreshLists(onlyIds = null) {
    if (this.syncing) return this.getStatus();
    this.syncing = true;
    try {
      const sources = this.getAllSources().filter((s) =>
        onlyIds ? onlyIds.includes(s.id) : s.enabled
      );
      for (const src of sources) {
        try {
          const res = await fetch(src.url, {
            headers: { 'User-Agent': 'SHBAKH-AdBlocker/5.5' },
            signal: AbortSignal.timeout(12000)
          });
          if (!res.ok) continue;
          const text = await res.text();
          if (text.length < 50) continue;
          const parsed = parseBlocklistText(text);
          if (parsed.size > 0) {
            fs.writeFileSync(this._cacheFileFor(src.id), [...parsed].join('\n'), 'utf8');
            this.externalSets.set(src.id, parsed);
            this.listStats[src.id] = { count: parsed.size, updatedAt: Date.now() };
          }
        } catch (err) {
          console.warn('[AdBlocker] Failed refreshing list', src.id, err.message);
        }
      }
      this.store.data.adBlock.lastUpdatedAt = Date.now();
      this.store.save();
      return this.getStatus();
    } finally {
      this.syncing = false;
    }
  }

  _domainOrParentInSet(qDomain, domainSet) {
    if (!domainSet || domainSet.size === 0) return false;
    if (domainSet.has(qDomain)) return true;
    let idx = qDomain.indexOf('.');
    while (idx !== -1) {
      const parent = qDomain.slice(idx + 1);
      if (domainSet.has(parent)) return true;
      idx = qDomain.indexOf('.', idx + 1);
    }
    return false;
  }

  _matchesDomainArray(qDomain, arr = []) {
    for (let i = 0; i < arr.length; i++) {
      const d = normalizeDomain(arr[i]);
      if (d && (qDomain === d || qDomain.endsWith('.' + d))) return true;
    }
    return false;
  }

  // Evaluates a DNS query against BOTH Global Admin AdBlock settings AND the Visitor's Personal /me Profile!
  evaluate(qDomain, clientIp, clientMac, memberProfile = null) {
    if (!qDomain || isProtectedCoreDomain(qDomain)) return { blocked: false };

    const ab = this.store.data.adBlock || {};
    const personalAb = memberProfile?.adBlock || null;

    // Determine whether AdBlock is active for this specific device
    let effectiveEnabled = !!ab.enabled;
    if (effectiveEnabled) {
      const inList = (ab.devices || []).some((e) => e === clientIp || (clientMac && e.toUpperCase() === clientMac));
      if (ab.mode === 'except' && inList) effectiveEnabled = false;
      else if (ab.mode === 'only' && !inList) effectiveEnabled = false;
    }

    // Personal /me override (unless admin locked forceAllDevices = true)
    if (personalAb && ab.allowUserOverride !== false) {
      if (personalAb.mode === 'on') effectiveEnabled = true;
      else if (personalAb.mode === 'off') effectiveEnabled = false;
    }

    if (!effectiveEnabled) return { blocked: false };

    // 1. Check Global Whitelist & Personal Device Whitelist
    if (this._matchesDomainArray(qDomain, ab.whitelist)) return { blocked: false };
    if (personalAb && Array.isArray(personalAb.whitelist) && this._matchesDomainArray(qDomain, personalAb.whitelist)) {
      return { blocked: false };
    }

    // 2. Check Custom Blacklist (Global + Personal)
    if (this._matchesDomainArray(qDomain, ab.customBlacklist)) {
      this.totalAdsBlocked += 1;
      this.categoryHits.custom_blacklist += 1;
      return { blocked: true, category: 'custom_blacklist', label: 'قائمة إعلانات مخصصة', nxdomain: ab.responseMode === 'nxdomain' };
    }

    // Determine effective categories & aggressiveness for this device
    const baseCats = ab.categories || {};
    const pCats = (personalAb && ab.allowUserOverride !== false && personalAb.categories) ? personalAb.categories : null;
    const isCatOn = (catKey) => {
      if (pCats && pCats[catKey] !== undefined) return !!pCats[catKey];
      return baseCats[catKey] !== false;
    };
    const aggr = (personalAb && ab.allowUserOverride !== false && personalAb.aggressiveness)
      ? personalAb.aggressiveness
      : (ab.aggressiveness || 'balanced');

    // Light mode checks only ads_core + malware_phishing
    const catsToCheck = aggr === 'light'
      ? ['ads_core', 'malware_phishing']
      : ['ads_core', 'mobile_game_ads', 'trackers_telemetry', 'smart_tv_ads', 'malware_phishing', 'annoyances_social'];

    const catLabels = {
      ads_core: 'مانع الإعلانات (إعلان ويب)',
      mobile_game_ads: 'مانع الإعلانات (إعلان تطبيقات وألعاب)',
      trackers_telemetry: 'مانع المتتبعات والتجسس',
      smart_tv_ads: 'مانع إعلانات الشاشات الذكية',
      malware_phishing: 'درع المواقع الضارة والتصيد',
      annoyances_social: 'مانع النوافذ المزعجة'
    };

    for (const cat of catsToCheck) {
      if (!isCatOn(cat)) continue;
      if (this._domainOrParentInSet(qDomain, this.categorySets[cat])) {
        this.totalAdsBlocked += 1;
        this.categoryHits[cat] = (this.categoryHits[cat] || 0) + 1;
        return { blocked: true, category: cat, label: catLabels[cat], nxdomain: ab.responseMode === 'nxdomain' };
      }
    }

    if (aggr === 'strict' && this._domainOrParentInSet(qDomain, this.strictSet)) {
      this.totalAdsBlocked += 1;
      this.categoryHits.trackers_telemetry += 1;
      return { blocked: true, category: 'trackers_telemetry', label: 'مانع المتتبعات الصارم', nxdomain: ab.responseMode === 'nxdomain' };
    }

    // 3. Check Enabled External Downloaded Blocklists (matching enabled categories)
    if (aggr !== 'light') {
      const enabledSources = this.getAllSources().filter((s) => s.enabled && isCatOn(s.category || 'ads_core'));
      for (const src of enabledSources) {
        const set = this.externalSets.get(src.id);
        if (set && this._domainOrParentInSet(qDomain, set)) {
          this.totalAdsBlocked += 1;
          this.categoryHits.external_list += 1;
          return { blocked: true, category: 'external_list', label: `قائمة ${src.name.split('—')[0].trim()}`, nxdomain: ab.responseMode === 'nxdomain' };
        }
      }
    }

    return { blocked: false };
  }

  getTotalLoadedDomains() {
    let sum = 0;
    for (const s of Object.values(this.categorySets)) sum += s.size;
    for (const src of this.getAllSources()) {
      if (src.enabled && this.externalSets.has(src.id)) {
        sum += this.externalSets.get(src.id).size;
      }
    }
    sum += (this.store.data.adBlock?.customBlacklist || []).length;
    return sum;
  }

  getUpstreamResolvers() {
    const ab = this.store.data.adBlock || {};
    if (ab.enabled && ab.upstreamProfile && UPSTREAM_DNS_PROFILES[ab.upstreamProfile]) {
      return UPSTREAM_DNS_PROFILES[ab.upstreamProfile];
    }
    return null;
  }

  getStatus() {
    const ab = this.store.data.adBlock || {};
    return {
      enabled: !!ab.enabled,
      aggressiveness: ab.aggressiveness || 'balanced',
      responseMode: ab.responseMode || 'zero_ip',
      upstreamProfile: ab.upstreamProfile || 'isp_fast',
      upstreamProfilesCatalog: Object.values(UPSTREAM_DNS_PROFILES),
      mode: ab.mode || 'all',
      devices: ab.devices || [],
      allowUserOverride: ab.allowUserOverride !== false,
      categories: ab.categories || {},
      whitelist: ab.whitelist || [],
      customBlacklist: ab.customBlacklist || [],
      sources: this.getAllSources(),
      syncing: this.syncing,
      lastUpdatedAt: ab.lastUpdatedAt || null,
      totalLoadedDomains: this.getTotalLoadedDomains(),
      totalAdsBlocked: this.totalAdsBlocked,
      categoryHits: this.categoryHits
    };
  }
}

module.exports = { AdBlocker, UPSTREAM_DNS_PROFILES, normalizeDomain };

