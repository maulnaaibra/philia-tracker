const { app, BrowserWindow, dialog, shell } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const http = require('node:http');
const net = require('node:net');
const { spawn } = require('node:child_process');

const APP_PORT = 5180;
const SUWAYOMI_PORT = 4567;
const TRACKER_PORT = 41937;

const distDir = path.join(__dirname, '..', 'dist');
const isDev = !app.isPackaged;

let suwayomiProcess = null;
let trackerProcess = null;
let staticServer = null;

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

async function createWindow() {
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

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/i.test(url)) {
      void shell.openExternal(url);
      return { action: 'deny' };
    }
    return { action: 'allow' };
  });

  await win.loadURL(`http://127.0.0.1:${APP_PORT}`);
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
