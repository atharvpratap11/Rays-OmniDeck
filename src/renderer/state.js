/* Rays OmniDeck — Application State, Roles, Presets & DOM Refs */

(function () {
  const { readStorage, validateHexColor } = window.OmniUtils;

  const DEFAULT_ROLE_CONFIGS = {
    Pilot: { color: '#a1a1aa', label: 'Pilot', desc: 'Main browser (logins, Gemini, Spotify, GitHub)' },
    RoleA: { color: '#6b9f8d', label: 'Role A', desc: 'Isolated workspace persona' },
    RoleB: { color: '#7c96b8', label: 'Role B', desc: 'Isolated workspace persona' },
    RoleC: { color: '#9e8fb2', label: 'Role C', desc: 'Isolated workspace persona' },
    RoleD: { color: '#c4947a', label: 'Role D', desc: 'Isolated workspace persona' }
  };

  function loadRoleConfigs() {
    const saved = readStorage('rays_roles', null);
    const merged = { ...DEFAULT_ROLE_CONFIGS };
    if (saved && typeof saved === 'object') {
      Object.entries(saved).forEach(([key, cfg]) => {
        if (!key || key === '__NEW_ROLE__' || !cfg || typeof cfg !== 'object') return;
        merged[key] = {
          color: validateHexColor(cfg.color, '#38bdf8'),
          label: String(cfg.label || key).slice(0, 32),
          desc: String(cfg.desc || '').slice(0, 120)
        };
      });
    }
    return merged;
  }

  const DEVICE_PRESETS = {
    'iphone-16-pro-max': { width: 430, height: 932 },
    'iphone-16': { width: 393, height: 852 },
    'iphone-13-mini': { width: 375, height: 812 },
    'iphone-se': { width: 375, height: 667 },
    'pixel-9': { width: 412, height: 915 },
    'samsung-s24-ultra': { width: 412, height: 915 },
    'samsung-s24': { width: 360, height: 780 },
    'samsung-fold-cover': { width: 344, height: 882 },
    'samsung-fold-inner': { width: 829, height: 700 },
    'ipad-pro-11-v': { width: 834, height: 1194 },
    'ipad-pro-11-h': { width: 1194, height: 834 },
    'ipad-mini-v': { width: 744, height: 1133 },
    'galaxy-tab-h': { width: 1280, height: 800 },
    'laptop-1280': { width: 1280, height: 720 }
  };

  const DEV_PORTS = [];

  const state = {
    tabs: [],
    activeTabId: null,
    splitSecondaryTabId: null,
    isSplitMode: false,
    splitRatio: 50,
    isPhoneMode: false,
    deviceWidth: 393,
    deviceHeight: 852,
    mobileUaEnabled: false,
    desktopUA: '',
    mobileUA: '',
    layout: readStorage('rays_layout', 'sidebar') === 'topstrip' ? 'topstrip' : 'sidebar',
    sidebarCollapsed: readStorage('rays_sidebar_collapsed', 'false') === 'true',
    autoSleepEnabled: readStorage('rays_auto_sleep', 'true') !== 'false',
    restoreSessionEnabled: readStorage('rays_restore_session', 'true') !== 'false',
    themeMode: readStorage('rays_theme_mode', 'auto'),
    activeDpTab: 'cookies',
    editingRoleKey: null,
    selectedModalColor: '#a1a1aa',
    pendingRoleSwitch: null,
    draggedTabId: null,
    downloads: new Map(),
    roles: loadRoleConfigs()
  };

  const dom = {
    sidebar: document.getElementById('sidebar'),
    layoutToggleBtn: document.getElementById('layout-toggle-btn'),
    sidebarCollapseBtn: document.getElementById('sidebar-collapse-btn'),
    sidebarExpandBtn: document.getElementById('sidebar-expand-btn'),
    addTabBtn: document.getElementById('add-tab-btn'),
    addEphemeralBtn: document.getElementById('add-ephemeral-btn'),
    pinnedList: document.getElementById('pinned-list'),
    pilotList: document.getElementById('pilot-list'),
    tabList: document.getElementById('tab-list'),
    isolatedEmpty: document.getElementById('isolated-empty'),
    webviewContainer: document.getElementById('webview-container'),

    dockOverviewBtn: document.getElementById('dock-overview-btn'),
    dockBookmarksBtn: document.getElementById('dock-bookmarks-btn'),
    dockHistoryBtn: document.getElementById('dock-history-btn'),
    dockCookiesBtn: document.getElementById('dock-cookies-btn'),
    dockExtensionsBtn: document.getElementById('dock-extensions-btn'),
    dockDevtoolsBtn: document.getElementById('dock-devtools-btn'),

    toolbar: document.getElementById('toolbar'),
    navBackBtn: document.getElementById('nav-back-btn'),
    navForwardBtn: document.getElementById('nav-forward-btn'),
    navReloadBtn: document.getElementById('nav-reload-btn'),
    reloadIcon: document.getElementById('reload-icon'),
    stopIcon: document.getElementById('stop-icon'),
    navHomeBtn: document.getElementById('nav-home-btn'),
    addressForm: document.getElementById('address-form'),
    addressInput: document.getElementById('address-input'),
    securityBadgeBtn: document.getElementById('security-badge-btn'),
    networkBadgeBtn: document.getElementById('network-badge-btn'),
    zoomBadgeBtn: document.getElementById('zoom-badge-btn'),
    bookmarkStarBtn: document.getElementById('bookmark-star-btn'),
    searchSuggestions: document.getElementById('search-suggestions-dropdown'),
    sslCertPopover: document.getElementById('ssl-cert-popover'),
    loadingBar: document.getElementById('loading-bar'),

    roleSelectWrapper: document.getElementById('role-select-wrapper'),
    roleSelectDot: document.getElementById('role-select-dot'),
    roleSelectLabel: document.getElementById('role-select-label'),
    isolationBadge: document.getElementById('isolation-mode-badge'),
    roleSelector: document.getElementById('role-selector'),
    editRoleBtn: document.getElementById('edit-role-btn'),

    commandPaletteBtn: document.getElementById('command-palette-btn'),
    splitViewBtn: document.getElementById('split-view-btn'),
    phoneModeBtn: document.getElementById('phone-mode-btn'),
    downloadsBtn: document.getElementById('downloads-btn'),
    downloadsBadgeDot: document.getElementById('downloads-badge-dot'),
    downloadsPopover: document.getElementById('downloads-popover'),
    downloadsList: document.getElementById('downloads-list'),
    clearDownloadsBtn: document.getElementById('clear-downloads-btn'),
    themeToggleBtn: document.getElementById('theme-toggle-btn'),
    themeSunIcon: document.getElementById('theme-sun-icon'),
    themeMoonIcon: document.getElementById('theme-moon-icon'),
    moreMenuBtn: document.getElementById('more-menu-btn'),
    moreMenuDropdown: document.getElementById('more-menu-dropdown'),
    updateBadgeDot: document.getElementById('update-badge-dot'),

    menuCommandPaletteBtn: document.getElementById('menu-command-palette-btn'),
    menuNewPilotBtn: document.getElementById('menu-new-pilot-btn'),
    menuFindBtn: document.getElementById('menu-find-btn'),
    menuTabOverviewBtn: document.getElementById('menu-tab-overview-btn'),
    menuNewEphemeralBtn: document.getElementById('menu-new-ephemeral-btn'),
    menuBookmarksBtn: document.getElementById('menu-bookmarks-btn'),
    menuHistoryBtn: document.getElementById('menu-history-btn'),
    menuExtensionsBtn: document.getElementById('menu-extensions-btn'),
    menuInspectCookiesBtn: document.getElementById('menu-inspect-cookies-btn'),
    menuDevtoolsBtn: document.getElementById('menu-devtools-btn'),
    menuAutosleepBtn: document.getElementById('menu-autosleep-btn'),
    autosleepStateLabel: document.getElementById('autosleep-state-label'),
    menuRestoreSessionBtn: document.getElementById('menu-restore-session-btn'),
    restoreSessionStateLabel: document.getElementById('restore-session-state-label'),
    menuLayoutBtn: document.getElementById('menu-layout-btn'),
    menuLayoutLabel: document.getElementById('menu-layout-label'),
    menuGeminiBtn: document.getElementById('menu-gemini-btn'),
    menuThemeToggleBtn: document.getElementById('menu-theme-toggle-btn'),
    menuThemeLabel: document.getElementById('menu-theme-label'),
    menuCheckUpdatesBtn: document.getElementById('menu-check-updates-btn'),
    menuVersionLabel: document.getElementById('menu-version-label'),

    findBar: document.getElementById('find-bar'),
    findInput: document.getElementById('find-input'),
    findMatches: document.getElementById('find-matches'),
    findPrevBtn: document.getElementById('find-prev-btn'),
    findNextBtn: document.getElementById('find-next-btn'),
    findCloseBtn: document.getElementById('find-close-btn'),

    deviceToolbar: document.getElementById('device-toolbar'),
    devicePresetSelect: document.getElementById('device-preset-select'),
    deviceWidthInput: document.getElementById('device-width-input'),
    deviceHeightInput: document.getElementById('device-height-input'),
    deviceMobileUaToggle: document.getElementById('device-mobile-ua-toggle'),
    deviceRotateBtn: document.getElementById('device-rotate-btn'),
    deviceFitBtn: document.getElementById('device-fit-btn'),
    deviceResetBtn: document.getElementById('device-reset-btn'),
    deviceCloseBtn: document.getElementById('device-close-btn'),
    deviceDimensionBadge: document.getElementById('device-dimension-badge'),
    deviceResizerRight: document.getElementById('device-resizer-right'),

    splitBar: document.getElementById('split-bar'),
    splitLeftDot: document.getElementById('split-left-dot'),
    splitLeftLabel: document.getElementById('split-left-label'),
    splitTabSelect: document.getElementById('split-tab-select'),
    splitSwapBtn: document.getElementById('split-swap-btn'),
    splitCloseBtn: document.getElementById('split-close-btn'),
    splitDivider: document.getElementById('split-divider'),

    sleepOverlay: document.getElementById('sleep-overlay'),
    sleepTitle: document.getElementById('sleep-title'),
    sleepUrl: document.getElementById('sleep-url'),
    wakeTabBtn: document.getElementById('wake-tab-btn'),

    errorOverlay: document.getElementById('error-overlay'),
    errorTitle: document.getElementById('error-title'),
    errorDesc: document.getElementById('error-desc'),
    errorUrl: document.getElementById('error-url'),
    errorRetryBtn: document.getElementById('error-retry-btn'),
    errorClearCacheBtn: document.getElementById('error-clear-cache-btn'),
    errorHomeBtn: document.getElementById('error-home-btn'),

    tabContextMenu: document.getElementById('tab-context-menu'),
    commandPalette: document.getElementById('command-palette'),
    paletteInput: document.getElementById('palette-input'),
    paletteResults: document.getElementById('palette-results'),

    extensionsModal: document.getElementById('extensions-modal'),
    loadUnpackedExtBtn: document.getElementById('load-unpacked-ext-btn'),
    extensionsList: document.getElementById('extensions-list'),

    bookmarksModal: document.getElementById('bookmarks-modal'),
    bookmarksSearchInput: document.getElementById('bookmarks-search-input'),
    bookmarksList: document.getElementById('bookmarks-list'),

    historyModal: document.getElementById('history-modal'),
    historySearchInput: document.getElementById('history-search-input'),
    historyList: document.getElementById('history-list'),
    clearHistoryBtn: document.getElementById('clear-history-btn'),

    cookieModal: document.getElementById('cookie-modal'),
    cookiePartitionLabel: document.getElementById('cookie-partition-label'),
    cookieCountLabel: document.getElementById('cookie-count-label'),
    cookieSearchInput: document.getElementById('cookie-search-input'),
    cookieList: document.getElementById('cookie-list'),
    modalClearCacheBtn: document.getElementById('modal-clear-cache-btn'),
    modalClearCookieBtn: document.getElementById('modal-clear-cookie-btn'),

    storageOriginLabel: document.getElementById('storage-origin-label'),
    storageRefreshBtn: document.getElementById('storage-refresh-btn'),
    storageClearLocalBtn: document.getElementById('storage-clear-local-btn'),
    storageClearSessionBtn: document.getElementById('storage-clear-session-btn'),
    storageList: document.getElementById('storage-list'),

    networkProfileSelect: document.getElementById('network-profile-select'),
    headerAddForm: document.getElementById('header-add-form'),
    headerNameInput: document.getElementById('header-name-input'),
    headerValueInput: document.getElementById('header-value-input'),
    headersList: document.getElementById('headers-list'),

    workspaceExportBtn: document.getElementById('workspace-export-btn'),
    workspaceImportBtn: document.getElementById('workspace-import-btn'),
    workspaceImportInput: document.getElementById('workspace-import-input'),
    workspaceTemplatesList: document.getElementById('workspace-templates-list'),

    roleModal: document.getElementById('role-modal'),
    roleModalTitle: document.getElementById('role-modal-title'),
    roleNameInput: document.getElementById('role-name-input'),
    roleDescInput: document.getElementById('role-desc-input'),
    saveRoleBtn: document.getElementById('save-role-btn'),
    deleteRoleBtn: document.getElementById('delete-role-btn'),

    roleSwitchModal: document.getElementById('role-switch-modal'),
    roleSwitchDesc: document.getElementById('role-switch-desc'),
    roleSwitchLabelOnlyBtn: document.getElementById('role-switch-label-only-btn'),
    roleSwitchIsolateBtn: document.getElementById('role-switch-isolate-btn'),

    tabOverviewOverlay: document.getElementById('tab-overview-overlay'),
    tabOverviewGrid: document.getElementById('tab-overview-grid'),
    tabOverviewCount: document.getElementById('tab-overview-count'),
    overviewSearchInput: document.getElementById('overview-search-input'),
    overviewAddTabBtn: document.getElementById('overview-add-tab-btn'),
    tabOverviewCloseBtn: document.getElementById('tab-overview-close-btn'),

    updateBanner: document.getElementById('update-banner'),
    updateBannerTitle: document.getElementById('update-banner-title'),
    updateBannerDesc: document.getElementById('update-banner-desc'),
    updateProgressBarWrap: document.getElementById('update-progress-bar-wrap'),
    updateProgressBarFill: document.getElementById('update-progress-bar-fill'),
    updateRestartBtn: document.getElementById('update-restart-btn'),
    updateDismissBtn: document.getElementById('update-dismiss-btn'),

    toastContainer: document.getElementById('toast-container')
  };

  window.OmniState = {
    DEFAULT_ROLE_CONFIGS,
    DEVICE_PRESETS,
    DEV_PORTS,
    MAX_TABS: 18,
    AUTO_SLEEP_MS: 15 * 60 * 1000,
    state,
    dom
  };
})();
