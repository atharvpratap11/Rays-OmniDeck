const {
  app,
  BrowserWindow,
  ipcMain,
  session,
  shell,
  Menu,
  nativeTheme,
  clipboard,
  webContents
} = require('electron');
const path = require('path');
const { autoUpdater } = require('electron-updater');

const {
  INDEX_HTML_PATH,
  getModernChromeUserAgent,
  getMobileUserAgent,
  isAllowedMainWindowUrl,
  isAllowedGuestUrl,
  isSafeExternalUrl,
  isAllowedPartition,
  isLocalhostUrl,
  isTrustedIpcSender,
  configureSessionPermissions,
  inspectTlsCertificate
} = require('./src/main/security');
const { handleShortcutInput, buildAppMenu } = require('./src/main/shortcuts');
const {
  readExtensionsConfig,
  registerSession,
  reloadAllInstalledOnStartup,
  loadUnpackedExtension,
  removeExtension
} = require('./src/main/extensions');
const {
  attachDownloadManager,
  listDownloads,
  cancelDownload,
  openDownload,
  showDownloadInFolder,
  clearCompletedDownloads
} = require('./src/main/downloads');
const { parseDeepLink, extractDeepLinkFromArgv } = require('./src/main/deeplink');
const {
  attachHeaderInjector,
  setPartitionHeaders,
  getPartitionHeaders
} = require('./src/main/headers');
const { NETWORK_PRESETS, applyNetworkProfile } = require('./src/main/network');

let mainWindow = null;
let currentOpenTabs = [];
let menuRebuildTimer = null;
let pendingDeepLink = extractDeepLinkFromArgv(process.argv);

// Register omnideck:// custom protocol handler for CLI & workspace deep links
try {
  if (process.defaultApp && process.argv.length >= 2) {
    app.setAsDefaultProtocolClient('omnideck', process.execPath, [path.resolve(process.argv[1])]);
  } else {
    app.setAsDefaultProtocolClient('omnideck');
  }
} catch (_err) {}

// Single instance lock so omnideck:// links focus the running window
const gotLock = app.requestSingleInstanceLock();
if (!gotLock && process.env.TEST_MODE !== 'true') {
  app.quit();
} else {
  app.on('second-instance', (_event, argv) => {
    const link = extractDeepLinkFromArgv(argv);
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
      if (link) mainWindow.webContents.send('app:deep-link', link);
    } else if (link) {
      pendingDeepLink = link;
    }
  });
}

// macOS open-url event for omnideck:// deep links
app.on('open-url', (event, rawUrl) => {
  event.preventDefault();
  const link = parseDeepLink(rawUrl);
  if (!link) return;
  if (mainWindow && !mainWindow.isDestroyed() && mainWindow.webContents) {
    mainWindow.webContents.send('app:deep-link', link);
  } else {
    pendingDeepLink = link;
  }
});

nativeTheme.themeSource = 'system';

// Hardware-accelerated compositing without an arbitrary V8 heap cap that OOMs DevTools/Next.js
app.commandLine.appendSwitch('enable-gpu-rasterization');
app.commandLine.appendSwitch('enable-zero-copy');
app.commandLine.appendSwitch('ignore-gpu-blocklist');

app.userAgentFallback = getModernChromeUserAgent();

function getMainWindow() {
  return mainWindow;
}

function scheduleMenuRebuild() {
  if (menuRebuildTimer) clearTimeout(menuRebuildTimer);
  menuRebuildTimer = setTimeout(() => {
    menuRebuildTimer = null;
    buildAppMenu(currentOpenTabs, getMainWindow);
  }, 80);
}

/**
 * Registers an IPC handler restricted strictly to the trusted shell index.html frame.
 */
function handleTrustedIpc(channel, handler) {
  ipcMain.handle(channel, async (event, ...args) => {
    if (!isTrustedIpcSender(event, mainWindow)) {
      console.warn(`[Security Guard] Blocked untrusted IPC call on "${channel}"`);
      throw new Error('Unauthorized IPC sender');
    }
    return handler(event, ...args);
  });
}

function getGuestWebContents(wcId) {
  const id = Number(wcId);
  if (!Number.isInteger(id) || id <= 0) return null;
  const wc = webContents.fromId(id);
  if (!wc || wc.isDestroyed() || wc.getType() !== 'webview') return null;
  return wc;
}

