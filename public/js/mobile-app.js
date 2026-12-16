// SHBAKH v3.0 — Mobile Companion Controller (Zero Emojis, Honest Real Controls, Dark/Light Theme)

(function () {
  const { icon, hydrateIcons } = window.SHBAKH_ICONS;
  const { startClock, SignalAudioMeter, notify, applyTheme } = window.SHBAKH_UTILS;
  const api = window.shbakhApi;

  hydrateIcons();

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  }

  const audioMeter = new SignalAudioMeter();
  const state = {
    serverInfo: null,
    telemetry: null,
    devices: [],
    wifiSec: null,
    dnsStatus: null,
    domainRules: [],
    networkApps: [],
    pcAppRules: [],
    runningPcApps: [],
    focusTimer: { active: false },
    selectedBands: new Set([1]),
    domIps: new Set()
  };

  const hijriShort = new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura', { weekday: 'short', day: 'numeric', month: 'short' });
  startClock({ clockEl: document.getElementById('m-clock') });
  document.getElementById('m-date').textContent = hijriShort.format(new Date());

  function syncThemeIcon(t) {
    document.getElementById('m-theme-ico').innerHTML = icon(t === 'light' ? 'moon' : 'sun', 15);
  }
  syncThemeIcon(document.documentElement.getAttribute('data-theme'));

  document.getElementById('m-theme-btn').onclick = () => {
    const cur = document.documentElement.getAttribute('data-theme');
    const next = applyTheme(cur === 'dark' ? 'light' : 'dark');
    syncThemeIcon(next);
    api.saveUiPrefs({ theme: next }).catch(() => {});
  };

  document.querySelectorAll('.m-tab').forEach((tab) => {
    tab.onclick = () => {
      const id = tab.dataset.mp;
      document.querySelectorAll('.m-tab').forEach((t) => t.classList.toggle('active', t === tab));
      document.querySelectorAll('.m-page').forEach((p) => p.classList.toggle('active', p.id === `mp-${id}`));
      if (id === 'filter') loadPcApps();
      if (id === 'sys') { loadPing(); loadSms(); }
      if (id === 'devs') api.getDevices().then((r) => { state.devices = r.devices; renderDevs(); }).catch(() => {});
    };
  });

  document.querySelectorAll('[data-mbsub]').forEach((btn) => {
    btn.onclick = () => {
      const s = btn.dataset.mbsub;
      document.querySelectorAll('[data-mbsub]').forEach((b) => b.classList.toggle('active', b === btn));
      document.getElementById('mb-dom').style.display = s === 'dom' ? 'block' : 'none';
      document.getElementById('mb-app').style.display = s === 'app' ? 'flex' : 'none';
      document.getElementById('mb-adblock').style.display = s === 'adblock' ? 'block' : 'none';
      document.getElementById('mb-pc').style.display = s === 'pc' ? 'block' : 'none';
      if (s === 'pc') loadPcApps();
    };
  });

  function openModal(title, html, cb) {
    document.getElementById('m-modal-title').textContent = title;
    const b = document.getElementById('m-modal-body');
    b.innerHTML = html;
    document.getElementById('m-modal').classList.add('open');
    if (cb) cb(b);
  }
  function closeModal() { document.getElementById('m-modal').classList.remove('open'); }
  document.getElementById('m-modal-close').onclick = closeModal;

  setInterval(() => {
    const tag = document.getElementById('m-timer-tag');
    const stop = document.getElementById('m-timer-stop');
    if (state.focusTimer?.active && state.focusTimer?.endsAt) {
      const rem = Math.max(0, Math.floor((state.focusTimer.endsAt - Date.now()) / 1000));
      tag.style.display = 'inline-flex';
      stop.style.display = 'inline-flex';
      tag.textContent = `${String(Math.floor(rem / 60)).padStart(2, '0')}:${String(rem % 60).padStart(2, '0')}`;
    } else {
      tag.style.display = 'none';
      stop.style.display = 'none';
    }
  }, 1000);

  function renderBanner() {
    const banner = document.getElementById('m-filter-banner');
    const txt = document.getElementById('m-banner-txt');
    const btn = document.getElementById('m-banner-btn');
    const dnsUp = !!state.dnsStatus?.running;
    const routerOn = !!state.wifiSec?.dhcp?.routerDnsPointedToApp || !!state.dnsStatus?.routerDhcpAutoEnabled;
    const hwRules = state.dnsStatus?.hardwarePacketRules || 0;
    const hwMax = state.dnsStatus?.maxHardwareRules || 32;
    const hwTag = document.getElementById('m-hw-tag');
    if (hwTag) {
      hwTag.textContent = `نواة: ${hwRules}/${hwMax}`;
      hwTag.className = `tag ${hwRules > 0 ? 'tag-danger' : 'tag-accent'} mono`;
    }
    if (state.dnsStatus?.ipv6Shield !== undefined) document.getElementById('m-ipv6-sh').checked = !!state.dnsStatus.ipv6Shield;
    if (state.dnsStatus?.quicBlock !== undefined) document.getElementById('m-quic-sh').checked = !!state.dnsStatus.quicBlock;
    if (state.dnsStatus?.forceSafeSearch !== undefined) document.getElementById('m-safe-sh').checked = !!state.dnsStatus.forceSafeSearch;
    if (state.dnsStatus?.youtubeRestricted !== undefined) document.getElementById('m-yt-sh').checked = !!state.dnsStatus.youtubeRestricted;

    if (state.telemetry?.error) {
      banner.className = 'banner banner-warn';
      txt.textContent = `تنبيه الراوتر (${state.telemetry.error}) — حدّث كلمة مرور الراوتر من تبويب النظام.`;
      btn.style.display = 'inline-flex';
      btn.textContent = 'إدخال الرمز';
      btn.onclick = () => {
        const pw = prompt('أدخل كلمة مرور الراوتر (المطبوعة أسفل الراوتر):', '');
        if (!pw) return;
        api.saveCredentials({ password: pw.trim() })
          .then(() => { notify('تم ربط الراوتر وضبط 4G/5G بنجاح!', 'success'); init(); })
          .catch((e) => notify(e.message, 'error'));
      };
      return;
    }

    if (!dnsUp) {
      banner.className = hwRules > 0 ? 'banner banner-ok' : 'banner banner-warn';
      txt.textContent = hwRules > 0
        ? `حظر الحزم بنواة الراوتر نشط (${hwRules}/${hwMax} قاعدة TCP/UDP على الراوترين). لتفعيل DNS المحلي شغّل الكمبيوتر كمسؤول.`
        : 'حظر الحزم بنواة الراوتر جاهز؛ لتفعيل DNS المحلي شغّل برنامج الكمبيوتر كمسؤول.';
      btn.style.display = 'none';
    } else if (!routerOn) {
      banner.className = 'banner';
      txt.textContent = `نواة الحزم (${hwRules}/${hwMax}) جاهزة. اضغط تفعيل لتعميم DNS على الراوترين.`;
      btn.style.display = 'inline-flex';
      btn.onclick = () => document.getElementById('m-push-dns').click();
    } else {
      banner.className = 'banner banner-ok';
      txt.textContent = `الحظر الحقيقي نشط على الراوتر الأساسي والمقوي — نواة الحزم (${hwRules}/${hwMax}) • مصدود: ${state.dnsStatus.totalBlocked || 0}`;
      btn.style.display = 'none';
    }
  }

  function renderTelemetry(t) {
    if (!t || t.error) return;
    state.telemetry = t;
    audioMeter.updateScore(t.qualityScore);

    document.getElementById('m-net-tag').textContent = t.networkBadge;
    document.getElementById('m-net-tag').className = `tag ${t.is5G ? 'tag-success' : 'tag-warning'}`;
    document.getElementById('m-quality').textContent = `${t.qualityScore}%`;

    const sinr = t.is5G && t.rf.nrsinr !== null ? t.rf.nrsinr : t.rf.sinr;
    const rsrp = t.is5G && t.rf.nrrsrp !== null ? t.rf.nrrsrp : t.rf.rsrp;
    document.getElementById('m-sinr').textContent = sinr !== null ? `${sinr > 0 ? '+' : ''}${sinr} dB` : '--';
    document.getElementById('m-rsrp').textContent = rsrp !== null ? `${rsrp} dBm` : '--';
    document.getElementById('m-band-lbl').textContent = `Band ${t.rf.band4G || '-'}`;

    const bars = t.is5G ? t.bars5G : t.bars4G;
    document.querySelectorAll('#m-bars span').forEach((s, i) => s.classList.toggle('on', i < bars));

    document.getElementById('m-dl').textContent = `${t.traffic.dlMbps.toFixed(2)} Mbps`;
    document.getElementById('m-ul').textContent = `${t.traffic.ulMbps.toFixed(2)} Mbps`;
    document.getElementById('m-peak-dl').textContent = t.traffic.peakDlMbps;
    document.getElementById('m-today').textContent = t.traffic.todayGB;

    document.getElementById('m-rf-list').innerHTML = [
      ['5G RSRP / SINR', `${t.rf.nrrsrp ?? '--'} dBm / ${t.rf.nrsinr ?? '--'} dB`],
      ['عرض النطاق 5G', t.rf.nrdlbandwidth || '--'],
      ['التردد الحامل 4G', `Band ${t.rf.band4G || '--'} (${t.rf.rsrp ?? '--'} dBm)`],
      ['البرج المتصل', `eNB ${t.rf.enodeb || '--'} • PCI ${t.rf.pci || '--'}`],
      ['عنوان WAN IP', t.device.wanIp || '--']
    ].map(([k, v]) => `<div class="row-item"><span class="card-sub">${k}</span><strong class="mono">${v}</strong></div>`).join('');
  }

  function renderBands(bc) {
    if (!bc) return;
    document.getElementById('m-netmode').value = bc.networkMode || '00';
    state.selectedBands = new Set(bc.lockedBands || []);
    const box = document.getElementById('m-bands-list');
    box.innerHTML = (bc.catalog || []).map((b) => {
      const sel = state.selectedBands.has(b.band);
      return `
        <div class="band-item ${sel ? 'selected' : ''}" data-mb="${b.band}">
          <div style="display:flex; justify-content:space-between; align-items:center">
            <strong class="mono">${b.label}</strong>
            <span class="tag ${sel ? 'tag-accent' : 'tag-neutral'}">${sel ? 'محدد' : 'اختيار'}</span>
          </div>
          <div class="card-sub" style="margin-top:3px">${b.note}</div>
        </div>
      `;
    }).join('');
    box.querySelectorAll('[data-mb]').forEach((el) => {
      el.onclick = () => {
        const n = Number(el.dataset.mb);
        if (state.selectedBands.has(n)) state.selectedBands.delete(n); else state.selectedBands.add(n);
        renderBands({ ...bc, lockedBands: [...state.selectedBands] });
      };
    });
  }

  function renderDomPicker() {
    const mode = document.getElementById('m-dom-mode').value;
    const box = document.getElementById('m-dom-chips-box');
    box.style.display = mode === 'all' ? 'none' : 'block';
    const chips = document.getElementById('m-dom-chips');
    chips.innerHTML = state.devices.filter((d) => d.ip).map((d) => `
      <div class="chip ${state.domIps.has(d.ip) ? 'selected' : ''}" data-ip="${d.ip}">${icon(d.icon, 13)} <span>${d.displayName}</span></div>
    `).join('');
    chips.querySelectorAll('.chip').forEach((c) => {
      c.onclick = () => {
        const ip = c.dataset.ip;
        if (state.domIps.has(ip)) state.domIps.delete(ip); else state.domIps.add(ip);
        c.classList.toggle('selected', state.domIps.has(ip));
      };
    });
  }
  document.getElementById('m-dom-mode').onchange = renderDomPicker;

  function renderDoms() {
    const box = document.getElementById('m-dom-list');
    if (!state.domainRules.length) {
      box.innerHTML = `<div class="empty-state">لا توجد نطاقات محظورة.</div>`;
      return;
    }
    box.innerHTML = state.domainRules.map((r) => {
      const relCnt = Array.isArray(r.relatedDomains) ? r.relatedDomains.length : 0;
      return `
      <div class="row-item">
        <div class="row-main">
          <div class="row-title"><strong class="mono">${r.domain}</strong> ${relCnt ? `<span class="tag tag-accent">+${relCnt} مرتبط</span>` : ''}</div>
          <div class="row-sub">${r.mode === 'all' ? 'الشبكة كاملة' : r.mode === 'except' ? `مستثنى (${r.devices.length})` : `محدد (${r.devices.length})`}</div>
        </div>
        <div style="display:flex; align-items:center; gap:6px">
          <label class="switch danger"><input type="checkbox" data-md-tog="${r.id}" ${r.enabled ? 'checked' : ''}/><span class="switch-track"></span></label>
          <button class="btn btn-sm btn-danger" data-md-del="${r.id}">${icon('trash', 13)}</button>
        </div>
      </div>
    `;
    }).join('');
    box.querySelectorAll('[data-md-tog]').forEach((el) => {
      el.onchange = async () => { state.domainRules = (await api.toggleDomain({ id: el.dataset.mdTog, enabled: el.checked })).domainRules; };
    });
    box.querySelectorAll('[data-md-del]').forEach((btn) => {
      btn.onclick = async () => { state.domainRules = (await api.deleteDomain(btn.dataset.mdDel)).domainRules; renderDoms(); };
    });
  }

  function renderApps() {
    const box = document.getElementById('mb-app');
    box.innerHTML = state.networkApps.map((a) => {
      const blockedSet = new Set(Array.isArray(a.blockedFeatures) ? a.blockedFeatures : []);
      const subsHtml = Array.isArray(a.subFeatures) && a.subFeatures.length
        ? `<div style="margin-top:6px; padding-top:6px; border-top:1px dashed var(--border-subtle); display:flex; flex-direction:column; gap:5px">
            ${a.subFeatures.map((sf) => `
              <div class="row-item" style="padding:6px 9px; background:var(--bg-surface-2)">
                <span style="font-size:11.5px">${sf.label}</span>
                <label class="switch danger"><input type="checkbox" data-ma-sub="${a.id}" data-sub="${sf.id}" ${blockedSet.has(sf.id) ? 'checked' : ''}/><span class="switch-track"></span></label>
              </div>
            `).join('')}
          </div>`
        : '';
      return `
      <div class="card" style="padding:14px">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px">
          <div style="display:flex; align-items:center; gap:8px">
            <span style="color:var(--accent-text)">${icon(a.icon || 'layers', 17)}</span>
            <div>
              <strong style="font-size:13.5px">${a.name}</strong>
              <div class="card-sub">${(a.mode || 'all') === 'all' ? 'كل الشبكة' : `استثناء مخصص (${(a.devices || []).length})`}</div>
            </div>
          </div>
          <button class="btn btn-sm" data-ma-ex="${a.id}">استثناء</button>
        </div>
        <div class="row-item" style="padding:8px 10px; margin-bottom:6px">
          <span style="font-size:12.5px; font-weight:600">حظر التطبيق بالكامل</span>
          <label class="switch danger"><input type="checkbox" data-ma-run="${a.id}" ${a.blockRun ? 'checked' : ''}/><span class="switch-track"></span></label>
        </div>
        <div class="row-item" style="padding:8px 10px">
          <span style="font-size:12.5px">حظر التحميل والتحديثات</span>
          <label class="switch danger"><input type="checkbox" data-ma-dl="${a.id}" ${a.blockDownload ? 'checked' : ''}/><span class="switch-track"></span></label>
        </div>
        ${subsHtml}
      </div>
    `;
    }).join('');

    box.querySelectorAll('[data-ma-sub]').forEach((el) => {
      el.onchange = async () => {
        el.disabled = true;
        const appId = el.dataset.maSub;
        const subId = el.dataset.sub;
        const cur = state.networkApps.find((x) => x.id === appId);
        const s = new Set(Array.isArray(cur?.blockedFeatures) ? cur.blockedFeatures : []);
        if (el.checked) s.add(subId); else s.delete(subId);
        try {
          const r = await api.updateNetworkApp({ id: appId, blockedFeatures: [...s] });
          state.networkApps = r.networkApps;
          if (r.dnsStatus) { state.dnsStatus = r.dnsStatus; renderBanner(); }
          notify('تم تحديث الحظر الجزئي للميزة', 'success');
        } finally { el.disabled = false; }
      };
    });

    box.querySelectorAll('[data-ma-run]').forEach((el) => {
      el.onchange = async () => {
        el.disabled = true;
        try {
          const r = await api.updateNetworkApp({ id: el.dataset.maRun, blockRun: el.checked });
          state.networkApps = r.networkApps;
          if (r.dnsStatus) { state.dnsStatus = r.dnsStatus; renderBanner(); }
          notify(el.checked ? 'تم حظر التطبيق فعلياً على الراوترين' : 'تم فك حظر التطبيق', 'success');
        } finally { el.disabled = false; }
      };
    });
    box.querySelectorAll('[data-ma-dl]').forEach((el) => {
      el.onchange = async () => {
        el.disabled = true;
        try {
          const r = await api.updateNetworkApp({ id: el.dataset.maDl, blockDownload: el.checked });
          state.networkApps = r.networkApps;
          if (r.dnsStatus) { state.dnsStatus = r.dnsStatus; renderBanner(); }
          notify('تم تحديث قاعدة التحميل', 'success');
        } finally { el.disabled = false; }
      };
    });
    box.querySelectorAll('[data-ma-ex]').forEach((btn) => {
      btn.onclick = () => {
        const app = state.networkApps.find((x) => x.id === btn.dataset.maEx);
        if (!app) return;
        const sel = new Set(app.devices || []);
        openModal(`استثناءات — ${app.name}`, `
          <select id="mm-mode" class="select" style="margin-bottom:10px">
            <option value="all" ${(app.mode || 'all') === 'all' ? 'selected' : ''}>حظر على جميع الأجهزة</option>
            <option value="except" ${app.mode === 'except' ? 'selected' : ''}>استثناء الأجهزة المحددة</option>
            <option value="only" ${app.mode === 'only' ? 'selected' : ''}>الأجهزة المحددة فقط</option>
          </select>
          <div class="chip-group" style="margin-bottom:14px">
            ${state.devices.filter((d) => d.ip).map((d) => `<div class="chip ${sel.has(d.ip) ? 'selected' : ''}" data-ip="${d.ip}">${d.displayName}</div>`).join('')}
          </div>
          <button class="btn btn-primary" id="mm-save" style="width:100%">حفظ</button>
        `, (body) => {
          body.querySelectorAll('.chip').forEach((c) => {
            c.onclick = () => {
              const ip = c.dataset.ip;
              if (sel.has(ip)) sel.delete(ip); else sel.add(ip);
              c.classList.toggle('selected', sel.has(ip));
            };
          });
          body.querySelector('#mm-save').onclick = async () => {
            state.networkApps = (await api.updateNetworkApp({ id: app.id, mode: body.querySelector('#mm-mode').value, devices: [...sel] })).networkApps;
            renderApps();
            closeModal();
            notify('تم الحفظ', 'success');
          };
        });
      };
    });
  }

  async function loadPcApps() {
    try {
      const res = await api.getPcApps();
      state.pcAppRules = res.rules || [];
      state.runningPcApps = res.apps || [];
      renderPcApps();
    } catch {}
  }

  function renderPcApps() {
    const rBox = document.getElementById('m-pc-rules');
    rBox.innerHTML = !state.pcAppRules.length
      ? `<div class="empty-state">لا توجد برامج مقيدة حالياً.</div>`
      : state.pcAppRules.map((r) => `
        <div class="row-item" style="flex-direction:column; align-items:stretch; gap:8px">
          <div style="display:flex; justify-content:space-between; align-items:center">
            <strong>${r.name}</strong>
            <button class="btn btn-sm btn-danger" data-mp-del="${r.id}">${icon('trash', 13)}</button>
          </div>
          <div style="display:flex; justify-content:space-between; font-size:12px">
            <label style="display:flex; align-items:center; gap:6px"><span>حظر النت</span><span class="switch danger"><input type="checkbox" data-mp-net="${r.id}" ${r.blockInternet ? 'checked' : ''}/><span class="switch-track"></span></span></label>
            <label style="display:flex; align-items:center; gap:6px"><span>منع التشغيل</span><span class="switch danger"><input type="checkbox" data-mp-run="${r.id}" ${r.blockRun ? 'checked' : ''}/><span class="switch-track"></span></span></label>
          </div>
        </div>
      `).join('');

    rBox.querySelectorAll('[data-mp-net]').forEach((el) => {
      el.onchange = async () => {
        const rule = state.pcAppRules.find((x) => x.id === el.dataset.mpNet);
        try {
          state.pcAppRules = (await api.savePcAppRule({ ...rule, blockInternet: el.checked })).rules;
          notify('تم تحديث جدار الحماية', 'success');
        } catch (e) { el.checked = !el.checked; notify(e.message, 'error'); }
      };
    });
    rBox.querySelectorAll('[data-mp-run]').forEach((el) => {
      el.onchange = async () => {
        const rule = state.pcAppRules.find((x) => x.id === el.dataset.mpRun);
        state.pcAppRules = (await api.savePcAppRule({ ...rule, blockRun: el.checked })).rules;
        notify('تم التحديث', 'success');
      };
    });
    rBox.querySelectorAll('[data-mp-del]').forEach((b) => {
      b.onclick = async () => { state.pcAppRules = (await api.deletePcAppRule(b.dataset.mpDel)).rules; renderPcApps(); };
    });

    const runBox = document.getElementById('m-pc-running');
    runBox.innerHTML = state.runningPcApps.slice(0, 12).map((a) => `
      <div class="row-item">
        <div><strong>${a.name}</strong><div class="card-sub mono">${a.memMB} MB</div></div>
        <div style="display:flex; gap:5px">
          <button class="btn btn-sm" data-mpr-net='${JSON.stringify({ name: a.name, exePath: a.exePath }).replace(/'/g, "&#39;")}'>حظر النت</button>
          <button class="btn btn-sm btn-danger" data-mpr-run='${JSON.stringify({ name: a.name, exePath: a.exePath }).replace(/'/g, "&#39;")}'>إيقاف</button>
        </div>
      </div>
    `).join('');

    runBox.querySelectorAll('[data-mpr-net]').forEach((b) => {
      b.onclick = async () => {
        try {
          const info = JSON.parse(b.dataset.mprNet);
          state.pcAppRules = (await api.savePcAppRule({ ...info, blockInternet: true })).rules;
          renderPcApps();
          notify(`تم حظر الإنترنت عن ${info.name}`, 'success');
        } catch (e) { notify(e.message, 'error'); }
      };
    });
    runBox.querySelectorAll('[data-mpr-run]').forEach((b) => {
      b.onclick = async () => {
        const info = JSON.parse(b.dataset.mprRun);
        state.pcAppRules = (await api.savePcAppRule({ ...info, blockRun: true })).rules;
        renderPcApps();
        notify(`تم منع تشغيل ${info.name}`, 'success');
      };
    });
  }

  function renderDevs() {
    renderDomPicker();
    const activeDevs = state.devices.filter((d) => d.active);
    const extCount = activeDevs.filter((d) => d.viaSecondaryRouter || d.speedBottleneck).length;
    const priCount = Math.max(0, activeDevs.length - extCount);
    const priEl = document.getElementById('m-pri-count');
    const extEl = document.getElementById('m-ext-count');
    if (priEl) priEl.textContent = `الراوتر الأساسي: ${priCount}`;
    if (extEl) extEl.textContent = `الراوتر المقوي: ${extCount}`;

    const box = document.getElementById('m-devs-list');
    box.innerHTML = state.devices.filter((d) => d.active || d.blocked).map((d) => {
      const viaText = (d.viaSecondaryRouter || d.speedBottleneck) ? 'عبر المقوي (100M)' : `${d.connectionBadge} • الأساسي`;
      return `
      <div class="row-item">
        <div class="row-main">
          <div class="row-title">${icon(d.icon || 'smartphone', 15)} <span>${d.displayName}</span></div>
          <div class="row-sub mono">${d.ip || '--'} • ${viaText}</div>
        </div>
        <div style="display:flex; gap:5px">
          <button class="btn btn-sm" data-mdv-ren="${d.mac}" data-id="${d.id || ''}" data-cur="${d.displayName}">${icon('edit', 13)}</button>
          <button class="btn btn-sm ${d.blocked ? 'btn-primary' : 'btn-danger'}" data-mdv-blk="${d.mac}" data-host="${d.hostname}" data-blk="${d.blocked}">
            ${d.blocked ? 'استعادة' : 'قطع'}
          </button>
        </div>
      </div>
    `;
    }).join('');

    box.querySelectorAll('[data-mdv-ren]').forEach((b) => {
      b.onclick = async () => {
        const n = prompt('الاسم الجديد للجهاز:', b.dataset.cur);
        if (n === null) return;
        state.devices = (await api.saveDeviceMeta({ id: b.dataset.id, mac: b.dataset.mdvRen, nickname: n.trim(), trusted: true })).devices;
        renderDevs();
      };
    });
    box.querySelectorAll('[data-mdv-blk]').forEach((b) => {
      b.onclick = async () => {
        b.disabled = true;
        try {
          const blk = b.dataset.blk === 'true';
          state.devices = (await api.setDeviceBlock({ mac: b.dataset.mdvBlk, hostname: b.dataset.host, blocked: !blk })).devices;
          renderDevs();
          notify(!blk ? 'تم حظر الجهاز من الراوتر' : 'تمت استعادة اتصال الجهاز', 'success');
        } catch (e) { notify(e.message, 'error'); }
        finally { b.disabled = false; }
      };
    });
  }

  function renderWifiSec(ws) {
    if (!ws) return;
    state.wifiSec = ws;
    document.getElementById('m-w24').checked = ws.wifi24.enabled;
    document.getElementById('m-w5').checked = ws.wifi5.enabled;
    document.getElementById('m-nat').checked = ws.security.coneNat;
    document.getElementById('m-dmz').checked = ws.security.dmzEnabled;
    if (ws.guestWifi) document.getElementById('m-guest-wifi').checked = !!ws.guestWifi.enabled;
    if (ws.hardware) {
      document.getElementById('m-led-night').checked = !!ws.hardware.ledNightOff;
      document.getElementById('m-antenna').value = String(ws.hardware.antennaMode ?? '0');
      document.getElementById('m-mtu').value = String(ws.hardware.mtu || 1500);
    }
    renderBanner();
  }

  async function loadPing() {
    const box = document.getElementById('m-ping-list');
    const res = await api.runPing();
    box.innerHTML = res.pings.map((p) => `
      <div class="row-item">
        <span>${p.name}</span>
        <span class="tag ${p.status === 'excellent' ? 'tag-success' : 'tag-accent'} mono">${p.ms !== null ? p.ms + ' ms' : '--'}</span>
      </div>
    `).join('');
  }

  async function loadSms() {
    const res = await api.getSms();
    document.getElementById('m-sms-list').innerHTML = (res.messages || []).slice(0, 12).map((m) => `
      <div class="row-item" style="flex-direction:column; align-items:flex-start; gap:4px">
        <div style="display:flex; justify-content:space-between; width:100%">
          <strong class="mono" style="color:var(--accent-text)">${m.phone}</strong>
          <span class="mono card-sub">${m.date}</span>
        </div>
        <div style="font-size:12.5px; white-space:pre-wrap">${m.content}</div>
      </div>
    `).join('');
  }

  // Event Bindings
  document.getElementById('m-renew-ip').onclick = async (e) => {
    e.currentTarget.disabled = true;
    notify('جاري تجديد العنوان...', 'info');
    try {
      const r = await api.changeWanIp();
      renderTelemetry(r.telemetry);
      notify(`العنوان الجديد: ${r.newIp}`, 'success');
    } catch (err) { notify(err.message, 'error'); }
    finally { e.currentTarget.disabled = false; }
  };
  document.getElementById('m-audio-btn').onclick = () => {
    const on = audioMeter.toggle();
    document.getElementById('m-audio-lbl').textContent = on ? 'إيقاف الصوت' : 'موجّه الصوت';
  };
  document.getElementById('m-freeze-btn').onclick = async (e) => {
    e.currentTarget.disabled = true;
    const want = !state.dnsStatus?.networkFreeze?.active;
    try {
      const r = await api.setNetworkFreeze(want);
      state.dnsStatus = r.dnsStatus;
      state.devices = r.devices || state.devices;
      document.getElementById('m-freeze-btn').className = `btn btn-sm ${r.networkFreeze?.active ? 'btn-danger' : ''}`;
      document.getElementById('m-freeze-lbl').textContent = r.networkFreeze?.active ? 'إلغاء التجميد' : 'تجميد الشبكة';
      renderDevs();
      notify(want ? 'تم تجميد الإنترنت عن الأجهزة الأخرى' : 'تم إلغاء تجميد الشبكة', 'success');
    } catch (err) { notify(err.message, 'error'); }
    finally { e.currentTarget.disabled = false; }
  };
  document.getElementById('m-lock-btn').onclick = async () => {
    if (state.serverInfo?.lockEnabled) {
      await api.lockNow();
      await init();
    } else {
      document.querySelector('[data-mp="sys"]').click();
      document.getElementById('m-auth-enable').checked = true;
      document.getElementById('m-auth-new').focus();
      notify('عيّن كلمة مرور أولاً لتفعيل قفل التطبيق', 'info');
    }
  };
  document.getElementById('m-auth-save').onclick = async (e) => {
    e.currentTarget.disabled = true;
    try {
      const res = await api.saveAuthConfig({
        lockEnabled: document.getElementById('m-auth-enable').checked,
        currentPassword: document.getElementById('m-auth-cur').value,
        newPassword: document.getElementById('m-auth-new').value
      });
      if (state.serverInfo) state.serverInfo.lockEnabled = res.security.lockEnabled;
      document.getElementById('m-auth-cur').value = '';
      document.getElementById('m-auth-new').value = '';
      notify(res.security.lockEnabled ? 'تم تفعيل قفل كلمة المرور بنجاح' : 'تم تحديث الحماية', 'success');
    } catch (err) { notify(err.message, 'error'); }
    finally { e.currentTarget.disabled = false; }
  };
  document.querySelectorAll('[data-mscene]').forEach((b) => {
    b.onclick = async () => {
      const s = b.dataset.mscene;
      const r = await api.activateScene(s);
      state.networkApps = r.networkApps;
      document.querySelectorAll('[data-mscene]').forEach((x) => x.classList.toggle('active', x.dataset.mscene === s));
      renderApps();
      notify('تم تفعيل النمط', 'success');
    };
  });
  document.querySelectorAll('[data-mtimer]').forEach((b) => {
    b.onclick = async () => {
      const r = await api.startTimer({ minutes: Number(b.dataset.mtimer), scene: 'focus' });
      state.focusTimer = r.focusTimer;
      state.networkApps = r.networkApps;
      renderApps();
      notify('بدأ المؤقت', 'success');
    };
  });
  document.getElementById('m-timer-stop').onclick = async () => {
    const r = await api.stopTimer();
    state.focusTimer = r.focusTimer;
    state.networkApps = r.networkApps;
    renderApps();
  };
  document.getElementById('m-watchdog').onchange = (e) => api.saveWatchdog({ enabled: e.target.checked });
  document.querySelectorAll('[data-mpreset]').forEach((b) => {
    b.onclick = async () => {
      notify('جاري تطبيق التردد...', 'info');
      try {
        const r = await api.setBands({ networkMode: '00', rawHex: b.dataset.mpreset });
        renderTelemetry(r.telemetry);
        renderBands(r.telemetry.bandConfig);
        notify('تم التطبيق بنجاح', 'success');
      } catch (e) { notify(e.message, 'error'); }
    };
  });
  document.getElementById('m-save-bands').onclick = async () => {
    notify('جاري حفظ الترددات...', 'info');
    try {
      const r = await api.setBands({ networkMode: document.getElementById('m-netmode').value, bands: [...state.selectedBands] });
      renderTelemetry(r.telemetry);
      renderBands(r.telemetry.bandConfig);
      notify('تم تثبيت الترددات', 'success');
    } catch (e) { notify(e.message, 'error'); }
  };
  document.getElementById('m-add-dom').onclick = async () => {
    const domain = document.getElementById('m-dom-in').value.trim();
    const mode = document.getElementById('m-dom-mode').value;
    const autoDiscoverRelated = document.getElementById('m-dom-rel').checked;
    if (!domain) return;
    try {
      const r = await api.addDomain({ domain, mode, devices: [...state.domIps], autoDiscoverRelated });
      state.domainRules = r.domainRules;
      if (r.dnsStatus) { state.dnsStatus = r.dnsStatus; renderBanner(); }
      document.getElementById('m-dom-in').value = '';
      renderDoms();
      notify(autoDiscoverRelated ? 'تم حظر النطاق وجميع النطاقات المرتبطة به' : 'تم حظر النطاق فعلياً على الراوترين', 'success');
    } catch (e) { notify(e.message, 'error'); }
  };

  const bindMShield = (id, key) => {
    document.getElementById(id).onchange = async (e) => {
      const r = await api.saveDnsSettings({ [key]: e.target.checked });
      if (r.dnsStatus) { state.dnsStatus = r.dnsStatus; renderBanner(); }
      notify('تم تحديث الدرع الشبكي', 'success');
    };
  };
  bindMShield('m-ipv6-sh', 'ipv6Shield');
  bindMShield('m-quic-sh', 'quicBlock');
  bindMShield('m-safe-sh', 'forceSafeSearch');
  bindMShield('m-yt-sh', 'youtubeRestricted');

  document.getElementById('m-force-sync').onclick = async (e) => {
    e.currentTarget.disabled = true;
    notify('جاري تحديث اتصال الهواتف...', 'info');
    try {
      const r = await api.saveHardware({ action: 'forceClientRefresh' });
      renderWifiSec(r.wifiSec);
      notify('تم فرض التحديث الفوري للهواتف', 'success');
    } catch (err) { notify(err.message, 'error'); }
    finally { e.currentTarget.disabled = false; }
  };

  document.getElementById('m-guest-wifi').onchange = async (e) => renderWifiSec((await api.saveHardware({ action: 'guestWifi', enabled: e.target.checked, offTimeHours: '4' })).wifiSec);
  document.getElementById('m-led-night').onchange = async (e) => renderWifiSec((await api.saveHardware({ action: 'led', enabled: e.target.checked, start: '00:00', end: '06:00' })).wifiSec);
  document.getElementById('m-antenna').onchange = async (e) => renderWifiSec((await api.saveHardware({ action: 'antenna', mode: e.target.value })).wifiSec);
  document.getElementById('m-mtu').onchange = async (e) => renderWifiSec((await api.saveHardware({ action: 'mtu', mtu: Number(e.target.value) })).wifiSec);
  document.getElementById('m-push-dns').onclick = async () => {
    try {
      const r = await api.saveDnsSettings({ activateOnRouterDhcp: true });
      renderWifiSec(r.wifiSec);
      notify('تم تعميم الفلتر على جميع أجهزة الراوتر', 'success');
    } catch (e) { notify(e.message, 'error'); }
  };
  document.getElementById('m-refresh-pc').onclick = loadPcApps;
  document.getElementById('m-refresh-devs').onclick = () => api.getDevices().then((r) => { state.devices = r.devices; renderDevs(); });
  document.getElementById('m-run-speed').onclick = async (e) => {
    e.currentTarget.disabled = true;
    try { await api.runSpeedtest(); } finally { e.currentTarget.disabled = false; }
  };
  document.getElementById('m-save-wifi').onclick = async () => {
    const r = await api.saveWifi({
      enable24: document.getElementById('m-w24').checked,
      enable5: document.getElementById('m-w5').checked,
      bw5: '80'
    });
    renderWifiSec(r.wifiSec);
    notify('تم حفظ إعدادات الواي فاي', 'success');
  };
  document.getElementById('m-nat').onchange = async (e) => renderWifiSec((await api.saveSecurity({ type: 'nat', coneNat: e.target.checked })).wifiSec);
  document.getElementById('m-dmz').onchange = async (e) => renderWifiSec((await api.saveSecurity({ type: 'dmz', enabled: e.target.checked, ip: state.wifiSec?.security?.dmzIp || '192.168.8.3' })).wifiSec);
  document.getElementById('m-reboot').onclick = async () => {
    if (confirm('إعادة تشغيل الراوتر الآن؟')) { await api.rebootRouter(); notify('جاري إعادة التشغيل...', 'info'); }
  };
  document.getElementById('m-sms-send').onclick = async () => {
    const phone = document.getElementById('m-sms-to').value.trim();
    const content = document.getElementById('m-sms-body').value.trim();
    if (!phone || !content) return;
    await api.sendSms({ phone, content });
    document.getElementById('m-sms-body').value = '';
    notify('تم الإرسال', 'success');
  };

  function renderMobileAdBlock(ab) {
    if (!ab) return;
    state.adBlock = ab;
    document.getElementById('m-ab-enable').checked = !!ab.enabled;
    document.getElementById('m-ab-aggr').value = ab.aggressiveness || 'balanced';
    document.getElementById('m-ab-upstream').value = ab.upstreamProfile || 'isp_fast';
    document.getElementById('m-ab-stats').textContent = `${(ab.totalLoadedDomains || 0).toLocaleString('en-US')} نطاق • ${(ab.totalAdsBlocked || 0).toLocaleString('en-US')} إعلان مصدود`;
    document.querySelectorAll('[data-mab-cat]').forEach((c) => {
      c.checked = ab.categories?.[c.dataset.mabCat] !== false;
    });
  }

  document.getElementById('m-ab-enable').onchange = async (e) => {
    const r = await api.saveAdBlockSettings({ enabled: e.target.checked });
    renderMobileAdBlock(r.adBlock);
    notify(e.target.checked ? 'تم تفعيل مانع الإعلانات على الشبكة' : 'تم إيقاف مانع الإعلانات', 'success');
  };
  document.getElementById('m-ab-aggr').onchange = async (e) => {
    renderMobileAdBlock((await api.saveAdBlockSettings({ aggressiveness: e.target.value })).adBlock);
  };
  document.getElementById('m-ab-upstream').onchange = async (e) => {
    renderMobileAdBlock((await api.saveAdBlockSettings({ upstreamProfile: e.target.value })).adBlock);
  };
  document.querySelectorAll('[data-mab-cat]').forEach((chk) => {
    chk.onchange = async () => {
      const cats = {};
      document.querySelectorAll('[data-mab-cat]').forEach((c) => { cats[c.dataset.mabCat] = c.checked; });
      renderMobileAdBlock((await api.saveAdBlockSettings({ categories: cats })).adBlock);
    };
  });
  document.getElementById('m-ab-refresh').onclick = async (e) => {
    e.currentTarget.disabled = true;
    try {
      const r = await api.refreshAdBlockLists();
      renderMobileAdBlock(r.adBlock);
      notify('تم تحديث قوائم الإعلانات الحية', 'success');
    } catch (err) { notify(err.message, 'error'); }
    finally { e.currentTarget.disabled = false; }
  };

  api.on('adblock-updated', (p) => {
    if (p.adBlock) renderMobileAdBlock(p.adBlock);
  });

  api.on('telemetry', (p) => {
    renderTelemetry(p.telemetry || p);
    if (p.dnsStatus) { state.dnsStatus = p.dnsStatus; renderBanner(); }
  });
  api.on('timer-updated', (p) => {
    state.focusTimer = p.focusTimer || { active: false };
    if (p.networkApps) { state.networkApps = p.networkApps; renderApps(); }
  });
  api.on('speedtest-progress', (p) => {
    if (p.dlMbps !== undefined) document.getElementById('m-st-dl').textContent = `${p.dlMbps} Mbps`;
    if (p.ulMbps !== undefined) document.getElementById('m-st-ul').textContent = `${p.ulMbps} Mbps`;
  });
  api.on('rules-updated', (p) => {
    if (p.domainRules) state.domainRules = p.domainRules;
    if (p.networkApps) state.networkApps = p.networkApps;
    if (p.dnsStatus) { state.dnsStatus = p.dnsStatus; renderBanner(); }
    renderDoms();
    renderApps();
  });

  const mBoostBtn = document.getElementById('m-boost-btn');
  api.on('smarttune-progress', (p) => {
    if (mBoostBtn && mBoostBtn.disabled && p?.message) mBoostBtn.textContent = p.message;
  });
  if (mBoostBtn) {
    const boostLabel = mBoostBtn.innerHTML;
    const runBoost = async (deep) => {
      mBoostBtn.disabled = true;
      notify('ضبط ذكي: قياس الإشارة والبنق الحقيقي ثم اختيار الأفضل...', 'info');
      try {
        const res = await api.optimizeNetwork({ tuneBands: true, deep: deep === true });
        if (res.telemetry) { state.telemetry = res.telemetry; renderTelemetry(res.telemetry); }
        renderBanner();
        const r = res.report || {};
        const fmt = (v, u = '') => (v === null || v === undefined ? '—' : v + u);
        const ping = r.before && r.after ? `
          <div class="row-item" style="flex-direction:column;align-items:stretch;gap:4px">
            <div style="display:flex;justify-content:space-between"><span style="font-size:12px;font-weight:700">البنق الحقيقي</span><span class="mono" style="font-size:12px;color:var(--emerald)">${fmt(r.before.latencyMs, 'ms')} ← ${fmt(r.after.latencyMs, 'ms')}</span></div>
            <div class="mono" style="font-size:11px;color:var(--text-2)">LAN ${fmt(r.after.lanMs, 'ms')} • STC ${fmt(r.after.ispMs, 'ms')} • ألعاب الخليج ${fmt(r.after.gamingMeMs, 'ms')} • فقد ${fmt(r.after.lossPct, '%')}</div>
          </div>` : '';
        const steps = (r.steps || []).map((s) => `<div class="row-item" style="font-size:12px"><span><b>${s.title}:</b> ${s.detail}</span></div>`).join('');
        const tested = (r.bands?.tested || []).map((t) => `<div class="row-item" style="font-size:11.5px"><span>${t.label || t.hex}</span><span class="mono">${t.failed ? 'فشل' : t.score + '/100 | ' + fmt(t.latency, 'ms')}</span></div>`).join('');
        const fixPortalBtn = (r.portal && !r.portal.ok) ? `<button class="btn btn-primary btn-sm" id="m-fix-portal" style="width:100%;margin-top:4px">إصلاح وتفعيل http://my.shbakh</button>` : '';
        const deepBtn = (r.bands && !r.bands.scanned) ? `<button class="btn btn-sm" id="m-deep-scan" style="width:100%;margin-top:4px">فحص عميق للترددات (قد ينقطع النت ثوانٍ)</button>` : '';
        openModal('تقرير الضبط الذكي (قياسات حقيقية)', `<div style="display:flex;flex-direction:column;gap:6px">${ping}${steps}${tested}${fixPortalBtn}${deepBtn}</div>`, (b) => {
          const d = b.querySelector('#m-deep-scan');
          if (d) d.onclick = () => { closeModal(); runBoost(true); };
          const fp = b.querySelector('#m-fix-portal');
          if (fp) fp.onclick = async () => {
            fp.disabled = true;
            fp.textContent = 'جاري إصلاح النطاق...';
            try {
              const pRes = await api.fixPortalDomain({ fixIpv6Apn: true });
              notify(pRes.ok ? 'تم تفعيل http://my.shbakh بنجاح!' : 'تحقق من حالة النطاق', pRes.ok ? 'success' : 'warn');
              closeModal();
            } catch (err) { notify(err.message, 'error'); fp.disabled = false; }
          };
        });
        notify('اكتمل الضبط الذكي', 'success');
      } catch (e) { notify(e.message, 'error'); }
      finally { mBoostBtn.disabled = false; mBoostBtn.innerHTML = boostLabel; }
    };
    mBoostBtn.onclick = () => runBoost(false);
  }
  const mEmgBtn = document.getElementById('m-emg-btn');
  if (mEmgBtn) {
    mEmgBtn.onclick = () => {
      openModal('زر الطوارئ — استعادة طبيعة الراوتر بدون فورمات', `
        <div style="display:flex; flex-direction:column; gap:10px">
          <div class="card-sub">يلغي جميع الفلاتر والحظر والـ DNS المخصص ويفك تجميد كافة الأجهزة مع الحفاظ على اسم وباسورد الواي فاي.</div>
          <div class="row-item">
            <span style="font-size:12px">إرجاع الترددات للوضع التلقائي الافتراضي</span>
            <label class="switch"><input type="checkbox" id="m-emg-bands" /><span class="switch-track"></span></label>
          </div>
          <button class="btn btn-danger" id="m-emg-go" style="width:100%">استعادة طبيعة الراوتر الآن</button>
        </div>
      `, (b) => {
        b.querySelector('#m-emg-go').onclick = async (ev) => {
          ev.currentTarget.disabled = true;
          try {
            await api.emergencyRestore({ resetBandsToFactory: b.querySelector('#m-emg-bands').checked });
            closeModal();
            notify('تمت استعادة طبيعة الراوتر والنظام بنجاح!', 'success');
            await init();
          } catch (err) { notify(err.message, 'error'); ev.currentTarget.disabled = false; }
        };
      });
    };
  }

  function renderMobileSnaps(snaps = []) {
    const box = document.getElementById('m-snap-list');
    if (!box) return;
    box.innerHTML = snaps.map((s) => `
      <div class="row-item">
        <span style="font-size:12px; font-weight:600">${s.name}</span>
        <div style="display:flex; gap:5px">
          <button class="btn btn-primary btn-sm" data-msnap="${s.id}">استعادة</button>
          <button class="btn btn-sm btn-danger" data-msnap-del="${s.id}">${icon('trash', 12)}</button>
        </div>
      </div>
    `).join('');
    box.querySelectorAll('[data-msnap]').forEach((b) => {
      b.onclick = async () => {
        await api.applySnapshot(b.dataset.msnap);
        notify('تمت استعادة الإعدادات المحفوظة', 'success');
        init();
      };
    });
    box.querySelectorAll('[data-msnap-del]').forEach((b) => {
      b.onclick = async () => {
        const r = await api.deleteSnapshot(b.dataset.msnapDel);
        renderMobileSnaps(r.routerSnapshots || []);
      };
    });
  }

  document.getElementById('m-snap-save')?.addEventListener('click', async () => {
    const inp = document.getElementById('m-snap-in');
    const r = await api.createSnapshot(inp?.value || '');
    if (inp) inp.value = '';
    renderMobileSnaps(r.routerSnapshots || []);
    notify('تم حفظ نقطة الاستعادة', 'success');
  });

  document.getElementById('m-flush-btn')?.addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    try {
      const r = await api.flushNetworkCache();
      notify(r.message || 'تم تنظيف الكاش بنجاح', 'success');
    } catch (err) { notify(err.message, 'error'); }
    finally { btn.disabled = false; }
  });

  document.getElementById('m-dns-bench-btn')?.addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    const box = document.getElementById('m-dns-bench-list');
    btn.disabled = true;
    if (box) box.innerHTML = `<div class="card-sub">جاري قياس استجابة 7 مقاسم DNS...</div>`;
    try {
      const r = await api.runDnsBenchmark();
      if (box) {
        box.innerHTML = (r.results || []).slice(0, 5).map((it, idx) => `
          <div class="row-item">
            <div>
              <div style="font-size:12px; font-weight:700">${it.name}</div>
              <div class="card-sub mono">${it.primary}</div>
            </div>
            <div style="display:flex; align-items:center; gap:6px">
              <strong class="mono" style="font-size:12px">${it.reachable ? it.avgMs + ' ms' : '--'}</strong>
              ${it.reachable ? `<button class="btn btn-sm ${idx === 0 ? 'btn-primary' : ''}" data-mdns="${it.primary}|${it.secondary}">تطبيق</button>` : ''}
            </div>
          </div>
        `).join('');
        box.querySelectorAll('[data-mdns]').forEach((b) => {
          b.onclick = async () => {
            const [p, s] = b.dataset.mdns.split('|');
            await api.applyFastDns(p, s);
            notify(`تم تطبيق DNS (${p}) بنجاح!`, 'success');
          };
        });
      }
    } catch (err) { notify(err.message, 'error'); }
    finally { btn.disabled = false; }
  });

  document.getElementById('m-doc-btn')?.addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    try {
      const r = await api.runDoctor();
      const box = document.getElementById('m-doc-list');
      if (box) {
        box.innerHTML = (r.report?.checks || []).map((c) => `
          <div class="row-item" style="flex-direction:column; align-items:flex-start; gap:3px">
            <div style="display:flex; justify-content:space-between; width:100%">
              <strong style="font-size:12px">${c.title}</strong>
              <span class="tag ${c.status === 'ok' ? 'tag-success' : c.status === 'warn' ? 'tag-warning' : 'tag-danger'}">${c.status === 'ok' ? 'سليم' : 'تنبيه'}</span>
            </div>
            <div class="card-sub">${c.detail}</div>
          </div>
        `).join('');
      }
      notify(`اكتمل الفحص — سلامة الشبكة ${r.report?.overallScore || 100}%`, 'success');
    } catch (err) { notify(err.message, 'error'); }
    finally { btn.disabled = false; }
  });

  // ---- SHBAKH Apex v7.0 Mobile Web Controls ----
  document.getElementById('m-apex-dualmesh')?.addEventListener('click', async () => {
    try {
      const d = await api.getDualMesh();
      const btns = (d.profiles || []).map((p) => `
        <div class="row-item" style="flex-direction:column;align-items:stretch;gap:5px">
          <div style="display:flex;justify-content:space-between;align-items:center">
            <strong style="font-size:12px">${p.name}</strong>
            <button class="btn btn-primary btn-sm" data-mdm="${p.id}">تطبيق</button>
          </div>
          <div class="card-sub">${p.desc}</div>
          <div class="mono" style="font-size:10.5px;color:var(--accent-text)">للمقوي: 2.4G Ch ${p.secondaryPlan.ch24} • 5G Ch ${p.secondaryPlan.ch5}</div>
        </div>`).join('');
      openModal('DualMesh Shield™ — تقوية الراوترين', `<div style="display:flex;flex-direction:column;gap:8px">${btns}</div>`, (b) => {
        b.querySelectorAll('[data-mdm]').forEach((el) => {
          el.onclick = async () => {
            el.disabled = true;
            try {
              const r = await api.applyDualMesh(el.dataset.mdm);
              notify(r.message || 'تم التطبيق', 'success');
              closeModal();
            } catch (e) { notify(e.message, 'error'); el.disabled = false; }
          };
        });
      });
    } catch (e) { notify(e.message, 'error'); }
  });

  document.getElementById('m-apex-pulse')?.addEventListener('click', async (ev) => {
    const b = ev.currentTarget;
    b.disabled = true;
    notify('PulseEngine™ يفحص البنق تحت الضغط (4 ثوانٍ)...', 'info');
    try {
      const r = await api.runPulseBloat();
      const p = r.pulse;
      openModal(`PulseEngine™ — الدرجة ${p.grade}`, `
        <div style="display:flex;flex-direction:column;gap:6px">
          <div class="banner ${p.grade === 'S+' || p.grade === 'A' ? 'banner-ok' : 'banner-warn'}">${p.verdict}</div>
          <div class="row-item"><span>بنق الخمول ← الضغط</span><strong class="mono">${p.idleMs}ms ← ${p.loadedMs}ms (+${p.bloatDeltaMs}ms)</strong></div>
          <div class="row-item"><span>سرعة التحميل المقاسة</span><strong class="mono">${p.dlMbps} Mbps</strong></div>
          <div class="row-item"><span>ألعاب الخليج / أوروبا</span><strong class="mono">${p.gamingMeMs ?? '--'}ms / ${p.gamingEuMs ?? '--'}ms</strong></div>
        </div>`);
    } catch (e) { notify(e.message, 'error'); }
    finally { b.disabled = false; }
  });

  document.getElementById('m-apex-tower')?.addEventListener('click', async () => {
    try {
      const r = await api.getTowerLock();
      const tl = r.towerLock || {};
      const c = tl.latest || {};
      openModal('TowerLock AI™ — موجّه موضع الراوتر', `
        <div style="display:flex;flex-direction:column;gap:7px">
          <div class="banner banner-ok">${tl.compassVerdict || ''}</div>
          <div class="row-item"><span>الإشارة الآن</span><strong class="mono">${c.score ?? '--'}/100 • SINR ${c.nrSinr ?? '--'}dB • RSRP ${c.nrRsrp ?? '--'}dBm</strong></div>
          <div class="row-item"><span>البرج والتردد</span><strong class="mono">eNB ${c.enodeb || '--'} • PCI ${c.pci || '--'} • Band ${c.band || '--'}</strong></div>
          <div class="row-item"><span>أعلى ذروة مسجلة</span><strong class="mono">${tl.peak?.score ?? '--'}/100</strong></div>
        </div>`);
    } catch (e) { notify(e.message, 'error'); }
  });

  document.getElementById('m-apex-guard')?.addEventListener('click', async () => {
    try {
      const r = await api.getPingGuard();
      const pg = r.pingGuard || {};
      const rows = (pg.topHogs || []).map((h) => `<div class="row-item" style="font-size:12px"><span>${h.name} (${h.viaSecondaryRouter ? 'المقوي' : 'الأساسي'})</span><strong class="mono">${h.totalMbps} Mbps</strong></div>`).join('');
      openModal('PingGuard Live™ — كاشف مسبب اللاق', `
        <div style="display:flex;flex-direction:column;gap:6px">
          <div class="row-item"><span>البنق اللحظي</span><strong class="mono">LAN ${pg.lanMs ?? '--'}ms • STC ${pg.ispMs ?? '--'}ms • الخليج ${pg.gameMeMs ?? '--'}ms</strong></div>
          ${rows || '<div class="card-sub">لا توجد أجهزة ساحبة للسرعة حالياً</div>'}
        </div>`);
    } catch (e) { notify(e.message, 'error'); }
  });

  document.getElementById('m-apex-routers')?.addEventListener('click', async () => {
    try {
      const r = await api.getRouterCatalog();
      const cat = r.routerCatalog || {};
      const sup = (cat.supported || []).map((x) => `
        <div class="row-item" style="flex-direction:column;align-items:stretch;gap:3px">
          <div style="display:flex;justify-content:space-between;align-items:center"><strong style="font-size:12px">${x.name}</strong><span class="tag ${x.level === 'full' ? 'tag-success' : x.level === 'medium' ? 'tag-accent' : 'tag-neutral'}">${x.levelAr}</span></div>
          <div class="card-sub">${x.models.join(' • ')}</div>
        </div>`).join('');
      const up = (cat.upcoming || []).map((u) => `
        <div class="row-item" style="flex-direction:column;align-items:stretch;gap:2px">
          <div style="display:flex;justify-content:space-between;align-items:center"><strong style="font-size:12px">${u.name}</strong><span class="tag tag-warning">${u.expectedLevelAr}</span></div>
          <div class="card-sub">${u.models.join(' • ')}</div>
        </div>`).join('');
      openModal('RouterCore™ — الراوترات المدعومة والقادمة', `<div style="display:flex;flex-direction:column;gap:6px"><div class="card-sub">المدعومة حالياً:</div>${sup}<div class="card-sub" style="margin-top:6px">قريباً:</div>${up}</div>`);
    } catch (e) { notify(e.message, 'error'); }
  });

  document.getElementById('m-apex-report')?.addEventListener('click', async () => {
    try {
      const r = await api.getReportCard();
      openModal('تقرير SHBAKH ReportCard™', `<textarea class="input mono" style="height:210px;font-size:11px;white-space:pre">${r.text || ''}</textarea>`);
    } catch (e) { notify(e.message, 'error'); }
  });

  document.getElementById('m-apex-gameroute')?.addEventListener('click', async (ev) => {
    const b = ev.currentTarget; b.disabled = true;
    notify('جاري قياس سيرفرات الألعاب...', 'info');
    try {
      const r = await api.getGamesPing();
      const g = r.games || {};
      const rows = (g.rows || []).map((x) => `<div class="row-item" style="font-size:12px"><span>${x.game}</span><strong class="mono">${x.ok ? x.avgMs + 'ms' : '—'}</strong></div>`).join('');
      openModal('GameRoute™ — سيرفرات الألعاب', `<div style="display:flex;flex-direction:column;gap:6px"><div class="banner banner-ok">${g.recommendation || ''}</div>${rows}</div>`);
    } catch (e) { notify(e.message, 'error'); }
    finally { b.disabled = false; }
  });

  document.getElementById('m-apex-intruder')?.addEventListener('click', async () => {
    try {
      const r = await api.getIntruderScan();
      const sc = r.scan || {};
      const rows = [...(sc.unknowns || []).map((d) => ({ ...d, u: true })), ...(sc.trusted || []).map((d) => ({ ...d, u: false }))].map((d) => `
        <div class="row-item" style="font-size:11.5px">
          <span>${d.name} (${d.connectionBadge})</span>
          <span class="tag ${d.u ? 'tag-danger' : 'tag-success'}">${d.u ? 'غير معتمد' : 'موثوق'}</span>
        </div>`).join('');
      openModal('NetGuard™ — كاشف المتطفلين', `<div style="display:flex;flex-direction:column;gap:6px"><div class="banner ${sc.unknownCount ? 'banner-warn' : 'banner-ok'}">${sc.verdict || ''}</div>${rows}</div>`);
    } catch (e) { notify(e.message, 'error'); }
  });

  document.getElementById('m-apex-leak')?.addEventListener('click', async () => {
    try {
      const r = await api.getLeakCheck();
      const l = r.leak || {};
      const rows = (l.checks || []).map((c) => `<div class="row-item" style="font-size:11.5px"><span>${c.title}</span><span class="tag ${c.ok ? 'tag-success' : 'tag-warning'}">${c.ok ? 'سليم' : 'إصلاح'}</span></div>`).join('');
      openModal(`LeakShield™ (${l.score ?? 0}%)`, `<div style="display:flex;flex-direction:column;gap:6px">${rows}</div>`);
    } catch (e) { notify(e.message, 'error'); }
  });

  document.getElementById('m-apex-help')?.addEventListener('click', () => {
    const items = [
      ['تسريع النت والألعاب (PulseEngine™)', 'يقيس البنق والإشارة فعلياً ويختار أسرع DNS ويضبط الألعاب بدون قطع النت.'],
      ['DualMesh™ (تقوية الراوترين)', 'يضبط قنوات الواي فاي 6 بدون تعارض بين الراوتر الأساسي والمقوي (تحديث 2 ثانية).'],
      ['GameRoute™ (سيرفرات الألعاب)', 'يفحص بنق البحرين ودبي وأوروبا ويخبرك بأفضل سيرفر تلعب عليه الآن.'],
      ['NetGuard™ (كاشف المتطفلين)', 'يكشف الأجهزة الغريبة المتصلة بالراوتر الأساسي أو المقوي.'],
      ['TowerLock™ (موجّه الراوتر)', 'يعرض جودة 5G بالزمن الحقيقي لتحديد أقوى مكان للراوتر.'],
      ['PingGuard™ (كاشف اللاق)', 'يكشف الجهاز الذي يسحب السرعة ويسبب ارتفاع البنق الآن.'],
      ['LeakShield™ (فحص التسرب)', 'يفحص IPv6 و DNS وجدار الحماية وصحة http://shbakh و http://my.shbakh.'],
      ['RouterCore™ (تعدد الراوترات)', 'قائمة الـ 9 عائلات المدعومة ومستوى الدعم لكل راوتر (كامل/متوسط/قليل).'],
      ['زر الطوارئ الآمن', 'يعيد الراوتر لطبيعته الصافية بدون فورمات وبدون مسح الواي فاي.'],
      ['الدومينات المختصرة', 'http://shbakh (الإدارة برمز) • http://shbakh/download (تحميل APK) • http://my.shbakh (بوابة العائلة).']
    ];
    const html = items.map(([t, d]) => `<div class="row-item" style="flex-direction:column;align-items:stretch;gap:3px"><strong style="font-size:12px">${t}</strong><div class="card-sub">${d}</div></div>`).join('');
    openModal('دليل شرح كل المميزات والأزرار', `<div style="display:flex;flex-direction:column;gap:6px">${html}</div>`);
  });

  async function init() {
    const d = await api.bootstrap();
    state.serverInfo = d.serverInfo;
    state.telemetry = d.telemetry || null;
    if (d.serverInfo?.portalUrl) document.getElementById('m-portal-url').textContent = d.serverInfo.portalUrl;
    renderMobileAdBlock(d.adBlock || d.dnsStatus?.adBlock);
    if (d.serverInfo) document.getElementById('m-auth-enable').checked = !!d.serverInfo.lockEnabled;
    if (d.networkFreeze) {
      document.getElementById('m-freeze-btn').className = `btn btn-sm ${d.networkFreeze.active ? 'btn-danger' : ''}`;
      document.getElementById('m-freeze-lbl').textContent = d.networkFreeze.active ? 'إلغاء التجميد' : 'تجميد الشبكة';
    }
    state.devices = d.devices || [];
    state.domainRules = d.domainRules || [];
    state.networkApps = d.networkApps || [];
    state.pcAppRules = d.pcAppRules || [];
    state.dnsStatus = d.dnsStatus;
    state.focusTimer = d.focusTimer || { active: false };
    if (d.ui?.theme) syncThemeIcon(applyTheme(d.ui.theme));
    document.getElementById('m-watchdog').checked = !!d.watchdog?.enabled;
    if (d.geoWeather) {
      document.getElementById('m-wico').innerHTML = icon(d.geoWeather.weatherIcon || 'sun', 13);
      document.getElementById('m-city').textContent = d.geoWeather.city;
      document.getElementById('m-temp').textContent = `${d.geoWeather.tempC}°C`;
    }
    renderWifiSec(d.wifiSec);
    renderTelemetry(d.telemetry);
    if (d.telemetry?.bandConfig) renderBands(d.telemetry.bandConfig);
    renderDevs();
    renderDoms();
    renderApps();
    renderMobileSnaps(d.routerSnapshots || []);
  }

  init();
})();
