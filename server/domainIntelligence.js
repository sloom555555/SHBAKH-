// SHBAKH v4.0 — Real Related-Domain Intelligence & Live Network Block Verifier
// Zero fake results: combines curated platform infrastructure graphs + live X.509 SSL SAN extraction + live DNS/HTML asset host discovery.

const tls = require('tls');
const net = require('net');
const { Resolver } = require('dns').promises;

// Shared multi-tenant CDNs/utilities that must NEVER be auto-blocked when blocking a single website
const SHARED_INFRA_EXCLUSIONS = new Set([
  'cloudflare.com', 'cloudflareinsights.com', 'cdnjs.cloudflare.com',
  'googleapis.com', 'gstatic.com', 'google.com', 'googletagmanager.com', 'google-analytics.com', 'doubleclick.net',
  'gstatic.cn', 'apple.com', 'icloud.com', 'microsoft.com', 'azureedge.net', 'windows.net', 'live.com',
  'amazonaws.com', 'cloudfront.net', 'akamaized.net', 'akamai.net', 'akamaihd.net', 'fastly.net',
  'jsdelivr.net', 'unpkg.com', 'bootstrapcdn.com', 'fontawesome.com', 'w3.org', 'schema.org',
  'gravatar.com', 'wp.com', 'wordpress.org', 'digicert.com', 'letsencrypt.org', 'sectigo.com'
]);

