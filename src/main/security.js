const path = require('path');
const tls = require('tls');
const { URL, fileURLToPath } = require('url');
const { dialog } = require('electron');

const APP_ROOT = path.resolve(__dirname, '..', '..');
const INDEX_HTML_PATH = path.resolve(APP_ROOT, 'index.html');
const NEWTAB_HTML_PATH = path.resolve(APP_ROOT, 'newtab.html');

const SAFE_EXTERNAL_PROTOCOLS = new Set(['http:', 'https:']);
const ALLOWED_PARTITION_RE = /^(?:persist:(?:pilot|tab_[a-zA-Z0-9_-]+|role_[a-zA-Z0-9_-]+|gemini_session)|temp_[a-zA-Z0-9_-]+)$/;
const AUTO_ALLOW_PERMISSIONS = new Set(['clipboard-sanitized-write', 'fullscreen', 'pointerLock']);
const PROMPT_PERMISSIONS = new Set([
  'media',
  'camera',
  'microphone',
  'clipboard-read',
  'geolocation',
  'midi',
  'usb',
  'display-capture'
]);

const PERMISSION_LABELS = {
  media: 'camera and/or microphone',
  camera: 'camera',
  microphone: 'microphone',
  'clipboard-read': 'read your clipboard',
  geolocation: 'location',
  midi: 'MIDI devices',
  usb: 'USB devices',
  'display-capture': 'screen capture'
};

// Session-scoped user permission decisions: Map<string, boolean>
const permissionDecisions = new Map();
const configuredPermissionSessions = new WeakSet();

// Short-lived cache for real TLS certificate lookups: Map<origin, { expiresAt, info }>
const certCache = new Map();
const CERT_CACHE_TTL_MS = 60_000;

/**
 * Generates a realistic Chrome UA matching the actual bundled Chromium version
 * without exposing the Electron token.
 */
function getModernChromeUserAgent() {
  const chromeVersion = process.versions.chrome || '132.0.0.0';
  const major = chromeVersion.split('.')[0] || '132';
  const cleanVersion = `${major}.0.0.0`;

  if (process.platform === 'darwin') {
    return `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${cleanVersion} Safari/537.36`;
  }
  if (process.platform === 'win32') {
    return `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${cleanVersion} Safari/537.36`;
  }
  return `Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${cleanVersion} Safari/537.36`;
}

function getMobileUserAgent() {
  const chromeVersion = process.versions.chrome || '132.0.0.0';
  const major = chromeVersion.split('.')[0] || '132';
  return `Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/${major}.0.0.0 Mobile/15E148 Safari/604.1`;
}

function isExactLocalFile(targetUrl, expectedPath) {
  try {
    const parsed = new URL(targetUrl);
    if (parsed.protocol !== 'file:') return false;
    const resolved = path.resolve(fileURLToPath(parsed));
    return resolved === expectedPath;
  } catch (_err) {
    return false;
  }
}

function isAllowedMainWindowUrl(targetUrl) {
  return isExactLocalFile(targetUrl, INDEX_HTML_PATH);
}

function isAllowedGuestUrl(targetUrl) {
  try {
    const parsed = new URL(targetUrl);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') return true;
    if (parsed.protocol === 'about:' && targetUrl === 'about:blank') return true;
    if (parsed.protocol === 'file:') {
      return isExactLocalFile(targetUrl, NEWTAB_HTML_PATH);
    }
    return false;
  } catch (_err) {
    return false;
  }
}

function isSafeExternalUrl(targetUrl) {
  try {
    const parsed = new URL(targetUrl);
    return SAFE_EXTERNAL_PROTOCOLS.has(parsed.protocol);
  } catch (_err) {
    return false;
  }
}

function isAllowedPartition(partition) {
  return typeof partition === 'string' && ALLOWED_PARTITION_RE.test(partition);
}

function isLocalhostHostname(hostname) {
  const normalized = (hostname || '').toLowerCase();
  return normalized === 'localhost' || normalized === '127.0.0.1' || normalized === '::1' || normalized === '[::1]';
}

