const { Menu } = require('electron');

/**
 * Single authoritative keyboard shortcut dispatcher for both main window and guest webviews.
 * Avoids duplicate listeners racing between main.js and renderer.js.
 */
function handleShortcutInput(input, event, mainWindow) {
  if (input.type !== 'keyDown' || !mainWindow || mainWindow.isDestroyed()) return false;

  const isMac = process.platform === 'darwin';
  const mod = isMac ? input.meta : input.control;
  const key = (input.key || '').toLowerCase();
  const send = (channel, payload) => {
    event?.preventDefault();
    if (payload !== undefined) {
      mainWindow.webContents.send(channel, payload);
    } else {
      mainWindow.webContents.send(channel);
    }
    return true;
  };

  // Cmd/Ctrl+Shift+P: Jump to Pilot (Main) Workspace
  if (mod && !input.alt && input.shift && key === 'p') return send('shortcut:switch-pilot');
  // Cmd/Ctrl+K: Command Palette
  if (mod && !input.alt && !input.shift && key === 'k') return send('shortcut:command-palette');
  // Cmd/Ctrl+F: Find in Page
  if (mod && !input.alt && !input.shift && key === 'f') return send('shortcut:find-in-page');
  // Cmd/Ctrl+T: New Tab
  if (mod && !input.alt && !input.shift && key === 't') return send('shortcut:new-tab');
  // Cmd/Ctrl+Shift+N: New Ephemeral (Incognito) Tab
  if (mod && !input.alt && input.shift && key === 'n') return send('shortcut:new-ephemeral-tab');
  // Cmd/Ctrl+W: Close Active Tab
  if (mod && !input.alt && !input.shift && key === 'w') return send('shortcut:close-tab');
  // Cmd/Ctrl+R / F5: Reload Active Tab
  if ((mod && !input.alt && !input.shift && key === 'r') || input.key === 'F5') {
    return send('shortcut:reload-tab', { force: false });
  }
  // Cmd/Ctrl+Shift+R: Force Reload Active Tab
  if (mod && input.shift && key === 'r') return send('shortcut:reload-tab', { force: true });
  // Cmd/Ctrl+L: Focus Address Bar
  if (mod && !input.alt && !input.shift && key === 'l') return send('shortcut:focus-url');
  // Back / Forward
  if ((isMac && input.meta && input.key === '[') || (input.alt && input.key === 'ArrowLeft')) {
    return send('shortcut:go-back');
  }
  if ((isMac && input.meta && input.key === ']') || (input.alt && input.key === 'ArrowRight')) {
    return send('shortcut:go-forward');
  }
  // Zoom Active Webpage (not browser chrome!)
  if (mod && !input.alt && (input.key === '=' || input.key === '+')) return send('shortcut:zoom', 'in');
  if (mod && !input.alt && input.key === '-') return send('shortcut:zoom', 'out');
  if (mod && !input.alt && !input.shift && input.key === '0') return send('shortcut:zoom', 'reset');
  // Switch to Tab 1-8 / Last (9)
  if (mod && !input.alt && !input.shift && input.key >= '1' && input.key <= '8') {
    return send('shortcut:switch-tab', parseInt(input.key, 10) - 1);
  }
  if (mod && !input.alt && !input.shift && input.key === '9') return send('shortcut:switch-tab', -1);
  // Cycle Tabs: Ctrl+Tab / Ctrl+Shift+Tab
  if (input.control && !input.alt && !input.meta && input.key === 'Tab') {
    return send('shortcut:navigate-tab', input.shift ? -1 : 1);
  }
  // Split View: Cmd/Ctrl+Shift+S or Cmd/Ctrl+\
  if ((mod && input.shift && key === 's') || (mod && !input.alt && !input.shift && input.key === '\\')) {
    return send('shortcut:toggle-split');
  }
  // Toggle Sidebar Collapse: Cmd/Ctrl+Shift+B
  if (mod && !input.alt && input.shift && key === 'b') return send('shortcut:toggle-sidebar');
  // Toggle Device Viewport: Cmd/Ctrl+Shift+M
  if (mod && !input.alt && input.shift && key === 'm') return send('shortcut:toggle-phone');
  // Toggle Theme: Cmd/Ctrl+Shift+T
  if (mod && !input.alt && input.shift && key === 't') return send('shortcut:toggle-theme');
  // Toggle Tab Overview: Cmd/Ctrl+Shift+O
  if (mod && !input.alt && input.shift && key === 'o') return send('shortcut:toggle-tab-overview');
  // Go Home: Cmd/Ctrl+Shift+H (leaves macOS Cmd+H free for Hide App!)
  if (mod && !input.alt && input.shift && key === 'h') return send('shortcut:go-home');
  // Bookmark Active Tab: Cmd/Ctrl+D
  if (mod && !input.alt && !input.shift && key === 'd') return send('shortcut:bookmark-tab');
  // Bookmarks Manager: Cmd/Ctrl+B
  if (mod && !input.alt && !input.shift && key === 'b') return send('shortcut:toggle-bookmarks');
  // History Manager: Cmd/Ctrl+Y
  if (mod && !input.alt && !input.shift && key === 'y') return send('shortcut:toggle-history');
  // Downloads Panel: Cmd/Ctrl+J
  if (mod && !input.alt && !input.shift && key === 'j') return send('shortcut:toggle-downloads');
  // DevTools for Active Tab: Cmd/Ctrl+Shift+I or F12
  if ((mod && input.shift && key === 'i') || input.key === 'F12') return send('shortcut:inspect-tab');
  // Partition Cookie Inspector: Cmd/Ctrl+Shift+C
  if (mod && input.shift && key === 'c') return send('shortcut:inspect-cookies');

  return false;
}