const ECOSYSTEM_GRAPH = [
  {
    keys: ['tiktok.com', 'tiktokv.com', 'musical.ly'],
    domains: ['tiktok.com', 'tiktokv.com', 'tiktokcdn.com', 'tiktokcdn-us.com', 'tiktokcdn-eu.com', 'byteoversea.com', 'ibytedtos.com', 'ibyteimg.com', 'ipstatp.com', 'pstatp.com', 'muscdn.com', 'musical.ly', 'ttlivecdn.com', 'ttwstatic.com', 'tik-tokapi.com']
  },
  {
    keys: ['youtube.com', 'youtu.be', 'googlevideo.com'],
    domains: ['youtube.com', 'youtu.be', 'googlevideo.com', 'ytimg.com', 'youtubei.googleapis.com', 'youtube-nocookie.com', 'yt3.ggpht.com', 'youtubekids.com']
  },
  {
    keys: ['instagram.com', 'cdninstagram.com'],
    domains: ['instagram.com', 'cdninstagram.com', 'ig.me', 'igsonar.com', 'instagram.c10r.facebook.com']
  },
  {
    keys: ['facebook.com', 'fb.com', 'fbcdn.net', 'messenger.com'],
    domains: ['facebook.com', 'fb.com', 'fb.watch', 'fbcdn.net', 'fbsbx.com', 'messenger.com', 'm.me', 'facebook.net']
  },
  {
    keys: ['snapchat.com', 'sc-cdn.net'],
    domains: ['snapchat.com', 'sc-cdn.net', 'sc-gw.com', 'snapkit.com', 'snap.com', 'sc-jpl.com', 'sc-prod.net', 'addlive.io']
  },
  {
    keys: ['x.com', 'twitter.com', 'twimg.com', 't.co'],
    domains: ['x.com', 'twitter.com', 'twimg.com', 't.co', 'twtrdns.net', 'ads-twitter.com', 'periscope.tv', 'pscp.tv']
  },
  {
    keys: ['whatsapp.com', 'whatsapp.net', 'wa.me'],
    domains: ['whatsapp.com', 'whatsapp.net', 'wa.me', 'whatsapp-plus.info']
  },
  {
    keys: ['telegram.org', 't.me', 'telesco.pe'],
    domains: ['telegram.org', 'telegram.me', 't.me', 'telesco.pe', 'cdn-telegram.org', 'telegram-cdn.org', 'telegra.ph']
  },
  {
    keys: ['discord.com', 'discordapp.com', 'discord.gg'],
    domains: ['discord.com', 'discordapp.com', 'discordapp.net', 'discord.gg', 'discord.media', 'discordcdn.com', 'discordstatus.com']
  },
  {
    keys: ['kick.com', 'kickcdn.com'],
    domains: ['kick.com', 'kickcdn.com', 'live-video.net']
  },
  {
    keys: ['twitch.tv', 'ttvnw.net', 'jtvnw.net'],
    domains: ['twitch.tv', 'ttvnw.net', 'jtvnw.net', 'twitchcdn.net', 'ext-twitch.tv']
  },
  {
    keys: ['netflix.com', 'nflxvideo.net'],
    domains: ['netflix.com', 'nflxvideo.net', 'nflxso.net', 'nflxext.com', 'nflximg.net', 'fast.com']
  },
  {
    keys: ['shahid.mbc.net', 'shahid.net', 'mbc.net'],
    domains: ['shahid.mbc.net', 'shahid.net', 'shahidstatic.net', 'mbc.net']
  },
  {
    keys: ['roblox.com', 'rbxcdn.com'],
    domains: ['roblox.com', 'rbxcdn.com', 'robloxlabs.com', 'rbx.com', 'rbxtrk.com']
  },
  {
    keys: ['steampowered.com', 'steamcommunity.com', 'steamcontent.com'],
    domains: ['steampowered.com', 'steamcommunity.com', 'steamgames.com', 'steamcontent.com', 'steamstatic.com', 'steamusercontent.com', 's.team']
  },
  {
    keys: ['epicgames.com', 'fortnite.com'],
    domains: ['epicgames.com', 'epicgames.dev', 'fortnite.com', 'unrealengine.com', 'easyanticheat.net']
  },
  {
    keys: ['riotgames.com', 'playvalorant.com', 'leagueoflegends.com'],
    domains: ['riotgames.com', 'riotcdn.net', 'playvalorant.com', 'leagueoflegends.com', 'pvp.net', 'lolesports.com']
  },
  {
    keys: ['playstation.com', 'playstation.net'],
    domains: ['playstation.com', 'playstation.net', 'sonyentertainmentnetwork.com']
  },
  {
    keys: ['reddit.com', 'redd.it', 'redditmedia.com'],
    domains: ['reddit.com', 'redd.it', 'redditmedia.com', 'redditstatic.com', 'reddthat.com']
  },
  {
    keys: ['chatgpt.com', 'openai.com'],
    domains: ['chatgpt.com', 'openai.com', 'oaistatic.com', 'oaiusercontent.com']
  },
  {
    keys: ['temu.com', 'kwcdn.com'],
    domains: ['temu.com', 'kwcdn.com', 'pinduoduo.com']
  },
  {
    keys: ['shein.com', 'ltwebstatic.com'],
    domains: ['shein.com', 'shein.com.sa', 'ltwebstatic.com', 'sheingsp.com']
  }
];

function extractCleanDomain(raw = '') {
  let s = String(raw || '').trim().toLowerCase();
  if (!s) return '';
  s = s.replace(/^[a-z]+:\/\//i, '').replace(/\/.*$/, '').replace(/:\d+$/, '').replace(/^\*\./, '').replace(/^www\./, '');
  if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(s)) return '';
  return s;
}

function getRegistrableRoot(domain = '') {
  const parts = domain.split('.').filter(Boolean);
  if (parts.length <= 2) return domain;
  const twoPartTlds = new Set(['com.sa', 'gov.sa', 'org.sa', 'net.sa', 'edu.sa', 'co.uk', 'com.au', 'co.jp', 'com.tr', 'com.eg', 'ae.org']);
  const lastTwo = parts.slice(-2).join('.');
  if (twoPartTlds.has(lastTwo) && parts.length >= 3) {
    return parts.slice(-3).join('.');
  }
  return lastTwo;
}

function isSharedInfra(host) {
  const root = getRegistrableRoot(host);
  if (SHARED_INFRA_EXCLUSIONS.has(host) || SHARED_INFRA_EXCLUSIONS.has(root)) return true;
  for (const ex of SHARED_INFRA_EXCLUSIONS) {
    if (host.endsWith('.' + ex)) return true;
  }
  return false;
}

