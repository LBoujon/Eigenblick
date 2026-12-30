const { app, BrowserWindow, dialog, ipcMain, nativeImage, shell } = require('electron');
const fs = require('fs');
const path = require('path');

app.setName('Eigenblick');
if (process.platform === 'linux') {
  app.commandLine.appendSwitch('disable-features', 'Vulkan,DefaultANGLEVulkan,VulkanFromANGLE');
  const isWsl = Boolean(process.env.WSL_DISTRO_NAME);
  if (process.env.EIGENBLICK_SW_GL === '1') {
    app.commandLine.appendSwitch('ozone-platform-hint', 'auto');
    app.commandLine.appendSwitch('disable-gpu-sandbox');
    app.commandLine.appendSwitch('use-gl', 'angle');
    app.commandLine.appendSwitch('use-angle', 'swiftshader');
    app.commandLine.appendSwitch('enable-unsafe-swiftshader');
  } else if (isWsl) {
    // Let WSLg use its native Wayland/Mesa GPU driver without forcing --use-angle=gl
    app.commandLine.appendSwitch('ozone-platform-hint', 'auto');
    app.commandLine.appendSwitch('disable-gpu-sandbox');
    app.commandLine.appendSwitch('enable-webgl');
    app.commandLine.appendSwitch('ignore-gpu-blocklist');
  } else {
    app.commandLine.appendSwitch('use-angle', 'gl');
  }
  if (typeof app.setDesktopName === 'function') {
    app.setDesktopName('eigenblick.desktop');
  }
}

function getAppIcon() {
  const candidates = [
    path.join(__dirname, '..', 'build', 'icon.png'),
    path.join(__dirname, '..', 'build', 'icon.ico'),
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) {
      const img = nativeImage.createFromPath(p);
      if (!img.isEmpty()) return img;
    }
  }
  return undefined;
}

function getStateFilePath() {
  return path.join(app.getPath('userData'), 'window-state.json');
}

function loadWindowState() {
  try {
    const raw = fs.readFileSync(getStateFilePath(), 'utf8');
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      return {
        width: Number.isFinite(parsed.width) && parsed.width >= 960 ? parsed.width : 1440,
        height: Number.isFinite(parsed.height) && parsed.height >= 640 ? parsed.height : 880,
        x: Number.isFinite(parsed.x) ? parsed.x : undefined,
        y: Number.isFinite(parsed.y) ? parsed.y : undefined,
        maximized: Boolean(parsed.maximized),
      };
    }
  } catch {
    // First launch
  }
  return { width: 1440, height: 880, maximized: false };
}

function saveWindowState(win) {
  if (!win || win.isDestroyed()) return;
  try {
    const isMax = win.isMaximized();
    const bounds = !isMax ? win.getBounds() : win.__normalBounds || win.getBounds();
    fs.writeFileSync(
      getStateFilePath(),
      JSON.stringify({ width: bounds.width, height: bounds.height, x: bounds.x, y: bounds.y, maximized: isMax }, null, 2),
      'utf8'
    );
  } catch {
    // Ignore write errors
  }
}

let mainWindow = null;
let closeGuardEnabled = false;
let forceClosing = false;

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    const win = mainWindow && !mainWindow.isDestroyed() ? mainWindow : BrowserWindow.getAllWindows()[0];
    if (win) {
      if (win.isMinimized()) win.restore();
      if (!win.isVisible()) win.show();
      win.focus();
    } else if (app.isReady()) {
      createWindow();
    }
  });
}

function getExamplesDir() {
  const candidates = [
    process.resourcesPath ? path.join(process.resourcesPath, 'examples') : null,
    path.join(__dirname, '..', 'examples'),
  ];
  for (const p of candidates) {
    if (p && fs.existsSync(p)) return p;
  }
  return undefined;
}

ipcMain.handle('eigenblick:open-file-dialog', async (e) => {
  const win = BrowserWindow.fromWebContents(e.sender);
  if (!win || win.isDestroyed()) return null;
  const defaultPath = getExamplesDir();
  const res = await dialog.showOpenDialog(win, {
    title: 'Eigenblick',
    defaultPath,
    properties: ['openFile'],
    filters: [
      {
        name: 'Quantum Chemistry Files',
        extensions: ['log', 'out', 'xyz', 'cube', 'cub', 'fchk', 'fch', 'molden', 'g16', 'g09', 'mol', 'sdf', 'pdb', 'ent', 'cif', 'png'],
      },
      { name: 'All Files', extensions: ['*'] },
    ],
  });
  if (res.canceled || res.filePaths.length === 0) return null;
  const filePath = res.filePaths[0];
  try {
    const content = fs.readFileSync(filePath, 'utf8');
    return { name: path.basename(filePath), content };
  } catch (err) {
    dialog.showErrorBox('Error', String(err));
    return null;
  }
});

ipcMain.on('eigenblick:set-close-guard', (_e, payload) => {
  closeGuardEnabled = typeof payload === 'boolean' ? payload : Boolean(payload && payload.dirty);
});

ipcMain.on('eigenblick:confirm-close', (e) => {
  const win = BrowserWindow.fromWebContents(e.sender);
  forceClosing = true;
  closeGuardEnabled = false;
  if (win && !win.isDestroyed()) {
    saveWindowState(win);
    win.destroy();
  }
});

