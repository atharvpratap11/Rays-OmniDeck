/* Rays OmniDeck — Shared Renderer Helpers & Cached Storage */

(function () {
  const SEARCH_ENGINES = {
    google: { name: 'Google', url: 'https://www.google.com/search?q=' },
    duckduckgo: { name: 'DuckDuckGo', url: 'https://duckduckgo.com/?q=' },
    bing: { name: 'Bing', url: 'https://www.bing.com/search?q=' },
    yahoo: { name: 'Yahoo', url: 'https://search.yahoo.com/search?p=' },
    brave: { name: 'Brave Search', url: 'https://search.brave.com/search?q=' },
    ecosia: { name: 'Ecosia', url: 'https://www.ecosia.org/search?q=' },
    startpage: { name: 'Startpage', url: 'https://www.startpage.com/sp/search?query=' },
    kagi: { name: 'Kagi', url: 'https://kagi.com/search?q=' }
  };

  const DEFAULT_URL = new URL('newtab.html', window.location.href).href;
  const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
  const memoryCache = new Map();

  function escapeHtml(str) {
    if (str === null || str === undefined) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  function validateHexColor(color, fallback = '#38bdf8') {
    return typeof color === 'string' && HEX_COLOR_RE.test(color.trim()) ? color.trim() : fallback;
  }

  function safeHttpUrl(url) {
    if (typeof url !== 'string') return '';
    try {
      const parsed = new URL(url);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        return parsed.href;
      }
    } catch (_e) {}
    return '';
  }

  function isNewTabPage(url) {
    if (!url) return true;
    return url === DEFAULT_URL || (url.startsWith('file://') && /\/newtab\.html(?:[?#]|$)/.test(url));
  }

  function getActiveSearchEngineKey() {
    const key = readStorage('rays_engine', 'google');
    return SEARCH_ENGINES[key] ? key : 'google';
  }

  function getSearchUrl(query) {
    const engine = SEARCH_ENGINES[getActiveSearchEngineKey()] || SEARCH_ENGINES.google;
    return engine.url + encodeURIComponent(query);
  }

  function resolveUrl(input) {
    const trimmed = String(input || '').trim();
    if (!trimmed) return DEFAULT_URL;
    if (/^https?:\/\//i.test(trimmed)) return trimmed;
    // Block dangerous protocols entered directly into address bar
    if (/^(javascript|data|vbscript|file):/i.test(trimmed)) {
      return getSearchUrl(trimmed);
    }
    if (/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?(\/.*)?$/i.test(trimmed)) {
      return `http://${trimmed}`;
    }
    if (/^(\d{1,3}\.){3}\d{1,3}(:\d+)?(\/.*)?$/.test(trimmed)) {
      return `http://${trimmed}`;
    }
    if (/^[a-z0-9.-]+:\d+(\/.*)?$/i.test(trimmed) && !trimmed.includes(' ')) {
      return `http://${trimmed}`;
    }
    if (/^[a-z0-9-]+(\.[a-z0-9-]+)+(\/.*)?$/i.test(trimmed) && !trimmed.includes(' ')) {
      return `https://${trimmed}`;
    }
    return getSearchUrl(trimmed);
  }

  function readStorage(key, fallback) {
    if (memoryCache.has(key)) return memoryCache.get(key);
    try {
      const raw = localStorage.getItem(key);
      if (raw === null) return fallback;
      const val = raw.startsWith('{') || raw.startsWith('[') ? JSON.parse(raw) : raw;
      memoryCache.set(key, val);
      return val;
    } catch (_e) {
      return fallback;
    }
  }

  function writeStorage(key, value) {
    memoryCache.set(key, value);
    try {
      localStorage.setItem(key, typeof value === 'string' ? value : JSON.stringify(value));
    } catch (_e) {}
  }

  function removeStorage(key) {
    memoryCache.delete(key);
    try {
      localStorage.removeItem(key);
    } catch (_e) {}
  }

  function invalidateStorageCache(key) {
    memoryCache.delete(key);
  }

  function formatBytes(bytes) {
    const n = Number(bytes) || 0;
    if (n <= 0) return '0 B';
    const units = ['B', 'KB', 'MB', 'GB'];
    const i = Math.min(units.length - 1, Math.floor(Math.log(n) / Math.log(1024)));
    return `${(n / Math.pow(1024, i)).toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
  }

  function makeShortId() {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID().slice(0, 8);
    }
    return Math.random().toString(36).slice(2, 10);
  }

  function displayUrl(url) {
    if (isNewTabPage(url)) return 'rays.foundation';
    return String(url || '');
  }

  function isMacPlatform() {
    const p = window.omniDeck?.platform || navigator.platform || '';
    return /mac|darwin/i.test(p);
  }

  function formatShortcut(macCombo) {
    if (isMacPlatform()) return macCombo;
    return String(macCombo || '')
      .replace(/⌘/g, 'Ctrl+')
      .replace(/⇧/g, 'Shift+')
      .replace(/⌥/g, 'Alt+');
  }

  const BUILT_IN_TEMPLATES = [
    {
      id: 'saas-multi-role',
      name: 'SaaS Multi-Role (Localhost:3000)',
      desc: 'Admin, Member, and Guest isolated tabs side-by-side on localhost:3000',
      tabs: [
        { role: 'RoleA', label: 'Admin', color: '#10b981', isolationMode: 'tab', url: 'http://localhost:3000', pinned: false },
        { role: 'RoleB', label: 'Member', color: '#38bdf8', isolationMode: 'tab', url: 'http://localhost:3000', pinned: false },
        { role: 'RoleC', label: 'Guest', color: '#8b5cf6', isolationMode: 'ephemeral', url: 'http://localhost:3000', pinned: false }
      ]
    },
    {
      id: 'marketplace-roles',
      name: 'Marketplace Buyer / Seller / Ops',
      desc: '3 isolated sessions for testing checkout, fulfillment, and disputes',
      tabs: [
        { role: 'RoleA', label: 'Buyer', color: '#38bdf8', isolationMode: 'tab', url: 'http://localhost:3000', pinned: false },
        { role: 'RoleB', label: 'Seller', color: '#f59e0b', isolationMode: 'tab', url: 'http://localhost:3000', pinned: false },
        { role: 'RoleC', label: 'Ops', color: '#ec4899', isolationMode: 'tab', url: 'http://localhost:3000', pinned: false }
      ]
    },
    {
      id: 'frontend-dev',
      name: 'Frontend Dev (Vite + Docs)',
      desc: 'Pinned app tab on localhost:5173 plus isolated docs & QA tabs',
      tabs: [
        { role: 'RoleA', label: 'App', color: '#10b981', isolationMode: 'tab', url: 'http://localhost:5173', pinned: true },
        { role: 'RoleB', label: 'QA', color: '#38bdf8', isolationMode: 'ephemeral', url: 'http://localhost:5173', pinned: false }
      ]
    }
  ];

  function validateWorkspaceTemplate(raw) {
    if (!raw || typeof raw !== 'object' || !Array.isArray(raw.tabs)) return null;
    const validModes = new Set(['tab', 'role', 'ephemeral']);
    const cleanTabs = [];
    for (const item of raw.tabs.slice(0, 18)) {
      if (!item || typeof item !== 'object') continue;
      const urlRaw = String(item.url || '').trim();
      const safeUrl = (!urlRaw || urlRaw === 'rays.foundation' || isNewTabPage(urlRaw))
        ? DEFAULT_URL
        : safeHttpUrl(urlRaw);
      if (!safeUrl) continue;
      const rawRole = String(item.role || 'RoleA').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32) || 'RoleA';
      const mode = validModes.has(item.isolationMode) ? item.isolationMode : 'tab';
      cleanTabs.push({
        role: rawRole,
        label: item.label ? String(item.label).slice(0, 32) : undefined,
        color: item.color ? validateHexColor(item.color) : undefined,
        isolationMode: mode,
        url: safeUrl,
        pinned: Boolean(item.pinned)
      });
    }
    if (cleanTabs.length === 0) return null;
    return {
      name: String(raw.name || 'Imported Workspace').slice(0, 64),
      tabs: cleanTabs
    };
  }

  window.OmniUtils = {
    SEARCH_ENGINES,
    DEFAULT_URL,
    BUILT_IN_TEMPLATES,
    escapeHtml,
    validateHexColor,
    safeHttpUrl,
    isNewTabPage,
    displayUrl,
    isMacPlatform,
    formatShortcut,
    validateWorkspaceTemplate,
    getActiveSearchEngineKey,
    getSearchUrl,
    resolveUrl,
    readStorage,
    writeStorage,
    removeStorage,
    invalidateStorageCache,
    formatBytes,
    makeShortId
  };
})();