function fetchTlsSanDomains(domain, timeoutMs = 2200) {
  return new Promise((resolve) => {
    const out = new Set();
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      resolve([...out]);
    };
    const timer = setTimeout(finish, timeoutMs);
    try {
      const sock = tls.connect(
        { host: domain, port: 443, servername: domain, rejectUnauthorized: false },
        () => {
          try {
            const cert = sock.getPeerCertificate();
            if (cert && cert.subjectaltname) {
              for (const part of cert.subjectaltname.split(',')) {
                const m = part.trim().match(/^DNS:(\*\.)?([a-z0-9.-]+\.[a-z]{2,})$/i);
                if (m && m[2]) {
                  const d = m[2].toLowerCase().replace(/^www\./, '');
                  if (!isSharedInfra(d)) out.add(d);
                }
              }
            }
          } catch {}
          clearTimeout(timer);
          sock.destroy();
          finish();
        }
      );
      sock.on('error', () => { clearTimeout(timer); sock.destroy(); finish(); });
    } catch {
      clearTimeout(timer);
      finish();
    }
  });
}

async function fetchPageRelatedHosts(domain) {
  const out = new Set();
  const brandWord = getRegistrableRoot(domain).split('.')[0];
  try {
    const res = await fetch(`https://${domain}`, {
      redirect: 'follow',
      headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' },
      signal: AbortSignal.timeout(2600)
    });
    if (res.url) {
      const finalHost = extractCleanDomain(res.url);
      if (finalHost && !isSharedInfra(finalHost)) out.add(finalHost);
    }
    const csp = res.headers.get('content-security-policy') || '';
    const html = (await res.text()).slice(0, 120000);
    const combined = `${csp}\n${html}`;
    const hostRegex = /https?:\/\/([a-z0-9.-]+\.[a-z]{2,})/gi;
    let m;
    while ((m = hostRegex.exec(combined)) !== null) {
      const h = m[1].toLowerCase().replace(/^www\./, '');
      if (isSharedInfra(h)) continue;
      const root = getRegistrableRoot(h);
      // Include hosts that share the brand stem (e.g. shahid -> shahidstatic.net, jarir -> jarirreader.com) or CDN/API subdomains of the site
      if (
        root === getRegistrableRoot(domain) ||
        (brandWord.length >= 4 && root.includes(brandWord)) ||
        /^(cdn|static|media|video|img|images|api|assets|stream)\./.test(h)
      ) {
        out.add(root);
        if (h !== root && out.size < 20) out.add(h);
      }
    }
  } catch {}
  return [...out];
}

async function discoverRelatedDomains(rawInput) {
  const clean = extractCleanDomain(rawInput);
  if (!clean) throw new Error('أدخل رابطاً أو نطاقاً صحيحاً مثل tiktok.com');

  const root = getRegistrableRoot(clean);
  const found = new Map(); // domain -> source label

  const add = (dom, source) => {
    const d = extractCleanDomain(dom);
    if (!d || d === clean) return;
    if (!found.has(d)) found.set(d, source);
  };

  if (root !== clean) add(root, 'النطاق الجذري');

  // 1. Curated Ecosystem Graph
  for (const grp of ECOSYSTEM_GRAPH) {
    if (grp.keys.some((k) => clean === k || clean.endsWith('.' + k) || root === k)) {
      for (const d of grp.domains) add(d, 'قاعدة البنية التحتية للمنصة');
    }
  }

  // 2. Live TLS Certificate SANs + CNAME + Homepage HTML Asset Discovery in parallel
  const resolver = new Resolver();
  resolver.setServers(['84.235.6.55', '9.9.9.9']);

  const [sanList, pageList, cnameList] = await Promise.all([
    fetchTlsSanDomains(clean),
    fetchPageRelatedHosts(clean),
    resolver.resolveCname('www.' + root).catch(() => [])
  ]);

  for (const d of sanList) add(d, 'شهادة SSL الرسمية للموقع');
  for (const d of pageList) add(d, 'خوادم الوسائط والـ API في الموقع');
  for (const c of cnameList || []) {
    const cd = extractCleanDomain(c);
    if (cd && !isSharedInfra(cd)) add(cd, 'سجل CNAME الشبكي');
  }

  const related = [...found.entries()]
    .slice(0, 24)
    .map(([domain, source]) => ({ domain, source }));

  return {
    domain: clean,
    rootDomain: root,
    related
  };
}

