# Rays OmniDeck v2.0

**Rays OmniDeck** is a developer-focused desktop browser running on **Electron 45 / Chromium 156** engineered for concurrent multi-role sessions, responsive testing, custom HTTP headers, network throttling, and strict cookie/storage isolation in one window.

---

## Core Capabilities

1. **Pilot (Main) & Isolated Workspaces**
   - **Pilot (`persist:pilot`)**: your permanent everyday browser — keep Google, Gemini, Spotify, GitHub, and Slack signed in across all Pilot tabs (`Cmd/Ctrl + Shift + P` jumps back to Pilot from anywhere).
   - **Tab Sandbox (`TAB`)**: `persist:tab_<id>` — isolated cookies, `localStorage`, `IndexedDB`, and cache per tab.
   - **Shared Role Profile (`ROLE`)**: `persist:role_<Role>` — tabs sharing a role share auth cookies while staying isolated from other roles.
   - **Temporary (`Temp`)**: in-memory `temp_<id>` partition wiped automatically on close.
2. **Arc × Opera One Workspace UI**
   - Toggleable **vertical sidebar** (default) with **pinned favorites** and **horizontal top tab strip**.
   - **Session Restore on Launch** (opt-in toggle; ephemeral tabs are never persisted).
   - **Command Palette (`Cmd/Ctrl + K`)** across tabs, templates, actions, bookmarks, and `localhost` ports.
   - **Workspace Tab Overview (`Cmd/Ctrl + Shift + O`)** with live preview thumbnails and search filtering.
   - **Dual-Role Split View (`Cmd/Ctrl + Shift + S` or `Cmd/Ctrl + \`)** with pane selector, swap, and draggable divider.
3. **Dev Power Panel (`Cmd/Ctrl + Shift + C`)**
   - **Cookies**: search, delete individual cookies, switch isolation mode, clear cache only, or wipe partition storage.
   - **Storage**: inspect and clear live `localStorage` and `sessionStorage` keys for the active origin.
   - **Headers & Net**: inject custom HTTP request headers per partition (e.g., `X-Tenant-Id`) and throttle network per tab (`Fast 4G`, `Fast 3G`, `Slow 3G`, `Offline`).
   - **Workspace**: built-in multi-role templates plus validated JSON Export / Import.
4. **CLI & Protocol Deep Links (`omnideck://`)**
   - `omnideck://open?url=http://localhost:3000&role=RoleA&mode=tab`
   - `omnideck://split?left=http://localhost:3000&right=http://localhost:3000`
5. **Developer & Browser Essentials**
   - **Memory Saver (Tab Hibernation)** with auto-sleep (pinned/audio tabs protected).
   - **Responsive Device Viewport (`Cmd/Ctrl + Shift + M`)** with exact W×H inputs, rotation, mobile User-Agent toggle, and drag resize.
   - **Live TLS Certificate Inspector**, **Universal Extensions** (`session.extensions`), **Find in Page (`Cmd/Ctrl + F`)**, per-tab zoom, **Downloads (`Cmd/Ctrl + J`)**, native page/tab context menus, audio mute, and crash/offline error recovery.
6. **Hardened Security Model**
   - Strict CSP with **zero `unsafe-inline` scripts** on both shell and start page.
   - Context isolation, sandboxing, IPC sender verification, partition allowlisting, CRLF-safe header sanitization, and exact-hostname localhost TLS dev bypass.
   - Notifications denied globally; sensitive permissions require explicit per-origin consent.

---

## Development & Release

```bash
npm install
npm start       # Launch v2.0 locally
npm test        # Run behavioral, security & hygiene suite
npm run smoke   # Headless Electron boot check
npm run dist:mac
npm run dist:win
```

### Automated Signing & Release Pipeline
- `.github/workflows/ci.yml` runs tests + boot smoke check on Ubuntu and macOS.
- `.github/workflows/release.yml` builds signed/notarized macOS (`arm64` + `x64`) and Windows (`x64`) installers on `v*` tags when signing secrets are configured.
- `.github/dependabot.yml` keeps Electron/Chromium patches updated monthly.

---

## Architecture

- `main.js` — Main process lifecycle, protocol handler, IPC routing, context menus, updater
- `src/main/` — `security.js`, `shortcuts.js`, `extensions.js`, `downloads.js`, `deeplink.js`, `headers.js`, `network.js`
- `preload.js` — Minimal `window.omniDeck` `contextBridge` API
- `index.html`, `styles.css`, `src/renderer/` — Zero-build modular browser shell
- `newtab.html`, `src/newtab/newtab.js` — Strict-CSP local workspace start page
- `build/entitlements.mac.plist` — macOS Hardened Runtime entitlements
