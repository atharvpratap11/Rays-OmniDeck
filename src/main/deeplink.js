const { URL } = require('url');
const { isSafeExternalUrl } = require('./security');

const ALLOWED_MODES = new Set(['pilot', 'tab', 'role', 'ephemeral']);
const ROLE_KEY_RE = /^[a-zA-Z0-9_-]{1,32}$/;

/**
 * Parses an omnideck:// deep link strictly into a safe navigation command.
 * Supported forms:
 *   omnideck://open?url=http://localhost:3000&role=RoleA&mode=tab
 *   omnideck://split?left=http://localhost:3000&right=http://localhost:3000
 */
function parseDeepLink(rawArg) {
  if (typeof rawArg !== 'string' || !rawArg.toLowerCase().startsWith('omnideck://')) {
    return null;
  }

  let parsed;
  try {
    parsed = new URL(rawArg);
  } catch (_err) {
    return null;
  }

  if (parsed.protocol !== 'omnideck:') return null;

  const action = (parsed.hostname || parsed.pathname.replace(/^\/+/, '')).toLowerCase();

  if (action === 'open') {
    const targetUrl = parsed.searchParams.get('url') || '';
    if (!isSafeExternalUrl(targetUrl)) return null;
    const rawRole = parsed.searchParams.get('role') || '';
    const rawMode = (parsed.searchParams.get('mode') || 'tab').toLowerCase();
    return {
      action: 'open',
      url: targetUrl,
      role: ROLE_KEY_RE.test(rawRole) ? rawRole : undefined,
      isolationMode: ALLOWED_MODES.has(rawMode) ? rawMode : 'tab'
    };
  }

  if (action === 'split') {
    const leftUrl = parsed.searchParams.get('left') || '';
    const rightUrl = parsed.searchParams.get('right') || '';
    if (!isSafeExternalUrl(leftUrl) || !isSafeExternalUrl(rightUrl)) return null;
    return {
      action: 'split',
      leftUrl,
      rightUrl
    };
  }

  return null;
}

function extractDeepLinkFromArgv(argv) {
  if (!Array.isArray(argv)) return null;
  for (const arg of argv) {
    const parsed = parseDeepLink(arg);
    if (parsed) return parsed;
  }
  return null;
}

module.exports = { parseDeepLink, extractDeepLinkFromArgv };
