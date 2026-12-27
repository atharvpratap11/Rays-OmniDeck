/* Rays OmniDeck — Calm Minimal New Tab Script (CSP-strict, zero inline JS) */

(function () {
  const ENGINES = {
    google: 'https://www.google.com/search?q=',
    duckduckgo: 'https://duckduckgo.com/?q=',
    brave: 'https://search.brave.com/search?q=',
    bing: 'https://www.bing.com/search?q=',
    ecosia: 'https://www.ecosia.org/search?q=',
    startpage: 'https://www.startpage.com/sp/search?query=',
    kagi: 'https://kagi.com/search?q=',
    yahoo: 'https://search.yahoo.com/search?p='
  };

  const WALLPAPERS_DARK = {
    matte: '#111112',
    charcoal: 'linear-gradient(180deg, #161618 0%, #101012 100%)',
    stone: 'linear-gradient(160deg, #1a1918 0%, #121213 100%)',
    mist: 'radial-gradient(at 50% 0%, rgba(255, 255, 255, 0.04) 0px, transparent 60%), #111112'
  };

  const WALLPAPERS_LIGHT = {
    matte: '#f6f6f5',
    charcoal: 'linear-gradient(180deg, #f3f3f1 0%, #ececea 100%)',
    stone: 'linear-gradient(160deg, #f8f7f4 0%, #efede8 100%)',
    mist: 'radial-gradient(at 50% 0%, rgba(255, 255, 255, 0.85) 0px, transparent 65%), #f2f2f0'
  };

  const searchForm = document.getElementById('search-form');
  const searchInput = document.getElementById('search-input');
  const engineSelect = document.getElementById('engine-select');
  const subtleTime = document.getElementById('subtle-time');
  const fabBtn = document.getElementById('customize-wallpaper-btn');
  const popover = document.getElementById('wallpaper-popover');
  const closeBtn = document.getElementById('close-wallpaper-popover');
  const wpSelect = document.getElementById('wallpaper-select');
  const wpUploadBtn = document.getElementById('wallpaper-upload-btn');
  const wpFileInput = document.getElementById('wallpaper-file-input');
  const wpUrlInput = document.getElementById('wallpaper-url-input');
  const wpError = document.getElementById('wallpaper-error');

  function isLight() {
    const attr = document.documentElement.getAttribute('data-theme');
    if (attr === 'light') return true;
    if (attr === 'dark') return false;
    return Boolean(window.matchMedia?.('(prefers-color-scheme: light)').matches);
  }

  function updateSubtleGreeting() {
    if (!subtleTime) return;
    const now = new Date();
    const dateStr = now.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
    subtleTime.textContent = dateStr;
  }

  function showWpError(msg) {
    wpError.textContent = msg;
    wpError.hidden = !msg;
  }

  function isSafeImageSource(value) {
    if (typeof value !== 'string') return false;
    if (value.startsWith('data:image/png;base64,') || value.startsWith('data:image/jpeg;base64,') || value.startsWith('data:image/webp;base64,')) {
      return true;
    }
    try {
      const parsed = new URL(value);
      return parsed.protocol === 'https:' || parsed.protocol === 'http:';
    } catch (_e) {
      return false;
    }
  }

  function applyWallpaper(presetKey, customSrc = null) {
    showWpError('');
    if (customSrc) {
      if (!isSafeImageSource(customSrc)) {
        showWpError('Use an https://, http://, or PNG/JPG/WebP image.');
        return;
      }
      const safeCssUrl = customSrc.replace(/["\\\r\n()]/g, (ch) => encodeURIComponent(ch));
      document.body.style.backgroundImage = `url("${safeCssUrl}")`;
      document.body.style.backgroundColor = '';
      try {
        localStorage.setItem('rays_wallpaper_type', 'custom');
        localStorage.setItem('rays_wallpaper_url', customSrc);
      } catch (_e) {
        showWpError('Image too large to save across tabs.');
      }
      return;
    }

    const palette = isLight() ? WALLPAPERS_LIGHT : WALLPAPERS_DARK;
    const key = palette[presetKey] ? presetKey : 'matte';
    document.body.style.background = palette[key];
    wpSelect.value = key;
    try {
      localStorage.setItem('rays_wallpaper_type', key);
      localStorage.removeItem('rays_wallpaper_url');
    } catch (_e) {}
  }

  function syncThemeToPage(themeAttr) {
    if (themeAttr === 'light' || themeAttr === 'dark') {
      document.documentElement.setAttribute('data-theme', themeAttr);
    }
    const savedType = localStorage.getItem('rays_wallpaper_type') || 'matte';
    const savedUrl = localStorage.getItem('rays_wallpaper_url');
    if (savedType === 'custom' && savedUrl) applyWallpaper('custom', savedUrl);
    else applyWallpaper(savedType);
  }

  window.syncThemeToPage = syncThemeToPage;

  const savedEngine = localStorage.getItem('rays_engine') || 'google';
  if (ENGINES[savedEngine]) engineSelect.value = savedEngine;
  engineSelect.addEventListener('change', () => {
    try { localStorage.setItem('rays_engine', engineSelect.value); } catch (_e) {}
  });

  updateSubtleGreeting();
  syncThemeToPage();
  window.matchMedia?.('(prefers-color-scheme: dark)').addEventListener('change', () => syncThemeToPage());

  fabBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    popover.hidden = !popover.hidden;
  });
  closeBtn.addEventListener('click', () => { popover.hidden = true; });
  document.addEventListener('click', (e) => {
    if (!popover.contains(e.target) && !fabBtn.contains(e.target)) popover.hidden = true;
  });

  wpSelect.addEventListener('change', () => applyWallpaper(wpSelect.value));
  wpUrlInput.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const val = wpUrlInput.value.trim();
    if (val) applyWallpaper('custom', val);
  });

  wpUploadBtn.addEventListener('click', () => wpFileInput.click());
  wpFileInput.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      showWpError('Please choose an image smaller than 2 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => applyWallpaper('custom', String(reader.result || ''));
    reader.readAsDataURL(file);
  });

  searchForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const q = searchInput.value.trim();
    if (!q) return;
    if (/^https?:\/\//i.test(q)) {
      window.location.href = q;
    } else if (/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?(\/.*)?$/i.test(q) || /^(\d{1,3}\.){3}\d{1,3}(:\d+)?(\/.*)?$/.test(q)) {
      window.location.href = `http://${q}`;
    } else if (/^[a-z0-9-]+(\.[a-z0-9-]+)+(\/.*)?$/i.test(q) && !q.includes(' ')) {
      window.location.href = `https://${q}`;
    } else {
      const base = ENGINES[engineSelect.value] || ENGINES.google;
      window.location.href = base + encodeURIComponent(q);
    }
  });
})();
