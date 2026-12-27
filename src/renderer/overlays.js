/* Rays OmniDeck — Dev Power Panel, Command Palette, Find, Downloads, Overview, TLS & Context Menus */

(function () {
  const {
    DEFAULT_URL,
    BUILT_IN_TEMPLATES,
    escapeHtml,
    validateHexColor,
    safeHttpUrl,
    isNewTabPage,
    displayUrl,
    formatShortcut,
    validateWorkspaceTemplate,
    readStorage,
    writeStorage,
    removeStorage,
    formatBytes
  } = window.OmniUtils;
  const { DEV_PORTS, state, dom } = window.OmniState;

  function openModal(el) {
    if (el) el.hidden = false;
  }

  function closeModal(el) {
    if (el) el.hidden = true;
  }

  function closeTransientPopovers() {
    dom.moreMenuDropdown.hidden = true;
    dom.moreMenuBtn.setAttribute('aria-expanded', 'false');
    dom.downloadsPopover.hidden = true;
    dom.downloadsBtn.setAttribute('aria-expanded', 'false');
    dom.sslCertPopover.hidden = true;
    dom.searchSuggestions.hidden = true;
    dom.tabContextMenu.hidden = true;
  }

  function showToast(message, type = 'info') {
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.innerHTML = `
      <span>${escapeHtml(message)}</span>
      <button type="button" class="toast-close" aria-label="Dismiss">&times;</button>
    `;
    let closed = false;
    const dismiss = () => {
      if (closed) return;
      closed = true;
      toast.classList.add('dismissing');
      setTimeout(() => toast.remove(), 200);
    };
    toast.querySelector('.toast-close').addEventListener('click', dismiss);
    dom.toastContainer.appendChild(toast);
    setTimeout(dismiss, 3200);
  }

  /* ================= Universal Bookmarks ================= */
  function getBookmarks() {
    const data = readStorage('rays_bookmarks', []);
    return Array.isArray(data) ? data : [];
  }

  function updateBookmarkStar() {
    const tab = window.OmniTabs.getActiveTab();
    const canBookmark = Boolean(tab && !isNewTabPage(tab.url) && safeHttpUrl(tab.url));
    const saved = canBookmark && getBookmarks().some((b) => b.url === tab.url);
    dom.bookmarkStarBtn.classList.toggle('bookmarked', saved);
    dom.bookmarkStarBtn.style.opacity = canBookmark ? '1' : '0.4';
    dom.bookmarkStarBtn.title = saved
      ? `Remove Bookmark [${formatShortcut('⌘D')}]`
      : `Bookmark Active Tab [${formatShortcut('⌘D')}]`;
  }

  function toggleBookmarkActiveTab() {
    const tab = window.OmniTabs.getActiveTab();
    if (!tab || isNewTabPage(tab.url) || !safeHttpUrl(tab.url)) {
      showToast('Navigate to a web page to bookmark it', 'warning');
      return;
    }
    const list = getBookmarks().slice();
    const idx = list.findIndex((b) => b.url === tab.url);
    if (idx !== -1) {
      list.splice(idx, 1);
      writeStorage('rays_bookmarks', list);
      updateBookmarkStar();
      showToast('Bookmark removed', 'info');
    } else {
      list.unshift({
        id: `bm_${Date.now()}`,
        url: tab.url,
        title: tab.title || tab.url,
        role: tab.role
      });
      writeStorage('rays_bookmarks', list);
      updateBookmarkStar();
      showToast('Saved to Universal Bookmarks', 'success');
    }
    if (!dom.bookmarksModal.hidden) renderBookmarksList(dom.bookmarksSearchInput.value);
  }

  function renderBookmarksList(query = '') {
    const q = query.trim().toLowerCase();
    const items = getBookmarks().filter((b) => !q || `${b.title} ${b.url}`.toLowerCase().includes(q));
    if (items.length === 0) {
      dom.bookmarksList.innerHTML = `<div class="entry-empty">${q ? 'No matching bookmarks.' : 'No bookmarks saved yet.'}</div>`;
      return;
    }
    dom.bookmarksList.innerHTML = '';
    items.forEach((bm) => {
      const targetUrl = safeHttpUrl(bm.url);
      if (!targetUrl) return;
      const roleCfg = window.OmniTabs.getRoleConfig(bm.role);
      const row = document.createElement('div');
      row.className = 'entry-row';
      row.innerHTML = `
        <div class="entry-main">
          <div class="entry-title">${escapeHtml(bm.title || targetUrl)}</div>
          <div class="entry-url">${escapeHtml(targetUrl)}</div>
        </div>
        <span class="tab-role-pill" style="--role-color:${validateHexColor(roleCfg.color)}">${escapeHtml(roleCfg.label)}</span>
        <button type="button" class="entry-delete-btn" aria-label="Delete bookmark">&times;</button>
      `;
      row.addEventListener('click', (e) => {
        if (e.target.closest('.entry-delete-btn')) {
          e.stopPropagation();
          writeStorage('rays_bookmarks', getBookmarks().filter((x) => x.id !== bm.id));
          renderBookmarksList(dom.bookmarksSearchInput.value);
          updateBookmarkStar();
          return;
        }
        const active = window.OmniTabs.getActiveTab();
        if (active) {
          if (active.isSleeping) window.OmniTabs.wakeTab(active);
          active.webview?.loadURL(targetUrl);
        }
        closeModal(dom.bookmarksModal);
      });
      dom.bookmarksList.appendChild(row);
    });
  }

  /* ================= Browsing History ================= */
  function getHistory() {
    const data = readStorage('rays_history', []);
    return Array.isArray(data) ? data : [];
  }

  function addHistoryEntry(tab) {
    const targetUrl = safeHttpUrl(tab?.url);
    if (!targetUrl) return;
    const list = getHistory().slice();
    if (list[0]?.url === targetUrl) return;
    const cfg = window.OmniTabs.getRoleConfig(tab.role);
    list.unshift({
      id: `h_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      url: targetUrl,
      title: tab.title && tab.title !== 'Loading...' ? tab.title : targetUrl,
      role: cfg.label,
      roleColor: validateHexColor(cfg.color),
      timestamp: Date.now()
    });
    writeStorage('rays_history', list.slice(0, 500));
  }

  function renderHistoryList(query = '') {
    const q = query.trim().toLowerCase();
    const items = getHistory().filter((h) => !q || `${h.title} ${h.url} ${h.role}`.toLowerCase().includes(q));
    if (items.length === 0) {
      dom.historyList.innerHTML = `<div class="entry-empty">${q ? 'No matching history.' : 'No browsing history recorded yet.'}</div>`;
      return;
    }
    dom.historyList.innerHTML = '';
    items.slice(0, 150).forEach((item) => {
      const targetUrl = safeHttpUrl(item.url);
      if (!targetUrl) return;
      const time = new Date(item.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      const row = document.createElement('div');
      row.className = 'entry-row';
      row.innerHTML = `
        <div class="entry-main">
          <div class="entry-title">${escapeHtml(item.title || targetUrl)}</div>
          <div class="entry-url">${escapeHtml(targetUrl)}</div>
        </div>
        <span class="tab-role-pill" style="--role-color:${validateHexColor(item.roleColor)}">${escapeHtml(item.role)}</span>
        <span class="entry-time">${escapeHtml(time)}</span>
        <button type="button" class="entry-delete-btn" aria-label="Remove entry">&times;</button>
      `;
      row.addEventListener('click', (e) => {
        if (e.target.closest('.entry-delete-btn')) {
          e.stopPropagation();
          writeStorage('rays_history', getHistory().filter((x) => x.id !== item.id));
          renderHistoryList(dom.historySearchInput.value);
          return;
        }
        const active = window.OmniTabs.getActiveTab();
        if (active) {
          if (active.isSleeping) window.OmniTabs.wakeTab(active);
          active.webview?.loadURL(targetUrl);
        }
        closeModal(dom.historyModal);
      });
      dom.historyList.appendChild(row);
    });
  }

  /* ================= Dev Power Panel (Cookies / Storage / Headers & Net / Workspace) ================= */
  let cachedCookies = [];

  function switchDevPanelTab(tabName) {
    state.activeDpTab = tabName;
    document.querySelectorAll('[data-dp-tab]').forEach((btn) => {
      const isAct = btn.dataset.dpTab === tabName;
      btn.classList.toggle('active', isAct);
      btn.setAttribute('aria-selected', String(isAct));
    });
    ['cookies', 'storage', 'network', 'workspace'].forEach((name) => {
      const panel = document.getElementById(`dp-panel-${name}`);
      if (panel) panel.hidden = name !== tabName;
    });
    if (dom.cookieCountLabel) dom.cookieCountLabel.hidden = tabName !== 'cookies';

    const active = window.OmniTabs.getActiveTab();
    if (!active) return;
    if (tabName === 'storage') loadStorageInspector(active);
    if (tabName === 'network') loadHeadersAndNetwork(active);
    if (tabName === 'workspace') renderWorkspaceTemplates();
  }

  async function openCookiesModal(tab, initialSection = 'cookies') {
    if (!tab) return;
    dom.cookiePartitionLabel.textContent = `${tab.partition} (${window.OmniTabs.getRoleConfig(tab.role).label})`;
    dom.cookieSearchInput.value = '';
    dom.cookieList.innerHTML = '<div class="entry-empty">Loading partition cookies...</div>';
    document.querySelectorAll('.iso-option').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.iso === tab.isolationMode);
    });
    openModal(dom.cookieModal);
    switchDevPanelTab(initialSection);

    cachedCookies = (await window.omniDeck?.getPartitionCookies(tab.partition)) || [];
    renderCookies(tab, '');
  }

  function renderCookies(tab, query = '') {
    const q = query.trim().toLowerCase();
    const filtered = cachedCookies.filter((c) => !q || `${c.name} ${c.domain}`.toLowerCase().includes(q));
    dom.cookieCountLabel.textContent = `${filtered.length} / ${cachedCookies.length} cookies`;
    if (filtered.length === 0) {
      dom.cookieList.innerHTML = '<div class="entry-empty">No cookies stored in this partition.</div>';
      return;
    }
    dom.cookieList.innerHTML = '';
    filtered.forEach((c) => {
      const row = document.createElement('div');
      row.className = 'entry-row';
      row.innerHTML = `
        <div class="entry-main">
          <div class="entry-title">${escapeHtml(c.name)}</div>
          <div class="entry-url">${escapeHtml(c.domain)}${escapeHtml(c.path || '/')}</div>
        </div>
        <div class="entry-flags">
          ${c.secure ? '<span class="flag-pill secure">SECURE</span>' : ''}
          ${c.httpOnly ? '<span class="flag-pill httponly">HTTPONLY</span>' : ''}
        </div>
        <button type="button" class="entry-delete-btn" title="Delete cookie" aria-label="Delete cookie">&times;</button>
      `;
      row.querySelector('.entry-delete-btn').addEventListener('click', async (e) => {
        e.stopPropagation();
        const host = String(c.domain || '').replace(/^\./, '');
        const cookieUrl = `${c.secure ? 'https' : 'http'}://${host}${c.path || '/'}`;
        const res = await window.omniDeck?.removeCookie(tab.partition, cookieUrl, c.name);
        if (res?.success) {
          cachedCookies = cachedCookies.filter((x) => !(x.name === c.name && x.domain === c.domain && x.path === c.path));
          renderCookies(tab, dom.cookieSearchInput.value);
          showToast(`Removed cookie "${c.name}"`, 'info');
        }
      });
      dom.cookieList.appendChild(row);
    });
  }

  async function loadStorageInspector(tab) {
    dom.storageList.innerHTML = '<div class="entry-empty">Reading web storage...</div>';
    const wcId = window.OmniTabs.getTabWebContentsId(tab);
    if (!wcId || isNewTabPage(tab.url)) {
      dom.storageOriginLabel.textContent = 'Navigate to an http(s) site to inspect storage';
      dom.storageList.innerHTML = '<div class="entry-empty">No external origin loaded in this tab.</div>';
      return;
    }
    const dump = await window.omniDeck?.dumpStorage(wcId);
    dom.storageOriginLabel.textContent = dump?.origin || displayUrl(tab.url);
    const localItems = dump?.local || [];
    const sessItems = dump?.session || [];
    if (localItems.length === 0 && sessItems.length === 0) {
      dom.storageList.innerHTML = '<div class="entry-empty">Both localStorage and sessionStorage are empty.</div>';
      return;
    }
    dom.storageList.innerHTML = '';
    const renderSection = (label, kind, rows) => {
      if (rows.length === 0) return;
      const head = document.createElement('div');
      head.className = 'storage-section-label';
      head.textContent = `${label} (${rows.length})`;
      dom.storageList.appendChild(head);
      rows.forEach((entry) => {
        const row = document.createElement('div');
        row.className = 'entry-row';
        row.innerHTML = `
          <div class="entry-main">
            <div class="entry-title">${escapeHtml(entry.key)}</div>
            <div class="entry-url">${escapeHtml(entry.value)}</div>
          </div>
          <button type="button" class="entry-delete-btn" title="Delete key" aria-label="Delete storage key">&times;</button>
        `;
        row.querySelector('.entry-delete-btn').addEventListener('click', async () => {
          await window.omniDeck?.removeStorageKey(wcId, kind, entry.key);
          loadStorageInspector(tab);
        });
        dom.storageList.appendChild(row);
      });
    };
    renderSection('localStorage', 'local', localItems);
    renderSection('sessionStorage', 'session', sessItems);
  }

  async function loadHeadersAndNetwork(tab) {
    dom.networkProfileSelect.value = tab.networkProfile || 'online';
    const rules = (await window.omniDeck?.getPartitionHeaders(tab.partition)) || [];
    renderHeadersList(tab, rules);
  }

  function renderHeadersList(tab, rules) {
    if (!rules || rules.length === 0) {
      dom.headersList.innerHTML = '<div class="entry-empty">No custom headers configured for this partition.</div>';
      return;
    }
    dom.headersList.innerHTML = '';
    rules.forEach((rule, idx) => {
      const row = document.createElement('div');
      row.className = 'header-row';
      row.innerHTML = `
        <input type="checkbox" ${rule.enabled ? 'checked' : ''} aria-label="Enable header">
        <span class="entry-main"><code>${escapeHtml(rule.name)}: ${escapeHtml(rule.value)}</code></span>
        <button type="button" class="entry-delete-btn" aria-label="Remove header">&times;</button>
      `;
      row.querySelector('input').addEventListener('change', async (e) => {
        const next = rules.map((r, i) => (i === idx ? { ...r, enabled: e.target.checked } : r));
        const res = await window.omniDeck?.setPartitionHeaders(tab.partition, next);
        if (res?.success) renderHeadersList(tab, res.headers);
      });
      row.querySelector('.entry-delete-btn').addEventListener('click', async () => {
        const next = rules.filter((_, i) => i !== idx);
        const res = await window.omniDeck?.setPartitionHeaders(tab.partition, next);
        if (res?.success) renderHeadersList(tab, res.headers);
      });
      dom.headersList.appendChild(row);
    });
  }

  function renderWorkspaceTemplates() {
    dom.workspaceTemplatesList.innerHTML = '';
    BUILT_IN_TEMPLATES.forEach((tpl) => {
      const row = document.createElement('div');
      row.className = 'entry-row';
      row.innerHTML = `
        <div class="entry-main">
          <div class="entry-title">${escapeHtml(tpl.name)}</div>
          <div class="entry-url">${escapeHtml(tpl.desc)}</div>
        </div>
        <button type="button" class="btn-primary btn-sm">Launch</button>
      `;
      row.querySelector('button').addEventListener('click', () => {
        closeModal(dom.cookieModal);
        window.OmniTabs.applyWorkspaceTemplate(tpl);
      });
      dom.workspaceTemplatesList.appendChild(row);
    });
  }

  function exportCurrentWorkspace() {
    const payload = {
      name: 'OmniDeck Workspace',
      exportedAt: new Date().toISOString(),
      tabs: state.tabs.map((t) => {
        const cfg = window.OmniTabs.getRoleConfig(t.role);
        return {
          role: t.role,
          label: cfg.label,
          color: cfg.color,
          isolationMode: t.isolationMode,
          url: isNewTabPage(t.url) ? 'rays.foundation' : (safeHttpUrl(t.url) || 'rays.foundation'),
          pinned: Boolean(t.pinned)
        };
      })
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'omnideck-workspace.json';
    a.click();
    URL.revokeObjectURL(url);
    showToast('Exported omnideck-workspace.json', 'success');
  }

  /* ================= Extensions Manager ================= */
  async function loadExtensionsList() {
    if (!window.omniDeck?.listExtensions) return;
    const list = (await window.omniDeck.listExtensions()) || [];
    if (list.length === 0) {
      dom.extensionsList.innerHTML = '<div class="entry-empty">No extensions installed. Load any unpacked Chrome extension folder.</div>';
      return;
    }
    dom.extensionsList.innerHTML = '';
    list.forEach((ext) => {
      const row = document.createElement('div');
      row.className = 'entry-row';
      row.innerHTML = `
        <div class="entry-main">
          <div class="entry-title">${escapeHtml(ext.name)} <span class="muted-label">v${escapeHtml(ext.version || '1.0')}</span></div>
          <div class="entry-url">${escapeHtml(ext.description || ext.id)}</div>
        </div>
        <button type="button" class="modal-btn danger btn-sm">Remove</button>
      `;
      row.querySelector('button').addEventListener('click', async () => {
        await window.omniDeck.removeExtension(ext.id);
        showToast(`Removed "${ext.name}"`, 'info');
        loadExtensionsList();
      });
      dom.extensionsList.appendChild(row);
    });
  }

  /* ================= Role Editor ================= */
  function populateRoleSelector(selectedKey) {
    dom.roleSelector.innerHTML = '';
    Object.entries(state.roles).forEach(([key, cfg]) => {
      const opt = document.createElement('option');
      opt.value = key;
      opt.textContent = cfg.label;
      dom.roleSelector.appendChild(opt);
    });
    const createOpt = document.createElement('option');
    createOpt.value = '__NEW_ROLE__';
    createOpt.textContent = '+ New Custom Role...';
    dom.roleSelector.appendChild(createOpt);
    if (selectedKey && state.roles[selectedKey]) dom.roleSelector.value = selectedKey;
  }

  function openRoleEditorModal(roleKey = null) {
    state.editingRoleKey = roleKey;
    const existing = roleKey ? state.roles[roleKey] : null;
    dom.roleModalTitle.textContent = existing ? `Edit Role: ${existing.label}` : 'New Custom Role';
    dom.roleNameInput.value = existing ? existing.label : '';
    dom.roleDescInput.value = existing ? existing.desc || '' : '';
    state.selectedModalColor = existing ? validateHexColor(existing.color) : '#38bdf8';

    document.querySelectorAll('.color-choice').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.color === state.selectedModalColor);
    });
    const isCustom = Boolean(roleKey && !window.OmniState.DEFAULT_ROLE_CONFIGS[roleKey]);
    dom.deleteRoleBtn.hidden = !isCustom;
    openModal(dom.roleModal);
    dom.roleNameInput.focus();
  }

  function saveCustomRole() {
    const label = dom.roleNameInput.value.trim().slice(0, 32);
    if (!label) {
      showToast('Enter a role name', 'warning');
      return;
    }
    const key = state.editingRoleKey || label.replace(/[^a-zA-Z0-9_-]/g, '_') || `Role_${Date.now()}`;
    state.roles[key] = {
      color: validateHexColor(state.selectedModalColor),
      label,
      desc: dom.roleDescInput.value.trim().slice(0, 120)
    };
    writeStorage('rays_roles', state.roles);
    populateRoleSelector(key);

    state.tabs.forEach((t) => {
      if (t.role === key) window.OmniTabs.applyTabVisualRole(t);
    });
    const active = window.OmniTabs.getActiveTab();
    if (active) {
      if (!state.editingRoleKey) window.OmniTabs.requestRoleChange(active, key);
      else window.OmniTabs.syncToolbar(active);
    }
    closeModal(dom.roleModal);
    showToast(`Saved role "${label}"`, 'success');
  }

  /* ================= Tab Overview with Live Thumbnails ================= */
  async function toggleTabOverview() {
    if (!dom.tabOverviewOverlay.hidden) {
      dom.tabOverviewOverlay.hidden = true;
      return;
    }
    const active = window.OmniTabs.getActiveTab();
    if (active) await window.OmniTabs.captureTabThumbnail(active);
    dom.overviewSearchInput.value = '';
    renderTabOverview('');
    dom.tabOverviewOverlay.hidden = false;
    dom.overviewSearchInput.focus();
  }

  function renderTabOverview(query = '') {
    const q = query.trim().toLowerCase();
    const list = state.tabs.filter((t) => {
      if (!q) return true;
      const roleLabel = window.OmniTabs.getRoleConfig(t.role).label;
      return `${t.title} ${displayUrl(t.url)} ${roleLabel} ${t.partition}`.toLowerCase().includes(q);
    });
    dom.tabOverviewCount.textContent = `${state.tabs.length} Open Tabs`;
    dom.tabOverviewGrid.innerHTML = '';

    list.forEach((tab) => {
      const cfg = window.OmniTabs.getRoleConfig(tab.role);
      const isAct = tab.id === state.activeTabId;
      const card = document.createElement('div');
      card.className = `overview-tab-card ${isAct ? 'active-card' : ''}`;
      card.style.setProperty('--card-role-color', validateHexColor(cfg.color));
      card.innerHTML = `
        <div class="overview-card-header">
          <div class="overview-card-role-tag">
            <span class="overview-card-role-dot"></span>
            <span>${escapeHtml(cfg.label)}${tab.pinned ? ' · PIN' : ''}</span>
          </div>
          <button type="button" class="entry-delete-btn" aria-label="Close tab">&times;</button>
        </div>
        <div class="overview-card-thumb">
          ${tab.thumbnail ? `<img src="${tab.thumbnail}" alt="">` : `<span>${escapeHtml(tab.isSleeping ? 'SLEEPING' : displayUrl(tab.url))}</span>`}
        </div>
        <div>
          <div class="overview-card-title">${escapeHtml(tab.title || 'rays.foundation')}</div>
          <div class="overview-card-url">${escapeHtml(displayUrl(tab.url))}</div>
        </div>
      `;
      card.addEventListener('click', (e) => {
        if (e.target.closest('.entry-delete-btn')) {
          e.stopPropagation();
          window.OmniTabs.closeTab(tab.id);
          renderTabOverview(dom.overviewSearchInput.value);
          return;
        }
        window.OmniTabs.activateTab(tab.id);
        dom.tabOverviewOverlay.hidden = true;
      });
      dom.tabOverviewGrid.appendChild(card);
    });
  }

  /* ================= Command Palette (OS-aware shortcuts + clean URLs) ================= */
  let paletteItems = [];
  let paletteSelectedIdx = 0;

  function openCommandPalette() {
    closeTransientPopovers();
    dom.paletteInput.value = '';
    openModal(dom.commandPalette);
    renderPalette('');
    dom.paletteInput.focus();
  }

  function buildPaletteCatalog() {
    const active = window.OmniTabs.getActiveTab();
    const actions = [
      { group: 'Workspace', title: 'Jump to Pilot workspace', sub: formatShortcut('⌘⇧P'), run: () => window.OmniTabs.switchToPilot() },
      { group: 'Workspace', title: 'New Pilot tab', sub: formatShortcut('⌘T'), run: () => window.OmniTabs.createTab({ role: 'Pilot', isolationMode: 'pilot', url: DEFAULT_URL }) },
      { group: 'Workspace', title: 'New temporary tab', sub: formatShortcut('⌘⇧N'), run: () => window.OmniTabs.createTab({ isolationMode: 'ephemeral', url: DEFAULT_URL }) },
      { group: 'Workspace', title: 'New sandbox tab', sub: 'Isolated', run: () => window.OmniTabs.createTab({ isolationMode: 'tab', url: DEFAULT_URL }) },
      { group: 'View', title: 'Toggle split view', sub: formatShortcut('⌘⇧S'), run: () => window.OmniTabs.toggleSplitView() },
      { group: 'View', title: 'Toggle responsive viewport', sub: formatShortcut('⌘⇧M'), run: () => window.OmniApp.togglePhoneMode() },
      { group: 'View', title: 'Overview', sub: formatShortcut('⌘⇧O'), run: () => toggleTabOverview() },
      { group: 'View', title: 'Switch sidebar / top strip', sub: 'Layout', run: () => window.OmniApp.toggleLayout() },
      { group: 'View', title: 'Toggle light / dark appearance', sub: formatShortcut('⌘⇧T'), run: () => window.OmniApp.cycleTheme() },
      { group: 'Tools', title: 'Inspector: Cookies', sub: formatShortcut('⌘⇧C'), run: () => openCookiesModal(active, 'cookies') },
      { group: 'Tools', title: 'Inspector: Storage', sub: 'local & session', run: () => openCookiesModal(active, 'storage') },
      { group: 'Tools', title: 'Inspector: Headers & Network', sub: 'Request rules', run: () => openCookiesModal(active, 'network') },
      { group: 'Tools', title: 'Inspector: Workspace templates', sub: 'Export / Import', run: () => openCookiesModal(active, 'workspace') },
      { group: 'Tools', title: active?.pinned ? 'Unpin active tab' : 'Pin active tab', sub: 'Favorite', run: () => window.OmniTabs.togglePinTab(active) },
      { group: 'Tools', title: 'Find in page', sub: formatShortcut('⌘F'), run: () => openFindBar() },
      { group: 'Tools', title: 'Developer tools', sub: 'F12', run: () => active?.webview?.openDevTools() },
      { group: 'Tools', title: 'Sleep inactive tabs', sub: 'Memory', run: () => state.tabs.forEach((t) => window.OmniTabs.sleepTab(t)) }
    ];

    const tabs = state.tabs.map((t) => ({
      group: t.isolationMode === 'pilot' ? 'Pilot' : 'Isolated',
      title: t.title || 'rays.foundation',
      sub: displayUrl(t.url),
      run: () => window.OmniTabs.activateTab(t.id)
    }));

    const bookmarks = getBookmarks().slice(0, 10).map((b) => ({
      group: 'Bookmark',
      title: b.title || b.url,
      sub: b.url,
      run: () => {
        const u = safeHttpUrl(b.url);
        if (u && active) active.webview?.loadURL(u);
      }
    }));

    return [...tabs, ...actions, ...bookmarks];
  }

  function renderPalette(query) {
    const q = query.trim().toLowerCase();
    paletteItems = buildPaletteCatalog().filter((it) => !q || `${it.group} ${it.title} ${it.sub}`.toLowerCase().includes(q));
    if (q && (q.includes('.') || q.includes(':') || q.includes(' '))) {
      paletteItems.unshift({
        group: 'Navigate',
        title: `Go to / Search "${query.trim()}"`,
        sub: window.OmniUtils.resolveUrl(query.trim()),
        run: () => window.OmniTabs.getActiveTab()?.webview?.loadURL(window.OmniUtils.resolveUrl(query.trim()))
      });
    }
    paletteSelectedIdx = 0;
    dom.paletteResults.innerHTML = '';
    if (paletteItems.length === 0) {
      dom.paletteResults.innerHTML = '<div class="entry-empty">No matching commands or tabs.</div>';
      return;
    }
    paletteItems.slice(0, 16).forEach((item, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `palette-item ${idx === 0 ? 'selected' : ''}`;
      btn.setAttribute('role', 'option');
      btn.innerHTML = `
        <span class="palette-group">${escapeHtml(item.group)}</span>
        <span class="entry-main">
          <div class="entry-title">${escapeHtml(item.title)}</div>
          <div class="palette-sub">${escapeHtml(item.sub)}</div>
        </span>
      `;
      btn.addEventListener('click', () => {
        closeModal(dom.commandPalette);
        item.run();
      });
      dom.paletteResults.appendChild(btn);
    });
  }

  /* ================= Find in Page ================= */
  function openFindBar() {
    dom.findBar.hidden = false;
    dom.findInput.focus();
    dom.findInput.select();
  }

  function closeFindBar() {
    dom.findBar.hidden = true;
    dom.findMatches.textContent = '0 / 0';
    const active = window.OmniTabs.getActiveTab();
    if (active?.webview && active.domReady) {
      try { active.webview.stopFindInPage('clearSelection'); } catch (_e) {}
    }
  }

  function runFind(forward = true, findNext = false) {
    const query = dom.findInput.value;
    const active = window.OmniTabs.getActiveTab();
    if (!active?.webview || !active.domReady) return;
    if (!query) {
      dom.findMatches.textContent = '0 / 0';
      try { active.webview.stopFindInPage('clearSelection'); } catch (_e) {}
      return;
    }
    try { active.webview.findInPage(query, { forward, findNext }); } catch (_e) {}
  }

  /* ================= Downloads Popover ================= */
  function renderDownloads() {
    const list = Array.from(state.downloads.values()).sort((a, b) => b.startedAt - a.startedAt);
    const activeCount = list.filter((d) => d.state === 'progressing').length;
    dom.downloadsBadgeDot.hidden = activeCount === 0;
    if (list.length === 0) {
      dom.downloadsList.innerHTML = '<div class="entry-empty">No downloads yet.</div>';
      return;
    }
    dom.downloadsList.innerHTML = '';
    list.forEach((d) => {
      const pct = d.totalBytes > 0 ? Math.min(100, Math.round((d.receivedBytes / d.totalBytes) * 100)) : 0;
      const item = document.createElement('div');
      item.className = 'download-item';
      item.innerHTML = `
        <div class="download-row">
          <span class="download-name">${escapeHtml(d.filename)}</span>
          <span class="download-meta">${escapeHtml(d.state === 'progressing' ? `${pct}%` : d.state)}</span>
        </div>
        ${d.state === 'progressing' ? `<div class="download-bar"><div class="download-bar-fill" style="width:${pct}%"></div></div>` : ''}
        <div class="download-row">
          <span class="download-meta">${formatBytes(d.receivedBytes)}${d.totalBytes > 0 ? ` / ${formatBytes(d.totalBytes)}` : ''}</span>
          <div class="download-actions">
            ${d.state === 'progressing' ? '<button type="button" class="link-btn" data-act="cancel">Cancel</button>' : ''}
            ${d.state === 'completed' ? '<button type="button" class="link-btn" data-act="open">Open</button><button type="button" class="link-btn" data-act="show">Reveal</button>' : ''}
          </div>
        </div>
      `;
      item.querySelector('[data-act="cancel"]')?.addEventListener('click', () => window.omniDeck?.cancelDownload(d.id));
      item.querySelector('[data-act="open"]')?.addEventListener('click', () => window.omniDeck?.openDownload(d.id));
      item.querySelector('[data-act="show"]')?.addEventListener('click', () => window.omniDeck?.showDownloadInFolder(d.id));
      dom.downloadsList.appendChild(item);
    });
  }

  /* ================= Live TLS Certificate Popover ================= */
  async function showSslPopover() {
    const tab = window.OmniTabs.getActiveTab();
    if (!tab) return;
    dom.sslCertPopover.innerHTML = '<div class="entry-empty">Inspecting live TLS certificate...</div>';
    dom.sslCertPopover.hidden = false;

    const info = await window.omniDeck?.getCertificateInfo(tab.url || '');
    if (!info) return;

    const secure = Boolean(info.secure);
    const validTo = info.validTo ? new Date(info.validTo).toLocaleDateString() : (info.validity || '—');
    dom.sslCertPopover.innerHTML = `
      <div class="ssl-popover-header">
        <div class="ssl-popover-icon ${secure ? 'secure' : 'insecure'}">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="16" height="16">
            ${secure ? '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>' : '<circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>'}
          </svg>
        </div>
        <div>
          <div class="ssl-popover-title">${escapeHtml(info.status)}</div>
          <div class="ssl-popover-subtitle">${escapeHtml(info.host || '')}</div>
        </div>
      </div>
      <div class="ssl-cert-row"><span class="ssl-cert-label">Protocol</span><span class="ssl-cert-value">${escapeHtml(info.protocol || '—')}</span></div>
      <div class="ssl-cert-row"><span class="ssl-cert-label">Issuer</span><span class="ssl-cert-value">${escapeHtml(info.issuer || '—')}</span></div>
      <div class="ssl-cert-row"><span class="ssl-cert-label">Cipher</span><span class="ssl-cert-value">${escapeHtml(info.cipher || '—')}</span></div>
      <div class="ssl-cert-row"><span class="ssl-cert-label">Valid Until</span><span class="ssl-cert-value">${escapeHtml(validTo)}</span></div>
      ${info.fingerprint ? `<div class="ssl-cert-row"><span class="ssl-cert-label">SHA-256</span><span class="ssl-cert-value">${escapeHtml(info.fingerprint.slice(0, 29))}…</span></div>` : ''}
      ${info.error ? `<div class="ssl-cert-row"><span class="ssl-cert-label">Error</span><span class="ssl-cert-value">${escapeHtml(info.error)}</span></div>` : ''}
    `;
  }

  /* ================= Tab Right-Click Context Menu ================= */
  function showTabContextMenu(tab, x, y) {
    closeTransientPopovers();
    const menu = dom.tabContextMenu;
    const items = [
      { label: 'Reload tab', action: () => tab.webview?.reload() },
      { label: tab.pinned ? 'Unpin tab' : 'Pin tab', action: () => window.OmniTabs.togglePinTab(tab) },
      tab.isolationMode === 'pilot'
        ? { label: 'Open copy in temporary tab', action: () => window.OmniTabs.createTab({ url: tab.url, isolationMode: 'ephemeral' }) }
        : { label: 'Open copy in Pilot', action: () => window.OmniTabs.createTab({ role: 'Pilot', url: tab.url, isolationMode: 'pilot' }) },
      { label: tab.isSleeping ? 'Wake tab' : 'Sleep tab', action: () => (tab.isSleeping ? window.OmniTabs.wakeTab(tab) : window.OmniTabs.sleepTab(tab)) },
      { label: tab.isMuted ? 'Unmute audio' : 'Mute audio', action: () => window.OmniTabs.toggleTabMute(tab) },
      { divider: true },
      { label: 'Inspector', action: () => openCookiesModal(tab, 'cookies') },
      {
        label: 'Clear session data',
        danger: true,
        action: async () => {
          const res = await window.omniDeck?.clearPartition(tab.partition);
          if (res?.success) {
            showToast('Session cleared', 'success');
            tab.webview?.reload();
          }
        }
      },
      { divider: true },
      {
        label: 'Close other tabs',
        action: () => state.tabs.filter((t) => t.id !== tab.id).forEach((t) => window.OmniTabs.closeTab(t.id))
      },
      { label: 'Close tab', danger: true, action: () => window.OmniTabs.closeTab(tab.id) }
    ];

    menu.innerHTML = '';
    items.forEach((it) => {
      if (it.divider) {
        const div = document.createElement('div');
        div.className = 'menu-divider';
        menu.appendChild(div);
        return;
      }
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `menu-item ${it.danger ? 'danger' : ''}`;
      btn.textContent = it.label;
      btn.addEventListener('click', () => {
        menu.hidden = true;
        it.action();
      });
      menu.appendChild(btn);
    });

    menu.hidden = false;
    const maxX = window.innerWidth - 236;
    const maxY = window.innerHeight - 330;
    menu.style.left = `${Math.max(8, Math.min(x, maxX))}px`;
    menu.style.top = `${Math.max(8, Math.min(y, maxY))}px`;
  }

  function bindOverlayEvents() {
    dom.bookmarkStarBtn.addEventListener('click', toggleBookmarkActiveTab);
    dom.bookmarksSearchInput.addEventListener('input', (e) => renderBookmarksList(e.target.value));
    dom.historySearchInput.addEventListener('input', (e) => renderHistoryList(e.target.value));
    dom.clearHistoryBtn.addEventListener('click', () => {
      removeStorage('rays_history');
      renderHistoryList('');
      showToast('History cleared', 'info');
    });

    // Dev Power Panel tab switcher
    document.querySelectorAll('[data-dp-tab]').forEach((btn) => {
      btn.addEventListener('click', () => switchDevPanelTab(btn.dataset.dpTab));
    });

    dom.cookieSearchInput.addEventListener('input', (e) => {
      renderCookies(window.OmniTabs.getActiveTab(), e.target.value);
    });

    document.querySelectorAll('.iso-option').forEach((btn) => {
      btn.addEventListener('click', () => {
        const active = window.OmniTabs.getActiveTab();
        if (!active) return;
        const mode = btn.dataset.iso;
        if (mode === active.isolationMode) return;
        const nextRole = mode === 'pilot' ? 'Pilot' : (active.role === 'Pilot' ? window.OmniTabs.getNextRole() : active.role);
        window.OmniTabs.recreateTabWithPartition(active, nextRole, mode);
        openCookiesModal(active, 'cookies');
        showToast(`Switched to ${mode}`, 'info');
      });
    });

    dom.storageRefreshBtn.addEventListener('click', () => {
      const active = window.OmniTabs.getActiveTab();
      if (active) loadStorageInspector(active);
    });
    dom.storageClearLocalBtn.addEventListener('click', async () => {
      const wcId = window.OmniTabs.getTabWebContentsId(window.OmniTabs.getActiveTab());
      if (!wcId) return;
      await window.omniDeck?.clearStorage(wcId, 'local');
      showToast('Cleared localStorage', 'info');
      loadStorageInspector(window.OmniTabs.getActiveTab());
    });
    dom.storageClearSessionBtn.addEventListener('click', async () => {
      const wcId = window.OmniTabs.getTabWebContentsId(window.OmniTabs.getActiveTab());
      if (!wcId) return;
      await window.omniDeck?.clearStorage(wcId, 'session');
      showToast('Cleared sessionStorage', 'info');
      loadStorageInspector(window.OmniTabs.getActiveTab());
    });

    dom.networkProfileSelect.addEventListener('change', async (e) => {
      const active = window.OmniTabs.getActiveTab();
      if (!active) return;
      const profile = e.target.value;
      active.networkProfile = profile;
      window.OmniTabs.updateNetworkBadge(active);
      const wcId = window.OmniTabs.getTabWebContentsId(active);
      if (wcId) {
        const res = await window.omniDeck?.setNetworkProfile(wcId, profile);
        if (res?.success) showToast(`Network: ${profile.toUpperCase()}`, 'info');
      }
    });

    dom.headerAddForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const active = window.OmniTabs.getActiveTab();
      if (!active) return;
      const name = dom.headerNameInput.value.trim();
      const value = dom.headerValueInput.value;
      if (!name) return;
      const current = (await window.omniDeck?.getPartitionHeaders(active.partition)) || [];
      const next = [...current.filter((r) => r.name.toLowerCase() !== name.toLowerCase()), { name, value, enabled: true }];
      const res = await window.omniDeck?.setPartitionHeaders(active.partition, next);
      if (res?.success) {
        dom.headerNameInput.value = '';
        dom.headerValueInput.value = '';
        renderHeadersList(active, res.headers);
        showToast(`Header "${name}" active on ${active.partition}`, 'success');
      } else {
        showToast(res?.error || 'Invalid header', 'warning');
      }
    });

    dom.workspaceExportBtn.addEventListener('click', exportCurrentWorkspace);
    dom.workspaceImportBtn.addEventListener('click', () => dom.workspaceImportInput.click());
    dom.workspaceImportInput.addEventListener('change', (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      if (file.size > 512 * 1024) {
        showToast('Template file too large (max 512 KB)', 'warning');
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const tpl = validateWorkspaceTemplate(JSON.parse(String(reader.result || '')));
          if (!tpl) {
            showToast('Invalid workspace JSON schema', 'warning');
            return;
          }
          closeModal(dom.cookieModal);
          window.OmniTabs.applyWorkspaceTemplate(tpl);
        } catch (_err) {
          showToast('Could not parse JSON template', 'error');
        }
      };
      reader.readAsText(file);
      e.target.value = '';
    });

    dom.modalClearCacheBtn.addEventListener('click', async () => {
      const active = window.OmniTabs.getActiveTab();
      if (!active) return;
      await window.omniDeck?.clearCacheOnly(active.partition);
      showToast('Cache cleared (cookies preserved)', 'success');
      active.webview?.reload();
    });

    dom.modalClearCookieBtn.addEventListener('click', async () => {
      const active = window.OmniTabs.getActiveTab();
      if (!active) return;
      const res = await window.omniDeck?.clearPartition(active.partition);
      if (res?.success) {
        showToast(`Wiped partition ${active.partition}`, 'success');
        active.webview?.reload();
        closeModal(dom.cookieModal);
      }
    });

    dom.loadUnpackedExtBtn.addEventListener('click', async () => {
      const res = await window.omniDeck?.loadExtension();
      if (res?.success) {
        showToast(`Loaded "${res.extension?.name || 'extension'}" across persistent sessions`, 'success');
        loadExtensionsList();
      } else if (res?.error) {
        showToast(`Extension error: ${res.error}`, 'warning');
      }
    });

    // Role editor events
    document.querySelectorAll('.color-choice').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.color-choice').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        state.selectedModalColor = btn.dataset.color || '#38bdf8';
      });
    });

    dom.saveRoleBtn.addEventListener('click', saveCustomRole);
    dom.deleteRoleBtn.addEventListener('click', () => {
      const key = state.editingRoleKey;
      if (!key || window.OmniState.DEFAULT_ROLE_CONFIGS[key]) return;
      delete state.roles[key];
      writeStorage('rays_roles', state.roles);
      state.tabs.forEach((t) => {
        if (t.role === key) {
          t.role = 'RoleA';
          window.OmniTabs.applyTabVisualRole(t);
        }
      });
      populateRoleSelector('RoleA');
      closeModal(dom.roleModal);
      showToast('Custom role deleted', 'info');
    });

    dom.roleSwitchLabelOnlyBtn.addEventListener('click', () => {
      const pending = state.pendingRoleSwitch;
      state.pendingRoleSwitch = null;
      closeModal(dom.roleSwitchModal);
      const tab = pending && state.tabs.find((t) => t.id === pending.tabId);
      if (tab) {
        tab.role = pending.newRole;
        window.OmniTabs.applyTabVisualRole(tab);
        window.OmniTabs.syncToolbar(tab);
        showToast('Role label renamed (partition unchanged)', 'info');
      }
    });

    dom.roleSwitchIsolateBtn.addEventListener('click', () => {
      const pending = state.pendingRoleSwitch;
      state.pendingRoleSwitch = null;
      closeModal(dom.roleSwitchModal);
      const tab = pending && state.tabs.find((t) => t.id === pending.tabId);
      if (tab) {
        window.OmniTabs.recreateTabWithPartition(tab, pending.newRole, tab.isolationMode);
        showToast(`Switched to isolated partition (${window.OmniTabs.getRoleConfig(pending.newRole).label})`, 'success');
      }
    });

    // Find bar
    dom.findInput.addEventListener('input', () => runFind(true, false));
    dom.findInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        runFind(!e.shiftKey, true);
      } else if (e.key === 'Escape') {
        closeFindBar();
      }
    });
    dom.findNextBtn.addEventListener('click', () => runFind(true, true));
    dom.findPrevBtn.addEventListener('click', () => runFind(false, true));
    dom.findCloseBtn.addEventListener('click', closeFindBar);

    // Command Palette
    dom.paletteInput.addEventListener('input', (e) => renderPalette(e.target.value));
    dom.paletteInput.addEventListener('keydown', (e) => {
      const btns = dom.paletteResults.querySelectorAll('.palette-item');
      if (e.key === 'ArrowDown' && btns.length) {
        e.preventDefault();
        paletteSelectedIdx = (paletteSelectedIdx + 1) % btns.length;
      } else if (e.key === 'ArrowUp' && btns.length) {
        e.preventDefault();
        paletteSelectedIdx = (paletteSelectedIdx - 1 + btns.length) % btns.length;
      } else if (e.key === 'Enter' && paletteItems[paletteSelectedIdx]) {
        e.preventDefault();
        closeModal(dom.commandPalette);
        paletteItems[paletteSelectedIdx].run();
        return;
      } else if (e.key === 'Escape') {
        closeModal(dom.commandPalette);
        return;
      } else {
        return;
      }
      btns.forEach((b, i) => b.classList.toggle('selected', i === paletteSelectedIdx));
      btns[paletteSelectedIdx]?.scrollIntoView({ block: 'nearest' });
    });

    // Overview
    dom.overviewSearchInput.addEventListener('input', (e) => renderTabOverview(e.target.value));
    dom.overviewAddTabBtn.addEventListener('click', () => {
      dom.tabOverviewOverlay.hidden = true;
      window.OmniTabs.createTab({ url: DEFAULT_URL });
    });
    dom.tabOverviewCloseBtn.addEventListener('click', () => { dom.tabOverviewOverlay.hidden = true; });

    dom.clearDownloadsBtn.addEventListener('click', async () => {
      const remaining = (await window.omniDeck?.clearDownloads()) || [];
      state.downloads.clear();
      remaining.forEach((r) => state.downloads.set(r.id, r));
      renderDownloads();
    });

    document.querySelectorAll('[data-close]').forEach((btn) => {
      btn.addEventListener('click', () => closeModal(document.getElementById(btn.dataset.close)));
    });
    document.querySelectorAll('.modal-overlay').forEach((overlay) => {
      overlay.addEventListener('click', (e) => {
        if (e.target === overlay) closeModal(overlay);
      });
    });

    window.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      if (!dom.commandPalette.hidden) { closeModal(dom.commandPalette); return; }
      if (!dom.tabOverviewOverlay.hidden) { dom.tabOverviewOverlay.hidden = true; return; }
      if (!dom.findBar.hidden) { closeFindBar(); return; }
      const openMod = Array.from(document.querySelectorAll('.modal-overlay')).find((m) => !m.hidden);
      if (openMod) { closeModal(openMod); return; }
      closeTransientPopovers();
    });
  }

  window.OmniOverlays = {
    openModal,
    closeModal,
    closeTransientPopovers,
    showToast,
    updateBookmarkStar,
    toggleBookmarkActiveTab,
    renderBookmarksList,
    addHistoryEntry,
    renderHistoryList,
    openCookiesModal,
    loadExtensionsList,
    populateRoleSelector,
    openRoleEditorModal,
    toggleTabOverview,
    openCommandPalette,
    openFindBar,
    renderDownloads,
    showSslPopover,
    showTabContextMenu,
    bindOverlayEvents
  };
})();
