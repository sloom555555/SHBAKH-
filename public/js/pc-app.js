// SHBAKH v3.0 — Windows Desktop Application Controller (Zero Emojis, Full Keyboard & Theme Support)

(function () {
  const { icon, hydrateIcons } = window.SHBAKH_ICONS;
  const { startClock, SignalAudioMeter, notify, applyTheme } = window.SHBAKH_UTILS;
  const api = window.shbakhApi;

  hydrateIcons();

  const state = {
    serverInfo: null,
    telemetry: null,
    devices: [],
    wifiSec: null,
    schedules: [],
    dnsStatus: null,
    secondaryRouter: null,
    domainRules: [],
    discoveredRelated: [],
    discoveredSelected: new Set(),
    networkApps: [],
    pcAppRules: [],
    runningPcApps: [],
    watchdog: {},
    activeScene: 'normal',
    focusTimer: { active: false },
    selectedBands: new Set([1]),
    domSelectedIps: new Set(),
    appCat: 'all',
    pcSearch: '',
    devSearch: '',
    trafficHistory: Array.from({ length: 38 }, () => ({ dl: 0, ul: 0 }))
  };

  const audioMeter = new SignalAudioMeter();

  // Native Electron Window Controls
  if (window.shbakhDesktop && window.shbakhDesktop.isElectron) {
    document.body.classList.add('is-electron');
    document.getElementById('win-min-btn')?.addEventListener('click', () => window.shbakhDesktop.minimize());
    document.getElementById('win-max-btn')?.addEventListener('click', () => window.shbakhDesktop.maximize());
    document.getElementById('win-tray-btn')?.addEventListener('click', () => window.shbakhDesktop.hideToTray());
    document.getElementById('win-close-btn')?.addEventListener('click', () => window.shbakhDesktop.hideToTray());
  }

  startClock({
    clockEl: document.getElementById('top-clock'),
    hijriEl: document.getElementById('top-hijri'),
    gregEl: document.getElementById('top-greg')
  });

  // Theme Toggle (Dark / Light)
  function syncThemeButton(theme) {
    const isLight = theme === 'light';
    document.getElementById('theme-ico').innerHTML = icon(isLight ? 'moon' : 'sun', 15);
    document.getElementById('theme-lbl').textContent = isLight ? 'المظهر الداكن' : 'المظهر الفاتح';
    drawTrafficChart();
  }
  syncThemeButton(document.documentElement.getAttribute('data-theme'));

  document.getElementById('btn-theme-toggle').addEventListener('click', () => {
    const cur = document.documentElement.getAttribute('data-theme');
    const next = applyTheme(cur === 'dark' ? 'light' : 'dark');
    syncThemeButton(next);
    api.saveUiPrefs({ theme: next }).catch(() => {});
  });

  // Navigation + Keyboard Shortcuts (Ctrl+1..6, Ctrl+D, Ctrl+R, Esc)
  const PAGE_ORDER = ['overview', 'cellular', 'filtering', 'pcapps', 'devices', 'system'];
  function switchPage(pageId) {
    document.querySelectorAll('.nav-item').forEach((b) => b.classList.toggle('active', b.dataset.page === pageId));
    document.querySelectorAll('.page-view').forEach((p) => p.classList.toggle('active', p.id === `page-${pageId}`));
    if (pageId === 'pcapps') loadPcApps();
    if (pageId === 'devices') api.getDevices().then((r) => {
      state.devices = r.devices;
      if (r.topology && state.secondaryRouter) state.secondaryRouter.topology = r.topology;
      renderDevices();
      renderSecondaryRouter();
    }).catch(() => {});
    if (pageId === 'overview') setTimeout(drawTrafficChart, 20);
  }

  document.querySelectorAll('.nav-item').forEach((btn) => {
    btn.addEventListener('click', () => switchPage(btn.dataset.page));
  });

  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeModal();
    if (e.ctrlKey && !e.shiftKey && !e.altKey) {
      const idx = parseInt(e.key, 10);
      if (idx >= 1 && idx <= 6) {
        e.preventDefault();
        switchPage(PAGE_ORDER[idx - 1]);
      } else if (e.key.toLowerCase() === 'd') {
        e.preventDefault();
        document.getElementById('btn-theme-toggle').click();
      } else if (e.key.toLowerCase() === 'l') {
        e.preventDefault();
        document.getElementById('btn-lock-app')?.click();
      } else if (e.key.toLowerCase() === 'r') {
        e.preventDefault();
        init();
        notify('تم تحديث البيانات', 'info');
      }
    }
  });

  // Sub-tabs in Filtering, Devices & System pages
  document.querySelectorAll('[data-fsub]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const sub = btn.dataset.fsub;
      document.querySelectorAll('[data-fsub]').forEach((b) => b.classList.toggle('active', b === btn));
      document.getElementById('fsub-domains').style.display = sub === 'domains' ? 'block' : 'none';
      document.getElementById('fsub-netapps').style.display = sub === 'netapps' ? 'flex' : 'none';
      document.getElementById('fsub-adblock').style.display = sub === 'adblock' ? 'flex' : 'none';
      document.getElementById('fsub-inspector').style.display = sub === 'inspector' ? 'grid' : 'none';
      document.getElementById('fsub-logs').style.display = sub === 'logs' ? 'block' : 'none';
      if (sub === 'adblock') renderAdBlocker();
    });
  });

  document.querySelectorAll('[data-dsub]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const sub = btn.dataset.dsub;
      document.querySelectorAll('[data-dsub]').forEach((b) => b.classList.toggle('active', b === btn));
      document.getElementById('dsub-list').style.display = sub === 'list' ? 'block' : 'none';
      document.getElementById('dsub-portal').style.display = sub === 'portal' ? 'flex' : 'none';
      document.getElementById('dsub-schedules').style.display = sub === 'schedules' ? 'block' : 'none';
      if (sub === 'portal') renderMemberPortal();
      if (sub === 'schedules') {
        api.getSchedules().then((r) => { state.schedules = r.schedules || []; renderSchedules(); }).catch(() => {});
      }
    });
  });

  document.querySelectorAll('[data-ssub]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const sub = btn.dataset.ssub;
      document.querySelectorAll('[data-ssub]').forEach((b) => b.classList.toggle('active', b === btn));
      document.getElementById('ssub-wifi').style.display = sub === 'wifi' ? 'grid' : 'none';
      document.getElementById('ssub-diag').style.display = sub === 'diag' ? 'grid' : 'none';
      document.getElementById('ssub-sms').style.display = sub === 'sms' ? 'grid' : 'none';
      document.getElementById('ssub-prefs').style.display = sub === 'prefs' ? 'grid' : 'none';
      if (sub === 'diag') loadPingList();
      if (sub === 'sms') loadSmsList();
    });
  });

  document.getElementById('btn-open-mobile-pair').addEventListener('click', () => {
    switchPage('system');
    document.querySelector('[data-ssub="sms"]').click();
  });

  // Modal Helpers
  function openModal(title, html, onReady) {
    document.getElementById('modal-heading').textContent = title;
    const content = document.getElementById('modal-content');
    content.innerHTML = html;
    document.getElementById('app-modal').classList.add('open');
    if (onReady) onReady(content);
  }
  function closeModal() {
    document.getElementById('app-modal').classList.remove('open');
  }
  document.getElementById('modal-close').addEventListener('click', closeModal);
  document.getElementById('app-modal').addEventListener('click', (e) => {
    if (e.target.id === 'app-modal') closeModal();
  });

  // Countdown Timer Ticker
  setInterval(() => {
    const pill = document.getElementById('timer-pill');
    const stopBtn = document.getElementById('btn-stop-timer');
    if (state.focusTimer?.active && state.focusTimer?.endsAt) {
      const rem = Math.max(0, Math.floor((state.focusTimer.endsAt - Date.now()) / 1000));
      const mm = String(Math.floor(rem / 60)).padStart(2, '0');
      const ss = String(rem % 60).padStart(2, '0');
      pill.style.display = 'inline-flex';
      stopBtn.style.display = 'inline-flex';
      pill.textContent = `${state.focusTimer.label}: ${mm}:${ss}`;
    } else {
      pill.style.display = 'none';
      stopBtn.style.display = 'none';
    }
  }, 1000);

  // Render Readiness & Filter Status Banner
  function renderStatusBanner() {
    const banner = document.getElementById('engine-status-banner');
    const text = document.getElementById('engine-banner-text');
    const actions = document.getElementById('engine-banner-actions');
    const routerTag = document.getElementById('router-dns-state-tag');

    const isAdmin = !!state.serverInfo?.isAdmin;
    const dnsUp = !!state.dnsStatus?.running;
    const routerPointed = !!state.wifiSec?.dhcp?.routerDnsPointedToApp || !!state.dnsStatus?.routerDhcpAutoEnabled;
    const hwRules = state.dnsStatus?.hardwarePacketRules || 0;
    const hwMax = state.dnsStatus?.maxHardwareRules || 32;
    const pcH = state.serverInfo?.pcHealth || {};

    const sumPcIpEl = document.getElementById('sum-pc-ip');
    if (sumPcIpEl && pcH.ip) {
      sumPcIpEl.textContent = `${pcH.ip} (${pcH.linkSpeed || 'Ethernet'}${pcH.hasBrokenDns ? ' • DNS يحتاج إصلاح' : ''})`;
      sumPcIpEl.style.color = !pcH.hasBrokenDns ? 'var(--emerald)' : 'var(--amber)';
    }

    // 0. Detect Router Factory Reset / Password Mismatch and offer 1-Click Inline Reconnect + Auto-Tune!
    if (state.telemetry?.error) {
      banner.className = 'banner banner-warn';
      text.textContent = `تنبيه الراوتر (${state.telemetry.error}): إذا قمت بعمل ريست للراوتر، أدخل كلمة المرور المطبوعة أسفل الراوتر لربطه وتقوية الـ 4G/5G وتفعيل Open NAT تلقائياً:`;
      actions.innerHTML = `
        <input type="password" id="inline-router-pass" class="input" placeholder="كلمة مرور الراوتر..." style="width:170px; height:32px; font-size:12px" />
        <button class="btn btn-primary btn-sm" id="btn-inline-router-save">ربط وضبط 4G/5G تلقائياً</button>
      `;
      document.getElementById('btn-inline-router-save').onclick = async () => {
        const pw = document.getElementById('inline-router-pass').value.trim();
        if (!pw) return notify('أدخل كلمة مرور الراوتر أولاً', 'error');
        const btn = document.getElementById('btn-inline-router-save');
        btn.disabled = true;
        btn.textContent = 'جاري الربط وتقوية 4G/5G...';
        try {
          await api.saveCredentials({ password: pw });
          notify('تم ربط الراوتر وتثبيت أقوى ترددات 4G+ و 5G وتفعيل Open NAT بنجاح!', 'success');
          await init();
        } catch (e) {
          notify(e.message, 'error');
          btn.disabled = false;
          btn.textContent = 'ربط وضبط 4G/5G تلقائياً';
        }
      };
      return;
    }

    // 0b. Highlight ONLY real PC issues (broken DNS / AFD 64KB cap / RSC) — never false-alarm on normal DHCP!
    if (pcH.hasBrokenDns || pcH.rscEnabled) {
      banner.className = 'banner banner-warn';
      text.textContent = 'تم رصد إعدادات تسبب بطء التحميل أو لاق الألعاب على الكمبيوتر (DNS غير سليم أو قيد 64KB). اضغط الزر لضبطها فوراً:';
      actions.innerHTML = `<button class="btn btn-primary btn-sm" id="btn-banner-boost-now">إصلاح وضبط الشبكة الآن</button>`;
      document.getElementById('btn-banner-boost-now').onclick = () => runFullNetworkBoost(false);
      return;
    }

    if (state.serverInfo && state.dnsStatus && state.dnsStatus.hardwarePacketRules === undefined) {
      banner.className = 'banner banner-warn';
      text.textContent = 'تم تثبيت تحديث محرك حظر الحزم الفعلي ودعم الراوتر المقوي بنجاح؛ اضغط زر إعادة التشغيل لتفعيل المحرك الجديد في الذاكرة.';
      actions.innerHTML = `<button class="btn btn-primary btn-sm" id="btn-elevate-now">إعادة تشغيل المحرك المحدث الآن</button>`;
      document.getElementById('btn-elevate-now').onclick = async () => {
        try { await api.elevateAsAdmin(); notify('جاري إعادة تشغيل البرنامج بالنسخة المحدثة...', 'info'); } catch (e) { notify(e.message, 'error'); }
      };
      return;
    }

    if (routerTag) {
      routerTag.textContent = routerPointed ? 'معمم على الراوترين بالكامل' : 'حظر النواة جاهز (DNS اختياري)';
      routerTag.className = `tag ${routerPointed ? 'tag-success' : 'tag-warning'}`;
    }

    if (!dnsUp) {
      banner.className = hwRules > 0 ? 'banner banner-ok' : 'banner banner-warn';
      text.textContent = hwRules > 0
        ? `حظر الحزم الفعلي بنواة الراوتر نشط الآن (${hwRules} / ${hwMax} قاعدة TCP/UDP/QUIC على الراوترين). لتفعيل خادم DNS المحلي وجدار برامج Windows أعد التشغيل كمسؤول.`
        : 'حظر الحزم عبر نواة الراوتر جاهز للعمل فوراً؛ ولتفعيل خادم DNS المحلي (منفذ 53) وجدار برامج Windows شغّل التطبيق كمسؤول.';
      actions.innerHTML = `<button class="btn btn-primary btn-sm" id="btn-elevate-now">إعادة التشغيل كمسؤول (Administrator)</button>`;
      document.getElementById('btn-elevate-now').onclick = async () => {
        try { await api.elevateAsAdmin(); notify('يرجى الموافقة على نافذة صلاحيات Windows...', 'info'); } catch (e) { notify(e.message, 'error'); }
      };
    } else if (!routerPointed) {
      banner.className = 'banner';
      text.textContent = `محرك حجب الحزم بالنواة (${hwRules}/${hwMax}) وخادم DNS المحلي (${state.dnsStatus.localIp}:53) جاهزان. فعّل تعميم DNS الراوتر ليشمل استثناءات الأجهزة الفردية.`;
      actions.innerHTML = `
        <button class="btn btn-primary btn-sm" id="btn-banner-push-dns">تفعيل الفلتر على أجهزة الراوتر</button>
        ${!isAdmin ? '<button class="btn btn-sm" id="btn-elevate-now">صلاحية المسؤول</button>' : ''}
      `;
      document.getElementById('btn-banner-push-dns').onclick = () => document.getElementById('btn-enable-router-dns').click();
      if (!isAdmin && document.getElementById('btn-elevate-now')) {
        document.getElementById('btn-elevate-now').onclick = () => api.elevateAsAdmin().catch((e) => notify(e.message, 'error'));
      }
    } else {
      banner.className = 'banner banner-ok';
      text.textContent = `الحظر الحقيقي الشامل نشط على الراوتر الأساسي والمقوي — نواة الحزم (${hwRules}/${hwMax} قاعدة) + خادم DNS (${state.dnsStatus.localIp}:53) + منع تجاوز Google DNS.`;
      actions.innerHTML = !isAdmin ? `<button class="btn btn-sm" id="btn-elevate-now">تشغيل كمسؤول لجدار Windows</button>` : '';
      if (!isAdmin && document.getElementById('btn-elevate-now')) {
        document.getElementById('btn-elevate-now').onclick = () => api.elevateAsAdmin().catch((e) => notify(e.message, 'error'));
      }
    }
  }

  function renderGeo(gw) {
    if (!gw) return;
    document.getElementById('top-weather-ico').innerHTML = icon(gw.weatherIcon || 'sun', 14);
    document.getElementById('top-city').textContent = gw.city;
    document.getElementById('top-temp').textContent = `${gw.tempC}°C`;
  }

  document.getElementById('top-loc-chip').addEventListener('click', async () => {
    const city = prompt('أدخل اسم المدينة (أو اتركه فارغاً للتحديد التلقائي):', '');
    if (city === null) return;
    const res = await api.saveUiPrefs({ cityOverride: city.trim() });
    renderGeo(res.geoWeather);
  });

  function renderTelemetry(t) {
    if (!t || t.error) return;
    state.telemetry = t;
    audioMeter.updateScore(t.qualityScore);

    document.getElementById('nav-net-pill').textContent = t.is5G ? '5G' : '4G';
    document.getElementById('ov-net-tag').textContent = t.networkBadge;
    document.getElementById('ov-net-tag').className = `tag ${t.is5G ? 'tag-success' : 'tag-warning'}`;
    document.getElementById('ov-quality').textContent = `${t.qualityScore}%`;

    const bars = t.is5G ? t.bars5G : t.bars4G;
    document.querySelectorAll('#ov-sig-bars span').forEach((s, i) => s.classList.toggle('on', i < bars));

    const sinr = t.is5G && t.rf.nrsinr !== null ? t.rf.nrsinr : t.rf.sinr;
    const rsrp = t.is5G && t.rf.nrrsrp !== null ? t.rf.nrrsrp : t.rf.rsrp;
    document.getElementById('ov-sinr').textContent = sinr !== null ? `${sinr > 0 ? '+' : ''}${sinr} dB` : '--';
    document.getElementById('ov-rsrp').textContent = rsrp !== null ? `${rsrp} dBm` : '--';

    document.getElementById('ov-dl').innerHTML = `${t.traffic.dlMbps.toFixed(2)} <small style="font-size:13px; font-weight:500">Mbps</small>`;
    document.getElementById('ov-ul').innerHTML = `${t.traffic.ulMbps.toFixed(2)} <small style="font-size:13px; font-weight:500">Mbps</small>`;
    document.getElementById('ov-peak-dl').textContent = `${t.traffic.peakDlMbps} Mbps`;
    document.getElementById('ov-peak-ul').textContent = `${t.traffic.peakUlMbps} Mbps`;
    document.getElementById('ov-today-gb').innerHTML = `${t.traffic.todayGB} <small style="font-size:13px; font-weight:500">GB اليوم</small>`;
    document.getElementById('ov-month-tb').textContent = `${t.traffic.monthTB} TB`;
    document.getElementById('ov-life-tb').textContent = `${t.traffic.lifetimeTB} TB`;
    document.getElementById('ov-carrier').textContent = t.rf.carrier || 'STC KSA';
    document.getElementById('top-wan-ip').textContent = t.device.wanIp || 'غير متصل';

    // Monthly Data Quota Progress Bar
    const qWrap = document.getElementById('ov-quota-wrap');
    if (qWrap && t.traffic?.quota) {
      const q = t.traffic.quota;
      if (q.enabled) {
        qWrap.style.display = 'block';
        document.getElementById('ov-quota-lbl').textContent = `باقة ${q.limitValue} ${q.limitUnit}`;
        document.getElementById('ov-quota-pct').textContent = `${q.usedPercent}%`;
        const bar = document.getElementById('ov-quota-bar');
        bar.style.width = `${q.usedPercent}%`;
        bar.className = `quota-fill ${q.usedPercent >= 95 ? 'over' : q.usedPercent >= (q.threshold || 85) ? 'warn' : ''}`;
      } else {
        qWrap.style.display = 'none';
      }
      if (document.activeElement !== document.getElementById('dp-val')) {
        document.getElementById('dp-enable').checked = !!q.enabled;
        document.getElementById('dp-val').value = q.limitValue || 500;
        document.getElementById('dp-unit').value = q.limitUnit || 'GB';
        document.getElementById('dp-day').value = q.startDay || 1;
      }
    }

    document.getElementById('sum-band').textContent = t.bandConfig.isDefaultAll
      ? 'تلقائي'
      : `B${t.bandConfig.lockedBands.join(' + B')}`;
    document.getElementById('sum-tower').textContent = `eNB ${t.rf.enodeb || '--'} / S${t.rf.sector ?? '--'}`;

    state.trafficHistory.push({ dl: t.traffic.dlMbps, ul: t.traffic.ulMbps });
    if (state.trafficHistory.length > 42) state.trafficHistory.shift();
    drawTrafficChart();

    // Cellular RF Tables
    document.getElementById('cell-5g-tag').textContent = t.is5G ? 'متصل (5G NR)' : 'غير متصل';
    document.getElementById('cell-5g-tag').className = `tag ${t.is5G ? 'tag-success' : 'tag-danger'}`;
    document.getElementById('cell-enb-tag').textContent = `eNodeB ${t.rf.enodeb || '--'} • PCI ${t.rf.pci || '--'}`;

    const rows5g = [
      ['قوة إشارة 5G (RSRP)', t.rf.nrrsrp !== null ? `${t.rf.nrrsrp} dBm` : 'غير متصل'],
      ['نقاء إشارة 5G (SINR)', t.rf.nrsinr !== null ? `${t.rf.nrsinr > 0 ? '+' : ''}${t.rf.nrsinr} dB` : 'غير متصل'],
      ['جودة إشارة 5G (RSRQ)', t.rf.nrrsrq !== null ? `${t.rf.nrrsrq} dB` : '--'],
      ['عرض النطاق الترددي', t.rf.nrdlbandwidth || '--'],
      ['رقم القناة (NR EARFCN)', t.rf.nrearfcn || '--'],
      ['التردد الفعلي', t.rf.nrdlfreq || '--']
    ];
    document.getElementById('cell-5g-list').innerHTML = rows5g
      .map(([k, v]) => `<div class="row-item"><span class="card-sub">${k}</span><strong class="mono">${v}</strong></div>`)
      .join('');

    const rows4g = [
      ['التردد الحامل الأساسي', `Band ${t.rf.band4G || '--'} (${t.rf.dlBandwidth4G || '--'})`],
      ['الدمج الرباعي الثانوي (CA)', t.rf.sccPci || 'غير مفعل'],
      ['قوة الإشارة (RSRP / RSSI)', `${t.rf.rsrp ?? '--'} dBm / ${t.rf.rssi ?? '--'} dBm`],
      ['جودة الإشارة (SINR / RSRQ)', `${t.rf.sinr ?? '--'} dB / ${t.rf.rsrq ?? '--'} dB`],
      ['معرّف الخلية (CELL_ID)', t.rf.cellId || '--'],
      ['معامل جودة القناة (CQI / MCS)', `CQI ${t.rf.cqi0 || '--'} • ${t.rf.ulMcs || '--'}`]
    ];
    document.getElementById('cell-4g-list').innerHTML = rows4g
      .map(([k, v]) => `<div class="row-item"><span class="card-sub">${k}</span><strong class="mono">${v}</strong></div>`)
      .join('');
  }

  function drawTrafficChart() {
    const canvas = document.getElementById('traffic-canvas');
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = rect.width * dpr;
    canvas.height = rect.height * dpr;
    const ctx = canvas.getContext('2d');
    ctx.scale(dpr, dpr);
    const w = rect.width;
    const h = rect.height;
    ctx.clearRect(0, 0, w, h);

    const styles = getComputedStyle(document.documentElement);
    const borderCol = styles.getPropertyValue('--border-subtle').trim() || 'rgba(148,163,184,0.15)';
    const pts = state.trafficHistory;
    const maxVal = Math.max(8, ...pts.map((p) => Math.max(p.dl, p.ul))) * 1.18;

    ctx.strokeStyle = borderCol;
    ctx.lineWidth = 1;
    for (let i = 1; i <= 3; i++) {
      const y = (h / 4) * i;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }

    const plot = (key, color, alphaFill) => {
      ctx.beginPath();
      pts.forEach((p, i) => {
        const x = (i / (pts.length - 1)) * w;
        const y = h - 8 - (p[key] / maxVal) * (h - 20);
        if (i === 0) ctx.moveTo(x, y);
        else {
          const px = ((i - 1) / (pts.length - 1)) * w;
          const py = h - 8 - (pts[i - 1][key] / maxVal) * (h - 20);
          ctx.bezierCurveTo((px + x) / 2, py, (px + x) / 2, y, x, y);
        }
      });
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.lineTo(w, h);
      ctx.lineTo(0, h);
      ctx.closePath();
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, alphaFill);
      grad.addColorStop(1, 'transparent');
      ctx.fillStyle = grad;
      ctx.fill();
    };

    plot('dl', '#2563eb', 'rgba(37, 99, 235, 0.20)');
    plot('ul', '#10b981', 'rgba(16, 185, 129, 0.14)');
  }
  window.addEventListener('resize', drawTrafficChart);

  function renderBands(bc) {
    if (!bc) return;
    document.getElementById('cell-netmode').value = bc.networkMode || '00';
    state.selectedBands = new Set(bc.lockedBands || []);
    const box = document.getElementById('band-grid');
    box.innerHTML = (bc.catalog || [])
      .map((b) => {
        const sel = state.selectedBands.has(b.band);
        return `
          <div class="band-item ${sel ? 'selected' : ''}" data-band="${b.band}">
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:5px">
              <strong class="mono" style="font-size:13.5px">${b.label}</strong>
              <span class="tag ${b.supports5g ? 'tag-success' : 'tag-neutral'}">${b.supports5g ? 'حامل 5G' : '4G فقط'}</span>
            </div>
            <div class="card-sub">${b.note}</div>
          </div>
        `;
      })
      .join('');

    box.querySelectorAll('.band-item').forEach((el) => {
      el.onclick = () => {
        const num = Number(el.dataset.band);
        if (state.selectedBands.has(num)) state.selectedBands.delete(num);
        else state.selectedBands.add(num);
        el.classList.toggle('selected', state.selectedBands.has(num));
      };
    });
  }

  // Domain & App Filtering
  function updateFilterCounters() {
    const domCount = state.domainRules.filter((r) => r.enabled).length;
    const appCount = state.networkApps.filter((a) => a.blockRun || a.blockDownload || (a.blockedFeatures && a.blockedFeatures.length > 0)).length;
    const abCount = state.adBlock?.enabled ? 1 : 0;
    const total = domCount + appCount + abCount;
    document.getElementById('nav-rules-count').textContent = total;
    document.getElementById('sum-rules').textContent = total;
  }

  function renderDiscoveredPanel(rootDomain = '') {
    const panel = document.getElementById('dom-discovered-panel');
    const chips = document.getElementById('dom-discovered-chips');
    const title = document.getElementById('dom-disc-title');
    if (!state.discoveredRelated.length) {
      panel.style.display = 'none';
      return;
    }
    panel.style.display = 'block';
    title.textContent = `النطاقات والخوادم المرتبطة المكتشفة لـ ${rootDomain} (${state.discoveredSelected.size} محدد):`;
    chips.innerHTML = state.discoveredRelated
      .map((it) => {
        const sel = state.discoveredSelected.has(it.domain);
        return `<div class="chip ${sel ? 'selected' : ''}" data-disc-dom="${it.domain}" title="${it.source}">${icon('link', 13)} <span class="mono">${it.domain}</span> <span class="card-sub">(${it.source})</span></div>`;
      })
      .join('');
    chips.querySelectorAll('[data-disc-dom]').forEach((el) => {
      el.onclick = () => {
        const d = el.dataset.discDom;
        if (state.discoveredSelected.has(d)) state.discoveredSelected.delete(d);
        else state.discoveredSelected.add(d);
        renderDiscoveredPanel(rootDomain);
      };
    });
  }

  document.getElementById('btn-discover-dom').onclick = async (e) => {
    const raw = document.getElementById('dom-input').value.trim();
    if (!raw) return notify('أدخل الرابط أو اسم النطاق أولاً لاكتشاف النطاقات المرتبطة به', 'error');
    const btn = e.currentTarget;
    btn.disabled = true;
    notify('جاري فحص شهادة SSL وخوادم المنصة المرتبطة بالموقع...', 'info');
    try {
      const res = await api.discoverDomains(raw);
      document.getElementById('dom-input').value = res.domain;
      state.discoveredRelated = res.related || [];
      state.discoveredSelected = new Set(state.discoveredRelated.map((x) => x.domain));
      if (!state.discoveredRelated.length) {
        notify('لم يُعثر على نطاقات فرعية خارجية إضافية؛ سيتم حظر النطاق وجميع تفرعاته تلقائياً', 'info');
      } else {
        renderDiscoveredPanel(res.domain);
        notify(`تم اكتشاف ${state.discoveredRelated.length} نطاق وخادم مرتبط بـ ${res.domain}`, 'success');
      }
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      btn.disabled = false;
    }
  };

  document.getElementById('btn-disc-sel-all').onclick = () => {
    state.discoveredSelected = new Set(state.discoveredRelated.map((x) => x.domain));
    renderDiscoveredPanel(document.getElementById('dom-input').value.trim());
  };
  document.getElementById('btn-disc-clear').onclick = () => {
    state.discoveredRelated = [];
    state.discoveredSelected.clear();
    renderDiscoveredPanel();
  };

  function renderDomPicker() {
    const mode = document.getElementById('dom-mode').value;
    const wrap = document.getElementById('dom-device-picker');
    if (mode === 'all') {
      wrap.style.display = 'none';
      return;
    }
    wrap.style.display = 'block';
    document.getElementById('dom-picker-lbl').textContent =
      mode === 'except'
        ? 'اختر الأجهزة المستثناة من الحظر (سيُسمح لها بفتح الموقع):'
        : 'اختر الأجهزة المراد تطبيق الحظر عليها فقط:';

    const chips = document.getElementById('dom-device-chips');
    chips.innerHTML = state.devices
      .filter((d) => d.ip)
      .map((d) => `<div class="chip ${state.domSelectedIps.has(d.ip) ? 'selected' : ''}" data-ip="${d.ip}">${icon(d.icon, 14)} <span>${d.displayName}</span> <span class="mono">(${d.ip})</span></div>`)
      .join('');

    chips.querySelectorAll('.chip').forEach((ch) => {
      ch.onclick = () => {
        const ip = ch.dataset.ip;
        if (state.domSelectedIps.has(ip)) state.domSelectedIps.delete(ip);
        else state.domSelectedIps.add(ip);
        ch.classList.toggle('selected', state.domSelectedIps.has(ip));
      };
    });
  }
  document.getElementById('dom-mode').addEventListener('change', renderDomPicker);

  function renderDomainRules() {
    updateFilterCounters();
    const box = document.getElementById('dom-rules-list');
    if (!state.domainRules.length) {
      box.innerHTML = `<div class="empty-state">لا توجد نطاقات محظورة حالياً. أضف نطاقاً بالأعلى لبدء الحظر.</div>`;
      return;
    }
    box.innerHTML = state.domainRules
      .map((r) => {
        const scopeTag =
          r.mode === 'all'
            ? '<span class="tag tag-danger">الشبكة كاملة</span>'
            : r.mode === 'except'
              ? `<span class="tag tag-success">مستثنى (${(r.devices || []).length} جهاز)</span>`
              : `<span class="tag tag-warning">محدد (${(r.devices || []).length} جهاز)</span>`;
        const names = (r.devices || [])
          .map((ip) => state.devices.find((d) => d.ip === ip)?.displayName || ip)
          .join('، ');
        const relCount = Array.isArray(r.relatedDomains) ? r.relatedDomains.length : 0;
        const relBadge = relCount > 0
          ? `<span class="tag tag-accent" title="${r.relatedDomains.join(', ')}">+${relCount} نطاق مرتبط</span>`
          : '';
        return `
          <div class="row-item">
            <div class="row-main">
              <div class="row-title">
                <strong class="mono">${r.domain}</strong>
                ${relBadge}
                ${scopeTag}
                ${r.note ? `<span class="card-sub">${r.note}</span>` : ''}
              </div>
              ${relCount > 0 ? `<div class="row-sub mono" style="font-size:11px">المرتبطة: ${r.relatedDomains.slice(0, 6).join(' • ')}${relCount > 6 ? ' ...' : ''}</div>` : ''}
              ${names ? `<div class="row-sub">الأجهزة المحددة: ${names}</div>` : ''}
            </div>
            <div style="display:flex; align-items:center; gap:8px">
              <span class="mono card-sub">${r.hits || 0} حجب</span>
              <button class="btn btn-sm" data-dom-edit="${r.id}">${icon('edit', 14)} <span>الاستثناءات</span></button>
              <label class="switch danger"><input type="checkbox" data-dom-tog="${r.id}" ${r.enabled ? 'checked' : ''} /><span class="switch-track"></span></label>
              <button class="btn btn-sm btn-danger" data-dom-del="${r.id}" title="حذف">${icon('trash', 14)}</button>
            </div>
          </div>
        `;
      })
      .join('');

    box.querySelectorAll('[data-dom-tog]').forEach((el) => {
      el.onchange = async () => {
        const res = await api.toggleDomain({ id: el.dataset.domTog, enabled: el.checked });
        state.domainRules = res.domainRules;
        if (res.dnsStatus) renderDnsLogs(res.dnsStatus);
        updateFilterCounters();
      };
    });
    box.querySelectorAll('[data-dom-del]').forEach((btn) => {
      btn.onclick = async () => {
        const res = await api.deleteDomain(btn.dataset.domDel);
        state.domainRules = res.domainRules;
        if (res.dnsStatus) renderDnsLogs(res.dnsStatus);
        renderDomainRules();
        notify('تم حذف النطاق وإزالة حظر الحزم', 'info');
      };
    });
    box.querySelectorAll('[data-dom-edit]').forEach((btn) => {
      btn.onclick = () => {
        const rule = state.domainRules.find((x) => x.id === btn.dataset.domEdit);
        if (!rule) return;
        const sel = new Set(rule.devices || []);
        openModal(`تعديل نطاق الحظر — ${rule.domain}`, `
          <div style="margin-bottom:12px">
            <label class="field-label">طريقة التطبيق</label>
            <select id="m-dom-mode" class="select">
              <option value="all" ${rule.mode === 'all' ? 'selected' : ''}>حظر على الشبكة كاملة</option>
              <option value="except" ${rule.mode === 'except' ? 'selected' : ''}>حظر على الجميع باستثناء الأجهزة المحددة</option>
              <option value="only" ${rule.mode === 'only' ? 'selected' : ''}>حظر على الأجهزة المحددة فقط</option>
            </select>
          </div>
          <div style="margin-bottom:16px">
            <label class="field-label">الأجهزة المتصلة</label>
            <div class="chip-group">
              ${state.devices.filter((d) => d.ip).map((d) => `<div class="chip ${sel.has(d.ip) ? 'selected' : ''}" data-ip="${d.ip}">${icon(d.icon, 14)} <span>${d.displayName}</span></div>`).join('')}
            </div>
          </div>
          <button class="btn btn-primary" id="m-dom-save" style="width:100%">حفظ التعديلات</button>
        `, (body) => {
          body.querySelectorAll('.chip').forEach((ch) => {
            ch.onclick = () => {
              const ip = ch.dataset.ip;
              if (sel.has(ip)) sel.delete(ip); else sel.add(ip);
              ch.classList.toggle('selected', sel.has(ip));
            };
          });
          body.querySelector('#m-dom-save').onclick = async () => {
            const res = await api.toggleDomain({ id: rule.id, mode: body.querySelector('#m-dom-mode').value, devices: [...sel] });
            state.domainRules = res.domainRules;
            renderDomainRules();
            closeModal();
            notify('تم حفظ الاستثناءات', 'success');
          };
        });
      };
    });
  }

  function renderNetApps() {
    updateFilterCounters();
    const grid = document.getElementById('netapps-grid');
    const list = state.networkApps.filter((a) => state.appCat === 'all' || a.category === state.appCat);
    grid.innerHTML = list
      .map((app) => {
        const scope =
          (app.mode || 'all') === 'all'
            ? 'جميع الأجهزة'
            : app.mode === 'except'
              ? `مستثنى (${(app.devices || []).length} جهاز)`
              : `أجهزة محددة (${(app.devices || []).length})`;
        const blockedSet = new Set(Array.isArray(app.blockedFeatures) ? app.blockedFeatures : []);
        const subFeaturesHtml = Array.isArray(app.subFeatures) && app.subFeatures.length
          ? `<div style="margin-top:8px; padding-top:8px; border-top:1px dashed var(--border-subtle); display:flex; flex-direction:column; gap:6px">
              <div class="card-sub" style="font-size:11px; font-weight:700">تخصيص جزئي داخل التطبيق:</div>
              ${app.subFeatures.map((sf) => `
                <div class="row-item" style="padding:6px 10px; background:var(--bg-surface-2)">
                  <span style="font-size:12px">${sf.label}</span>
                  <label class="switch danger"><input type="checkbox" data-app-sub="${app.id}" data-sub-id="${sf.id}" ${blockedSet.has(sf.id) ? 'checked' : ''} /><span class="switch-track"></span></label>
                </div>
              `).join('')}
            </div>`
          : '';
        return `
          <div class="card" style="padding:15px 16px">
            <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:12px">
              <div style="display:flex; align-items:center; gap:10px; min-width:0">
                <div class="brand-mark" style="width:32px; height:32px; background:var(--accent-soft); color:var(--accent-text)">
                  ${icon(app.icon || 'layers', 17)}
                </div>
                <div style="min-width:0">
                  <div style="font-weight:700; font-size:13.5px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis">${app.name}</div>
                  <div class="card-sub">${scope}${app.hits ? ` • ${app.hits} صد` : ''}</div>
                </div>
              </div>
              <div style="display:flex; gap:5px">
                <button class="btn btn-sm" data-app-ex="${app.id}">استثناء</button>
                ${app.isCustom ? `<button class="btn btn-sm btn-danger" data-app-del="${app.id}">${icon('trash', 13)}</button>` : ''}
              </div>
            </div>
            <div class="row-item" style="padding:8px 11px; margin-bottom:7px">
              <span style="font-size:12.5px; font-weight:600">حظر التطبيق بالكامل (شامل كل الخوادم)</span>
              <label class="switch danger"><input type="checkbox" data-app-run="${app.id}" ${app.blockRun ? 'checked' : ''} /><span class="switch-track"></span></label>
            </div>
            <div class="row-item" style="padding:8px 11px">
              <span style="font-size:12.5px">حظر التحميل والتحديثات فقط</span>
              <label class="switch danger"><input type="checkbox" data-app-dl="${app.id}" ${app.blockDownload ? 'checked' : ''} /><span class="switch-track"></span></label>
            </div>
            ${subFeaturesHtml}
          </div>
        `;
      })
      .join('');

    grid.querySelectorAll('[data-app-sub]').forEach((el) => {
      el.onchange = async () => {
        el.disabled = true;
        const appId = el.dataset.appSub;
        const subId = el.dataset.subId;
        const curApp = state.networkApps.find((x) => x.id === appId);
        const curSet = new Set(Array.isArray(curApp?.blockedFeatures) ? curApp.blockedFeatures : []);
        if (el.checked) curSet.add(subId);
        else curSet.delete(subId);
        try {
          const res = await api.updateNetworkApp({ id: appId, blockedFeatures: [...curSet] });
          state.networkApps = res.networkApps;
          if (res.wifiSec) renderWifiSec(res.wifiSec);
          if (res.dnsStatus) renderDnsLogs(res.dnsStatus);
          updateFilterCounters();
          notify(el.checked ? 'تم تفعيل الحظر الجزئي للميزة داخل التطبيق' : 'تم إلغاء الحظر الجزئي للميزة', 'success');
        } catch (e) {
          el.checked = !el.checked;
          notify(e.message, 'error');
        } finally {
          el.disabled = false;
        }
      };
    });

    grid.querySelectorAll('[data-app-run]').forEach((el) => {
      el.onchange = async () => {
        el.disabled = true;
        try {
          const res = await api.updateNetworkApp({ id: el.dataset.appRun, blockRun: el.checked });
          state.networkApps = res.networkApps;
          if (res.wifiSec) renderWifiSec(res.wifiSec);
          if (res.dnsStatus) renderDnsLogs(res.dnsStatus);
          updateFilterCounters();
          notify(el.checked ? 'تم حظر التطبيق فعلياً في نواة الراوتر و DNS' : 'تم فك حظر تشغيل التطبيق', 'success');
        } catch (e) {
          el.checked = !el.checked;
          notify(e.message, 'error');
        } finally {
          el.disabled = false;
        }
      };
    });
    grid.querySelectorAll('[data-app-dl]').forEach((el) => {
      el.onchange = async () => {
        el.disabled = true;
        try {
          const res = await api.updateNetworkApp({ id: el.dataset.appDl, blockDownload: el.checked });
          state.networkApps = res.networkApps;
          if (res.wifiSec) renderWifiSec(res.wifiSec);
          if (res.dnsStatus) renderDnsLogs(res.dnsStatus);
          updateFilterCounters();
          notify(el.checked ? 'تم حظر خوادم التحميل والتحديثات للتطبيق' : 'تم السماح بالتحميلات', 'success');
        } catch (e) {
          el.checked = !el.checked;
          notify(e.message, 'error');
        } finally {
          el.disabled = false;
        }
      };
    });
    grid.querySelectorAll('[data-app-del]').forEach((btn) => {
      btn.onclick = async () => {
        const res = await api.deleteCustomNetworkApp(btn.dataset.appDel);
        state.networkApps = res.networkApps;
        renderNetApps();
      };
    });
    grid.querySelectorAll('[data-app-ex]').forEach((btn) => {
      btn.onclick = () => {
        const app = state.networkApps.find((x) => x.id === btn.dataset.appEx);
        if (!app) return;
        const sel = new Set(app.devices || []);
        openModal(`استثناء الأجهزة — ${app.name}`, `
          <div style="margin-bottom:12px">
            <label class="field-label">نطاق الحظر</label>
            <select id="m-app-mode" class="select">
              <option value="all" ${(app.mode || 'all') === 'all' ? 'selected' : ''}>حظر على جميع الأجهزة</option>
              <option value="except" ${app.mode === 'except' ? 'selected' : ''}>حظر على الجميع باستثناء المحددة</option>
              <option value="only" ${app.mode === 'only' ? 'selected' : ''}>حظر على الأجهزة المحددة فقط</option>
            </select>
          </div>
          <div style="margin-bottom:16px">
            <label class="field-label">الأجهزة المتصلة</label>
            <div class="chip-group">
              ${state.devices.filter((d) => d.ip).map((d) => `<div class="chip ${sel.has(d.ip) ? 'selected' : ''}" data-ip="${d.ip}">${icon(d.icon, 14)} <span>${d.displayName}</span></div>`).join('')}
            </div>
          </div>
          <button class="btn btn-primary" id="m-app-save" style="width:100%">حفظ الاستثناءات</button>
        `, (body) => {
          body.querySelectorAll('.chip').forEach((ch) => {
            ch.onclick = () => {
              const ip = ch.dataset.ip;
              if (sel.has(ip)) sel.delete(ip); else sel.add(ip);
              ch.classList.toggle('selected', sel.has(ip));
            };
          });
          body.querySelector('#m-app-save').onclick = async () => {
            const res = await api.updateNetworkApp({ id: app.id, mode: body.querySelector('#m-app-mode').value, devices: [...sel] });
            state.networkApps = res.networkApps;
            renderNetApps();
            closeModal();
            notify('تم حفظ الاستثناءات', 'success');
          };
        });
      };
    });
  }

  document.querySelectorAll('[data-appcat]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.appCat = btn.dataset.appcat;
      document.querySelectorAll('[data-appcat]').forEach((b) => b.classList.toggle('active', b === btn));
      renderNetApps();
    });
  });

  document.getElementById('btn-new-custom-app').addEventListener('click', () => {
    openModal('إضافة تطبيق مخصص لقائمة الشبكة', `
      <div class="row-list">
        <div>
          <label class="field-label">اسم التطبيق أو المنصة</label>
          <input type="text" id="ca-name" class="input" placeholder="مثال: Valorant" />
        </div>
        <div>
          <label class="field-label">التصنيف</label>
          <select id="ca-cat" class="select">
            <option value="gaming">ألعاب</option>
            <option value="social">تواصل اجتماعي</option>
            <option value="video">فيديو وبث</option>
            <option value="updates">متاجر وتحديثات</option>
          </select>
        </div>
        <div>
          <label class="field-label">نطاقات التشغيل (افصل بفاصلة)</label>
          <input type="text" id="ca-run" class="input mono" placeholder="playvalorant.com, riotgames.com" />
        </div>
        <div>
          <label class="field-label">نطاقات التحميل والتحديثات (اختياري)</label>
          <input type="text" id="ca-dl" class="input mono" placeholder="riotcdn.net" />
        </div>
        <button class="btn btn-primary" id="ca-save" style="margin-top:6px">حفظ التطبيق</button>
      </div>
    `, (body) => {
      body.querySelector('#ca-save').onclick = async () => {
        try {
          const res = await api.addCustomNetworkApp({
            name: body.querySelector('#ca-name').value,
            category: body.querySelector('#ca-cat').value,
            icon: 'layers',
            runDomains: body.querySelector('#ca-run').value,
            downloadDomains: body.querySelector('#ca-dl').value
          });
          state.networkApps = res.networkApps;
          renderNetApps();
          closeModal();
          notify('تمت إضافة التطبيق المخصص', 'success');
        } catch (e) {
          notify(e.message, 'error');
        }
      };
    });
  });

  function renderDnsLogs(st) {
    if (!st) return;
    state.dnsStatus = { ...(state.dnsStatus || {}), ...st };
    document.getElementById('sum-blocked').textContent = state.dnsStatus.totalBlocked || 0;
    const hwRules = state.dnsStatus.hardwarePacketRules ?? 0;
    const hwMax = state.dnsStatus.maxHardwareRules ?? 32;
    const hwSumEl = document.getElementById('sum-hw-rules');
    if (hwSumEl) hwSumEl.textContent = `${hwRules} / ${hwMax}`;
    const hwTagEl = document.getElementById('hw-packet-tag');
    if (hwTagEl) {
      hwTagEl.textContent = `نواة الحزم: ${hwRules} / ${hwMax}`;
      hwTagEl.className = `tag ${hwRules > 0 ? 'tag-danger' : 'tag-accent'} mono`;
    }
    if (state.dnsStatus.ipv6Shield !== undefined) document.getElementById('chk-ipv6-shield').checked = !!state.dnsStatus.ipv6Shield;
    if (state.dnsStatus.quicBlock !== undefined) document.getElementById('chk-quic-block').checked = !!state.dnsStatus.quicBlock;
    if (state.dnsStatus.forceSafeSearch !== undefined) document.getElementById('chk-safe-search').checked = !!state.dnsStatus.forceSafeSearch;
    if (state.dnsStatus.youtubeRestricted !== undefined) document.getElementById('chk-yt-restrict').checked = !!state.dnsStatus.youtubeRestricted;
    if (state.dnsStatus.apnIpv4Lock !== undefined) document.getElementById('chk-apn-ipv4').checked = !!state.dnsStatus.apnIpv4Lock;
    if (state.dnsStatus.restoreDnsOnExit !== undefined) document.getElementById('chk-restore-dns-exit').checked = !!state.dnsStatus.restoreDnsOnExit;
    syncFreezeButton(state.dnsStatus.networkFreeze);
    renderStatusBanner();

    const topBox = document.getElementById('dns-top-devs-list');
    if (topBox) {
      const tops = state.dnsStatus.topDevices || [];
      topBox.innerHTML = !tops.length
        ? `<div class="empty-state">سيظهر نشاط الأجهزة فور مرور طلبات DNS عبر الفلتر.</div>`
        : tops.map((dv) => `
          <div class="row-item">
            <div class="row-main">
              <div class="row-title"><strong>${dv.name}</strong> <span class="mono card-sub">(${dv.ip})</span></div>
              <div class="row-sub mono">آخر نطاق: ${dv.lastDomain || '--'}</div>
            </div>
            <div style="display:flex; gap:6px; align-items:center">
              <span class="tag tag-neutral mono">${dv.queries} طلب</span>
              <span class="tag ${dv.blocked > 0 ? 'tag-danger' : 'tag-success'} mono">${dv.blocked} محجوب</span>
            </div>
          </div>
        `).join('');
    }

    const box = document.getElementById('dns-logs-list');
    const list = st.recentBlocks || [];
    if (!list.length) {
      box.innerHTML = `<div class="empty-state">لم يتم تسجيل أي طلبات محجوبة خلال هذه الجلسة بعد.</div>`;
      return;
    }
    box.innerHTML = list
      .slice(0, 25)
      .map((it) => `
        <div class="row-item">
          <div class="row-main">
            <div class="row-title"><strong class="mono" style="color:var(--danger)">${it.domain}</strong> <span class="card-sub">${it.reason}</span></div>
          </div>
          <div style="display:flex; gap:8px; align-items:center">
            <span class="tag tag-neutral">${it.deviceName} (${it.clientIp})</span>
            <span class="mono card-sub">${new Date(it.time).toLocaleTimeString('ar-SA')}</span>
          </div>
        </div>
      `)
      .join('');
  }

  // PC Firewall & Process Guard
  async function loadPcApps() {
    const grid = document.getElementById('pc-running-grid');
    if (grid && !state.runningPcApps.length) {
      grid.innerHTML = `<div class="empty-state" style="grid-column:1/-1">جاري فحص البرامج النشطة على النظام...</div>`;
    }
    try {
      const res = await api.getPcApps();
      state.runningPcApps = res.apps || [];
      state.pcAppRules = res.rules || [];
      if (state.serverInfo) state.serverInfo.isAdmin = res.isAdmin;
      renderStatusBanner();
      renderPcRules();
      renderPcRunning();
    } catch (e) {
      notify(e.message, 'error');
    }
  }

  function renderPcRules() {
    const activeCount = state.pcAppRules.filter((r) => r.blockInternet || r.blockRun).length;
    document.getElementById('nav-pcapps-count').textContent = activeCount;
    const box = document.getElementById('pc-rules-list');
    if (!state.pcAppRules.length) {
      box.innerHTML = `<div class="empty-state">لا توجد قواعد مطبقة على برامج الكمبيوتر حالياً.</div>`;
      return;
    }
    box.innerHTML = state.pcAppRules
      .map((r) => `
        <div class="row-item">
          <div class="row-main">
            <div class="row-title">${icon('monitor', 15)} <strong>${r.name}</strong> <span class="mono card-sub">(${r.exeName})</span></div>
            <div class="row-sub mono">${r.exePath || 'مطابقة عبر اسم العملية فقط'}</div>
          </div>
          <div style="display:flex; align-items:center; gap:14px; flex-wrap:wrap">
            <label style="display:flex; align-items:center; gap:7px; font-size:12.5px">
              <span>حظر الإنترنت</span>
              <span class="switch danger"><input type="checkbox" data-pc-net="${r.id}" ${r.blockInternet ? 'checked' : ''} /><span class="switch-track"></span></span>
            </label>
            <label style="display:flex; align-items:center; gap:7px; font-size:12.5px">
              <span>منع التشغيل (${r.killCount || 0})</span>
              <span class="switch danger"><input type="checkbox" data-pc-run="${r.id}" ${r.blockRun ? 'checked' : ''} /><span class="switch-track"></span></span>
            </label>
            <button class="btn btn-sm btn-danger" data-pc-del="${r.id}">${icon('trash', 14)}</button>
          </div>
        </div>
      `)
      .join('');

    box.querySelectorAll('[data-pc-net]').forEach((el) => {
      el.onchange = async () => {
        const rule = state.pcAppRules.find((x) => x.id === el.dataset.pcNet);
        try {
          const res = await api.savePcAppRule({ ...rule, blockInternet: el.checked });
          state.pcAppRules = res.rules;
          renderPcRules();
          notify('تم تحديث جدار حماية Windows للبرنامج', 'success');
        } catch (e) {
          el.checked = !el.checked;
          notify(e.message, 'error');
        }
      };
    });
    box.querySelectorAll('[data-pc-run]').forEach((el) => {
      el.onchange = async () => {
        const rule = state.pcAppRules.find((x) => x.id === el.dataset.pcRun);
        try {
          const res = await api.savePcAppRule({ ...rule, blockRun: el.checked });
          state.pcAppRules = res.rules;
          renderPcRules();
          notify(el.checked ? 'تم تفعيل منع تشغيل البرنامج' : 'تم السماح بتشغيل البرنامج', 'success');
        } catch (e) {
          el.checked = !el.checked;
          notify(e.message, 'error');
        }
      };
    });
    box.querySelectorAll('[data-pc-del]').forEach((btn) => {
      btn.onclick = async () => {
        const res = await api.deletePcAppRule(btn.dataset.pcDel);
        state.pcAppRules = res.rules;
        renderPcRules();
        notify('تم حذف القاعدة وإزالة الحظر', 'info');
      };
    });
  }

  function renderPcRunning() {
    const grid = document.getElementById('pc-running-grid');
    const q = state.pcSearch.toLowerCase();
    const filtered = state.runningPcApps.filter((a) => !q || a.name.toLowerCase().includes(q) || a.exePath.toLowerCase().includes(q));
    if (!filtered.length) {
      grid.innerHTML = `<div class="empty-state" style="grid-column:1/-1">لا توجد برامج مطابقة للبحث.</div>`;
      return;
    }
    grid.innerHTML = filtered
      .map((app) => `
        <div class="card" style="padding:14px 16px">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px">
            <strong style="font-size:13.5px">${app.name}</strong>
            <span class="tag tag-neutral mono">${app.memMB} MB</span>
          </div>
          <div class="row-sub mono" style="margin-bottom:10px" title="${app.exePath}">${app.exePath}</div>
          <div style="display:flex; gap:6px">
            <button class="btn btn-sm" style="flex:1" data-qpc-net='${JSON.stringify({ name: app.name, exePath: app.exePath }).replace(/'/g, "&#39;")}'>حظر الإنترنت</button>
            <button class="btn btn-sm btn-danger" style="flex:1" data-qpc-run='${JSON.stringify({ name: app.name, exePath: app.exePath }).replace(/'/g, "&#39;")}'>منع التشغيل</button>
          </div>
        </div>
      `)
      .join('');

    grid.querySelectorAll('[data-qpc-net]').forEach((btn) => {
      btn.onclick = async () => {
        try {
          const info = JSON.parse(btn.dataset.qpcNet);
          const res = await api.savePcAppRule({ ...info, blockInternet: true });
          state.pcAppRules = res.rules;
          renderPcRules();
          notify(`تم حظر الإنترنت عن ${info.name}`, 'success');
        } catch (e) {
          notify(e.message, 'error');
        }
      };
    });
    grid.querySelectorAll('[data-qpc-run]').forEach((btn) => {
      btn.onclick = async () => {
        try {
          const info = JSON.parse(btn.dataset.qpcRun);
          const res = await api.savePcAppRule({ ...info, blockRun: true });
          state.pcAppRules = res.rules;
          renderPcRules();
          notify(`تم منع تشغيل وإغلاق ${info.name}`, 'success');
        } catch (e) {
          notify(e.message, 'error');
        }
      };
    });
  }

  document.getElementById('pc-search-in').addEventListener('input', (e) => {
    state.pcSearch = e.target.value.trim();
    renderPcRunning();
  });

  function renderSecondaryRouter(sr) {
    if (sr) state.secondaryRouter = sr;
    const activeDevs = state.devices.filter((d) => d.active);
    const extCount = activeDevs.filter((d) => d.viaSecondaryRouter || d.speedBottleneck).length;
    const priCount = Math.max(0, activeDevs.length - extCount);

    const sumExt = document.getElementById('sum-ext-devs');
    if (sumExt) sumExt.textContent = `${extCount} جهاز`;
    const priPill = document.getElementById('devs-pri-pill');
    if (priPill) priPill.textContent = `الراوتر الأساسي: ${priCount}`;
    const extPill = document.getElementById('devs-ext-pill');
    if (extPill) extPill.textContent = `الراوتر المقوي: ${extCount}`;

    const cfg = state.secondaryRouter?.config;
    if (cfg?.host && document.getElementById('sec-rtr-host')) {
      document.getElementById('sec-rtr-host').value = cfg.host;
    }
    const direct = state.secondaryRouter?.topology?.secondaryDirectStatus || state.secondaryRouter?.status;
    const badge = document.getElementById('sec-rtr-badge');
    const desc = document.getElementById('sec-rtr-desc');
    if (badge && desc) {
      if (direct?.reachable) {
        badge.className = 'tag tag-success';
        badge.textContent = `متصل مباشرة (${direct.deviceName || direct.protocol || 'Huawei'})`;
        desc.textContent = `تم الربط المباشر مع الراوتر المقوي (${extCount} جهاز متصل عبره حالياً) مع مزامنة فلاتر الحظر في كلا الراوترين.`;
      } else {
        badge.className = 'tag tag-success';
        badge.textContent = `وضع الجسر الشفاف (${extCount} جهاز نشط عبر المقوي)`;
        desc.textContent = `يمر حالياً ${extCount} جهاز عبر الراوتر المقوي (منفذ LAN 100 Mbps) وتخضع جميع حزمها وعمليات الحظر فيها لنواة الراوتر الأساسي 192.168.8.1 تلقائياً.`;
      }
    }
  }

  function renderSchedules() {
    const sel = document.getElementById('sch-dev-sel');
    if (sel) {
      const prev = sel.value;
      sel.innerHTML = state.devices
        .filter((d) => d.mac && d.mac !== 'D8:5E:D3:79:25:22')
        .map((d) => `<option value="${d.mac}" data-name="${d.displayName}">${d.displayName} (${d.ip || d.mac})</option>`)
        .join('');
      if (prev && [...sel.options].some((o) => o.value === prev)) sel.value = prev;
    }
    const box = document.getElementById('schedules-list');
    if (!box) return;
    if (!state.schedules.length) {
      box.innerHTML = `<div class="empty-state">لا توجد جداول زمنية محفوظة حالياً. اختر جهازاً ووقتاً بالأعلى لقطع الإنترنت عنه تلقائياً في الأوقات المحددة.</div>`;
      return;
    }
    const weekLabel = (w) => {
      if (w === '1111111') return 'يومياً';
      if (w === '1111001') return 'الأحد - الخميس';
      if (w === '0000110') return 'الجمعة والسبت';
      return w;
    };
    box.innerHTML = state.schedules
      .map((s) => `
        <div class="row-item">
          <div class="row-main">
            <div class="row-title">${icon('clock', 15)} <strong>${s.deviceName}</strong> <span class="mono card-sub">(${s.mac})</span></div>
            <div class="row-sub">فترة قطع الإنترنت: <strong class="mono">${s.startTime}</strong> إلى <strong class="mono">${s.endTime}</strong> • ${weekLabel(s.week)}</div>
          </div>
          <div style="display:flex; gap:8px; align-items:center">
            <span class="tag tag-success">محفوظ بالراوتر</span>
            <button class="btn btn-sm btn-danger" data-sch-del="${s.id}">${icon('trash', 14)} <span>حذف</span></button>
          </div>
        </div>
      `)
      .join('');
    box.querySelectorAll('[data-sch-del]').forEach((btn) => {
      btn.onclick = async () => {
        btn.disabled = true;
        try {
          const res = await api.deleteSchedule(btn.dataset.schDel);
          state.schedules = res.schedules || [];
          renderSchedules();
          notify('تم حذف الجدول الزمني من الراوتر', 'info');
        } catch (e) {
          notify(e.message, 'error');
        } finally {
          btn.disabled = false;
        }
      };
    });
  }

  // Connected Devices
  function renderDevices() {
    const activeDevs = state.devices.filter((d) => d.active);
    document.getElementById('nav-devs-count').textContent = activeDevs.length;
    renderDomPicker();
    renderSecondaryRouter();
    renderSchedules();

    const hogPill = document.getElementById('devs-top-hog-pill');
    if (hogPill) {
      const topHog = [...activeDevs].sort((a, b) => b.downKbps - a.downKbps)[0];
      if (topHog && topHog.downKbps > 200) {
        hogPill.textContent = `أعلى سحب حالي: ${topHog.displayName} (${(topHog.downKbps / 1000).toFixed(1)} Mbps)`;
        hogPill.className = topHog.downKbps > 15000 ? 'tag tag-danger' : 'tag tag-accent';
      } else {
        hogPill.textContent = 'الاستهلاك اللحظي هادئ';
        hogPill.className = 'tag tag-neutral';
      }
    }

    const q = state.devSearch.toLowerCase();
    const list = state.devices.filter((d) => (d.active || d.blocked) && (!q || d.displayName.toLowerCase().includes(q) || d.ip.includes(q) || d.mac.toLowerCase().includes(q)));
    const box = document.getElementById('devices-list');
    if (!list.length) {
      box.innerHTML = `<div class="empty-state">لا توجد أجهزة مطابقة حالياً.</div>`;
      return;
    }

    box.innerHTML = list
      .map((d) => {
        const isExtender = !!(d.viaSecondaryRouter || d.speedBottleneck);
        const routerBadge = isExtender
          ? '<span class="tag tag-warning">عبر الراوتر المقوي (100M)</span>'
          : `<span class="tag tag-neutral">${d.connectionBadge} • الراوتر الأساسي</span>`;
        return `
        <div class="row-item">
          <div style="display:flex; align-items:center; gap:12px; min-width:0; flex:1">
            <div class="brand-mark" style="background:var(--bg-surface); color:var(--text-1); border:1px solid var(--border-subtle)">
              ${icon(d.icon || 'smartphone', 18)}
            </div>
            <div class="row-main">
              <div class="row-title">
                <span>${d.displayName}</span>
                ${routerBadge}
                ${d.isNewIntruder ? '<span class="tag tag-danger">جهاز جديد</span>' : ''}
                ${d.blocked ? '<span class="tag tag-danger">محظور من الإنترنت</span>' : ''}
              </div>
              <div class="row-sub mono">IP: ${d.ip || '--'} • MAC: ${d.mac} • المستهلك: ${d.rxMB} MB</div>
            </div>
          </div>
          <div style="display:flex; align-items:center; gap:8px">
            <span class="tag tag-accent mono">${(d.downKbps / 1000).toFixed(1)} Mbps</span>
            <button class="btn btn-sm" data-dev-ren="${d.mac}" data-dev-id="${d.id || ''}" data-cur="${d.displayName}">${icon('edit', 13)} <span>تسمية</span></button>
            <button class="btn btn-sm ${d.blocked ? 'btn-primary' : 'btn-danger'}" data-dev-blk="${d.mac}" data-host="${d.hostname}" data-blk="${d.blocked}">
              ${d.blocked ? 'استعادة الاتصال' : 'قطع الإنترنت'}
            </button>
          </div>
        </div>
      `;
      })
      .join('');

    box.querySelectorAll('[data-dev-ren]').forEach((btn) => {
      btn.onclick = async () => {
        const nickname = prompt('أدخل الاسم الجديد للجهاز:', btn.dataset.cur);
        if (nickname === null) return;
        const res = await api.saveDeviceMeta({ id: btn.dataset.devId, mac: btn.dataset.devRen, nickname: nickname.trim(), trusted: true });
        state.devices = res.devices;
        renderDevices();
        notify('تم تحديث اسم الجهاز في النظام والراوتر', 'success');
      };
    });

    box.querySelectorAll('[data-dev-blk]').forEach((btn) => {
      btn.onclick = async () => {
        btn.disabled = true;
        try {
          const blk = btn.dataset.blk === 'true';
          const res = await api.setDeviceBlock({ mac: btn.dataset.devBlk, hostname: btn.dataset.host, blocked: !blk });
          state.devices = res.devices;
          renderDevices();
          notify(!blk ? 'تم حظر الجهاز من الإنترنت على مستوى الراوتر' : 'تمت استعادة اتصال الجهاز بالإنترنت', 'success');
        } catch (e) {
          notify(e.message, 'error');
        } finally {
          btn.disabled = false;
        }
      };
    });
  }

  document.getElementById('dev-search-in').addEventListener('input', (e) => {
    state.devSearch = e.target.value.trim();
    renderDevices();
  });

  function renderWifiSec(ws) {
    if (!ws) return;
    state.wifiSec = ws;
    document.getElementById('w24-ssid').textContent = ws.wifi24.ssid;
    document.getElementById('w5-ssid').textContent = ws.wifi5.ssid;
    if (document.activeElement !== document.getElementById('w24-ssid-in')) {
      document.getElementById('w24-ssid-in').value = ws.wifi24.ssid;
    }
    if (document.activeElement !== document.getElementById('w5-ssid-in')) {
      document.getElementById('w5-ssid-in').value = ws.wifi5.ssid;
    }
    document.getElementById('w24-enable').checked = ws.wifi24.enabled;
    document.getElementById('w5-enable').checked = ws.wifi5.enabled;
    document.getElementById('w24-mode').value = ws.wifi24.mode;
    document.getElementById('w5-bw').value = ws.wifi5.bandwidth === '0' ? '80' : ws.wifi5.bandwidth;

    document.getElementById('sec-nat').checked = ws.security.coneNat;
    document.getElementById('sec-dmz').checked = ws.security.dmzEnabled;
    document.getElementById('sec-dmz-ip').textContent = ws.security.dmzIp;
    document.getElementById('sec-upnp').checked = ws.security.upnpEnabled;
    document.getElementById('sec-sip').checked = ws.security.sipAlgEnabled;
    document.getElementById('sec-fw').checked = ws.security.firewallEnabled;

    if (ws.guestWifi) {
      document.getElementById('guest-ssid-lbl').textContent = ws.guestWifi.ssid;
      document.getElementById('guest-wifi-enable').checked = !!ws.guestWifi.enabled;
      if (['0', '4', '24'].includes(String(ws.guestWifi.offTimeHours))) {
        document.getElementById('guest-wifi-hours').value = String(ws.guestWifi.offTimeHours);
      }
    }
    if (ws.hardware) {
      document.getElementById('hw-antenna-sel').value = String(ws.hardware.antennaMode ?? '0');
      const mtuStr = String(ws.hardware.mtu || 1500);
      if ([...document.getElementById('hw-mtu-sel').options].some((o) => o.value === mtuStr)) {
        document.getElementById('hw-mtu-sel').value = mtuStr;
      }
      document.getElementById('hw-led-night').checked = !!ws.hardware.ledNightOff;
      document.getElementById('hw-auto-reboot').checked = !!ws.hardware.autoRebootEnabled;
    }
    renderStatusBanner();
  }

  async function loadPingList() {
    const box = document.getElementById('ping-list');
    box.innerHTML = `<div class="empty-state">جاري قياس الاستجابة...</div>`;
    try {
      const res = await api.runPing();
      box.innerHTML = res.pings
        .map((p) => {
          const cls = p.status === 'excellent' ? 'tag-success' : p.status === 'good' ? 'tag-accent' : 'tag-warning';
          return `
            <div class="row-item">
              <div>
                <div style="font-weight:600">${p.name}</div>
                <div class="card-sub mono">${p.host}</div>
              </div>
              <div style="display:flex; gap:8px; align-items:center">
                <span class="card-sub mono">تذبذب ±${p.jitter ?? '--'} ms</span>
                <span class="tag ${cls} mono">${p.ms !== null ? p.ms + ' ms' : 'غير متاح'}</span>
              </div>
            </div>
          `;
        })
        .join('');
    } catch (e) {
      box.innerHTML = `<div class="empty-state">${e.message}</div>`;
    }
  }

  async function loadSmsList() {
    const box = document.getElementById('sms-list');
    try {
      const res = await api.getSms();
      const badge = document.getElementById('nav-sms-count');
      if (res.unreadCount > 0) {
        badge.style.display = 'inline-block';
        badge.textContent = res.unreadCount;
      } else {
        badge.style.display = 'none';
      }
      if (!res.messages || !res.messages.length) {
        box.innerHTML = `<div class="empty-state">لا توجد رسائل واردة في الشريحة.</div>`;
        return;
      }
      box.innerHTML = res.messages
        .map((m) => `
          <div class="row-item" style="align-items:flex-start">
            <div class="row-main selectable">
              <div style="display:flex; gap:8px; align-items:center; margin-bottom:4px">
                <strong class="mono" style="color:var(--accent-text)">${m.phone}</strong>
                <span class="mono card-sub">${m.date}</span>
                ${m.unread ? '<span class="tag tag-accent">غير مقروءة</span>' : ''}
              </div>
              <div style="font-size:13px; white-space:pre-wrap">${m.content}</div>
            </div>
            <button class="btn btn-sm btn-danger" data-sms-del="${m.index}">${icon('trash', 14)}</button>
          </div>
        `)
        .join('');

      box.querySelectorAll('[data-sms-del]').forEach((btn) => {
        btn.onclick = async () => {
          await api.deleteSms(btn.dataset.smsDel);
          loadSmsList();
          notify('تم حذف الرسالة', 'info');
        };
      });
    } catch (e) {
      box.innerHTML = `<div class="empty-state">${e.message}</div>`;
    }
  }

  // Primary Action Bindings
  document.getElementById('btn-save-bands').onclick = async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    notify('جاري تطبيق الترددات والتحقق من اتصال البرج...', 'info');
    try {
      const res = await api.setBands({
        networkMode: document.getElementById('cell-netmode').value,
        bands: [...state.selectedBands]
      });
      renderTelemetry(res.telemetry);
      renderBands(res.telemetry.bandConfig);
      notify('تم تثبيت الترددات بنجاح', 'success');
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      btn.disabled = false;
    }
  };

  document.querySelectorAll('[data-band-preset]').forEach((btn) => {
    btn.onclick = async () => {
      btn.disabled = true;
      notify('جاري تطبيق إعداد التردد...', 'info');
      try {
        const res = await api.setBands({ networkMode: '00', rawHex: btn.dataset.bandPreset });
        renderTelemetry(res.telemetry);
        renderBands(res.telemetry.bandConfig);
        notify('تم تفعيل إعداد التردد بنجاح', 'success');
      } catch (e) {
        notify(e.message, 'error');
      } finally {
        btn.disabled = false;
      }
    };
  });

  document.getElementById('btn-add-domain').onclick = async (e) => {
    const domain = document.getElementById('dom-input').value.trim();
    const mode = document.getElementById('dom-mode').value;
    const note = document.getElementById('dom-note').value.trim();
    const autoDiscoverRelated = document.getElementById('dom-auto-related').checked;
    if (!domain) return notify('أدخل الرابط أو اسم النطاق أولاً', 'error');
    const btn = e.currentTarget;
    btn.disabled = true;
    try {
      const relatedDomains = state.discoveredSelected.size > 0 ? [...state.discoveredSelected] : [];
      const res = await api.addDomain({
        domain,
        mode,
        note,
        devices: [...state.domSelectedIps],
        relatedDomains,
        autoDiscoverRelated
      });
      state.domainRules = res.domainRules;
      state.discoveredRelated = [];
      state.discoveredSelected.clear();
      renderDiscoveredPanel();
      if (res.wifiSec) renderWifiSec(res.wifiSec);
      if (res.dnsStatus) renderDnsLogs(res.dnsStatus);
      document.getElementById('dom-input').value = '';
      document.getElementById('dom-note').value = '';
      renderDomainRules();
      const addedRule = state.domainRules[0];
      const extraCnt = addedRule?.relatedDomains?.length || 0;
      notify(extraCnt > 0 ? `تم حظر الموقع مع ${extraCnt} نطاق مرتبط به فعلياً` : `تم حظر ${domain} فعلياً عبر نواة الحزم وخادم DNS`, 'success');
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      btn.disabled = false;
    }
  };

  // Shield Switches, Force Phone Sync & Live Block Inspector
  const bindDnsFlag = (id, key, msgOn, msgOff) => {
    document.getElementById(id).onchange = async (e) => {
      try {
        const res = await api.saveDnsSettings({ [key]: e.target.checked });
        if (res.dnsStatus) renderDnsLogs(res.dnsStatus);
        notify(e.target.checked ? msgOn : msgOff, 'success');
      } catch (err) {
        e.target.checked = !e.target.checked;
        notify(err.message, 'error');
      }
    };
  };
  bindDnsFlag('chk-ipv6-shield', 'ipv6Shield', 'تم تفعيل درع منع تحايل IPv6 في نواة الراوتر', 'تم إيقاف درع IPv6');
  bindDnsFlag('chk-quic-block', 'quicBlock', 'تم قفل أنفاق QUIC (UDP 443) لمنع تحايل التطبيقات', 'تم السماح ببروتوكول QUIC');
  bindDnsFlag('chk-safe-search', 'forceSafeSearch', 'تم تفعيل البحث الآمن الإجباري لمحركات البحث', 'تم إيقاف البحث الآمن الإجباري');
  bindDnsFlag('chk-yt-restrict', 'youtubeRestricted', 'تم تفعيل الوضع المقيد الرسمي ليوتيوب على الشبكة', 'تم إيقاف تقييد يوتيوب');
  bindDnsFlag('chk-apn-ipv4', 'apnIpv4Lock', 'تم قفل نقطة وصول الراوتر على IPv4 فقط لمنع أي تسريب عبر IPv6', 'تم السماح بنقطة الوصول المزدوجة');
  bindDnsFlag('chk-restore-dns-exit', 'restoreDnsOnExit', 'سيتم استرجاع DNS الراوتر تلقائياً عند إغلاق البرنامج', 'تم إبقاء DNS مخصصاً حتى بعد الإغلاق');

  function syncFreezeButton(nf) {
    if (nf) state.networkFreeze = nf;
    const active = !!state.networkFreeze?.active;
    const btn = document.getElementById('btn-top-freeze');
    const lbl = document.getElementById('lbl-top-freeze');
    if (btn && lbl) {
      btn.className = `btn btn-sm ${active ? 'btn-danger' : ''}`;
      lbl.textContent = active ? 'إلغاء تجميد الشبكة' : 'تجميد الشبكة';
    }
  }

  function syncLockUi(secInfo) {
    const lockOn = !!secInfo?.lockEnabled;
    const tag = document.getElementById('sec-lock-status-tag');
    if (tag) {
      tag.textContent = lockOn ? 'مفعل ومحمي' : 'غير مفعل';
      tag.className = `tag ${lockOn ? 'tag-success' : 'tag-neutral'}`;
    }
    const chk = document.getElementById('auth-lock-enable');
    if (chk) chk.checked = lockOn;
    const topLbl = document.getElementById('lbl-lock-app');
    if (topLbl) topLbl.textContent = lockOn ? 'قفل الآن' : 'تعيين رمز قفل';
  }

  document.getElementById('btn-top-freeze').onclick = async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    const wantFreeze = !state.networkFreeze?.active;
    try {
      const res = await api.setNetworkFreeze(wantFreeze);
      syncFreezeButton(res.networkFreeze);
      if (res.devices) { state.devices = res.devices; renderDevices(); }
      if (res.dnsStatus) renderDnsLogs(res.dnsStatus);
      notify(wantFreeze ? 'تم تجميد الإنترنت فوراً عن جميع الأجهزة الأخرى مع إبقاء جهازك متصلاً' : 'تم إلغاء تجميد الشبكة واستعادة الإنترنت للأجهزة', 'success');
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      btn.disabled = false;
    }
  };

  document.getElementById('btn-lock-app').onclick = async () => {
    if (state.serverInfo?.lockEnabled) {
      await api.lockNow();
      await init();
      notify('تم فتح القفل بنجاح', 'success');
    } else {
      switchPage('system');
      document.querySelector('[data-ssub="prefs"]').click();
      document.getElementById('auth-lock-enable').checked = true;
      document.getElementById('auth-new-pass').focus();
      notify('أدخل كلمة المرور الجديدة واضغط حفظ لتفعيل قفل التطبيق والموقع', 'info');
    }
  };

  document.getElementById('btn-save-app-auth').onclick = async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    try {
      const lockEnabled = document.getElementById('auth-lock-enable').checked;
      const currentPassword = document.getElementById('auth-cur-pass').value;
      const newPassword = document.getElementById('auth-new-pass').value;
      const res = await api.saveAuthConfig({ lockEnabled, currentPassword, newPassword });
      if (state.serverInfo) {
        state.serverInfo.lockEnabled = res.security.lockEnabled;
        state.serverInfo.hasPassword = res.security.hasPassword;
        state.serverInfo.pin = res.security.pin;
      }
      document.getElementById('auth-cur-pass').value = '';
      document.getElementById('auth-new-pass').value = '';
      if (res.security.pin) document.getElementById('qr-pin').textContent = res.security.pin;
      syncLockUi(res.security);
      notify(res.security.lockEnabled ? 'تم تفعيل حماية البرنامج والموقع بكلمة المرور بنجاح' : 'تم تحديث إعدادات الحماية', 'success');
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      btn.disabled = false;
    }
  };

  document.getElementById('btn-regen-pin').onclick = async () => {
    try {
      const currentPassword = document.getElementById('auth-cur-pass').value;
      const res = await api.saveAuthConfig({ regeneratePin: true, currentPassword });
      if (res.security?.pin) {
        document.getElementById('qr-pin').textContent = res.security.pin;
        notify(`تم توليد رمز ربط جديد: ${res.security.pin}`, 'success');
      }
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  document.getElementById('btn-save-wifi-creds').onclick = async (e) => {
    const btn = e.currentTarget;
    const ssid24 = document.getElementById('w24-ssid-in').value.trim();
    const password24 = document.getElementById('w24-pass-in').value;
    const ssid5 = document.getElementById('w5-ssid-in').value.trim();
    const password5 = document.getElementById('w5-pass-in').value;
    if (!confirm('سيتم تحديث اسم/كلمة مرور الواي فاي وإعادة تشغيل بث الشبكة اللاسلكية لثوانٍ. متابعة؟')) return;
    btn.disabled = true;
    try {
      const res = await api.saveWifiCredentials({ ssid24, password24, ssid5, password5 });
      document.getElementById('w24-pass-in').value = '';
      document.getElementById('w5-pass-in').value = '';
      renderWifiSec(res.wifiSec);
      notify('تم تحديث بيانات الواي فاي وتشفيرها في الراوتر بنجاح', 'success');
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      btn.disabled = false;
    }
  };

  document.getElementById('btn-save-dataplan').onclick = async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    try {
      const res = await api.saveDataPlan({
        enabled: document.getElementById('dp-enable').checked,
        limitValue: Number(document.getElementById('dp-val').value || 500),
        limitUnit: document.getElementById('dp-unit').value,
        startDay: Number(document.getElementById('dp-day').value || 1),
        threshold: 90
      });
      renderTelemetry(res.telemetry);
      notify('تم حفظ إعدادات الباقة الشهرية داخل الراوتر', 'success');
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      btn.disabled = false;
    }
  };

  document.getElementById('btn-clear-traffic').onclick = async () => {
    if (!confirm('تأكيد تصفير عدادات استهلاك البيانات في الراوتر؟')) return;
    try {
      const res = await api.clearTrafficStats();
      renderTelemetry(res.telemetry);
      notify('تم تصفير عداد الاستهلاك في الراوتر', 'info');
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  document.getElementById('btn-force-wifi-sync').onclick = async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    notify('جاري إنعاش اتصال هواتف الواي فاي لتطبيق الحظر وتجديد DNS فوراً...', 'info');
    try {
      const res = await api.saveHardware({ action: 'forceClientRefresh' });
      renderWifiSec(res.wifiSec);
      notify('تم تجديد اتصال جميع هواتف الواي فاي وتطبيق القواعد فوراً', 'success');
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      btn.disabled = false;
    }
  };

  document.getElementById('btn-run-inspect').onclick = async (e) => {
    const dom = document.getElementById('insp-domain-in').value.trim();
    if (!dom) return notify('أدخل اسم نطاق لفحصه أولاً', 'error');
    const btn = e.currentTarget;
    btn.disabled = true;
    const box = document.getElementById('insp-result-box');
    box.innerHTML = `<div class="empty-state">جاري فحص DNS ونواة الراوتر واختبار منفذ 443...</div>`;
    try {
      const { report } = await api.inspectDomain(dom);
      const sockBlocked = report.liveSocketTest.status === 'BLOCKED_TIMEOUT' || report.liveSocketTest.status === 'BLOCKED_ERROR';
      box.innerHTML = `
        <div class="row-item">
          <span>الحالة النهائية لـ <strong class="mono">${report.domain}</strong></span>
          <span class="tag ${report.effectivelyBlocked ? 'tag-danger' : 'tag-success'}">${report.effectivelyBlocked ? 'محظور فعلياً' : 'مسموح / غير محظور'}</span>
        </div>
        <div class="row-item">
          <span>قرار خادم DNS المحلي</span>
          <strong class="mono">${report.dnsSinkhole.blocked ? 'حجب (0.0.0.0) — ' + report.dnsSinkhole.reason : report.dnsSinkhole.reason}</strong>
        </div>
        <div class="row-item">
          <span>إسقاط الحزم بنواة الراوتر</span>
          <span class="tag ${report.routerKernel.ipDroppedInKernel ? 'tag-danger' : 'tag-neutral'} mono">${report.routerKernel.ipDroppedInKernel ? 'مسقط بالنواة (' + report.routerKernel.matchedIp + ')' : 'غير مدرج مباشرة'}</span>
        </div>
        <div class="row-item">
          <span>دروع منع التحايل النشطة بالنواة</span>
          <span class="mono card-sub">IPv6 Shield: ${report.routerKernel.ipv6ShieldActive ? 'نشط' : 'متوقف'} • QUIC Lock: ${report.routerKernel.quicBlocked ? 'نشط' : 'متوقف'}</span>
        </div>
        <div class="row-item">
          <span>اختبار الاتصال المباشر (TCP 443)</span>
          <span class="tag ${sockBlocked ? 'tag-danger' : 'tag-accent'} mono">${sockBlocked ? 'تم إسقاط الحزمة بنجاح (TIMEOUT)' : report.liveSocketTest.status + ' (' + report.liveSocketTest.ms + ' ms)'}</span>
        </div>
      `;
    } catch (err) {
      box.innerHTML = `<div class="empty-state">${err.message}</div>`;
    } finally {
      btn.disabled = false;
    }
  };

  document.getElementById('btn-add-schedule').onclick = async (e) => {
    const sel = document.getElementById('sch-dev-sel');
    const mac = sel.value;
    const deviceName = sel.selectedOptions[0]?.dataset?.name || mac;
    const startTime = document.getElementById('sch-start').value;
    const endTime = document.getElementById('sch-end').value;
    const week = document.getElementById('sch-week').value;
    const btn = e.currentTarget;
    btn.disabled = true;
    try {
      const res = await api.addSchedule({ mac, deviceName, startTime, endTime, week });
      state.schedules = res.schedules || [];
      renderSchedules();
      notify('تم حفظ الجدول الزمني داخل ذاكرة الراوتر بنجاح', 'success');
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      btn.disabled = false;
    }
  };

  // Guest Wi-Fi & Hidden H122-373 Hardware Controls
  document.getElementById('btn-save-guest-wifi').onclick = async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    try {
      const res = await api.saveHardware({
        action: 'guestWifi',
        enabled: document.getElementById('guest-wifi-enable').checked,
        offTimeHours: document.getElementById('guest-wifi-hours').value
      });
      if (res.guestQrDataUrl && state.serverInfo) state.serverInfo.guestQrDataUrl = res.guestQrDataUrl;
      renderWifiSec(res.wifiSec);
      notify('تم تحديث إعدادات شبكة الضيوف في الراوتر', 'success');
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      btn.disabled = false;
    }
  };

  document.getElementById('btn-show-guest-qr').onclick = () => {
    const ssid = state.wifiSec?.guestWifi?.ssid || 'KSA_STC_Guest';
    const qr = state.serverInfo?.guestQrDataUrl || '';
    openModal(`باركود شبكة الضيوف — ${ssid}`, `
      <div style="display:flex; flex-direction:column; align-items:center; text-align:center; gap:12px">
        <p class="card-sub">امسح الرمز بكاميرا الجوال للاتصال المباشر بشبكة الضيوف المعزولة دون مشاركة كلمة مرور شبكتك الأساسية.</p>
        ${qr ? `<div style="padding:14px; border-radius:12px; background:#0f172a; border:1px solid var(--border-strong)"><img src="${qr}" alt="Guest QR" style="width:190px; height:190px; display:block" /></div>` : ''}
        <div class="tag tag-accent mono">${ssid}</div>
      </div>
    `);
  };

  document.getElementById('hw-antenna-sel').onchange = async (e) => {
    try {
      const res = await api.saveHardware({ action: 'antenna', mode: e.target.value });
      renderWifiSec(res.wifiSec);
      notify('تم تحديث وضع هوائيات الجيل الخامس في الراوتر', 'success');
    } catch (err) {
      notify(err.message, 'error');
    }
  };
  document.getElementById('hw-mtu-sel').onchange = async (e) => {
    try {
      const res = await api.saveHardware({ action: 'mtu', mtu: Number(e.target.value) });
      renderWifiSec(res.wifiSec);
      notify(`تم ضبط حجم الحزمة MTU على ${e.target.value}`, 'success');
    } catch (err) {
      notify(err.message, 'error');
    }
  };
  document.getElementById('hw-led-night').onchange = async (e) => {
    try {
      const res = await api.saveHardware({ action: 'led', enabled: e.target.checked, start: '00:00', end: '06:00' });
      renderWifiSec(res.wifiSec);
      notify(e.target.checked ? 'تم تفعيل الإطفاء الليلي لإضاءة الراوتر' : 'تم إبقاء إضاءة الراوتر تعمل دائماً', 'success');
    } catch (err) {
      e.target.checked = !e.target.checked;
      notify(err.message, 'error');
    }
  };
  document.getElementById('hw-auto-reboot').onchange = async (e) => {
    try {
      const res = await api.saveHardware({ action: 'autoReboot', enabled: e.target.checked, days: 7 });
      renderWifiSec(res.wifiSec);
      notify(e.target.checked ? 'تم تفعيل الإنعاش الأسبوعي التلقائي للراوتر' : 'تم إيقاف إعادة التشغيل المجدولة', 'success');
    } catch (err) {
      e.target.checked = !e.target.checked;
      notify(err.message, 'error');
    }
  };

  document.getElementById('btn-enable-router-dns').onclick = async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    try {
      const res = await api.saveDnsSettings({ activateOnRouterDhcp: true });
      renderWifiSec(res.wifiSec);
      notify('تم تعميم خادم الفلترة على جميع أجهزة الراوتر بنجاح. أعد تشغيل الواي فاي بالهواتف لتجديد العنوان فوراً.', 'success');
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      btn.disabled = false;
    }
  };

  document.getElementById('btn-disable-router-dns').onclick = async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    try {
      const res = await api.saveDnsSettings({ activateOnRouterDhcp: false });
      renderWifiSec(res.wifiSec);
      notify('تمت استعادة إعداد DNS الافتراضي للراوتر', 'success');
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      btn.disabled = false;
    }
  };

  document.getElementById('btn-clear-logs').onclick = async () => {
    const res = await api.clearDnsLogs();
    renderDnsLogs(res.dnsStatus);
  };

  document.getElementById('btn-browse-exe').onclick = async () => {
    try {
      const picked = await api.browsePcExe();
      if (!picked.cancelled && picked.exePath) {
        document.getElementById('pc-path-in').value = picked.exePath;
        if (!document.getElementById('pc-name-in').value.trim()) {
          document.getElementById('pc-name-in').value = picked.name || picked.exeName;
        }
      }
    } catch (e) {
      notify(e.message, 'error');
    }
  };

  document.getElementById('btn-pc-block-net').onclick = async () => {
    const name = document.getElementById('pc-name-in').value.trim();
    const exePath = document.getElementById('pc-path-in').value.trim();
    try {
      const res = await api.savePcAppRule({ name, exePath, blockInternet: true });
      state.pcAppRules = res.rules;
      renderPcRules();
      notify('تم حظر الإنترنت والتحميل عن البرنامج عبر جدار حماية Windows', 'success');
    } catch (e) {
      notify(e.message, 'error');
    }
  };

  document.getElementById('btn-pc-block-run').onclick = async () => {
    const name = document.getElementById('pc-name-in').value.trim();
    const exePath = document.getElementById('pc-path-in').value.trim();
    if (!name && !exePath) return notify('أدخل اسم البرنامج أو مساره أولاً', 'error');
    try {
      const res = await api.savePcAppRule({ name, exePath, blockRun: true });
      state.pcAppRules = res.rules;
      renderPcRules();
      notify('تم تفعيل منع تشغيل البرنامج', 'success');
    } catch (e) {
      notify(e.message, 'error');
    }
  };

  document.getElementById('btn-refresh-pcapps').onclick = loadPcApps;
  document.getElementById('btn-refresh-devs').onclick = () => {
    api.getDevices().then((r) => { state.devices = r.devices; renderDevices(); notify('تم تحديث الأجهزة', 'info'); });
  };

  document.getElementById('btn-save-wifi').onclick = async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    try {
      const res = await api.saveWifi({
        enable24: document.getElementById('w24-enable').checked,
        enable5: document.getElementById('w5-enable').checked,
        mode24: document.getElementById('w24-mode').value,
        bw5: document.getElementById('w5-bw').value
      });
      renderWifiSec(res.wifiSec);
      notify('تم حفظ إعدادات الواي فاي في الراوتر', 'success');
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      btn.disabled = false;
    }
  };

  const bindSec = (id, type, fn) => {
    document.getElementById(id).onchange = async (e) => {
      try {
        const res = await api.saveSecurity({ type, ...fn(e.target.checked) });
        renderWifiSec(res.wifiSec);
        notify('تم حفظ الإعداد في الراوتر', 'success');
      } catch (err) {
        e.target.checked = !e.target.checked;
        notify(err.message, 'error');
      }
    };
  };
  bindSec('sec-nat', 'nat', (v) => ({ coneNat: v }));
  bindSec('sec-dmz', 'dmz', (v) => ({ enabled: v, ip: state.serverInfo?.localIp || state.wifiSec?.security?.dmzIp || '192.168.8.100' }));
  bindSec('sec-upnp', 'upnp', (v) => ({ enabled: v }));
  bindSec('sec-sip', 'sip', (v) => ({ enabled: v }));
  bindSec('sec-fw', 'firewall', (v) => ({ firewallEnabled: v }));

  document.getElementById('btn-ov-renew-ip').onclick = async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    notify('جاري إعادة ربط البيانات للحصول على عنوان IP جديد...', 'info');
    try {
      const res = await api.changeWanIp();
      renderTelemetry(res.telemetry);
      notify(`تم تجديد العنوان من ${res.oldIp} إلى ${res.newIp}`, 'success');
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      btn.disabled = false;
    }
  };

  document.getElementById('btn-ov-audio-meter').onclick = () => {
    const on = audioMeter.toggle();
    document.getElementById('lbl-audio-meter').textContent = on ? 'إيقاف الموجّه الصوتي' : 'موجّه الإشارة الصوتي';
  };

  document.getElementById('side-watchdog-toggle').onchange = async (e) => {
    try {
      await api.saveWatchdog({ enabled: e.target.checked });
      notify(e.target.checked ? 'تم تفعيل حارس تردد 5G التلقائي' : 'تم إيقاف الحارس التلقائي', 'info');
    } catch (err) {
      e.target.checked = !e.target.checked;
      notify(err.message, 'error');
    }
  };

  document.querySelectorAll('.mode-btn').forEach((btn) => {
    btn.onclick = async () => {
      const scene = btn.dataset.scene;
      btn.disabled = true;
      try {
        const res = await api.activateScene(scene);
        state.activeScene = res.activeScene;
        state.networkApps = res.networkApps;
        document.querySelectorAll('.mode-btn').forEach((b) => b.classList.toggle('active', b.dataset.scene === scene));
        renderNetApps();
        renderDnsLogs(res.dnsStatus);
        notify('تم تفعيل نمط التشغيل بنجاح', 'success');
      } catch (err) {
        notify(err.message, 'error');
      } finally {
        btn.disabled = false;
      }
    };
  });

  document.querySelectorAll('[data-start-timer]').forEach((btn) => {
    btn.onclick = async () => {
      const minutes = Number(btn.dataset.startTimer);
      const scene = document.getElementById('timer-scene-sel').value;
      btn.disabled = true;
      try {
        const res = await api.startTimer({ minutes, scene });
        state.focusTimer = res.focusTimer;
        state.activeScene = res.activeScene;
        state.networkApps = res.networkApps;
        document.querySelectorAll('.mode-btn').forEach((b) => b.classList.toggle('active', b.dataset.scene === res.activeScene));
        renderNetApps();
        notify(`تم بدء المؤقت لمدة ${minutes} دقيقة`, 'success');
      } catch (err) {
        notify(err.message, 'error');
      } finally {
        btn.disabled = false;
      }
    };
  });

  document.getElementById('btn-stop-timer').onclick = async () => {
    try {
      const res = await api.stopTimer();
      state.focusTimer = res.focusTimer;
      state.activeScene = res.activeScene;
      state.networkApps = res.networkApps;
      document.querySelectorAll('.mode-btn').forEach((b) => b.classList.toggle('active', b.dataset.scene === 'normal'));
      renderNetApps();
      notify('تم إيقاف المؤقت والعودة للوضع القياسي', 'info');
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  document.getElementById('btn-start-speed').onclick = async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    document.getElementById('st-prog').style.width = '8%';
    try {
      await api.runSpeedtest();
      notify('اكتمل فحص السرعة وزمن الاستجابة', 'success');
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      btn.disabled = false;
    }
  };

  document.getElementById('btn-run-ping').onclick = loadPingList;
  document.getElementById('btn-refresh-sms').onclick = loadSmsList;
  document.getElementById('btn-send-sms').onclick = async () => {
    const phone = document.getElementById('sms-to').value.trim();
    const content = document.getElementById('sms-body').value.trim();
    if (!phone || !content) return notify('أدخل رقم المستلم ونص الرسالة', 'error');
    try {
      await api.sendSms({ phone, content });
      document.getElementById('sms-body').value = '';
      notify('تم إرسال الرسالة النصية بنجاح', 'success');
    } catch (e) {
      notify(e.message, 'error');
    }
  };

  document.getElementById('pref-startup').onchange = async (e) => {
    try {
      const res = await api.setWindowsStartup(e.target.checked);
      e.target.checked = res.startupEnabled;
      notify(res.startupEnabled ? 'تم تفعيل التشغيل التلقائي مع بدء Windows' : 'تم إيقاف التشغيل التلقائي', 'success');
    } catch (err) {
      e.target.checked = !e.target.checked;
      notify(err.message, 'error');
    }
  };

  document.getElementById('btn-export-cfg').onclick = async () => {
    try {
      const res = await api.exportBackup();
      const blob = new Blob([JSON.stringify(res.backup, null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `SHBAKH-Config-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      notify('تم تصدير ملف الإعدادات', 'success');
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  document.getElementById('inp-import-cfg').onchange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      const res = await api.importBackup(parsed);
      state.domainRules = res.domainRules;
      state.networkApps = res.networkApps;
      state.pcAppRules = res.pcAppRules;
      renderDomainRules();
      renderNetApps();
      renderAdBlocker();
      renderMemberPortal();
      renderPcRules();
      renderAutoGameBoost();
      renderBandwidthRadar();
      renderSnapshots();
      renderSceneSchedules();
      notify('تم استيراد النسخة الاحتياطية بنجاح', 'success');
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      e.target.value = '';
    }
  };

  document.getElementById('btn-reboot-router').onclick = async () => {
    if (!confirm('تأكيد إعادة تشغيل الراوتر الآن؟ سينقطع الاتصال لمدة دقيقة تقريباً.')) return;
    try {
      await api.rebootRouter();
      notify('تم إرسال أمر إعادة التشغيل إلى الراوتر', 'info');
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  document.getElementById('btn-save-creds').onclick = async () => {
    const host = document.getElementById('cfg-host').value.trim();
    const password = document.getElementById('cfg-pass').value;
    try {
      const res = await api.saveCredentials({ ...(host ? { host } : {}), ...(password ? { password } : {}) });
      renderTelemetry(res.telemetry);
      document.getElementById('cfg-pass').value = '';
      notify('تم حفظ بيانات الراوتر والاتصال بنجاح', 'success');
    } catch (e) {
      notify(e.message, 'error');
    }
  };

  document.getElementById('btn-save-sec-router').onclick = async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    const host = document.getElementById('sec-rtr-host').value.trim();
    const password = document.getElementById('sec-rtr-pass').value;
    try {
      const res = await api.saveSecondaryRouter({ enabled: true, host, password });
      state.secondaryRouter = {
        config: { enabled: true, host },
        status: res.status,
        topology: res.topology
      };
      document.getElementById('sec-rtr-pass').value = '';
      renderSecondaryRouter();
      if (res.status?.reachable) {
        notify(`تم الربط المباشر مع الراوتر المقوي (${res.status.deviceName || res.status.protocol}) ومزامنة قواعد الحظر`, 'success');
      } else {
        notify(res.status?.error || 'الراوتر المقوي يعمل بوضع الجسر الشفاف وتخضع أجهزته تلقائياً لفلتر الراوتر الأساسي', 'info');
      }
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      btn.disabled = false;
    }
  };

  // Real-time WebSocket Updates
  api.on('ws-state', (online) => {
    document.getElementById('ws-dot').classList.toggle('offline', !online);
  });
  api.on('telemetry', (p) => {
    renderTelemetry(p.telemetry || p);
    if (p.dnsStatus) renderDnsLogs(p.dnsStatus);
  });
  api.on('dns-blocked', (ev) => {
    if (state.dnsStatus) {
      state.dnsStatus.totalBlocked = (state.dnsStatus.totalBlocked || 0) + 1;
      state.dnsStatus.recentBlocks = [ev, ...(state.dnsStatus.recentBlocks || [])].slice(0, 30);
      renderDnsLogs(state.dnsStatus);
    }
  });
  api.on('pc-app-killed', (ev) => {
    notify(`تم إيقاف محاولة تشغيل ${ev.name}`, 'info');
    loadPcApps();
  });
  api.on('timer-updated', (p) => {
    state.focusTimer = p.focusTimer || { active: false };
    if (p.activeScene) {
      state.activeScene = p.activeScene;
      document.querySelectorAll('.mode-btn').forEach((b) => b.classList.toggle('active', b.dataset.scene === p.activeScene));
    }
    if (p.networkApps) { state.networkApps = p.networkApps; renderNetApps(); }
  });
  api.on('speedtest-progress', (p) => {
    document.getElementById('st-prog').style.width = `${p.progress || 0}%`;
    document.getElementById('st-phase-lbl').textContent =
      p.phase === 'download' ? 'جاري قياس سرعة التنزيل...' : p.phase === 'upload' ? 'جاري قياس سرعة الرفع...' : p.phase === 'done' ? 'اكتمل الفحص' : 'قياس الاستجابة الأساسية...';
    if (p.dlMbps !== undefined) document.getElementById('st-dl').innerHTML = `${p.dlMbps} <small style="font-size:12px">Mbps</small>`;
    if (p.ulMbps !== undefined) document.getElementById('st-ul').innerHTML = `${p.ulMbps} <small style="font-size:12px">Mbps</small>`;
    if (p.basePingMs !== undefined) document.getElementById('st-ping-base').textContent = `${p.basePingMs} ms`;
    if (p.loadedPingMs !== undefined) document.getElementById('st-ping-load').textContent = `${p.loadedPingMs} ms`;
    if (p.bufferbloatMs !== undefined) document.getElementById('st-bloat').textContent = `+${p.bufferbloatMs} ms`;
  });
  api.on('rules-updated', (p) => {
    if (p.domainRules) state.domainRules = p.domainRules;
    if (p.networkApps) state.networkApps = p.networkApps;
    if (p.wifiSec) renderWifiSec(p.wifiSec);
    if (p.dnsStatus) renderDnsLogs(p.dnsStatus);
    renderDomainRules();
    renderNetApps();
  });
  // Multi-Engine AdBlocker & Self-Service Member Portal Renderers
  function renderAdBlocker(abData) {
    if (abData) state.adBlock = abData;
    const ab = state.adBlock;
    if (!ab) return;

    document.getElementById('ab-master-enable').checked = !!ab.enabled;
    document.getElementById('ab-loaded-pill').textContent = `${(ab.totalLoadedDomains || 0).toLocaleString('en-US')} نطاق محمل`;
    document.getElementById('ab-blocked-pill').textContent = `${(ab.totalAdsBlocked || 0).toLocaleString('en-US')} إعلان مصدود`;
    document.getElementById('ab-aggr-sel').value = ab.aggressiveness || 'balanced';
    document.getElementById('ab-upstream-sel').value = ab.upstreamProfile || 'isp_fast';
    document.getElementById('ab-resp-sel').value = ab.responseMode || 'zero_ip';
    document.getElementById('ab-scope-sel').value = ab.mode || 'all';
    document.getElementById('ab-allow-user').checked = ab.allowUserOverride !== false;

    document.querySelectorAll('[data-ab-cat]').forEach((chk) => {
      const k = chk.dataset.abCat;
      chk.checked = ab.categories?.[k] !== false;
    });

    const devWrap = document.getElementById('ab-dev-picker');
    const abSelDevs = new Set(ab.devices || []);
    if ((ab.mode || 'all') === 'all') {
      devWrap.style.display = 'none';
    } else {
      devWrap.style.display = 'block';
      const chips = document.getElementById('ab-dev-chips');
      chips.innerHTML = state.devices
        .filter((d) => d.ip)
        .map((d) => `<div class="chip ${abSelDevs.has(d.ip) ? 'selected' : ''}" data-ab-ip="${d.ip}">${icon(d.icon, 13)} <span>${d.displayName}</span></div>`)
        .join('');
      chips.querySelectorAll('[data-ab-ip]').forEach((el) => {
        el.onclick = async () => {
          const ip = el.dataset.abIp;
          if (abSelDevs.has(ip)) abSelDevs.delete(ip); else abSelDevs.add(ip);
          const res = await api.saveAdBlockSettings({ devices: [...abSelDevs] });
          renderAdBlocker(res.adBlock);
        };
      });
    }

    const srcBox = document.getElementById('ab-sources-list');
    srcBox.innerHTML = (ab.sources || []).map((s) => `
      <div class="row-item">
        <div class="row-main">
          <div class="row-title">
            <strong>${s.name}</strong>
            <span class="tag tag-neutral mono">${(s.count || 0).toLocaleString('en-US')} نطاق</span>
          </div>
          <div class="row-sub">${s.description || s.url}</div>
        </div>
        <div style="display:flex; align-items:center; gap:7px">
          <label class="switch"><input type="checkbox" data-ab-src="${s.id}" data-cust="${s.isCustom ? '1' : '0'}" ${s.enabled ? 'checked' : ''} /><span class="switch-track"></span></label>
          ${s.isCustom ? `<button class="btn btn-sm btn-danger" data-ab-src-del="${s.id}">${icon('trash', 13)}</button>` : ''}
        </div>
      </div>
    `).join('');

    srcBox.querySelectorAll('[data-ab-src]').forEach((chk) => {
      chk.onchange = async () => {
        chk.disabled = true;
        try {
          let res;
          if (chk.dataset.cust === '1') {
            res = await api.saveAdBlockSettings({ toggleCustomList: { id: chk.dataset.abSrc, enabled: chk.checked } });
          } else {
            const curIds = new Set((ab.sources || []).filter((x) => !x.isCustom && x.enabled).map((x) => x.id));
            if (chk.checked) curIds.add(chk.dataset.abSrc); else curIds.delete(chk.dataset.abSrc);
            res = await api.saveAdBlockSettings({ enabledLists: [...curIds] });
          }
          renderAdBlocker(res.adBlock);
          notify('تم تحديث قوائم مانع الإعلانات', 'success');
        } catch (err) { notify(err.message, 'error'); }
        finally { chk.disabled = false; }
      };
    });

    srcBox.querySelectorAll('[data-ab-src-del]').forEach((btn) => {
      btn.onclick = async () => {
        const res = await api.saveAdBlockSettings({ deleteCustomListId: btn.dataset.abSrcDel });
        renderAdBlocker(res.adBlock);
        notify('تم حذف القائمة المخصصة', 'info');
      };
    });

    const renderChips = (arr, boxId, keyName) => {
      const box = document.getElementById(boxId);
      box.innerHTML = !arr.length
        ? `<span class="card-sub">فارغ حالياً</span>`
        : arr.map((d) => `<div class="chip selected" data-del-dom="${d}"><span class="mono">${d}</span> ${icon('x', 13)}</div>`).join('');
      box.querySelectorAll('[data-del-dom]').forEach((el) => {
        el.onclick = async () => {
          const next = arr.filter((x) => x !== el.dataset.delDom);
          const res = await api.saveAdBlockSettings({ [keyName]: next });
          renderAdBlocker(res.adBlock);
        };
      });
    };
    renderChips(ab.whitelist || [], 'ab-wl-chips', 'whitelist');
    renderChips(ab.customBlacklist || [], 'ab-bl-chips', 'customBlacklist');
  }

  function renderMemberPortal() {
    const mp = state.memberPortal || {};
    document.getElementById('portal-enable-chk').checked = mp.enabled !== false;
    document.getElementById('portal-allow-ab').checked = mp.allowSelfAdBlock !== false;
    document.getElementById('portal-allow-self').checked = mp.allowSelfAppBlock !== false;
    document.getElementById('portal-allow-name').checked = mp.allowCustomName !== false;

    if (state.serverInfo?.portalQrDataUrl) document.getElementById('portal-qr-img').src = state.serverInfo.portalQrDataUrl;
    if (state.serverInfo?.portalUrl) document.getElementById('portal-url-lbl').textContent = state.serverInfo.portalUrl;

    const profiles = Object.values(state.memberProfiles || {}).sort((a, b) => (b.lastSeenAt || 0) - (a.lastSeenAt || 0));
    const box = document.getElementById('portal-profiles-list');
    if (!profiles.length) {
      box.innerHTML = `<div class="empty-state">لم يدخل أي جهاز لبوابته الشخصية بعد. شارك الرابط أو الباركود ليظهر كل جهاز هنا فور دخوله.</div>`;
      return;
    }
    box.innerHTML = profiles.map((p) => {
      const abLbl = p.adBlock?.mode === 'on' ? 'مفعل شخصياً' : p.adBlock?.mode === 'off' ? 'متوقف شخصياً' : 'تلقائي';
      return `
        <div class="row-item">
          <div style="display:flex; align-items:center; gap:10px; min-width:0; flex:1">
            <div class="brand-mark" style="background:var(--bg-surface); color:var(--accent-text); border:1px solid var(--border-subtle)">
              ${icon(p.icon || 'smartphone', 17)}
            </div>
            <div class="row-main">
              <div class="row-title">
                <strong>${p.customName || p.detectedName}</strong>
                <span class="tag tag-accent mono">${p.ip}</span>
                <span class="tag tag-neutral">إعلانات: ${abLbl}</span>
              </div>
              <div class="row-sub">الهاتف: ${p.detectedName} • إعلانات مصدودة له: ${p.stats?.adsBlocked || 0} • ملاحظات محفوظة: ${(p.notes || []).length}</div>
            </div>
          </div>
          <button class="btn btn-sm btn-danger" data-mp-reset="${p.ip}" title="إعادة ضبط صفحة هذا العضو">${icon('trash', 13)}</button>
        </div>
      `;
    }).join('');

    box.querySelectorAll('[data-mp-reset]').forEach((btn) => {
      btn.onclick = async () => {
        if (!confirm('حذف وإعادة ضبط البيانات المحفوظة لصفحة هذا الجهاز؟')) return;
        const res = await api.savePortalSettings({ deleteProfileIp: btn.dataset.mpReset });
        state.memberProfiles = res.memberProfiles || {};
        renderMemberPortal();
        notify('تمت إعادة ضبط صفحة الجهاز', 'info');
      };
    });
  }

  document.getElementById('ab-master-enable').onchange = async (e) => {
    try {
      const res = await api.saveAdBlockSettings({ enabled: e.target.checked });
      renderAdBlocker(res.adBlock);
      if (res.dnsStatus) renderDnsLogs(res.dnsStatus);
      updateFilterCounters();
      notify(e.target.checked ? 'تم تفعيل مانع الإعلانات المتعدد على الشبكة بالكامل' : 'تم إيقاف مانع الإعلانات العام', 'success');
    } catch (err) { e.target.checked = !e.target.checked; notify(err.message, 'error'); }
  };

  ['ab-aggr-sel', 'ab-upstream-sel', 'ab-resp-sel', 'ab-scope-sel'].forEach((id) => {
    document.getElementById(id).onchange = async () => {
      const res = await api.saveAdBlockSettings({
        aggressiveness: document.getElementById('ab-aggr-sel').value,
        upstreamProfile: document.getElementById('ab-upstream-sel').value,
        responseMode: document.getElementById('ab-resp-sel').value,
        mode: document.getElementById('ab-scope-sel').value
      });
      renderAdBlocker(res.adBlock);
      notify('تم حفظ خيارات مانع الإعلانات', 'success');
    };
  });

  document.getElementById('ab-allow-user').onchange = async (e) => {
    const res = await api.saveAdBlockSettings({ allowUserOverride: e.target.checked });
    renderAdBlocker(res.adBlock);
    notify('تم تحديث صلاحية تخصيص مانع الإعلانات للأعضاء', 'success');
  };

  document.querySelectorAll('[data-ab-cat]').forEach((chk) => {
    chk.onchange = async () => {
      const cats = {};
      document.querySelectorAll('[data-ab-cat]').forEach((c) => { cats[c.dataset.abCat] = c.checked; });
      const res = await api.saveAdBlockSettings({ categories: cats });
      renderAdBlocker(res.adBlock);
      notify('تم تحديث فئات حجب الإعلانات', 'success');
    };
  });

  document.getElementById('btn-ab-refresh-lists').onclick = async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    document.getElementById('lbl-ab-refresh').textContent = 'جاري التحميل...';
    try {
      const res = await api.refreshAdBlockLists();
      renderAdBlocker(res.adBlock);
      notify(`تم تحديث القوائم الحية (${res.adBlock.totalLoadedDomains.toLocaleString('en-US')} نطاق إعلاني نشط)`, 'success');
    } catch (err) { notify(err.message, 'error'); }
    finally {
      btn.disabled = false;
      document.getElementById('lbl-ab-refresh').textContent = 'تحديث قوائم الإعلانات الآن';
    }
  };

  document.getElementById('btn-ab-add-list').onclick = async () => {
    const name = document.getElementById('ab-cust-name').value.trim();
    const url = document.getElementById('ab-cust-url').value.trim();
    if (!/^https?:\/\//i.test(url)) return notify('أدخل رابط قائمة يبدأ بـ https://', 'error');
    const res = await api.saveAdBlockSettings({ addCustomList: { name: name || 'قائمة خارجية', url } });
    document.getElementById('ab-cust-name').value = '';
    document.getElementById('ab-cust-url').value = '';
    renderAdBlocker(res.adBlock);
    notify('تمت إضافة القائمة وجاري تحميل نطاقاتها في الخلفية', 'success');
  };

  document.getElementById('btn-ab-wl-add').onclick = async () => {
    const v = document.getElementById('ab-wl-in').value.trim().toLowerCase();
    if (!v || !v.includes('.')) return notify('أدخل اسم نطاق صحيح', 'error');
    const res = await api.saveAdBlockSettings({ whitelist: [...(state.adBlock?.whitelist || []), v] });
    document.getElementById('ab-wl-in').value = '';
    renderAdBlocker(res.adBlock);
    notify('تم استثناء النطاق من مانع الإعلانات', 'success');
  };

  document.getElementById('btn-ab-bl-add').onclick = async () => {
    const v = document.getElementById('ab-bl-in').value.trim().toLowerCase();
    if (!v || !v.includes('.')) return notify('أدخل اسم نطاق صحيح', 'error');
    const res = await api.saveAdBlockSettings({ customBlacklist: [...(state.adBlock?.customBlacklist || []), v] });
    document.getElementById('ab-bl-in').value = '';
    renderAdBlocker(res.adBlock);
    notify('تمت إضافة النطاق للقائمة السوداء الإعلانية', 'success');
  };

  ['portal-enable-chk', 'portal-allow-ab', 'portal-allow-self', 'portal-allow-name'].forEach((id) => {
    document.getElementById(id).onchange = async () => {
      const res = await api.savePortalSettings({
        enabled: document.getElementById('portal-enable-chk').checked,
        allowSelfAdBlock: document.getElementById('portal-allow-ab').checked,
        allowSelfAppBlock: document.getElementById('portal-allow-self').checked,
        allowCustomName: document.getElementById('portal-allow-name').checked
      });
      state.memberPortal = res.memberPortal;
      notify('تم حفظ صلاحيات بوابة الصفحات الشخصية', 'success');
    };
  });

  document.getElementById('btn-copy-portal-url').onclick = () => {
    const u = state.serverInfo?.portalUrl || `${location.origin}/me`;
    navigator.clipboard?.writeText(u);
    notify(`تم نسخ رابط البوابة الشخصية: ${u}`, 'success');
  };

  api.on('adblock-updated', (p) => {
    if (p.adBlock) renderAdBlocker(p.adBlock);
    if (p.dnsStatus) renderDnsLogs(p.dnsStatus);
    updateFilterCounters();
  });
  api.on('portal-updated', (p) => {
    if (p.memberPortal) state.memberPortal = p.memberPortal;
    if (p.memberProfiles) state.memberProfiles = p.memberProfiles;
    renderMemberPortal();
  });

  api.on('devices-updated', (devs) => {
    state.devices = devs;
    renderDevices();
  });
  api.on('freeze-updated', (p) => {
    syncFreezeButton(p.networkFreeze);
    if (p.devices) { state.devices = p.devices; renderDevices(); }
    if (p.dnsStatus) renderDnsLogs(p.dnsStatus);
  });

  api.on('smarttune-progress', (p) => {
    const diagBtn = document.getElementById('btn-diag-boost');
    if (diagBtn && diagBtn.disabled && p?.message) diagBtn.textContent = p.message;
  });

  function renderSmartReport(res) {
    const r = res.report || {};
    const fmt = (v, u = '') => (v === null || v === undefined ? '—' : v + u);
    const pingRow = r.before && r.after ? `
      <div class="row-item" style="flex-direction:column; align-items:stretch; gap:6px">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px">
          <span style="font-size:12.5px; font-weight:700">البنق الحقيقي (قبل ← بعد)</span>
          <span class="mono" style="font-size:12.5px; font-weight:700; color:var(--emerald)">${fmt(r.before.latencyMs, 'ms')} ← ${fmt(r.after.latencyMs, 'ms')}</span>
        </div>
        <div class="mono" style="font-size:11.5px; color:var(--text-2); display:flex; flex-wrap:wrap; gap:10px">
          <span>LAN: ${fmt(r.after.lanMs, 'ms')}</span>
          <span>STC: ${fmt(r.after.ispMs, 'ms')}</span>
          <span>ألعاب الخليج: ${fmt(r.after.gamingMeMs, 'ms')}</span>
          <span>أوروبا: ${fmt(r.after.gamingEuMs, 'ms')}</span>
          <span>Jitter: ${fmt(r.before.jitterMs)}→${fmt(r.after.jitterMs)}ms</span>
          <span>فقد: ${fmt(r.after.lossPct, '%')}</span>
        </div>
      </div>` : '';

    const steps = (r.steps || []).map((s) => `
      <div class="row-item" style="gap:10px; align-items:flex-start">
        <span style="color:${s.status === 'warn' ? 'var(--amber)' : s.status === 'skip' ? 'var(--text-2)' : 'var(--emerald)'}">${icon('check', 16)}</span>
        <span style="font-size:12.5px"><b>${escapeHtml(s.title)}:</b> ${escapeHtml(s.detail)}</span>
      </div>`).join('');

    let dnsHtml = '';
    if (Array.isArray(r.dns) && r.dns.length) {
      dnsHtml = `<div class="card-sub" style="margin-top:4px">مقارنة سرعة خوادم DNS الفعلية</div>` +
        r.dns.map((d, i) => `
          <div class="row-item" style="font-size:12px">
            <span>${i === 0 ? '★ ' : ''}${escapeHtml(d.name)} <span class="mono" style="color:var(--text-2)">(${escapeHtml(d.primary)})</span></span>
            <span class="mono">${fmt(d.avgMs, 'ms')} • jitter ${fmt(d.jitterMs, 'ms')}</span>
          </div>`).join('');
    }

    let bandsHtml = '';
    if (r.bands?.tested?.length) {
      bandsHtml = `<div class="card-sub" style="margin-top:4px">نتائج اختبار الترددات بالقياس الفعلي</div>` + r.bands.tested.map((t) => `
        <div class="row-item" style="font-size:12px">
          <span>${escapeHtml(t.label || t.hex)}${t.current ? ' (الأصلي)' : ''}</span>
          <span class="mono">${t.failed ? 'غير متاح' : `نقاط ${t.score}/100 | 5G SINR ${fmt(t.nrSinr)}dB | بنق ${fmt(t.latency, 'ms')}`}</span>
        </div>`).join('');
    } else if (r.bands?.baseline) {
      const b = r.bands.baseline;
      bandsHtml = `<div class="row-item" style="font-size:12px"><span>إشارة البرج الفعلية (Band ${escapeHtml(b.band || '--')})</span><span class="mono">5G SINR ${fmt(b.nrSinr)}dB | RSRP ${fmt(b.nrRsrp)}dBm | جودة ${b.signalScore}/100</span></div>`;
    }
    return pingRow + steps + dnsHtml + bandsHtml;
  }

  async function runPortalDomainFix() {
    notify('جاري إصلاح وتفعيل نطاق http://my.shbakh (جدار الحماية + hosts + DHCP + منع تسرب IPv6)...', 'info');
    try {
      const res = await api.fixPortalDomain({ fixIpv6Apn: true });
      const p = res.portal || {};
      const row = (lbl, ok) => `<div class="row-item"><span>${lbl}</span><span class="tag ${ok ? 'tag-success' : 'tag-danger'}">${ok ? 'شغّال' : 'يحتاج إصلاح'}</span></div>`;
      openModal('حالة نطاقات http://shbakh و http://my.shbakh', `
        <div style="display:flex; flex-direction:column; gap:8px">
          ${row('المنفذ 80 (فتح مباشر لـ http://shbakh و http://my.shbakh بدون أرقام)', p.port80Listening)}
          ${row('خادم DNS المحلي (المنفذ 53)', p.dnsRunning)}
          ${row('جدار حماية ويندوز للجوالات (53 / 80 / 3888)', p.firewallOpen)}
          ${row('تسجيل النطاقات على الكمبيوتر (hosts)', p.hostsOk)}
          ${row('توجيه DHCP الراوتر إلى هذا الكمبيوتر', p.routerDhcpOk)}
          ${row('إيقاف تسرب IPv6 DNS بالراوتر (IPv4-Only)', p.apnIpv4Only)}
          <div class="banner ${p.ok ? 'banner-ok' : 'banner-warn'}" style="margin-top:6px">
            ${p.ok
              ? 'تم التفعيل بالكامل! افتح http://shbakh (الإدارة برمز) أو http://shbakh/download (تحميل الأندرويد) أو http://my.shbakh (العائلة). للجوالات: أطفئ الواي فاي وأعد تشغيله مرة واحدة.'
              : escapeHtml((p.issues || []).join(' • '))}
          </div>
        </div>
      `);
      notify(p.ok ? 'تم تفعيل http://my.shbakh بنجاح!' : 'توجد خطوة لم تكتمل — راجع التقرير', p.ok ? 'success' : 'warn');
    } catch (e) {
      notify(e.message, 'error');
    }
  }
  document.getElementById('btn-fix-portal-domain')?.addEventListener('click', runPortalDomainFix);

  async function runFullNetworkBoost(deep = false) {
    const topBtn = document.getElementById('btn-top-boost');
    const diagBtn = document.getElementById('btn-diag-boost');
    if (topBtn) topBtn.disabled = true;
    if (diagBtn) { diagBtn.disabled = true; diagBtn.textContent = 'جاري القياس والضبط الذكي...'; }
    notify('ضبط ذكي: يقيس الإشارة والبنق الفعلي أولاً ثم يختار الأفضل (بدون قطع للنت).', 'info');
    try {
      const res = await api.optimizeNetwork({ tuneBands: true, deep: deep === true });
      if (res.pcHealth && state.serverInfo) state.serverInfo.pcHealth = res.pcHealth;
      if (res.telemetry) {
        state.telemetry = res.telemetry;
        renderTelemetry(res.telemetry);
        if (res.telemetry.bandConfig) renderBands(res.telemetry.bandConfig);
      }
      if (res.wifiSec) renderWifiSec(res.wifiSec);
      renderStatusBanner();

      const rowsHtml = renderSmartReport(res);
      const routerNote = res.routerNeedsAuth
        ? `<div class="banner banner-warn" style="margin-top:10px">لم يمكن الوصول لإعدادات الراوتر (${escapeHtml(res.routerError || '')}). تأكد من كلمة مرور الراوتر في الشريط العلوي.</div>`
        : '';
      const fixPortalBtn = (res.report?.portal && !res.report.portal.ok)
        ? `<button class="btn btn-primary btn-sm" id="btn-modal-fix-portal" style="margin-top:6px">إصلاح وتفعيل http://my.shbakh ومنع تسرب IPv6 الآن</button>`
        : '';
      const deepBtn = (res.report?.bands && !res.report.bands.scanned)
        ? `<button class="btn btn-sm" id="btn-deep-scan" style="margin-top:6px">${icon('zap', 14)} فحص عميق للترددات (يختبر كل الترددات بالقياس — قد ينقطع النت ثوانٍ مع رجوع تلقائي)</button>`
        : '';

      const repEl = document.getElementById('diag-boost-report');
      if (repEl) {
        repEl.style.display = 'flex';
        repEl.innerHTML = rowsHtml + routerNote;
      }

      openModal('تقرير الضبط الذكي (قياسات حقيقية)', `
        <div style="display:flex; flex-direction:column; gap:8px">
          ${rowsHtml}
          ${routerNote}
          ${fixPortalBtn}
          ${deepBtn}
        </div>
      `, (b) => {
        const d = b.querySelector('#btn-deep-scan');
        if (d) d.onclick = () => { closeModal(); runFullNetworkBoost(true); };
        const fp = b.querySelector('#btn-modal-fix-portal');
        if (fp) fp.onclick = () => { closeModal(); runPortalDomainFix(); };
      });
      notify('اكتمل الضبط الذكي', 'success');
    } catch (e) {
      notify(e.message, 'error');
    } finally {
      if (topBtn) topBtn.disabled = false;
      if (diagBtn) { diagBtn.disabled = false; diagBtn.innerHTML = `${icon('zap', 14)} <span>تطبيق الضبط الكامل الآن</span>`; }
    }
  }
  document.getElementById('btn-top-boost')?.addEventListener('click', () => runFullNetworkBoost(false));
  document.getElementById('btn-diag-boost')?.addEventListener('click', () => runFullNetworkBoost(false));

  // ==================== v6.0 SMART FEATURES: EMERGENCY RESTORE, DOCTOR, AUTO-GAME, RADAR, SNAPSHOTS ====================

  function openEmergencyModal() {
    openModal('زر الطوارئ الآمن — استعادة طبيعة الراوتر والنظام بدون فورمات', `
      <div style="display:flex; flex-direction:column; gap:12px">
        <div class="banner banner-warn">
          <span>يعيد هذا الزر إعدادات الراوتر والكمبيوتر إلى حالتها الطبيعية الصافية فوراً دون مسح اسم الواي فاي أو كلمة المرور ودون الحاجة لفرمتة الراوتر.</span>
        </div>
        <div class="row-list">
          <div class="row-item">
            <span>إلغاء جميع فلاتر الحظر في الراوتر (IP / URL / MAC) وفك تجميد كافة الأجهزة</span>
            <span class="tag tag-success">تلقائي</span>
          </div>
          <div class="row-item">
            <span>إرجاع DNS الراوتر و DHCP و MTU و DMZ وملف hosts للوضع الطبيعي</span>
            <span class="tag tag-success">تلقائي</span>
          </div>
          <div class="row-item">
            <div>
              <div class="row-title">إرجاع الترددات للوضع التلقائي الافتراضي للمصنع (اختياري)</div>
              <div class="row-sub">اتركه مغلقاً إذا أردت الحفاظ على تثبيت الـ 5G القوي الحالي</div>
            </div>
            <label class="switch"><input type="checkbox" id="emg-factory-bands" /><span class="switch-track"></span></label>
          </div>
        </div>
        <div style="display:flex; gap:8px; justify-content:flex-end; margin-top:4px">
          <button class="btn" id="emg-cancel-btn">إلغاء</button>
          <button class="btn btn-danger" id="emg-confirm-btn">${icon('life-buoy', 15)} <span>تنفيذ استعادة الطوارئ الآن</span></button>
        </div>
      </div>
    `, (root) => {
      root.querySelector('#emg-cancel-btn').onclick = closeModal;
      root.querySelector('#emg-confirm-btn').onclick = async () => {
        const btn = root.querySelector('#emg-confirm-btn');
        const resetBands = root.querySelector('#emg-factory-bands').checked;
        btn.disabled = true;
        btn.textContent = 'جاري استعادة الإعدادات الطبيعية...';
        try {
          const res = await api.emergencyRestore({ resetBandsToFactory: resetBands, restorePcNetwork: true });
          const stepsHtml = (res.steps || []).map((s) => `
            <div class="row-item" style="gap:10px">
              <span style="color:var(--emerald)">${icon('check', 16)}</span>
              <span style="font-size:12.5px">${escapeHtml(s)}</span>
            </div>
          `).join('');
          openModal('تمت استعادة طبيعة الراوتر والنظام بنجاح', `<div class="row-list">${stepsHtml}</div>`);
          notify('تمت استعادة إعدادات الراوتر والنظام إلى الوضع الطبيعي بنجاح!', 'success');
          await init();
        } catch (e) {
          notify(e.message, 'error');
          btn.disabled = false;
          btn.textContent = 'تنفيذ استعادة الطوارئ الآن';
        }
      };
    });
  }

  document.getElementById('btn-top-emergency')?.addEventListener('click', openEmergencyModal);
  document.getElementById('btn-sys-emergency')?.addEventListener('click', openEmergencyModal);

  function renderAutoGameBoost(ag = state.autoGameBoost) {
    if (!ag) return;
    state.autoGameBoost = ag;
    const chk = document.getElementById('ag-enabled-chk');
    const dmzChk = document.getElementById('ag-dmz-chk');
    const lbl = document.getElementById('ag-live-lbl');
    const listEl = document.getElementById('ag-custom-list');
    if (chk) chk.checked = ag.enabled !== false;
    if (dmzChk) dmzChk.checked = ag.autoSyncDmz !== false;
    if (lbl) {
      if (ag.activeGames && ag.activeGames.length > 0) {
        lbl.innerHTML = `<strong style="color:var(--emerald)">نشط الآن على: ${escapeHtml(ag.activeGames.map((g) => g.title).join(' + '))}</strong>`;
      } else {
        lbl.textContent = `يراقب ${ag.catalogCount || 20} لعبة تلقائياً ويرفع أولويتها فور تشغيلها`;
      }
    }
    if (listEl) {
      listEl.innerHTML = (ag.customExes || []).map((exe) => `
        <span class="tag tag-neutral mono" style="gap:6px">
          ${escapeHtml(exe)}
          <button type="button" data-del-exe="${escapeHtml(exe)}" style="background:none;border:none;color:inherit;cursor:pointer;padding:0;display:inline-flex">${icon('x', 12)}</button>
        </span>
      `).join('');
      listEl.querySelectorAll('[data-del-exe]').forEach((b) => {
        b.onclick = async () => {
          const r = await api.saveAutoGameSettings({ removeExe: b.dataset.delExe });
          renderAutoGameBoost(r.autoGameBoost);
        };
      });
    }
  }

  document.getElementById('ag-enabled-chk')?.addEventListener('change', async (e) => {
    const r = await api.saveAutoGameSettings({ enabled: e.target.checked });
    renderAutoGameBoost(r.autoGameBoost);
    notify(e.target.checked ? 'تم تفعيل درع الألعاب التلقائي' : 'تم إيقاف درع الألعاب التلقائي', 'info');
  });

  document.getElementById('ag-dmz-chk')?.addEventListener('change', async (e) => {
    const r = await api.saveAutoGameSettings({ autoSyncDmz: e.target.checked });
    renderAutoGameBoost(r.autoGameBoost);
  });

  document.getElementById('btn-ag-add-exe')?.addEventListener('click', async () => {
    const inp = document.getElementById('ag-custom-exe-in');
    const val = (inp?.value || '').trim();
    if (!val) return;
    const r = await api.saveAutoGameSettings({ addExe: val });
    inp.value = '';
    renderAutoGameBoost(r.autoGameBoost);
    notify('تمت إضافة اللعبة إلى قائمة التسريع التلقائي', 'success');
  });

  function renderBandwidthRadar(radar = state.bandwidthRadar) {
    if (!radar) return;
    state.bandwidthRadar = radar;
    const cntEl = document.getElementById('ext-dev-cnt');
    const pctEl = document.getElementById('ext-load-pct');
    const barEl = document.getElementById('ext-load-bar');
    const hogEl = document.getElementById('hog-list');
    if (cntEl) cntEl.textContent = radar.extenderCount || 0;
    if (pctEl) pctEl.textContent = `${radar.extenderLinkLoadPct || 0}% (${radar.extenderPortMbps || 0} Mbps)`;
    if (barEl) {
      barEl.style.width = `${radar.extenderLinkLoadPct || 0}%`;
      barEl.style.background = radar.extenderBottleneckWarn ? 'var(--danger)' : 'var(--accent)';
    }
    if (hogEl) {
      const items = radar.topConsumers || [];
      if (!items.length) {
        hogEl.innerHTML = `<div class="empty-state">لا توجد أجهزة نشطة تستهلك البيانات حالياً</div>`;
        return;
      }
      hogEl.innerHTML = items.slice(0, 5).map((d) => `
        <div class="row-item">
          <div style="min-width:0">
            <div class="row-title" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${escapeHtml(d.name)}</div>
            <div class="row-sub mono">${escapeHtml(d.ip)} • ${escapeHtml(d.conn)}</div>
          </div>
          <div style="text-align:left; flex-shrink:0">
            <div class="mono" style="font-size:12px; font-weight:700; color:var(--accent-text)">${d.dlMbps} Mbps</div>
            <div class="row-sub mono">إجمالي: ${d.totalGB} GB</div>
          </div>
        </div>
      `).join('');
    }
  }

  document.getElementById('btn-refresh-radar')?.addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    try {
      const r = await api.getBandwidthRadar();
      renderBandwidthRadar(r.radar);
      notify('تم تحديث رادار استهلاك الأجهزة', 'info');
    } catch (err) { notify(err.message, 'error'); }
    finally { btn.disabled = false; }
  });

  async function runSmartDoctor() {
    const btn = document.getElementById('btn-run-doctor');
    const badge = document.getElementById('doctor-score-badge');
    const box = document.getElementById('doctor-checks-list');
    if (btn) btn.disabled = true;
    if (badge) { badge.textContent = 'يفحص...'; badge.className = 'tag tag-accent mono'; }
    try {
      const res = await api.runDoctor();
      const rep = res.report;
      if (badge) {
        badge.textContent = `سلامة الشبكة: ${rep.overallScore}%`;
        badge.className = `tag ${rep.overallScore >= 85 ? 'tag-success' : rep.overallScore >= 60 ? 'tag-warning' : 'tag-danger'} mono`;
      }
      if (box) {
        box.innerHTML = (rep.checks || []).map((c) => {
          const tagCls = c.status === 'ok' ? 'tag-success' : c.status === 'warn' ? 'tag-warning' : 'tag-danger';
          const tagTxt = c.status === 'ok' ? 'سليم' : c.status === 'warn' ? 'تنبيه' : 'خلل';
          return `
            <div class="row-item" style="align-items:flex-start; gap:10px">
              <div style="flex:1">
                <div class="row-title">${escapeHtml(c.title)}</div>
                <div class="row-sub">${escapeHtml(c.detail)}</div>
              </div>
              <div style="display:flex; gap:6px; align-items:center; flex-shrink:0">
                <span class="tag ${tagCls}">${tagTxt}</span>
                ${c.fixId ? `<button class="btn btn-primary btn-sm" data-doc-fix="${c.fixId}">إصلاح</button>` : ''}
              </div>
            </div>
          `;
        }).join('');
        box.querySelectorAll('[data-doc-fix]').forEach((fb) => {
          fb.onclick = () => runFullNetworkBoost();
        });
      }
    } catch (e) {
      notify(e.message, 'error');
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  document.getElementById('btn-run-doctor')?.addEventListener('click', runSmartDoctor);

  function renderSnapshots(snaps = state.routerSnapshots) {
    state.routerSnapshots = snaps || [];
    const box = document.getElementById('snapshots-list');
    if (!box) return;
    if (!state.routerSnapshots.length) {
      box.innerHTML = `<div class="empty-state">لم تحفظ أي نقطة استعادة بعد — اضغط "حفظ الحالية" لحفظ إعدادات السرعة الحالية.</div>`;
      return;
    }
    box.innerHTML = state.routerSnapshots.map((s) => `
      <div class="row-item">
        <div>
          <div class="row-title">${escapeHtml(s.name)}</div>
          <div class="row-sub mono">قناع: ${escapeHtml(s.lteBandHex)} • ${escapeHtml(s.badge || '5G')} • DMZ: ${s.dmzEnabled ? escapeHtml(s.dmzIp) : 'مغلق'}</div>
        </div>
        <div style="display:flex; gap:6px">
          <button class="btn btn-primary btn-sm" data-snap-apply="${escapeHtml(s.id)}">استعادة</button>
          <button class="btn btn-sm btn-danger" data-snap-del="${escapeHtml(s.id)}">${icon('trash', 13)}</button>
        </div>
      </div>
    `).join('');

    box.querySelectorAll('[data-snap-apply]').forEach((b) => {
      b.onclick = async () => {
        b.disabled = true;
        try {
          const r = await api.applySnapshot(b.dataset.snapApply);
          if (r.telemetry) renderTelemetry(r.telemetry);
          if (r.wifiSec) renderWifiSec(r.wifiSec);
          notify('تمت استعادة نقطة إعدادات الراوتر بنجاح!', 'success');
        } catch (e) { notify(e.message, 'error'); }
        finally { b.disabled = false; }
      };
    });

    box.querySelectorAll('[data-snap-del]').forEach((b) => {
      b.onclick = async () => {
        const r = await api.deleteSnapshot(b.dataset.snapDel);
        renderSnapshots(r.routerSnapshots);
      };
    });
  }

  document.getElementById('btn-create-snap')?.addEventListener('click', async () => {
    const inp = document.getElementById('snap-name-in');
    const btn = document.getElementById('btn-create-snap');
    btn.disabled = true;
    try {
      const r = await api.createSnapshot(inp?.value || '');
      if (inp) inp.value = '';
      renderSnapshots(r.routerSnapshots);
      notify('تم حفظ نقطة استعادة إعدادات الراوتر بنجاح!', 'success');
    } catch (e) { notify(e.message, 'error'); }
    finally { btn.disabled = false; }
  });

  api.on('autogame-updated', (st) => renderAutoGameBoost(st));
  api.on('emergency-restored', () => init());

  // ==================== v6.2 DNS BENCHMARK, CACHE FLUSH, CONTINUOUS PING GRAPH, & SCENE SCHEDULER ====================

  document.getElementById('btn-flush-cache')?.addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    try {
      const r = await api.flushNetworkCache();
      notify(r.message || 'تم تنظيف كاش الشبكة بنجاح', 'success');
    } catch (err) { notify(err.message, 'error'); }
    finally { btn.disabled = false; }
  });

  document.getElementById('btn-dns-bench')?.addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    const box = document.getElementById('dns-bench-list');
    btn.disabled = true;
    btn.textContent = 'جاري الاختبار...';
    if (box) box.innerHTML = `<div class="empty-state">جاري إرسال حزم القياس الحقيقية إلى 7 مقاسم DNS...</div>`;
    try {
      const r = await api.runDnsBenchmark();
      const list = r.results || [];
      if (box) {
        box.innerHTML = list.map((item, idx) => `
          <div class="row-item">
            <div>
              <div class="row-title">${idx === 0 && item.reachable ? '<span class="tag tag-success" style="margin-left:6px">الأسرع</span>' : ''}${escapeHtml(item.name)}</div>
              <div class="row-sub mono">${escapeHtml(item.primary)} • ${escapeHtml(item.secondary)}</div>
            </div>
            <div style="display:flex; align-items:center; gap:8px">
              <strong class="mono" style="color:${!item.reachable ? 'var(--danger)' : item.avgMs <= 25 ? 'var(--emerald)' : 'var(--accent-text)'}">${item.reachable ? item.avgMs + ' ms' : 'غير متاح'}</strong>
              ${item.reachable ? `<button class="btn btn-sm ${idx === 0 ? 'btn-primary' : ''}" data-apply-dns="${escapeHtml(item.primary)}|${escapeHtml(item.secondary)}">تطبيق</button>` : ''}
            </div>
          </div>
        `).join('');
        box.querySelectorAll('[data-apply-dns]').forEach((b) => {
          b.onclick = async () => {
            const [pri, sec] = b.dataset.applyDns.split('|');
            b.disabled = true;
            try {
              await api.applyFastDns(pri, sec);
              notify(`تم تطبيق مقسم DNS السريع (${pri}) على النظام بنجاح!`, 'success');
            } catch (err) { notify(err.message, 'error'); }
            finally { b.disabled = false; }
          };
        });
      }
    } catch (err) { notify(err.message, 'error'); }
    finally { btn.disabled = false; btn.textContent = 'بدء المقارنة'; }
  });

  // Continuous Live Ping Waveform Monitor
  let livePingTimer = null;
  let livePingSamples = [];

  function drawLivePingCanvas() {
    const cv = document.getElementById('live-ping-canvas');
    if (!cv) return;
    const dpr = window.devicePixelRatio || 1;
    const w = cv.clientWidth || 380;
    const h = 125;
    cv.width = w * dpr;
    cv.height = h * dpr;
    const ctx = cv.getContext('2d');
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, w, h);

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
    ctx.lineWidth = 1;
    for (let i = 1; i <= 3; i++) {
      const y = (h / 4) * i;
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
    }

    const valid = livePingSamples.filter((x) => x !== null);
    if (!valid.length) return;

    const minV = Math.min(...valid);
    const maxV = Math.max(...valid);
    const avgV = Math.round((valid.reduce((a, b) => a + b, 0) / valid.length) * 10) / 10;
    let jitSum = 0;
    for (let i = 1; i < valid.length; i++) jitSum += Math.abs(valid[i] - valid[i - 1]);
    const jitV = valid.length > 1 ? Math.round((jitSum / (valid.length - 1)) * 10) / 10 : 0;

    document.getElementById('lp-min').textContent = `${minV} ms`;
    document.getElementById('lp-avg').textContent = `${avgV} ms`;
    document.getElementById('lp-max').textContent = `${maxV} ms`;
    document.getElementById('lp-jitter').textContent = `${jitV} ms`;

    const ceil = Math.max(60, maxV * 1.25);
    const stepX = w / Math.max(1, 39);

    ctx.beginPath();
    livePingSamples.forEach((val, idx) => {
      const v = val === null ? ceil : val;
      const x = idx * stepX;
      const y = h - Math.min(h - 8, Math.max(8, (v / ceil) * (h - 16)));
      if (idx === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.strokeStyle = '#3b82f6';
    ctx.lineWidth = 2.2;
    ctx.stroke();
  }

  document.getElementById('btn-toggle-live-ping')?.addEventListener('click', (e) => {
    const btn = e.currentTarget;
    if (livePingTimer) {
      clearInterval(livePingTimer);
      livePingTimer = null;
      btn.textContent = 'بدء الرصد';
      btn.className = 'btn btn-primary btn-sm';
      return;
    }
    livePingSamples = [];
    btn.textContent = 'إيقاف الرصد';
    btn.className = 'btn btn-danger btn-sm';
    const pollOnce = async () => {
      try {
        const targetId = document.getElementById('live-ping-target')?.value || 'stc';
        const r = await api.runPing();
        const found = (r.pings || []).find((p) => p.id === targetId) || (r.pings || [])[0];
        livePingSamples.push(found ? found.ms : null);
        if (livePingSamples.length > 40) livePingSamples.shift();
        drawLivePingCanvas();
      } catch {}
    };
    pollOnce();
    livePingTimer = setInterval(pollOnce, 2200);
  });

  // Automated Daily Scene Schedules
  function renderSceneSchedules(list = state.sceneSchedules) {
    state.sceneSchedules = list || [];
    const box = document.getElementById('sc-sched-list');
    if (!box) return;
    if (!state.sceneSchedules.length) {
      box.innerHTML = '';
      return;
    }
    const sceneNames = { gaming: 'وضع الألعاب', focus: 'وضع التركيز', family: 'الدرع العائلي', normal: 'الوضع القياسي' };
    box.innerHTML = state.sceneSchedules.map((s) => `
      <div class="row-item">
        <div>
          <div class="row-title">${escapeHtml(sceneNames[s.scene] || s.label)}</div>
          <div class="row-sub mono">يومياً من ${escapeHtml(s.startTime)} إلى ${escapeHtml(s.endTime)}</div>
        </div>
        <div style="display:flex; align-items:center; gap:8px">
          <label class="switch"><input type="checkbox" data-sc-tog="${escapeHtml(s.id)}" ${s.enabled !== false ? 'checked' : ''} /><span class="switch-track"></span></label>
          <button class="btn btn-sm btn-danger" data-sc-del="${escapeHtml(s.id)}">${icon('trash', 13)}</button>
        </div>
      </div>
    `).join('');

    box.querySelectorAll('[data-sc-tog]').forEach((chk) => {
      chk.onchange = async () => {
        const r = await api.toggleSceneSchedule(chk.dataset.scTog, chk.checked);
        renderSceneSchedules(r.sceneSchedules);
      };
    });
    box.querySelectorAll('[data-sc-del]').forEach((b) => {
      b.onclick = async () => {
        const r = await api.deleteSceneSchedule(b.dataset.scDel);
        renderSceneSchedules(r.sceneSchedules);
      };
    });
  }

  document.getElementById('btn-add-sc-sched')?.addEventListener('click', async () => {
    const scene = document.getElementById('sc-sched-scene')?.value || 'gaming';
    const startTime = document.getElementById('sc-sched-start')?.value || '16:00';
    const endTime = document.getElementById('sc-sched-end')?.value || '23:00';
    try {
      const r = await api.addSceneSchedule({ scene, startTime, endTime });
      renderSceneSchedules(r.sceneSchedules);
      notify('تم حفظ الجدولة اليومية التلقائية للنمط بنجاح!', 'success');
    } catch (err) { notify(err.message, 'error'); }
  });

  async function init() {
    try {
      const d = await api.bootstrap();
      state.serverInfo = d.serverInfo;
      state.telemetry = d.telemetry || null;
      state.adBlock = d.adBlock || d.dnsStatus?.adBlock || null;
      state.memberPortal = d.memberPortal || {};
      state.memberProfiles = d.memberProfiles || {};
      state.networkFreeze = d.networkFreeze || { active: false };
      state.devices = d.devices || [];
      state.schedules = d.schedules || [];
      state.domainRules = d.domainRules || [];
      state.networkApps = d.networkApps || [];
      state.pcAppRules = d.pcAppRules || [];
      state.watchdog = d.watchdog || {};
      state.autoGameBoost = d.autoGameBoost || null;
      state.bandwidthRadar = d.bandwidthRadar || null;
      state.routerSnapshots = d.routerSnapshots || [];
      state.sceneSchedules = d.sceneSchedules || [];
      state.activeScene = d.activeScene || 'normal';
      state.focusTimer = d.focusTimer || { active: false };

      if (d.ui?.theme) syncThemeButton(applyTheme(d.ui.theme));
      syncLockUi(d.serverInfo);
      syncFreezeButton(state.networkFreeze);
      document.getElementById('side-watchdog-toggle').checked = !!state.watchdog.enabled;
      document.getElementById('pref-startup').checked = !!d.serverInfo?.startupEnabled;
      document.getElementById('cfg-host').value = d.serverInfo?.routerHost || 'http://192.168.8.1';
      document.querySelectorAll('.mode-btn').forEach((b) => b.classList.toggle('active', b.dataset.scene === state.activeScene));

      if (d.serverInfo?.qrDataUrl) document.getElementById('qr-img').src = d.serverInfo.qrDataUrl;
      if (d.serverInfo?.mobileUrl) document.getElementById('qr-url').textContent = d.serverInfo.mobileUrl;
      if (d.serverInfo?.pin) document.getElementById('qr-pin').textContent = d.serverInfo.pin;

      if (d.serverInfo?.apkAvailable) {
        if (d.serverInfo.apkQrDataUrl) document.getElementById('apk-qr-img').src = d.serverInfo.apkQrDataUrl;
        document.getElementById('apk-url-lbl').textContent = d.serverInfo.apkDownloadUrl;
        document.getElementById('apk-status-lbl').textContent = `جاهز للتحميل والتثبيت (${d.serverInfo.apkSizeMB} MB) — امسح الكود بكاميرا الأندرويد`;
      } else if (d.serverInfo?.qrDataUrl) {
        document.getElementById('apk-qr-img').src = d.serverInfo.qrDataUrl;
      }

      renderGeo(d.geoWeather);
      renderWifiSec(d.wifiSec);
      renderSecondaryRouter(d.secondaryRouter);
      renderDnsLogs(d.dnsStatus);
      renderTelemetry(d.telemetry);
      if (d.telemetry?.bandConfig) renderBands(d.telemetry.bandConfig);
      renderDevices();
      renderDomainRules();
      renderNetApps();
      renderAdBlocker();
      renderMemberPortal();
      renderPcRules();
      renderAutoGameBoost();
      renderBandwidthRadar();
      renderSnapshots();
      renderSceneSchedules();

      // Preload running PC apps in background so PC Firewall tab opens instantaneously
      loadPcApps();

      api.getSms().then((s) => {
        if (s.unreadCount > 0) {
          const b = document.getElementById('nav-sms-count');
          b.style.display = 'inline-block';
          b.textContent = s.unreadCount;
        }
      }).catch(() => {});
    } catch (e) {
      notify(e.message, 'error');
    }
  }

  // ==================== SHBAKH APEX v7.0 SIGNATURE TECHNOLOGIES CONTROLLERS ====================
  let towerLockTimer = null;

  document.getElementById('btn-apex-smart')?.addEventListener('click', () => runFullNetworkBoost(false));

  document.getElementById('btn-apex-pulse')?.addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    btn.disabled = true;
    btn.textContent = 'جاري فحص Bufferbloat (4 ثوانٍ)...';
    notify('PulseEngine™ يقيس بنق الخمول مقابل الضغط الحقيقي تحت التحميل...', 'info');
    try {
      const r = await api.runPulseBloat();
      const p = r.pulse;
      const badge = document.getElementById('apex-pulse-grade');
      if (badge) {
        badge.textContent = `درجة ${p.grade}`;
        badge.className = `tag ${p.grade === 'S+' || p.grade === 'A' ? 'tag-success' : p.grade === 'B' ? 'tag-accent' : 'tag-warning'} mono`;
      }
      const hogsHtml = (p.topHogs || []).length
        ? `<div class="card-sub" style="margin-top:6px">أكثر الأجهزة استهلاكاً أثناء الاختبار (الأساسي + المقوي)</div>` +
          p.topHogs.map((h) => `<div class="row-item" style="font-size:12px"><span>${escapeHtml(h.name)} <span class="tag tag-neutral">${escapeHtml(h.router)}</span></span><span class="mono">${h.totalMbps} Mbps</span></div>`).join('')
        : '';
      openModal(`تقرير PulseEngine™ — درجة ثبات البنق: ${p.grade}`, `
        <div style="display:flex; flex-direction:column; gap:8px">
          <div class="banner ${p.grade === 'S+' || p.grade === 'A' ? 'banner-ok' : 'banner-warn'}">${escapeHtml(p.verdict)}</div>
          <div class="row-item"><span>البنق في الخمول (STC)</span><strong class="mono">${p.idleMs ?? '--'} ms</strong></div>
          <div class="row-item"><span>البنق تحت التحميل المباشر</span><strong class="mono">${p.loadedMs ?? '--'} ms</strong></div>
          <div class="row-item"><span>ارتفاع البنق تحت الضغط (Bufferbloat)</span><strong class="mono" style="color:${p.bloatDeltaMs <= 30 ? 'var(--emerald)' : 'var(--amber)'}">+${p.bloatDeltaMs} ms</strong></div>
          <div class="row-item"><span>سرعة التحميل المقاسة</span><strong class="mono">${p.dlMbps} Mbps</strong></div>
          <div class="row-item"><span>LAN / ألعاب الخليج / أوروبا</span><strong class="mono">${p.lanMs ?? '--'}ms / ${p.gamingMeMs ?? '--'}ms / ${p.gamingEuMs ?? '--'}ms</strong></div>
          ${hogsHtml}
        </div>
      `);
      notify(`اكتمل فحص PulseEngine™ — الدرجة ${p.grade}`, 'success');
    } catch (e) {
      notify(e.message, 'error');
    } finally {
      btn.disabled = false;
      btn.textContent = 'فحص ضغط البنق (Bufferbloat)';
    }
  });

  document.getElementById('btn-apex-dualmesh')?.addEventListener('click', async () => {
    notify('جاري قراءة إعدادات الراوترين عبر DualMesh Shield™...', 'info');
    try {
      const d = await api.getDualMesh();
      const w = d.wifiSec || {};
      const topo = d.topology || {};
      const bottleneckWarn = topo.extenderPortSpeedMbps && topo.extenderPortSpeedMbps <= 100
        ? `<div class="banner banner-warn">الراوتر المقوي مربوط بسلك سرعته ${topo.extenderPortSpeedMbps}Mbps فقط — استبداله بسلك Cat6 يرفع الإشارة والسرعة بشكل ملحوظ!</div>`
        : '';
      const profBtns = (d.profiles || []).map((p) => `
        <div class="row-item" style="flex-direction:column; align-items:stretch; gap:6px; padding:10px">
          <div style="display:flex; justify-content:space-between; align-items:center; gap:8px">
            <strong style="font-size:12.5px">${escapeHtml(p.name)}</strong>
            <button class="btn btn-primary btn-sm" data-apply-dm="${p.id}">تطبيق</button>
          </div>
          <div class="card-sub">${escapeHtml(p.desc)}</div>
          <div class="mono" style="font-size:11px; color:var(--accent-text)">توصية منع التداخل للراوتر الثاني (المقوي): 2.4G قناة ${escapeHtml(p.secondaryPlan.ch24)} (${escapeHtml(p.secondaryPlan.bw24)}) • 5G قناة ${escapeHtml(p.secondaryPlan.ch5)} (${escapeHtml(p.secondaryPlan.bw5)})</div>
        </div>`).join('');

      openModal('درع النطاق المزدوج — DualMesh Shield™ (تقوية الراوترين)', `
        <div style="display:flex; flex-direction:column; gap:8px">
          <div class="row-item" style="font-size:12px">
            <span>الراوتر الأساسي الآن</span>
            <span class="mono">2.4G Ch:${escapeHtml(w.wifi24?.channel || '0')} (${escapeHtml(w.wifi24?.bandwidth || '0')}) | 5G Ch:${escapeHtml(w.wifi5?.channel || '0')} (${escapeHtml(w.wifi5?.bandwidth || '0')})</span>
          </div>
          <div class="row-item" style="font-size:12px">
            <span>الأجهزة المتصلة</span>
            <span class="mono">الأساسي: ${topo.primaryDirectCount ?? 0} • المقوي: ${topo.extenderActiveCount ?? 0}</span>
          </div>
          ${bottleneckWarn}
          <div class="card-sub">ملاحظة: تطبيق ملف واي فاي يحدّث الواي فاي 2-3 ثوانٍ دون قطع سلك الكمبيوتر أو إشارة 5G.</div>
          ${profBtns}
        </div>
      `, (bodyEl) => {
        bodyEl.querySelectorAll('[data-apply-dm]').forEach((b) => {
          b.onclick = async () => {
            b.disabled = true;
            b.textContent = 'جاري التطبيق...';
            try {
              const res = await api.applyDualMesh(b.dataset.applyDm);
              if (res.wifiSec) renderWifiSec(res.wifiSec);
              notify(res.message || 'تم تطبيق وضع الإشارة بنجاح!', 'success');
              closeModal();
            } catch (err) {
              notify(err.message, 'error');
              b.disabled = false;
              b.textContent = 'تطبيق';
            }
          };
        });
      });
    } catch (e) {
      notify(e.message, 'error');
    }
  });

  document.getElementById('btn-apex-scan-ext')?.addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    btn.disabled = true;
    btn.textContent = 'جاري مسح الشبكة...';
    try {
      const r = await api.scanSecondaryRouters();
      const s = r.scan || {};
      const list = (s.found || []).length
        ? s.found.map((f) => `<div class="row-item"><span>${escapeHtml(f.label)}</span><span class="mono">${f.rttMs}ms • ${escapeHtml(f.url)}</span></div>`).join('')
        : `<div class="banner banner-ok">${escapeHtml(s.note || 'المقوي يعمل بوضع الجسر الشفاف')}</div>`;
      openModal('نتيجة مسح الراوتر المقوي — DualMesh Scanner', `
        <div style="display:flex; flex-direction:column; gap:8px">
          <div class="card-sub">العناوين المفحوصة: <span class="mono">${escapeHtml((s.scannedIps || []).join(', '))}</span></div>
          ${list}
        </div>
      `);
    } catch (e) {
      notify(e.message, 'error');
    } finally {
      btn.disabled = false;
      btn.textContent = 'مسح المقوي بالشبكة';
    }
  });

  function buildSparklineSvg(points = []) {
    if (points.length < 2) return '<div class="card-sub">جاري تجميع نقاط الإشارة...</div>';
    const w = 420, h = 76;
    const coords = points.map((pt, i) => {
      const x = Math.round((i / (points.length - 1)) * w);
      const y = Math.round(h - (Math.max(0, Math.min(100, pt.score || 0)) / 100) * (h - 10) - 5);
      return `${x},${y}`;
    }).join(' ');
    return `<svg viewBox="0 0 ${w} ${h}" style="width:100%; height:76px; background:var(--bg-surface-2); border-radius:8px; display:block">
      <polyline fill="none" stroke="#3b82f6" stroke-width="2.2" points="${coords}" />
    </svg>`;
  }

  document.getElementById('btn-apex-towerlock')?.addEventListener('click', async () => {
    const renderTlModal = async (bodyEl) => {
      try {
        const res = await api.getTowerLock();
        const tl = res.towerLock || {};
        const cur = tl.latest || {};
        const pk = tl.peak || {};
        const d = tl.deltas || {};
        const badge = document.getElementById('apex-tl-badge');
        if (badge && cur.score !== undefined) badge.textContent = `${cur.score}/100 • PCI ${cur.pci}`;

        const evHtml = (tl.events || []).length
          ? tl.events.slice(0, 6).map((ev) => `<div class="row-item" style="font-size:11.5px"><span>${escapeHtml(ev.msg)}</span><span class="mono">${new Date(ev.ts).toLocaleTimeString('en-GB')}</span></div>`).join('')
          : '<div class="card-sub">البرج ثابت ومستقر — لم يتم رصد أي هبوط أو تبدّل برج خلال الجلسة.</div>';

        bodyEl.innerHTML = `
          <div style="display:flex; flex-direction:column; gap:8px">
            <div class="banner ${d.sinrDelta >= 2 ? 'banner-ok' : d.sinrDelta <= -3 ? 'banner-warn' : 'banner-ok'}">${escapeHtml(tl.compassVerdict || '')}</div>
            <div class="grid-2" style="gap:8px">
              <div class="row-item" style="flex-direction:column; align-items:flex-start">
                <span class="card-sub">القراءة اللحظية الآن</span>
                <strong class="mono" style="font-size:16px">${cur.score ?? '--'}/100 (${cur.is5G ? '5G' : '4G'})</strong>
                <span class="mono" style="font-size:11.5px">SINR ${cur.nrSinr ?? cur.lteSinr ?? '--'}dB • RSRP ${cur.nrRsrp ?? cur.lteRsrp ?? '--'}dBm</span>
              </div>
              <div class="row-item" style="flex-direction:column; align-items:flex-start">
                <span class="card-sub">أعلى ذروة مسجلة</span>
                <strong class="mono" style="font-size:16px; color:var(--emerald)">${pk.score ?? '--'}/100</strong>
                <span class="mono" style="font-size:11.5px">فرق التحريك: ${d.sinrDelta >= 0 ? '+' : ''}${d.sinrDelta || 0}dB SINR</span>
              </div>
            </div>
            <div class="row-item" style="font-size:12px">
              <span>البرج والتردد</span>
              <span class="mono">eNB ${escapeHtml(cur.enodeb || '--')} • PCI ${escapeHtml(cur.pci || '--')} • Band ${escapeHtml(cur.band || '--')} (${escapeHtml(cur.nrBw || '--')})</span>
            </div>
            <div>
              <div class="card-sub" style="margin-bottom:4px">منحنى استقرار إشارة 5G الحي (آخر 45 قراءة)</div>
              ${buildSparklineSvg(tl.history || [])}
            </div>
            <button class="btn btn-sm" id="tl-reset-btn">تصفير نقطة البداية (ابدأ توجيه الراوتر من هنا)</button>
            <div class="card-sub" style="margin-top:4px">سجل أحداث البرج (Tower Drift Log)</div>
            ${evHtml}
          </div>
        `;
        bodyEl.querySelector('#tl-reset-btn')?.addEventListener('click', async () => {
          await api.resetTowerCompass();
          renderTlModal(bodyEl);
        });
      } catch {}
    };

    if (towerLockTimer) clearInterval(towerLockTimer);
    openModal('قنّاص الأبراج — TowerLock AI™ (موجّه موضع الراوتر الحي)', '<div class="card-sub">جاري تحميل الرادار...</div>', (bodyEl) => {
      renderTlModal(bodyEl);
      towerLockTimer = setInterval(() => {
        if (!document.getElementById('app-modal')?.classList.contains('open')) {
          clearInterval(towerLockTimer);
          towerLockTimer = null;
          return;
        }
        renderTlModal(bodyEl);
      }, 2000);
    });
  });

  document.getElementById('btn-apex-pingguard')?.addEventListener('click', async () => {
    notify('PingGuard Live™ يفحص البنق وساحبي السرعة عبر الراوترين...', 'info');
    try {
      const r = await api.getPingGuard();
      const pg = r.pingGuard || {};
      const rows = (pg.topHogs || []).map((h) => `
        <div class="row-item" style="font-size:12px">
          <div>
            <strong>${escapeHtml(h.name)}</strong>
            <div class="card-sub mono">${escapeHtml(h.ip)} • ${h.viaSecondaryRouter ? 'الراوتر المقوي' : 'الراوتر الأساسي'}</div>
          </div>
          <div style="display:flex; align-items:center; gap:6px">
            <span class="mono">${h.downMbps}↓ / ${h.upMbps}↑ Mbps</span>
            ${h.mac ? `<button class="btn btn-sm ${h.blocked ? 'btn-primary' : 'btn-danger'}" data-pg-blk="${escapeHtml(h.mac)}" data-pg-st="${h.blocked ? '0' : '1'}" data-pg-nm="${escapeHtml(h.name)}">${h.blocked ? 'فك' : 'إيقاف'}</button>` : ''}
          </div>
        </div>`).join('');

      const wd = pg.watchdog || {};
      const spikesHtml = (wd.spikes || []).length
        ? `<div class="card-sub" style="margin-top:6px">سجل ارتفاعات البنق المرصودة تلقائياً (أعلى من ${wd.thresholdMs || 65}ms)</div>` +
          wd.spikes.slice(0, 5).map((sp) => `<div class="row-item" style="font-size:11.5px"><span>${escapeHtml(sp.culprit)}</span><span class="mono">${sp.ispMs ?? '--'}ms • ${new Date(sp.ts).toLocaleTimeString('en-GB')}</span></div>`).join('')
        : `<div class="card-sub">لم يُرصد أي ارتفاع بنق حاد في الخلفية (المتوسط: ${wd.stats?.avg ?? '--'}ms).</div>`;

      openModal('درع طيف البنق — PingGuard Live™', `
        <div style="display:flex; flex-direction:column; gap:8px">
          <div class="row-item">
            <span>البنق اللحظي</span>
            <strong class="mono">الراوتر ${pg.lanMs ?? '--'}ms • STC ${pg.ispMs ?? '--'}ms • ألعاب الخليج ${pg.gameMeMs ?? '--'}ms</strong>
          </div>
          ${pg.topHog
            ? `<div class="banner banner-warn">تنبيه: الجهاز "${escapeHtml(pg.topHog.name)}" يسحب حالياً ${pg.topHog.totalMbps} Mbps (${pg.topHog.viaSecondaryRouter ? 'عبر المقوي' : 'الأساسي'})</div>`
            : `<div class="banner banner-ok">لا يوجد جهاز يسحب سرعة عالية حالياً — الشبكة صافية للألعاب!</div>`}
          <div class="row-list">${rows || '<div class="card-sub">لا توجد أجهزة نشطة</div>'}</div>
          ${spikesHtml}
          <button class="btn btn-primary btn-sm" id="pg-gaming-btn">تفعيل وضع الألعاب (إيقاف التحديثات الخلفية بكل الشبكة)</button>
        </div>
      `, (bodyEl) => {
        bodyEl.querySelector('#pg-gaming-btn')?.addEventListener('click', async () => {
          await api.activateScene('gaming');
          notify('تم تفعيل وضع الألعاب بنجاح!', 'success');
          closeModal();
        });
        bodyEl.querySelectorAll('[data-pg-blk]').forEach((b) => {
          b.onclick = async () => {
            b.disabled = true;
            try {
              await api.setDeviceBlock({ mac: b.dataset.pgBlk, hostname: b.dataset.pgNm, blocked: b.dataset.pgSt === '1' });
              notify('تم تحديث حالة الجهاز في الراوتر', 'success');
              closeModal();
            } catch (err) { notify(err.message, 'error'); b.disabled = false; }
          };
        });
      });
    } catch (e) {
      notify(e.message, 'error');
    }
  });

  function renderRouterCatalogModal(cat) {
    const levelTag = (lvl, txt) => {
      const cls = lvl === 'full' ? 'tag-success' : lvl === 'medium' ? 'tag-accent' : 'tag-neutral';
      return `<span class="tag ${cls}">${escapeHtml(txt)}</span>`;
    };
    const det = cat.detected;
    const detBanner = det
      ? `<div class="banner ${det.reachable ? 'banner-ok' : 'banner-warn'}">الراوتر المكتشف حالياً: <b>${escapeHtml(det.model)}</b> (${escapeHtml(det.brand)}) — ${escapeHtml(det.levelAr)} (${det.coveragePct}%)</div>`
      : '';
    const supportedHtml = (cat.supported || []).map((r) => `
      <div class="row-item" style="flex-direction:column; align-items:stretch; gap:5px; padding:10px">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px">
          <strong style="font-size:12.5px">${escapeHtml(r.name)}</strong>
          <div style="display:flex; gap:6px; align-items:center">
            ${levelTag(r.level, `${r.levelAr} (${r.coveragePct}%)`)}
            <button class="btn btn-sm ${cat.activeDriver === r.id ? 'btn-primary' : ''}" data-rc-drv="${r.id}">${cat.activeDriver === r.id ? 'نشط' : 'تحديد'}</button>
          </div>
        </div>
        <div class="mono" style="font-size:11px; color:var(--accent-text)">الموديلات: ${escapeHtml(r.models.join(' • '))}</div>
        <div class="card-sub">${escapeHtml(r.summary)}</div>
      </div>`).join('');

    const upcomingHtml = (cat.upcoming || []).map((u) => `
      <div class="row-item" style="flex-direction:column; align-items:stretch; gap:4px; padding:9px">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px">
          <strong style="font-size:12.5px">${escapeHtml(u.name)}</strong>
          <span class="tag tag-warning">${escapeHtml(u.expectedLevelAr)} • ${escapeHtml(u.eta)}</span>
        </div>
        <div class="mono" style="font-size:11px; color:var(--text-2)">${escapeHtml(u.models.join(' • '))}</div>
        <div class="card-sub">${escapeHtml(u.plannedFeatures)}</div>
      </div>`).join('');

    openModal('محرك RouterCore™ — قائمة الراوترات المدعومة والقادمة', `
      <div style="display:flex; flex-direction:column; gap:8px">
        ${detBanner}
        <div style="display:flex; gap:6px; flex-wrap:wrap; align-items:center">
          <span class="tag tag-success">دعم كامل: ${cat.counts?.full ?? 0}</span>
          <span class="tag tag-accent">دعم متوسط: ${cat.counts?.medium ?? 0}</span>
          <span class="tag tag-neutral">دعم قليل: ${cat.counts?.low ?? 0}</span>
          <span class="tag tag-warning">قريباً: ${cat.counts?.upcoming ?? 0}</span>
        </div>
        <div class="card-sub" style="font-weight:700; margin-top:4px">الراوترات المدعومة حالياً:</div>
        ${supportedHtml}
        <div class="card-sub" style="font-weight:700; margin-top:8px">راوترات قيد التطوير (ستُدعم قريباً):</div>
        ${upcomingHtml}
      </div>
    `, (bodyEl) => {
      bodyEl.querySelectorAll('[data-rc-drv]').forEach((b) => {
        b.onclick = async () => {
          b.disabled = true;
          try {
            const res = await api.setRouterDriver({ driver: b.dataset.rcDrv });
            notify(`تم تحديد مشغّل الراوتر (${b.dataset.rcDrv}) بنجاح`, 'success');
            renderRouterCatalogModal(res.routerCatalog);
          } catch (e) { notify(e.message, 'error'); b.disabled = false; }
        };
      });
    });
  }

  document.getElementById('btn-apex-routers')?.addEventListener('click', async () => {
    try {
      const r = await api.getRouterCatalog();
      renderRouterCatalogModal(r.routerCatalog);
    } catch (e) { notify(e.message, 'error'); }
  });

  document.getElementById('btn-apex-detect-rtr')?.addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    btn.disabled = true;
    btn.textContent = 'جاري الكشف...';
    try {
      const r = await api.detectRouter();
      const d = r.detected || {};
      const badge = document.getElementById('apex-rc-badge');
      if (badge && d.model) badge.textContent = `${d.model} • ${d.levelAr}`;
      notify(`تم التعرف على: ${d.model} (${d.levelAr})`, 'success');
      renderRouterCatalogModal(r.routerCatalog);
    } catch (e) { notify(e.message, 'error'); }
    finally { btn.disabled = false; btn.textContent = 'كشف راوتري تلقائياً'; }
  });

  document.getElementById('btn-apex-reportcard')?.addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    btn.disabled = true;
    btn.textContent = 'جاري تجهيز التقرير...';
    try {
      const r = await api.getReportCard();
      openModal('التقرير الفني الحي — SHBAKH ReportCard™', `
        <div style="display:flex; flex-direction:column; gap:8px">
          <textarea id="rc-text-area" class="input mono" style="height:220px; font-size:11.5px; line-height:1.5; white-space:pre">${escapeHtml(r.text || '')}</textarea>
          <button class="btn btn-primary btn-sm" id="rc-copy-btn">نسخ التقرير بالكامل للحافظة</button>
        </div>
      `, (b) => {
        b.querySelector('#rc-copy-btn')?.addEventListener('click', () => {
          navigator.clipboard?.writeText(r.text || '').catch(() => {});
          notify('تم نسخ التقرير الفني بنجاح!', 'success');
        });
      });
    } catch (e) { notify(e.message, 'error'); }
    finally { btn.disabled = false; btn.textContent = 'إنشاء ونسخ التقرير الفني الآن'; }
  });

  // ==================== SHBAKH APEX v8.5: SMARTHELP™ ENCYCLOPEDIA + GAMEROUTE + INTRUDER + LEAKSHIELD ====================
  const FEATURE_HELP_GUIDE = [
    {
      id: 'pulse',
      title: 'نبض شَبَكة — SHBAKH PulseEngine™ (الضبط الذكي + Bufferbloat)',
      safety: 'آمن 100% — بدون قطع للنت',
      what: 'يقيس بنقك الحقيقي (قبل ← بعد) على الراوتر ومقسم STC وألعاب الخليج وأوروبا، ويختبر أسرع خادم DNS خارجي، ويزيل قيود ويندوز (64KB AFD وخنق الألعاب)، ويفحص Bufferbloat (كم يرتفع بنقك أثناء التحميل) ويعطيك درجة من S+ إلى D.',
      when: 'استخدمه قبل بدء اللعب أو عند الشعور بارتفاع البنق أو بطء التصفح.'
    },
    {
      id: 'dualmesh',
      title: 'درع الراوترين — DualMesh Shield™',
      safety: 'يحدّث الواي فاي 2-3 ثوانٍ (لا يقطع 5G ولا سلك الكمبيوتر)',
      what: 'يضبط قنوات وعرض نطاق الواي فاي على الراوتر الأساسي (MaxRange لاختراق الجدران على قناة 1/20MHz و 36/80MHz، أو TurboWiFi 6 للألعاب) ويعطيك القنوات المقابلة للراوتر الثاني المقوي حتى لا يتداخل الراوتران، كما يكشف إن كان سلك المقوي 100Mbps فقط.',
      when: 'استخدمه عند ضعف إشارة الواي فاي في الغرف البعيدة أو تقطع الجوالات بين الراوترين.'
    },
    {
      id: 'towerlock',
      title: 'قنّاص الأبراج — TowerLock AI™ (موجّه موضع الراوتر)',
      safety: 'آمن 100% — قراءة حية بدون قطع',
      what: 'يعرض جودة إشارة 5G/4G (SINR و RSRP) لحظة بلحظة مع رسم بياني وفرق التحسن (+dB) وأعلى ذروة مسجلة، ويرصد أي تغيّر مفاجئ في البرج (PCI Drift) أو هبوط من 5G إلى 4G.',
      when: 'افتحه أثناء تحريك أو تدوير الراوتر قرب النافذة لإيجاد أقوى نقطة لإشارة 5G.'
    },
    {
      id: 'gameroute',
      title: 'مسار الألعاب — GameRoute Optimizer™',
      safety: 'آمن 100% — قياس فقط بدون قطع',
      what: 'يفحص زمن الاستجابة (Ping) والتذبذب (Jitter) لـ 7 سيرفرات ألعاب حقيقية (Valorant/Fortnite/COD البحرين، Steam دبي، PUBG الإمارات، STC الرياض، Discord، فرانكفورت، لندن) ويخبرك بأفضل منطقة تختارها داخل لعبتك الآن.',
      when: 'قبل دخول قيم رانكد أو عند اختيار سيرفر اللعبة.'
    },
    {
      id: 'pingguard',
      title: 'حارس البنق — PingGuard Live™ + PingWatchdog',
      safety: 'آمن 100% — مراقبة فورية',
      what: 'يراقب البنق في الخلفية كل 18 ثانية، ويسجّل أي ارتفاع مفاجئ في البنق مع اسم الجهاز الساحب للسرعة (على الراوتر الأساسي أو المقوي) ويتيح لك إيقافه أو تفعيل وضع الألعاب بضغطة زر.',
      when: 'فوراً عندما يرتفع البنق فجأة أثناء اللعب لتعرف من يسحب السرعة بالبيت.'
    },
    {
      id: 'intruder',
      title: 'كاشف المتطفلين — NetGuard Intruder Alert™',
      safety: 'آمن 100% — فحص فوري',
      what: 'يفحص جميع الأجهزة المتصلة بالراوتر الأساسي والمقوي ويفرز الأجهزة الجديدة أو غير المعتمدة، مع زر مباشر لاعتماد الجهاز كموثوق أو حظره فوراً من نواة الراوتر.',
      when: 'دورياً للتأكد من عدم وجود أجهزة غريبة متصلة بشبكتك.'
    },
    {
      id: 'leakshield',
      title: 'درع التسرب والدومينات — LeakShield™',
      safety: 'آمن 100% — فحص 6 نقاط',
      what: 'يفحص هل IPv6 يسرّب DNS الجوالات، وهل DHCP الراوتر والمنفذ 80 وجدار الحماية وملف hosts جاهزة لفتح http://shbakh و http://shbakh/download و http://my.shbakh، بالإضافة لحالة Open NAT.',
      when: 'إذا لم يفتح http://shbakh أو http://my.shbakh على جوالك لتعرف السبب الدقيق فوراً.'
    },
    {
      id: 'routercore',
      title: 'تعدد الراوترات — RouterCore™ (9 عائلات مدعومة)',
      safety: 'آمن 100% — كشف تلقائي',
      what: 'يكشف نوع راوترك تلقائياً ويعرض جدول جميع الراوترات المدعومة ومستوى الدعم لكل منها (كامل / متوسط / قليل) بالإضافة للراوترات القادمة.',
      when: 'عند تغيير الراوتر أو ربط راوتر جديد (Huawei، Brovi H155، MikroTik، OpenWrt، ZTE، Nokia، TP-Link...).'
    },
    {
      id: 'reportcard',
      title: 'التقرير الفني الحي — SHBAKH ReportCard™',
      safety: 'آمن 100% — توليد نص للنسخ',
      what: 'يجمع موديل الراوتر، رقم البرج eNB/PCI، إشارة 5G/4G، البنق الحي، DNS، وحالة المقوي في تقرير جاهز للنسخ والإرسال للدعم الفني لشركة الاتصالات.',
      when: 'عند رفع بلاغ لشركة الاتصالات أو لحفظ مقارنة قبل وبعد تعديل مكان الراوتر.'
    },
    {
      id: 'domains_guide',
      title: 'دومينات الشبكة المحلية (http://shbakh • /download • my.shbakh)',
      safety: 'تعمل على الشبكة المحلية بدون أرقام IP',
      what: '• http://shbakh : الدومين الرئيسي للإدارة (محمي برمز PIN أو كلمة مرور، يفتح لوحة الجوال تلقائياً من الجوال).\n• http://shbakh/download : تحميل مباشر لتطبيق الأندرويد (.APK).\n• http://shbakh/get : صفحة التوجيه والتثبيت السريعة.\n• http://my.shbakh : بوابة العائلة الشخصية بدون رمز إداري.',
      when: 'افتحها من أي جوال أو كمبيوتر متصل بشبكة البيت طالما تطبيق الكمبيوتر شغّال.'
    },
    {
      id: 'emergency_guide',
      title: 'زر الطوارئ الآمن (استعادة بدون فورمات)',
      safety: 'آمن — لا يمسح اسم ولا كلمة مرور الواي فاي',
      what: 'يلغي جميع قواعد الحظر (IP / URL / MAC)، يفك تجميد الشبكة، ويعيد DNS الراوتر وملف hosts لحالتها الصافية فوراً إذا حدث أي تعارض.',
      when: 'إذا توقف موقع مهم أو أردت إعادة كل شيء للوضع الافتراضي السريع بدون فرمتة الراوتر.'
    },
    {
      id: 'nat_guide',
      title: 'إعدادات الألعاب (Cone NAT • UPnP • DMZ • SIP ALG)',
      safety: 'آمن 100% — بدون قطع',
      what: '• Cone NAT + UPnP: تفتح NAT للألعاب الأونلاين (NAT Type Open/Moderate) وتمنع مشاكل دخول اللوبي.\n• DMZ: يوجّه المنافذ مباشرة لجهاز اللعب.\n• إيقاف SIP ALG: يمنع تقطع الصوت والمكالمات والبنق في الألعاب.',
      when: 'يتم ضبطها تلقائياً عند الضغط على الضبط الذكي أو من صفحة الواي فاي والأمان.'
    }
  ];

  function openSmartHelpModal(focusId = null) {
    const items = focusId ? FEATURE_HELP_GUIDE.filter((x) => x.id === focusId) : FEATURE_HELP_GUIDE;
    const renderCards = (list) => list.map((it) => `
      <div class="row-item" style="flex-direction:column; align-items:stretch; gap:5px; padding:11px">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px">
          <strong style="font-size:13px">${escapeHtml(it.title)}</strong>
          <span class="tag ${it.safety.includes('100%') ? 'tag-success' : 'tag-accent'}">${escapeHtml(it.safety)}</span>
        </div>
        <div style="font-size:12px; line-height:1.6; white-space:pre-line">${escapeHtml(it.what)}</div>
        <div class="card-sub"><b>متى أستخدمها:</b> ${escapeHtml(it.when)}</div>
      </div>`).join('');

    const searchBar = focusId
      ? `<button class="btn btn-sm" id="help-show-all">عرض دليل جميع المميزات والأزرار (${FEATURE_HELP_GUIDE.length})</button>`
      : `<input type="text" id="help-search-in" class="input" placeholder="ابحث عن أي ميزة أو زر (مثال: بنق، واي فاي، NAT، shbakh، طوارئ)..." />`;

    openModal(focusId ? 'شرح الميزة' : 'دليل شرح جميع مميزات وأزرار SHBAKH Apex v8.5', `
      <div style="display:flex; flex-direction:column; gap:8px">
        ${searchBar}
        <div id="help-cards-host" style="display:flex; flex-direction:column; gap:8px">${renderCards(items)}</div>
      </div>
    `, (b) => {
      b.querySelector('#help-show-all')?.addEventListener('click', () => openSmartHelpModal(null));
      b.querySelector('#help-search-in')?.addEventListener('input', (ev) => {
        const q = ev.target.value.trim().toLowerCase();
        const filtered = !q ? FEATURE_HELP_GUIDE : FEATURE_HELP_GUIDE.filter((x) =>
          (x.title + ' ' + x.what + ' ' + x.when).toLowerCase().includes(q)
        );
        b.querySelector('#help-cards-host').innerHTML = renderCards(filtered.length ? filtered : [{
          title: 'لا توجد نتائج مطابقة', safety: 'بحث', what: 'جرّب كلمة أخرى مثل: بنق، راوترين، طوارئ، ألعاب، shbakh.', when: ''
        }]);
      });
    });
  }

  document.getElementById('btn-smart-help')?.addEventListener('click', () => openSmartHelpModal(null));
  document.getElementById('btn-apex-help-all')?.addEventListener('click', () => openSmartHelpModal(null));
  document.querySelectorAll('[data-help]').forEach((btn) => {
    btn.addEventListener('click', () => openSmartHelpModal(btn.dataset.help));
  });

  document.getElementById('btn-apex-gameroute')?.addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    btn.disabled = true;
    btn.textContent = 'جاري فحص 7 سيرفرات ألعاب...';
    notify('GameRoute™ يقيس البنق الحقيقي لسيرفرات الشرق الأوسط وأوروبا...', 'info');
    try {
      const r = await api.getGamesPing();
      const g = r.games || {};
      const rows = (g.rows || []).map((x, idx) => `
        <div class="row-item" style="font-size:12px">
          <div>
            <strong>${idx === 0 && x.ok ? '★ ' : ''}${escapeHtml(x.game)}</strong>
            <div class="card-sub">${escapeHtml(x.region)}</div>
          </div>
          <div style="text-align:left">
            <strong class="mono">${x.ok ? `${x.avgMs} ms` : 'غير متاح'}</strong>
            <div class="card-sub mono">${x.ok ? `jitter ${x.jitterMs}ms • ${escapeHtml(x.grade)}` : ''}</div>
          </div>
        </div>`).join('');
      openModal('مسار الألعاب — GameRoute Optimizer™', `
        <div style="display:flex; flex-direction:column; gap:8px">
          <div class="banner banner-ok">${escapeHtml(g.recommendation || '')}</div>
          <div class="row-list">${rows}</div>
        </div>
      `);
    } catch (e) { notify(e.message, 'error'); }
    finally { btn.disabled = false; btn.textContent = 'فحص سيرفرات الألعاب الآن'; }
  });

  document.getElementById('btn-apex-intruder')?.addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    btn.disabled = true;
    btn.textContent = 'جاري فحص الشبكة...';
    const showIntruderModal = (sc) => {
      const renderDevRow = (d, isUnk) => `
        <div class="row-item" style="font-size:12px">
          <div>
            <strong>${escapeHtml(d.name)}</strong>
            <div class="card-sub mono">${escapeHtml(d.ip)} • ${escapeHtml(d.mac)} • ${escapeHtml(d.connectionBadge)}</div>
          </div>
          <div style="display:flex; gap:5px">
            ${isUnk ? `<button class="btn btn-primary btn-sm" data-tr-mac="${escapeHtml(d.mac)}" data-tr-nm="${escapeHtml(d.name)}">اعتماد</button>` : '<span class="tag tag-success">موثوق</span>'}
            <button class="btn btn-sm ${d.blocked ? 'btn-primary' : 'btn-danger'}" data-in-blk="${escapeHtml(d.mac)}" data-in-nm="${escapeHtml(d.name)}" data-in-st="${d.blocked ? '0' : '1'}">${d.blocked ? 'فك' : 'حظر'}</button>
          </div>
        </div>`;
      const unkHtml = (sc.unknowns || []).map((d) => renderDevRow(d, true)).join('');
      const trHtml = (sc.trusted || []).map((d) => renderDevRow(d, false)).join('');
      openModal('كاشف المتطفلين — NetGuard Intruder Alert™', `
        <div style="display:flex; flex-direction:column; gap:8px">
          <div class="banner ${sc.unknownCount === 0 ? 'banner-ok' : 'banner-warn'}">${escapeHtml(sc.verdict || '')}</div>
          ${sc.unknownCount > 0 ? `<div class="card-sub" style="font-weight:700">أجهزة جديدة / غير معتمدة (${sc.unknownCount}):</div><div class="row-list">${unkHtml}</div>` : ''}
          <div class="card-sub" style="font-weight:700">الأجهزة الموثوقة النشطة (${sc.trustedCount}):</div>
          <div class="row-list">${trHtml || '<div class="card-sub">لا توجد أجهزة</div>'}</div>
        </div>
      `, (b) => {
        b.querySelectorAll('[data-tr-mac]').forEach((el) => {
          el.onclick = async () => {
            el.disabled = true;
            try {
              const r2 = await api.trustIntruder({ mac: el.dataset.trMac, name: el.dataset.trNm, trusted: true });
              notify('تم اعتماد الجهاز كجهاز موثوق', 'success');
              showIntruderModal(r2.scan);
            } catch (e) { notify(e.message, 'error'); el.disabled = false; }
          };
        });
        b.querySelectorAll('[data-in-blk]').forEach((el) => {
          el.onclick = async () => {
            el.disabled = true;
            try {
              await api.setDeviceBlock({ mac: el.dataset.inBlk, hostname: el.dataset.inNm, blocked: el.dataset.inSt === '1' });
              const r2 = await api.getIntruderScan();
              notify('تم تحديث حالة حظر الجهاز في الراوتر', 'success');
              showIntruderModal(r2.scan);
            } catch (e) { notify(e.message, 'error'); el.disabled = false; }
          };
        });
      });
    };
    try {
      const r = await api.getIntruderScan();
      showIntruderModal(r.scan);
    } catch (e) { notify(e.message, 'error'); }
    finally { btn.disabled = false; btn.textContent = 'فحص الأجهزة الغريبة الآن'; }
  });

  document.getElementById('btn-apex-leak')?.addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    btn.disabled = true;
    btn.textContent = 'جاري الفحص...';
    try {
      const r = await api.getLeakCheck();
      const l = r.leak || {};
      const rows = (l.checks || []).map((c) => `
        <div class="row-item" style="flex-direction:column; align-items:stretch; gap:3px">
          <div style="display:flex; justify-content:space-between; align-items:center">
            <strong style="font-size:12.5px">${escapeHtml(c.title)}</strong>
            <span class="tag ${c.ok ? 'tag-success' : 'tag-warning'}">${c.ok ? 'سليم' : 'يحتاج إصلاح'}</span>
          </div>
          <div class="card-sub">${escapeHtml(c.detail)}</div>
        </div>`).join('');
      openModal(`درع التسرب والدومينات — LeakShield™ (${l.score ?? 0}%)`, `
        <div style="display:flex; flex-direction:column; gap:8px">
          <div class="row-item" style="font-size:12px"><span>IP الخارجي (WAN)</span><strong class="mono">${escapeHtml(l.wanIp || '--')}</strong></div>
          <div class="row-list">${rows}</div>
          ${(l.score || 0) < 100 ? `<button class="btn btn-primary btn-sm" id="leak-fix-now">إصلاح وتفعيل http://shbakh و http://my.shbakh ومنع تسرب IPv6 الآن</button>` : `<div class="banner banner-ok">جميع نقاط الأمان والدومينات سليمة 100%!</div>`}
        </div>
      `, (b) => {
        b.querySelector('#leak-fix-now')?.addEventListener('click', () => { closeModal(); runPortalDomainFix(); });
      });
    } catch (e) { notify(e.message, 'error'); }
    finally { btn.disabled = false; btn.textContent = 'فحص التسرب والدومينات'; }
  });

  init();
})();
