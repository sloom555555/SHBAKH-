// SHBAKH v5.5 — Personal Per-IP Member Portal Controller (Zero Emojis, Persistent Per-Device State)

(function () {
  const { icon, hydrateIcons } = window.SHBAKH_ICONS;
  hydrateIcons();

  let state = {
    visitorIp: '',
    profile: null,
    liveDevice: null,
    globalAdBlock: null,
    portalPermissions: {},
    adminRestrictions: [],
    appsCatalog: []
  };

  function notify(msg, type = 'info') {
    let host = document.getElementById('toast-host');
    if (!host) {
      host = document.createElement('div');
      host.id = 'toast-host';
      document.body.appendChild(host);
    }
    const item = document.createElement('div');
    item.className = `toast-msg ${type}`;
    item.textContent = msg;
    host.appendChild(item);
    setTimeout(() => item.remove(), 3200);
  }

  function applyTheme(t) {
    const next = t === 'light' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    localStorage.setItem('shbakh_me_theme', next);
    document.getElementById('me-theme-ico').innerHTML = icon(next === 'light' ? 'moon' : 'sun', 15);
  }
  applyTheme(localStorage.getItem('shbakh_me_theme') || 'dark');

  document.getElementById('me-theme-btn').onclick = () => {
    applyTheme(document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark');
  };

  document.querySelectorAll('.me-tab').forEach((tab) => {
    tab.onclick = () => {
      const id = tab.dataset.mep;
      document.querySelectorAll('.me-tab').forEach((b) => b.classList.toggle('active', b === tab));
      document.querySelectorAll('.me-page').forEach((p) => p.classList.toggle('active', p.id === `mep-${id}`));
    };
  });

  async function apiMe(path, method = 'GET', body = null) {
    const opts = { method, headers: {} };
    if (body !== null) {
      opts.headers['Content-Type'] = 'application/json';
      opts.body = JSON.stringify(body);
    }
    const res = await fetch(path, opts);
    const data = await res.json();
    if (!res.ok || data.ok === false) throw new Error(data.error || 'تعذر حفظ الإعدادات');
    return data;
  }

  function formatDuration(sec = 0) {
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    if (h > 0) return `${h} ساعة و ${m} دقيقة`;
    return `${m} دقيقة`;
  }

  function renderAll() {
    const p = state.profile;
    if (!p) return;
    const ld = state.liveDevice;

    const dispName = p.customName || p.detectedName || `جهاز (${state.visitorIp})`;
    document.getElementById('me-disp-name').textContent = dispName;
    document.getElementById('me-ip-badge').textContent = `IP: ${state.visitorIp}`;
    document.getElementById('me-model-sub').textContent = p.bio
      ? `${p.detectedName} • ${p.bio}`
      : `الاسم المكتشف تلقائياً: ${p.detectedName}`;
    document.getElementById('me-avatar-box').innerHTML = icon(p.icon || 'smartphone', 22);

    const connBadge = document.getElementById('me-conn-badge');
    if (ld?.blocked) {
      connBadge.textContent = 'مقيد إدارياً';
      connBadge.className = 'tag tag-danger';
    } else if (ld) {
      connBadge.textContent = ld.viaSecondaryRouter ? 'متصل عبر المقوي' : ld.connectionBadge;
      connBadge.className = 'tag tag-success';
    }

    document.getElementById('me-kpi-ads').textContent = (p.stats?.adsBlocked || 0).toLocaleString('en-US');
    document.getElementById('me-kpi-speed').innerHTML = `${ld ? ld.downMbps.toFixed(2) : '0.00'} <small style="font-size:12px">Mbps</small>`;
    document.getElementById('me-kpi-data').innerHTML = `${ld ? ld.rxMB : 0} <small style="font-size:12px">MB</small>`;

    // Admin Restrictions Banner (Read-only transparency)
    const admBox = document.getElementById('me-admin-notice');
    if (state.adminRestrictions && state.adminRestrictions.length > 0) {
      admBox.style.display = 'flex';
      document.getElementById('me-admin-notice-txt').textContent =
        `قواعد مطبقة من مدير الشبكة: ${state.adminRestrictions.slice(0, 4).join(' • ')}`;
    } else {
      admBox.style.display = 'none';
    }

    // Profile inputs
    if (document.activeElement !== document.getElementById('me-name-in')) {
      document.getElementById('me-name-in').value = p.customName || '';
    }
    if (document.activeElement !== document.getElementById('me-bio-in')) {
      document.getElementById('me-bio-in').value = p.bio || '';
    }
    document.querySelectorAll('#me-icon-picker .icon-pick-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.ico === (p.icon || 'smartphone'));
    });

    const techRows = [
      ['عنوان IP الخاص بجهازك', state.visitorIp],
      ['اسم الجوال/الجهاز من الراوتر', ld?.hostname || p.detectedName],
      ['عنوان الشبكة الفيزيائي (MAC)', ld?.mac || p.mac || 'غير متاح'],
      ['نقطة الاتصال الحالية', ld ? (ld.viaSecondaryRouter ? 'الراوتر المقوي (LAN Bridge)' : `${ld.connectionBadge} — الراوتر الأساسي`) : 'شبكة محلية'],
      ['مدة الاتصال الحالية', ld ? formatDuration(ld.onlineSeconds) : '--'],
      ['إجمالي طلبات DNS المفحوصة لجهازك', (p.stats?.totalQueries || 0).toLocaleString('en-US')]
    ];
    document.getElementById('me-tech-rows').innerHTML = techRows
      .map(([k, v]) => `<div class="row-item"><span class="card-sub">${k}</span><strong class="mono">${v}</strong></div>`)
      .join('');

    // AdBlocker Tab
    const ab = p.adBlock || {};
    document.getElementById('me-ab-domains-tag').textContent = `${(state.globalAdBlock?.totalLoadedDomains || 0).toLocaleString('en-US')} نطاق إعلاني`;
    document.getElementById('me-ab-mode').value = ab.mode || 'auto';
    document.getElementById('me-ab-aggr').value = ab.aggressiveness || 'balanced';
    document.querySelectorAll('[data-mecat]').forEach((chk) => {
      const k = chk.dataset.mecat;
      chk.checked = ab.categories?.[k] !== false;
    });

    const wl = ab.whitelist || [];
    const wlBox = document.getElementById('me-wl-chips');
    wlBox.innerHTML = !wl.length
      ? `<span class="card-sub">لا توجد مواقع مستثناة حالياً.</span>`
      : wl.map((d) => `<div class="chip selected" data-wl-del="${d}"><span class="mono">${d}</span> ${icon('x', 13)}</div>`).join('');
    wlBox.querySelectorAll('[data-wl-del]').forEach((el) => {
      el.onclick = async () => {
        const next = wl.filter((x) => x !== el.dataset.wlDel);
        const r = await apiMe('/api/me/adblock', 'POST', { whitelist: next });
        state.profile = r.profile;
        renderAll();
        notify('تمت إزالة الموقع من قائمتك البيضاء', 'info');
      };
    });

    // Self-Focus Tab
    const sb = p.selfBlock || {};
    document.getElementById('me-safe-search').checked = !!sb.safeSearch;
    document.getElementById('me-yt-rest').checked = !!sb.youtubeRestricted;

    const sdoms = sb.domains || [];
    const sdBox = document.getElementById('me-sdom-chips');
    sdBox.innerHTML = !sdoms.length
      ? `<span class="card-sub">لم تضف مواقع محظورة شخصياً بعد.</span>`
      : sdoms.map((d) => `<div class="chip selected" data-sd-del="${d}"><span class="mono">${d}</span> ${icon('x', 13)}</div>`).join('');
    sdBox.querySelectorAll('[data-sd-del]').forEach((el) => {
      el.onclick = async () => {
        const next = sdoms.filter((x) => x !== el.dataset.sdDel);
        const r = await apiMe('/api/me/selfblock', 'POST', { domains: next });
        state.profile = r.profile;
        renderAll();
      };
    });

    const selfApps = new Set(sb.apps || []);
    const selfSubs = sb.subFeatures || {};
    const appsGrid = document.getElementById('me-apps-grid');
    appsGrid.innerHTML = state.appsCatalog.slice(0, 14).map((app) => {
      const appSubSet = new Set(selfSubs[app.id] || []);
      const subHtml = (app.subFeatures || []).map((sf) => `
        <div class="row-item" style="padding:5px 8px; margin-top:5px; background:var(--bg-surface)">
          <span style="font-size:11.5px">${sf.label}</span>
          <label class="switch danger"><input type="checkbox" data-mesub="${app.id}" data-sf="${sf.id}" ${appSubSet.has(sf.id) ? 'checked' : ''} /><span class="switch-track"></span></label>
        </div>
      `).join('');
      return `
        <div class="row-item" style="flex-direction:column; align-items:stretch; gap:4px">
          <div style="display:flex; justify-content:space-between; align-items:center">
            <div style="display:flex; align-items:center; gap:8px">
              <span style="color:var(--accent-text)">${icon(app.icon || 'layers', 16)}</span>
              <strong style="font-size:13px">${app.name}</strong>
            </div>
            <label class="switch danger"><input type="checkbox" data-meapp="${app.id}" ${selfApps.has(app.id) ? 'checked' : ''} /><span class="switch-track"></span></label>
          </div>
          ${subHtml}
        </div>
      `;
    }).join('');

    appsGrid.querySelectorAll('[data-meapp]').forEach((chk) => {
      chk.onchange = async () => {
        const next = new Set(state.profile.selfBlock?.apps || []);
        if (chk.checked) next.add(chk.dataset.meapp); else next.delete(chk.dataset.meapp);
        const r = await apiMe('/api/me/selfblock', 'POST', { apps: [...next] });
        state.profile = r.profile;
        notify(chk.checked ? 'تم حظر التطبيق على جهازك فقط' : 'تم إلغاء الحظر عن جهازك', 'success');
      };
    });

    appsGrid.querySelectorAll('[data-mesub]').forEach((chk) => {
      chk.onchange = async () => {
        const curMap = { ...(state.profile.selfBlock?.subFeatures || {}) };
        const s = new Set(curMap[chk.dataset.mesub] || []);
        if (chk.checked) s.add(chk.dataset.sf); else s.delete(chk.dataset.sf);
        curMap[chk.dataset.mesub] = [...s];
        const r = await apiMe('/api/me/selfblock', 'POST', { subFeatures: curMap });
        state.profile = r.profile;
        notify('تم تحديث التخصيص الشخصي للتطبيق', 'success');
      };
    });

    // Notes & Events Tab
    const notes = p.notes || [];
    const nBox = document.getElementById('me-notes-list');
    nBox.innerHTML = !notes.length
      ? `<div class="empty-state">لا توجد ملاحظات محفوظة بعد. أضف أول ملاحظة بالأعلى!</div>`
      : notes.map((n) => `
        <div class="row-item">
          <label style="display:flex; align-items:center; gap:9px; flex:1; cursor:pointer">
            <input type="checkbox" data-ntog="${n.id}" ${n.done ? 'checked' : ''} />
            <span style="${n.done ? 'text-decoration:line-through; opacity:0.55' : ''}">${n.text}</span>
          </label>
          <button class="btn btn-sm btn-danger" data-ndel="${n.id}">${icon('trash', 13)}</button>
        </div>
      `).join('');

    nBox.querySelectorAll('[data-ntog]').forEach((chk) => {
      chk.onchange = async () => {
        const next = notes.map((x) => x.id === chk.dataset.ntog ? { ...x, done: chk.checked } : x);
        state.profile = (await apiMe('/api/me/profile', 'POST', { notes: next })).profile;
        renderAll();
      };
    });
    nBox.querySelectorAll('[data-ndel]').forEach((btn) => {
      btn.onclick = async () => {
        const next = notes.filter((x) => x.id !== btn.dataset.ndel);
        state.profile = (await apiMe('/api/me/profile', 'POST', { notes: next })).profile;
        renderAll();
      };
    });

    const evs = p.stats?.recentEvents || [];
    document.getElementById('me-events-list').innerHTML = !evs.length
      ? `<div class="empty-state">لم يتم تسجيل إعلانات أو نطاقات محجوبة على جهازك بعد.</div>`
      : evs.map((ev) => `
        <div class="row-item">
          <div>
            <strong class="mono" style="color:${ev.isAd ? 'var(--success)' : 'var(--danger)'}">${ev.domain}</strong>
            <div class="card-sub">${ev.reason}</div>
          </div>
          <span class="mono card-sub">${new Date(ev.time).toLocaleTimeString('ar-SA')}</span>
        </div>
      `).join('');
  }

  // Interactive Bindings
  let pickedIcon = 'smartphone';
  document.querySelectorAll('#me-icon-picker .icon-pick-btn').forEach((btn) => {
    btn.onclick = () => {
      pickedIcon = btn.dataset.ico;
      document.querySelectorAll('#me-icon-picker .icon-pick-btn').forEach((b) => b.classList.toggle('active', b === btn));
    };
  });

  document.getElementById('me-save-profile').onclick = async (e) => {
    e.currentTarget.disabled = true;
    try {
      const customName = document.getElementById('me-name-in').value.trim();
      const bio = document.getElementById('me-bio-in').value.trim();
      const activeIco = document.querySelector('#me-icon-picker .icon-pick-btn.active')?.dataset?.ico || pickedIcon;
      const r = await apiMe('/api/me/profile', 'POST', { customName, bio, icon: activeIco });
      state.profile = r.profile;
      renderAll();
      notify('تم حفظ اسم وهوية جهازك بنجاح', 'success');
    } catch (err) { notify(err.message, 'error'); }
    finally { e.currentTarget.disabled = false; }
  };

  document.getElementById('me-save-ab').onclick = async (e) => {
    e.currentTarget.disabled = true;
    try {
      const categories = {};
      document.querySelectorAll('[data-mecat]').forEach((chk) => { categories[chk.dataset.mecat] = chk.checked; });
      const r = await apiMe('/api/me/adblock', 'POST', {
        mode: document.getElementById('me-ab-mode').value,
        aggressiveness: document.getElementById('me-ab-aggr').value,
        categories
      });
      state.profile = r.profile;
      renderAll();
      notify('تم حفظ وتفعيل إعدادات مانع الإعلانات لجهازك', 'success');
    } catch (err) { notify(err.message, 'error'); }
    finally { e.currentTarget.disabled = false; }
  };

  document.getElementById('me-wl-add').onclick = async () => {
    const val = document.getElementById('me-wl-in').value.trim().toLowerCase();
    if (!val || !val.includes('.')) return notify('أدخل اسم نطاق صحيح مثل example.com', 'error');
    const next = [...(state.profile?.adBlock?.whitelist || []), val];
    const r = await apiMe('/api/me/adblock', 'POST', { whitelist: next });
    document.getElementById('me-wl-in').value = '';
    state.profile = r.profile;
    renderAll();
    notify('تمت إضافة الموقع لقائمتك البيضاء', 'success');
  };

  document.getElementById('me-safe-search').onchange = async (e) => {
    state.profile = (await apiMe('/api/me/selfblock', 'POST', { safeSearch: e.target.checked })).profile;
    notify('تم تحديث البحث الآمن لجهازك', 'success');
  };
  document.getElementById('me-yt-rest').onchange = async (e) => {
    state.profile = (await apiMe('/api/me/selfblock', 'POST', { youtubeRestricted: e.target.checked })).profile;
    notify('تم تحديث تقييد يوتيوب لجهازك', 'success');
  };

  document.getElementById('me-sdom-add').onclick = async () => {
    const val = document.getElementById('me-sdom-in').value.trim().toLowerCase();
    if (!val || !val.includes('.')) return notify('أدخل رابط الموقع بشكل صحيح', 'error');
    const next = [...(state.profile?.selfBlock?.domains || []), val];
    state.profile = (await apiMe('/api/me/selfblock', 'POST', { domains: next })).profile;
    document.getElementById('me-sdom-in').value = '';
    renderAll();
    notify('تم حظر الموقع على جهازك فقط', 'success');
  };

  document.querySelectorAll('[data-metimer]').forEach((btn) => {
    btn.onclick = async () => {
      const mins = Number(btn.dataset.metimer);
      const curApps = state.profile?.selfBlock?.apps?.length ? state.profile.selfBlock.apps : ['tiktok', 'instagram', 'snapchat'];
      const r = await apiMe('/api/me/selfblock', 'POST', { apps: curApps, startTimerMinutes: mins, timerLabel: 'جلسة تركيز' });
      state.profile = r.profile;
      renderAll();
      notify(`بدأت جلسة التركيز على جهازك لمدة ${mins} دقيقة`, 'success');
    };
  });

  document.getElementById('me-timer-stop').onclick = async () => {
    const r = await apiMe('/api/me/selfblock', 'POST', { apps: [], startTimerMinutes: 0 });
    state.profile = r.profile;
    renderAll();
    notify('تم إنهاء مؤقت التركيز الشخصي', 'info');
  };

  document.getElementById('me-note-add').onclick = async () => {
    const text = document.getElementById('me-note-in').value.trim();
    if (!text) return;
    const next = [{ id: Date.now().toString(36), text, done: false, at: Date.now() }, ...(state.profile?.notes || [])];
    state.profile = (await apiMe('/api/me/profile', 'POST', { notes: next })).profile;
    document.getElementById('me-note-in').value = '';
    renderAll();
    notify('تم حفظ الملاحظة في صفحتك', 'success');
  };

  document.getElementById('me-clear-stats').onclick = async () => {
    state.profile = (await apiMe('/api/me/selfblock', 'POST', { clearStats: true })).profile;
    renderAll();
  };

  setInterval(() => {
    const ends = state.profile?.selfBlock?.timerEndsAt;
    const pill = document.getElementById('me-timer-pill');
    const stop = document.getElementById('me-timer-stop');
    if (ends && ends > Date.now()) {
      const rem = Math.max(0, Math.floor((ends - Date.now()) / 1000));
      pill.style.display = 'inline-flex';
      stop.style.display = 'inline-flex';
      pill.textContent = `متبقي: ${String(Math.floor(rem / 60)).padStart(2, '0')}:${String(rem % 60).padStart(2, '0')}`;
    } else {
      pill.style.display = 'none';
      stop.style.display = 'none';
    }
  }, 1000);

  async function loadMe() {
    try {
      const d = await apiMe('/api/me/state');
      state = { ...state, ...d };
      pickedIcon = d.profile?.icon || 'smartphone';
      renderAll();
    } catch (e) {
      notify(e.message, 'error');
    }
  }

  document.getElementById('me-ping-btn')?.addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    btn.disabled = true;
    btn.textContent = 'جاري القياس...';
    const box = document.getElementById('me-ping-rows');
    try {
      const t0 = performance.now();
      const d = await apiMe('/api/me/ping');
      const wifiRtt = Math.round(performance.now() - t0);
      const f = (v) => (v === null || v === undefined ? '—' : `${v} ms`);
      box.innerHTML = [
        ['استجابة جوالك بالشبكة المحلية (Wi-Fi)', `${wifiRtt} ms`],
        ['المسار المتصل عليه جهازك', d.viaSecondaryRouter ? 'الراوتر المقوي' : (d.connectionBadge || 'الراوتر الأساسي')],
        ['بنق الراوتر الأساسي', f(d.lanMs)],
        ['بنق مقسم STC الرياض', f(d.ispMs)],
        ['بنق ألعاب الخليج (دبي)', f(d.gameMeMs)]
      ].map(([k, v]) => `<div class="row-item"><span class="card-sub">${k}</span><strong class="mono">${v}</strong></div>`).join('');
      notify('تم قياس استجابة جهازك بنجاح', 'success');
    } catch (e) {
      notify(e.message, 'error');
    } finally {
      btn.disabled = false;
      btn.textContent = 'فحص البنق الآن';
    }
  });

  document.getElementById('me-refresh-btn').onclick = loadMe;
  loadMe();
  setInterval(loadMe, 8000);
})();

