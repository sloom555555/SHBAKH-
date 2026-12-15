const { app, BrowserWindow, Tray, Menu, ipcMain, dialog, nativeImage, clipboard } = require('electron');
const path = require('path');
const fs = require('fs');
const net = require('net');

// Resolve persistent data folder cleanly in both dev and packaged EXE modes (avoids split-brain configs!)
const devDataDir = path.join(__dirname, '..', 'data');
if (app.isPackaged) {
  process.env.SHBAKH_EXE_PATH = process.execPath;
  const repoRootData = path.join(path.dirname(process.execPath), '..', '..', 'data');
  const portableData = path.join(path.dirname(process.execPath), 'data');
  if (fs.existsSync(path.join(repoRootData, 'config.json'))) {
    process.env.SHBAKH_DATA_DIR = repoRootData;
  } else if (fs.existsSync(path.join(devDataDir, 'config.json'))) {
    process.env.SHBAKH_DATA_DIR = devDataDir;
  } else {
    process.env.SHBAKH_DATA_DIR = portableData;
  }
}

const activeDataDir = process.env.SHBAKH_DATA_DIR || devDataDir;
fs.mkdirSync(activeDataDir, { recursive: true });
const PID_FILE = path.join(activeDataDir, 'active-ui.pid');

function isPidRunning(pid) {
  if (!pid || isNaN(pid)) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e && e.code === 'EPERM';
  }
}

const isVerifyMode = process.argv.includes('--verify-ui');
let isWakeupCandidate = false;
if (isVerifyMode) {
  const vIdx = process.argv.indexOf('--verify-ui');
  const vOut = process.argv[vIdx + 1];
  if (vOut) {
    const profDir = path.join(vOut, '_electron_profile');
    fs.mkdirSync(profDir, { recursive: true });
    app.setPath('userData', profDir);
  }
} else {
  let existingPid = 0;
  try {
    if (fs.existsSync(PID_FILE)) existingPid = parseInt(fs.readFileSync(PID_FILE, 'utf8').trim(), 10);
  } catch {}
  isWakeupCandidate = existingPid > 0 && existingPid !== process.pid && isPidRunning(existingPid);
  const v31Profile = path.join(app.getPath('appData'), 'shbakh-desktop-v31');
  const targetProfile = isWakeupCandidate
    ? path.join(app.getPath('temp'), `shbakh-wake-${process.pid}`)
    : v31Profile;
  fs.mkdirSync(targetProfile, { recursive: true });
  app.setPath('userData', targetProfile);
}

const { getLocalLanIp } = require('../server/dnsSinkhole');

let mainWindow = null;
let tray = null;
let isQuitting = false;
let activePort = Number(process.env.SHBAKH_PORT || 3888);
const STATE_FILE = path.join(process.env.SHBAKH_DATA_DIR || devDataDir, 'window-state.json');

function loadWindowState() {
  if (isVerifyMode) return { width: 1380, height: 860, isMaximized: false };
  try {
    if (fs.existsSync(STATE_FILE)) {
      return JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
    }
  } catch {}
  return { width: 1380, height: 860, isMaximized: false };
}

function saveWindowState() {
  if (!mainWindow || isVerifyMode) return;
  try {
    const dir = path.dirname(STATE_FILE);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    const isMaximized = mainWindow.isMaximized();
    const bounds = isMaximized ? loadWindowState() : mainWindow.getBounds();
    fs.writeFileSync(STATE_FILE, JSON.stringify({ ...bounds, isMaximized }, null, 2), 'utf8');
  } catch {}
}

function bringWindowToFront() {
  if (!mainWindow) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.setAlwaysOnTop(true);
  mainWindow.focus();
  setTimeout(() => {
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.setAlwaysOnTop(false);
  }, 250);
}

function isPortListening(port) {
  return new Promise((resolve) => {
    const sock = new net.Socket();
    sock.setTimeout(400);
    sock.once('connect', () => { sock.destroy(); resolve(true); });
    sock.once('error', () => { sock.destroy(); resolve(false); });
    sock.once('timeout', () => { sock.destroy(); resolve(false); });
    sock.connect(port, '127.0.0.1');
  });
}