function isLocalhostUrl(targetUrl) {
  try {
    const parsed = new URL(targetUrl);
    return isLocalhostHostname(parsed.hostname);
  } catch (_err) {
    return false;
  }
}

/**
 * Verifies an IPC message came strictly from the main window's index.html frame.
 */
function isTrustedIpcSender(event, mainWindow) {
  if (!mainWindow || mainWindow.isDestroyed()) return false;
  if (event.sender !== mainWindow.webContents) return false;
  const senderUrl = event.senderFrame?.url || '';
  return isAllowedMainWindowUrl(senderUrl);
}

function getOriginFromUrl(targetUrl) {
  try {
    const parsed = new URL(targetUrl);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.origin;
    }
  } catch (_err) {}
  return '';
}

function getPermissionKey(partitionKey, origin, permission) {
  return `${partitionKey}|${origin}|${permission}`;
}

/**
 * Configures strict permission request and permission check handlers on a session.
 * Notifications are strictly blocked across all sessions by design.
 * Sensitive permissions (camera/mic/clipboard-read/geo/etc.) require explicit user consent per origin.
 */
function configureSessionPermissions(sess, getMainWindow, partitionKey = 'default') {
  if (!sess || configuredPermissionSessions.has(sess)) return;
  configuredPermissionSessions.add(sess);

  sess.setPermissionCheckHandler((webContents, permission, requestingOrigin) => {
    if (permission === 'notifications') return false;
    if (AUTO_ALLOW_PERMISSIONS.has(permission)) return true;
    const origin = requestingOrigin || getOriginFromUrl(webContents?.getURL?.() || '');
    if (!origin) return false;
    const key = getPermissionKey(partitionKey, origin, permission);
    return permissionDecisions.get(key) === true;
  });

  sess.setPermissionRequestHandler(async (webContents, permission, callback, details) => {
    try {
      // Notifications are always denied across every tab & partition
      if (permission === 'notifications') {
        callback(false);
        return;
      }

      if (AUTO_ALLOW_PERMISSIONS.has(permission)) {
        callback(true);
        return;
      }

      if (!PROMPT_PERMISSIONS.has(permission)) {
        callback(false);
        return;
      }

      const origin = details?.requestingUrl
        ? getOriginFromUrl(details.requestingUrl)
        : getOriginFromUrl(webContents?.getURL?.() || '');

      if (!origin) {
        callback(false);
        return;
      }

      const key = getPermissionKey(partitionKey, origin, permission);
      if (permissionDecisions.has(key)) {
        callback(permissionDecisions.get(key));
        return;
      }

      const win = typeof getMainWindow === 'function' ? getMainWindow() : null;
      if (!win || win.isDestroyed()) {
        callback(false);
        return;
      }

      const humanPermission = PERMISSION_LABELS[permission] || permission;
      const result = await dialog.showMessageBox(win, {
        type: 'question',
        title: 'Permission Request',
        message: `${origin} wants to access ${humanPermission}`,
        detail: `Session partition: ${partitionKey}\nAllowing applies only for this session until you restart Rays OmniDeck.`,
        buttons: ['Deny', 'Allow'],
        defaultId: 0,
        cancelId: 0,
        noLink: true
      });

      const granted = result.response === 1;
      permissionDecisions.set(key, granted);
      callback(granted);
    } catch (_err) {
      callback(false);
    }
  });
}

function formatX509Entity(entity) {
  if (!entity || typeof entity !== 'object') return 'Unknown';
  return entity.CN || entity.O || entity.OU || 'Unknown';
}

/**
 * Performs a real TLS handshake to inspect the live server certificate.
 * Never fabricates issuer/cipher/validity strings.
 */
