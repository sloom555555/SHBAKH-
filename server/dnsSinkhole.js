const dgram = require('dgram');
const net = require('net');
const os = require('os');
const fs = require('fs');
const { exec } = require('child_process');

const DOH_BYPASS_CANARIES = new Set([
  'use-application-dns.net',
  'mask.icloud.com',
  'mask-h2.icloud.com',
  'dns.google',
  'dns64.dns.google',
  'cloudflare-dns.com',
  'mozilla.cloudflare-dns.com',
  'one.one.one.one',
  'doh.opendns.com',
  'dns.quad9.net',
  'dns.adguard-dns.com',
  'unfiltered.adguard-dns.com',
  'dns.nextdns.io',
  'doh.cleanbrowsing.org'
]);

const GOOGLE_SEARCH_DOMAINS = new Set([
  'www.google.com', 'google.com', 'www.google.com.sa', 'google.com.sa', 'www.google.ae', 'google.ae'
]);
const YOUTUBE_RESTRICT_DOMAINS = new Set([
  'www.youtube.com', 'm.youtube.com', 'youtubei.googleapis.com', 'youtube.googleapis.com', 'www.youtube-nocookie.com'
]);
const LOCAL_PORTAL_DOMAINS = new Set([
  'shbakh', 'www.shbakh', 'admin.shbakh',
  'my.shbakh', 'www.my.shbakh', 'me.shbakh', 'shbakh.lan', 'portal.shbakh', 'shbakh.local', 'my.shbakh.local'
]);

const HOSTS_PATH = 'C:\\Windows\\System32\\drivers\\etc\\hosts';
const HOSTS_START = '# >>> SHBAKH_FILTER_START >>>';
const HOSTS_END = '# <<< SHBAKH_FILTER_END <<<';

function runExec(cmd) {
  return new Promise((resolve) => {
    exec(cmd, { windowsHide: true }, (err, stdout, stderr) => {
      resolve({ ok: !err, stdout: stdout || '', stderr: stderr || '' });
    });
  });
}

function getLocalLanIp() {
  const nets = os.networkInterfaces();
  for (const name of Object.keys(nets)) {
    for (const ni of nets[name] || []) {
      if (ni.family === 'IPv4' && !ni.internal && ni.address.startsWith('192.168.')) {
        return ni.address;
      }
    }
  }
  return '192.168.8.3';
}

function parseDnsQuestion(buf) {
  if (!buf || buf.length < 17) return null;
  const id = buf.readUInt16BE(0);
  const qdCount = buf.readUInt16BE(4);
  if (qdCount < 1) return null;

  let offset = 12;
  const labels = [];
  let safety = 0;
  while (offset < buf.length && safety++ < 64) {
    const len = buf[offset];
    if (len === 0) {
      offset += 1;
      break;
    }
    if ((len & 0xc0) === 0xc0) {
      offset += 2;
      break;
    }
    offset += 1;
    if (offset + len > buf.length) return null;
    labels.push(buf.slice(offset, offset + len).toString('utf8'));
    offset += len;
  }

  if (offset + 4 > buf.length) return null;
  const qtype = buf.readUInt16BE(offset);
  const qclass = buf.readUInt16BE(offset + 2);
  const questionEnd = offset + 4;
  return {
    id,
    domain: labels.join('.').toLowerCase().replace(/\.$/, ''),
    qtype,
    qclass,
    questionSlice: buf.slice(12, questionEnd)
  };
}

function buildNoDataResponse(parsed) {
  const header = Buffer.alloc(12);
  header.writeUInt16BE(parsed.id, 0);
  header.writeUInt16BE(0x8180, 2);
  header.writeUInt16BE(1, 4);
  header.writeUInt16BE(0, 6);
  return Buffer.concat([header, parsed.questionSlice]);
}

function buildIpResponse(parsed, ipv4Str = '0.0.0.0', forceNxDomain = false) {
  const header = Buffer.alloc(12);
  header.writeUInt16BE(parsed.id, 0);

  if (forceNxDomain || (ipv4Str !== '0.0.0.0' && parsed.qtype !== 1) || (parsed.qtype !== 1 && parsed.qtype !== 28)) {
    header.writeUInt16BE(ipv4Str !== '0.0.0.0' ? 0x8180 : 0x8183, 2);
    header.writeUInt16BE(1, 4);
    header.writeUInt16BE(0, 6);
    return Buffer.concat([header, parsed.questionSlice]);
  }

  if (parsed.qtype === 1) {
    const octets = ipv4Str.split('.').map((x) => parseInt(x, 10) & 0xff);
    header.writeUInt16BE(0x8180, 2);
    header.writeUInt16BE(1, 4);
    header.writeUInt16BE(1, 6);
    const ans = Buffer.from([
      0xc0, 0x0c,
      0x00, 0x01,
      0x00, 0x01,
      0x00, 0x00, 0x00, 0x0a,
      0x00, 0x04,
      octets[0], octets[1], octets[2], octets[3]
    ]);
    return Buffer.concat([header, parsed.questionSlice, ans]);
  }

  header.writeUInt16BE(0x8180, 2);
  header.writeUInt16BE(1, 4);
  header.writeUInt16BE(1, 6);
  const ans = Buffer.concat([
    Buffer.from([0xc0, 0x0c, 0x00, 0x1c, 0x00, 0x01, 0x00, 0x00, 0x00, 0x08, 0x00, 0x10]),
    Buffer.alloc(16, 0)
  ]);
  return Buffer.concat([header, parsed.questionSlice, ans]);
}

