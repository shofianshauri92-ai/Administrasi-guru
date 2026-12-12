const { app, BrowserWindow, dialog, ipcMain, protocol } = require('electron');
const fs = require('node:fs');
const path = require('node:path');

const DIST_DIR = path.resolve(__dirname, '../dist');
const ICON_PATH = path.resolve(__dirname, '../public/pwa-512x512.png');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.webp': 'image/webp',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
};

app.setName('Sistem Administrasi Guru');

// Register a privileged secure custom scheme so Web Crypto (PBKDF2) and IndexedDB persist cleanly offline.
protocol.registerSchemesAsPrivileged([
  {
    scheme: 'app',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      allowServiceWorkers: true,
    },
  },
]);

function resolveDistFile(requestUrl) {
  const parsed = new URL(requestUrl);
  let pathname = decodeURIComponent(parsed.pathname || '/');
  if (pathname === '/' || pathname === '') {
    pathname = '/index.html';
  }
  const relativePath = pathname.replace(/^\/+/, '');
  const candidate = path.resolve(DIST_DIR, relativePath);

  if (
    (candidate === DIST_DIR || candidate.startsWith(DIST_DIR + path.sep)) &&
    fs.existsSync(candidate) &&
    fs.statSync(candidate).isFile()
  ) {
    return candidate;
  }

  return path.join(DIST_DIR, 'index.html');
}

let mainWindow = null;

function createMainWindow() {
  mainWindow = new BrowserWindow({
    title: 'Sistem Administrasi Guru',
    width: 1280,
    height: 820,
    minWidth: 360,
    minHeight: 640,
    backgroundColor: '#0F2744',
    autoHideMenuBar: true,
    icon: fs.existsSync(ICON_PATH) ? ICON_PATH : undefined,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  mainWindow.loadURL('app://sistem-administrasi-guru/');

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  });

  app.whenReady().then(() => {
    protocol.handle('app', async (request) => {
      try {
        const filePath = resolveDistFile(request.url);
        const data = await fs.promises.readFile(filePath);
        const ext = path.extname(filePath).toLowerCase();
        return new Response(data, {
          status: 200,
          headers: {
            'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
          },
        });
      } catch {
        return new Response('Not Found', { status: 404 });
      }
    });

    ipcMain.handle('sag:save-file', async (_event, payload) => {
      try {
        const rawName = typeof payload?.filename === 'string' ? payload.filename : 'dokumen';
        const base64 = typeof payload?.base64 === 'string' ? payload.base64 : '';
        if (base64.length > 50 * 1024 * 1024) {
          return { ok: false, error: 'Ukuran berkas melebihi batas maksimum.' };
        }
        const safeName =
          path
            .basename(rawName)
            .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_')
            .trim() || 'dokumen';
        const ext = path.extname(safeName).replace(/^\./, '').toLowerCase();
        const filterMap = {
          xlsx: [{ name: 'Excel Workbook (*.xlsx)', extensions: ['xlsx'] }],
          csv: [{ name: 'CSV (*.csv)', extensions: ['csv'] }],
          pdf: [{ name: 'Dokumen PDF (*.pdf)', extensions: ['pdf'] }],
          json: [{ name: 'Cadangan JSON (*.json)', extensions: ['json'] }],
          docx: [{ name: 'Dokumen Word (*.docx)', extensions: ['docx'] }],
          doc: [{ name: 'Dokumen Word (*.doc)', extensions: ['doc'] }],
          md: [{ name: 'Markdown (*.md)', extensions: ['md'] }],
          zip: [{ name: 'Arsip ZIP (*.zip)', extensions: ['zip'] }],
        };
        const { canceled, filePath } = await dialog.showSaveDialog(mainWindow || undefined, {
          title: 'Simpan Berkas',
          defaultPath: path.join(app.getPath('downloads'), safeName),
          filters: [...(filterMap[ext] || []), { name: 'Semua Berkas', extensions: ['*'] }],
        });
        if (canceled || !filePath) {
          return { ok: false, canceled: true };
        }
        await fs.promises.writeFile(filePath, Buffer.from(base64, 'base64'));
        return { ok: true, location: filePath };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'Gagal menyimpan berkas.',
        };
      }
    });

    createMainWindow();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        createMainWindow();
      }
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });
}