function buildGuestContextMenu(contents, params) {
  const isMac = process.platform === 'darwin';
  const items = [];

  if (params.linkURL && isSafeExternalUrl(params.linkURL)) {
    items.push(
      {
        label: 'Open Link in Pilot Workspace',
        click: () => mainWindow?.webContents.send('shortcut:open-url-tab', { url: params.linkURL, mode: 'pilot' })
      },
      {
        label: 'Open Link in Same Workspace',
        click: () => mainWindow?.webContents.send('shortcut:open-url-tab', { url: params.linkURL, isolate: false })
      },
      {
        label: 'Open Link in Temporary Tab',
        click: () => mainWindow?.webContents.send('shortcut:open-url-tab', { url: params.linkURL, mode: 'ephemeral' })
      },
      {
        label: 'Copy Link Address',
        click: () => clipboard.writeText(params.linkURL)
      },
      { type: 'separator' }
    );
  }

  if (params.selectionText) {
    items.push({ role: 'copy' }, { type: 'separator' });
  }

  if (params.isEditable) {
    items.push(
      { role: 'undo' },
      { role: 'redo' },
      { type: 'separator' },
      { role: 'cut' },
      { role: 'copy' },
      { role: 'paste' },
      { role: 'selectAll' },
      { type: 'separator' }
    );
  }

  const canBack = contents.navigationHistory?.canGoBack?.() ?? contents.canGoBack?.() ?? false;
  const canFwd = contents.navigationHistory?.canGoForward?.() ?? contents.canGoForward?.() ?? false;

  items.push(
    {
      label: 'Back',
      enabled: canBack,
      accelerator: isMac ? 'Cmd+[' : 'Alt+Left',
      click: () => contents.navigationHistory?.goBack?.() ?? contents.goBack?.()
    },
    {
      label: 'Forward',
      enabled: canFwd,
      accelerator: isMac ? 'Cmd+]' : 'Alt+Right',
      click: () => contents.navigationHistory?.goForward?.() ?? contents.goForward?.()
    },
    {
      label: 'Reload',
      accelerator: 'CmdOrCtrl+R',
      click: () => contents.reload()
    },
    {
      label: 'Hard Reload (Ignore Cache)',
      click: () => contents.reloadIgnoringCache()
    },
    { type: 'separator' },
    {
      label: 'Inspect Element',
      click: () => contents.inspectElement(params.x, params.y)
    }
  );

  Menu.buildFromTemplate(items).popup({ window: mainWindow });
}

function getTitleBarOverlay() {
  if (process.platform !== 'win32') return false;
  const dark = nativeTheme.shouldUseDarkColors;
  return {
    color: dark ? '#0a0908' : '#f6f6f5',
    symbolColor: dark ? '#cbb79d' : '#5c5243',
    height: 44
  };
}