function inspectTlsCertificate(targetUrl) {
  return new Promise((resolve) => {
    let urlObj;
    try {
      urlObj = new URL(targetUrl);
    } catch (_e) {
      resolve({ secure: false, status: 'Invalid URL', error: 'Could not parse URL' });
      return;
    }

    if (isExactLocalFile(targetUrl, NEWTAB_HTML_PATH)) {
      resolve({
        secure: true,
        isInternal: true,
        protocol: 'Local Workspace Page',
        host: 'rays.foundation',
        status: 'Local Internal Page',
        issuer: 'Bundled Application Asset',
        cipher: 'No network transport',
        validity: 'Offline'
      });
      return;
    }

    if (isLocalhostHostname(urlObj.hostname) && urlObj.protocol === 'http:') {
      resolve({
        secure: true,
        isLocal: true,
        protocol: 'HTTP Loopback',
        host: urlObj.host,
        status: 'Local Development Server',
        issuer: 'Loopback Interface (127.0.0.1)',
        cipher: 'Local-only (not routed over network)',
        validity: 'Dev Environment'
      });
      return;
    }

    if (urlObj.protocol !== 'https:') {
      resolve({
        secure: false,
        isHttps: false,
        protocol: `${urlObj.protocol.replace(':', '').toUpperCase()} (Unencrypted)`,
        host: urlObj.host,
        status: 'Not Secure — Unencrypted Connection',
        issuer: 'None',
        cipher: 'None (plaintext traffic)',
        validity: 'Not verified'
      });
      return;
    }

    const cacheKey = urlObj.origin;
    const cached = certCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      resolve(cached.info);
      return;
    }

    const port = urlObj.port ? parseInt(urlObj.port, 10) : 443;
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      resolve({ secure: false, isHttps: true, host: urlObj.host, status: 'Invalid Port' });
      return;
    }

    let settled = false;
    const finish = (info, cache = false) => {
      if (settled) return;
      settled = true;
      if (cache) {
        certCache.set(cacheKey, { expiresAt: Date.now() + CERT_CACHE_TTL_MS, info });
      }
      resolve(info);
    };

    const socket = tls.connect({
      host: urlObj.hostname,
      port,
      servername: urlObj.hostname,
      rejectUnauthorized: false,
      timeout: 3500
    });

    socket.once('secureConnect', () => {
      try {
        const cert = socket.getPeerCertificate(false);
        const cipherInfo = socket.getCipher() || {};
        const protocol = socket.getProtocol() || 'Unknown TLS';
        const authorized = Boolean(socket.authorized);
        const authError = socket.authorizationError ? String(socket.authorizationError) : null;
        const isLocal = isLocalhostHostname(urlObj.hostname);

        const info = {
          secure: authorized,
          isHttps: true,
          isLocal,
          host: urlObj.host,
          status: authorized
            ? 'Connection is Secure'
            : (isLocal ? 'Self-Signed Localhost Certificate' : `Certificate Warning: ${authError || 'Untrusted'}`),
          protocol,
          cipher: cipherInfo.name ? `${cipherInfo.name} (${cipherInfo.version || ''})`.trim() : 'Unknown',
          subject: formatX509Entity(cert?.subject),
          issuer: formatX509Entity(cert?.issuer),
          validFrom: cert?.valid_from || null,
          validTo: cert?.valid_to || null,
          fingerprint: cert?.fingerprint256 || null,
          authError
        };
        socket.end();
        finish(info, true);
      } catch (err) {
        socket.destroy();
        finish({ secure: false, isHttps: true, host: urlObj.host, status: 'Inspection Error', error: err.message });
      }
    });

    socket.once('timeout', () => {
      socket.destroy();
      finish({ secure: false, isHttps: true, host: urlObj.host, status: 'TLS Handshake Timed Out' });
    });

    socket.once('error', (err) => {
      socket.destroy();
      finish({
        secure: false,
        isHttps: true,
        host: urlObj.host,
        status: 'Could Not Verify Certificate',
        error: err.message
      });
    });
  });
}

module.exports = {
  APP_ROOT,
  INDEX_HTML_PATH,
  NEWTAB_HTML_PATH,
  getModernChromeUserAgent,
  getMobileUserAgent,
  isExactLocalFile,
  isAllowedMainWindowUrl,
  isAllowedGuestUrl,
  isSafeExternalUrl,
  isAllowedPartition,
  isLocalhostHostname,
  isLocalhostUrl,
  isTrustedIpcSender,
  configureSessionPermissions,
  inspectTlsCertificate
};
