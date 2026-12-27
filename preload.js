const { contextBridge, ipcRenderer } = require('electron');

const on = (channel, callback) => {
  const listener = (_event, ...args) => callback(...args);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
};

contextBridge.exposeInMainWorld('omniDeck', {
  // Platform & runtime info
  platform: process.platform,
  getWindowInfo: () => ipcRenderer.invoke('window:get-info'),
  getUserAgent: () => ipcRenderer.invoke('system:get-user-agent'),
  getMobileUserAgent: () => ipcRenderer.invoke('system:get-mobile-user-agent'),
  onFullscreenChanged: (cb) => on('window:fullscreen-changed', cb),
  onDeepLink: (cb) => on('app:deep-link', cb),

  // Session & partition management
  clearPartition: (partition) => ipcRenderer.invoke('session:clear-partition', partition),
  clearCacheOnly: (partition) => ipcRenderer.invoke('session:clear-cache-only', partition),
  getPartitionCookies: (partition) => ipcRenderer.invoke('session:get-partition-cookies', partition),
  removeCookie: (partition, url, name) => ipcRenderer.invoke('session:remove-cookie', partition, url, name),
  openExternal: (url) => ipcRenderer.invoke('app:open-external', url),

  // Developer Power Tools: Custom Headers, Network Throttling, WebStorage, Thumbnails
  getPartitionHeaders: (partition) => ipcRenderer.invoke('headers:get', partition),
  setPartitionHeaders: (partition, list) => ipcRenderer.invoke('headers:set', partition, list),
  getNetworkPresets: () => ipcRenderer.invoke('network:presets'),
  setNetworkProfile: (wcId, profileKey) => ipcRenderer.invoke('network:set-profile', wcId, profileKey),
  dumpStorage: (wcId) => ipcRenderer.invoke('storage:dump', wcId),
  removeStorageKey: (wcId, kind, key) => ipcRenderer.invoke('storage:remove-key', wcId, kind, key),
  clearStorage: (wcId, kind) => ipcRenderer.invoke('storage:clear', wcId, kind),
  captureThumbnail: (wcId) => ipcRenderer.invoke('tab:capture-thumbnail', wcId),

  // Real TLS certificate inspection, extensions, search suggestions & dynamic menu
  getCertificateInfo: (url) => ipcRenderer.invoke('security:get-cert-info', url),
  loadExtension: () => ipcRenderer.invoke('extensions:load-unpacked'),
  listExtensions: () => ipcRenderer.invoke('extensions:list'),
  removeExtension: (id) => ipcRenderer.invoke('extensions:remove', id),
  getSearchSuggestions: (query) => ipcRenderer.invoke('search:suggestions', query),
  updateOpenTabsMenu: (tabs) => ipcRenderer.invoke('menu:update-tabs', tabs),

  // Downloads
  listDownloads: () => ipcRenderer.invoke('downloads:list'),
  cancelDownload: (id) => ipcRenderer.invoke('downloads:cancel', id),
  openDownload: (id) => ipcRenderer.invoke('downloads:open', id),
  showDownloadInFolder: (id) => ipcRenderer.invoke('downloads:show', id),
  clearDownloads: () => ipcRenderer.invoke('downloads:clear'),
  onDownloadUpdated: (cb) => on('downloads:updated', cb),

  // Theme sync
  setThemeSource: (source) => ipcRenderer.invoke('theme:set-source', source),
  getThemeInfo: () => ipcRenderer.invoke('theme:get-info'),
  onSystemThemeChanged: (cb) => on('system:theme-changed', cb),

  // Auto-Updater
  checkForUpdates: () => ipcRenderer.invoke('updater:check-for-updates'),
  restartAndInstallUpdate: () => ipcRenderer.invoke('updater:restart-and-install'),
  getAppVersion: () => ipcRenderer.invoke('updater:get-app-version'),
  onUpdaterStatus: (cb) => on('updater:status', cb),
  onUpdaterProgress: (cb) => on('updater:progress', cb),

  // Authoritative keyboard & menu shortcut listeners
  onCommandPalette: (cb) => on('shortcut:command-palette', cb),
  onSwitchPilot: (cb) => on('shortcut:switch-pilot', cb),
  onFindInPage: (cb) => on('shortcut:find-in-page', cb),
  onNewTab: (cb) => on('shortcut:new-tab', cb),
  onNewEphemeralTab: (cb) => on('shortcut:new-ephemeral-tab', cb),
  onCloseTab: (cb) => on('shortcut:close-tab', cb),
  onReloadTab: (cb) => on('shortcut:reload-tab', cb),
  onFocusUrl: (cb) => on('shortcut:focus-url', cb),
  onGoBack: (cb) => on('shortcut:go-back', cb),
  onGoForward: (cb) => on('shortcut:go-forward', cb),
  onZoom: (cb) => on('shortcut:zoom', cb),
  onSwitchTab: (cb) => on('shortcut:switch-tab', cb),
  onNavigateTab: (cb) => on('shortcut:navigate-tab', cb),
  onToggleSplit: (cb) => on('shortcut:toggle-split', cb),
  onToggleSidebar: (cb) => on('shortcut:toggle-sidebar', cb),
  onTogglePhone: (cb) => on('shortcut:toggle-phone', cb),
  onToggleTheme: (cb) => on('shortcut:toggle-theme', cb),
  onToggleTabOverview: (cb) => on('shortcut:toggle-tab-overview', cb),
  onGoHome: (cb) => on('shortcut:go-home', cb),
  onBookmarkTab: (cb) => on('shortcut:bookmark-tab', cb),
  onToggleBookmarks: (cb) => on('shortcut:toggle-bookmarks', cb),
  onToggleHistory: (cb) => on('shortcut:toggle-history', cb),
  onToggleDownloads: (cb) => on('shortcut:toggle-downloads', cb),
  onInspectTab: (cb) => on('shortcut:inspect-tab', cb),
  onInspectCookies: (cb) => on('shortcut:inspect-cookies', cb),
  onOpenUrlTab: (cb) => on('shortcut:open-url-tab', cb)
});
