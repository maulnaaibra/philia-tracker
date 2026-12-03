const {
  app,
  BrowserWindow,
  dialog,
  shell,
  Tray,
  Menu,
  Notification,
  nativeImage,
} = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const http = require('node:http');
const net = require('node:net');
const { spawn } = require('node:child_process');

const APP_PORT = 5180;
const SUWAYOMI_PORT = 4567;
const TRACKER_PORT = 41937;
const APP_ID = 'id.nihongotracker.philiatracker';

const distDir = path.join(__dirname, '..', 'dist');
const isDev = !app.isPackaged;
const startHidden = process.argv.includes('--hidden');

let suwayomiProcess = null;
let trackerProcess = null;
let staticServer = null;
let mainWindow = null;
let tray = null;
let agentMonitor = null;
let isQuitting = false;
let closeHintShown = false;


const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.ico': 'image/x-icon',
  '.map': 'application/json',
};

function isPortOpen(port) {
  return new Promise((resolve) => {
    const socket = net.connect({ host: '127.0.0.1', port }, () => {
      socket.destroy();
      resolve(true);
    });
    socket.on('error', () => resolve(false));
    socket.setTimeout(800, () => {
      socket.destroy();
      resolve(false);
    });
  });
}

async function waitForPort(port, timeoutMs = 60000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (await isPortOpen(port)) return true;
    await new Promise((r) => setTimeout(r, 700));
  }
  return false;
}

function settingsFile() {
  return path.join(app.getPath('userData'), 'app-settings.json');
}

function readSettings() {
  try {
    return JSON.parse(fs.readFileSync(settingsFile(), 'utf8')) || {};
  } catch {
    return {};
  }
}

function writeSettings(patch) {
  try {
    const next = { ...readSettings(), ...patch };
    fs.mkdirSync(path.dirname(settingsFile()), { recursive: true });
    fs.writeFileSync(settingsFile(), JSON.stringify(next, null, 2), 'utf8');
    return next;
  } catch {
    return readSettings();
  }
}

function isAutostartEnabled() {
  return readSettings().autoStart !== false;
}

// Daftarkan app ke startup Windows (per-user) supaya agent hidup tiap login.
function applyAutostart(enabled) {
  if (isDev) return;
  try {
    app.setLoginItemSettings({
      openAtLogin: enabled,
      path: process.execPath,
      args: enabled ? ['--hidden'] : [],
    });
  } catch {
    // abaikan: sebagian sistem memblokir perubahan startup
  }
}

function pingAgent() {
  return new Promise((resolve) => {
    const req = http.get(
      { host: '127.0.0.1', port: TRACKER_PORT, path: '/health', timeout: 2500 },
      (res) => {
        res.resume();
        resolve(res.statusCode === 200);
      }
    );
    req.on('error', () => resolve(false));
    req.on('timeout', () => {
      req.destroy();
      resolve(false);
    });
  });
}

function startStaticServer() {
  return new Promise((resolve, reject) => {
    if (!fs.existsSync(path.join(distDir, 'index.html'))) {
      reject(new Error('Folder dist belum ada. Jalankan "npm run build" dulu.'));
      return;
    }
    staticServer = http.createServer((req, res) => {
      try {
        const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
        let filePath = path.join(distDir, path.normalize(urlPath).replace(/^(\.\.[/\\])+/, ''));
        if (!filePath.startsWith(distDir)) filePath = distDir;
        if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
          filePath = path.join(distDir, 'index.html');
        }
        const ext = path.extname(filePath).toLowerCase();
        res.writeHead(200, {
          'Content-Type': MIME[ext] || 'application/octet-stream',
          'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=31536000, immutable',
        });
        fs.createReadStream(filePath).pipe(res);
      } catch {
        res.writeHead(500);
        res.end('Internal error');
      }
    });
    staticServer.on('error', reject);
    staticServer.listen(APP_PORT, '127.0.0.1', () => resolve());
  });
}

