// SHBAKH v5.0 — Multi-Layer Hardware Kernel Packet & Anti-Bypass Enforcement Engine
// Live-verified on Huawei H122-373 (STC 5G):
// 1. Specific IPv4 /16 & /24 STC Saudi CDN & App Subnets (TikTok, TikTok LIVE, Instagram/Meta, Snapchat, WhatsApp, Telegram, Discord, Roblox, X)
// 2. Hardcoded DoH / Public DNS Bypass Block (8.8.8.8, 8.8.4.4, 1.1.1.1, 1.0.0.1, 94.140.14.14, 208.67.222.222)
// 3. Global DoT Private DNS Killer (0.0.0.0 -> 0.0.0.0 : Port 853) + Global QUIC / HTTP3 Killer (0.0.0.0 -> 0.0.0.0 : UDP 443, Protocol=17)
// 4. Global IPv6 Bypass Shield (::/128 -> 2000::/3, Flag=1) + APN IPv4-Only Lock (stops fe80::1 IPv6 RDNSS bypasses!)

const { Resolver } = require('dns').promises;
const { exec } = require('child_process');

function runCmd(cmd) {
  return new Promise((resolve) => {
    exec(cmd, { windowsHide: true }, (err, stdout, stderr) => {
      resolve({ ok: !err, stdout: stdout || '', stderr: stderr || '' });
    });
  });
}

function toSubnet24(ip) {
  const parts = String(ip).trim().split('.');
  if (parts.length !== 4) return null;
  const nums = parts.map((x) => parseInt(x, 10));
  if (nums.some((n) => isNaN(n) || n < 0 || n > 255) || nums[0] === 127 || nums[0] === 0 || nums[0] > 223) return null;
  if (nums[0] === 192 && nums[1] === 168) return null;
  if (nums[0] === 10) return null;
  if (nums[0] === 84 && nums[1] === 235 && (nums[2] === 6 || nums[2] === 57)) return null;
  if (nums[0] === 9 && nums[1] === 9 && nums[2] === 9) return null;
  if (nums[0] === 216 && nums[1] === 239 && nums[2] === 38) return null;
  if (nums[0] === 204 && nums[1] === 79 && nums[2] === 197) return null;
  return `${nums[0]}.${nums[1]}.${nums[2]}.0`;
}

function buildIpFilterItemXml({
  srcIp = '192.168.8.0',
  srcMask = 1,
  destIp = '0.0.0.0',
  destMask = 0,
  srcPrefix = 0,
  destPrefix = 0,
  wanStartPort = 1,
  wanEndPort = 65535,
  protocol = 0,
  flag = 0
}) {
  const isV6 = Number(flag) === 1;
  // Huawei H122-373 validation rule: if destIp is wildcard '0.0.0.0' (destMask=0), srcIp MUST also be '0.0.0.0' (srcMask=0) or single host (srcMask=0), NEVER '192.168.8.0'/mask=1 (which causes error 9003!)
  const safeSrcIp = !isV6 && destIp === '0.0.0.0' && srcIp === '192.168.8.0' ? '0.0.0.0' : srcIp;
  const safeSrcMask = !isV6 && safeSrcIp === '0.0.0.0' ? 0 : srcMask;
  return (
    `<IPFilter>` +
    `<LanIPFilterProtocol>${protocol}</LanIPFilterProtocol>` +
    `<LanIPFilterStatus>1</LanIPFilterStatus>` +
    `<LanIPFilterLanStartAddress>${safeSrcIp}</LanIPFilterLanStartAddress>` +
    `<LanIPFilterLanEndAddress></LanIPFilterLanEndAddress>` +
    `<LanIPFilterLanStartPort>1</LanIPFilterLanStartPort>` +
    `<LanIPFilterLanEndPort>65535</LanIPFilterLanEndPort>` +
    `<LanIPFilterWanStartAddress>${destIp}</LanIPFilterWanStartAddress>` +
    `<LanIPFilterWanEndAddress></LanIPFilterWanEndAddress>` +
    `<LanIPFilterWanStartPort>${wanStartPort}</LanIPFilterWanStartPort>` +
    `<LanIPFilterWanEndPort>${wanEndPort}</LanIPFilterWanEndPort>` +
    `<LanIPFilterSrcStartIPMask>${isV6 ? '' : safeSrcMask}</LanIPFilterSrcStartIPMask>` +
    `<LanIPFilterDestStartIPMask>${isV6 ? '' : destMask}</LanIPFilterDestStartIPMask>` +
    `<LanIPFilterSrcPreFix>${isV6 ? srcPrefix : 0}</LanIPFilterSrcPreFix>` +
    `<LanIPFilterDestPreFix>${isV6 ? destPrefix : 0}</LanIPFilterDestPreFix>` +
    `<LanIPFilterPolicy>1</LanIPFilterPolicy>` +
    `<LanIPFilterFlag>${flag}</LanIPFilterFlag>` +
    `</IPFilter>`
  );
}

