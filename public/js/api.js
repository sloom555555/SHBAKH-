// Shared REST + WebSocket Client, Password Lock Screen & UI Utilities for SHBAKH v5.0 (Zero Emojis)

class ShbakhApi {
  constructor() {
    this.listeners = new Map();
    this.ws = null;
    this.wsNeedsAuth = false;
    this.unlockPromise = null;

    const params = new URLSearchParams(location.search);
    const urlPin = params.get('pin');
    if (urlPin) {
      localStorage.setItem('shbakh_pin', urlPin);
      history.replaceState(null, '', location.pathname);
    }
    this.pin = localStorage.getItem('shbakh_pin') || '';
    this.token = sessionStorage.getItem('shbakh_token') || localStorage.getItem('shbakh_token') || '';
    this._connectWs();
  }

  setToken(token, remember = false) {
    this.token = token || '';
    if (this.token) {
      sessionStorage.setItem('shbakh_token', this.token);
      if (remember) localStorage.setItem('shbakh_token', this.token);
      else localStorage.removeItem('shbakh_token');
    } else {
      sessionStorage.removeItem('shbakh_token');
      localStorage.removeItem('shbakh_token');
    }
  }

  _ensureLockOverlay() {
    let ov = document.getElementById('shbakh-lock-overlay');
    if (ov) return ov;
    ov = document.createElement('div');
    ov.id = 'shbakh-lock-overlay';
    ov.className = 'lock-screen-overlay';
    ov.innerHTML = `
      <div class="lock-card">
        <img src="/icon.svg" alt="SHBAKH" style="width:58px; height:58px; border-radius:14px" />
        <div>
          <div style="font-size:18px; font-weight:800" id="lock-title">شَبَكَة SHBAKH — الواجهة مقفلة</div>
          <div class="card-sub" style="margin-top:4px" id="lock-desc">أدخل كلمة المرور أو رمز الحماية للمتابعة</div>
        </div>
        <form id="lock-form" style="width:100%; display:flex; flex-direction:column; gap:10px">
          <input type="password" id="lock-pass-in" class="input mono" placeholder="كلمة المرور أو رمز الدخول..." autocomplete="current-password" style="text-align:center; font-size:15px; height:40px" />
          <label style="display:flex; align-items:center; justify-content:center; gap:7px; font-size:12px; color:var(--text-2); cursor:pointer">
            <input type="checkbox" id="lock-remember" checked />
            <span>البقاء قيد الدخول على هذا الجهاز</span>
          </label>
          <div id="lock-err" style="display:none; color:var(--danger); font-size:12px; font-weight:600"></div>
          <button type="submit" class="btn btn-primary" id="lock-submit-btn" style="width:100%; height:40px">فتح القفل والدخول</button>
        </form>
      </div>
    `;
    document.body.appendChild(ov);
    return ov;
  }