function createWindow() {
  const isMac = process.platform === 'darwin';
  const isWin = process.platform === 'win32';

  mainWindow = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 540,
    minHeight: 540,
    show: false,
    title: 'Rays OmniDeck',
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#0a0908' : '#f6f6f5',
    icon: path.join(__dirname, 'assets', isMac ? 'icon.icns' : (isWin ? 'icon.ico' : 'icon.png')),
    titleBarStyle: isMac ? 'hiddenInset' : 'hidden',
    titleBarOverlay: getTitleBarOverlay(),
    autoHideMenuBar: true,
    trafficLightPosition: isMac ? { x: 14, y: 15 } : undefined,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      webviewTag: true,
      preload: path.join(__dirname, 'preload.js'),
      spellcheck: true,
      webSecurity: true,
      sandbox: true,
      safeDialogs: true,
      backgroundThrottling: true
    }
  });

  mainWindow.once('ready-to-show', () => {
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.show();
  });

  mainWindow.loadFile(INDEX_HTML_PATH);

  mainWindow.webContents.on('before-input-event', (event, input) => {
    handleShortcutInput(input, event, mainWindow);
  });

  // Harden every attached guest <webview>
  mainWindow.webContents.on('will-attach-webview', (event, webPreferences, params) => {
    webPreferences.nodeIntegration = false;
    webPreferences.nodeIntegrationInSubFrames = false;
    webPreferences.contextIsolation = true;
    webPreferences.webSecurity = true;
    webPreferences.sandbox = true;
    webPreferences.allowRunningInsecureContent = false;
    webPreferences.experimentalFeatures = false;
    webPreferences.backgroundThrottling = true;
    delete webPreferences.preload;
    delete webPreferences.enableBlinkFeatures;

    if (!isAllowedPartition(params.partition)) {
      event.preventDefault();
      console.warn(`[Security Guard] Blocked invalid webview partition: ${params.partition}`);
      return;
    }

    if (params.src && !isAllowedGuestUrl(params.src)) {
      event.preventDefault();
      console.warn(`[Security Guard] Blocked unauthorized webview src: ${params.src}`);
      return;
    }

    // Attach header injector proactively before the guest sends its very first request
    const sess = session.fromPartition(params.partition);
    attachHeaderInjector(sess, params.partition);
  });

  mainWindow.webContents.on('will-navigate', (event, navigationUrl) => {
    if (!isAllowedMainWindowUrl(navigationUrl)) {
      event.preventDefault();
      console.warn(`[Security Guard] Blocked main window navigation: ${navigationUrl}`);
    }
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (isSafeExternalUrl(url)) {
      shell.openExternal(url);
    } else {
      console.warn(`[Security Guard] Blocked external URL: ${url}`);
    }
    return { action: 'deny' };
  });

  configureSessionPermissions(session.defaultSession, getMainWindow, 'default');
  attachDownloadManager(session.defaultSession, getMainWindow);
  buildAppMenu(currentOpenTabs, getMainWindow);

  // Electron 35+ object event signature for console-message
  mainWindow.webContents.on('console-message', (details) => {
    if (process.env.TEST_MODE === 'true' || process.env.DEBUG === 'true') {
      const msg = typeof details === 'object' && details !== null ? details.message : String(details);
      const lvl = typeof details === 'object' && details !== null ? details.level : 'info';
      console.log(`[Renderer:${lvl}] ${msg}`);
    }
  });

  mainWindow.webContents.on('did-finish-load', () => {
    if (pendingDeepLink) {
      mainWindow.webContents.send('app:deep-link', pendingDeepLink);
      pendingDeepLink = null;
    }
    if (process.env.TEST_MODE === 'true') {
      console.log(`TEST_MODE: Loaded cleanly on Electron ${process.versions.electron} (Chromium ${process.versions.chrome})`);
      setTimeout(() => app.quit(), 800);
    }
  });

  mainWindow.on('enter-full-screen', () => {
    mainWindow?.webContents.send('window:fullscreen-changed', true);
  });

  mainWindow.on('leave-full-screen', () => {
    mainWindow?.webContents.send('window:fullscreen-changed', false);
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

// Harden guest webContents ONLY (never overwrite mainWindow handlers)
app.on('web-contents-created', (_event, contents) => {
  if (contents.getType() !== 'webview') return;

  const modernUA = getModernChromeUserAgent();
  contents.setUserAgent(modernUA);

  const sess = contents.session;
  if (sess && sess !== session.defaultSession) {
    sess.setUserAgent(modernUA);
    configureSessionPermissions(sess, getMainWindow, 'isolated');
    attachDownloadManager(sess, getMainWindow);
    registerSession(sess).catch(() => {});
  }

  contents.on('before-input-event', (e, input) => {
    handleShortcutInput(input, e, mainWindow);
  });

  contents.on('context-menu', (_e, params) => {
    buildGuestContextMenu(contents, params);
  });

  contents.on('will-navigate', (event, navigationUrl) => {
    if (!isAllowedGuestUrl(navigationUrl)) {
      event.preventDefault();
      console.warn(`[Security Guard] Blocked guest navigation: ${navigationUrl}`);
    }
  });

  contents.setWindowOpenHandler(({ url }) => {
    if (isSafeExternalUrl(url)) {
      mainWindow?.webContents.send('shortcut:open-url-tab', { url, isolate: false });
    }
    return { action: 'deny' };
  });
});

// Strict exact-hostname localhost dev TLS bypass
app.on('certificate-error', (event, _webContents, url, _error, _certificate, callback) => {
  if (isLocalhostUrl(url)) {
    event.preventDefault();
    callback(true);
  } else {
    callback(false);
  }
});

// ==========================================================================
// Trusted IPC Handlers
// ==========================================================================
handleTrustedIpc('session:clear-partition', async (_event, partition) => {
  if (!isAllowedPartition(partition)) {
    return { success: false, error: 'Invalid session partition' };
  }
  try {
    const sess = session.fromPartition(partition);
    await sess.clearStorageData({
      storages: ['cookies', 'localstorage', 'caches', 'indexdb', 'serviceworkers', 'cachestorage']
    });
    return { success: true, partition };
  } catch (err) {
    return { success: false, error: err.message };
  }
});

handleTrustedIpc('session:clear-cache-only', async (_event, partition) => {
  if (!isAllowedPartition(partition)) {
    return { success: false, error: 'Invalid session partition' };
  }
  try {
    const sess = session.fromPartition(partition);
    await sess.clearCache();
    return { success: true };
  } catch (err) {
    return { success: false, error: err.message };
  }
});

handleTrustedIpc('session:get-partition-cookies', async (_event, partition) => {
  if (!isAllowedPartition(partition)) return [];
  try {
    const sess = session.fromPartition(partition);
    const cookies = await sess.cookies.get({});
    return cookies.map((c) => ({
      name: c.name,
      domain: c.domain,
      path: c.path,
      secure: Boolean(c.secure),
      httpOnly: Boolean(c.httpOnly),
      sameSite: c.sameSite || 'unspecified',
      expirationDate: c.expirationDate || null
    }));
  } catch (err) {
    console.error(`Failed to read cookies for ${partition}:`, err.message);
    return [];
  }
});

handleTrustedIpc('session:remove-cookie', async (_event, partition, cookieUrl, name) => {
  if (!isAllowedPartition(partition) || !isSafeExternalUrl(cookieUrl) || typeof name !== 'string' || !name) {
    return { success: false, error: 'Invalid cookie parameters' };
  }
  try {
    const sess = session.fromPartition(partition);
    await sess.cookies.remove(cookieUrl, name);
    return { success: true };
  } catch (err) {
    return { success: false, error: err.message };
  }
});

// Custom HTTP Request Header Injection (per partition)
handleTrustedIpc('headers:get', (_event, partition) => getPartitionHeaders(partition));
handleTrustedIpc('headers:set', (_event, partition, list) => {
  if (!isAllowedPartition(partition)) return { success: false, error: 'Invalid partition' };
  const sess = session.fromPartition(partition);
  return setPartitionHeaders(partition, list, sess);
});

// Network Throttling Presets (per guest webContents)
handleTrustedIpc('network:presets', () => Object.entries(NETWORK_PRESETS).map(([key, v]) => ({ key, label: v.label })));
handleTrustedIpc('network:set-profile', async (_event, wcId, profileKey) => {
  const wc = getGuestWebContents(wcId);
  if (!wc) return { success: false, error: 'No active page loaded in this tab' };
  return applyNetworkProfile(wc, profileKey);
});

// Live WebStorage Inspector (localStorage / sessionStorage on active guest page)
handleTrustedIpc('storage:dump', async (_event, wcId) => {
  const wc = getGuestWebContents(wcId);
  if (!wc || !isSafeExternalUrl(wc.getURL())) {
    return { origin: '', local: [], session: [] };
  }
  try {
    return await wc.executeJavaScript(`(() => {
      const read = (store) => {
        const out = [];
        try {
          for (let i = 0; i < Math.min(store.length, 200); i++) {
            const k = store.key(i);
            const v = String(store.getItem(k) ?? '');
            out.push({ key: k, value: v.length > 500 ? v.slice(0, 500) + '…' : v });
          }
        } catch (_e) {}
        return out;
      };
      return { origin: location.origin, local: read(localStorage), session: read(sessionStorage) };
    })()`, true);
  } catch (err) {
    return { origin: '', local: [], session: [], error: err.message };
  }
});

handleTrustedIpc('storage:remove-key', async (_event, wcId, kind, key) => {
  const wc = getGuestWebContents(wcId);
  if (!wc || !isSafeExternalUrl(wc.getURL()) || !['local', 'session'].includes(kind) || typeof key !== 'string') {
    return { success: false };
  }
  try {
    await wc.executeJavaScript(`(${kind === 'local' ? 'localStorage' : 'sessionStorage'}).removeItem(${JSON.stringify(key)});`, true);
    return { success: true };
  } catch (_err) {
    return { success: false };
  }
});

handleTrustedIpc('storage:clear', async (_event, wcId, kind) => {
  const wc = getGuestWebContents(wcId);
  if (!wc || !isSafeExternalUrl(wc.getURL()) || !['local', 'session'].includes(kind)) {
    return { success: false };
  }
  try {
    await wc.executeJavaScript(`(${kind === 'local' ? 'localStorage' : 'sessionStorage'}).clear();`, true);
    return { success: true };
  } catch (_err) {
    return { success: false };
  }
});

handleTrustedIpc('app:open-external', async (_event, targetUrl) => {
  if (!isSafeExternalUrl(targetUrl)) return false;
  try {
    await shell.openExternal(targetUrl);
    return true;
  } catch (_err) {
    return false;
  }
});

handleTrustedIpc('theme:set-source', async (_event, source) => {
  if (['system', 'light', 'dark'].includes(source)) {
    nativeTheme.themeSource = source;
  }
  return {
    shouldUseDarkColors: nativeTheme.shouldUseDarkColors,
    themeSource: nativeTheme.themeSource
  };
});

handleTrustedIpc('theme:get-info', async () => ({
  shouldUseDarkColors: nativeTheme.shouldUseDarkColors,
  themeSource: nativeTheme.themeSource
}));

handleTrustedIpc('window:get-info', () => ({
  platform: process.platform,
  isFullScreen: mainWindow ? mainWindow.isFullScreen() : false,
  chromeVersion: process.versions.chrome,
  electronVersion: process.versions.electron
}));

handleTrustedIpc('system:get-user-agent', () => getModernChromeUserAgent());
handleTrustedIpc('system:get-mobile-user-agent', () => getMobileUserAgent());

handleTrustedIpc('menu:update-tabs', (_event, tabs) => {
  currentOpenTabs = Array.isArray(tabs) ? tabs.slice(0, 30) : [];
  scheduleMenuRebuild();
  return true;
});

handleTrustedIpc('security:get-cert-info', async (_event, targetUrl) => {
  if (typeof targetUrl !== 'string' || !targetUrl) {
    return { secure: false, status: 'No active URL' };
  }
  return inspectTlsCertificate(targetUrl);
});

handleTrustedIpc('search:suggestions', async (_event, query) => {
  if (typeof query !== 'string') return [];
  const trimmed = query.trim();
  if (!trimmed || trimmed.length > 200) return [];
  if (/^(https?:\/\/|localhost|127\.0\.0\.1)/i.test(trimmed)) return [];

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 1600);
  try {
    const url = `https://suggestqueries.google.com/complete/search?client=firefox&q=${encodeURIComponent(trimmed)}`;
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) return [];
    const data = await res.json();
    if (Array.isArray(data) && Array.isArray(data[1])) {
      return data[1].filter((x) => typeof x === 'string').slice(0, 6);
    }
  } catch (_e) {
    // Offline or aborted — degrade silently
  } finally {
    clearTimeout(timeout);
  }
  return [];
});