function resolveSuwayomiJar() {
  const candidates = isDev
    ? [
        path.join(__dirname, 'resources', 'suwayomi', 'Suwayomi-Server.jar'),
        path.join(process.env.USERPROFILE || '', 'suwayomi', 'Suwayomi-Server.jar'),
        path.join(process.env.HOME || '', 'suwayomi', 'Suwayomi-Server.jar'),
      ]
    : [
        path.join(process.resourcesPath, 'suwayomi', 'Suwayomi-Server.jar'),
      ];
  return candidates.find((p) => p && fs.existsSync(p)) || null;
}

async function ensureSuwayomi() {
  if (await isPortOpen(SUWAYOMI_PORT)) return true;

  const jar = resolveSuwayomiJar();
  if (!jar) return false;

  const dataDir = path.join(app.getPath('userData'), 'suwayomi-data');
  fs.mkdirSync(dataDir, { recursive: true });
  const logPath = path.join(dataDir, 'suwayomi.log');

  try {
    const out = fs.openSync(logPath, 'a');
    suwayomiProcess = spawn('java', ['-Xmx1024m', '-jar', jar], {
      cwd: dataDir,
      stdio: ['ignore', out, out],
      windowsHide: true,
    });
    suwayomiProcess.on('error', () => {
      suwayomiProcess = null;
    });
  } catch {
    return false;
  }

  return waitForPort(SUWAYOMI_PORT, 90000);
}

function stopSuwayomi() {
  if (suwayomiProcess && !suwayomiProcess.killed) {
    try {
      suwayomiProcess.kill();
    } catch {
      // ignore
    }
    suwayomiProcess = null;
  }
}

function resolveTrackerScript() {
  const candidates = isDev
    ? [path.join(__dirname, '..', 'companion', 'tracker-agent.mjs')]
    : [path.join(process.resourcesPath, 'companion', 'tracker-agent.mjs')];
  return candidates.find((p) => p && fs.existsSync(p)) || null;
}

async function ensureTrackerAgent() {
  // Kalau agent sudah jalan (mis. dijalankan manual), jangan dobel.
  if (await isPortOpen(TRACKER_PORT)) return true;

  const script = resolveTrackerScript();
  if (!script) return false;

  const dataDir = path.join(app.getPath('userData'), 'companion-data');
  fs.mkdirSync(dataDir, { recursive: true });
  const logPath = path.join(dataDir, 'tracker.log');

  try {
    const out = fs.openSync(logPath, 'a');
    trackerProcess = spawn(process.execPath, [script], {
      cwd: path.dirname(script),
      env: {
        ...process.env,
        ELECTRON_RUN_AS_NODE: '1',
        TRACKER_DATA_DIR: dataDir,
      },
      stdio: ['ignore', out, out],
      windowsHide: true,
    });
    trackerProcess.on('error', () => {
      trackerProcess = null;
    });
  } catch {
    return false;
  }

  return waitForPort(TRACKER_PORT, 20000);
}

function stopTrackerAgent() {
  if (trackerProcess && !trackerProcess.killed) {
    try {
      trackerProcess.kill();
    } catch {
      // ignore
    }
    trackerProcess = null;
  }
}

function resolveTrayIcon() {
  const candidates = isDev
    ? [
        path.join(__dirname, '..', 'extension', 'icon32.png'),
        path.join(__dirname, '..', 'dist', 'tray.png'),
        path.join(process.env.USERPROFILE || '', 'tray.png'),
      ]
    : [path.join(process.resourcesPath, 'tray.png')];
  const file = candidates.find((p) => p && fs.existsSync(p));
  return file ? nativeImage.createFromPath(file) : nativeImage.createEmpty();
}

async function openMainWindow() {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.show();
    mainWindow.focus();
    return mainWindow;
  }

  if (!staticServer) {
    try {
      await startStaticServer();
    } catch (err) {
      dialog.showErrorBox(
        'Philia Tracker',
        `Gagal menyiapkan aplikasi: ${err instanceof Error ? err.message : err}`
      );
      return null;
    }
  }

  const win = new BrowserWindow({
    width: 1320,
    height: 880,
    minWidth: 940,
    minHeight: 640,
    backgroundColor: '#0b121c',
    autoHideMenuBar: true,
    title: 'Philia Tracker',
    icon: path.join(__dirname, '..', 'public', 'philia-logo.svg'),
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  mainWindow = win;

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/i.test(url)) {
      void shell.openExternal(url);
      return { action: 'deny' };
    }
    return { action: 'allow' };
  });

  // Klik X = sembunyikan ke tray, agent tetap jalan.
  win.on('close', (event) => {
    if (isQuitting) return;
    event.preventDefault();
    win.hide();
    if (!closeHintShown && Notification.isSupported()) {
      closeHintShown = true;
      writeSettings({ closeHintShown: true });
      try {
        new Notification({
          title: 'Philia Tracker masih berjalan',
          body: 'Tracking tetap aktif di background. Buka lewat ikon tray untuk keluar total.',
        }).show();
      } catch {
        // abaikan
      }
    }
  });

  win.on('closed', () => {
    if (mainWindow === win) mainWindow = null;
  });

  await win.loadURL(`http://127.0.0.1:${APP_PORT}`);
  return win;
}