// Wake an already-running v3.1 window over HTTP (works seamlessly across Admin/Non-Admin UIPI boundaries!)
async function tryWakeExistingInstance(port) {
  try {
    const res = await fetch(`http://127.0.0.1:${port}/api/window/show`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
      signal: AbortSignal.timeout(800)
    });
    if (!res.ok) return false;
    const data = await res.json().catch(() => null);
    return !!(data && data.ok && data.hasWindow);
  } catch {
    return false;
  }
}

function createAppIcon() {
  const icoPath = path.join(__dirname, 'app.ico');
  if (fs.existsSync(icoPath)) {
    const img = nativeImage.createFromPath(icoPath);
    if (!img.isEmpty()) return img;
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64">
    <defs>
      <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#1d4ed8"/>
        <stop offset="100%" stop-color="#0f172a"/>
      </linearGradient>
    </defs>
    <rect width="64" height="64" rx="15" fill="url(#bg)"/>
    <path d="M32 10L50 17v14c0 12.5-7.8 20.8-18 24-10.2-3.2-18-11.5-18-24V17L32 10z" fill="none" stroke="#60a5fa" stroke-width="3.2" stroke-linejoin="round"/>
    <path d="M22 31a14 14 0 0 1 20 0" fill="none" stroke="#ffffff" stroke-width="3.6" stroke-linecap="round"/>
    <path d="M26.5 36.5a8 8 0 0 1 11 0" fill="none" stroke="#93c5fd" stroke-width="3.6" stroke-linecap="round"/>
    <circle cx="32" cy="42" r="3.4" fill="#10b981"/>
  </svg>`;
  return nativeImage.createFromDataURL('data:image/svg+xml;base64,' + Buffer.from(svg).toString('base64'));
}

let gracefulShutdownFn = null;
async function resolveAndStartBackend() {
  if (!isVerifyMode) {
    for (const candidate of [3888, 3890, 3891]) {
      if (await tryWakeExistingInstance(candidate)) {
        return { wokeExisting: true };
      }
    }
    for (const candidate of [3888, 3890, 3891]) {
      if (!(await isPortListening(candidate))) {
        activePort = candidate;
        break;
      }
    }
  }
  const { startServer, gracefulShutdown, setWindowShowHandler } = require('../server/index');
  gracefulShutdownFn = gracefulShutdown;
  setWindowShowHandler(() => bringWindowToFront());
  await startServer(activePort);
  return { wokeExisting: false };
}

function createWindow() {
  const winState = loadWindowState();
  mainWindow = new BrowserWindow({
    x: winState.x,
    y: winState.y,
    width: winState.width || 1380,
    height: winState.height || 860,
    minWidth: 940,
    minHeight: 620,
    frame: false,
    show: false,
    backgroundColor: '#0b0f17',
    title: 'SHBAKH — نظام إدارة الراوتر والشبكة',
    icon: createAppIcon(),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: false
    }
  });

  Menu.setApplicationMenu(null);

  if (winState.isMaximized) {
    mainWindow.maximize();
  }

  mainWindow.once('ready-to-show', () => {
    bringWindowToFront();
  });

  mainWindow.webContents.on('context-menu', (_event, params) => {
    if (params.isEditable) {
      Menu.buildFromTemplate([
        { label: 'قص', role: 'cut', enabled: params.editFlags.canCut },
        { label: 'نسخ', role: 'copy', enabled: params.editFlags.canCopy },
        { label: 'لصق', role: 'paste', enabled: params.editFlags.canPaste },
        { type: 'separator' },
        { label: 'تحديد الكل', role: 'selectAll' }
      ]).popup({ window: mainWindow });
    } else if (params.selectionText && params.selectionText.trim()) {
      Menu.buildFromTemplate([
        { label: 'نسخ النص', role: 'copy' }
      ]).popup({ window: mainWindow });
    }
  });

  mainWindow.loadURL(`http://127.0.0.1:${activePort}`);

  mainWindow.on('resize', saveWindowState);
  mainWindow.on('move', saveWindowState);
  mainWindow.on('close', (e) => {
    saveWindowState();
    if (!isQuitting) {
      e.preventDefault();
      mainWindow.hide();
    }
  });
}

function createTray() {
  tray = new Tray(createAppIcon());
  tray.setToolTip('SHBAKH — نظام إدارة الراوتر والشبكة');

  const activateScene = async (scene) => {
    try {
      await fetch(`http://127.0.0.1:${activePort}/api/scenes/activate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ scene })
      });
    } catch {}
  };

  const menu = Menu.buildFromTemplate([
    {
      label: 'فتح نافذة البرنامج',
      click: () => bringWindowToFront()
    },
    { type: 'separator' },
    { label: 'تفعيل وضع الألعاب', click: () => activateScene('gaming') },
    { label: 'تفعيل وضع التركيز', click: () => activateScene('focus') },
    { label: 'العودة للوضع القياسي', click: () => activateScene('normal') },
    { type: 'separator' },
    {
      label: 'نسخ رابط التحكم (http://shbakh)',
      click: () => {
        clipboard.writeText('http://shbakh');
      }
    },
    {
      label: 'نسخ رابط تحميل تطبيق الجوال (http://shbakh/download)',
      click: () => {
        clipboard.writeText('http://shbakh/download');
      }
    },
    { type: 'separator' },
    {
      label: 'إنهاء البرنامج بالكامل',
      click: () => {
        isQuitting = true;
        app.quit();
      }
    }
  ]);

  tray.setContextMenu(menu);
  tray.on('click', () => bringWindowToFront());
  tray.on('double-click', () => bringWindowToFront());
}

ipcMain.on('win-minimize', () => mainWindow?.minimize());
ipcMain.on('win-maximize', () => {
  if (!mainWindow) return;
  if (mainWindow.isMaximized()) mainWindow.unmaximize();
  else mainWindow.maximize();
});
ipcMain.on('win-hide-tray', () => mainWindow?.hide());
ipcMain.on('win-quit', () => {
  isQuitting = true;
  app.quit();
});
ipcMain.handle('browse-exe', async () => {
  const res = await dialog.showOpenDialog(mainWindow, {
    title: 'اختر ملف البرنامج (.exe)',
    filters: [{ name: 'تطبيقات Windows', extensions: ['exe'] }],
    properties: ['openFile']
  });
  if (res.canceled || !res.filePaths.length) return { cancelled: true };
  const exePath = res.filePaths[0];
  const exeName = path.basename(exePath);
  return { cancelled: false, exePath, exeName, name: exeName.replace(/\.exe$/i, '') };
});

app.whenReady().then(async () => {
  const res = await resolveAndStartBackend();
  if (res.wokeExisting) {
    isQuitting = true;
    app.quit();
    return;
  }
  if (!isVerifyMode) {
    try { fs.writeFileSync(PID_FILE, String(process.pid), 'utf8'); } catch {}
    let didCleanup = false;
    app.on('before-quit', async (e) => {
      if (!didCleanup && gracefulShutdownFn) {
        e.preventDefault();
        didCleanup = true;
        try { await gracefulShutdownFn(); } catch {}
        isQuitting = true;
        app.quit();
      }
    });
    app.on('will-quit', () => {
      try {
        const cur = parseInt(fs.readFileSync(PID_FILE, 'utf8').trim(), 10);
        if (cur === process.pid) fs.unlinkSync(PID_FILE);
      } catch {}
    });
  }
  createWindow();
  createTray();

  const verifyIdx = process.argv.indexOf('--verify-ui');
  if (verifyIdx !== -1 && process.argv[verifyIdx + 1]) {
    const outDir = process.argv[verifyIdx + 1];
    fs.mkdirSync(outDir, { recursive: true });
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    mainWindow.webContents.once('did-finish-load', async () => {
      try {
        await sleep(3200);
        const pages = ['overview', 'cellular', 'filtering', 'pcapps', 'devices', 'system'];
        const report = [];
        for (const p of pages) {
          await mainWindow.webContents.executeJavaScript(`document.querySelector('[data-page="${p}"]').click()`);
          await sleep(450);
          const metrics = await mainWindow.webContents.executeJavaScript(`({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, textLen: document.getElementById('page-${p}')?.innerText?.length || 0 })`);
          report.push({ view: 'pc-dark-' + p, ...metrics });
          const img = await mainWindow.webContents.capturePage();
          fs.writeFileSync(path.join(outDir, `pc_dark_${p}.png`), img.toPNG());
        }
        fs.writeFileSync(path.join(outDir, 'report.json'), JSON.stringify(report, null, 2));
      } finally {
        isQuitting = true;
        app.quit();
      }
    });
  }
});