  promptUnlockScreen(reason = 'LOCKED') {
    if (this.unlockPromise) return this.unlockPromise;
    const ov = this._ensureLockOverlay();
    const titleEl = ov.querySelector('#lock-title');
    const descEl = ov.querySelector('#lock-desc');
    const inputEl = ov.querySelector('#lock-pass-in');
    const rememberEl = ov.querySelector('#lock-remember');
    const errEl = ov.querySelector('#lock-err');
    const submitBtn = ov.querySelector('#lock-submit-btn');
    const form = ov.querySelector('#lock-form');

    if (reason === 'PIN_REQUIRED') {
      titleEl.textContent = 'ربط جهاز جديد بشبكة SHBAKH';
      descEl.textContent = 'أدخل رمز الدخول المكون من 6 أرقام الظاهر في تطبيق الكمبيوتر أو كلمة المرور';
    } else {
      titleEl.textContent = 'شَبَكَة SHBAKH — محمية بكلمة مرور';
      descEl.textContent = 'أدخل كلمة المرور السرية لفتح لوحة التحكم بالراوتر والشبكة';
    }
    errEl.style.display = 'none';
    inputEl.value = '';
    ov.classList.add('open');
    setTimeout(() => inputEl.focus(), 60);

    this.unlockPromise = new Promise((resolve) => {
      form.onsubmit = async (e) => {
        e.preventDefault();
        const secret = inputEl.value.trim();
        if (!secret) return;
        submitBtn.disabled = true;
        errEl.style.display = 'none';
        try {
          const r = await fetch('/api/auth/login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ password: secret })
          });
          const data = await r.json();
          if (!r.ok || !data.ok) {
            errEl.textContent = data.error || 'كلمة المرور أو الرمز غير صحيح';
            errEl.style.display = 'block';
            inputEl.select();
            return;
          }
          this.setToken(data.token, rememberEl.checked);
          ov.classList.remove('open');
          this.unlockPromise = null;
          this._connectWs();
          resolve(true);
        } catch {
          errEl.textContent = 'تعذر الاتصال بمحرك التطبيق';
          errEl.style.display = 'block';
        } finally {
          submitBtn.disabled = false;
        }
      };
    });
    return this.unlockPromise;
  }

  on(event, fn) {
    if (!this.listeners.has(event)) this.listeners.set(event, new Set());
    this.listeners.get(event).add(fn);
  }

  emit(event, data) {
    const set = this.listeners.get(event);
    if (set) for (const fn of set) fn(data);
  }

  _connectWs() {
    if (this.ws) {
      try { this.ws.onclose = null; this.ws.close(); } catch {}
    }
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    const q = new URLSearchParams();
    if (this.token) q.set('token', this.token);
    if (this.pin) q.set('pin', this.pin);
    const ws = new WebSocket(`${proto}//${location.host}/ws?${q.toString()}`);
    this.ws = ws;
    ws.onopen = () => this.emit('ws-state', true);
    ws.onclose = (ev) => {
      this.emit('ws-state', false);
      if (ev.code === 4401) {
        this.wsNeedsAuth = true;
        return;
      }
      setTimeout(() => this._connectWs(), 2800);
    };
    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data);
        this.emit(msg.type, msg.payload);
      } catch {}
    };
  }

  async req(path, method = 'GET', body = null, retried = false) {
    const opts = { method, headers: {} };
    if (this.token) opts.headers['x-shbakh-token'] = this.token;
    if (this.pin) opts.headers['x-shbakh-pin'] = this.pin;
    if (body !== null) {
      opts.headers['Content-Type'] = 'application/json';
      opts.body = JSON.stringify(body);
    }
    const res = await fetch(path, opts);
    if (res.status === 401 && !retried) {
      const errBody = await res.json().catch(() => ({}));
      const unlocked = await this.promptUnlockScreen(errBody.error || 'LOCKED');
      if (unlocked) return this.req(path, method, body, true);
    }
    const data = await res.json();
    if (res.ok && this.wsNeedsAuth) {
      this.wsNeedsAuth = false;
      this._connectWs();
    }
    if (!res.ok || data.ok === false) {
      const err = new Error(data.error || `تعذر إتمام الطلب (${res.status})`);
      err.needAdmin = !!data.needAdmin;
      throw err;
    }
    return data;
  }

  async lockNow() {
    await fetch('/api/auth/logout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(this.token ? { 'x-shbakh-token': this.token } : {}) },
      body: '{}'
    }).catch(() => {});
    this.setToken('', false);
    if (this.ws) {
      try { this.ws.onclose = null; this.ws.close(); } catch {}
    }
    await this.promptUnlockScreen('LOCKED');
  }

  getAuthStatus() { return fetch('/api/auth/status').then((r) => r.json()); }
  async saveAuthConfig(payload) {
    const res = await this.req('/api/auth/config', 'POST', payload);
    if (res.token) this.setToken(res.token, true);
    return res;
  }

  bootstrap() { return this.req('/api/bootstrap'); }
  getDevices() { return this.req('/api/devices'); }
  saveDeviceMeta(payload) { return this.req('/api/devices/meta', 'POST', payload); }
  setDeviceBlock(payload) { return this.req('/api/devices/block', 'POST', payload); }
  setNetworkFreeze(enabled) { return this.req('/api/network/freeze', 'POST', { enabled }); }
  setBands(payload) { return this.req('/api/router/bands', 'POST', payload); }
  saveDataPlan(payload) { return this.req('/api/router/data-plan', 'POST', payload); }
  clearTrafficStats() { return this.req('/api/router/clear-traffic', 'POST', {}); }
  saveWifi(payload) { return this.req('/api/router/wifi', 'POST', payload); }
  saveWifiCredentials(payload) { return this.req('/api/router/wifi-credentials', 'POST', payload); }
  saveSecurity(payload) { return this.req('/api/router/security', 'POST', payload); }
  saveHardware(payload) { return this.req('/api/router/hardware', 'POST', payload); }
  getSchedules() { return this.req('/api/schedules'); }
  addSchedule(payload) { return this.req('/api/schedules/add', 'POST', payload); }
  deleteSchedule(id) { return this.req('/api/schedules/delete', 'POST', { id }); }
  changeWanIp() { return this.req('/api/router/change-ip', 'POST', {}); }
  rebootRouter() { return this.req('/api/router/reboot', 'POST', {}); }
  saveCredentials(payload) { return this.req('/api/router/credentials', 'POST', payload); }
  saveSecondaryRouter(payload) { return this.req('/api/secondary-router/config', 'POST', payload); }
  getSms() { return this.req('/api/sms'); }
  sendSms(payload) { return this.req('/api/sms/send', 'POST', payload); }
  deleteSms(index) { return this.req('/api/sms/delete', 'POST', { index }); }
  discoverDomains(domain) { return this.req('/api/domains/discover', 'POST', { domain }); }
  inspectDomain(domain) { return this.req('/api/domains/inspect', 'POST', { domain }); }
  addDomain(payload) { return this.req('/api/domains', 'POST', payload); }
  toggleDomain(payload) { return this.req('/api/domains/toggle', 'POST', payload); }
  deleteDomain(id) { return this.req('/api/domains/delete', 'POST', { id }); }
  clearDnsLogs() { return this.req('/api/dns/clear-logs', 'POST', {}); }
  getAdBlockStatus() { return this.req('/api/adblock/status'); }
  saveAdBlockSettings(payload) { return this.req('/api/adblock/settings', 'POST', payload); }
  refreshAdBlockLists() { return this.req('/api/adblock/refresh-lists', 'POST', {}); }
  savePortalSettings(payload) { return this.req('/api/portal/settings', 'POST', payload); }
  updateNetworkApp(payload) { return this.req('/api/network-apps/update', 'POST', payload); }
  addCustomNetworkApp(payload) { return this.req('/api/network-apps/custom', 'POST', payload); }
  deleteCustomNetworkApp(id) { return this.req('/api/network-apps/custom/delete', 'POST', { id }); }
  saveDnsSettings(payload) { return this.req('/api/dns/settings', 'POST', payload); }
  getPcApps() { return this.req('/api/pc-apps/running'); }
  async browsePcExe() {
    if (window.shbakhDesktop && window.shbakhDesktop.browseExe) {
      return window.shbakhDesktop.browseExe();
    }
    return this.req('/api/pc-apps/browse', 'POST', {});
  }
  savePcAppRule(payload) { return this.req('/api/pc-apps/rule', 'POST', payload); }
  deletePcAppRule(id) { return this.req('/api/pc-apps/delete', 'POST', { id }); }
  activateScene(scene) { return this.req('/api/scenes/activate', 'POST', { scene }); }
  startTimer(payload) { return this.req('/api/timer/start', 'POST', payload); }
  stopTimer() { return this.req('/api/timer/stop', 'POST', {}); }
  saveWatchdog(payload) { return this.req('/api/watchdog', 'POST', payload); }
  setWindowsStartup(enabled) { return this.req('/api/system/startup', 'POST', { enabled }); }
  elevateAsAdmin() { return this.req('/api/system/elevate', 'POST', {}); }
  exportBackup() { return this.req('/api/backup/export'); }
  importBackup(backup) { return this.req('/api/backup/import', 'POST', { backup }); }
  runPing() { return this.req('/api/tools/ping'); }
  runSpeedtest() { return this.req('/api/tools/speedtest', 'POST', {}); }
  optimizeNetwork(payload = {}) { return this.req('/api/tools/optimize-network', 'POST', payload); }
  fixPortalDomain(payload = {}) { return this.req('/api/portal/fix-domain', 'POST', payload); }
  getTowerLock() { return this.req('/api/apex/towerlock'); }
  resetTowerCompass() { return this.req('/api/apex/towerlock/reset', 'POST', {}); }
  runPulseBloat() { return this.req('/api/apex/pulse-bloat', 'POST', {}); }
  getDualMesh() { return this.req('/api/apex/dualmesh'); }
  applyDualMesh(profileId) { return this.req('/api/apex/dualmesh/apply', 'POST', { profileId }); }
  scanSecondaryRouters() { return this.req('/api/apex/dualmesh/scan', 'POST', {}); }
  getPingGuard() { return this.req('/api/apex/pingguard'); }
  getRouterCatalog() { return this.req('/api/routers/catalog'); }
  detectRouter(host = '') { return this.req('/api/routers/detect', 'POST', { host }); }
  setRouterDriver(payload = {}) { return this.req('/api/routers/driver', 'POST', payload); }
  getReportCard() { return this.req('/api/apex/report-card'); }
  getGamesPing() { return this.req('/api/apex/games-ping'); }
  getIntruderScan() { return this.req('/api/apex/intruder-scan'); }
  trustIntruder(payload = {}) { return this.req('/api/apex/intruder-trust', 'POST', payload); }
  getLeakCheck() { return this.req('/api/apex/leak-check'); }
  emergencyRestore(payload = {}) { return this.req('/api/emergency/restore', 'POST', payload); }
  runDoctor() { return this.req('/api/tools/doctor', 'POST', {}); }
  getBandwidthRadar() { return this.req('/api/tools/bandwidth-radar'); }
  saveAutoGameSettings(payload) { return this.req('/api/autogame/settings', 'POST', payload); }
  createSnapshot(name) { return this.req('/api/snapshots/create', 'POST', { name }); }
  applySnapshot(id) { return this.req('/api/snapshots/apply', 'POST', { id }); }
  deleteSnapshot(id) { return this.req('/api/snapshots/delete', 'POST', { id }); }
  runDnsBenchmark() { return this.req('/api/tools/dns-benchmark', 'POST', {}); }
  applyFastDns(primary, secondary) { return this.req('/api/tools/apply-dns', 'POST', { primary, secondary }); }
  flushNetworkCache() { return this.req('/api/tools/flush-cache', 'POST', {}); }
  addSceneSchedule(payload) { return this.req('/api/scene-schedules/add', 'POST', payload); }
  toggleSceneSchedule(id, enabled) { return this.req('/api/scene-schedules/toggle', 'POST', { id, enabled }); }
  deleteSceneSchedule(id) { return this.req('/api/scene-schedules/delete', 'POST', { id }); }
  saveUiPrefs(payload) { return this.req('/api/ui/preferences', 'POST', payload); }
}