// Extensions IPC
handleTrustedIpc('extensions:list', async () => readExtensionsConfig());
handleTrustedIpc('extensions:load-unpacked', async () => loadUnpackedExtension(mainWindow));
handleTrustedIpc('extensions:remove', async (_event, extId) => removeExtension(extId));

// Downloads IPC
handleTrustedIpc('downloads:list', async () => listDownloads());
handleTrustedIpc('downloads:cancel', async (_event, id) => cancelDownload(id));
handleTrustedIpc('downloads:open', async (_event, id) => openDownload(id));
handleTrustedIpc('downloads:show', async (_event, id) => showDownloadInFolder(id));
handleTrustedIpc('downloads:clear', async () => clearCompletedDownloads());

// OS theme change broadcast
nativeTheme.on('updated', () => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    if (process.platform === 'win32') {
      try { mainWindow.setTitleBarOverlay(getTitleBarOverlay()); } catch (_e) {}
    }
    mainWindow.webContents.send('system:theme-changed', {
      shouldUseDarkColors: nativeTheme.shouldUseDarkColors,
      themeSource: nativeTheme.themeSource
    });
  }
});

// ==========================================================================
// Auto-Updater Integration (electron-updater -> GitHub Releases)
// ==========================================================================
const RELEASES_URL = 'https://github.com/atharvpratap11/Rays-OmniDeck/releases/latest';
const RELEASES_API_URL = 'https://api.github.com/repos/atharvpratap11/Rays-OmniDeck/releases/latest';