function buildTabsSubmenu(openTabs, getMainWindow) {
  const send = (ch, payload) => {
    const win = getMainWindow();
    if (!win || win.isDestroyed()) return;
    if (payload !== undefined) win.webContents.send(ch, payload);
    else win.webContents.send(ch);
  };

  const items = [
    { label: 'New Pilot Tab', accelerator: 'CmdOrCtrl+T', click: () => send('shortcut:new-tab') },
    { label: 'New Temporary Tab', accelerator: 'CmdOrCtrl+Shift+N', click: () => send('shortcut:new-ephemeral-tab') },
    { label: 'Switch to Pilot Workspace', accelerator: 'CmdOrCtrl+Shift+P', click: () => send('shortcut:switch-pilot') },
    { label: 'Close Active Tab', accelerator: 'CmdOrCtrl+W', click: () => send('shortcut:close-tab') },
    { label: 'Command Palette', accelerator: 'CmdOrCtrl+K', click: () => send('shortcut:command-palette') },
    { label: 'Tab Overview', accelerator: 'CmdOrCtrl+Shift+O', click: () => send('shortcut:toggle-tab-overview') },
    { type: 'separator' },
    { label: 'Select Next Tab', accelerator: 'Ctrl+Tab', click: () => send('shortcut:navigate-tab', 1) },
    { label: 'Select Previous Tab', accelerator: 'Ctrl+Shift+Tab', click: () => send('shortcut:navigate-tab', -1) }
  ];

  if (Array.isArray(openTabs) && openTabs.length > 0) {
    items.push({ type: 'separator' });
    openTabs.slice(0, 20).forEach((t, idx) => {
      const accel = idx < 8 ? `CmdOrCtrl+${idx + 1}` : (idx === openTabs.length - 1 ? 'CmdOrCtrl+9' : undefined);
      const rawTitle = String(t.title || t.role || `Tab ${idx + 1}`);
      const title = rawTitle.length > 32 ? `${rawTitle.slice(0, 29)}...` : rawTitle;
      items.push({
        label: `${idx + 1}: ${title} (${t.role || 'Role'})`,
        accelerator: accel,
        type: 'radio',
        checked: Boolean(t.active),
        click: () => send('shortcut:switch-tab', idx)
      });
    });
  }

  return items;
}

