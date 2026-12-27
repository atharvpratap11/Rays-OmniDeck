/* Rays OmniDeck — App Bootstrap, Theme, Layout, Device Viewport, Search Suggestions & Updater */

(function () {
  const {
    DEFAULT_URL,
    escapeHtml,
    isNewTabPage,
    isMacPlatform,
    formatShortcut,
    resolveUrl,
    getSearchUrl,
    writeStorage,
    invalidateStorageCache
  } = window.OmniUtils;
  const { DEVICE_PRESETS, state, dom } = window.OmniState;

  let suggestTimer = null;
  let suggestSelected = -1;
  let updateReadyToInstall = false;

  function applyLayout() {
    document.body.classList.toggle('layout-sidebar', state.layout === 'sidebar');
    document.body.classList.toggle('layout-topstrip', state.layout === 'topstrip');
    document.body.classList.toggle('sidebar-collapsed', state.layout === 'sidebar' && state.sidebarCollapsed);
    dom.menuLayoutLabel.textContent = state.layout === 'sidebar' ? 'Top tab strip' : 'Vertical sidebar';
    writeStorage('rays_layout', state.layout);
    writeStorage('rays_sidebar_collapsed', String(state.sidebarCollapsed));
  }

  function toggleLayout() {
    state.layout = state.layout === 'sidebar' ? 'topstrip' : 'sidebar';
    state.sidebarCollapsed = false;
    applyLayout();
  }

  function toggleSidebar() {
    if (state.layout === 'topstrip') {
      state.layout = 'sidebar';
      state.sidebarCollapsed = false;
    } else {
      state.sidebarCollapsed = !state.sidebarCollapsed;
    }
    applyLayout();
  }

  async function applyThemeMode(mode, notify = false) {
    state.themeMode = mode;
    writeStorage('rays_theme_mode', mode);
    let isDark = true;
    if (window.omniDeck?.setThemeSource) {
      const info = await window.omniDeck.setThemeSource(mode === 'auto' ? 'system' : mode);
      isDark = mode === 'auto' ? info.shouldUseDarkColors : mode === 'dark';
    } else {
      isDark = mode === 'auto'
        ? window.matchMedia?.('(prefers-color-scheme: dark)').matches
        : mode === 'dark';
    }

    const themeAttr = isDark ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', themeAttr);
    dom.themeSunIcon.hidden = !isDark;
    dom.themeMoonIcon.hidden = isDark;
    dom.menuThemeLabel.textContent = isDark ? 'Light appearance' : 'Dark appearance';

    // Only sync theme into bundled newtab.html pages — never touch third-party websites!
    state.tabs.forEach((tab) => {
      if (tab.webview && tab.domReady && isNewTabPage(tab.url)) {
        tab.webview.executeJavaScript(`window.syncThemeToPage && window.syncThemeToPage(${JSON.stringify(themeAttr)});`).catch(() => {});
      }
    });

    if (notify) window.OmniOverlays.showToast(`Theme: ${isDark ? 'Dark' : 'Light'}`, 'info');
  }

  function cycleTheme() {
    const current = document.documentElement.getAttribute('data-theme') || 'dark';
    applyThemeMode(current === 'dark' ? 'light' : 'dark', true);
  }

  function setDeviceDimensions(width, height) {
    const w = Math.max(240, Math.min(2560, Math.round(Number(width) || 393)));
    const h = Math.max(320, Math.min(1800, Math.round(Number(height) || 852)));
    state.deviceWidth = w;
    state.deviceHeight = h;
    dom.webviewContainer.style.setProperty('--device-width', `${w}px`);
    dom.webviewContainer.style.setProperty('--device-height', `${h}px`);
    dom.deviceWidthInput.value = String(w);
    dom.deviceHeightInput.value = String(h);
    dom.deviceDimensionBadge.textContent = `${w} × ${h} px`;
  }

  function togglePhoneMode() {
    state.isPhoneMode = !state.isPhoneMode;
    dom.phoneModeBtn.classList.toggle('active', state.isPhoneMode);
    dom.phoneModeBtn.setAttribute('aria-pressed', String(state.isPhoneMode));
    dom.webviewContainer.classList.toggle('phone-mode', state.isPhoneMode);
    dom.deviceToolbar.hidden = !state.isPhoneMode;
    dom.deviceResizerRight.hidden = !state.isPhoneMode;
    dom.splitDivider.hidden = !state.isSplitMode || state.isPhoneMode;
    if (state.isPhoneMode) setDeviceDimensions(state.deviceWidth, state.deviceHeight);
  }

  function applyMobileUaToTabs(enabled) {
    state.mobileUaEnabled = enabled;
    const ua = enabled && state.mobileUA ? state.mobileUA : state.desktopUA;
    if (!ua) return;
    state.tabs.forEach((tab) => {
      if (tab.webview && tab.domReady && !isNewTabPage(tab.url)) {
        try {
          tab.webview.setUserAgent(ua);
          if (tab.id === state.activeTabId) tab.webview.reload();
        } catch (_e) {}
      }
    });
  }

  function bindToolbarEvents() {
    dom.layoutToggleBtn.addEventListener('click', toggleLayout);
    dom.sidebarCollapseBtn.addEventListener('click', toggleSidebar);
    dom.sidebarExpandBtn.addEventListener('click', toggleSidebar);
    dom.addTabBtn.addEventListener('click', () => window.OmniTabs.createTab({ role: 'Pilot', isolationMode: 'pilot', url: DEFAULT_URL }));
    dom.addEphemeralBtn.addEventListener('click', () => window.OmniTabs.createTab({ isolationMode: 'ephemeral', url: DEFAULT_URL }));

    dom.dockBookmarksBtn.addEventListener('click', () => {
      window.OmniOverlays.openModal(dom.bookmarksModal);
      window.OmniOverlays.renderBookmarksList();
    });
    dom.dockHistoryBtn.addEventListener('click', () => {
      window.OmniOverlays.openModal(dom.historyModal);
      window.OmniOverlays.renderHistoryList();
    });
    dom.dockCookiesBtn.addEventListener('click', () => window.OmniOverlays.openCookiesModal(window.OmniTabs.getActiveTab()));
    dom.dockExtensionsBtn.addEventListener('click', () => {
      window.OmniOverlays.openModal(dom.extensionsModal);
      window.OmniOverlays.loadExtensionsList();
    });
    dom.dockDevtoolsBtn.addEventListener('click', () => window.OmniTabs.getActiveTab()?.webview?.openDevTools());

    dom.navBackBtn.addEventListener('click', () => window.OmniTabs.getActiveTab()?.webview?.goBack());
    dom.navForwardBtn.addEventListener('click', () => window.OmniTabs.getActiveTab()?.webview?.goForward());
    dom.navReloadBtn.addEventListener('click', (e) => {
      const tab = window.OmniTabs.getActiveTab();
      if (!tab?.webview) return;
      if (tab.isLoading) tab.webview.stop();
      else if (e.shiftKey) tab.webview.reloadIgnoringCache();
      else tab.webview.reload();
    });
    dom.navHomeBtn.addEventListener('click', () => window.OmniTabs.getActiveTab()?.webview?.loadURL(DEFAULT_URL));

    dom.addressForm.addEventListener('submit', (e) => {
      e.preventDefault();
      dom.searchSuggestions.hidden = true;
      const tab = window.OmniTabs.getActiveTab();
      if (!tab) return;
      const raw = dom.addressInput.value.trim();
      if (!raw) return;
      if (tab.isSleeping) window.OmniTabs.wakeTab(tab);
      tab.webview?.loadURL(resolveUrl(raw));
      dom.addressInput.blur();
    });

    dom.zoomBadgeBtn.addEventListener('click', () => window.OmniTabs.setTabZoom('reset'));
    dom.networkBadgeBtn?.addEventListener('click', () => window.OmniOverlays.openCookiesModal(window.OmniTabs.getActiveTab(), 'network'));

    dom.securityBadgeBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (!dom.sslCertPopover.hidden) dom.sslCertPopover.hidden = true;
      else window.OmniOverlays.showSslPopover();
    });

    dom.roleSelector.addEventListener('change', (e) => {
      const tab = window.OmniTabs.getActiveTab();
      if (!tab) return;
      if (e.target.value === '__NEW_ROLE__') {
        dom.roleSelector.value = tab.role;
        window.OmniOverlays.openRoleEditorModal(null);
        return;
      }
      window.OmniTabs.requestRoleChange(tab, e.target.value);
    });

    dom.editRoleBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const tab = window.OmniTabs.getActiveTab();
      if (tab) window.OmniOverlays.openRoleEditorModal(tab.role);
    });

    dom.commandPaletteBtn.addEventListener('click', () => window.OmniOverlays.openCommandPalette());
    dom.splitViewBtn.addEventListener('click', () => window.OmniTabs.toggleSplitView());
    dom.phoneModeBtn.addEventListener('click', togglePhoneMode);
    dom.themeToggleBtn.addEventListener('click', cycleTheme);

    dom.downloadsBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const open = dom.downloadsPopover.hidden;
      window.OmniOverlays.closeTransientPopovers();
      if (open) {
        window.OmniOverlays.renderDownloads();
        dom.downloadsPopover.hidden = false;
        dom.downloadsBtn.setAttribute('aria-expanded', 'true');
      }
    });

    dom.moreMenuBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const open = dom.moreMenuDropdown.hidden;
      window.OmniOverlays.closeTransientPopovers();
      if (open) {
        dom.moreMenuDropdown.hidden = false;
        dom.moreMenuBtn.setAttribute('aria-expanded', 'true');
      }
    });

    document.addEventListener('click', (e) => {
      if (!e.target.closest('.popover-anchor') && !e.target.closest('.address-bar-wrapper') && !e.target.closest('#tab-context-menu')) {
        window.OmniOverlays.closeTransientPopovers();
      }
    });

    // Overflow Menu Items
    const closeAndRun = (el, fn) => el?.addEventListener('click', () => { window.OmniOverlays.closeTransientPopovers(); fn(); });
    closeAndRun(dom.menuNewPilotBtn, () => window.OmniTabs.createTab({ role: 'Pilot', isolationMode: 'pilot', url: DEFAULT_URL }));
    closeAndRun(dom.menuCommandPaletteBtn, () => window.OmniOverlays.openCommandPalette());
    closeAndRun(dom.menuFindBtn, () => window.OmniOverlays.openFindBar());
    closeAndRun(dom.menuNewEphemeralBtn, () => window.OmniTabs.createTab({ isolationMode: 'ephemeral', url: DEFAULT_URL }));
    closeAndRun(dom.menuBookmarksBtn, () => {
      window.OmniOverlays.openModal(dom.bookmarksModal);
      window.OmniOverlays.renderBookmarksList();
    });
    closeAndRun(dom.menuHistoryBtn, () => {
      window.OmniOverlays.openModal(dom.historyModal);
      window.OmniOverlays.renderHistoryList();
    });
    closeAndRun(dom.menuExtensionsBtn, () => {
      window.OmniOverlays.openModal(dom.extensionsModal);
      window.OmniOverlays.loadExtensionsList();
    });
    closeAndRun(dom.menuInspectCookiesBtn, () => window.OmniOverlays.openCookiesModal(window.OmniTabs.getActiveTab()));
    closeAndRun(dom.menuDevtoolsBtn, () => window.OmniTabs.getActiveTab()?.webview?.openDevTools());
    closeAndRun(dom.menuLayoutBtn, toggleLayout);
    closeAndRun(dom.menuThemeToggleBtn, cycleTheme);

    dom.menuAutosleepBtn.addEventListener('click', () => {
      state.autoSleepEnabled = !state.autoSleepEnabled;
      writeStorage('rays_auto_sleep', String(state.autoSleepEnabled));
      dom.menuAutosleepBtn.setAttribute('aria-checked', String(state.autoSleepEnabled));
      dom.autosleepStateLabel.textContent = state.autoSleepEnabled ? 'On' : 'Off';
      dom.autosleepStateLabel.classList.toggle('on', state.autoSleepEnabled);
      window.OmniOverlays.showToast(`Memory saver ${state.autoSleepEnabled ? 'on' : 'off'}`, 'info');
    });

    dom.menuRestoreSessionBtn?.addEventListener('click', () => {
      state.restoreSessionEnabled = !state.restoreSessionEnabled;
      writeStorage('rays_restore_session', String(state.restoreSessionEnabled));
      dom.menuRestoreSessionBtn.setAttribute('aria-checked', String(state.restoreSessionEnabled));
      dom.restoreSessionStateLabel.textContent = state.restoreSessionEnabled ? 'On' : 'Off';
      dom.restoreSessionStateLabel.classList.toggle('on', state.restoreSessionEnabled);
      if (state.restoreSessionEnabled) window.OmniTabs.persistSession();
      window.OmniOverlays.showToast(`Restore session ${state.restoreSessionEnabled ? 'on' : 'off'}`, 'info');
    });

    // Stage overlays
    dom.wakeTabBtn.addEventListener('click', () => window.OmniTabs.wakeTab(window.OmniTabs.getActiveTab()));
    dom.errorRetryBtn.addEventListener('click', () => {
      const tab = window.OmniTabs.getActiveTab();
      if (!tab) return;
      tab.lastError = null;
      dom.errorOverlay.hidden = true;
      tab.webview?.reload();
    });
    dom.errorClearCacheBtn.addEventListener('click', async () => {
      const tab = window.OmniTabs.getActiveTab();
      if (!tab) return;
      await window.omniDeck?.clearCacheOnly(tab.partition);
      tab.lastError = null;
      dom.errorOverlay.hidden = true;
      tab.webview?.reloadIgnoringCache();
    });
    dom.errorHomeBtn.addEventListener('click', () => {
      const tab = window.OmniTabs.getActiveTab();
      if (!tab) return;
      tab.lastError = null;
      dom.errorOverlay.hidden = true;
      tab.webview?.loadURL(DEFAULT_URL);
    });
  }

  function bindDeviceViewport() {
    dom.devicePresetSelect.addEventListener('change', () => {
      const preset = DEVICE_PRESETS[dom.devicePresetSelect.value];
      if (preset) setDeviceDimensions(preset.width, preset.height);
    });
    dom.deviceWidthInput.addEventListener('change', () => {
      dom.devicePresetSelect.value = 'custom';
      setDeviceDimensions(dom.deviceWidthInput.value, state.deviceHeight);
    });
    dom.deviceHeightInput.addEventListener('change', () => {
      dom.devicePresetSelect.value = 'custom';
      setDeviceDimensions(state.deviceWidth, dom.deviceHeightInput.value);
    });
    dom.deviceMobileUaToggle.addEventListener('change', (e) => applyMobileUaToTabs(e.target.checked));
    dom.deviceRotateBtn.addEventListener('click', () => {
      dom.devicePresetSelect.value = 'custom';
      setDeviceDimensions(state.deviceHeight, state.deviceWidth);
    });
    dom.deviceResetBtn.addEventListener('click', () => {
      dom.devicePresetSelect.value = 'iphone-16';
      setDeviceDimensions(393, 852);
    });
    dom.deviceFitBtn.addEventListener('click', () => {
      dom.devicePresetSelect.value = 'custom';
      const maxW = Math.max(320, dom.webviewContainer.clientWidth - 300);
      const maxH = Math.max(480, dom.webviewContainer.clientHeight - 40);
      setDeviceDimensions(maxW, maxH);
    });
    dom.deviceCloseBtn.addEventListener('click', () => {
      if (state.isPhoneMode) togglePhoneMode();
    });

    dom.deviceResizerRight.addEventListener('mousedown', (e) => {
      e.preventDefault();
      document.body.classList.add('resizing-device');
      const startX = e.clientX;
      const startW = state.deviceWidth;
      const onMove = (mv) => {
        const delta = (mv.clientX - startX) * 2;
        dom.devicePresetSelect.value = 'custom';
        setDeviceDimensions(startW + delta, state.deviceHeight);
      };
      const onUp = () => {
        document.body.classList.remove('resizing-device');
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
      };
      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
    });
  }

  function bindSearchSuggestions() {
    dom.addressInput.addEventListener('input', () => {
      clearTimeout(suggestTimer);
      const query = dom.addressInput.value.trim();
      if (!query || /^(https?:\/\/|localhost|127\.0\.0\.1)/i.test(query)) {
        dom.searchSuggestions.hidden = true;
        return;
      }
      suggestTimer = setTimeout(async () => {
        const list = (await window.omniDeck?.getSearchSuggestions(query)) || [];
        if (!list.length || document.activeElement !== dom.addressInput) {
          dom.searchSuggestions.hidden = true;
          return;
        }
        suggestSelected = -1;
        dom.searchSuggestions.innerHTML = '';
        list.forEach((s) => {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'suggestion-item';
          btn.setAttribute('role', 'option');
          btn.innerHTML = `<span class="suggestion-text">${escapeHtml(s)}</span>`;
          btn.addEventListener('click', () => {
            dom.addressInput.value = s;
            dom.searchSuggestions.hidden = true;
            window.OmniTabs.getActiveTab()?.webview?.loadURL(getSearchUrl(s));
          });
          dom.searchSuggestions.appendChild(btn);
        });
        dom.searchSuggestions.hidden = false;
      }, 160);
    });

    dom.addressInput.addEventListener('keydown', (e) => {
      if (dom.searchSuggestions.hidden) return;
      const items = dom.searchSuggestions.querySelectorAll('.suggestion-item');
      if (!items.length) return;
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        suggestSelected = (suggestSelected + 1) % items.length;
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        suggestSelected = (suggestSelected - 1 + items.length) % items.length;
      } else if (e.key === 'Enter' && suggestSelected >= 0) {
        e.preventDefault();
        items[suggestSelected].click();
        return;
      } else {
        return;
      }
      items.forEach((el, idx) => el.classList.toggle('selected', idx === suggestSelected));
      dom.addressInput.value = items[suggestSelected]?.textContent || dom.addressInput.value;
    });
  }

  function bindAutoUpdater() {
    window.omniDeck?.getAppVersion().then((v) => {
      if (v && dom.menuVersionLabel) dom.menuVersionLabel.textContent = `v${v}`;
    }).catch(() => {});

    dom.menuCheckUpdatesBtn.addEventListener('click', async () => {
      window.OmniOverlays.closeTransientPopovers();
      const res = await window.omniDeck?.checkForUpdates();
      if (res?.status === 'dev-mode') {
        window.OmniOverlays.showToast(`Dev build v${res.version} — auto-updates run in packaged releases`, 'info');
      } else if (res?.status === 'error') {
        window.OmniOverlays.showToast(`Could not check updates: ${res.error}`, 'warning');
      } else {
        window.OmniOverlays.showToast('Checking for updates...', 'info');
      }
    });

    dom.updateDismissBtn.addEventListener('click', () => { dom.updateBanner.hidden = true; });
    dom.updateRestartBtn.addEventListener('click', () => {
      if (updateReadyToInstall) {
        dom.updateRestartBtn.disabled = true;
        dom.updateRestartBtn.textContent = 'Restarting...';
        window.omniDeck?.restartAndInstallUpdate();
      } else {
        window.omniDeck?.openReleasesPage?.();
      }
    });

    window.omniDeck?.onUpdaterStatus((data) => {
      if (data.status === 'available') {
        updateReadyToInstall = false;
        dom.updateBadgeDot.hidden = false;
        dom.updateBannerTitle.textContent = `Downloading v${data.version || ''}`;
        dom.updateBannerDesc.textContent = 'Fetching update from GitHub Releases...';
        dom.updateProgressBarWrap.hidden = false;
        dom.updateRestartBtn.hidden = true;
        dom.updateBanner.hidden = false;
      } else if (data.status === 'downloaded') {
        updateReadyToInstall = true;
        dom.updateBadgeDot.hidden = false;
        dom.updateBannerTitle.textContent = `Update Ready (v${data.version})`;
        dom.updateBannerDesc.textContent = 'Restart Rays OmniDeck to apply the update.';
        dom.updateProgressBarWrap.hidden = true;
        dom.updateRestartBtn.textContent = 'Restart to Update';
        dom.updateRestartBtn.disabled = false;
        dom.updateRestartBtn.hidden = false;
        dom.updateBanner.hidden = false;
      } else if (data.status === 'up-to-date') {
        window.OmniOverlays.showToast(`Up to date (v${data.version})`, 'success');
      } else if (data.status === 'error') {
        updateReadyToInstall = false;
        if (data.manualDownloadUrl) {
          dom.updateBadgeDot.hidden = false;
          dom.updateBannerTitle.textContent = data.version ? `Update available (v${data.version})` : 'Update available on GitHub';
          dom.updateBannerDesc.textContent = 'Download the latest release directly from GitHub Releases.';
          dom.updateProgressBarWrap.hidden = true;
          dom.updateRestartBtn.textContent = 'Download from GitHub';
          dom.updateRestartBtn.disabled = false;
          dom.updateRestartBtn.hidden = false;
          dom.updateBanner.hidden = false;
        } else {
          dom.updateBanner.hidden = true;
          window.OmniOverlays.showToast('Update check failed (offline or release unavailable)', 'warning');
        }
      }
    });

    window.omniDeck?.onUpdaterProgress((p) => {
      if (typeof p.percent === 'number') {
        dom.updateProgressBarFill.style.width = `${p.percent}%`;
        dom.updateBannerDesc.textContent = `Downloading update: ${p.percent}%`;
      }
    });
  }

  function bindIpcShortcuts() {
    const api = window.omniDeck;
    if (!api) return;

    api.onCommandPalette(() => window.OmniOverlays.openCommandPalette());
    api.onSwitchPilot?.(() => window.OmniTabs.switchToPilot());
    api.onFindInPage(() => window.OmniOverlays.openFindBar());
    api.onNewTab(() => window.OmniTabs.createTab({ role: 'Pilot', isolationMode: 'pilot', url: DEFAULT_URL }));
    api.onNewEphemeralTab(() => window.OmniTabs.createTab({ isolationMode: 'ephemeral', url: DEFAULT_URL }));
    api.onCloseTab(() => {
      const tab = window.OmniTabs.getActiveTab();
      if (tab) window.OmniTabs.closeTab(tab.id);
    });
    api.onReloadTab((data) => {
      const tab = window.OmniTabs.getActiveTab();
      if (!tab?.webview) return;
      if (data?.force) tab.webview.reloadIgnoringCache();
      else tab.webview.reload();
    });
    api.onFocusUrl(() => {
      dom.addressInput.focus();
      dom.addressInput.select();
    });
    api.onGoBack(() => window.OmniTabs.getActiveTab()?.webview?.goBack());
    api.onGoForward(() => window.OmniTabs.getActiveTab()?.webview?.goForward());
    api.onZoom((dir) => window.OmniTabs.setTabZoom(dir));
    api.onSwitchTab((i) => window.OmniTabs.switchToTabIndex(i));
    api.onNavigateTab((d) => window.OmniTabs.cycleActiveTab(d));
    api.onToggleSplit(() => window.OmniTabs.toggleSplitView());
    api.onToggleSidebar(() => toggleSidebar());
    api.onTogglePhone(() => togglePhoneMode());
    api.onToggleTheme(() => cycleTheme());
    api.onGoHome(() => window.OmniTabs.getActiveTab()?.webview?.loadURL(DEFAULT_URL));
    api.onBookmarkTab(() => window.OmniOverlays.toggleBookmarkActiveTab());
    api.onToggleBookmarks(() => {
      window.OmniOverlays.openModal(dom.bookmarksModal);
      window.OmniOverlays.renderBookmarksList();
    });
    api.onToggleHistory(() => {
      window.OmniOverlays.openModal(dom.historyModal);
      window.OmniOverlays.renderHistoryList();
    });
    api.onToggleDownloads(() => {
      window.OmniOverlays.renderDownloads();
      dom.downloadsPopover.hidden = !dom.downloadsPopover.hidden;
    });
    api.onInspectTab(() => window.OmniTabs.getActiveTab()?.webview?.openDevTools());
    api.onInspectCookies(() => window.OmniOverlays.openCookiesModal(window.OmniTabs.getActiveTab()));
    api.onOpenUrlTab((payload) => {
      const url = typeof payload === 'string' ? payload : payload?.url;
      if (!url) return;
      const active = window.OmniTabs.getActiveTab();
      if (payload?.mode === 'pilot') {
        window.OmniTabs.createTab({ role: 'Pilot', isolationMode: 'pilot', url });
      } else if (payload?.mode === 'ephemeral') {
        window.OmniTabs.createTab({ isolationMode: 'ephemeral', url });
      } else {
        const mode = payload?.isolate ? 'tab' : (active?.isolationMode || 'pilot');
        const role = mode === 'pilot' ? 'Pilot' : (payload?.isolate ? window.OmniTabs.getNextRole() : active?.role);
        window.OmniTabs.createTab({ role, isolationMode: mode, url });
      }
    });

    api.onDownloadUpdated((record) => {
      state.downloads.set(record.id, record);
      window.OmniOverlays.renderDownloads();
      if (record.state === 'completed') {
        window.OmniOverlays.showToast(`Downloaded ${record.filename}`, 'success');
      }
    });

    api.onFullscreenChanged((isFs) => document.body.classList.toggle('is-fullscreen', Boolean(isFs)));
    api.onSystemThemeChanged((info) => {
      if (state.themeMode === 'auto') {
        const attr = info.shouldUseDarkColors ? 'dark' : 'light';
        document.documentElement.setAttribute('data-theme', attr);
        dom.themeSunIcon.hidden = !info.shouldUseDarkColors;
        dom.themeMoonIcon.hidden = info.shouldUseDarkColors;
      }
    });

    api.onDeepLink?.((link) => {
      if (!link) return;
      if (link.action === 'open' && link.url) {
        window.OmniTabs.createTab({
          role: link.role,
          isolationMode: link.isolationMode || 'tab',
          url: link.url,
          activate: true
        });
      } else if (link.action === 'split' && link.leftUrl && link.rightUrl) {
        const left = window.OmniTabs.createTab({ role: 'RoleA', url: link.leftUrl, activate: true });
        const right = window.OmniTabs.createTab({ role: 'RoleB', url: link.rightUrl, activate: false });
        if (left && right) {
          state.splitSecondaryTabId = right.id;
          if (!state.isSplitMode) window.OmniTabs.toggleSplitView();
          else window.OmniTabs.syncSplitView();
        }
      }
    });

    // Re-read chosen search engine if updated inside newtab.html
    window.addEventListener('storage', (e) => {
      if (e.key === 'rays_engine') invalidateStorageCache('rays_engine');
    });
  }

  function initBootSplash() {
    const splash = document.getElementById('boot-splash');
    if (!splash) return;
    let dismissed = false;
    const dismiss = () => {
      if (dismissed) return;
      dismissed = true;
      splash.classList.add('dismissed');
      window.removeEventListener('keydown', dismiss);
      splash.removeEventListener('click', dismiss);
      setTimeout(() => splash.remove(), 380);
    };
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    splash.addEventListener('click', dismiss);
    window.addEventListener('keydown', dismiss, { once: true });
    setTimeout(dismiss, reduced ? 160 : 1120);
  }

  async function init() {
    initBootSplash();
    const platform = window.omniDeck?.platform || 'darwin';
    document.body.classList.add(`platform-${platform}`);

    dom.menuAutosleepBtn.setAttribute('aria-checked', String(state.autoSleepEnabled));
    dom.autosleepStateLabel.textContent = state.autoSleepEnabled ? 'On' : 'Off';
    dom.autosleepStateLabel.classList.toggle('on', state.autoSleepEnabled);
    if (dom.menuRestoreSessionBtn) {
      dom.menuRestoreSessionBtn.setAttribute('aria-checked', String(state.restoreSessionEnabled));
      dom.restoreSessionStateLabel.textContent = state.restoreSessionEnabled ? 'On' : 'Off';
      dom.restoreSessionStateLabel.classList.toggle('on', state.restoreSessionEnabled);
    }

    // Update shortcut badges on Windows/Linux
    if (!isMacPlatform()) {
      document.querySelectorAll('.menu-item-shortcut').forEach((el) => {
        el.textContent = formatShortcut(el.textContent);
      });
    }

    applyLayout();
    window.OmniOverlays.populateRoleSelector('RoleA');
    bindToolbarEvents();
    window.OmniTabs.initSplitControls();
    window.OmniOverlays.bindOverlayEvents();
    bindDeviceViewport();
    bindSearchSuggestions();
    bindAutoUpdater();
    bindIpcShortcuts();

    // Hydrate theme + platform metadata in parallel without blocking initial tab mount
    Promise.all([
      window.omniDeck?.getWindowInfo?.().then((info) => {
        if (info?.isFullScreen) document.body.classList.add('is-fullscreen');
      }).catch(() => {}),
      window.omniDeck?.getUserAgent?.().then((ua) => { state.desktopUA = ua || ''; }).catch(() => {}),
      window.omniDeck?.getMobileUserAgent?.().then((ua) => { state.mobileUA = ua || ''; }).catch(() => {}),
      applyThemeMode(state.themeMode || 'auto', false).catch(() => {})
    ]).catch(() => {});

    window.OmniTabs.restoreSessionOrDefault();
    setTimeout(() => window.OmniTabs.startAutoSleepLoop(), 4000);
  }

  window.OmniApp = {
    togglePhoneMode,
    toggleLayout,
    toggleSidebar,
    cycleTheme
  };

  window.addEventListener('DOMContentLoaded', init);
})();
