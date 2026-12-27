const { isAllowedPartition } = require('./security');

// RFC-7230 token characters for HTTP header names
const HEADER_NAME_RE = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]{1,64}$/;
const CONTROL_CHAR_RE = /[\r\n\0]/;
const BLOCKED_HEADERS = new Set([
  'host',
  'content-length',
  'connection',
  'transfer-encoding',
  'upgrade',
  'te',
  'trailer',
  'proxy-connection',
  'keep-alive',
  'accept-encoding'
]);

const MAX_HEADERS_PER_PARTITION = 25;
const MAX_VALUE_LEN = 2048;

// Map<partition, Array<{ name: string, value: string, enabled: boolean }>>
const partitionHeaders = new Map();
const attachedSessions = new WeakSet();

function sanitizeHeaders(rawList) {
  if (!Array.isArray(rawList)) return [];
  const clean = [];
  for (const entry of rawList.slice(0, MAX_HEADERS_PER_PARTITION)) {
    if (!entry || typeof entry !== 'object') continue;
    const name = String(entry.name || '').trim();
    const value = String(entry.value ?? '');
    if (!HEADER_NAME_RE.test(name)) continue;
    if (BLOCKED_HEADERS.has(name.toLowerCase())) continue;
    if (CONTROL_CHAR_RE.test(value) || value.length > MAX_VALUE_LEN) continue;
    clean.push({
      name,
      value,
      enabled: entry.enabled !== false
    });
  }
  return clean;
}

function attachHeaderInjector(sess, partition) {
  if (!sess || !isAllowedPartition(partition) || attachedSessions.has(sess)) return;
  attachedSessions.add(sess);

  sess.webRequest.onBeforeSendHeaders((details, callback) => {
    const rules = partitionHeaders.get(partition);
    if (!rules || rules.length === 0) {
      callback({ requestHeaders: details.requestHeaders });
      return;
    }

    const updated = { ...details.requestHeaders };
    for (const rule of rules) {
      if (!rule.enabled) continue;
      // Remove any existing case-variant before writing our override
      const lower = rule.name.toLowerCase();
      for (const existingKey of Object.keys(updated)) {
        if (existingKey.toLowerCase() === lower) {
          delete updated[existingKey];
        }
      }
      updated[rule.name] = rule.value;
    }
    callback({ requestHeaders: updated });
  });
}

function setPartitionHeaders(partition, rawList, sess) {
  if (!isAllowedPartition(partition)) {
    return { success: false, error: 'Invalid partition' };
  }
  const clean = sanitizeHeaders(rawList);
  if (clean.length === 0) {
    partitionHeaders.delete(partition);
  } else {
    partitionHeaders.set(partition, clean);
  }
  if (sess) attachHeaderInjector(sess, partition);
  return { success: true, headers: clean };
}

function getPartitionHeaders(partition) {
  if (!isAllowedPartition(partition)) return [];
  return partitionHeaders.get(partition) || [];
}

module.exports = {
  sanitizeHeaders,
  attachHeaderInjector,
  setPartitionHeaders,
  getPartitionHeaders
};
