const fs = require('fs');
const path = require('path');
const { app, dialog, session } = require('electron');

const EXT_CONFIG_PATH = () => path.join(app.getPath('userData'), 'rays_extensions.json');

// Track persistent sessions only — Electron 45 throws if loading extensions into ephemeral memory sessions
const registeredSessions = new Set();

function getExtApi(sess) {
  if (!sess) return null;
  if (sess.extensions && typeof sess.extensions.loadExtension === 'function') {
    return sess.extensions;
  }
  if (typeof sess.loadExtension === 'function') {
    return sess;
  }
  return null;
}

function isPersistentSession(sess) {
  if (!sess) return false;
  if (typeof sess.isPersistent === 'function') return sess.isPersistent();
  return true;
}

function readExtensionsConfig() {
  try {
    const file = EXT_CONFIG_PATH();
    if (fs.existsSync(file)) {
      const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
      return Array.isArray(parsed) ? parsed : [];
    }
  } catch (_err) {}
  return [];
}

function writeExtensionsConfig(list) {
  try {
    fs.writeFileSync(EXT_CONFIG_PATH(), JSON.stringify(list, null, 2), 'utf8');
  } catch (err) {
    console.warn('[Extensions] Failed to save config:', err.message);
  }
}

async function loadIntoSession(sess, extPath) {
  if (!isPersistentSession(sess)) return null;
  const api = getExtApi(sess);
  if (!api) return null;
  try {
    // Disallow arbitrary file:// access by default for least privilege
    return await api.loadExtension(extPath, { allowFileAccess: false });
  } catch (err) {
    console.warn(`[Extensions] Could not load ${extPath} into session:`, err.message);
    return null;
  }
}

async function registerSession(sess) {
  if (!sess || !isPersistentSession(sess) || registeredSessions.has(sess)) return;
  registeredSessions.add(sess);

  const installed = readExtensionsConfig();
  for (const entry of installed) {
    if (entry?.path && fs.existsSync(path.join(entry.path, 'manifest.json'))) {
      await loadIntoSession(sess, entry.path);
    }
  }
}

async function reloadAllInstalledOnStartup() {
  registeredSessions.add(session.defaultSession);
  const installed = readExtensionsConfig();
  for (const entry of installed) {
    if (entry?.path && fs.existsSync(path.join(entry.path, 'manifest.json'))) {
      await loadIntoSession(session.defaultSession, entry.path);
    }
  }
}

async function loadUnpackedExtension(mainWindow) {
  if (!mainWindow || mainWindow.isDestroyed()) {
    return { success: false, error: 'No active window' };
  }

  const res = await dialog.showOpenDialog(mainWindow, {
    title: 'Select Unpacked Chrome Extension Folder',
    properties: ['openDirectory']
  });

  if (res.canceled || !res.filePaths.length) {
    return { success: false, canceled: true };
  }

  const extPath = res.filePaths[0];
  const manifestPath = path.join(extPath, 'manifest.json');
  if (!fs.existsSync(manifestPath)) {
    return { success: false, error: 'Selected folder does not contain manifest.json' };
  }

  const defaultApi = getExtApi(session.defaultSession);
  if (!defaultApi) {
    return { success: false, error: 'Extensions API unavailable in this runtime' };
  }

  try {
    const ext = await defaultApi.loadExtension(extPath, { allowFileAccess: false });

    // Propagate to every active persistent isolated tab partition
    for (const sess of registeredSessions) {
      if (sess !== session.defaultSession) {
        await loadIntoSession(sess, extPath);
      }
    }

    const list = readExtensionsConfig().filter((e) => e.path !== extPath && e.id !== ext.id);
    const entry = {
      id: ext.id,
      name: ext.name || path.basename(extPath),
      version: ext.version || '1.0.0',
      description: ext.manifest?.description || 'Universal Chrome extension across persistent isolated sessions',
      path: extPath
    };
    list.push(entry);
    writeExtensionsConfig(list);

    return { success: true, extension: entry, extensions: list };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

async function removeExtension(extId) {
  if (!extId || typeof extId !== 'string') {
    return { success: false, error: 'Invalid extension ID' };
  }

  for (const sess of registeredSessions) {
    const api = getExtApi(sess);
    try {
      if (api && typeof api.removeExtension === 'function') {
        api.removeExtension(extId);
      }
    } catch (_err) {}
  }

  const list = readExtensionsConfig().filter((e) => e.id !== extId);
  writeExtensionsConfig(list);
  return { success: true, extensions: list };
}

module.exports = {
  getExtApi,
  isPersistentSession,
  readExtensionsConfig,
  registerSession,
  reloadAllInstalledOnStartup,
  loadUnpackedExtension,
  removeExtension
};
