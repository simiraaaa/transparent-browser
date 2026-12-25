const fs = require('node:fs');

const REPOSITORY = 'simiraaaa/transparent-browser';
const TIMEOUT_MS = 5000;

const parseVersion = (version) => /^v?(\d+)\.(\d+)\.(\d+)$/.exec(version)?.slice(1).map(Number);

const isNewer = (candidate, current) => {
  const [a, b] = [parseVersion(candidate), parseVersion(current)];
  if (!a || !b) return false;
  const index = a.findIndex((number, i) => number !== b[i]);
  return index !== -1 && a[index] > b[index];
};

const readSkippedVersion = (file) => (fs.existsSync(file) ? fs.readFileSync(file, 'utf8').trim() : null);

const fetchLatestTag = async (fetch) => {
  const response = await fetch(`https://api.github.com/repos/${REPOSITORY}/releases/latest`, {
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  // 公開したリリースが 1 つも無いときは 404 が返る。
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`GitHub API が ${response.status} を返した`);
  return (await response.json()).tag_name;
};

const notifyUpdate = async ({ fetch, showMessageBox, openExternal, currentVersion, skippedVersionFile }) => {
  const latest = await fetchLatestTag(fetch);
  if (!latest || !isNewer(latest, currentVersion)) return;
  const skipped = readSkippedVersion(skippedVersionFile);
  if (skipped && !isNewer(latest, skipped)) return;

  const { response } = await showMessageBox({
    type: 'info',
    message: `新しいバージョン ${latest} があります`,
    detail: `今のバージョンは v${currentVersion} です。`,
    buttons: ['ダウンロードページを開く', 'あとで', 'このバージョンは飛ばす'],
    defaultId: 0,
    cancelId: 1,
  });
  if (response === 0) await openExternal(`https://github.com/${REPOSITORY}/releases/tag/${latest}`);
  if (response === 2) fs.writeFileSync(skippedVersionFile, latest);
};

module.exports = { isNewer, notifyUpdate };