function isNewerSemver(latest, current) {
  const parse = (v) => String(v || '').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const a = parse(latest);
  const b = parse(current);
  for (let i = 0; i < 3; i++) {
    if ((a[i] || 0) > (b[i] || 0)) return true;
    if ((a[i] || 0) < (b[i] || 0)) return false;
  }
  return false;
}

async function checkPublicGitHubReleaseFallback() {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(RELEASES_API_URL, {
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': `Rays-OmniDeck/${APP_VERSION}` },
      signal: controller.signal
    });
    if (!res.ok) return null;
    const data = await res.json();
    const tag = String(data?.tag_name || '');
    if (tag && isNewerSemver(tag, APP_VERSION)) {
      return {
        version: tag.replace(/^v/i, ''),
        url: typeof data.html_url === 'string' && data.html_url.startsWith('https://github.com/') ? data.html_url : RELEASES_URL
      };
    }
    return { upToDate: true, version: APP_VERSION };
  } catch (_e) {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function initAutoUpdater() {
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;

  try {
    const feedConfig = {
      provider: 'github',
      owner: 'atharvpratap11',
      repo: 'Rays-OmniDeck'
    };
    if (process.env.GH_TOKEN) feedConfig.token = process.env.GH_TOKEN;
    autoUpdater.setFeedURL(feedConfig);
  } catch (feedErr) {
    console.warn('[AutoUpdater] setFeedURL notice:', feedErr.message);
  }

  autoUpdater.on('checking-for-update', () => mainWindow?.webContents.send('updater:status', { status: 'checking' }));
  autoUpdater.on('update-available', (info) => mainWindow?.webContents.send('updater:status', { status: 'available', version: info.version }));
  autoUpdater.on('update-not-available', (info) => mainWindow?.webContents.send('updater:status', { status: 'up-to-date', version: info?.version || APP_VERSION }));
  autoUpdater.on('download-progress', (p) => {
    mainWindow?.webContents.send('updater:progress', {
      percent: Math.round(p.percent),
      bytesPerSecond: p.bytesPerSecond,
      transferred: p.transferred,
      total: p.total
    });
  });
  autoUpdater.on('update-downloaded', (info) => mainWindow?.webContents.send('updater:status', { status: 'downloaded', version: info.version }));
  autoUpdater.on('error', async (err) => {
    const msg = String(err?.message || err || '');
    console.warn('[AutoUpdater] Error:', msg);
    const unsignedMac = /code signature|not signed|shipit|could not find a signed/i.test(msg);
    if (unsignedMac) {
      const gh = await checkPublicGitHubReleaseFallback();
      mainWindow?.webContents.send('updater:status', {
        status: 'error',
        error: msg,
        version: gh?.version,
        manualDownloadUrl: gh?.url || RELEASES_URL
      });
      return;
    }
    mainWindow?.webContents.send('updater:status', { status: 'error', error: msg });
  });
}

const APP_VERSION = (() => {
  try {
    return app.isPackaged ? app.getVersion() : require('./package.json').version;
  } catch (_e) {
    return app.getVersion();
  }
})();

handleTrustedIpc('updater:check-for-updates', async () => {
  if (!app.isPackaged && process.env.TEST_UPDATER !== 'true') {
    const gh = await checkPublicGitHubReleaseFallback();
    if (gh && !gh.upToDate) {
      mainWindow?.webContents.send('updater:status', {
        status: 'error',
        version: gh.version,
        manualDownloadUrl: gh.url
      });
      return { status: 'manual-update-available', version: gh.version, url: gh.url };
    }
    return { status: 'dev-mode', version: APP_VERSION };
  }
  try {
    const result = await autoUpdater.checkForUpdates();
    return { status: 'checking', updateInfo: result?.updateInfo };
  } catch (err) {
    const gh = await checkPublicGitHubReleaseFallback();
    if (gh && !gh.upToDate) {
      mainWindow?.webContents.send('updater:status', {
        status: 'error',
        error: err.message,
        version: gh.version,
        manualDownloadUrl: gh.url
      });
      return { status: 'manual-update-available', version: gh.version, url: gh.url };
    }
    return { status: 'error', error: err.message };
  }
});

handleTrustedIpc('updater:restart-and-install', () => autoUpdater.quitAndInstall());
handleTrustedIpc('updater:open-releases-page', () => shell.openExternal(RELEASES_URL));
handleTrustedIpc('updater:get-app-version', () => APP_VERSION);

// App lifecycle
app.whenReady().then(async () => {
  await reloadAllInstalledOnStartup();
  createWindow();
  initAutoUpdater();

  if (app.isPackaged || process.env.TEST_UPDATER === 'true') {
    setTimeout(() => {
      autoUpdater.checkForUpdates().catch((err) => {
        console.warn('[AutoUpdater] Initial check error:', err.message);
      });
    }, 3500);
  }
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});