function probeTcpPort(ip, port = 443, timeoutMs = 2200) {
  return new Promise((resolve) => {
    const start = Date.now();
    const sock = new net.Socket();
    let done = false;
    const finish = (status) => {
      if (done) return;
      done = true;
      sock.destroy();
      resolve({ status, ms: Date.now() - start });
    };
    sock.setTimeout(timeoutMs);
    sock.once('connect', () => finish('CONNECTED'));
    sock.once('timeout', () => finish('BLOCKED_TIMEOUT'));
    sock.once('error', (e) => finish(e.code === 'ECONNREFUSED' ? 'REFUSED' : 'BLOCKED_ERROR'));
    sock.connect(port, ip);
  });
}

async function inspectDomainLive(rawInput, dnsSinkhole, huawei, localIp) {
  const domain = extractCleanDomain(rawInput);
  if (!domain) throw new Error('أدخل اسم نطاق صحيح للفحص');

  const resolver = new Resolver();
  resolver.setServers(['84.235.6.55', '9.9.9.9']);

  const dnsDecision = dnsSinkhole.evaluateDomain(domain, localIp);
  const [ipsV4, ipsV6, lanFilterXml] = await Promise.all([
    resolver.resolve4(domain).catch(() => []),
    resolver.resolve6(domain).catch(() => []),
    huawei.get('/api/security/lan-ip-filter').catch(() => '')
  ]);

  const ipv6ShieldActive = lanFilterXml.includes('<LanIPFilterWanStartAddress>2000::</LanIPFilterWanStartAddress>');
  const quicBlocked = lanFilterXml.includes('<LanIPFilterWanStartPort>443</LanIPFilterWanStartPort>') && lanFilterXml.includes('<LanIPFilterProtocol>17</LanIPFilterProtocol>');

  let kernelMatchedIp = null;
  for (const ip of ipsV4) {
    const p = ip.split('.');
    const candidates = [
      ip,
      `${p[0]}.${p[1]}.${p[2]}.0`,
      `${p[0]}.${p[1]}.${p[2]}.*`,
      `${p[0]}.${p[1]}.0.0`,
      `${p[0]}.${p[1]}.*.*`
    ];
    if (candidates.some((c) => lanFilterXml.includes(`<LanIPFilterWanStartAddress>${c}</LanIPFilterWanStartAddress>`))) {
      kernelMatchedIp = ip;
      break;
    }
  }

  let tcpProbe = { status: 'NO_IP', ms: 0, testedIp: null };
  if (ipsV4[0]) {
    const pRes = await probeTcpPort(ipsV4[0], 443, 2200);
    tcpProbe = { ...pRes, testedIp: ipsV4[0] };
  }

  const effectivelyBlocked = !!(
    dnsDecision.blocked ||
    kernelMatchedIp ||
    tcpProbe.status === 'BLOCKED_TIMEOUT' ||
    tcpProbe.status === 'BLOCKED_ERROR'
  );

  return {
    domain,
    effectivelyBlocked,
    dnsSinkhole: {
      running: dnsSinkhole.running,
      blocked: !!dnsDecision.blocked,
      redirectIp: dnsDecision.redirectIp || null,
      reason: dnsDecision.reason || (dnsDecision.redirectIp ? 'توجيه آمن إجباري (Safe Mode)' : 'مسموح')
    },
    resolvedIpv4: ipsV4.slice(0, 4),
    resolvedIpv6Count: ipsV6.length,
    routerKernel: {
      ipDroppedInKernel: !!kernelMatchedIp,
      matchedIp: kernelMatchedIp,
      ipv6ShieldActive,
      quicBlocked
    },
    liveSocketTest: tcpProbe
  };
}

module.exports = {
  extractCleanDomain,
  discoverRelatedDomains,
  inspectDomainLive
};

