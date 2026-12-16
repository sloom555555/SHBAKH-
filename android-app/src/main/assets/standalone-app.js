// SHBAKH v5.0 — Standalone Native Android Controller (Direct Router Communication, Zero PC Required, Zero Emojis)

(function () {
  const { icon, hydrateIcons } = window.SHBAKH_ICONS;
  hydrateIcons();

  const native = window.ShbakhNative;
  let seq = 0;
  const pending = new Map();

  window.__onNativeReply = function (reqId, jsonStr) {
    const entry = pending.get(reqId);
    if (!entry) return;
    pending.delete(reqId);
    try {
      const parsed = JSON.parse(jsonStr);
      if (parsed.ok) entry.resolve(parsed);
      else entry.reject(new Error(parsed.error || 'تعذر تنفيذ الطلب على الراوتر'));
    } catch (e) {
      entry.reject(e);
    }
  };

  function callNative(action, payload = {}) {
    return new Promise((resolve, reject) => {
      const id = 'r' + (++seq);
      pending.set(id, { resolve, reject });
      native.callAsync(id, action, JSON.stringify(payload));
      setTimeout(() => {
        if (pending.has(id)) {
          pending.delete(id);
          reject(new Error('انتهت مهلة الاتصال بالراوتر — تأكد من اتصالك بشبكة الواي فاي'));
        }
      }, 16000);
    });
  }

  function getPrefJson(key, fallback) {
    try {
      const raw = native ? native.getPref(key, '') : '';
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }
  function setPrefJson(key, val) {
    if (native) native.setPref(key, JSON.stringify(val));
  }

  function notify(msg, type = 'info') {
    let host = document.getElementById('toast-host');
    if (!host) {
      host = document.createElement('div');
      host.id = 'toast-host';
      document.body.appendChild(host);
    }
    const el = document.createElement('div');
    el.className = `toast-msg ${type}`;
    el.textContent = msg;
    host.appendChild(el);
    setTimeout(() => el.remove(), 3200);
  }

  const BAND_CATALOG = [
    { band: 1, hex: 1n, label: 'Band 1 — 2100 MHz', note: 'التردد الأفضل لحمل الجيل الخامس (+26 dB SINR)' },
    { band: 3, hex: 4n, label: 'Band 3 — 1800 MHz', note: 'يربط الجيل الخامس قرب النافذة' },
    { band: 7, hex: 64n, label: 'Band 7 — 2600 MHz', note: 'تردد سعة إضافي للدمج الرباعي' },
    { band: 8, hex: 128n, label: 'Band 8 — 900 MHz', note: 'تغطية داخلية' },
    { band: 20, hex: 524288n, label: 'Band 20 — 800 MHz', note: 'تغطية بعيدة' },
    { band: 28, hex: 134217728n, label: 'Band 28 — 700 MHz', note: 'لا يحمل 5G في برجك' },
    { band: 40, hex: 549755813888n, label: 'Band 40 — 2300 MHz', note: 'تجنبه: تشويش مرتفع يفصل 5G' },
    { band: 41, hex: 1099511627776n, label: 'Band 41 — 2500 MHz', note: 'تردد TDD إضافي' }
  ];

  // Live-verified STC Saudi subnets for direct standalone router blocking (works with PC completely OFF!)
  const STANDALONE_APPS = [
    {
      id: 'tiktok',
      name: 'TikTok — تيك توك (شامل)',
      icon: 'music',
      domains: ['tiktok.com', 'tiktokv.com', 'tiktokcdn.com', 'byteoversea.com'],
      subnets: [
        { ip: '212.215.137.0', mask: 1 }, { ip: '212.215.138.0', mask: 1 },
        { ip: '161.117.0.0', mask: 2 }, { ip: '47.246.0.0', mask: 2 },
        { ip: '2.20.242.0', mask: 1 }, { ip: '94.97.229.0', mask: 1 },
        { ip: '94.97.233.0', mask: 1 }, { ip: '94.97.239.0', mask: 1 }
      ],
      subLabel: 'حظر البثوث المباشرة فقط (TikTok LIVE)',
      subDomains: ['webcast.tiktok.com', 'webcast.tiktokv.com', 'ttlivecdn.com', 'bytefcdn.com'],
      subSubnets: [
        { ip: '98.98.254.0', mask: 1 }, { ip: '154.93.65.0', mask: 1 },
        { ip: '71.18.87.0', mask: 1 }, { ip: '71.18.215.0', mask: 1 },
        { ip: '71.18.147.0', mask: 1 }, { ip: '143.42.210.0', mask: 1 },
        { ip: '172.234.190.0', mask: 1 }, { ip: '34.149.93.0', mask: 1 },
        { ip: '8.233.134.0', mask: 1 }, { ip: '153.43.93.0', mask: 1 },
        { ip: '157.185.128.0', mask: 1 }, { ip: '138.113.188.0', mask: 1 },
        { ip: '37.19.194.0', mask: 1 }, { ip: '2.20.110.0', mask: 1 }
      ],
      sub2Label: 'حظر الرسائل والخاص فقط (Direct)',
      sub2Domains: ['im-api.tiktok.com', 'im-va.tiktokv.com', 'imapi-16.tiktokv.com', 'frontier16-alisg.tiktokv.com'],
      sub2Subnets: [
        { ip: '130.44.212.0', mask: 1 }, { ip: '94.97.228.0', mask: 1 },
        { ip: '94.97.239.0', mask: 1 }, { ip: '94.97.232.0', mask: 1 },
        { ip: '94.97.229.0', mask: 1 }, { ip: '94.97.233.0', mask: 1 },
        { ip: '87.109.45.0', mask: 1 }, { ip: '23.213.158.0', mask: 1 }
      ]
    },
    {
      id: 'instagram',
      name: 'Instagram — إنستغرام',
      icon: 'camera',
      domains: ['instagram.com', 'cdninstagram.com', 'i.instagram.com'],
      subnets: [
        { ip: '157.240.0.0', mask: 2 }, { ip: '31.13.0.0', mask: 2 },
        { ip: '57.144.0.0', mask: 2 }, { ip: '185.60.216.0', mask: 1 }
      ]
    },
    {
      id: 'snapchat',
      name: 'Snapchat — سناب شات',
      icon: 'message',
      domains: ['snapchat.com', 'gcp.api.snapchat.com', 'aws.api.snapchat.com', 'sc-cdn.net'],
      subnets: [
        { ip: '34.149.46.0', mask: 1 }, { ip: '34.149.130.0', mask: 1 },
        { ip: '35.190.43.0', mask: 1 }, { ip: '35.190.22.0', mask: 1 },
        { ip: '35.241.16.0', mask: 1 }, { ip: '63.33.33.0', mask: 1 },
        { ip: '44.202.21.0', mask: 1 }, { ip: '3.163.250.0', mask: 1 }
      ],
      subLabel: 'حظر منصة الأضواء واكتشف فقط (Spotlight)',
      subSubnets: [{ ip: '3.163.250.0', mask: 1 }]
    },
    {
      id: 'whatsapp',
      name: 'WhatsApp — واتساب',
      icon: 'phone',
      domains: ['whatsapp.com', 'whatsapp.net', 'g.whatsapp.net', 'mmg.whatsapp.net'],
      subnets: [
        { ip: '57.144.121.0', mask: 1 }, { ip: '157.240.196.0', mask: 1 },
        { ip: '31.13.69.0', mask: 1 }
      ]
    },
    {
      id: 'telegram',
      name: 'Telegram — تيليجرام',
      icon: 'send',
      domains: ['telegram.org', 't.me', 'telegram-cdn.org'],
      subnets: [{ ip: '149.154.0.0', mask: 2 }, { ip: '91.108.0.0', mask: 2 }]
    },
    {
      id: 'youtube',
      name: 'YouTube — يوتيوب',
      icon: 'play',
      domains: ['googlevideo.com', 'ytimg.com', 'i.ytimg.com', 'youtu.be'],
      subnets: []
    },
    {
      id: 'twitter',
      name: 'X (Twitter) — إكس',
      icon: 'hash',
      domains: ['x.com', 'twitter.com', 'twimg.com', 'video.twimg.com'],
      subnets: [{ ip: '104.244.42.0', mask: 1 }, { ip: '172.66.0.0', mask: 1 }, { ip: '162.159.140.0', mask: 1 }]
    },
    {
      id: 'facebook',
      name: 'Facebook — فيسبوك',
      icon: 'users',
      domains: ['facebook.com', 'fbcdn.net', 'messenger.com'],
      subnets: [{ ip: '157.240.0.0', mask: 2 }, { ip: '31.13.0.0', mask: 2 }, { ip: '57.144.0.0', mask: 2 }]
    },
    {
      id: 'discord',
      name: 'Discord — ديسكورد',
      icon: 'headphones',
      domains: ['discord.com', 'discordapp.com', 'discord.gg', 'discord.media'],
      subnets: [
        { ip: '162.159.128.0', mask: 1 }, { ip: '162.159.130.0', mask: 1 },
        { ip: '162.159.135.0', mask: 1 }, { ip: '162.159.136.0', mask: 1 }
      ]
    },
    {
      id: 'roblox',
      name: 'Roblox — روبلوكس',
      icon: 'gamepad',
      domains: ['roblox.com', 'apis.roblox.com', 'rbxcdn.com'],
      subnets: [{ ip: '128.116.0.0', mask: 2 }]
    },
    {
      id: 'netflix',
      name: 'Netflix — نتفليكس',
      icon: 'tv',
      domains: ['netflix.com', 'nflxvideo.net', 'nflxso.net'],
      subnets: [{ ip: '45.57.0.0', mask: 2 }]
    },
    {
      id: 'twitch',
      name: 'Twitch — تويتش',
      icon: 'radio',
      domains: ['twitch.tv', 'ttvnw.net', 'jtvnw.net'],
      subnets: [{ ip: '52.223.192.0', mask: 2 }, { ip: '99.181.64.0', mask: 2 }]
    }
  ];

  const cfg = getPrefJson('router_cfg', { host: 'http://192.168.8.1', username: 'admin', password: '' });
  const appRules = getPrefJson('app_rules', {});
  let customDomains = getPrefJson('custom_domains', []);
  const shields = getPrefJson('shields_v2', { ipv6: false, quic: false });
  const devNames = getPrefJson('dev_names', {});
  let freezeState = getPrefJson('freeze_state', { active: false, macs: [] });
  let lockCfg = getPrefJson('app_lock', { enabled: false, hash: '' });

  let devices = [];
  let schedules = [];
  let selectedBands = new Set([1]);
  let qualityScore = 80;
  let audioCtx = null;
  let audioTimer = null;
  let unlockedSession = !lockCfg.enabled || !lockCfg.hash;

  // Theme & Clock
  function setTheme(t) {
    const next = t === 'light' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    document.getElementById('a-theme-ico').innerHTML = icon(next === 'light' ? 'moon' : 'sun', 15);
    if (native) native.setPref('theme', next);
  }
  setTheme((native && native.getPref('theme', 'dark')) || 'dark');
  document.getElementById('a-btn-theme').onclick = () => {
    setTheme(document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark');
  };

  setInterval(() => {
    document.getElementById('a-clock').textContent = new Date().toLocaleTimeString('ar-SA', { hour12: false });
  }, 1000);

  // App Password Lock Screen
  function checkLockGate() {
    const ov = document.getElementById('a-lock-overlay');
    document.getElementById('a-app-lock-chk').checked = !!(lockCfg.enabled && lockCfg.hash);
    if (!unlockedSession && lockCfg.enabled && lockCfg.hash) {
      ov.classList.add('open');
    } else {
      ov.classList.remove('open');
    }
  }
  checkLockGate();

  document.getElementById('a-lock-form').onsubmit = (e) => {
    e.preventDefault();
    const entered = document.getElementById('a-lock-in').value.trim();
    const h = native ? native.sha256Hex(entered) : entered;
    if (h && h === lockCfg.hash) {
      unlockedSession = true;
      document.getElementById('a-lock-in').value = '';
      document.getElementById('a-lock-err').style.display = 'none';
      checkLockGate();
      refreshAll();
    } else {
      document.getElementById('a-lock-err').style.display = 'block';
    }
  };

  document.getElementById('a-btn-lock').onclick = () => {
    if (lockCfg.enabled && lockCfg.hash) {
      unlockedSession = false;
      checkLockGate();
    } else {
      document.querySelector('[data-ap="sys"]').click();
      document.getElementById('a-app-lock-chk').checked = true;
      document.getElementById('a-app-new-pin').focus();
      notify('عيّن رمز قفل للتطبيق أولاً ثم اضغط حفظ', 'info');
    }
  };

  document.getElementById('a-save-app-lock').onclick = () => {
    const wantOn = document.getElementById('a-app-lock-chk').checked;
    const newPin = document.getElementById('a-app-new-pin').value.trim();
    if (wantOn && !newPin && !lockCfg.hash) {
      return notify('أدخل رمزاً سرياً من 4 خانات على الأقل', 'error');
    }
    if (newPin && newPin.length < 4) {
      return notify('يجب ألا يقل الرمز عن 4 خانات', 'error');
    }
    if (newPin) lockCfg.hash = native ? native.sha256Hex(newPin) : newPin;
    lockCfg.enabled = wantOn;
    setPrefJson('app_lock', lockCfg);
    document.getElementById('a-app-new-pin').value = '';
    unlockedSession = true;
    notify(wantOn ? 'تم حفظ وتفعيل قفل التطبيق بنجاح' : 'تم إيقاف قفل التطبيق', 'success');
  };

  // Tabs
  document.querySelectorAll('.a-tab').forEach((t) => {
    t.onclick = () => {
      const id = t.dataset.ap;
      document.querySelectorAll('.a-tab').forEach((b) => b.classList.toggle('active', b === t));
      document.querySelectorAll('.a-page').forEach((p) => p.classList.toggle('active', p.id === `ap-${id}`));
      if (id === 'devs') loadDevicesAndSchedules();
      if (id === 'sys') { loadWifiAndHardware(); loadSms(); }
    };
  });

  document.querySelectorAll('[data-afsub]').forEach((b) => {
    b.onclick = () => {
      const s = b.dataset.afsub;
      document.querySelectorAll('[data-afsub]').forEach((x) => x.classList.toggle('active', x === b));
      document.getElementById('af-apps').style.display = s === 'apps' ? 'flex' : 'none';
      document.getElementById('af-doms').style.display = s === 'doms' ? 'block' : 'none';
      document.getElementById('af-adblock').style.display = s === 'adblock' ? 'block' : 'none';
    };
  });

  document.getElementById('a-save-router-ab').onclick = async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    const prof = document.getElementById('a-ab-profile').value;
    const map = {
      adguard: ['94.140.14.14', '94.140.15.15'],
      adguard_family: ['94.140.14.15', '94.140.15.16'],
      cloudflare_malware: ['1.1.1.2', '1.0.0.2']
    };
    try {
      const dXml = await rGet('/api/dhcp/settings');
      const gw = getTag(dXml, 'DhcpIPAddress') || '192.168.8.1';
      const mask = getTag(dXml, 'DhcpLanNetmask') || '255.255.255.0';
      const st = getTag(dXml, 'DhcpStartIPAddress') || '192.168.8.100';
      const en = getTag(dXml, 'DhcpEndIPAddress') || '192.168.8.200';
      const home = getTag(dXml, 'homeurl') || 'homerouter.cpe';
      const custom = prof !== 'off' && !!map[prof];
      const pDns = custom ? map[prof][0] : gw;
      const sDns = custom ? map[prof][1] : gw;
      const lease = custom ? '3600' : '86400';
      await rPost(
        '/api/dhcp/settings',
        `<?xml version="1.0" encoding="UTF-8"?><request><DhcpIPAddress>${gw}</DhcpIPAddress><DhcpLanNetmask>${mask}</DhcpLanNetmask><DhcpStatus>1</DhcpStatus><DhcpStartIPAddress>${st}</DhcpStartIPAddress><DhcpEndIPAddress>${en}</DhcpEndIPAddress><DhcpLeaseTime>${lease}</DhcpLeaseTime><DnsStatus>${custom ? '0' : '1'}</DnsStatus><PrimaryDns>${pDns}</PrimaryDns><SecondaryDns>${sDns}</SecondaryDns><homeurl>${escXml(home)}</homeurl></request>`
      );
      notify(custom ? 'تم تفعيل مانع الإعلانات مباشرة داخل الراوتر لجميع الأجهزة' : 'تمت استعادة DNS الافتراضي للراوتر', 'success');
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      btn.disabled = false;
    }
  };

  document.querySelectorAll('[data-adsub]').forEach((b) => {
    b.onclick = () => {
      const s = b.dataset.adsub;
      document.querySelectorAll('[data-adsub]').forEach((x) => x.classList.toggle('active', x === b));
      document.getElementById('ad-list').style.display = s === 'list' ? 'block' : 'none';
      document.getElementById('ad-sched').style.display = s === 'sched' ? 'block' : 'none';
    };
  });

  function getTag(xml, tag) {
    const m = String(xml || '').match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`, 'i'));
    return m ? m[1].trim() : '';
  }
  function parseNum(v) {
    const m = String(v || '').match(/-?\d+(\.\d+)?/);
    return m ? parseFloat(m[0]) : null;
  }
  function escXml(s = '') {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  async function rGet(endpoint) {
    const r = await callNative('routerGet', { ...cfg, endpoint });
    return r.xml;
  }
  async function rPost(endpoint, xml, encrypted = false) {
    const r = await callNative('routerPost', { ...cfg, endpoint, xml, encrypted });
    return r.xml;
  }

  // Telemetry & Signal Polling
  async function refreshTelemetry() {
    if (!unlockedSession) return;
    try {
      const res = await callNative('routerBatchGet', {
        ...cfg,
        endpoints: [
          '/api/monitoring/status',
          '/api/device/signal',
          '/api/device/information',
          '/api/monitoring/traffic-statistics',
          '/api/monitoring/month_statistics',
          '/api/net/net-mode',
          '/api/security/lan-ip-filter'
        ]
      });
      const m = res.results || {};
      const statusXml = m['/api/monitoring/status'] || '';
      const sigXml = m['/api/device/signal'] || '';
      const infoXml = m['/api/device/information'] || '';
      const trafXml = m['/api/monitoring/traffic-statistics'] || '';
      const monXml = m['/api/monitoring/month_statistics'] || '';
      const modeXml = m['/api/net/net-mode'] || '';
      const ipfXml = m['/api/security/lan-ip-filter'] || '';

      const nrrsrp = parseNum(getTag(sigXml, 'nrrsrp'));
      const nrsinr = parseNum(getTag(sigXml, 'nrsinr'));
      const rsrp = parseNum(getTag(sigXml, 'rsrp'));
      const sinr = parseNum(getTag(sigXml, 'sinr'));
      const is5G = getTag(statusXml, 'EndcStatus') === '1' || nrrsrp !== null;

      let q = 55;
      if (is5G && nrsinr !== null && nrrsrp !== null) {
        q = Math.round(Math.max(0, Math.min(100, ((nrsinr + 5) / 30) * 100)) * 0.65 + Math.max(0, Math.min(100, ((nrrsrp + 115) / 55) * 100)) * 0.35);
      } else if (sinr !== null && rsrp !== null) {
        q = Math.round(Math.max(0, Math.min(100, ((sinr + 10) / 30) * 100)) * 0.65 + Math.max(0, Math.min(100, ((rsrp + 115) / 55) * 100)) * 0.35) - 18;
      }
      qualityScore = Math.max(5, Math.min(100, q));

      const dlMbps = ((parseInt(getTag(trafXml, 'CurrentDownloadRate') || '0', 10) * 8) / 1e6).toFixed(2);
      const ulMbps = ((parseInt(getTag(trafXml, 'CurrentUploadRate') || '0', 10) * 8) / 1e6).toFixed(2);
      const peakDl = ((parseInt(getTag(trafXml, 'MaxDownloadRate') || '0', 10) * 8) / 1e6).toFixed(1);
      const todayGB = (parseInt(getTag(monXml, 'CurrentDayUsed') || '0', 10) / 1e9).toFixed(2);
      const monthTB = ((parseInt(getTag(monXml, 'CurrentMonthDownload') || '0', 10) + parseInt(getTag(monXml, 'CurrentMonthUpload') || '0', 10)) / 1e12).toFixed(2);
      const wanIp = getTag(infoXml, 'WanIPAddress') || 'غير متصل';
      const band4G = getTag(sigXml, 'band') || '--';
      const enb = getTag(sigXml, 'enodeb_id') || '--';
      const pci = getTag(sigXml, 'pci') || '--';
      const hwCnt = (ipfXml.match(/<IPFilter>/gi) || []).length;

      document.getElementById('a-status-banner').className = 'banner banner-ok';
      document.getElementById('a-banner-txt').textContent = `متصل مباشرة براوتر H122-373 (بدون كمبيوتر) • الحماية العتادية: ${hwCnt}/32`;
      document.getElementById('a-net-badge').textContent = is5G ? '5G + 4G+' : '4G LTE';
      document.getElementById('a-net-badge').className = `tag ${is5G ? 'tag-success' : 'tag-warning'} mono`;
      document.getElementById('a-wan-ip').textContent = `WAN: ${wanIp}`;
      document.getElementById('a-quality').textContent = `${qualityScore}%`;
      document.getElementById('a-sinr').textContent = `${(is5G ? nrsinr : sinr) ?? '--'} dB`;
      document.getElementById('a-rsrp').textContent = `${(is5G ? nrrsrp : rsrp) ?? '--'} dBm`;
      document.getElementById('a-band-lbl').textContent = `Band ${band4G}`;
      document.getElementById('a-dl').textContent = `${dlMbps} Mbps`;
      document.getElementById('a-ul').textContent = `${ulMbps} Mbps`;
      document.getElementById('a-peak-dl').textContent = peakDl;
      document.getElementById('a-today').textContent = todayGB;
      document.getElementById('a-month').textContent = monthTB;
      document.getElementById('a-sum-hw').textContent = `${hwCnt} / 32`;
      document.getElementById('a-hw-badge').textContent = `${hwCnt} / 32`;
      document.getElementById('a-sum-tower').textContent = `eNB ${enb} • PCI ${pci}`;

      const bars = parseInt(getTag(statusXml, is5G ? 'SignalIconNr' : 'SignalIcon') || '4', 10);
      document.querySelectorAll('#a-bars span').forEach((s, i) => s.classList.toggle('on', i < bars));

      document.getElementById('a-rf-list').innerHTML = [
        ['قوة إشارة 5G (RSRP / SINR)', `${nrrsrp ?? '--'} dBm / ${nrsinr ?? '--'} dB`],
        ['عرض النطاق 5G', getTag(sigXml, 'nrdlbandwidth') || '--'],
        ['التردد الحامل 4G', `Band ${band4G} (${rsrp ?? '--'} dBm)`],
        ['البرج المتصل', `eNB ${enb} • PCI ${pci}`],
        ['قناع التردد الحالي', getTag(modeXml, 'LTEBand') || '--']
      ].map(([k, v]) => `<div class="row-item"><span class="card-sub">${k}</span><strong class="mono">${v}</strong></div>`).join('');

      const maskHex = getTag(modeXml, 'LTEBand') || '1';
      document.getElementById('a-netmode').value = getTag(modeXml, 'NetworkMode') || '00';
      if (maskHex.toLowerCase() !== '7e2880800d5') {
        try {
          const mBig = BigInt('0x' + maskHex);
          const locked = [];
          for (const b of BAND_CATALOG) if ((mBig & b.hex) !== 0n) locked.push(b.band);
          if (locked.length) selectedBands = new Set(locked);
        } catch {}
      }
      renderBandsList();
    } catch (e) {
      document.getElementById('a-status-banner').className = 'banner banner-warn';
      document.getElementById('a-banner-txt').textContent = e.message;
    }
  }

  function renderBandsList() {
    const box = document.getElementById('a-bands-list');
    box.innerHTML = BAND_CATALOG.map((b) => {
      const sel = selectedBands.has(b.band);
      return `
        <div class="band-item ${sel ? 'selected' : ''}" data-b="${b.band}">
          <div style="display:flex; justify-content:space-between; align-items:center">
            <strong class="mono">${b.label}</strong>
            <span class="tag ${sel ? 'tag-accent' : 'tag-neutral'}">${sel ? 'محدد' : 'اختيار'}</span>
          </div>
          <div class="card-sub" style="margin-top:3px">${b.note}</div>
        </div>
      `;
    }).join('');
    box.querySelectorAll('[data-b]').forEach((el) => {
      el.onclick = () => {
        const n = Number(el.dataset.b);
        if (selectedBands.has(n)) selectedBands.delete(n); else selectedBands.add(n);
        renderBandsList();
      };
    });
  }

  async function applyBandHex(netMode, hexStr) {
    const prevXml = await rGet('/api/net/net-mode');
    const prevMode = getTag(prevXml, 'NetworkMode') || '00';
    const prevLte = getTag(prevXml, 'LTEBand') || '1';
    const netBand = getTag(prevXml, 'NetworkBand') || '3FFFFFFF';
    await rPost('/api/net/net-mode', `<?xml version="1.0" encoding="UTF-8"?><request><NetworkMode>${netMode}</NetworkMode><NetworkBand>${netBand === '0' ? '3FFFFFFF' : netBand}</NetworkBand><LTEBand>${hexStr}</LTEBand></request>`);
    let connected = false;
    for (let i = 0; i < 12; i++) {
      await new Promise((r) => setTimeout(r, 1500));
      const st = await rGet('/api/monitoring/status').catch(() => '');
      if (getTag(st, 'ConnectionStatus') === '901') { connected = true; break; }
    }
    if (!connected) {
      await rPost('/api/net/net-mode', `<?xml version="1.0" encoding="UTF-8"?><request><NetworkMode>${prevMode}</NetworkMode><NetworkBand>${netBand === '0' ? '3FFFFFFF' : netBand}</NetworkBand><LTEBand>${prevLte}</LTEBand></request>`);
      throw new Error('التردد لا تتوفر عليه تغطية — تمت استعادة التردد السابق تلقائياً');
    }
    await refreshTelemetry();
  }

  document.querySelectorAll('[data-apreset]').forEach((btn) => {
    btn.onclick = async () => {
      btn.disabled = true;
      notify('جاري تثبيت التردد على الراوتر...', 'info');
      try {
        await applyBandHex('00', btn.dataset.apreset);
        notify('تم تثبيت التردد بنجاح', 'success');
      } catch (e) { notify(e.message, 'error'); }
      finally { btn.disabled = false; }
    };
  });

  document.getElementById('a-save-bands').onclick = async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    try {
      let mask = 0n;
      for (const b of selectedBands) mask |= 1n << BigInt(b - 1);
      const hex = mask === 0n ? '7E2880800D5' : mask.toString(16).toUpperCase();
      await applyBandHex(document.getElementById('a-netmode').value, hex);
      notify('تم تطبيق الترددات المحددة بنجاح', 'success');
    } catch (err) { notify(err.message, 'error'); }
    finally { btn.disabled = false; }
  };

  // Direct Standalone Router Kernel Packet Enforcer (Zero 9003 Errors!)
  function buildFilterXml({ srcIp = '192.168.8.0', srcMask = 1, destIp = '0.0.0.0', destMask = 0, srcPre = 0, destPre = 0, port = 0, proto = 0, flag = 0 }) {
    const v6 = flag === 1;
    const safeSrc = !v6 && destIp === '0.0.0.0' ? '0.0.0.0' : srcIp;
    const safeMask = !v6 && safeSrc === '0.0.0.0' ? 0 : srcMask;
    const pStart = port > 0 ? port : 1;
    const pEnd = port > 0 ? port : 65535;
    return `<IPFilter><LanIPFilterProtocol>${proto}</LanIPFilterProtocol><LanIPFilterStatus>1</LanIPFilterStatus>` +
      `<LanIPFilterLanStartAddress>${safeSrc}</LanIPFilterLanStartAddress><LanIPFilterLanEndAddress></LanIPFilterLanEndAddress>` +
      `<LanIPFilterLanStartPort>1</LanIPFilterLanStartPort><LanIPFilterLanEndPort>65535</LanIPFilterLanEndPort>` +
      `<LanIPFilterWanStartAddress>${destIp}</LanIPFilterWanStartAddress><LanIPFilterWanEndAddress></LanIPFilterWanEndAddress>` +
      `<LanIPFilterWanStartPort>${pStart}</LanIPFilterWanStartPort><LanIPFilterWanEndPort>${pEnd}</LanIPFilterWanEndPort>` +
      `<LanIPFilterSrcStartIPMask>${v6 ? '' : safeMask}</LanIPFilterSrcStartIPMask><LanIPFilterDestStartIPMask>${v6 ? '' : destMask}</LanIPFilterDestStartIPMask>` +
      `<LanIPFilterSrcPreFix>${v6 ? srcPre : 0}</LanIPFilterSrcPreFix><LanIPFilterDestPreFix>${v6 ? destPre : 0}</LanIPFilterDestPreFix>` +
      `<LanIPFilterPolicy>1</LanIPFilterPolicy><LanIPFilterFlag>${flag}</LanIPFilterFlag></IPFilter>`;
  }

  async function syncStandaloneRouterFilters() {
    setPrefJson('app_rules', appRules);
    setPrefJson('custom_domains', customDomains);
    setPrefJson('shields', shields);

    const rules = [];
    const seen = new Set();
    const urlDomains = [];
    const domainsToResolve = [];

    const addRule = (r) => {
      const maxBeforeTail = 32 - ((shields.ipv6 ? 1 : 0) + (shields.quic ? 1 : 0) + 1);
      if (r.port === undefined && r.flag !== 1 && rules.length >= maxBeforeTail) return;
      if (rules.length >= 32) return;
      const k = `${r.flag || 0}|${r.proto || 0}|${r.destIp}/${r.destMask}:${r.port || 0}`;
      if (seen.has(k)) return;
      seen.add(k);
      rules.push(r);
    };

    for (const app of STANDALONE_APPS) {
      const st = appRules[app.id] || {};
      if (st.full) {
        urlDomains.push(...app.domains.slice(0, 2));
        for (const s of app.subnets) addRule({ destIp: s.ip, destMask: s.mask });
        domainsToResolve.push(...app.domains.slice(0, 3));
      }
      if (st.sub && app.subSubnets) {
        if (app.subDomains) urlDomains.push(...app.subDomains.slice(0, 3));
        for (const s of app.subSubnets) addRule({ destIp: s.ip, destMask: s.mask });
      }
      if (st.sub2 && app.sub2Subnets) {
        if (app.sub2Domains) urlDomains.push(...app.sub2Domains.slice(0, 3));
        for (const s of app.sub2Subnets) addRule({ destIp: s.ip, destMask: s.mask });
      }
    }

    for (const cd of customDomains) {
      if (!cd.enabled) continue;
      urlDomains.push(cd.domain);
      if (Array.isArray(cd.subnets) && cd.subnets.length) {
        for (const sub of cd.subnets) addRule({ destIp: sub, destMask: 1 });
      } else {
        domainsToResolve.push(cd.domain, 'www.' + cd.domain, 'api.' + cd.domain);
      }
    }

    if (domainsToResolve.length > 0 && rules.length < 28) {
      try {
        const res = await callNative('resolveSubnets', { domains: domainsToResolve });
        for (const sub of (res.subnets || [])) {
          addRule({ destIp: sub, destMask: 1 });
        }
      } catch {}
    }

    const anyActive = rules.length > 0 || urlDomains.length > 0;
    if (anyActive) {
      addRule({ srcIp: '0.0.0.0', srcMask: 0, destIp: '0.0.0.0', destMask: 0, port: 853, proto: 0, flag: 0 });
      if (shields.quic) addRule({ srcIp: '0.0.0.0', srcMask: 0, destIp: '0.0.0.0', destMask: 0, port: 443, proto: 17, flag: 0 });
      if (shields.ipv6) addRule({ srcIp: '::', srcPre: 128, destIp: '2000::', destPre: 3, flag: 1 });
    }

    // Ensure router firewall switches are enabled
    await rPost('/api/security/firewall-switch', '<?xml version="1.0" encoding="UTF-8"?><request><FirewallMainSwitch>1</FirewallMainSwitch><FirewallIPFilterSwitch>1</FirewallIPFilterSwitch><FirewallWanPortPingSwitch>0</FirewallWanPortPingSwitch><firewallmacfilterswitch>1</firewallmacfilterswitch><firewallurlfilterswitch>1</firewallurlfilterswitch></request>').catch(() => {});

    const urlXml = [...new Set(urlDomains)].slice(0, 16).map((d) => `<urlfilter><value>${escXml(d)}</value><status>1</status></urlfilter>`).join('');
    await rPost('/api/security/url-filter', `<?xml version="1.0" encoding="UTF-8"?><request><urlfilters>${urlXml}</urlfilters></request>`).catch(() => {});

    const ipXml = rules.map(buildFilterXml).join('');
    await rPost('/api/security/lan-ip-filter', `<?xml version="1.0" encoding="UTF-8"?><request><IPFilters>${ipXml}</IPFilters></request>`);

    document.getElementById('a-hw-badge').textContent = `${rules.length} / 32`;
    document.getElementById('a-sum-hw').textContent = `${rules.length} / 32`;
    return rules.length;
  }

  function renderStandaloneApps() {
    document.getElementById('a-sh-ipv6').checked = !!shields.ipv6;
    document.getElementById('a-sh-quic').checked = !!shields.quic;
    const box = document.getElementById('af-apps');
    box.innerHTML = STANDALONE_APPS.map((a) => {
      const st = appRules[a.id] || { full: false, sub: false };
      return `
        <div class="card" style="padding:14px">
          <div style="display:flex; align-items:center; gap:9px; margin-bottom:10px">
            <span style="color:var(--accent-text)">${icon(a.icon, 18)}</span>
            <strong style="font-size:13.5px">${a.name}</strong>
          </div>
          <div class="row-item" style="padding:8px 10px; ${a.subLabel ? 'margin-bottom:6px' : ''}">
            <span style="font-size:12.5px; font-weight:600">حظر التطبيق بالكامل على الراوترين</span>
            <label class="switch danger"><input type="checkbox" data-af-full="${a.id}" ${st.full ? 'checked' : ''} /><span class="switch-track"></span></label>
          </div>
          ${a.subLabel ? `
            <div class="row-item" style="padding:7px 10px; background:var(--bg-surface-2); ${a.sub2Label ? 'margin-bottom:6px' : ''}">
              <span style="font-size:12px">${a.subLabel}</span>
              <label class="switch danger"><input type="checkbox" data-af-sub="${a.id}" ${st.sub ? 'checked' : ''} /><span class="switch-track"></span></label>
            </div>
          ` : ''}
          ${a.sub2Label ? `
            <div class="row-item" style="padding:7px 10px; background:var(--bg-surface-2)">
              <span style="font-size:12px">${a.sub2Label}</span>
              <label class="switch danger"><input type="checkbox" data-af-sub2="${a.id}" ${st.sub2 ? 'checked' : ''} /><span class="switch-track"></span></label>
            </div>
          ` : ''}
        </div>
      `;
    }).join('');

    box.querySelectorAll('[data-af-full]').forEach((el) => {
      el.onchange = async () => {
        el.disabled = true;
        const id = el.dataset.afFull;
        appRules[id] = { ...(appRules[id] || {}), full: el.checked };
        try {
          const cnt = await syncStandaloneRouterFilters();
          notify(el.checked ? `تم حظر التطبيق في نواة الراوتر (${cnt}/32 قاعدة نشطة)` : 'تم إلغاء حظر التطبيق من الراوتر', 'success');
        } catch (e) {
          el.checked = !el.checked;
          appRules[id].full = el.checked;
          notify(e.message, 'error');
        } finally { el.disabled = false; }
      };
    });

    box.querySelectorAll('[data-af-sub]').forEach((el) => {
      el.onchange = async () => {
        el.disabled = true;
        const id = el.dataset.afSub;
        appRules[id] = { ...(appRules[id] || {}), sub: el.checked };
        try {
          const cnt = await syncStandaloneRouterFilters();
          notify(el.checked ? `تم حظر الميزة الفرعية في نواة الراوتر (${cnt}/32)` : 'تم إلغاء الحظر الجزئي', 'success');
        } catch (e) {
          el.checked = !el.checked;
          appRules[id].sub = el.checked;
          notify(e.message, 'error');
        } finally { el.disabled = false; }
      };
    });

    box.querySelectorAll('[data-af-sub2]').forEach((el) => {
      el.onchange = async () => {
        el.disabled = true;
        const id = el.dataset.afSub2;
        appRules[id] = { ...(appRules[id] || {}), sub2: el.checked };
        try {
          const cnt = await syncStandaloneRouterFilters();
          notify(el.checked ? `تم حظر الرسائل والخاص في نواة الراوتر (${cnt}/32)` : 'تم إلغاء حظر الرسائل', 'success');
        } catch (e) {
          el.checked = !el.checked;
          appRules[id].sub2 = el.checked;
          notify(e.message, 'error');
        } finally { el.disabled = false; }
      };
    });
  }

  function renderCustomDomains() {
    const box = document.getElementById('a-dom-list');
    if (!customDomains.length) {
      box.innerHTML = `<div class="empty-state">لا توجد مواقع مخصصة محظورة بعد.</div>`;
      return;
    }
    box.innerHTML = customDomains.map((d, idx) => `
      <div class="row-item">
        <div>
          <strong class="mono">${d.domain}</strong>
          <div class="card-sub mono">${(d.subnets || []).length} شبكة خوادم محجوبة بالنواة</div>
        </div>
        <div style="display:flex; gap:6px; align-items:center">
          <label class="switch danger"><input type="checkbox" data-cd-tog="${idx}" ${d.enabled ? 'checked' : ''} /><span class="switch-track"></span></label>
          <button class="btn btn-sm btn-danger" data-cd-del="${idx}">${icon('trash', 13)}</button>
        </div>
      </div>
    `).join('');

    box.querySelectorAll('[data-cd-tog]').forEach((el) => {
      el.onchange = async () => {
        customDomains[Number(el.dataset.cdTog)].enabled = el.checked;
        await syncStandaloneRouterFilters().catch((e) => notify(e.message, 'error'));
      };
    });
    box.querySelectorAll('[data-cd-del]').forEach((b) => {
      b.onclick = async () => {
        customDomains.splice(Number(b.dataset.cdDel), 1);
        renderCustomDomains();
        await syncStandaloneRouterFilters().catch((e) => notify(e.message, 'error'));
        notify('تم حذف الموقع من جدار الراوتر', 'info');
      };
    });
  }

  document.getElementById('a-add-dom').onclick = async (e) => {
    const raw = document.getElementById('a-dom-in').value.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '').replace(/^www\./, '');
    if (!raw || !raw.includes('.')) return notify('أدخل اسم نطاق صحيح مثل kick.com', 'error');
    const btn = e.currentTarget;
    btn.disabled = true;
    try {
      const res = await callNative('resolveSubnets', { domains: [raw, 'www.' + raw, 'api.' + raw, 'm.' + raw, 'cdn.' + raw] });
      customDomains = customDomains.filter((x) => x.domain !== raw);
      customDomains.unshift({ domain: raw, subnets: res.subnets || [], enabled: true });
      document.getElementById('a-dom-in').value = '';
      renderCustomDomains();
      await syncStandaloneRouterFilters();
      notify(`تم حظر ${raw} وخوادمه (${(res.subnets || []).length} شبكة) في نواة الراوتر`, 'success');
    } catch (err) { notify(err.message, 'error'); }
    finally { btn.disabled = false; }
  };

  document.getElementById('a-sh-ipv6').onchange = async (e) => {
    shields.ipv6 = e.target.checked;
    await syncStandaloneRouterFilters().catch((err) => notify(err.message, 'error'));
  };
  document.getElementById('a-sh-quic').onchange = async (e) => {
    shields.quic = e.target.checked;
    await syncStandaloneRouterFilters().catch((err) => notify(err.message, 'error'));
  };

  document.getElementById('a-force-wifi').onclick = async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    notify('جاري إنعاش اتصال هواتف الواي فاي لإسقاط الاتصالات المفتوحة...', 'info');
    try {
      const curXml = await rGet('/api/wlan/status-switch-settings');
      const offBody = curXml.replace(/^[\s\S]*?<radios>/i, '<radios>').replace(/<\/response>[\s\S]*$/i, '').replace(/<wifienable>\d<\/wifienable>/gi, '<wifienable>0</wifienable>');
      const onBody = curXml.replace(/^[\s\S]*?<radios>/i, '<radios>').replace(/<\/response>[\s\S]*$/i, '');
      await rPost('/api/wlan/status-switch-settings', `<?xml version="1.0" encoding="UTF-8"?><request>${offBody}</request>`);
      await new Promise((r) => setTimeout(r, 1800));
      await rPost('/api/wlan/status-switch-settings', `<?xml version="1.0" encoding="UTF-8"?><request>${onBody}</request>`);
      notify('تم تحديث اتصال جميع الهواتف وتطبيق الحظر فوراً', 'success');
    } catch (err) { notify(err.message, 'error'); }
    finally { btn.disabled = false; }
  };

  // Connected Devices, Freeze & Parental Time Schedules
  async function loadDevicesAndSchedules() {
    try {
      const res = await callNative('routerBatchGet', {
        ...cfg,
        endpoints: ['/api/system/HostInfo', '/api/security/mac-filter', '/api/timerule/timerule']
      });
      const hosts = JSON.parse(res.results['/api/system/HostInfo'] || '[]');
      const macXml = res.results['/api/security/mac-filter'] || '';
      const trXml = res.results['/api/timerule/timerule'] || '';

      const blockedMacs = new Set();
      if (getTag(macXml, 'policy') === '2') {
        for (const m of macXml.matchAll(/<macfilter>([\s\S]*?)<\/macfilter>/gi)) {
          if (getTag(m[1], 'status') !== '0') blockedMacs.add(getTag(m[1], 'value').toUpperCase());
        }
      }

      schedules = [...trXml.matchAll(/<TimeControlRule>([\s\S]*?)<\/TimeControlRule>/gi)].map((m) => ({
        id: getTag(m[1], 'ID'),
        mac: getTag(m[1], 'DevicesMAC').toUpperCase(),
        name: getTag(m[1], 'DevicesName') || getTag(m[1], 'DevicesMAC'),
        start: getTag(m[1], 'StartTime'),
        end: getTag(m[1], 'EndTime'),
        week: getTag(m[1], 'WeekEnable'),
        raw: m[1]
      })).filter((r) => !(r.start === '00:00' && r.end === '23:59'));

      devices = hosts.map((h) => {
        const mac = (h.MACAddress || '').toUpperCase();
        const viaExt = h.InterfaceType === 'Ethernet' && Number(h.EthernetSpeed || 1000) <= 100;
        return {
          id: h.ID,
          mac,
          ip: h.IPAddress || '',
          name: devNames[mac] || h.ActualName || h.HostName || mac,
          active: !!h.Active,
          viaExt,
          badge: viaExt ? 'عبر المقوي' : (h.Frequency && h.Frequency.includes('5') ? 'Wi-Fi 5G' : (h.InterfaceType || 'Wi-Fi')),
          mbps: ((Number(h.DownRate || 0) * 8) / 1000).toFixed(1),
          blocked: blockedMacs.has(mac)
        };
      });

      const active = devices.filter((d) => d.active);
      const extCnt = active.filter((d) => d.viaExt).length;
      document.getElementById('a-sum-devs').textContent = `${active.length} جهاز`;
      document.getElementById('a-pri-cnt').textContent = `الراوتر الأساسي: ${active.length - extCnt}`;
      document.getElementById('a-ext-cnt').textContent = `الراوتر المقوي: ${extCnt}`;

      const topHogsBox = document.getElementById('a-top-hogs');
      if (topHogsBox) {
        const sortedActive = [...active].sort((a, b) => Number(b.mbps) - Number(a.mbps)).slice(0, 4);
        topHogsBox.innerHTML = sortedActive.map((d) => `
          <div class="row-item">
            <span style="font-size:12px; font-weight:600">${d.name} <small class="mono" style="color:var(--text-3)">(${d.badge})</small></span>
            <strong class="mono" style="font-size:12px; color:var(--accent-text)">${d.mbps} Mbps</strong>
          </div>
        `).join('');
      }

      document.getElementById('a-devs-list').innerHTML = devices.filter((d) => d.active || d.blocked).map((d) => `
        <div class="row-item">
          <div class="row-main">
            <div class="row-title">${icon('smartphone', 15)} <strong>${d.name}</strong> <span class="tag tag-accent mono">${d.mbps} Mbps</span></div>
            <div class="row-sub mono">${d.ip || '--'} • ${d.badge}</div>
          </div>
          <div style="display:flex; gap:5px">
            <button class="btn btn-sm" data-dr="${d.mac}" data-did="${d.id}" data-dn="${d.name}">${icon('edit', 13)}</button>
            <button class="btn btn-sm ${d.blocked ? 'btn-primary' : 'btn-danger'}" data-db="${d.mac}" data-blk="${d.blocked}">${d.blocked ? 'استعادة' : 'قطع'}</button>
          </div>
        </div>
      `).join('');

      document.querySelectorAll('[data-dr]').forEach((b) => {
        b.onclick = async () => {
          const nn = prompt('الاسم الجديد للجهاز:', b.dataset.dn);
          if (!nn) return;
          devNames[b.dataset.dr] = nn.trim();
          setPrefJson('dev_names', devNames);
          await rPost('/api/lan/changedevicename', `<?xml version="1.0" encoding="UTF-8"?><request><ID>${escXml(b.dataset.did)}</ID><ActualName>${escXml(nn.trim().slice(0, 28))}</ActualName></request>`).catch(() => {});
          loadDevicesAndSchedules();
        };
      });

      document.querySelectorAll('[data-db]').forEach((b) => {
        b.onclick = async () => {
          b.disabled = true;
          const targetMac = b.dataset.db;
          const wantBlock = b.dataset.blk !== 'true';
          try {
            const curXml = await rGet('/api/security/mac-filter');
            const items = [...curXml.matchAll(/<macfilter>([\s\S]*?)<\/macfilter>/gi)]
              .map((m) => ({ v: getTag(m[1], 'value').toUpperCase(), s: getTag(m[1], 'status') || '1' }))
              .filter((x) => x.v && x.v !== targetMac);
            if (wantBlock) items.push({ v: targetMac, s: '1' });
            const xml = items.slice(0, 32).map((x) => `<macfilter><value>${x.v}</value><status>${x.s}</status></macfilter>`).join('');
            await rPost('/api/security/mac-filter', `<?xml version="1.0" encoding="UTF-8"?><request><policy>2</policy><macfilters>${xml}</macfilters></request>`);
            notify(wantBlock ? 'تم قطع الإنترنت عن الجهاز في الراوتر' : 'تمت استعادة اتصال الجهاز', 'success');
            loadDevicesAndSchedules();
          } catch (err) { notify(err.message, 'error'); }
          finally { b.disabled = false; }
        };
      });

      document.getElementById('a-sch-dev').innerHTML = devices.map((d) => `<option value="${d.mac}" data-n="${d.name}">${d.name} (${d.ip || d.mac})</option>`).join('');
      document.getElementById('a-sched-list').innerHTML = !schedules.length
        ? `<div class="empty-state">لا توجد جداول زمنية محفوظة حالياً.</div>`
        : schedules.map((s) => `
          <div class="row-item">
            <div><strong>${s.name}</strong><div class="card-sub mono">${s.start} إلى ${s.end}</div></div>
            <button class="btn btn-sm btn-danger" data-sd="${s.id}">${icon('trash', 13)}</button>
          </div>
        `).join('');

      document.querySelectorAll('[data-sd]').forEach((b) => {
        b.onclick = async () => {
          const s = schedules.find((x) => x.id === b.dataset.sd);
          if (!s) return;
          await rPost('/api/timerule/timerule', `<?xml version="1.0" encoding="UTF-8"?><request><TimeControlRules><TimeControlRule><Action>delete</Action><Enable>1</Enable><TimeMode>0</TimeMode><ID>${s.id}</ID><DevicesMACs><DevicesMAC>${s.mac}</DevicesMAC></DevicesMACs><DevicesNames><DevicesName>${escXml(s.name)}</DevicesName></DevicesNames><WeekEnable>${s.week}</WeekEnable><StartTime>${s.start}</StartTime><EndTime>${s.end}</EndTime></TimeControlRule></TimeControlRules></request>`);
          notify('تم حذف الجدول من الراوتر', 'info');
          loadDevicesAndSchedules();
        };
      });
    } catch (e) {
      notify(e.message, 'error');
    }
  }

  document.getElementById('a-refresh-devs').onclick = loadDevicesAndSchedules;

  document.getElementById('a-add-sched').onclick = async (e) => {
    const sel = document.getElementById('a-sch-dev');
    const mac = sel.value;
    const name = sel.selectedOptions[0]?.dataset?.n || mac;
    const st = document.getElementById('a-sch-start').value;
    const et = document.getElementById('a-sch-end').value;
    const wk = document.getElementById('a-sch-week').value;
    const tm = wk === '1111111' ? '0' : '1';
    e.currentTarget.disabled = true;
    try {
      await rPost('/api/timerule/timerule', `<?xml version="1.0" encoding="UTF-8"?><request><TimeControlRules><TimeControlRule><Action>create</Action><Enable>1</Enable><TimeMode>${tm}</TimeMode><ID></ID><DevicesMACs><DevicesMAC>${mac}</DevicesMAC></DevicesMACs><DevicesNames><DevicesName>${escXml(name.slice(0, 26))}</DevicesName></DevicesNames><WeekEnable>${wk}</WeekEnable><StartTime>${st}</StartTime><EndTime>${et}</EndTime></TimeControlRule></TimeControlRules></request>`);
      notify('تم حفظ الجدول الزمني داخل ذاكرة الراوتر', 'success');
      loadDevicesAndSchedules();
    } catch (err) { notify(err.message, 'error'); }
    finally { e.currentTarget.disabled = false; }
  };

  // Instant Actions: Renew WAN IP, Freeze, Audio Meter
  document.getElementById('a-btn-renew').onclick = async (e) => {
    e.currentTarget.disabled = true;
    notify('جاري تجديد عنوان WAN IP من البرج...', 'info');
    try {
      await rPost('/api/dialup/mobile-dataswitch', '<?xml version="1.0" encoding="UTF-8"?><request><dataswitch>0</dataswitch></request>');
      await new Promise((r) => setTimeout(r, 3200));
      await rPost('/api/dialup/mobile-dataswitch', '<?xml version="1.0" encoding="UTF-8"?><request><dataswitch>1</dataswitch></request>');
      await new Promise((r) => setTimeout(r, 2500));
      await refreshTelemetry();
      notify('تم تجديد عنوان IP بنجاح', 'success');
    } catch (err) { notify(err.message, 'error'); }
    finally { e.currentTarget.disabled = false; }
  };

  function syncFreezeBtn() {
    const b = document.getElementById('a-btn-freeze');
    const l = document.getElementById('a-freeze-lbl');
    b.className = `btn btn-sm ${freezeState.active ? 'btn-danger' : ''}`;
    l.textContent = freezeState.active ? 'إلغاء التجميد' : 'تجميد الشبكة';
  }
  syncFreezeBtn();

  document.getElementById('a-btn-freeze').onclick = async (e) => {
    e.currentTarget.disabled = true;
    try {
      await loadDevicesAndSchedules();
      const curXml = await rGet('/api/security/mac-filter');
      let items = [...curXml.matchAll(/<macfilter>([\s\S]*?)<\/macfilter>/gi)]
        .map((m) => ({ v: getTag(m[1], 'value').toUpperCase(), s: '1' }))
        .filter((x) => x.v);
      if (!freezeState.active) {
        const targets = devices.filter((d) => d.active && d.viaExt && !d.blocked).map((d) => d.mac);
        for (const m of targets) if (!items.some((x) => x.v === m)) items.push({ v: m, s: '1' });
        freezeState = { active: true, macs: targets };
      } else {
        const set = new Set(freezeState.macs || []);
        items = items.filter((x) => !set.has(x.v));
        freezeState = { active: false, macs: [] };
      }
      setPrefJson('freeze_state', freezeState);
      syncFreezeBtn();
      const xml = items.slice(0, 32).map((x) => `<macfilter><value>${x.v}</value><status>1</status></macfilter>`).join('');
      await rPost('/api/security/mac-filter', `<?xml version="1.0" encoding="UTF-8"?><request><policy>2</policy><macfilters>${xml}</macfilters></request>`);
      notify(freezeState.active ? 'تم تجميد الإنترنت عن أجهزة المقوي فوراً' : 'تم إلغاء تجميد الشبكة', 'success');
    } catch (err) { notify(err.message, 'error'); }
    finally { e.currentTarget.disabled = false; }
  };

  document.getElementById('a-btn-audio').onclick = () => {
    if (audioCtx) {
      clearTimeout(audioTimer);
      audioCtx.close().catch(() => {});
      audioCtx = null;
      document.getElementById('a-audio-lbl').textContent = 'موجّه الصوت';
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    audioCtx = new AC();
    document.getElementById('a-audio-lbl').textContent = 'إيقاف الصوت';
    const beep = () => {
      if (!audioCtx) return;
      const osc = audioCtx.createOscillator();
      const g = audioCtx.createGain();
      osc.frequency.setValueAtTime(340 + (qualityScore / 100) * 620, audioCtx.currentTime);
      g.gain.setValueAtTime(0.06, audioCtx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.12);
      osc.connect(g); g.connect(audioCtx.destination);
      osc.start(); osc.stop(audioCtx.currentTime + 0.13);
      audioTimer = setTimeout(beep, Math.max(200, 880 - qualityScore * 6.5));
    };
    beep();
  };

  // System, Wi-Fi, Hardware & SMS
  async function loadWifiAndHardware() {
    document.getElementById('a-rtr-host').value = cfg.host;
    try {
      const res = await callNative('routerBatchGet', {
        ...cfg,
        endpoints: ['/api/wlan/status-switch-settings', '/api/wlan/multi-basic-settings', '/api/security/nat', '/api/led/appctrlled', '/api/device/antenna_set_type']
      });
      const sw = res.results['/api/wlan/status-switch-settings'] || '';
      const basic = res.results['/api/wlan/multi-basic-settings'] || '';
      const radios = [...sw.matchAll(/<radio>([\s\S]*?)<\/radio>/gi)].map((m) => getTag(m[1], 'wifienable'));
      document.getElementById('a-w24').checked = radios[0] !== '0';
      document.getElementById('a-w5').checked = radios[1] !== '0';
      const guest = [...basic.matchAll(/<Ssid>([\s\S]*?)<\/Ssid>/gi)].map((m) => m[1]).find((b) => getTag(b, 'wifiisguestnetwork') === '1') || '';
      document.getElementById('a-guest').checked = getTag(guest, 'WifiEnable') === '1';
      document.getElementById('a-nat').checked = getTag(res.results['/api/security/nat'], 'NATType') === '1';
      document.getElementById('a-led').checked = getTag(res.results['/api/led/appctrlled'], 'ledctrlswitch') === '1';
      document.getElementById('a-ant').value = getTag(res.results['/api/device/antenna_set_type'], 'antennasettype') || '0';
    } catch {}
  }

  document.getElementById('a-save-rtr').onclick = async () => {
    const h = document.getElementById('a-rtr-host').value.trim();
    const p = document.getElementById('a-rtr-pass').value;
    if (h) cfg.host = h;
    if (p) cfg.password = p;
    setPrefJson('router_cfg', cfg);
    try {
      await callNative('testLogin', cfg);
      document.getElementById('a-rtr-pass').value = '';
      await refreshTelemetry();
      notify('تم الاتصال المباشر بالراوتر بنجاح', 'success');
    } catch (e) { notify(e.message, 'error'); }
  };

  document.getElementById('a-nat').onchange = (e) => rPost('/api/security/nat', `<?xml version="1.0" encoding="UTF-8"?><request><NATEnable>1</NATEnable><NATType>${e.target.checked ? '1' : '0'}</NATType></request>`).then(() => notify('تم تحديث NAT', 'success')).catch((er) => notify(er.message, 'error'));
  document.getElementById('a-led').onchange = (e) => rPost('/api/led/appctrlled', `<?xml version="1.0" encoding="UTF-8"?><request><ledctrlswitch>${e.target.checked ? '1' : '0'}</ledctrlswitch><starttime>00:00</starttime><endtime>06:00</endtime></request>`).then(() => notify('تم تحديث الإضاءة', 'success')).catch((er) => notify(er.message, 'error'));
  document.getElementById('a-ant').onchange = (e) => rPost('/api/device/antenna_set_type', `<?xml version="1.0" encoding="UTF-8"?><request><antennasettype>${e.target.value}</antennasettype></request>`).then(() => notify('تم تحديث وضع الهوائيات', 'success')).catch((er) => notify(er.message, 'error'));
  document.getElementById('a-guest').onchange = async (e) => {
    try {
      const basicXml = await rGet('/api/wlan/multi-basic-settings');
      let body = basicXml.replace(/^[\s\S]*?<Ssids>/i, '<Ssids>').replace(/<\/response>[\s\S]*$/i, '');
      body = body.replace(/<Ssid>([\s\S]*?)<\/Ssid>/gi, (_, inner) => {
        let b = inner;
        if (getTag(inner, 'wifiisguestnetwork') === '1') {
          b = b.replace(/<WifiEnable>\d<\/WifiEnable>/, `<WifiEnable>${e.target.checked ? '1' : '0'}</WifiEnable>`);
        }
        b = b.replace(/<(WifiSsid|WifiWpapsk|MixWifiWpapsk|WifiRadiusKey|WifiWepKey\d|WifiWep128Key\d)>[\s\S]*?<\/\1>/gi, '');
        return `<Ssid>${b}</Ssid>`;
      });
      await rPost('/api/wlan/multi-basic-settings', `<?xml version="1.0" encoding="UTF-8"?><request>${body}<WifiRestart>1</WifiRestart></request>`, true);
      notify('تم تحديث شبكة الضيوف', 'success');
    } catch (err) { e.target.checked = !e.target.checked; notify(err.message, 'error'); }
  };

  document.getElementById('a-save-wifi').onclick = async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    try {
      const en24 = document.getElementById('a-w24').checked;
      const en5 = document.getElementById('a-w5').checked;
      const swXml = await rGet('/api/wlan/status-switch-settings');
      let swBody = swXml.replace(/^[\s\S]*?<radios>/i, '<radios>').replace(/<\/response>[\s\S]*$/i, '');
      swBody = swBody.replace(/<radio>([\s\S]*?)<\/radio>/gi, (_, inner) => {
        const idx = getTag(inner, 'index');
        return `<radio>${inner.replace(/<wifienable>\d<\/wifienable>/, `<wifienable>${(idx === '0' ? en24 : en5) ? '1' : '0'}</wifienable>`)}</radio>`;
      });
      await rPost('/api/wlan/status-switch-settings', `<?xml version="1.0" encoding="UTF-8"?><request>${swBody}</request>`);

      const ssid5 = document.getElementById('a-wssid-in').value.trim();
      const pass = document.getElementById('a-wpass-in').value;
      if (ssid5 || pass) {
        if (pass && pass.length < 8) throw new Error('كلمة مرور الواي فاي يجب ألا تقل عن 8 خانات');
        const basicXml = await rGet('/api/wlan/multi-basic-settings');
        let bBody = basicXml.replace(/^[\s\S]*?<Ssids>/i, '<Ssids>').replace(/<\/response>[\s\S]*$/i, '');
        bBody = bBody.replace(/<Ssid>([\s\S]*?)<\/Ssid>/gi, (_, inner) => {
          let b = inner;
          const isMain = getTag(inner, 'wifiisguestnetwork') !== '1';
          const is5 = getTag(inner, 'ID').includes('Radio.2.Ssid.1');
          if (is5 && ssid5) b = b.replace(/<WifiSsid>[\s\S]*?<\/WifiSsid>/, `<WifiSsid>${escXml(ssid5)}</WifiSsid>`);
          else b = b.replace(/<WifiSsid>[\s\S]*?<\/WifiSsid>/, '');
          if (isMain && pass) {
            b = b.replace(/<WifiWpapsk>[\s\S]*?<\/WifiWpapsk>/, `<WifiWpapsk>${escXml(pass)}</WifiWpapsk>`);
            b = b.replace(/<MixWifiWpapsk>[\s\S]*?<\/MixWifiWpapsk>/, `<MixWifiWpapsk>${escXml(pass)}</MixWifiWpapsk>`);
          } else {
            b = b.replace(/<(WifiWpapsk|MixWifiWpapsk)>[\s\S]*?<\/\1>/gi, '');
          }
          b = b.replace(/<(WifiRadiusKey|WifiWepKey\d|WifiWep128Key\d)>[\s\S]*?<\/\1>/gi, '');
          return `<Ssid>${b}</Ssid>`;
        });
        await rPost('/api/wlan/multi-basic-settings', `<?xml version="1.0" encoding="UTF-8"?><request>${bBody}<WifiRestart>1</WifiRestart></request>`, true);
        document.getElementById('a-wpass-in').value = '';
      }
      notify('تم حفظ إعدادات الواي فاي بنجاح', 'success');
    } catch (err) { notify(err.message, 'error'); }
    finally { btn.disabled = false; }
  };

  document.getElementById('a-reboot').onclick = async () => {
    if (!confirm('تأكيد إعادة تشغيل الراوتر الآن؟')) return;
    await rPost('/api/device/control', '<?xml version="1.0" encoding="UTF-8"?><request><Control>1</Control></request>');
    notify('جاري إعادة تشغيل الراوتر...', 'info');
  };

  async function loadSms() {
    try {
      const xml = await rPost('/api/sms/sms-list', '<?xml version="1.0" encoding="UTF-8"?><request><PageIndex>1</PageIndex><ReadCount>15</ReadCount><BoxType>1</BoxType><SortType>0</SortType><Ascending>0</Ascending><UnreadPreferred>0</UnreadPreferred></request>');
      const msgs = [...xml.matchAll(/<Message>([\s\S]*?)<\/Message>/gi)].map((m) => ({
        phone: getTag(m[1], 'Phone'),
        date: getTag(m[1], 'Date'),
        content: getTag(m[1], 'Content')
      }));
      document.getElementById('a-sms-list').innerHTML = !msgs.length
        ? `<div class="empty-state">لا توجد رسائل واردة.</div>`
        : msgs.map((m) => `
          <div class="row-item" style="flex-direction:column; align-items:flex-start; gap:4px">
            <div style="display:flex; justify-content:space-between; width:100%"><strong class="mono" style="color:var(--accent-text)">${m.phone}</strong><span class="mono card-sub">${m.date}</span></div>
            <div style="font-size:12.5px; white-space:pre-wrap">${m.content}</div>
          </div>
        `).join('');
    } catch {}
  }

  document.getElementById('a-refresh-sms').onclick = loadSms;
  document.getElementById('a-sms-send').onclick = async () => {
    const to = document.getElementById('a-sms-to').value.trim();
    const body = document.getElementById('a-sms-body').value.trim();
    if (!to || !body) return;
    const d = new Date().toISOString().replace('T', ' ').slice(0, 19);
    await rPost('/api/sms/send-sms', `<?xml version="1.0" encoding="UTF-8"?><request><Index>-1</Index><Phones><Phone>${escXml(to)}</Phone></Phones><Sca></Sca><Content>${escXml(body)}</Content><Length>${body.length}</Length><Reserved>1</Reserved><Date>${d}</Date></request>`);
    document.getElementById('a-sms-body').value = '';
    notify('تم إرسال الرسالة النصية', 'success');
  };

  document.getElementById('a-btn-reconnect').onclick = refreshAll;

  // ==================== v6.0 STANDALONE ANDROID: EMERGENCY SAFE RESTORE, SAFE GAMING BOOST, & SNAPSHOTS ====================
  let standaloneSnapshots = getPrefJson('router_snapshots', []);

  async function standaloneEmergencyRestore() {
    if (!confirm('تأكيد تشغيل زر الطوارئ؟ سيتم إلغاء جميع فلاتر الحظر وفك تجميد الأجهزة وإرجاع DNS وإعدادات الراوتر للوضع الطبيعي بدون فورمات وبدون مسح الواي فاي.')) return;
    notify('جاري استعادة طبيعة الراوتر بالكامل بدون فورمات...', 'info');
    try {
      // 1. Reset local standalone states
      for (const k of Object.keys(appRules)) delete appRules[k];
      customDomains = [];
      freezeState = { active: false, macs: [] };
      setPrefJson('app_rules', appRules);
      setPrefJson('custom_domains', customDomains);
      setPrefJson('freeze_state', freezeState);

      // 2. Clear all Router IP, URL, and MAC filters directly on Huawei router
      await rPost('/api/security/lan-ip-filter', '<?xml version="1.0" encoding="UTF-8"?><request><IPFilters></IPFilters></request>').catch(() => {});
      await rPost('/api/security/url-filter', '<?xml version="1.0" encoding="UTF-8"?><request><urlfilters></urlfilters></request>').catch(() => {});
      await rPost('/api/security/mac-filter', '<?xml version="1.0" encoding="UTF-8"?><request><policy>2</policy><macfilters></macfilters></request>').catch(() => {});

      // 3. Restore Router DHCP to Automatic ISP Default (DnsStatus=1)
      try {
        const dXml = await rGet('/api/dhcp/settings');
        const gw = getTag(dXml, 'DhcpIPAddress') || '192.168.8.1';
        const mask = getTag(dXml, 'DhcpLanNetmask') || '255.255.255.0';
        const start = getTag(dXml, 'DhcpStartIPAddress') || '192.168.8.100';
        const end = getTag(dXml, 'DhcpEndIPAddress') || '192.168.8.200';
        const homeurl = getTag(dXml, 'homeurl') || 'homerouter.cpe';
        await rPost('/api/dhcp/settings', `<?xml version="1.0" encoding="UTF-8"?><request><DhcpIPAddress>${gw}</DhcpIPAddress><DhcpLanNetmask>${mask}</DhcpLanNetmask><DhcpStatus>1</DhcpStatus><DhcpStartIPAddress>${start}</DhcpStartIPAddress><DhcpEndIPAddress>${end}</DhcpEndIPAddress><DhcpLeaseTime>86400</DhcpLeaseTime><DnsStatus>1</DnsStatus><PrimaryDns>${gw}</PrimaryDns><SecondaryDns>${gw}</SecondaryDns><homeurl>${escXml(homeurl)}</homeurl></request>`);
      } catch {}

      // 4. Restore Clean NAT, UPnP, & Disable DMZ override
      await rPost('/api/security/nat', '<?xml version="1.0" encoding="UTF-8"?><request><NATEnable>1</NATEnable><NATType>1</NATType></request>').catch(() => {});
      await rPost('/api/security/upnp', '<?xml version="1.0" encoding="UTF-8"?><request><UpnpStatus>1</UpnpStatus></request>').catch(() => {});
      await rPost('/api/security/dmz', '<?xml version="1.0" encoding="UTF-8"?><request><DmzStatus>0</DmzStatus><DmzIPAddress>192.168.8.100</DmzIPAddress></request>').catch(() => {});

      await refreshAll();
      notify('تمت استعادة طبيعة الراوتر بالكامل بنجاح وفتح الإنترنت لكل الأجهزة!', 'success');
    } catch (e) {
      notify(e.message, 'error');
    }
  }

  document.getElementById('a-btn-emergency')?.addEventListener('click', standaloneEmergencyRestore);
  document.getElementById('a-sys-emergency')?.addEventListener('click', standaloneEmergencyRestore);

  // ---- Clean modal helper for standalone Android reports ----
  function closeModal() {
    document.getElementById('a-modal')?.classList.remove('open');
  }
  function openModal(title, html, onReady) {
    const m = document.getElementById('a-modal');
    if (!m) return;
    document.getElementById('a-modal-title').textContent = title;
    const body = document.getElementById('a-modal-body');
    body.innerHTML = html;
    m.classList.add('open');
    const closeBtn = document.getElementById('a-modal-close');
    if (closeBtn) closeBtn.onclick = closeModal;
    m.onclick = (ev) => { if (ev.target === m) closeModal(); };
    if (typeof onReady === 'function') onReady(body);
  }

  // ---- Smart boost: measure first, audit router deeply, change bands ONLY when proven better with auto rollback ----
  async function measureInternetMs(samples = 5) {
    const times = [];
    for (let i = 0; i < samples; i++) {
      const t0 = performance.now();
      try {
        await fetch('https://www.gstatic.com/generate_204?x=' + Date.now() + i, { mode: 'no-cors', cache: 'no-store' });
        times.push(performance.now() - t0);
      } catch {}
    }
    if (!times.length) return { ok: false, avg: null, jitter: null, loss: 100 };
    const avg = Math.round(times.reduce((a, b) => a + b, 0) / times.length);
    const jitter = times.length > 1
      ? Math.round(times.slice(1).reduce((a, t, i) => a + Math.abs(t - times[i]), 0) / (times.length - 1))
      : 0;
    return { ok: true, avg, jitter, loss: Math.round(((samples - times.length) / samples) * 100) };
  }

  async function readSignalScore() {
    const [monXml, sigXml, modeXml] = await Promise.all([
      rGet('/api/monitoring/status'), rGet('/api/device/signal'), rGet('/api/net/net-mode')
    ]);
    const nrrsrp = parseNum(getTag(sigXml, 'nrrsrp'));
    const nrsinr = parseNum(getTag(sigXml, 'nrsinr'));
    const rsrp = parseNum(getTag(sigXml, 'rsrp'));
    const sinr = parseNum(getTag(sigXml, 'sinr'));
    const is5g = getTag(monXml, 'EndcStatus') === '1' || nrrsrp !== null;
    const clamp = (v) => Math.max(0, Math.min(100, v));
    const lte = clamp(((sinr ?? -10) + 5) / 25 * 100) * 0.6 + clamp(((rsrp ?? -120) + 120) / 50 * 100) * 0.4;
    let score = lte * 0.55 - 15;
    if (is5g && nrsinr !== null && nrrsrp !== null) {
      score = (clamp((nrsinr + 5) / 30 * 100) * 0.65 + clamp((nrrsrp + 115) / 55 * 100) * 0.35) * 0.8 + lte * 0.1 + 10;
    }
    if (getTag(sigXml, 'scc_pci')) score += 4;
    return {
      score: Math.round(clamp(score)),
      is5g,
      band: getTag(sigXml, 'band') || '--',
      nrsinr,
      nrrsrp,
      nrBw: getTag(sigXml, 'nrdlbandwidth') || '--',
      rsrp,
      sinr,
      hasCa: !!getTag(sigXml, 'scc_pci'),
      hex: getTag(modeXml, 'LTEBand') || '1',
      mode: getTag(modeXml, 'NetworkMode') || '00'
    };
  }

  const latScore = (m) => (m.ok ? Math.max(0, Math.min(100, 100 - Math.max(0, m.avg - 40) * 0.5)) * 0.7 + (100 - m.loss * 12) * 0.3 : 0);

  async function runAndroidSmartTune(deep = false) {
    const btn = document.getElementById('a-btn-boost');
    if (btn) btn.disabled = true;
    notify(deep ? 'فحص عميق: اختبار الترددات المتاحة بالقياس الحقيقي...' : 'ضبط ذكي: قياس الإشارة والبنق وفحص الراوتر...', 'info');
    try {
      const beforeLat = await measureInternetMs(5);

      // 1. Check & fix NAT / UPnP / SIP ALG only if needed (zero drop)
      const [natXml, upnpXml, sipXml, antXml, profXml] = await Promise.all([
        rGet('/api/security/nat').catch(() => ''),
        rGet('/api/security/upnp').catch(() => ''),
        rGet('/api/security/sip').catch(() => ''),
        rGet('/api/device/antenna_set_type').catch(() => ''),
        rGet('/api/dialup/profiles').catch(() => '')
      ]);
      const fixed = [];
      if (getTag(natXml, 'NATType') !== '1') {
        await rPost('/api/security/nat', '<?xml version="1.0" encoding="UTF-8"?><request><NATEnable>1</NATEnable><NATType>1</NATType></request>').catch(() => {});
        fixed.push('Cone NAT');
      }
      if (getTag(upnpXml, 'UpnpStatus') === '0') {
        await rPost('/api/security/upnp', '<?xml version="1.0" encoding="UTF-8"?><request><UpnpStatus>1</UpnpStatus></request>').catch(() => {});
        fixed.push('UPnP');
      }
      if (getTag(sipXml, 'SipStatus') === '1') {
        await rPost('/api/security/sip', '<?xml version="1.0" encoding="UTF-8"?><request><SipStatus>0</SipStatus><SipPort>5060</SipPort></request>').catch(() => {});
        fixed.push('إغلاق SIP ALG');
      }

      const antMode = getTag(antXml, 'antennasettype') || '0';
      const curProfIdx = getTag(profXml, 'CurrentProfile') || '1';
      const curProfBlock = [...String(profXml).matchAll(/<Profile>([\s\S]*?)<\/Profile>/gi)].map((m) => m[1]).find((b) => getTag(b, 'Index') === curProfIdx) || '';
      const ipv4Only = getTag(curProfBlock, 'iptype') === '0';

      // 2. Measure RF signal & decide smartly
      const base = await readSignalScore();
      const baseTotal = Math.round(base.score * 0.55 + latScore(beforeLat) * 0.45);
      const healthy = base.score >= 72 && beforeLat.ok && beforeLat.loss === 0 && base.band !== '40' && base.band !== '28' && (base.is5g || base.score >= 80);

      let scanned = false;
      let bandMsg = `إشارة البرج ممتازة أصلاً (5G جودة ${base.score}/100 • SINR ${base.nrsinr ?? '--'}dB • RSRP ${base.nrrsrp ?? '--'}dBm) — لم يتغيّر التردد حتى لا ينقطع النت`;
      const tested = [];

      if (!healthy || deep) {
        scanned = true;
        tested.push({ hex: base.hex, label: `الحالي (Band ${base.band})`, total: baseTotal, score: base.score, avg: beforeLat.avg, nrsinr: base.nrsinr, current: true });
        let best = { hex: base.hex, total: baseTotal, label: tested[0].label };
        const candidates = [
          { hex: '1', label: 'Band 1 (2100 MHz)' },
          { hex: '5', label: 'Band 1 + 3' },
          { hex: '45', label: 'Band 1 + 3 + 7' },
          { hex: '4', label: 'Band 3 (1800 MHz)' },
          { hex: '7E2880800D5', label: 'تلقائي الراوتر' }
        ];
        for (const c of candidates) {
          if (c.hex.toLowerCase() === String(base.hex).toLowerCase()) continue;
          notify(`اختبار ${c.label}...`, 'info');
          try {
            await applyBandHex(base.mode, c.hex);
            await new Promise((r) => setTimeout(r, 6500));
            const s = await readSignalScore();
            const l = await measureInternetMs(4);
            const total = Math.round(s.score * 0.55 + latScore(l) * 0.45);
            tested.push({ hex: c.hex, label: c.label, total, score: s.score, avg: l.avg, nrsinr: s.nrsinr });
            if (total > best.total) best = { hex: c.hex, total, label: c.label };
          } catch {
            tested.push({ hex: c.hex, label: c.label, total: 0, failed: true });
          }
        }
        tested.sort((a, b) => (b.total || 0) - (a.total || 0));
        const target = best.total >= baseTotal + 5 ? best : { hex: base.hex, total: baseTotal, label: 'الإعداد الأصلي' };
        await applyBandHex(base.mode, target.hex).catch(() => applyBandHex(base.mode, base.hex));
        bandMsg = target.hex.toLowerCase() !== String(base.hex).toLowerCase()
          ? `تم تثبيت ${target.label} لأنه الأفضل فعلياً بالقياس (النقاط ${baseTotal} ← ${target.total})`
          : `تم اختبار ${tested.length} ترددات ولم يتفوق أي بديل بفارق مؤثر، بقي الأفضل (${baseTotal}/100)`;
      } else {
        await refreshTelemetry();
      }

      const afterLat = await measureInternetMs(5);
      const testedHtml = tested.length
        ? `<div class="card-sub" style="margin-top:6px">مقارنة الترددات بالقياس الفعلي</div>` + tested.map((t) =>
            `<div class="row-item" style="font-size:11.5px"><span>${t.label}</span><span class="mono">${t.failed ? 'غير متاح' : `${t.total}/100 | SINR ${t.nrsinr ?? '--'}dB | ${t.avg ?? '--'}ms`}</span></div>`
          ).join('')
        : '';

      const deepBtnHtml = !scanned
        ? `<button class="btn btn-sm" id="a-modal-deep" style="width:100%; margin-top:6px">فحص عميق لكل الترددات (قد ينقطع النت ثوانٍ مع رجوع تلقائي)</button>`
        : '';

      openModal('تقرير الضبط الذكي (قياسات حقيقية)', `
        <div style="display:flex; flex-direction:column; gap:7px">
          <div class="row-item">
            <span style="font-size:12px; font-weight:700">الاستجابة (قبل ← بعد)</span>
            <span class="mono" style="font-size:12px; color:var(--emerald)">${beforeLat.avg ?? '--'}ms ← ${afterLat.avg ?? '--'}ms (فقد ${afterLat.loss}%)</span>
          </div>
          <div class="row-item" style="font-size:12px">
            <span><b>الألعاب و Open NAT:</b> ${fixed.length ? 'تم تفعيل ' + fixed.join(' + ') : 'مضبوطة أصلاً (Cone NAT + UPnP + SIP معطل)'}</span>
          </div>
          <div class="row-item" style="font-size:12px">
            <span><b>الإشارة والترددات:</b> ${bandMsg}</span>
          </div>
          <div class="row-item" style="font-size:12px">
            <span><b>فحص الراوتر:</b> الهوائي ${antMode === '0' ? 'تلقائي' : antMode === '2' ? 'داخلي' : antMode === '1' ? 'خارجي (تأكد من وجود أنتنا)' : 'مختلط'} • APN: ${ipv4Only ? 'IPv4-Only (ممتاز لـ my.shbakh والبنق)' : 'IPv4+IPv6 (قد يمنع my.shbakh عبر IPv6 DNS)'}</span>
          </div>
          ${testedHtml}
          ${deepBtnHtml}
        </div>
      `, (b) => {
        const d = b.querySelector('#a-modal-deep');
        if (d) d.onclick = () => { closeModal(); runAndroidSmartTune(true); };
      });
      notify('اكتمل الضبط الذكي', 'success');
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  document.getElementById('a-btn-boost')?.addEventListener('click', () => runAndroidSmartTune(false));

  // ---- SHBAKH Apex v7.0 Native Android: DualMesh Shield™ + TowerLock AI™ Compass ----
  async function applyAndroidDualMesh(prof) {
    const secXml = await rGet('/api/wlan/multi-security-settings-ex');
    let body = secXml.replace(/^[\s\S]*?<ssids>/i, '<ssids>').replace(/<\/response>[\s\S]*$/i, '');
    body = body.replace(/<ssid>([\s\S]*?)<\/ssid>/gi, (full, inner) => {
      const id = getTag(inner, 'ID');
      let b = inner;
      if (id.includes('Radio.1.Ssid.1')) {
        b = b.replace(/<WifiMode>[\s\S]*?<\/WifiMode>/, `<WifiMode>${escXml(prof.mode24)}</WifiMode>`);
        b = b.replace(/<wifibandwidth>[\s\S]*?<\/wifibandwidth>/, `<wifibandwidth>${escXml(prof.bw24)}</wifibandwidth>`);
        b = b.replace(/<WifiChannel>[\s\S]*?<\/WifiChannel>/, `<WifiChannel>${escXml(prof.ch24)}</WifiChannel>`);
      } else if (id.includes('Radio.2.Ssid.1')) {
        b = b.replace(/<WifiMode>[\s\S]*?<\/WifiMode>/, `<WifiMode>${escXml(prof.mode5)}</WifiMode>`);
        b = b.replace(/<wifibandwidth>[\s\S]*?<\/wifibandwidth>/, `<wifibandwidth>${escXml(prof.bw5)}</wifibandwidth>`);
        b = b.replace(/<WifiChannel>[\s\S]*?<\/WifiChannel>/, `<WifiChannel>${escXml(prof.ch5)}</WifiChannel>`);
        b = b.replace(/<pmf_switch>[\s\S]*?<\/pmf_switch>/, '<pmf_switch>0</pmf_switch>');
      }
      return `<ssid>${b}</ssid>`;
    });
    await rPost('/api/wlan/multi-security-settings-ex', `<?xml version="1.0" encoding="UTF-8"?><request>${body}</request>`);
    await rPost('/api/device/antenna_set_type', '<?xml version="1.0" encoding="UTF-8"?><request><antennasettype>0</antennasettype></request>').catch(() => {});
  }

  document.getElementById('a-apex-dualmesh')?.addEventListener('click', () => {
    const profs = [
      { id: 'max', name: 'MaxRange™ — اختراق الجدران والمدى الأقصى', desc: '2.4G قناة 1 (20MHz) + 5G قناة 36 (80MHz Wi-Fi 6) | للمقوي: قناة 11 و 149', mode24: 'b/g/n/ax', bw24: '20', ch24: '1', mode5: 'a/n/ac/ax', bw5: '80', ch5: '36' },
      { id: 'turbo', name: 'TurboWiFi 6™ — السرعة والألعاب', desc: '2.4G قناة 6 (20MHz) + 5G قناة 44 (80MHz) + Open NAT | للمقوي: قناة 1 و 153', mode24: 'b/g/n/ax', bw24: '20', ch24: '6', mode5: 'a/n/ac/ax', bw5: '80', ch5: '44' },
      { id: 'auto', name: 'AutoMesh™ — إرجاع تلقائي', desc: 'قنوات وعرض نطاق تلقائي بالكامل', mode24: 'b/g/n/ax', bw24: '0', ch24: '0', mode5: 'a/n/ac/ax', bw5: '0', ch5: '0' }
    ];
    const html = profs.map((p) => `
      <div class="row-item" style="flex-direction:column; align-items:stretch; gap:5px">
        <div style="display:flex; justify-content:space-between; align-items:center">
          <strong style="font-size:12px">${p.name}</strong>
          <button class="btn btn-primary btn-sm" data-adm="${p.id}">تطبيق</button>
        </div>
        <div class="card-sub">${p.desc}</div>
      </div>`).join('');
    openModal('DualMesh Shield™ — تقوية إشارة الراوترين', `<div style="display:flex;flex-direction:column;gap:8px">${html}</div>`, (b) => {
      b.querySelectorAll('[data-adm]').forEach((btn) => {
        btn.onclick = async () => {
          const p = profs.find((x) => x.id === btn.dataset.adm);
          btn.disabled = true;
          btn.textContent = 'جاري التطبيق...';
          try {
            await applyAndroidDualMesh(p);
            notify(`تم تطبيق ${p.name} بنجاح!`, 'success');
            closeModal();
          } catch (e) { notify(e.message, 'error'); btn.disabled = false; btn.textContent = 'تطبيق'; }
        };
      });
    });
  });

  let aTowerTimer = null;
  document.getElementById('a-apex-tower')?.addEventListener('click', () => {
    let baseSinr = null;
    let peakScore = 0;
    const tick = async (bodyEl) => {
      if (!document.getElementById('a-modal')?.classList.contains('open')) {
        if (aTowerTimer) { clearInterval(aTowerTimer); aTowerTimer = null; }
        return;
      }
      try {
        const s = await readSignalScore();
        if (baseSinr === null && s.nrsinr !== null) baseSinr = s.nrsinr;
        if (s.score > peakScore) peakScore = s.score;
        const delta = (baseSinr !== null && s.nrsinr !== null) ? +(s.nrsinr - baseSinr).toFixed(1) : 0;
        const msg = delta >= 2
          ? `تحسّن +${delta}dB! هذا الاتجاه أقوى — ثبّت الراوتر هنا`
          : delta <= -2
            ? `أضعف هنا (${delta}dB) — أرجع الراوتر للاتجاه السابق`
            : s.score >= 90 ? 'نقطة ذهبية مثالية لإشارة 5G!' : 'حرّك الراوتر ببطء قرب النافذة لمراقبة تحسن SINR';
        bodyEl.innerHTML = `
          <div style="display:flex; flex-direction:column; gap:7px">
            <div class="banner ${delta >= 2 || s.score >= 90 ? 'banner-ok' : 'banner-warn'}">${msg}</div>
            <div class="row-item"><span>جودة الإشارة الآن</span><strong class="mono">${s.score}/100 (${s.is5g ? '5G' : '4G'})</strong></div>
            <div class="row-item"><span>5G SINR / RSRP</span><strong class="mono">${s.nrsinr ?? '--'} dB / ${s.nrrsrp ?? '--'} dBm</strong></div>
            <div class="row-item"><span>التردد وعرض النطاق</span><strong class="mono">Band ${s.band} • ${s.nrBw}</strong></div>
            <div class="row-item"><span>أعلى ذروة • فرق التحريك</span><strong class="mono">${peakScore}/100 • ${delta >= 0 ? '+' : ''}${delta}dB</strong></div>
          </div>`;
      } catch {}
    };
    if (aTowerTimer) clearInterval(aTowerTimer);
    openModal('TowerLock AI™ — موجّه موضع الراوتر الحي', '<div class="card-sub">جاري قياس الإشارة...</div>', (bodyEl) => {
      tick(bodyEl);
      aTowerTimer = setInterval(() => tick(bodyEl), 1800);
    });
  });
  document.getElementById('a-apex-routers')?.addEventListener('click', () => {
    const supported = [
      ['Huawei 5G CPE (H122-373 / H112 / B818)', 'دعم كامل 100%', 'tag-success', 'قفل ترددات 5G/4G + جدار عتادي + DualMesh + NAT + SMS + جدولة'],
      ['Brovi / Zowee 5G CPE 5 (H155-381 / H158)', 'دعم كامل 95%', 'tag-success', 'قراءة 5G + قفل الترددات + Wi-Fi 6 + Open NAT + الأجهزة + إعادة التشغيل'],
      ['MikroTik RouterOS v7 (REST API)', 'دعم كامل 90%', 'tag-success', 'REST API: موارد + LTE/5G + DHCP + Queues + إعادة التشغيل (عبر الكمبيوتر)'],
      ['OpenWrt & GL.iNet (Flint 2 / Spitz AX)', 'دعم متوسط 85%', 'tag-accent', 'uBUS JSON-RPC: لوحة + أجهزة + إعادة تشغيل + توافق SQM (عبر الكمبيوتر)'],
      ['Huawei AX3 / Mesh 3 (HarmonyOS)', 'دعم متوسط 75%', 'tag-accent', 'JSON API: نظام + أجهزة + خطة منع تداخل DualMesh (عبر الكمبيوتر)'],
      ['ZTE 5G CPE (MC801A / MC888 / MC889)', 'دعم متوسط 75%', 'tag-accent', 'قراءة إشارة 5G/4G + قفل ترددات GoForm + الأجهزة + إعادة التشغيل (عبر الكمبيوتر)'],
      ['Nokia FastMile 5G (3.1 / 3.2)', 'دعم متوسط 70%', 'tag-accent', 'قراءة إشارة 5G/4G عبر CGI JSON + موجّه البرج (عبر الكمبيوتر)'],
      ['TP-Link 5G & Archer (NX200 / AX55 / MR600)', 'دعم متوسط 60%', 'tag-accent', 'كشف تلقائي + DualMesh + أجهزة + إعادة تشغيل + PulseEngine (عبر الكمبيوتر)'],
      ['أي راوتر منزلي / ألياف (Universal Mode)', 'دعم قليل 35%', 'tag-neutral', 'PulseEngine للبنق + DNS + AdBlock + NovaPortal my.shbakh (عبر الكمبيوتر)']
    ];
    const upcoming = [
      ['OPPO 5G CPE (T1a / T2)', 'دعم متوسط قريباً'],
      ['ASUS ROG / RT-AX (ASUSWRT Merlin)', 'دعم كامل قريباً'],
      ['Ubiquiti UniFi (UDM / UCG)', 'دعم كامل قريباً']
    ];
    const sHtml = supported.map(([n, lv, cls, d]) => `
      <div class="row-item" style="flex-direction:column;align-items:stretch;gap:3px">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:6px"><strong style="font-size:11.5px">${n}</strong><span class="tag ${cls}">${lv}</span></div>
        <div class="card-sub">${d}</div>
      </div>`).join('');
    const uHtml = upcoming.map(([n, lv]) => `<div class="row-item" style="font-size:11.5px"><span>${n}</span><span class="tag tag-warning">${lv}</span></div>`).join('');
    openModal('RouterCore™ — الراوترات المدعومة والقادمة', `<div style="display:flex;flex-direction:column;gap:6px"><div class="card-sub">المدعومة حالياً:</div>${sHtml}<div class="card-sub" style="margin-top:6px">قريباً:</div>${uHtml}</div>`);
  });

  function renderStandaloneSnaps() {
    const box = document.getElementById('a-snap-list');
    if (!box) return;
    if (!standaloneSnapshots.length) {
      box.innerHTML = `<div class="empty-state">لا توجد نقاط محفوظة بعد.</div>`;
      return;
    }
    box.innerHTML = standaloneSnapshots.map((s) => `
      <div class="row-item">
        <div>
          <div style="font-size:12.5px; font-weight:700">${s.name}</div>
          <div class="card-sub mono">قناع: ${s.hex}</div>
        </div>
        <div style="display:flex; gap:5px">
          <button class="btn btn-primary btn-sm" data-asnap="${s.id}">استعادة</button>
          <button class="btn btn-sm btn-danger" data-asnap-del="${s.id}">${icon('trash', 12)}</button>
        </div>
      </div>
    `).join('');
    box.querySelectorAll('[data-asnap]').forEach((b) => {
      b.onclick = async () => {
        const snap = standaloneSnapshots.find((x) => x.id === b.dataset.asnap);
        if (!snap) return;
        b.disabled = true;
        try {
          await applyBandHex(snap.mode || '00', snap.hex || '1');
          await rPost('/api/security/nat', `<?xml version="1.0" encoding="UTF-8"?><request><NATEnable>1</NATEnable><NATType>${snap.coneNat ? '1' : '0'}</NATType></request>`).catch(() => {});
          notify('تمت استعادة نقطة الإعدادات المحفوظة!', 'success');
        } catch (err) { notify(err.message, 'error'); }
        finally { b.disabled = false; }
      };
    });
    box.querySelectorAll('[data-asnap-del]').forEach((b) => {
      b.onclick = () => {
        standaloneSnapshots = standaloneSnapshots.filter((x) => x.id !== b.dataset.asnapDel);
        setPrefJson('router_snapshots', standaloneSnapshots);
        renderStandaloneSnaps();
      };
    });
  }

  document.getElementById('a-snap-save')?.addEventListener('click', async () => {
    const inp = document.getElementById('a-snap-name');
    try {
      const nmXml = await rGet('/api/net/net-mode');
      const natXml = await rGet('/api/security/nat').catch(() => '');
      standaloneSnapshots.unshift({
        id: 's' + Date.now(),
        name: (inp?.value || '').trim() || 'إعداد 5G المحفوظ',
        mode: getTag(nmXml, 'NetworkMode') || '00',
        hex: getTag(nmXml, 'LTEBand') || '1',
        coneNat: getTag(natXml, 'NATType') !== '0'
      });
      standaloneSnapshots = standaloneSnapshots.slice(0, 10);
      setPrefJson('router_snapshots', standaloneSnapshots);
      if (inp) inp.value = '';
      renderStandaloneSnaps();
      notify('تم حفظ نقطة الاستعادة في هاتفك', 'success');
    } catch (e) { notify(e.message, 'error'); }
  });

  document.getElementById('a-apex-ping')?.addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    btn.disabled = true;
    notify('جاري قياس بنق الجوال (الراوتر + الإنترنت)...', 'info');
    try {
      const r0 = performance.now();
      await rGet('/api/monitoring/status').catch(() => '');
      const routerMs = Math.round(performance.now() - r0);
      const netRes = await measureInternetMs(6);
      const dnsPresets = [
        { id: 'stc', lbl: 'STC الرياض', p: '84.235.6.55', s: '84.235.57.230' },
        { id: 'q9', lbl: 'Quad9 الخليج', p: '9.9.9.9', s: '149.112.112.112' },
        { id: 'cf', lbl: 'Cloudflare', p: '1.1.1.1', s: '1.0.0.1' },
        { id: 'auto', lbl: 'تلقائي الراوتر', p: '', s: '' }
      ];
      const dnsBtns = dnsPresets.map((d) => `<button class="btn btn-sm" data-aqdns="${d.id}" style="flex:1">${d.lbl}</button>`).join('');
      openModal('قياس بنق الجوال الحي — SHBAKH Mobile Ping', `
        <div style="display:flex; flex-direction:column; gap:7px">
          <div class="row-item"><span>استجابة الراوتر (Wi-Fi LAN)</span><strong class="mono">${routerMs} ms</strong></div>
          <div class="row-item"><span>استجابة الإنترنت (متوسط 6 قياسات)</span><strong class="mono">${netRes.avg ?? '--'} ms</strong></div>
          <div class="row-item"><span>التذبذب (Jitter)</span><strong class="mono">${netRes.jitter ?? '--'} ms</strong></div>
          <div class="row-item"><span>فقد الحزم (Packet Loss)</span><strong class="mono">${netRes.loss}%</strong></div>
          <div class="banner ${netRes.loss === 0 && (netRes.avg || 999) <= 120 ? 'banner-ok' : 'banner-warn'}">
            ${netRes.loss > 0 ? 'يوجد فقد حزم في الواي فاي — جرّب الاقتراب من الراوتر أو تفعيل MaxRange™ في DualMesh' : 'اتصال الجوال مستقر وسليم بدون فقد حزم!'}
          </div>
          <div class="card-sub" style="margin-top:4px">تبديل سريع لـ DNS الراوتر مباشرة من الجوال:</div>
          <div style="display:flex; gap:5px; flex-wrap:wrap">${dnsBtns}</div>
        </div>`, (b) => {
          b.querySelectorAll('[data-aqdns]').forEach((el) => {
            el.onclick = async () => {
              const pick = dnsPresets.find((x) => x.id === el.dataset.aqdns);
              el.disabled = true;
              try {
                const dXml = await rGet('/api/dhcp/settings');
                const gw = getTag(dXml, 'DhcpIPAddress') || '192.168.8.1';
                const mask = getTag(dXml, 'DhcpLanNetmask') || '255.255.255.0';
                const start = getTag(dXml, 'DhcpStartIPAddress') || '192.168.8.100';
                const end = getTag(dXml, 'DhcpEndIPAddress') || '192.168.8.200';
                const homeurl = getTag(dXml, 'homeurl') || 'homerouter.cpe';
                const custom = !!pick.p;
                await rPost('/api/dhcp/settings', `<?xml version="1.0" encoding="UTF-8"?><request><DhcpIPAddress>${gw}</DhcpIPAddress><DhcpLanNetmask>${mask}</DhcpLanNetmask><DhcpStatus>1</DhcpStatus><DhcpStartIPAddress>${start}</DhcpStartIPAddress><DhcpEndIPAddress>${end}</DhcpEndIPAddress><DhcpLeaseTime>86400</DhcpLeaseTime><DnsStatus>${custom ? '0' : '1'}</DnsStatus><PrimaryDns>${custom ? pick.p : gw}</PrimaryDns><SecondaryDns>${custom ? pick.s : gw}</SecondaryDns><homeurl>${escXml(homeurl)}</homeurl></request>`);
                notify(`تم ضبط DNS الراوتر إلى ${pick.lbl} بنجاح!`, 'success');
                closeModal();
              } catch (err) { notify(err.message, 'error'); el.disabled = false; }
            };
          });
        });
    } catch (e) { notify(e.message, 'error'); }
    finally { btn.disabled = false; }
  });

  document.getElementById('a-apex-intruder')?.addEventListener('click', async () => {
    notify('NetGuard™ يفحص الأجهزة المتصلة بالراوترين...', 'info');
    try {
      await loadDevicesAndSchedules();
      const trustedMacs = new Set(getPrefJson('trusted_macs', []));
      const active = (devices || []).filter((d) => d.active);
      const renderIntruder = () => {
        const rows = active.map((d) => {
          const mac = String(d.mac || '').toUpperCase();
          const tr = trustedMacs.has(mac);
          return `<div class="row-item" style="font-size:11.5px">
            <div><strong>${d.name || d.ip}</strong><div class="card-sub mono">${d.ip} • ${mac}</div></div>
            <div style="display:flex;gap:4px">
              ${tr ? '<span class="tag tag-success">موثوق</span>' : `<button class="btn btn-primary btn-sm" data-atr="${mac}">اعتماد</button>`}
            </div>
          </div>`;
        }).join('');
        openModal('كاشف المتطفلين — NetGuard™', `
          <div style="display:flex;flex-direction:column;gap:6px">
            <div class="card-sub">الأجهزة النشطة حالياً (${active.length}) — اضغط "اعتماد" للأجهزة المعروفة، وللحظر استخدم تبويب الأجهزة.</div>
            ${rows || '<div class="card-sub">لا توجد أجهزة نشطة</div>'}
          </div>`, (b) => {
            b.querySelectorAll('[data-atr]').forEach((el) => {
              el.onclick = () => {
                trustedMacs.add(el.dataset.atr);
                setPrefJson('trusted_macs', [...trustedMacs]);
                notify('تم اعتماد الجهاز كموثوق', 'success');
                renderIntruder();
              };
            });
          });
      };
      renderIntruder();
    } catch (e) { notify(e.message, 'error'); }
  });

  document.getElementById('a-apex-help')?.addEventListener('click', () => {
    const items = [
      ['PulseEngine™ الذكي (آمن بدون قطع)', 'يقيس إشارة 5G وبنق جوالك ويفعّل Open NAT للألعاب. لا يغيّر التردد إلا إذا كانت الإشارة ضعيفة أو اخترت الفحص العميق (مع رجوع تلقائي).'],
      ['DualMesh™ (تقوية الراوترين)', 'يضبط قناة 2.4GHz و 5GHz بدون تعارض بين الراوتر الأساسي والمقوي (MaxRange لاختراق الجدران أو TurboWiFi 6 للألعاب). يحدّث الواي فاي 2 ثانية فقط.'],
      ['TowerLock™ (موجّه موضع الراوتر)', 'احمل جوالك بيدك وحرّك الراوتر — يعرض لك تحسن SINR بالـ +dB لحظة بلحظة لإيجاد أقوى مكان لإشارة 5G.'],
      ['بنق الجوال و DNS السريع', 'يقيس بنق الواي فاي للراوتر والإنترنت وفقد الحزم، ويتيح لك تغيير DNS الراوتر (STC / Quad9 / Cloudflare / تلقائي) بضغطة زر.'],
      ['NetGuard™ (كاشف المتطفلين)', 'يعرض الأجهزة المتصلة بالراوتر الأساسي والمقوي لتمييز الأجهزة الموثوقة من الغريبة.'],
      ['زر الطوارئ الآمن', 'يلغي جميع فلاتر الحظر ويعيد DNS الراوتر لطبيعته فوراً بدون فورمات وبدون مسح اسم أو كلمة مرور الواي فاي.'],
      ['الحظر والجدولة (بدون كمبيوتر)', 'يعمل مباشرة داخل نواة الراوتر فيحجب التطبيقات أو المواقع أو يجدول قطع النت حتى والكمبيوتر مطفأ.']
    ];
    const html = items.map(([t, d]) => `<div class="row-item" style="flex-direction:column;align-items:stretch;gap:3px"><strong style="font-size:12px">${t}</strong><div class="card-sub" style="line-height:1.5">${d}</div></div>`).join('');
    openModal('دليل شرح كل زر وميزة — SHBAKH v8.5', `<div style="display:flex;flex-direction:column;gap:6px">${html}</div>`);
  });

  function openFirstRunRouterSetup() {
    openModal('ربط تطبيق SHBAKH بالراوتر (مرة واحدة)', `
      <div style="display:flex; flex-direction:column; gap:9px">
        <div class="card-sub">أدخل عنوان الراوتر وكلمة مرور لوحة التحكم (المطبوعة أسفل الراوتر) لبدء التحكم المباشر دون الحاجة للكمبيوتر. تُحفظ بأمان على جوالك فقط.</div>
        <input type="text" id="a-setup-host" class="input mono" value="${cfg.host || 'http://192.168.8.1'}" placeholder="http://192.168.8.1" />
        <input type="password" id="a-setup-pass" class="input mono" placeholder="كلمة مرور الراوتر..." />
        <button class="btn btn-primary" id="a-setup-save" style="width:100%">حفظ والاتصال بالراوتر الآن</button>
      </div>
    `, (b) => {
      b.querySelector('#a-setup-save').onclick = async (ev) => {
        const host = b.querySelector('#a-setup-host').value.trim() || 'http://192.168.8.1';
        const pass = b.querySelector('#a-setup-pass').value;
        if (!pass) return notify('أدخل كلمة مرور الراوتر أولاً', 'error');
        ev.currentTarget.disabled = true;
        cfg.host = host;
        cfg.password = pass;
        setPrefJson('router_cfg', cfg);
        closeModal();
        notify('تم حفظ البيانات — جاري الاتصال بالراوتر...', 'info');
        await refreshAll();
      };
    });
  }

  async function refreshAll() {
    renderStandaloneApps();
    renderCustomDomains();
    renderStandaloneSnaps();
    if (!cfg.password) {
      document.getElementById('a-status-banner').className = 'banner banner-warn';
      document.getElementById('a-banner-txt').textContent = 'أدخل كلمة مرور الراوتر مرة واحدة لربط التطبيق';
      openFirstRunRouterSetup();
      return;
    }
    await refreshTelemetry();
    loadDevicesAndSchedules();
  }

  if (unlockedSession) refreshAll();
  setInterval(() => {
    if (unlockedSession && cfg.password && document.getElementById('ap-home').classList.contains('active')) {
      refreshTelemetry();
    }
  }, 3500);
})();

