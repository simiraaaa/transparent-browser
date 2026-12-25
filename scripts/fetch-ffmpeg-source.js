// 同梱する libffmpeg.dylib の対応ソースを dist/ に集める。リリースに添付して、アプリと同じ場所から取れるようにする (LGPL)。
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { devDependencies } = require('../package.json');

const root = path.join(__dirname, '..');
const notices = fs.readFileSync(path.join(root, 'THIRD_PARTY_NOTICES.txt'), 'utf8');
const chromium = /^Chromium ([\d.]+)/m.exec(notices)[1];
const revision = /third_party\/ffmpeg\/\+\/([0-9a-f]{40})/.exec(notices)[1];
const electron = devDependencies.electron;

const archives = [
  {
    file: `ffmpeg-${revision.slice(0, 12)}-source.tar.gz`,
    url: `https://chromium.googlesource.com/chromium/third_party/ffmpeg/+archive/${revision}.tar.gz`,
    expected: 'chromium/config/Chrome/mac/arm64/config.h',
  },
  {
    file: `chromium-build-${chromium}-source.tar.gz`,
    url: `https://chromium.googlesource.com/chromium/src/+archive/refs/tags/${chromium}/build.tar.gz`,
    expected: 'config/compiler/compiler.gni',
  },
  {
    file: `electron-${electron}-source.tar.gz`,
    url: `https://codeload.github.com/electron/electron/tar.gz/refs/tags/v${electron}`,
    expected: `electron-${electron}/patches/ffmpeg/.patches`,
  },
];

const download = async ({ file, url, expected }) => {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url} が ${response.status} を返した`);
  const destination = path.join(root, 'dist', file);
  fs.writeFileSync(destination, Buffer.from(await response.arrayBuffer()));
  const entries = execFileSync('tar', ['-tzf', destination], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).split('\n');
  if (!entries.includes(expected)) throw new Error(`${file} に ${expected} が無い`);
  console.log(`${file} (${fs.statSync(destination).size} bytes)`);
};

fs.mkdirSync(path.join(root, 'dist'), { recursive: true });
Promise.all(archives.map(download)).catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