function startClock({ clockEl, hijriEl, gregEl }) {
  const hijriFmt = new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric'
  });
  const gregFmt = new Intl.DateTimeFormat('ar-EG', {
    day: 'numeric',
    month: 'short',
    year: 'numeric'
  });
  const timeFmt = new Intl.DateTimeFormat('ar-SA', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false
  });
  const tick = () => {
    const now = new Date();
    if (clockEl) clockEl.textContent = timeFmt.format(now);
    if (hijriEl) hijriEl.textContent = hijriFmt.format(now);
    if (gregEl) gregEl.textContent = gregFmt.format(now);
  };
  tick();
  setInterval(tick, 1000);
}

class SignalAudioMeter {
  constructor() {
    this.ctx = null;
    this.active = false;
    this.score = 75;
    this.timer = null;
  }
  toggle() {
    if (this.active) { this.stop(); return false; }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    this.ctx = new AudioCtx();
    this.active = true;
    this._beep();
    return true;
  }
  updateScore(s) { this.score = Math.max(5, Math.min(100, Number(s || 50))); }
  _beep() {
    if (!this.active || !this.ctx) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(340 + (this.score / 100) * 620, this.ctx.currentTime);
    gain.gain.setValueAtTime(0.001, this.ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.08, this.ctx.currentTime + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + 0.13);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start();
    osc.stop(this.ctx.currentTime + 0.14);
    this.timer = setTimeout(() => this._beep(), Math.max(200, 880 - this.score * 6.5));
  }
  stop() {
    this.active = false;
    if (this.timer) clearTimeout(this.timer);
    if (this.ctx) { this.ctx.close().catch(() => {}); this.ctx = null; }
  }
}

function notify(message, type = 'info') {
  let host = document.getElementById('toast-host');
  if (!host) {
    host = document.createElement('div');
    host.id = 'toast-host';
    document.body.appendChild(host);
  }
  const item = document.createElement('div');
  item.className = `toast-msg ${type}`;
  item.textContent = message;
  host.appendChild(item);
  setTimeout(() => {
    item.style.opacity = '0';
    item.style.transition = 'opacity 0.2s ease';
    setTimeout(() => item.remove(), 220);
  }, 3400);
}

function applyTheme(theme) {
  const next = theme === 'light' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', next);
  localStorage.setItem('shbakh_theme', next);
  return next;
}

applyTheme(localStorage.getItem('shbakh_theme') || 'dark');

window.shbakhApi = new ShbakhApi();
window.SHBAKH_UTILS = { startClock, SignalAudioMeter, notify, applyTheme };
