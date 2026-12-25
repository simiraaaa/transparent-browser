const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { isNewer, notifyUpdate } = require('../update-notice');

const OPEN = 0;
const LATER = 1;
const SKIP = 2;

const launch = async (t, { latest, status = 200, answers = [LATER], skippedVersionFile, shown = [] }) => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'update-notice-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const file = skippedVersionFile ?? path.join(directory, 'skipped-version.txt');
  const opened = [];
  for (const answer of answers) {
    await notifyUpdate({
      fetch: async () => new Response(JSON.stringify({ tag_name: latest }), { status }),
      showMessageBox: async (options) => {
        shown.push(options.message);
        return { response: answer };
      },
      openExternal: async (url) => opened.push(url),
      currentVersion: '1.2.3',
      skippedVersionFile: file,
    });
  }
  return { shown, opened, file };
};

test('バージョンを数として比べる', () => {
  assert.equal(isNewer('v1.2.4', '1.2.3'), true);
  assert.equal(isNewer('v1.10.0', '1.9.9'), true);
  assert.equal(isNewer('v2.0.0', '1.9.9'), true);
  assert.equal(isNewer('v1.2.3', '1.2.3'), false);
  assert.equal(isNewer('v1.2.2', '1.2.3'), false);
  assert.equal(isNewer('v0.9.9', '1.0.0'), false);
  assert.equal(isNewer('nightly', '1.2.3'), false);
});

test('新しいリリースを知らせ、選ばれたらそのリリースのページを開く', async (t) => {
  const { shown, opened } = await launch(t, { latest: 'v1.3.0', answers: [OPEN] });
  assert.deepEqual(shown, ['新しいバージョン v1.3.0 があります']);
  assert.deepEqual(opened, ['https://github.com/simiraaaa/transparent-browser/releases/tag/v1.3.0']);
});

test('「あとで」なら次の起動でもう一度知らせる', async (t) => {
  const { shown, opened } = await launch(t, { latest: 'v1.3.0', answers: [LATER, LATER] });
  assert.equal(shown.length, 2);
  assert.deepEqual(opened, []);
});

test('飛ばしたバージョンは知らせず、その次のバージョンは知らせる', async (t) => {
  const skipped = await launch(t, { latest: 'v1.3.0', answers: [SKIP, LATER] });
  assert.equal(skipped.shown.length, 1);
  assert.deepEqual(skipped.opened, []);
  const next = await launch(t, { latest: 'v1.4.0', skippedVersionFile: skipped.file });
  assert.deepEqual(next.shown, ['新しいバージョン v1.4.0 があります']);
});

test('最新のリリースが、飛ばしたバージョンより前に戻っても知らせない', async (t) => {
  const { file } = await launch(t, { latest: 'v1.4.0', answers: [SKIP] });
  assert.deepEqual((await launch(t, { latest: 'v1.3.0', skippedVersionFile: file })).shown, []);
});

test('同じバージョンとリリースが無いときは何も出さない', async (t) => {
  assert.deepEqual((await launch(t, { latest: 'v1.2.3' })).shown, []);
  assert.deepEqual((await launch(t, { status: 404 })).shown, []);
});

test('GitHub が失敗を返したら、知らせずに失敗として返す', async (t) => {
  const shown = [];
  await assert.rejects(launch(t, { latest: 'v1.3.0', status: 403, shown }), /403/);
  assert.deepEqual(shown, []);
});
