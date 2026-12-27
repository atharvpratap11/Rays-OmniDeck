const { shell } = require('electron');

const watchedSessions = new WeakSet();
const downloadItems = new Map(); // id -> { item, record }
let downloadSeq = 0;

function attachDownloadManager(sess, getMainWindow) {
  if (!sess || watchedSessions.has(sess)) return;
  watchedSessions.add(sess);

  sess.on('will-download', (_event, item) => {
    downloadSeq += 1;
    const id = `dl_${downloadSeq}_${Date.now()}`;
    const record = {
      id,
      filename: item.getFilename() || 'download',
      url: item.getURL(),
      totalBytes: item.getTotalBytes(),
      receivedBytes: 0,
      state: 'progressing',
      savePath: '',
      startedAt: Date.now()
    };

    downloadItems.set(id, { item, record });

    const emit = () => {
      const win = getMainWindow();
      if (win && !win.isDestroyed()) {
        win.webContents.send('downloads:updated', { ...record });
      }
    };

    let lastEmit = 0;
    emit();

    item.on('updated', (_e, state) => {
      record.receivedBytes = item.getReceivedBytes();
      record.totalBytes = item.getTotalBytes();
      record.savePath = item.getSavePath() || '';
      record.state = state === 'interrupted' ? 'interrupted' : 'progressing';

      const now = Date.now();
      if (now - lastEmit > 120) {
        lastEmit = now;
        emit();
      }
    });

    item.once('done', (_e, state) => {
      record.receivedBytes = item.getReceivedBytes();
      record.totalBytes = item.getTotalBytes();
      record.savePath = item.getSavePath() || '';
      record.state = state; // 'completed' | 'cancelled' | 'interrupted'
      emit();
    });
  });
}

function listDownloads() {
  return Array.from(downloadItems.values())
    .map(({ record }) => ({ ...record }))
    .sort((a, b) => b.startedAt - a.startedAt)
    .slice(0, 50);
}

function cancelDownload(id) {
  const entry = downloadItems.get(id);
  if (!entry || entry.record.state !== 'progressing') return false;
  entry.item.cancel();
  return true;
}

async function openDownload(id) {
  const entry = downloadItems.get(id);
  if (!entry || !entry.record.savePath || entry.record.state !== 'completed') return false;
  const err = await shell.openPath(entry.record.savePath);
  return err === '';
}

function showDownloadInFolder(id) {
  const entry = downloadItems.get(id);
  if (!entry || !entry.record.savePath) return false;
  shell.showItemInFolder(entry.record.savePath);
  return true;
}

function clearCompletedDownloads() {
  for (const [id, entry] of downloadItems.entries()) {
    if (entry.record.state !== 'progressing') {
      downloadItems.delete(id);
    }
  }
  return listDownloads();
}

module.exports = {
  attachDownloadManager,
  listDownloads,
  cancelDownload,
  openDownload,
  showDownloadInFolder,
  clearCompletedDownloads
};