function buildTrayMenu(agentOk) {
  return Menu.buildFromTemplate([
    { label: 'Buka Philia Tracker', click: () => void openMainWindow() },
    { type: 'separator' },
    {
      label: agentOk ? 'Agent tracking: aktif' : 'Agent tracking: mati',
      enabled: false,
    },
    {
      label: 'Nyalakan ulang agent',
      click: async () => {
        stopTrackerAgent();
        await new Promise((r) => setTimeout(r, 500));
        await ensureTrackerAgent();
        await refreshTray();
      },
    },
    { type: 'separator' },
    {
      label: 'Mulai otomatis saat login',
      type: 'checkbox',
      checked: isAutostartEnabled(),
      click: (item) => {
        writeSettings({ autoStart: item.checked });
        applyAutostart(item.checked);
      },
    },
    {
      label: 'Buka folder data agent',
      click: () => {
        const dir = path.join(app.getPath('userData'), 'companion-data');
        fs.mkdirSync(dir, { recursive: true });
        void shell.openPath(dir);
      },
    },
    { type: 'separator' },
    {
      label: 'Keluar',
      click: () => {
        isQuitting = true;
        app.quit();
      },
    },
  ]);
}

let lastAgentOk = false;

async function refreshTray() {
  if (!tray) return;
  lastAgentOk = await pingAgent();
  tray.setToolTip(
    lastAgentOk ? 'Philia Tracker — agent aktif' : 'Philia Tracker — agent mati'
  );
  tray.setContextMenu(buildTrayMenu(lastAgentOk));
}

function createTray() {
  if (tray) return;
  tray = new Tray(resolveTrayIcon());
  tray.setToolTip('Philia Tracker');
  tray.setContextMenu(buildTrayMenu(false));
  tray.on('double-click', () => void openMainWindow());
  void refreshTray();
}

// Jaga agent tetap hidup selama app berjalan.
function startAgentMonitor() {
  if (agentMonitor) clearInterval(agentMonitor);
  agentMonitor = setInterval(async () => {
    if (!(await pingAgent())) {
      await ensureTrackerAgent();
    }
    await refreshTray();
  }, 60_000);
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    const windows = BrowserWindow.getAllWindows();
    if (windows[0]) {
      if (windows[0].isMinimized()) windows[0].restore();
      windows[0].focus();
    }
  });

  app.whenReady().then(async () => {
    try {
      await startStaticServer();
    } catch (err) {
      dialog.showErrorBox(
        'Philia Tracker',
        `Gagal menyiapkan aplikasi: ${err instanceof Error ? err.message : err}`
      );
      app.quit();
      return;
    }

    const suwayomiReady = await ensureSuwayomi();
    void ensureTrackerAgent();
    if (!suwayomiReady) {
      dialog.showMessageBox({
        type: 'warning',
        title: 'Suwayomi belum siap',
        message:
          'Host extension (Suwayomi) belum berjalan. Tab Browse → Extension akan offline sampai Suwayomi dipasang.',
        detail:
          'Aplikasi tetap bisa dipakai untuk mencatat sesi, stats, dan leaderboard. Panduan pasang ada di tab Browse → Extension → Panduan.',
        buttons: ['Lanjut'],
      });
    }

    await createWindow();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) void createWindow();
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });

  app.on('before-quit', () => {
    stopSuwayomi();
    stopTrackerAgent();
    if (staticServer) staticServer.close();
  });
}
