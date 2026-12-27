// Rays OmniDeck v2.0 Verification Suite (Behavioral, Security, Headers, Deep Links, CSS, Syntax & Packaging)
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const Module = require('module');
const { execSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
let passed = 0;
let failed = 0;

function assert(condition, message) {
  if (condition) {
    console.log(`  PASS: ${message}`);
    passed++;
  } else {
    console.error(`  FAIL: ${message}`);
    failed++;
  }
}

function read(rel) {
  return fs.readFileSync(path.join(ROOT, rel), 'utf8');
}

console.log('Running Rays OmniDeck v2.0 Verification Suite...\n');

// 1. Modular Structure & Release Infrastructure
console.log('1. Checking project structure, assets & CI/CD files...');
[
  'package.json',
  'main.js',
  'preload.js',
  'index.html',
  'newtab.html',
  'styles.css',
  'src/main/security.js',
  'src/main/shortcuts.js',
  'src/main/extensions.js',
  'src/main/downloads.js',
  'src/main/deeplink.js',
  'src/main/headers.js',
  'src/main/network.js',
  'src/renderer/utils.js',
  'src/renderer/state.js',
  'src/renderer/tabs.js',
  'src/renderer/overlays.js',
  'src/renderer/main.js',
  'src/newtab/newtab.js',
  'assets/animated-logo/rays-logo.svg',
  'assets/animated-logo/animated-logo.css',
  'assets/animated-logo/animated-logo.html',
  'assets/animated-logo/README.md',
  'assets/logo.png',
  'assets/icon.icns',
  'assets/icon.ico',
  'build/entitlements.mac.plist',
  '.github/workflows/ci.yml',
  '.github/workflows/release.yml',
  '.github/dependabot.yml',
  'README.md'
].forEach((f) => assert(fs.existsSync(path.join(ROOT, f)), `Exists: ${f}`));
assert(!fs.existsSync(path.join(ROOT, 'renderer.js')), 'Legacy monolithic renderer.js removed');
assert(!fs.existsSync(path.join(ROOT, 'assets/logo.svg')), 'Invented logo.svg removed (only original Rays logo kept)');

// 2. JavaScript syntax
console.log('\n2. Validating JavaScript syntax...');
[
  'main.js',
  'preload.js',
  'src/main/security.js',
  'src/main/shortcuts.js',
  'src/main/extensions.js',
  'src/main/downloads.js',
  'src/main/deeplink.js',
  'src/main/headers.js',
  'src/main/network.js',
  'src/renderer/utils.js',
  'src/renderer/state.js',
  'src/renderer/tabs.js',
  'src/renderer/overlays.js',
  'src/renderer/main.js',
  'src/newtab/newtab.js'
].forEach((f) => {
  try {
    execSync(`node --check "${path.join(ROOT, f)}"`);
    assert(true, `Syntax OK: ${f}`);
  } catch (err) {
    assert(false, `Syntax error in ${f}: ${err.message}`);
  }
});

// 3. Mock Electron for pure main-module tests
const origLoad = Module._load;
Module._load = function (request) {
  if (request === 'electron') {
    return {
      app: { getPath: () => '/tmp' },
      dialog: { showMessageBox: async () => ({ response: 0 }), showOpenDialog: async () => ({ canceled: true }) },
      session: { defaultSession: {} }
    };
  }
  return origLoad.apply(this, arguments);
};
const security = require(path.join(ROOT, 'src/main/security.js'));
const deeplink = require(path.join(ROOT, 'src/main/deeplink.js'));
const headers = require(path.join(ROOT, 'src/main/headers.js'));
const network = require(path.join(ROOT, 'src/main/network.js'));
const extMod = require(path.join(ROOT, 'src/main/extensions.js'));
Module._load = origLoad;

console.log('\n3. Testing security guards...');
const indexUrl = `file://${path.join(ROOT, 'index.html')}`;
const newtabUrl = `file://${path.join(ROOT, 'newtab.html')}`;

assert(security.isAllowedMainWindowUrl(indexUrl) === true, 'Main window allows exact index.html');
assert(security.isAllowedMainWindowUrl('file:///etc/passwd') === false, 'Main window blocks arbitrary local file');
assert(security.isAllowedMainWindowUrl('file:///tmp/evil/index.html') === false, 'Main window blocks fake index.html');
assert(security.isAllowedMainWindowUrl('https://example.com') === false, 'Main window blocks remote https navigation');
assert(security.isAllowedGuestUrl('https://github.com') === true, 'Guest allows https URLs');
assert(security.isAllowedGuestUrl('http://localhost:3000') === true, 'Guest allows http localhost');
assert(security.isAllowedGuestUrl(newtabUrl) === true, 'Guest allows bundled newtab.html');
assert(security.isAllowedGuestUrl(indexUrl) === false, 'Guest blocked from shell index.html');
assert(security.isAllowedGuestUrl('file:///tmp/fake/newtab.html') === false, 'Guest blocked from fake newtab.html');
assert(security.isAllowedGuestUrl('javascript:alert(1)') === false, 'Guest blocked from javascript: URI');
assert(security.isLocalhostUrl('https://localhost:3000') === true, 'Localhost bypass matches localhost');
assert(security.isLocalhostUrl('https://127.0.0.1:8443') === true, 'Localhost bypass matches 127.0.0.1');
assert(security.isLocalhostUrl('https://localhost.attacker.com') === false, 'Rejects localhost.attacker.com bypass');
assert(security.isLocalhostUrl('https://127.0.0.1.nip.io') === false, 'Rejects 127.0.0.1.nip.io bypass');
assert(security.isAllowedPartition('persist:pilot') === true, 'Allows main Pilot workspace partition');
assert(security.isAllowedPartition('persist:tab_a1b2c3d4') === true, 'Allows tab sandbox partition');
assert(security.isAllowedPartition('persist:role_RoleA') === true, 'Allows shared role partition');
assert(security.isAllowedPartition('temp_a1b2c3d4') === true, 'Allows ephemeral partition');
assert(security.isAllowedPartition('default') === false, 'Rejects default partition');
assert(security.isAllowedPartition('../escape') === false, 'Rejects traversal partition');
assert(security.getModernChromeUserAgent().includes('Chrome/') && !security.getModernChromeUserAgent().includes('Electron'), 'Clean Chrome UA');

console.log('\n4. Testing deep links, header sanitizer, network presets & Electron 45 extensions API...');
const openLink = deeplink.parseDeepLink('omnideck://open?url=http%3A%2F%2Flocalhost%3A3000&role=RoleB&mode=role');
assert(openLink && openLink.action === 'open' && openLink.url === 'http://localhost:3000' && openLink.role === 'RoleB' && openLink.isolationMode === 'role', 'Parses valid omnideck://open link');
assert(deeplink.parseDeepLink('omnideck://open?url=javascript:alert(1)') === null, 'Rejects javascript: deep link');
assert(deeplink.parseDeepLink('omnideck://open?url=file:///etc/passwd') === null, 'Rejects file: deep link');
const splitLink = deeplink.parseDeepLink('omnideck://split?left=http%3A%2F%2Flocalhost%3A3000&right=http%3A%2F%2Flocalhost%3A5173');
assert(splitLink && splitLink.action === 'split' && splitLink.rightUrl === 'http://localhost:5173', 'Parses valid omnideck://split link');

const cleanHeaders = headers.sanitizeHeaders([
  { name: 'X-Tenant-Id', value: 'acme', enabled: true },
  { name: 'Host', value: 'evil.com', enabled: true },
  { name: 'X-Evil', value: 'bad\r\nInjected: 1', enabled: true },
  { name: 'Bad Header Name', value: 'x', enabled: true }
]);
assert(cleanHeaders.length === 1 && cleanHeaders[0].name === 'X-Tenant-Id', 'Header sanitizer strips Host, CRLF, and malformed names');
assert(Boolean(network.NETWORK_PRESETS['slow-3g'] && network.NETWORK_PRESETS.offline), 'Network presets include slow-3g & offline');

const mockSess45 = { extensions: { loadExtension: async () => ({ id: 'x' }) }, isPersistent: () => true };
const mockSessMem = { extensions: { loadExtension: async () => ({ id: 'x' }) }, isPersistent: () => false };
assert(extMod.getExtApi(mockSess45) === mockSess45.extensions, 'Uses Electron 45 session.extensions API');
assert(extMod.isPersistentSession(mockSessMem) === false, 'Skips ephemeral memory sessions for extensions');

// 5. Renderer utils & workspace template validation
console.log('\n5. Testing renderer utils & workspace template validation...');
const sandbox = {
  window: { location: { href: indexUrl }, omniDeck: { platform: 'win32' } },
  navigator: { platform: 'Win32' },
  localStorage: {
    _data: new Map(),
    getItem(k) { return this._data.has(k) ? this._data.get(k) : null; },
    setItem(k, v) { this._data.set(k, String(v)); },
    removeItem(k) { this._data.delete(k); }
  },
  URL,
  crypto: require('crypto').webcrypto
};
vm.runInNewContext(read('src/renderer/utils.js'), sandbox);
const utils = sandbox.window.OmniUtils;

assert(utils.escapeHtml('<img src=x onerror=alert(1)>') === '&lt;img src=x onerror=alert(1)&gt;', 'escapeHtml neutralizes XSS');
assert(utils.validateHexColor('red; background:url(x)', '#38bdf8') === '#38bdf8', 'validateHexColor blocks CSS injection');
assert(utils.safeHttpUrl('javascript:alert(1)') === '', 'safeHttpUrl blocks javascript:');
assert(utils.formatShortcut('⌘⇧S') === 'Ctrl+Shift+S', 'formatShortcut converts shortcuts for Windows/Linux');
assert(utils.displayUrl(newtabUrl) === 'rays.foundation', 'displayUrl masks local newtab file path');
assert(utils.resolveUrl('localhost:5173') === 'http://localhost:5173', 'resolveUrl handles localhost ports');
utils.writeStorage('rays_engine', 'duckduckgo');
assert(utils.resolveUrl('electron 45').startsWith('https://duckduckgo.com/?q='), 'resolveUrl honors selected engine');

const validTpl = utils.validateWorkspaceTemplate({
  name: 'QA Stack',
  tabs: [
    { role: 'RoleA', label: 'Admin', color: '#10b981', isolationMode: 'role', url: 'http://localhost:3000', pinned: true },
    { role: 'RoleB', url: 'javascript:alert(1)' }
  ]
});
assert(validTpl && validTpl.tabs.length === 1 && validTpl.tabs[0].pinned === true, 'Workspace template validator drops malicious URLs');

// 6. Security, Hygiene & Packaging Checks
console.log('\n6. Checking CSP, packaging, Electron 45 & legacy cleanup...');
const indexHtml = read('index.html');
const newtabHtml = read('newtab.html');
const mainJs = read('main.js');
const preloadJs = read('preload.js');
const css = read('styles.css');
const allRendererJs = ['utils.js', 'state.js', 'tabs.js', 'overlays.js', 'main.js'].map((f) => read(`src/renderer/${f}`)).join('\n');

assert(indexHtml.includes("script-src 'self'") && !indexHtml.includes("script-src 'self' 'unsafe-inline'"), 'index.html CSP disallows unsafe-inline scripts');
assert(newtabHtml.includes("script-src 'self'") && !newtabHtml.includes('<script>'), 'newtab.html CSP strict & zero inline JS');
assert(!mainJs.includes('abhiSandbox') && !preloadJs.includes('abhiSandbox') && !allRendererJs.includes('abhiSandbox'), 'Removed abhiSandbox legacy name');
assert(!indexHtml.includes('abhi.health') && !allRendererJs.includes('abhi.health'), 'Removed abhi.health legacy branding');
assert(!allRendererJs.includes('onclick='), 'Zero inline onclick handlers');
assert(indexHtml.includes('id="pinned-list"') && indexHtml.includes('id="pilot-list"') && indexHtml.includes('id="dp-panel-network"') && indexHtml.includes('id="dp-panel-storage"'), 'Pilot workspace, pinned tabs & Inspector markup present');
assert(indexHtml.includes('id="boot-splash"') && indexHtml.includes('assets/animated-logo/animated-logo.css'), 'Windows-style startup splash screen wired in index.html');
assert(css.includes('.boot-splash.rays-splash') && css.includes('.boot-splash.rays-splash.dismissed'), 'Boot splash transition styles present with higher specificity');
const tracedSvg = read('assets/animated-logo/rays-logo.svg');
const tracedPathMatch = tracedSvg.match(/\sd="([^"]+)"/);
assert(Boolean(tracedPathMatch) && indexHtml.includes(tracedPathMatch[1]) && newtabHtml.includes(tracedPathMatch[1]), 'index.html & newtab.html use exact traced original Rays logo path');
assert(read('src/renderer/tabs.js').includes('isBlankPilot') && read('src/renderer/tabs.js').includes('firstBlankPilotRef'), 'Session restore deduplicates blank Pilot tabs');
assert(!newtabHtml.includes(':3000') && !newtabHtml.includes(':5173'), 'Home page free of port shortcut clutter');
assert(!css.includes('#38bdf8') && css.includes('#0a0908') && css.includes('#cbb79d') && css.includes('#efeae1'), 'Warm obsidian, bone-ivory, and champagne-bronze palette active (zero neon cyan)');
assert(css.includes('appearance: none') && newtabHtml.includes('appearance: none'), 'Dropdown selects use custom inset chevrons (no overflowing native arrows)');
assert(css.includes('input:focus-visible') && newtabHtml.includes('search-input:focus-visible'), 'Default blue focus rings cleared on text fields');
assert(indexHtml.includes('rays-bronze-splash') && indexHtml.includes('rays-bronze-sidebar') && newtabHtml.includes('rays-bronze-newtab'), 'Brushed champagne-to-bronze SVG gradient applied to brand mark everywhere');
assert(!indexHtml.includes('tab-overview-overlay') && !allRendererJs.includes('captureTabThumbnail') && !mainJs.includes('tab:capture-thumbnail'), 'Overview feature and capturePage thumbnail overhead removed');
assert(!read('assets/animated-logo/animated-logo.css').includes('clip-path:') && !read('assets/animated-logo/animated-logo.css').includes('mix-blend-mode:'), 'Splash animation uses pure GPU transform/opacity (zero clip-path/blend-mode lag)');
assert(mainJs.includes('checkPublicGitHubReleaseFallback') && (mainJs.includes('openReleasesPage') || mainJs.includes('updater:open-releases-page')), 'Auto-updater supports GitHub Releases API fallback');
assert(css.includes('.pinned-tab-tile') && css.includes('.panel-tabs') && css.includes('.settings-menu'), 'CSS parity for minimal v2.0 components');

const pkg = JSON.parse(read('package.json'));
const electronMajor = parseInt(String(pkg.devDependencies?.electron || '').replace(/[^0-9]/, ''), 10);
assert(pkg.version === '2.0.0', 'Package bumped to v2.0.0');
assert(electronMajor >= 45, `Electron upgraded to v${electronMajor}`);
assert(pkg.build?.mac?.hardenedRuntime === true && pkg.build?.mac?.entitlements === 'build/entitlements.mac.plist', 'macOS Hardened Runtime + entitlements configured');
assert(
  pkg.build?.files?.includes('assets/animated-logo/rays-logo.svg') &&
  pkg.build?.files?.includes('assets/animated-logo/animated-logo.css') &&
  !pkg.build?.files?.includes('assets/logo.svg'),
  'Bundle includes reusable animated Rays logo assets (not invented logo.svg)'
);

console.log(`\n========================================`);
console.log(`Results: ${passed} Passed, ${failed} Failed`);
console.log(`========================================\n`);

if (failed > 0) process.exit(1);