function domainMatches(qDomain, targetDomain) {
  const clean = String(targetDomain || '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '').replace(/^\*\./, '');
  if (!clean) return false;
  return qDomain === clean || qDomain.endsWith('.' + clean);
}

function wildcardMatches(qDomain, pattern) {
  const raw = String(pattern || '').trim().toLowerCase();
  if (!raw) return false;
  if (!raw.includes('*')) return domainMatches(qDomain, raw);
  const escaped = raw.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*');
  return new RegExp(`^${escaped}$`).test(qDomain);
}

class DnsSinkhole {
  constructor(store, onBlockEvent, adBlocker = null) {
    this.store = store;
    this.onBlockEvent = onBlockEvent;
    this.adBlocker = adBlocker;
    this.udpServer = null;
    this.tcpServer = null;
    this.running = false;
    this.firewallInboundOpen = false;
    this.bindError = null;
    this.hostsSynced = false;
    this.localIp = getLocalLanIp();
    this.ipToDevice = new Map();
    this.deviceActivity = new Map();
    this.cache = new Map();
    this.recentBlocks = [];
    this.totalQueries = 0;
    this.totalBlocked = 0;
    this.memberStatsDirty = false;
    setInterval(() => {
      if (this.memberStatsDirty) {
        this.memberStatsDirty = false;
        this.store.save();
      }
    }, 20000).unref();
  }

  async ensureInboundFirewallRules(port = 53) {
    const required = [
      { name: 'SHBAKH_DNS_IN_UDP', cmd: `netsh advfirewall firewall add rule name="SHBAKH_DNS_IN_UDP" dir=in action=allow protocol=UDP localport=${port} profile=any enable=yes` },
      { name: 'SHBAKH_DNS_IN_TCP', cmd: `netsh advfirewall firewall add rule name="SHBAKH_DNS_IN_TCP" dir=in action=allow protocol=TCP localport=${port} profile=any enable=yes` },
      { name: 'SHBAKH_PORTAL_IN', cmd: 'netsh advfirewall firewall add rule name="SHBAKH_PORTAL_IN" dir=in action=allow protocol=TCP localport=80,3888,3890,3891 profile=any enable=yes' },
      { name: 'SHBAKH_MDNS_IN', cmd: 'netsh advfirewall firewall add rule name="SHBAKH_MDNS_IN" dir=in action=allow protocol=UDP localport=5353 profile=any enable=yes' }
    ];
    let allOk = true;
    for (const rule of required) {
      const check = await runExec(`netsh advfirewall firewall show rule name="${rule.name}"`);
      if (check.ok && check.stdout.includes(rule.name)) continue;
      const added = await runExec(rule.cmd);
      if (!added.ok) allOk = false;
    }
    this.firewallInboundOpen = allOk;
    return allOk;
  }

  hasHostsPortalEntry() {
    try {
      const raw = fs.existsSync(HOSTS_PATH) ? fs.readFileSync(HOSTS_PATH, 'utf8') : '';
      return /^\s*(127\.0\.0\.1|192\.168\.\d+\.\d+)\s+my\.shbakh\b/im.test(raw);
    } catch {
      return false;
    }
  }

  updateDeviceDirectory(devices = []) {
    this.localIp = getLocalLanIp();
    this.ipToDevice.clear();
    for (const d of devices) {
      if (d.ip) {
        this.ipToDevice.set(d.ip, { mac: (d.mac || '').toUpperCase(), displayName: d.displayName, blocked: d.blocked });
      }
    }
  }

  _normalizeClientIp(rawIp = '') {
    const clean = rawIp.replace(/^::ffff:/, '');
    if (clean === '127.0.0.1' || clean === '::1') return this.localIp;
    return clean;
  }

  _deviceMatchesList(clientIp, clientMac, list = []) {
    if (!Array.isArray(list) || list.length === 0) return false;
    const upperMac = (clientMac || '').toUpperCase();
    return list.some((entry) => {
      const e = String(entry).trim();
      return e === clientIp || (upperMac && e.toUpperCase() === upperMac);
    });
  }

  hasActiveFilteringRules() {
    const dg = this.store.data.dnsGuard || {};
    if (dg.familySafeMode || dg.forceSafeSearch || dg.youtubeRestricted) return true;
    if (this.store.data.adBlock?.enabled) return true;
    if (this.store.data.networkFreeze?.active) return true;
    if (this.store.data.domainRules.some((r) => r.enabled)) return true;
    const profiles = Object.values(this.store.data.memberProfiles || {});
    if (profiles.some((p) => p?.adBlock?.mode === 'on' || p?.selfBlock?.apps?.length || p?.selfBlock?.domains?.length)) {
      return true;
    }
    return this.store.getAllNetworkAppDefs().some((a) => {
      const st = this.store.data.networkAppStates[a.id];
      return st && (st.blockRun || st.blockDownload || (Array.isArray(st.blockedFeatures) && st.blockedFeatures.length > 0));
    });
  }

  evaluateDomain(qDomain, rawClientIp) {
    const clientIp = this._normalizeClientIp(rawClientIp);
    const dev = this.ipToDevice.get(clientIp) || { mac: '', displayName: clientIp, blocked: false };

    // 0. Friendly Local Portal Domain (my.shbakh / shbakh.lan -> live localIp)
    if (LOCAL_PORTAL_DOMAINS.has(qDomain)) {
      this.localIp = getLocalLanIp();
      return { blocked: false, redirectIp: this.localIp, clientIp, deviceName: dev.displayName };
    }

    if (!this.store.data.dnsGuard.enabled) return { blocked: false };

    const memberProf = this.store.data.memberProfiles ? this.store.data.memberProfiles[clientIp] : null;
    if (memberProf && memberProf.stats) {
      memberProf.stats.totalQueries = (memberProf.stats.totalQueries || 0) + 1;
      this.memberStatsDirty = true;
    }

    // 1. Standard RFC 8484 opt-out canary (use-application-dns.net) + full DoH canary block when active rules exist
    if (qDomain === 'use-application-dns.net') {
      return { blocked: true, nxdomain: true, silent: true, clientIp, deviceName: dev.displayName };
    }
    if (this.store.data.dnsGuard.blockDohBypass !== false && this.hasActiveFilteringRules()) {
      for (const canary of DOH_BYPASS_CANARIES) {
        if (domainMatches(qDomain, canary)) {
          return { blocked: true, nxdomain: true, silent: true, clientIp, deviceName: dev.displayName };
        }
      }
    }

    // 2. Full Device Block OR Network Freeze
    const freeze = this.store.data.networkFreeze;
    const isFrozen = freeze?.active && clientIp !== this.localIp && dev.mac !== 'D8:5E:D3:79:25:22' &&
      (!Array.isArray(freeze.frozenMacs) || freeze.frozenMacs.length === 0 || freeze.frozenMacs.includes(dev.mac));
    if (dev.blocked || isFrozen) {
      return {
        blocked: true,
        reason: isFrozen ? 'تجميد فوري للشبكة' : 'حظر الجهاز بالكامل',
        ruleType: 'device',
        clientIp,
        deviceName: dev.displayName
      };
    }

    // 3. Domain Rules (+ Related Domains!)
    for (const rule of this.store.data.domainRules) {
      if (!rule.enabled) continue;
      const allTargets = [rule.domain, ...(Array.isArray(rule.relatedDomains) ? rule.relatedDomains : [])];
      if (allTargets.some((t) => domainMatches(qDomain, t))) {
        const inList = this._deviceMatchesList(clientIp, dev.mac, rule.devices);
        const shouldBlock =
          rule.mode === 'all' ||
          (rule.mode === 'except' && !inList) ||
          (rule.mode === 'only' && inList);

        if (shouldBlock) {
          rule.hits = (rule.hits || 0) + 1;
          return {
            blocked: true,
            reason: `حظر موقع: ${rule.domain}`,
            ruleType: 'domain',
            ruleMode: rule.mode || 'all',
            ruleDevices: rule.devices || [],
            clientIp,
            deviceName: dev.displayName
          };
        }
      }
    }

    // 4. Network Apps (Full Run Block, Download Block, Wildcard Shards, AND Granular Sub-Features!)
    for (const app of this.store.getAllNetworkAppDefs()) {
      const st = this.store.data.networkAppStates[app.id];
      const activeSubIds = Array.isArray(st?.blockedFeatures) ? st.blockedFeatures : [];
      if (!st || (!st.blockRun && !st.blockDownload && activeSubIds.length === 0)) continue;

      const inList = this._deviceMatchesList(clientIp, dev.mac, st.devices);
      const appliesToDevice =
        (st.mode || 'all') === 'all' ||
        (st.mode === 'except' && !inList) ||
        (st.mode === 'only' && inList);

      if (!appliesToDevice) continue;

      if (st.blockRun) {
        const matchedRun =
          (app.runDomains || []).some((d) => domainMatches(qDomain, d)) ||
          (app.downloadDomains || []).some((d) => domainMatches(qDomain, d)) ||
          (app.wildcards || []).some((w) => wildcardMatches(qDomain, w));
        if (matchedRun) {
          st.hits = (st.hits || 0) + 1;
          return {
            blocked: true,
            reason: `${app.name} (حظر شامل)`,
            ruleType: 'app-run',
            ruleMode: st.mode || 'all',
            ruleDevices: st.devices || [],
            clientIp,
            deviceName: dev.displayName
          };
        }
      }

      if (st.blockDownload && (app.downloadDomains || []).some((d) => domainMatches(qDomain, d))) {
        st.hits = (st.hits || 0) + 1;
        return {
          blocked: true,
          reason: `${app.name} (منع تحميل وتحديث)`,
          ruleType: 'app-download',
          ruleMode: st.mode || 'all',
          ruleDevices: st.devices || [],
          clientIp,
          deviceName: dev.displayName
        };
      }

      if (activeSubIds.length > 0 && Array.isArray(app.subFeatures)) {
        for (const sf of app.subFeatures) {
          if (!activeSubIds.includes(sf.id)) continue;
          const matchedSub =
            (sf.domains || []).some((d) => domainMatches(qDomain, d)) ||
            (sf.wildcards || []).some((w) => wildcardMatches(qDomain, w));
          if (matchedSub) {
            st.hits = (st.hits || 0) + 1;
            if (sf.cnameVip) {
              return {
                blocked: false,
                redirectIp: sf.cnameVip,
                reason: `${app.name} (${sf.label})`,
                clientIp,
                deviceName: dev.displayName
              };
            }
            return {
              blocked: true,
              reason: `${app.name} — ${sf.label}`,
              ruleType: 'app-subfeature',
              ruleMode: st.mode || 'all',
              ruleDevices: st.devices || [],
              clientIp,
              deviceName: dev.displayName
            };
          }
        }
      }
    }

    // 5. Personal /me Self-Control Rules (per-IP voluntary focus blocks & safe browsing)
    if (memberProf && this.store.data.memberPortal?.enabled !== false) {
      const sb = memberProf.selfBlock || {};
      if (sb.timerEndsAt && Date.now() >= sb.timerEndsAt) {
        sb.timerEndsAt = null;
        sb.timerLabel = '';
        sb.apps = [];
        this.memberStatsDirty = true;
      }
      if (this.store.data.memberPortal?.allowSelfAppBlock !== false) {
        if (Array.isArray(sb.domains) && sb.domains.some((d) => domainMatches(qDomain, d))) {
          return {
            blocked: true,
            reason: `حظر شخصي على جهازي: ${qDomain}`,
            ruleType: 'self-domain',
            ruleMode: 'only',
            ruleDevices: [clientIp],
            clientIp,
            deviceName: memberProf.customName || dev.displayName
          };
        }
        const selfApps = Array.isArray(sb.apps) ? sb.apps : [];
        const selfSubs = sb.subFeatures || {};
        if (selfApps.length > 0 || Object.keys(selfSubs).length > 0) {
          for (const app of this.store.getAllNetworkAppDefs()) {
            if (selfApps.includes(app.id)) {
              const matched =
                (app.runDomains || []).some((d) => domainMatches(qDomain, d)) ||
                (app.downloadDomains || []).some((d) => domainMatches(qDomain, d)) ||
                (app.wildcards || []).some((w) => wildcardMatches(qDomain, w));
              if (matched) {
                return {
                  blocked: true,
                  reason: `${app.name} (حظر تركيز شخصي)`,
                  ruleType: 'self-app',
                  ruleMode: 'only',
                  ruleDevices: [clientIp],
                  clientIp,
                  deviceName: memberProf.customName || dev.displayName
                };
              }
            }
            const appSubIds = Array.isArray(selfSubs[app.id]) ? selfSubs[app.id] : [];
            if (appSubIds.length > 0 && Array.isArray(app.subFeatures)) {
              for (const sf of app.subFeatures) {
                if (!appSubIds.includes(sf.id)) continue;
                const matchedSub =
                  (sf.domains || []).some((d) => domainMatches(qDomain, d)) ||
                  (sf.wildcards || []).some((w) => wildcardMatches(qDomain, w));
                if (matchedSub) {
                  if (sf.cnameVip) return { blocked: false, redirectIp: sf.cnameVip, clientIp, deviceName: dev.displayName };
                  return {
                    blocked: true,
                    reason: `${app.name} — ${sf.label} (شخصي)`,
                    ruleType: 'app-subfeature',
                    clientIp,
                    deviceName: memberProf.customName || dev.displayName
                  };
                }
              }
            }
          }
        }
      }
      if (sb.safeSearch) {
        if (GOOGLE_SEARCH_DOMAINS.has(qDomain)) return { blocked: false, redirectIp: '216.239.38.120', clientIp, deviceName: dev.displayName };
        if (qDomain === 'www.bing.com' || qDomain === 'bing.com') return { blocked: false, redirectIp: '204.79.197.220', clientIp, deviceName: dev.displayName };
      }
      if (sb.youtubeRestricted && YOUTUBE_RESTRICT_DOMAINS.has(qDomain)) {
        return { blocked: false, redirectIp: '216.239.38.120', clientIp, deviceName: dev.displayName };
      }
    }

    // 6. Global Forced SafeSearch & YouTube Restricted VIPs
    if (this.store.data.dnsGuard.forceSafeSearch) {
      if (GOOGLE_SEARCH_DOMAINS.has(qDomain)) {
        return { blocked: false, redirectIp: '216.239.38.120', clientIp, deviceName: dev.displayName };
      }
      if (qDomain === 'www.bing.com' || qDomain === 'bing.com') {
        return { blocked: false, redirectIp: '204.79.197.220', clientIp, deviceName: dev.displayName };
      }
    }
    if (this.store.data.dnsGuard.youtubeRestricted && YOUTUBE_RESTRICT_DOMAINS.has(qDomain)) {
      return { blocked: false, redirectIp: '216.239.38.120', clientIp, deviceName: dev.displayName };
    }

    // 7. Multi-Engine Network AdBlocker (Global + Per-Device /me Preferences)
    if (this.adBlocker) {
      const adRes = this.adBlocker.evaluate(qDomain, clientIp, dev.mac, memberProf);
      if (adRes.blocked) {
        if (memberProf && memberProf.stats) {
          memberProf.stats.adsBlocked = (memberProf.stats.adsBlocked || 0) + 1;
          memberProf.stats.recentEvents = [
            { time: Date.now(), domain: qDomain, reason: adRes.label, isAd: true },
            ...(memberProf.stats.recentEvents || [])
          ].slice(0, 25);
          this.memberStatsDirty = true;
        }
        return {
          blocked: true,
          nxdomain: !!adRes.nxdomain,
          reason: adRes.label,
          ruleType: 'adblock',
          clientIp,
          deviceName: memberProf?.customName || dev.displayName
        };
      }
    }

    return { blocked: false, clientIp, deviceName: dev.displayName };
  }

  syncWindowsHostsFile() {
    try {
      const localIp = this.localIp;
      const localMac = 'D8:5E:D3:79:25:22';
      const pcBlocks = new Set();
      const pcRedirects = new Map();

      // Always register local friendly portal hostnames (my.shbakh, shbakh.local, etc.) on the PC using 127.0.0.1 so they never break if LAN IP changes
      if (this.store.data.memberPortal?.enabled !== false) {
        for (const pDom of LOCAL_PORTAL_DOMAINS) {
          pcRedirects.set(pDom, '127.0.0.1');
        }
      }

      if (this.store.data.dnsGuard.enabled && this.store.data.dnsGuard.syncLocalHosts !== false) {
        const appliesToPc = (mode = 'all', devices = []) => {
          const inList = this._deviceMatchesList(localIp, localMac, devices);
          return mode === 'all' || (mode === 'except' && !inList) || (mode === 'only' && inList);
        };

        for (const r of this.store.data.domainRules) {
          if (r.enabled && appliesToPc(r.mode, r.devices)) {
            for (const item of [r.domain, ...(r.relatedDomains || [])]) {
              const d = item.replace(/^www\./, '');
              pcBlocks.add(d);
              pcBlocks.add('www.' + d);
            }
          }
        }

        for (const app of this.store.getAllNetworkAppDefs()) {
          const st = this.store.data.networkAppStates[app.id];
          const subs = Array.isArray(st?.blockedFeatures) ? st.blockedFeatures : [];
          if (!st || (!st.blockRun && !st.blockDownload && !subs.length)) continue;
          if (!appliesToPc(st.mode || 'all', st.devices)) continue;
          const doms = [
            ...(st.blockRun ? [...(app.runDomains || []), ...(app.downloadDomains || [])] : []),
            ...(st.blockDownload ? (app.downloadDomains || []) : [])
          ];
          for (const sf of app.subFeatures || []) {
            if (subs.includes(sf.id)) {
              if (sf.cnameVip) {
                for (const d of sf.domains || []) pcRedirects.set(d, sf.cnameVip);
              } else {
                doms.push(...(sf.domains || []));
              }
            }
          }
          for (const raw of doms) {
            const d = raw.replace(/^\*\./, '');
            if (d.includes('*')) continue;
            pcBlocks.add(d);
            if (!d.startsWith('www.')) pcBlocks.add('www.' + d);
          }
        }

        if (this.store.data.dnsGuard.forceSafeSearch) {
          for (const g of GOOGLE_SEARCH_DOMAINS) pcRedirects.set(g, '216.239.38.120');
          pcRedirects.set('www.bing.com', '204.79.197.220');
        }
        if (this.store.data.dnsGuard.youtubeRestricted) {
          for (const y of YOUTUBE_RESTRICT_DOMAINS) pcRedirects.set(y, '216.239.38.120');
        }
      }

      const rawHosts = fs.existsSync(HOSTS_PATH) ? fs.readFileSync(HOSTS_PATH, 'utf8') : '';
      const stripped = rawHosts.replace(new RegExp(`${HOSTS_START}[\\s\\S]*?${HOSTS_END}\\r?\\n?`, 'g'), '').trimEnd();

      let nextContent = stripped + '\r\n';
      if (pcBlocks.size > 0 || pcRedirects.size > 0) {
        const blockLines = [...pcBlocks].map((d) => `0.0.0.0 ${d}\r\n:: ${d}`);
        const redirLines = [...pcRedirects.entries()].map(([d, vip]) => `${vip} ${d}`);
        nextContent += `\r\n${HOSTS_START}\r\n${[...blockLines, ...redirLines].join('\r\n')}\r\n${HOSTS_END}\r\n`;
      }

      fs.writeFileSync(HOSTS_PATH, nextContent, 'utf8');
      exec('ipconfig /flushdns', { windowsHide: true }, () => {});
      this.hostsSynced = true;
      return { ok: true, count: pcBlocks.size + pcRedirects.size };
    } catch (err) {
      this.hostsSynced = false;
      return { ok: false, error: err.message };
    }
  }

  async _forwardUpstream(queryBuf) {
    const adUpstream = this.adBlocker ? this.adBlocker.getUpstreamResolvers() : null;
    const primary = this.store.data.dnsGuard.familySafeMode
      ? '1.1.1.3'
      : adUpstream
        ? adUpstream.primary
        : (this.store.data.dnsGuard.upstreamPrimary || '84.235.6.55');
    const secondary = this.store.data.dnsGuard.familySafeMode
      ? '1.0.0.3'
      : adUpstream
        ? adUpstream.secondary
        : (this.store.data.dnsGuard.upstreamSecondary || '84.235.57.230');

    const tryHost = (host, timeoutMs = 850) =>
      new Promise((resolve, reject) => {
        const sock = dgram.createSocket('udp4');
        const timer = setTimeout(() => {
          sock.close();
          reject(new Error('DNS timeout'));
        }, timeoutMs);
        sock.once('message', (msg) => {
          clearTimeout(timer);
          sock.close();
          resolve(msg);
        });
        sock.once('error', (err) => {
          clearTimeout(timer);
          sock.close();
          reject(err);
        });
        sock.send(queryBuf, 53, host);
      });

    try {
      return await tryHost(primary, 850);
    } catch {
      return await tryHost(secondary, 1500);
    }
  }

  async handleDnsPacket(queryBuf, clientIp) {
    this.totalQueries += 1;
    const parsed = parseDnsQuestion(queryBuf);
    if (!parsed || !parsed.domain) {
      return this._forwardUpstream(queryBuf);
    }

    const normIp = this._normalizeClientIp(clientIp);
    const act = this.deviceActivity.get(normIp) || { queries: 0, blocked: 0, lastDomain: '', lastSeen: 0 };
    act.queries += 1;
    act.lastDomain = parsed.domain;
    act.lastSeen = Date.now();
    this.deviceActivity.set(normIp, act);

    const decision = this.evaluateDomain(parsed.domain, clientIp);
    if (decision.redirectIp) {
      return buildIpResponse(parsed, decision.redirectIp, false);
    }
    if (decision.blocked) {
      act.blocked += 1;
      if (!decision.silent) {
        this.totalBlocked += 1;
        if (decision.ruleType !== 'adblock') {
          const mp = this.store.data.memberProfiles?.[decision.clientIp];
          if (mp && mp.stats) {
            mp.stats.rulesBlocked = (mp.stats.rulesBlocked || 0) + 1;
            mp.stats.recentEvents = [
              { time: Date.now(), domain: parsed.domain, reason: decision.reason, isAd: false },
              ...(mp.stats.recentEvents || [])
            ].slice(0, 25);
            this.memberStatsDirty = true;
          }
        }
        const ev = {
          id: Date.now() + '-' + Math.random().toString(36).slice(2, 6),
          time: Date.now(),
          domain: parsed.domain,
          clientIp: decision.clientIp,
          deviceName: decision.deviceName,
          reason: decision.reason,
          ruleType: decision.ruleType,
          ruleMode: decision.ruleMode || 'all',
          ruleDevices: decision.ruleDevices || []
        };
        this.recentBlocks.unshift(ev);
        if (this.recentBlocks.length > 100) this.recentBlocks.length = 100;
        if (this.onBlockEvent) this.onBlockEvent(ev);
      }
      return buildIpResponse(parsed, '0.0.0.0', !!decision.nxdomain);
    }

    // Keep HTTPS/SVCB and IPv6 AAAA untouched on allowed domains so gaming, phones, and HTTP/3 run at full native speed!
    const dg = this.store.data.dnsGuard || {};

    const cacheKey = `${parsed.domain}:${parsed.qtype}:${dg.familySafeMode ? 1 : 0}`;
    const now = Date.now();
    const cached = this.cache.get(cacheKey);
    if (cached && cached.expires > now) {
      if (now > cached.staleAt && !cached.refreshing) {
        cached.refreshing = true;
        this._forwardUpstream(queryBuf).then((freshResp) => {
          if (freshResp && freshResp.length > 12) {
            this.cache.set(cacheKey, {
              buf: freshResp,
              staleAt: Date.now() + 30000,
              expires: Date.now() + 180000,
              refreshing: false
            });
          } else {
            cached.refreshing = false;
          }
        }).catch(() => { cached.refreshing = false; });
      }
      const clone = Buffer.from(cached.buf);
      clone.writeUInt16BE(parsed.id, 0);
      return clone;
    }

    const upstreamResp = await this._forwardUpstream(queryBuf);
    if (upstreamResp && upstreamResp.length > 12) {
      this.cache.set(cacheKey, {
        buf: upstreamResp,
        staleAt: now + 30000,
        expires: now + 180000,
        refreshing: false
      });
      if (this.cache.size > 4000) {
        const firstKey = this.cache.keys().next().value;
        this.cache.delete(firstKey);
      }
    }
    return upstreamResp;
  }

  _startMdnsResponder() {
    if (this.mdnsServer) return;
    try {
      const mdns = dgram.createSocket({ type: 'udp4', reuseAddr: true });
      mdns.on('error', () => {});
      mdns.on('message', (msg, rinfo) => {
        try {
          if (!msg || msg.length < 17) return;
          const flags = msg.readUInt16BE(2);
          if ((flags & 0x8000) !== 0) return; // ignore responses
          const parsed = parseDnsQuestion(msg);
          if (!parsed || !parsed.domain) return;
          if (parsed.domain === 'shbakh.local' || parsed.domain === 'my.shbakh.local') {
            if (parsed.qtype === 1 || parsed.qtype === 255) {
              const octs = this.localIp.split('.').map((x) => parseInt(x, 10) & 0xff);
              const hdr = Buffer.alloc(12);
              hdr.writeUInt16BE(parsed.id, 0);
              hdr.writeUInt16BE(0x8400, 2); // QR=1, AA=1
              hdr.writeUInt16BE(0, 4);
              hdr.writeUInt16BE(1, 6);
              const nameLabels = parsed.domain.split('.').map((lbl) => {
                const b = Buffer.from(lbl, 'utf8');
                return Buffer.concat([Buffer.from([b.length]), b]);
              });
              const qname = Buffer.concat([...nameLabels, Buffer.from([0])]);
              const rmeta = Buffer.alloc(10);
              rmeta.writeUInt16BE(1, 0); // A
              rmeta.writeUInt16BE(0x8001, 2); // IN + cache-flush
              rmeta.writeUInt32BE(120, 4); // TTL 120s
              rmeta.writeUInt16BE(4, 8);
              const pkt = Buffer.concat([hdr, qname, rmeta, Buffer.from(octs)]);
              mdns.send(pkt, 5353, '224.0.0.251');
              if (rinfo?.port && rinfo?.address) {
                mdns.send(pkt, rinfo.port, rinfo.address);
              }
            }
          }
        } catch {}
      });
      mdns.bind(5353, '0.0.0.0', () => {
        try { mdns.addMembership('224.0.0.251', this.localIp); } catch {
          try { mdns.addMembership('224.0.0.251'); } catch {}
        }
      });
      this.mdnsServer = mdns;
    } catch {}
  }

  async start() {
    this.localIp = getLocalLanIp();
    this.syncWindowsHostsFile();
    const port = this.store.data.dnsGuard.port || 53;
    await this.ensureInboundFirewallRules(port);
    this._startMdnsResponder();
    if (this.running) return { running: true, localIp: this.localIp };

    return new Promise((resolve) => {
      const udp = dgram.createSocket('udp4');
      udp.once('error', (err) => {
        this.running = false;
        this.bindError = err.code === 'EACCES'
          ? 'يلزم تشغيل البرنامج بصلاحية المسؤول (Administrator) لتفعيل خادم DNS على المنفذ 53'
          : `تعذر فتح المنفذ 53 (${err.code || err.message})`;
        try { udp.close(); } catch {}
        resolve({ running: false, error: this.bindError, localIp: this.localIp });
      });

      udp.on('message', async (msg, rinfo) => {
        try {
          const resp = await this.handleDnsPacket(msg, rinfo.address);
          if (resp) udp.send(resp, rinfo.port, rinfo.address);
        } catch {}
      });

      udp.bind(port, '0.0.0.0', () => {
        this.udpServer = udp;
        this.running = true;
        this.bindError = null;

        const tcp = net.createServer((socket) => {
          let acc = Buffer.alloc(0);
          socket.on('data', async (chunk) => {
            acc = Buffer.concat([acc, chunk]);
            if (acc.length >= 2) {
              const len = acc.readUInt16BE(0);
              if (acc.length >= 2 + len) {
                const q = acc.slice(2, 2 + len);
                acc = acc.slice(2 + len);
                try {
                  const resp = await this.handleDnsPacket(q, socket.remoteAddress || '');
                  if (resp) {
                    const hdr = Buffer.alloc(2);
                    hdr.writeUInt16BE(resp.length, 0);
                    socket.write(Buffer.concat([hdr, resp]));
                  }
                } catch {}
              }
            }
          });
          socket.on('error', () => {});
        });
        tcp.on('error', () => {});
        tcp.listen(port, '0.0.0.0');
        this.tcpServer = tcp;

        // Also listen on IPv6 UDP port 53 so local/LAN IPv6 DNS queries resolve my.shbakh too
        try {
          const udp6 = dgram.createSocket({ type: 'udp6', ipv6Only: true });
          udp6.on('error', () => {});
          udp6.on('message', async (msg, rinfo) => {
            try {
              const resp = await this.handleDnsPacket(msg, rinfo.address);
              if (resp) udp6.send(resp, rinfo.port, rinfo.address);
            } catch {}
          });
          udp6.bind(port, '::');
          this.udp6Server = udp6;
        } catch {}

        resolve({ running: true, localIp: this.localIp, port });
      });
    });
  }

  clearLogs() {
    this.recentBlocks = [];
    this.totalBlocked = 0;
  }

  getStatus() {
    const topDevices = [...this.deviceActivity.entries()]
      .map(([ip, stat]) => ({
        ip,
        name: this.ipToDevice.get(ip)?.displayName || ip,
        ...stat
      }))
      .sort((a, b) => b.blocked - a.blocked || b.queries - a.queries)
      .slice(0, 8);

    return {
      running: this.running,
      firewallInboundOpen: this.firewallInboundOpen,
      hostsSynced: this.hostsSynced,
      enabled: this.store.data.dnsGuard.enabled,
      bindError: this.bindError,
      localIp: this.localIp,
      port: this.store.data.dnsGuard.port || 53,
      upstreamPrimary: this.store.data.dnsGuard.upstreamPrimary,
      upstreamSecondary: this.store.data.dnsGuard.upstreamSecondary,
      familySafeMode: !!this.store.data.dnsGuard.familySafeMode,
      forceSafeSearch: !!this.store.data.dnsGuard.forceSafeSearch,
      youtubeRestricted: !!this.store.data.dnsGuard.youtubeRestricted,
      ipv6Shield: this.store.data.dnsGuard.ipv6Shield !== false,
      quicBlock: this.store.data.dnsGuard.quicBlock !== false,
      apnIpv4Lock: this.store.data.dnsGuard.apnIpv4Lock !== false,
      restoreDnsOnExit: this.store.data.dnsGuard.restoreDnsOnExit !== false,
      totalQueries: this.totalQueries,
      totalBlocked: this.totalBlocked,
      topDevices,
      recentBlocks: this.recentBlocks.slice(0, 35)
    };
  }
}

module.exports = { DnsSinkhole, getLocalLanIp };