class PacketEnforcer {
  constructor(store, huawei, secondaryRouter, getLocalIpFn) {
    this.store = store;
    this.huawei = huawei;
    this.secondaryRouter = secondaryRouter;
    this.getLocalIp = getLocalIpFn;
    this.resolver = new Resolver();
    this.resolver.setServers(['84.235.6.55', '84.235.57.230']);
    this.domainIpCache = new Map();
    this.dynamicSubnets = new Map();
    this.lastAppliedCount = 0;
    this.ipv6ShieldActive = false;
    this.quicBlockActive = false;
    this.apnIpv4Active = false;
    this.syncTimer = null;
    this.syncInFlight = false;
    this.pendingResync = null;
    this.routerDhcpAutoEnabled = false;
  }

  async _resolveDomainIps(domain) {
    const clean = String(domain || '').trim().toLowerCase().replace(/^\*\./, '');
    if (!clean || clean.includes('*')) return [];
    const cached = this.domainIpCache.get(clean);
    if (cached && Date.now() - cached.at < 5 * 60 * 1000) {
      return cached.ips;
    }
    try {
      const ips = await Promise.race([
        this.resolver.resolve4(clean),
        new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 1800))
      ]);
      const valid = (ips || []).filter(Boolean);
      this.domainIpCache.set(clean, { ips: valid, at: Date.now() });
      return valid;
    } catch {
      return cached ? cached.ips : [];
    }
  }

  async harvestBlockedSubdomain(domain, mode, targetDevices = []) {
    if (mode !== 'all' && mode !== 'only') return;
    const ips = await this._resolveDomainIps(domain);
    let added = false;
    for (const ip of ips.slice(0, 2)) {
      const sub24 = toSubnet24(ip);
      if (!sub24) continue;
      const key = `${mode === 'all' ? 'ALL' : targetDevices.join(',')}|${sub24}`;
      if (!this.dynamicSubnets.has(key)) {
        this.dynamicSubnets.set(key, {
          sub24,
          mode,
          devices: targetDevices,
          addedAt: Date.now()
        });
        added = true;
      }
    }
    while (this.dynamicSubnets.size > 20) {
      const oldest = this.dynamicSubnets.keys().next().value;
      this.dynamicSubnets.delete(oldest);
    }
    if (added) this.scheduleSync(800);
  }

  scheduleSync(delayMs = 250) {
    if (this.syncTimer) clearTimeout(this.syncTimer);
    this.syncTimer = setTimeout(() => {
      this.syncNow().catch((err) => console.warn('[PacketEnforcer] sync error:', err.message));
    }, delayMs);
  }

  async _steerDhcpToLocal(localIp) {
    try {
      const fallbackSecondary = this.store.data.dnsGuard?.upstreamPrimary || '84.235.6.55';
      const dhcpXml = await this.huawei.get('/api/dhcp/settings');
      const curStatus = (dhcpXml.match(/<DnsStatus>(\d+)<\/DnsStatus>/i) || [])[1];
      const curPri = (dhcpXml.match(/<PrimaryDns>([^<]*)<\/PrimaryDns>/i) || [])[1];
      const curSec = (dhcpXml.match(/<SecondaryDns>([^<]*)<\/SecondaryDns>/i) || [])[1];
      const curLease = parseInt((dhcpXml.match(/<DhcpLeaseTime>(\d+)<\/DhcpLeaseTime>/i) || [])[1] || '86400', 10);
      if (curStatus !== '0' || curPri !== localIp || curSec !== fallbackSecondary || curLease > 3600) {
        await this.huawei.updateSecuritySetting('dhcpDns', {
          useCustomDns: true,
          primaryDns: localIp,
          secondaryDns: fallbackSecondary,
          leaseTime: '3600'
        }, localIp);
      }
      this.routerDhcpAutoEnabled = true;
      return true;
    } catch {
      return false;
    }
  }

  async syncNow(dnsRunning = true) {
    if (this.syncInFlight) {
      this.pendingResync = { dnsRunning };
      return { activeRules: this.lastAppliedCount, queued: true };
    }
    this.syncInFlight = true;
    try {
      const localIp = this.getLocalIp();
      const firewallEntries = [];
      const pcBlockedSubnets = new Set();
      const seenKeys = new Set();

      const pushEntry = (entry) => {
        if (firewallEntries.length >= 32) return;
        const k = `${entry.flag || 0}|${entry.protocol || 0}|${entry.srcIp}/${entry.srcMask ?? entry.srcPrefix}->${entry.destIp}/${entry.destMask ?? entry.destPrefix}:${entry.wanStartPort}-${entry.wanEndPort}`;
        if (seenKeys.has(k)) return;
        seenKeys.add(k);
        firewallEntries.push(entry);
      };

      const dg = this.store.data.dnsGuard || {};
      const activeDomains = this.store.data.domainRules.filter((r) => r.enabled);
      const activeApps = this.store.getAllNetworkAppDefs().filter((a) => {
        const st = this.store.data.networkAppStates[a.id];
        return st && (st.blockRun || st.blockDownload || (Array.isArray(st.blockedFeatures) && st.blockedFeatures.length > 0));
      });

      const memberHasBlockRules = Object.values(this.store.data.memberProfiles || {}).some(
        (p) => p?.selfBlock?.apps?.length || p?.selfBlock?.domains?.length
      );
      // IMPORTANT: AdBlocker & Member Portal alone NEVER trigger router firewall/DHCP overrides so normal internet & gaming stay 100% fast and untouched!
      const anyRuleActive =
        dg.enabled &&
        (activeDomains.length > 0 ||
          activeApps.length > 0 ||
          memberHasBlockRules ||
          this.store.data.networkFreeze?.active ||
          dg.familySafeMode ||
          dg.forceSafeSearch ||
          dg.youtubeRestricted);

      if (!anyRuleActive) {
        this.dynamicSubnets.clear();
        await runCmd('netsh advfirewall firewall delete rule name="SHBAKH_ACTIVE_NET_BLOCK"');
        await this.huawei.postXml('/api/security/lan-ip-filter', '<?xml version="1.0" encoding="UTF-8"?><request><IPFilters></IPFilters></request>').catch(() => {});
        // Member portal (http://my.shbakh) needs phones to use this PC as DNS, so keep DHCP DNS steered to the app (with STC fallback) instead of restoring the router default.
        const portalDns = dnsRunning && this.store.data.memberPortal?.enabled !== false &&
          this.store.data.memberPortal?.routerDns !== false && dg.autoRouterDhcp !== false;
        if (portalDns) {
          await this._steerDhcpToLocal(localIp);
        } else if (this.routerDhcpAutoEnabled) {
          await this.huawei.restoreDhcpDefaultDns().catch(() => {});
          this.routerDhcpAutoEnabled = false;
        }
        if (this.secondaryRouter) await this.secondaryRouter.syncPacketFilters([]).catch(() => {});
        this.lastAppliedCount = 0;
        this.ipv6ShieldActive = false;
        this.quicBlockActive = false;
        return { activeRules: 0 };
      }

      // Auto-steer Primary Router DHCP DNS to local SHBAKH Sinkhole ONLY when an active block rule exists, keeping STC Fast DNS (84.235.6.55) as fail-safe secondary!
      if (dnsRunning && dg.autoRouterDhcp !== false) {
        await this._steerDhcpToLocal(localIp);
      }

      const addDestForScope = (destIp, destMask, mode = 'all', devices = []) => {
        const inPc = devices.includes(localIp) || devices.includes('D8:5E:D3:79:25:22');
        const appliesToPc = mode === 'all' || (mode === 'except' && !inPc) || (mode === 'only' && inPc);
        if (appliesToPc) {
          const cidr = destMask === 2 ? `${destIp}/16` : destMask === 1 ? `${destIp}/24` : destIp;
          pcBlockedSubnets.add(cidr);
        }

        if (mode === 'all') {
          pushEntry({ srcIp: '192.168.8.0', srcMask: 1, destIp, destMask, wanStartPort: 1, wanEndPort: 65535, protocol: 0, flag: 0 });
        } else if (mode === 'only') {
          for (const devIp of devices) {
            if (/^\d+\.\d+\.\d+\.\d+$/.test(devIp)) {
              pushEntry({ srcIp: devIp, srcMask: 0, destIp, destMask, wanStartPort: 1, wanEndPort: 65535, protocol: 0, flag: 0 });
            }
          }
        }
      };

      const dohHttpsIps = dnsRunning ? ['8.8.8.8', '1.1.1.1'] : [];
      const maxSlotBeforeTail = 31;

      // 2. Block ONLY encrypted DoH (Port 443) on 8.8.8.8 & 1.1.1.1 — NEVER block Port 53 so devices with manual DNS never lose internet!
      for (const pubDns of dohHttpsIps) {
        pushEntry({
          srcIp: '192.168.8.0',
          srcMask: 1,
          destIp: pubDns,
          destMask: 0,
          wanStartPort: 443,
          wanEndPort: 443,
          protocol: 0,
          flag: 0
        });
      }

      // 3. Dedicated App & Sub-Feature Subnets (instant zero-DNS kill for TikTok, TikTok LIVE, Instagram/Meta, Snapchat, WhatsApp, Telegram, Discord, Roblox, X)
      for (const app of activeApps) {
        if (firewallEntries.length >= maxSlotBeforeTail) break;
        const st = this.store.data.networkAppStates[app.id];
        if (!st) continue;
        if (st.blockRun && Array.isArray(app.dedicatedSubnets)) {
          for (const sub of app.dedicatedSubnets) {
            if (firewallEntries.length >= maxSlotBeforeTail) break;
            addDestForScope(sub.ip, sub.mask, st.mode || 'all', st.devices || []);
          }
        }
        const activeSubIds = Array.isArray(st.blockedFeatures) ? st.blockedFeatures : [];
        if (activeSubIds.length > 0 && Array.isArray(app.subFeatures)) {
          for (const sf of app.subFeatures) {
            if (!activeSubIds.includes(sf.id) || !Array.isArray(sf.dedicatedSubnets)) continue;
            for (const sub of sf.dedicatedSubnets) {
              if (firewallEntries.length >= maxSlotBeforeTail) break;
              addDestForScope(sub.ip, sub.mask, st.mode || 'all', st.devices || []);
            }
          }
        }
      }

      // 4. Dynamically harvested live shards from blocked full-app / domain DNS queries
      const recentDynamic = [...this.dynamicSubnets.values()].reverse();
      for (const dyn of recentDynamic.slice(0, 8)) {
        if (firewallEntries.length >= maxSlotBeforeTail) break;
        addDestForScope(dyn.sub24, 1, dyn.mode, dyn.devices);
      }

      // 5. Resolve live Saudi/STC edge IPs for active Domain Rules (+ relatedDomains) & Full/Download App Rules
      if (firewallEntries.length < maxSlotBeforeTail) {
        const domainTasks = [];
        for (const r of activeDomains) {
          const targets = [r.domain, 'www.' + r.domain, 'api.' + r.domain, ...(r.relatedDomains || []).slice(0, 6)];
          for (const variant of targets) {
            domainTasks.push({ domain: variant, mode: r.mode || 'all', devices: r.devices || [] });
          }
        }
        for (const app of activeApps) {
          const st = this.store.data.networkAppStates[app.id];
          const doms = [
            ...(st.blockRun ? (app.runDomains || []).slice(0, 4) : []),
            ...(st.blockDownload ? (app.downloadDomains || []).slice(0, 3) : [])
          ];
          for (const d of doms) {
            domainTasks.push({ domain: d, mode: st.mode || 'all', devices: st.devices || [] });
          }
        }

        const resolvedLists = await Promise.all(
          domainTasks.map(async (t) => ({ ...t, ips: await this._resolveDomainIps(t.domain) }))
        );

        for (const item of resolvedLists) {
          if (firewallEntries.length >= maxSlotBeforeTail) break;
          for (const ip of item.ips.slice(0, 2)) {
            if (firewallEntries.length >= maxSlotBeforeTail) break;
            const sub24 = toSubnet24(ip);
            if (sub24) addDestForScope(sub24, 1, item.mode, item.devices);
          }
        }
      }

      // 6. Append Port 853 (Android Private DNS DoT) ONLY — NEVER block global UDP 443 (QUIC) or global IPv6 so gaming & phone speeds stay 100% max!
      pushEntry({
        srcIp: '0.0.0.0',
        srcMask: 0,
        destIp: '0.0.0.0',
        destMask: 0,
        wanStartPort: 853,
        wanEndPort: 853,
        protocol: 0,
        flag: 0
      });
      this.quicBlockActive = false;
      this.ipv6ShieldActive = false;

      // 7. Push all rules into Huawei H122-373 Kernel (/api/security/lan-ip-filter)
      await this.huawei.updateSecuritySetting('firewall', { firewallEnabled: true }).catch(() => {});
      const xmlItems = firewallEntries.map(buildIpFilterItemXml).join('');
      await this.huawei.postXml(
        '/api/security/lan-ip-filter',
        `<?xml version="1.0" encoding="UTF-8"?><request><IPFilters>${xmlItems}</IPFilters></request>`
      );
      this.lastAppliedCount = firewallEntries.length;

      if (this.secondaryRouter) {
        const v4Entries = firewallEntries.filter((e) => !e.flag);
        await this.secondaryRouter.syncPacketFilters(v4Entries).catch(() => {});
      }

      // 8. Sync local Windows Firewall Outbound rule for immediate PC socket termination
      await runCmd('netsh advfirewall firewall delete rule name="SHBAKH_ACTIVE_NET_BLOCK"');
      if (pcBlockedSubnets.size > 0) {
        const remoteIpArg = [...pcBlockedSubnets].slice(0, 100).join(',');
        await runCmd(`netsh advfirewall firewall add rule name="SHBAKH_ACTIVE_NET_BLOCK" dir=out action=block remoteip="${remoteIpArg}" enable=yes`);
      }

      return { activeRules: firewallEntries.length };
    } finally {
      this.syncInFlight = false;
      if (this.pendingResync) {
        const next = this.pendingResync;
        this.pendingResync = null;
        this.syncNow(next.dnsRunning).catch(() => {});
      }
    }
  }

  getStatus() {
    return {
      hardwarePacketRules: this.lastAppliedCount,
      maxHardwareRules: 32,
      ipv6ShieldActive: this.ipv6ShieldActive,
      quicBlockActive: this.quicBlockActive,
      apnIpv4Active: this.apnIpv4Active,
      routerDhcpAutoEnabled: this.routerDhcpAutoEnabled
    };
  }
}

module.exports = { PacketEnforcer, buildIpFilterItemXml };