function buildAppMenu(openTabs, getMainWindow) {
  const isMac = process.platform === 'darwin';
  const send = (ch, payload) => {
    const win = getMainWindow();
    if (!win || win.isDestroyed()) return;
    if (payload !== undefined) win.webContents.send(ch, payload);
    else win.webContents.send(ch);
  };

  const template = [
    ...(isMac ? [{
      label: 'Rays OmniDeck',
      submenu: [
        { role: 'about' },
        { type: 'separator' },
        { role: 'services' },
        { type: 'separator' },
        { role: 'hide' },
        { role: 'hideOthers' },
        { role: 'unhide' },
        { type: 'separator' },
        { role: 'quit' }
      ]
    }] : []),
    {
      label: 'File',
      submenu: [
        { label: 'New Isolated Tab', accelerator: 'CmdOrCtrl+T', click: () => send('shortcut:new-tab') },
        { label: 'New Ephemeral Tab', accelerator: 'CmdOrCtrl+Shift+N', click: () => send('shortcut:new-ephemeral-tab') },
        { label: 'Close Active Tab', accelerator: 'CmdOrCtrl+W', click: () => send('shortcut:close-tab') },
        { type: 'separator' },
        { label: 'Command Palette', accelerator: 'CmdOrCtrl+K', click: () => send('shortcut:command-palette') },
        { label: 'Focus Address Bar', accelerator: 'CmdOrCtrl+L', click: () => send('shortcut:focus-url') },
        { label: 'Go Home (rays.foundation)', accelerator: 'CmdOrCtrl+Shift+H', click: () => send('shortcut:go-home') },
        { type: 'separator' },
        isMac ? { role: 'close' } : { role: 'quit' }
      ]
    },
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' },
        { type: 'separator' },
        { label: 'Find in Page', accelerator: 'CmdOrCtrl+F', click: () => send('shortcut:find-in-page') }
      ]
    },
    {
      label: 'View',
      submenu: [
        { label: 'Reload Active Tab', accelerator: 'CmdOrCtrl+R', click: () => send('shortcut:reload-tab', { force: false }) },
        { label: 'Hard Reload (Ignore Cache)', accelerator: 'CmdOrCtrl+Shift+R', click: () => send('shortcut:reload-tab', { force: true }) },
        { type: 'separator' },
        { label: 'Back', accelerator: isMac ? 'Cmd+[' : 'Alt+Left', click: () => send('shortcut:go-back') },
        { label: 'Forward', accelerator: isMac ? 'Cmd+]' : 'Alt+Right', click: () => send('shortcut:go-forward') },
        { type: 'separator' },
        { label: 'Actual Size', accelerator: 'CmdOrCtrl+0', click: () => send('shortcut:zoom', 'reset') },
        { label: 'Zoom In Page', accelerator: 'CmdOrCtrl+=', click: () => send('shortcut:zoom', 'in') },
        { label: 'Zoom Out Page', accelerator: 'CmdOrCtrl+-', click: () => send('shortcut:zoom', 'out') },
        { type: 'separator' },
        { label: 'Toggle Sidebar', accelerator: 'CmdOrCtrl+Shift+B', click: () => send('shortcut:toggle-sidebar') },
        { label: 'Toggle Device Viewport', accelerator: 'CmdOrCtrl+Shift+M', click: () => send('shortcut:toggle-phone') },
        { label: 'Toggle Split View', accelerator: 'CmdOrCtrl+Shift+S', click: () => send('shortcut:toggle-split') },
        { label: 'Toggle Theme', accelerator: 'CmdOrCtrl+Shift+T', click: () => send('shortcut:toggle-theme') },
        { type: 'separator' },
        { label: 'Inspect Active Tab DevTools', accelerator: 'CmdOrCtrl+Shift+I', click: () => send('shortcut:inspect-tab') },
        { label: 'Inspect Partition Cookies', accelerator: 'CmdOrCtrl+Shift+C', click: () => send('shortcut:inspect-cookies') },
        { label: 'Toggle Shell DevTools', accelerator: 'Alt+CmdOrCtrl+I', click: () => getMainWindow()?.webContents.toggleDevTools() },
        { type: 'separator' },
        { role: 'togglefullscreen' }
      ]
    },
    { label: 'Tabs', submenu: buildTabsSubmenu(openTabs, getMainWindow) },
    {
      label: 'History',
      submenu: [
        { label: 'Show All History', accelerator: 'CmdOrCtrl+Y', click: () => send('shortcut:toggle-history') },
        { label: 'Downloads', accelerator: 'CmdOrCtrl+J', click: () => send('shortcut:toggle-downloads') }
      ]
    },
    {
      label: 'Bookmarks',
      submenu: [
        { label: 'Bookmark Active Tab', accelerator: 'CmdOrCtrl+D', click: () => send('shortcut:bookmark-tab') },
        { label: 'Universal Bookmarks', accelerator: 'CmdOrCtrl+B', click: () => send('shortcut:toggle-bookmarks') }
      ]
    }
  ];

  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

module.exports = { handleShortcutInput, buildAppMenu };
