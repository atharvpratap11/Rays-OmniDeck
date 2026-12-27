// Per-WebContents Network Throttling Presets via Chromium DevTools Protocol
const NETWORK_PRESETS = {
  online: {
    label: 'Online (No Throttling)',
    offline: false,
    latency: 0,
    downloadThroughput: -1,
    uploadThroughput: -1
  },
  'fast-4g': {
    label: 'Fast 4G (9 Mbps)',
    offline: false,
    latency: 60,
    downloadThroughput: (9 * 1024 * 1024) / 8,
    uploadThroughput: (1.5 * 1024 * 1024) / 8
  },
  'fast-3g': {
    label: 'Fast 3G (1.5 Mbps)',
    offline: false,
    latency: 150,
    downloadThroughput: (1.5 * 1024 * 1024) / 8,
    uploadThroughput: (750 * 1024) / 8
  },
  'slow-3g': {
    label: 'Slow 3G (400 kbps)',
    offline: false,
    latency: 400,
    downloadThroughput: (400 * 1024) / 8,
    uploadThroughput: (400 * 1024) / 8
  },
  offline: {
    label: 'Offline',
    offline: true,
    latency: 0,
    downloadThroughput: 0,
    uploadThroughput: 0
  }
};

async function applyNetworkProfile(contents, profileKey) {
  if (!contents || contents.isDestroyed()) {
    return { success: false, error: 'Tab is not active' };
  }
  const preset = NETWORK_PRESETS[profileKey];
  if (!preset) {
    return { success: false, error: 'Unknown network preset' };
  }

  const dbg = contents.debugger;
  try {
    if (profileKey === 'online') {
      if (dbg.isAttached()) {
        await dbg.sendCommand('Network.emulateNetworkConditions', {
          offline: false,
          latency: 0,
          downloadThroughput: -1,
          uploadThroughput: -1
        });
        dbg.detach();
      }
      return { success: true, profile: 'online' };
    }

    if (!dbg.isAttached()) {
      dbg.attach('1.3');
    }
    await dbg.sendCommand('Network.enable');
    await dbg.sendCommand('Network.emulateNetworkConditions', {
      offline: preset.offline,
      latency: preset.latency,
      downloadThroughput: preset.downloadThroughput,
      uploadThroughput: preset.uploadThroughput
    });
    return { success: true, profile: profileKey };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

module.exports = { NETWORK_PRESETS, applyNetworkProfile };
