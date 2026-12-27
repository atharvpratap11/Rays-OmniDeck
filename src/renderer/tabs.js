/* Rays OmniDeck — Tabs, Pinned Favorites, Session Restore, Thumbnails, Hibernation & Split View */

(function () {
  const {
    DEFAULT_URL,
    escapeHtml,
    validateHexColor,
    safeHttpUrl,
    isNewTabPage,
    displayUrl,
    readStorage,
    writeStorage,
    makeShortId
  } = window.OmniUtils;
  const { MAX_TABS, AUTO_SLEEP_MS, state, dom } = window.OmniState;

  let finishTimerA = null;
  let finishTimerB = null;
  let menuSyncTimer = null;
  let sessionSaveTimer = null;

  function getActiveTab() {
    return state.tabs.find((t) => t.id === state.activeTabId) || null;
  }

  function getRoleConfig(roleKey) {
    return state.roles[roleKey] || { color: '#94a3b8', label: roleKey || 'Custom', desc: '' };
  }

  function getTabWebContentsId(tab) {
    if (!tab?.webview || !tab.domReady) return null;
    try {
      return tab.webview.getWebContentsId();
    } catch (_e) {
      return null;
    }
  }

  function getPartitionForMode(role, isolationMode, idSuffix) {
    if (isolationMode === 'ephemeral') return `temp_${idSuffix}`;
    if (isolationMode === 'pilot' || role === 'Pilot') return 'persist:pilot';
    if (isolationMode === 'role') return `persist:role_${role.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
    if (role === 'Gemini') return 'persist:pilot';
    return `persist:tab_${idSuffix}`;
  }

  function getModeBadgeText(mode) {
    if (mode === 'pilot') return 'Main';
    if (mode === 'ephemeral') return 'Temp';
    if (mode === 'role') return 'Role';
    return 'Tab';
  }

  function getTabContainer(tab) {
    if (tab.isolationMode === 'pilot' && dom.pilotList) return dom.pilotList;
    return dom.tabList;
  }

  function syncIsolatedEmpty() {
    if (!dom.isolatedEmpty) return;
    const count = state.tabs.filter((t) => t.isolationMode !== 'pilot' && !t.pinned).length;
    dom.isolatedEmpty.hidden = count > 0;
  }

  function getNextRole() {
    const candidates = Object.keys(state.roles).filter((k) => k !== 'Pilot' && k !== 'Gemini');
    const used = new Set(state.tabs.map((t) => t.role));
    for (const key of candidates) {
      if (!used.has(key)) return key;
    }
    return candidates[0] || 'RoleA';
  }

  function switchToPilot() {
    const existing = state.tabs.find((t) => t.isolationMode === 'pilot');
    if (existing) {
      if (existing.isSleeping) wakeTab(existing);
      activateTab(existing.id);
    } else {
      createTab({ role: 'Pilot', isolationMode: 'pilot', url: DEFAULT_URL, activate: true });
    }
  }

  function persistSession() {
    if (!state.restoreSessionEnabled) return;
    if (sessionSaveTimer) clearTimeout(sessionSaveTimer);
    sessionSaveTimer = setTimeout(() => {
      sessionSaveTimer = null;
      const serializable = state.tabs
        .filter((t) => t.isolationMode !== 'ephemeral')
        .map((t) => ({
          role: t.role,
          isolationMode: t.isolationMode,
          url: isNewTabPage(t.url) ? 'rays.foundation' : (safeHttpUrl(t.url) || 'rays.foundation'),
          title: t.title || 'rays.foundation',
          pinned: Boolean(t.pinned),
          active: t.id === state.activeTabId
        }));
      writeStorage('rays_session_tabs', serializable);
    }, 250);
  }

  function scheduleMenuSync() {
    if (menuSyncTimer) clearTimeout(menuSyncTimer);
    menuSyncTimer = setTimeout(() => {
      menuSyncTimer = null;
      if (!window.omniDeck?.updateOpenTabsMenu) return;
      const list = state.tabs.map((t) => ({
        id: t.id,
        title: t.title || 'rays.foundation',
        role: getRoleConfig(t.role).label,
        active: t.id === state.activeTabId
      }));
      window.omniDeck.updateOpenTabsMenu(list).catch(() => {});
    }, 100);
  }

  function startLoadingBar() {
    clearTimeout(finishTimerA);
    clearTimeout(finishTimerB);
    dom.loadingBar.classList.remove('finishing', 'fade-out');
    dom.loadingBar.classList.add('active');
  }

  function finishLoadingBar() {
    if (!dom.loadingBar.classList.contains('active')) return;
    dom.loadingBar.classList.remove('active');
    dom.loadingBar.classList.add('finishing');
    finishTimerA = setTimeout(() => {
      dom.loadingBar.classList.add('fade-out');
      finishTimerB = setTimeout(() => {
        dom.loadingBar.classList.remove('finishing', 'fade-out');
      }, 240);
    }, 160);
  }

  async function captureTabThumbnail(tab) {
    if (!tab || tab.isSleeping || !tab.domReady || isNewTabPage(tab.url)) return;
    const wcId = getTabWebContentsId(tab);
    if (!wcId || !window.omniDeck?.captureThumbnail) return;
    try {
      const dataUrl = await window.omniDeck.captureThumbnail(wcId);
      if (dataUrl) tab.thumbnail = dataUrl;
    } catch (_e) {}
  }

  function renderPinnedStrip() {
    if (!dom.pinnedList) return;
    const pinnedTabs = state.tabs.filter((t) => t.pinned);
    dom.pinnedList.hidden = pinnedTabs.length === 0;
    dom.pinnedList.innerHTML = '';

    pinnedTabs.forEach((tab) => {
      const cfg = getRoleConfig(tab.role);
      const tile = document.createElement('button');
      tile.type = 'button';
      tile.className = `pinned-tab-tile ${tab.id === state.activeTabId ? 'active' : ''}`;
      tile.style.setProperty('--role-color', validateHexColor(cfg.color));
      tile.title = `${tab.title} (${cfg.label})`;

      if (tab.favicon && (tab.favicon.startsWith('https://') || tab.favicon.startsWith('http://') || tab.favicon.startsWith('data:image/'))) {
        const img = document.createElement('img');
        img.className = 'tab-favicon';
        img.src = tab.favicon;
        img.alt = '';
        tile.appendChild(img);
      } else {
        const fallback = document.createElement('span');
        fallback.className = 'pinned-fallback';
        fallback.textContent = isNewTabPage(tab.url)
          ? cfg.label.replace(/^Role\s+/i, '').slice(0, 2).toUpperCase()
          : (tab.title || cfg.label || '•').slice(0, 2).toUpperCase();
        tile.appendChild(fallback);
      }

      tile.addEventListener('click', () => activateTab(tab.id));
      tile.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        window.OmniOverlays?.showTabContextMenu(tab, e.clientX, e.clientY);
      });
      dom.pinnedList.appendChild(tile);
    });
  }

  function togglePinTab(tab) {
    if (!tab) return;
    tab.pinned = !tab.pinned;
    tab.tabEl.hidden = tab.pinned;
    renderPinnedStrip();
    syncIsolatedEmpty();
    persistSession();
    window.OmniOverlays?.showToast(tab.pinned ? `Pinned "${tab.title}"` : `Unpinned "${tab.title}"`, 'info');
  }

  function createWebviewElement(tab) {
    const webview = document.createElement('webview');
    webview.id = `webview-${tab.id}`;
    webview.setAttribute('partition', tab.partition);
    webview.setAttribute('src', tab.url || DEFAULT_URL);
    webview.setAttribute('allowpopups', 'true');
    webview.setAttribute('webpreferences', 'contextIsolation=yes, backgroundThrottling=yes, nodeIntegration=no');

    const ua = state.mobileUaEnabled && state.mobileUA ? state.mobileUA : state.desktopUA;
    if (ua) webview.setAttribute('useragent', ua);

    tab.webview = webview;
    tab.domReady = false;
    attachWebviewListeners(tab, webview);
    dom.webviewContainer.appendChild(webview);
    return webview;
  }

  function createTab({ role, url = DEFAULT_URL, isolationMode = 'pilot', pinned = false, activate = true } = {}) {
    if (state.tabs.length >= MAX_TABS) {
      window.OmniOverlays?.showToast(`Maximum ${MAX_TABS} open tabs reached`, 'warning');
      return null;
    }

    const tabRole = role || (isolationMode === 'pilot' ? 'Pilot' : getNextRole());
    const idSuffix = makeShortId();
    const tabId = `tab_${idSuffix}`;
    const partition = getPartitionForMode(tabRole, isolationMode, idSuffix);
    const roleCfg = getRoleConfig(tabRole);
    const initialTitle = isNewTabPage(url) ? 'rays.foundation' : displayUrl(url);
    const badgeText = isolationMode === 'pilot'
      ? ''
      : (isolationMode === 'ephemeral' ? 'Temp' : roleCfg.label);

    const tabEl = document.createElement('div');
    tabEl.id = `tab-item-${tabId}`;
    tabEl.className = 'tab-item';
    tabEl.setAttribute('role', 'tab');
    tabEl.setAttribute('draggable', 'true');
    tabEl.setAttribute('data-tab-id', tabId);
    tabEl.style.setProperty('--role-color', validateHexColor(roleCfg.color));
    tabEl.hidden = Boolean(pinned);

    tabEl.innerHTML = `
      <span class="tab-role-dot"></span>
      <span class="tab-title">${escapeHtml(initialTitle)}</span>
      ${badgeText ? `<span class="tab-role-pill">${escapeHtml(badgeText)}</span>` : ''}
      <button type="button" class="tab-badge-icon tab-audio-btn" title="Mute audio" hidden aria-label="Toggle audio mute">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="12" height="12"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/></svg>
      </button>
      <button type="button" class="tab-close-btn" title="Close tab" aria-label="Close tab">&times;</button>
    `;

    const tab = {
      id: tabId,
      suffix: idSuffix,
      role: tabRole,
      isolationMode,
      partition,
      url,
      title: initialTitle,
      favicon: '',
      thumbnail: '',
      pinned: Boolean(pinned),
      networkProfile: 'online',
      isLoading: false,
      isSleeping: false,
      isMuted: false,
      isPlayingAudio: false,
      zoomLevel: 0,
      lastError: null,
      lastActiveAt: Date.now(),
      domReady: false,
      tabEl,
      webview: null
    };

    tabEl.addEventListener('click', (e) => {
      if (e.target.closest('.tab-close-btn')) {
        e.stopPropagation();
        closeTab(tabId);
      } else if (e.target.closest('.tab-audio-btn')) {
        e.stopPropagation();
        toggleTabMute(tab);
      } else {
        activateTab(tabId);
      }
    });

    tabEl.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      window.OmniOverlays?.showTabContextMenu(tab, e.clientX, e.clientY);
    });

    attachDragListeners(tabEl, tabId);

    state.tabs.push(tab);
    getTabContainer(tab).appendChild(tabEl);
    createWebviewElement(tab);

    if (tab.pinned) renderPinnedStrip();
    syncIsolatedEmpty();
    if (activate) activateTab(tabId);
    syncSplitSelect();
    scheduleMenuSync();
    persistSession();
    return tab;
  }

  function attachWebviewListeners(tab, webview) {
    webview.addEventListener('did-start-navigation', (e) => {
      if (e.isMainFrame && !e.isSameDocument) {
        tab.isLoading = true;
        tab.lastError = null;
        if (state.activeTabId === tab.id) {
          dom.errorOverlay.hidden = true;
          startLoadingBar();
          setReloadButtonState(true);
        }
      }
    });

    webview.addEventListener('did-stop-loading', () => {
      tab.isLoading = false;
      if (state.activeTabId === tab.id) {
        finishLoadingBar();
        setReloadButtonState(false);
        updateNavButtons(tab);
      }
    });

    webview.addEventListener('dom-ready', () => {
      tab.domReady = true;
      webview.classList.add('ready');
      if (tab.zoomLevel !== 0) {
        try { webview.setZoomLevel(tab.zoomLevel); } catch (_e) {}
      }
      if (tab.isMuted) {
        try { webview.setAudioMuted(true); } catch (_e) {}
      }
      if (tab.networkProfile && tab.networkProfile !== 'online') {
        const wcId = getTabWebContentsId(tab);
        if (wcId) window.omniDeck?.setNetworkProfile(wcId, tab.networkProfile).catch(() => {});
      }
      if (isNewTabPage(tab.url)) {
        const themeAttr = document.documentElement.getAttribute('data-theme') || 'dark';
        webview.executeJavaScript(`window.syncThemeToPage && window.syncThemeToPage(${JSON.stringify(themeAttr)});`).catch(() => {});
      }
    });

    webview.addEventListener('page-favicon-updated', (e) => {
      if (e.favicons && e.favicons.length > 0 && !isNewTabPage(tab.url)) {
        updateTabFavicon(tab, e.favicons[0]);
      }
    });

    const handleNav = (url, addHist) => {
      tab.url = url;
      tab.lastActiveAt = Date.now();
      if (isNewTabPage(url)) {
        tab.thumbnail = '';
        updateTabFavicon(tab, '');
        updateTabTitle(tab, 'rays.foundation');
      }
      if (state.activeTabId === tab.id) {
        syncAddressBar(tab);
        updateNavButtons(tab);
        window.OmniOverlays?.updateBookmarkStar();
      }
      if (addHist && !isNewTabPage(url) && tab.isolationMode !== 'ephemeral') {
        window.OmniOverlays?.addHistoryEntry(tab);
      }
      syncSplitSelect();
      scheduleMenuSync();
      persistSession();
    };

    webview.addEventListener('did-navigate', (e) => handleNav(e.url, true));
    webview.addEventListener('did-navigate-in-page', (e) => {
      if (e.isMainFrame) handleNav(e.url, false);
    });

    webview.addEventListener('page-title-updated', (e) => {
      if (e.title) updateTabTitle(tab, e.title);
    });

    webview.addEventListener('media-started-playing', () => {
      tab.isPlayingAudio = true;
      updateAudioIndicator(tab);
    });

    webview.addEventListener('media-paused', () => {
      tab.isPlayingAudio = false;
      updateAudioIndicator(tab);
    });

    webview.addEventListener('found-in-page', (e) => {
      if (state.activeTabId === tab.id && e.result) {
        const active = e.result.activeMatchOrdinal || 0;
        const total = e.result.matches || 0;
        dom.findMatches.textContent = `${active} / ${total}`;
      }
    });

    webview.addEventListener('did-fail-load', (e) => {
      if (!e.isMainFrame || e.errorCode === -3) return;
      tab.isLoading = false;
      tab.lastError = {
        code: e.errorCode,
        description: e.errorDescription || 'Connection failed',
        url: e.validatedURL || tab.url
      };
      if (state.activeTabId === tab.id) {
        finishLoadingBar();
        setReloadButtonState(false);
        showErrorOverlay(tab);
      }
    });

    webview.addEventListener('render-process-gone', () => {
      tab.isLoading = false;
      tab.lastError = {
        code: -999,
        description: 'Tab renderer process crashed or ran out of memory.',
        url: tab.url
      };
      if (state.activeTabId === tab.id) showErrorOverlay(tab);
    });
  }

  function updateTabTitle(tab, rawTitle) {
    let display = isNewTabPage(tab.url) ? 'rays.foundation' : String(rawTitle || '').trim();
    if (!display) display = getRoleConfig(tab.role).label;
    tab.title = display;
    const titleEl = tab.tabEl.querySelector('.tab-title');
    if (titleEl) {
      titleEl.textContent = display;
      titleEl.title = `${display} — ${tab.partition}`;
    }
    if (tab.pinned) renderPinnedStrip();
    syncSplitSelect();
    scheduleMenuSync();
    persistSession();
  }

  function updateTabFavicon(tab, faviconUrl) {
    tab.favicon = faviconUrl;
    let img = tab.tabEl.querySelector('.tab-favicon');
    const dot = tab.tabEl.querySelector('.tab-role-dot');

    if (faviconUrl && (faviconUrl.startsWith('https://') || faviconUrl.startsWith('http://') || faviconUrl.startsWith('data:image/'))) {
      if (!img) {
        img = document.createElement('img');
        img.className = 'tab-favicon';
        img.alt = '';
        img.addEventListener('error', () => {
          img.hidden = true;
          if (dot) dot.hidden = false;
        });
        tab.tabEl.insertBefore(img, dot);
      }
      img.src = faviconUrl;
      img.hidden = false;
      if (dot) dot.hidden = true;
    } else {
      if (img) img.hidden = true;
      if (dot) dot.hidden = false;
    }
    if (tab.pinned) renderPinnedStrip();
  }

  function updateAudioIndicator(tab) {
    const btn = tab.tabEl.querySelector('.tab-audio-btn');
    if (!btn) return;
    btn.hidden = !tab.isPlayingAudio && !tab.isMuted;
    btn.title = tab.isMuted ? 'Unmute tab audio' : 'Mute tab audio';
    btn.innerHTML = tab.isMuted
      ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="12" height="12"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>'
      : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="12" height="12"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/></svg>';
  }

  function toggleTabMute(tab) {
    tab.isMuted = !tab.isMuted;
    if (tab.webview && tab.domReady) {
      try { tab.webview.setAudioMuted(tab.isMuted); } catch (_e) {}
    }
    updateAudioIndicator(tab);
  }

  function sleepTab(tab) {
    if (!tab || tab.isSleeping || tab.id === state.activeTabId || tab.id === state.splitSecondaryTabId) return;
    if (tab.isPlayingAudio || isNewTabPage(tab.url)) return;
    tab.isSleeping = true;
    tab.isLoading = false;
    tab.domReady = false;
    if (tab.webview) {
      tab.webview.remove();
      tab.webview = null;
    }
    tab.tabEl.classList.add('sleeping');
    window.OmniOverlays?.showToast(`Slept "${tab.title}" to free RAM`, 'info');
  }

  function wakeTab(tab) {
    if (!tab || !tab.isSleeping) return;
    tab.isSleeping = false;
    tab.lastActiveAt = Date.now();
    tab.tabEl.classList.remove('sleeping');
    const wv = createWebviewElement(tab);
    if (tab.id === state.activeTabId) {
      wv.classList.add('active');
      dom.sleepOverlay.hidden = true;
    } else if (state.isSplitMode && tab.id === state.splitSecondaryTabId) {
      wv.classList.add('split-secondary');
    }
  }

  function startAutoSleepLoop() {
    setInterval(() => {
      if (!state.autoSleepEnabled) return;
      const now = Date.now();
      state.tabs.forEach((tab) => {
        if (tab.pinned || tab.isSleeping || tab.id === state.activeTabId || tab.id === state.splitSecondaryTabId) return;
        if (tab.isPlayingAudio || isNewTabPage(tab.url)) return;
        if (now - tab.lastActiveAt >= AUTO_SLEEP_MS) sleepTab(tab);
      });
    }, 60_000);
  }

  function showErrorOverlay(tab) {
    if (!tab.lastError) {
      dom.errorOverlay.hidden = true;
      return;
    }
    const friendly = tab.lastError.description === 'ERR_CONNECTION_REFUSED'
      ? 'Local or remote server refused connection. Is your dev server running?'
      : tab.lastError.description === 'ERR_INTERNET_DISCONNECTED'
        ? 'No internet connection detected.'
        : tab.lastError.description;

    dom.errorTitle.textContent = tab.lastError.code === -999 ? 'Tab Crashed' : 'Could not load page';
    dom.errorDesc.textContent = friendly;
    dom.errorUrl.textContent = tab.lastError.url || tab.url;
    dom.sleepOverlay.hidden = true;
    dom.errorOverlay.hidden = false;
  }

  function setReloadButtonState(loading) {
    dom.reloadIcon.hidden = loading;
    dom.stopIcon.hidden = !loading;
    dom.navReloadBtn.title = loading ? 'Stop Loading' : 'Reload [Cmd+R]';
  }

  function syncAddressBar(tab) {
    if (isNewTabPage(tab.url)) {
      dom.addressInput.value = '';
      dom.addressInput.placeholder = 'Search or enter address';
      dom.securityBadgeBtn.className = 'url-security-icon';
    } else {
      dom.addressInput.value = tab.url || '';
      const isSecure = tab.url.startsWith('https://');
      const isLocal = /^http:\/\/(localhost|127\.0\.0\.1|\[::1\])/i.test(tab.url);
      dom.securityBadgeBtn.className = `url-security-icon ${isSecure || isLocal ? 'secure' : 'insecure'}`;
    }
  }

  function updateNetworkBadge(tab) {
    if (!dom.networkBadgeBtn) return;
    const profile = tab?.networkProfile || 'online';
    if (profile === 'online') {
      dom.networkBadgeBtn.hidden = true;
    } else {
      dom.networkBadgeBtn.textContent = profile.replace('-', ' ').toUpperCase();
      dom.networkBadgeBtn.hidden = false;
    }
  }

  function updateZoomBadge(tab) {
    const pct = Math.round(Math.pow(1.2, tab.zoomLevel || 0) * 100);
    if (pct === 100) {
      dom.zoomBadgeBtn.hidden = true;
    } else {
      dom.zoomBadgeBtn.textContent = `${pct}%`;
      dom.zoomBadgeBtn.hidden = false;
    }
  }

  function updateNavButtons(tab) {
    if (!tab?.webview || !tab.domReady) {
      dom.navBackBtn.disabled = true;
      dom.navForwardBtn.disabled = true;
      return;
    }
    try {
      dom.navBackBtn.disabled = !tab.webview.canGoBack();
      dom.navForwardBtn.disabled = !tab.webview.canGoForward();
    } catch (_e) {
      dom.navBackBtn.disabled = true;
      dom.navForwardBtn.disabled = true;
    }
  }

  function syncToolbar(tab) {
    if (!tab) return;
    const roleCfg = getRoleConfig(tab.role);
    const color = validateHexColor(roleCfg.color);
    syncAddressBar(tab);
    updateZoomBadge(tab);
    updateNetworkBadge(tab);

    dom.roleSelector.value = state.roles[tab.role] ? tab.role : '';
    dom.roleSelectWrapper.style.setProperty('--current-role-color', color);
    dom.roleSelectLabel.textContent = roleCfg.label;
    dom.isolationBadge.textContent = getModeBadgeText(tab.isolationMode);
    dom.isolationBadge.hidden = tab.isolationMode === 'pilot';
    dom.isolationBadge.title = `Partition: ${tab.partition}`;

    setReloadButtonState(Boolean(tab.isLoading));
    if (tab.isLoading) startLoadingBar();
    else finishLoadingBar();

    updateNavButtons(tab);
    window.OmniOverlays?.updateBookmarkStar();

    if (tab.isSleeping) {
      dom.sleepTitle.textContent = `"${tab.title}" is sleeping`;
      dom.sleepUrl.textContent = `${displayUrl(tab.url)} (${tab.partition})`;
      dom.sleepOverlay.hidden = false;
      dom.errorOverlay.hidden = true;
    } else if (tab.lastError) {
      showErrorOverlay(tab);
    } else {
      dom.sleepOverlay.hidden = true;
      dom.errorOverlay.hidden = true;
    }

    if (dom.splitLeftDot) dom.splitLeftDot.style.background = color;
    if (dom.splitLeftLabel) dom.splitLeftLabel.textContent = `${roleCfg.label} · ${tab.title}`;
  }

  function activateTab(tabId) {
    const target = state.tabs.find((t) => t.id === tabId);
    if (!target) return;

    const previous = getActiveTab();
    if (previous && previous.id !== tabId) {
      previous.lastActiveAt = Date.now();
      captureTabThumbnail(previous);
    }

    state.activeTabId = tabId;
    target.lastActiveAt = Date.now();

    state.tabs.forEach((t) => {
      const isAct = t.id === tabId;
      t.tabEl.classList.toggle('active', isAct);
      t.tabEl.setAttribute('aria-selected', String(isAct));
      if (t.webview) t.webview.classList.toggle('active', isAct);
    });

    renderPinnedStrip();
    syncIsolatedEmpty();
    if (state.isSplitMode) syncSplitView();
    syncToolbar(target);
    scheduleMenuSync();
    persistSession();
    target.tabEl.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  function closeTab(tabId) {
    const idx = state.tabs.findIndex((t) => t.id === tabId);
    if (idx === -1) return;

    const tab = state.tabs[idx];
    if (state.tabs.length === 1) {
      tab.lastError = null;
      if (tab.isSleeping) wakeTab(tab);
      tab.webview?.loadURL(DEFAULT_URL);
      return;
    }

    if (tab.webview) {
      tab.webview.remove();
      tab.webview = null;
    }
    tab.tabEl.remove();
    state.tabs.splice(idx, 1);

    if (state.splitSecondaryTabId === tabId) state.splitSecondaryTabId = null;

    if (state.activeTabId === tabId) {
      const next = state.tabs[idx] || state.tabs[idx - 1] || state.tabs[0];
      if (next) activateTab(next.id);
    }

    renderPinnedStrip();
    syncIsolatedEmpty();
    if (state.isSplitMode) syncSplitView();
    syncSplitSelect();
    scheduleMenuSync();
    persistSession();
  }

  function applyTabVisualRole(tab) {
    const cfg = getRoleConfig(tab.role);
    const color = validateHexColor(cfg.color);
    tab.tabEl.style.setProperty('--role-color', color);
    let pill = tab.tabEl.querySelector('.tab-role-pill');
    const text = tab.isolationMode === 'pilot'
      ? ''
      : (tab.isolationMode === 'ephemeral' ? 'Temp' : cfg.label);
    if (!text) {
      if (pill) pill.remove();
    } else if (pill) {
      pill.textContent = text;
    } else {
      pill = document.createElement('span');
      pill.className = 'tab-role-pill';
      pill.textContent = text;
      const audioBtn = tab.tabEl.querySelector('.tab-audio-btn');
      tab.tabEl.insertBefore(pill, audioBtn);
    }
    const targetList = getTabContainer(tab);
    if (tab.tabEl.parentElement !== targetList) targetList.appendChild(tab.tabEl);
    syncIsolatedEmpty();
    if (tab.pinned) renderPinnedStrip();
  }

  function recreateTabWithPartition(tab, newRole, newMode) {
    const newPartition = getPartitionForMode(newRole, newMode, tab.suffix);
    tab.role = newRole;
    tab.isolationMode = newMode;
    tab.partition = newPartition;
    tab.lastError = null;
    applyTabVisualRole(tab);

    if (tab.webview) {
      const wasActive = tab.id === state.activeTabId;
      const wasSecondary = state.isSplitMode && tab.id === state.splitSecondaryTabId;
      tab.webview.remove();
      const wv = createWebviewElement(tab);
      if (wasActive) wv.classList.add('active');
      if (wasSecondary) wv.classList.add('split-secondary');
    }
    if (tab.id === state.activeTabId) syncToolbar(tab);
    syncSplitSelect();
    scheduleMenuSync();
    persistSession();
  }

  function requestRoleChange(tab, newRole) {
    if (!tab || !newRole || newRole === tab.role) return;
    if (isNewTabPage(tab.url)) {
      recreateTabWithPartition(tab, newRole, tab.isolationMode);
      window.OmniOverlays?.showToast(`Switched to ${getRoleConfig(newRole).label}`, 'info');
      return;
    }

    const nextCfg = getRoleConfig(newRole);
    state.pendingRoleSwitch = { tabId: tab.id, newRole };
    dom.roleSwitchDesc.textContent = `Moving this tab to "${nextCfg.label}" can either swap to an isolated session partition (reloading the page with fresh cookies) or just rename the badge while keeping the current session.`;
    window.OmniOverlays?.openModal(dom.roleSwitchModal);
  }

  function setTabZoom(direction) {
    const tab = getActiveTab();
    if (!tab?.webview || !tab.domReady) return;
    if (direction === 'reset') tab.zoomLevel = 0;
    else if (direction === 'in') tab.zoomLevel = Math.min(5, (tab.zoomLevel || 0) + 0.5);
    else if (direction === 'out') tab.zoomLevel = Math.max(-3, (tab.zoomLevel || 0) - 0.5);
    try { tab.webview.setZoomLevel(tab.zoomLevel); } catch (_e) {}
    updateZoomBadge(tab);
  }

  function toggleSplitView() {
    if (!state.isSplitMode && state.tabs.length < 2) {
      createTab({ role: getNextRole(), url: DEFAULT_URL, activate: false });
    }
    state.isSplitMode = !state.isSplitMode;
    dom.splitViewBtn.classList.toggle('active', state.isSplitMode);
    dom.splitViewBtn.setAttribute('aria-pressed', String(state.isSplitMode));
    dom.webviewContainer.classList.toggle('split-mode', state.isSplitMode);
    dom.splitBar.hidden = !state.isSplitMode;
    dom.splitDivider.hidden = !state.isSplitMode || state.isPhoneMode;
    syncSplitView();
  }

  function syncSplitSelect() {
    if (!dom.splitTabSelect) return;
    dom.splitTabSelect.innerHTML = '';
    state.tabs
      .filter((t) => t.id !== state.activeTabId)
      .forEach((t) => {
        const opt = document.createElement('option');
        opt.value = t.id;
        opt.textContent = `[${getRoleConfig(t.role).label}] ${t.title}`;
        dom.splitTabSelect.appendChild(opt);
      });
    if (state.splitSecondaryTabId) dom.splitTabSelect.value = state.splitSecondaryTabId;
  }

  function syncSplitView() {
    if (!state.isSplitMode) {
      state.tabs.forEach((t) => {
        t.tabEl.classList.remove('split-secondary');
        t.webview?.classList.remove('split-secondary');
      });
      dom.splitDivider.hidden = true;
      return;
    }

    let secondary = state.tabs.find((t) => t.id === state.splitSecondaryTabId && t.id !== state.activeTabId);
    if (!secondary) {
      secondary = state.tabs.find((t) => t.id !== state.activeTabId) || null;
      state.splitSecondaryTabId = secondary ? secondary.id : null;
    }
    if (secondary?.isSleeping) wakeTab(secondary);

    state.tabs.forEach((t) => {
      const isSec = Boolean(secondary && t.id === secondary.id);
      t.tabEl.classList.toggle('split-secondary', isSec);
      t.webview?.classList.toggle('split-secondary', isSec);
    });

    dom.splitDivider.hidden = state.isPhoneMode;
    dom.webviewContainer.style.setProperty('--split-ratio', `${state.splitRatio}%`);
    syncSplitSelect();
    const active = getActiveTab();
    if (active) syncToolbar(active);
  }

  function initSplitControls() {
    dom.splitTabSelect?.addEventListener('change', (e) => {
      state.splitSecondaryTabId = e.target.value;
      syncSplitView();
    });

    dom.splitSwapBtn?.addEventListener('click', () => {
      if (!state.splitSecondaryTabId) return;
      const oldActive = state.activeTabId;
      const oldSec = state.splitSecondaryTabId;
      state.splitSecondaryTabId = oldActive;
      activateTab(oldSec);
    });

    dom.splitCloseBtn?.addEventListener('click', () => {
      if (state.isSplitMode) toggleSplitView();
    });

    dom.splitDivider?.addEventListener('mousedown', (e) => {
      e.preventDefault();
      document.body.classList.add('resizing-split');
      const onMove = (mv) => {
        const rect = dom.webviewContainer.getBoundingClientRect();
        const pct = Math.max(20, Math.min(80, ((mv.clientX - rect.left) / rect.width) * 100));
        state.splitRatio = Math.round(pct);
        dom.webviewContainer.style.setProperty('--split-ratio', `${state.splitRatio}%`);
      };
      const onUp = () => {
        document.body.classList.remove('resizing-split');
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
      };
      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
    });
  }

  function applyWorkspaceTemplate(template) {
    if (!template || !Array.isArray(template.tabs) || template.tabs.length === 0) return;
    template.tabs.forEach((item) => {
      if (item.label || item.color) {
        const existing = state.roles[item.role] || {};
        state.roles[item.role] = {
          color: validateHexColor(item.color || existing.color || '#38bdf8'),
          label: item.label || existing.label || item.role,
          desc: existing.desc || ''
        };
      }
      createTab({
        role: item.role,
        isolationMode: item.isolationMode || 'tab',
        url: item.url || DEFAULT_URL,
        pinned: Boolean(item.pinned),
        activate: false
      });
    });
    writeStorage('rays_roles', state.roles);
    window.OmniOverlays?.populateRoleSelector(getActiveTab()?.role || 'RoleA');
    window.OmniOverlays?.showToast(`Opened template "${template.name}"`, 'success');
    if (template.tabs.length >= 2 && !state.isSplitMode) {
      activateTab(state.tabs[state.tabs.length - template.tabs.length].id);
      toggleSplitView();
    }
  }

  function restoreSessionOrDefault() {
    if (state.restoreSessionEnabled) {
      const saved = readStorage('rays_session_tabs', []);
      if (Array.isArray(saved) && saved.length > 0) {
        let activeTabRef = null;
        let firstBlankPilotRef = null;
        saved.slice(0, MAX_TABS).forEach((item) => {
          const url = (!item?.url || item.url === 'rays.foundation') ? DEFAULT_URL : (safeHttpUrl(item.url) || DEFAULT_URL);
          const mode = ['pilot', 'tab', 'role'].includes(item?.isolationMode) ? item.isolationMode : 'pilot';
          const pinned = Boolean(item?.pinned);
          const isBlankPilot = mode === 'pilot' && url === DEFAULT_URL && !pinned;
          if (isBlankPilot && firstBlankPilotRef) {
            if (item?.active && !activeTabRef) activeTabRef = firstBlankPilotRef;
            return;
          }
          const created = createTab({
            role: item?.role || (mode === 'pilot' ? 'Pilot' : 'RoleA'),
            isolationMode: mode,
            url,
            pinned,
            activate: false
          });
          if (isBlankPilot && created) firstBlankPilotRef = created;
          if (created && item?.active) activeTabRef = created;
        });
        if (state.tabs.length > 0) {
          activateTab((activeTabRef || state.tabs[0]).id);
          return;
        }
      }
    }
    createTab({ role: 'Pilot', url: DEFAULT_URL, isolationMode: 'pilot', activate: true });
  }

  function attachDragListeners(tabEl, tabId) {
    let lastHighlighted = null;
    const clearHighlight = () => {
      if (lastHighlighted) {
        lastHighlighted.classList.remove('drag-over-before', 'drag-over-after');
        lastHighlighted = null;
      }
    };

    tabEl.addEventListener('dragstart', (e) => {
      state.draggedTabId = tabId;
      tabEl.classList.add('dragging');
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', tabId);
    });

    tabEl.addEventListener('dragend', () => {
      tabEl.classList.remove('dragging');
      clearHighlight();
      state.draggedTabId = null;
    });

    tabEl.addEventListener('dragover', (e) => {
      e.preventDefault();
      if (!state.draggedTabId || state.draggedTabId === tabId) return;
      const rect = tabEl.getBoundingClientRect();
      const before = state.layout === 'topstrip'
        ? e.clientX < rect.left + rect.width / 2
        : e.clientY < rect.top + rect.height / 2;
      clearHighlight();
      tabEl.classList.add(before ? 'drag-over-before' : 'drag-over-after');
      lastHighlighted = tabEl;
    });

    tabEl.addEventListener('dragleave', clearHighlight);

    tabEl.addEventListener('drop', (e) => {
      e.preventDefault();
      clearHighlight();
      const srcId = state.draggedTabId;
      if (!srcId || srcId === tabId) return;
      const rect = tabEl.getBoundingClientRect();
      const insertBefore = state.layout === 'topstrip'
        ? e.clientX < rect.left + rect.width / 2
        : e.clientY < rect.top + rect.height / 2;
      reorderTabs(srcId, tabId, insertBefore);
    });
  }

  function reorderTabs(sourceId, targetId, before) {
    const srcIdx = state.tabs.findIndex((t) => t.id === sourceId);
    if (srcIdx === -1) return;
    const [moved] = state.tabs.splice(srcIdx, 1);
    let tgtIdx = state.tabs.findIndex((t) => t.id === targetId);
    if (tgtIdx === -1) return;
    if (!before) tgtIdx += 1;
    state.tabs.splice(tgtIdx, 0, moved);

    const tgtEl = document.getElementById(`tab-item-${targetId}`);
    if (tgtEl && tgtEl.parentElement) tgtEl.parentElement.insertBefore(moved.tabEl, before ? tgtEl : tgtEl.nextSibling);
    scheduleMenuSync();
    persistSession();
  }

  function switchToTabIndex(index) {
    if (state.tabs.length === 0) return;
    const idx = index === -1 ? state.tabs.length - 1 : Math.min(state.tabs.length - 1, Math.max(0, index));
    activateTab(state.tabs[idx].id);
  }

  function cycleActiveTab(dir) {
    if (state.tabs.length <= 1) return;
    const cur = state.tabs.findIndex((t) => t.id === state.activeTabId);
    const next = (cur + dir + state.tabs.length) % state.tabs.length;
    activateTab(state.tabs[next].id);
  }

  window.OmniTabs = {
    getActiveTab,
    getRoleConfig,
    getTabWebContentsId,
    getNextRole,
    createTab,
    activateTab,
    closeTab,
    togglePinTab,
    sleepTab,
    wakeTab,
    toggleTabMute,
    applyTabVisualRole,
    recreateTabWithPartition,
    requestRoleChange,
    setTabZoom,
    updateNetworkBadge,
    captureTabThumbnail,
    applyWorkspaceTemplate,
    restoreSessionOrDefault,
    persistSession,
    syncToolbar,
    toggleSplitView,
    syncSplitView,
    initSplitControls,
    switchToPilot,
    switchToTabIndex,
    cycleActiveTab,
    scheduleMenuSync,
    startAutoSleepLoop
  };
})();