ipcMain.handle('eigenblick:save-and-close', (e, payload) => {
  const win = BrowserWindow.fromWebContents(e.sender);
  if (!win || win.isDestroyed()) return false;
  const fileName = payload && typeof payload.fileName === 'string' ? payload.fileName : 'eigenblick.xyz';
  const xyz = payload && typeof payload.xyz === 'string' ? payload.xyz : '';
  const savePath = dialog.showSaveDialogSync(win, {
    title: 'Eigenblick — XYZ',
    defaultPath: fileName,
    filters: [{ name: 'XYZ Geometry', extensions: ['xyz'] }],
  });
  if (!savePath) return false;
  try {
    fs.writeFileSync(savePath, xyz, 'utf8');
  } catch (err) {
    dialog.showErrorBox('Error', String(err));
    return false;
  }
  forceClosing = true;
  closeGuardEnabled = false;
  saveWindowState(win);
  win.destroy();
  return true;
});

function getWindowStatePayload(win) {
  if (!win || win.isDestroyed()) return null;
  const [width, height] = win.getSize();
  return {
    width,
    height,
    maximized: win.isMaximized(),
    fullScreen: win.isFullScreen(),
    alwaysOnTop: win.isAlwaysOnTop(),
  };
}

ipcMain.handle('eigenblick:get-window-state', (e) => {
  const win = BrowserWindow.fromWebContents(e.sender);
  return getWindowStatePayload(win);
});

ipcMain.handle('eigenblick:set-window-size', (e, width, height) => {
  const win = BrowserWindow.fromWebContents(e.sender);
  if (!win || win.isDestroyed()) return null;
  const safeW = Math.max(960, Math.min(3840, Math.round(Number(width) || 1440)));
  const safeH = Math.max(640, Math.min(2400, Math.round(Number(height) || 880)));
  if (win.isFullScreen()) win.setFullScreen(false);
  if (win.isMaximized()) win.unmaximize();
  win.setSize(safeW, safeH, true);
  win.center();
  return getWindowStatePayload(win);
});

ipcMain.handle('eigenblick:set-window-mode', (e, mode) => {
  const win = BrowserWindow.fromWebContents(e.sender);
  if (!win || win.isDestroyed()) return null;
  if (mode === 'fullscreen') {
    win.setFullScreen(true);
  } else if (mode === 'maximized') {
    if (win.isFullScreen()) win.setFullScreen(false);
    win.maximize();
  } else {
    if (win.isFullScreen()) win.setFullScreen(false);
    if (win.isMaximized()) win.unmaximize();
  }
  return getWindowStatePayload(win);
});

ipcMain.handle('eigenblick:set-always-on-top', (e, flag) => {
  const win = BrowserWindow.fromWebContents(e.sender);
  if (!win || win.isDestroyed()) return null;
  win.setAlwaysOnTop(Boolean(flag));
  return getWindowStatePayload(win);
});

function createWindow() {
  const saved = loadWindowState();
  const win = new BrowserWindow({
    width: saved.width,
    height: saved.height,
    ...(saved.x !== undefined && saved.y !== undefined ? { x: saved.x, y: saved.y } : {}),
    minWidth: 960,
    minHeight: 620,
    title: 'Eigenblick — Molecular visualization at a glance',
    backgroundColor: '#12151e',
    autoHideMenuBar: true,
    show: false,
    icon: getAppIcon(),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow = win;
  if (saved.maximized) win.maximize();

  win.once('ready-to-show', () => win.show());
  const showFallbackTimer = setTimeout(() => {
    if (!win.isDestroyed() && !win.isVisible()) win.show();
  }, 4000);
  win.on('closed', () => {
    clearTimeout(showFallbackTimer);
    if (mainWindow === win) mainWindow = null;
  });
  win.on('unresponsive', () => {
    console.warn('[Eigenblick] Renderer became unresponsive.');
  });
  win.webContents.on('render-process-gone', (_e, details) => {
    console.error('[Eigenblick] Renderer process gone:', details);
  });
  win.on('resize', () => {
    if (!win.isMaximized()) win.__normalBounds = win.getBounds();
  });
  win.on('move', () => {
    if (!win.isMaximized()) win.__normalBounds = win.getBounds();
  });
  win.on('close', (e) => {
    if (closeGuardEnabled && !forceClosing) {
      e.preventDefault();
      win.webContents.send('eigenblick:close-requested');
      return;
    }
    saveWindowState(win);
  });

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });

  const devUrl = process.env.EIGENBLICK_DEV_URL;
  if (devUrl) {
    win.webContents.once('did-fail-load', (_event, errorCode, errorDescription) => {
      console.error(`[Eigenblick] Failed to load dev URL ${devUrl} (${errorCode}: ${errorDescription}). Make sure 'npm run dev' is running, or use 'npm run desktop'.`);
      const distIndex = path.join(__dirname, '..', 'dist', 'index.html');
      if (fs.existsSync(distIndex)) {
        win.loadFile(distIndex);
      } else {
        win.show();
      }
    });
    win.loadURL(devUrl);
  } else {
    win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }
}

if (gotSingleInstanceLock) {
  app.whenReady().then(() => {
  try {
    app.setAsDefaultProtocolClient('eigenblick');
  } catch { /* ignore in unpackaged dev */ }
    createWindow();
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });
}

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
