const assert = require('node:assert/strict');
const { test } = require('node:test');
const path = require('node:path');
const { readFile, rm } = require('node:fs/promises');
const { checkForUpdate } = require('../src/main/githubReleaseUpdate');
const { registerGatesenmanUpdates } = require('../src/main/gatesenmanUpdateBridge.cjs');

const repoUrl = 'https://github.com/gatesenman/mindtrace/releases';
const releaseUrl = `${repoUrl}/tag/v2.5.0`;
const asset = (name) => ({ name, browser_download_url: `${repoUrl}/download/v2.5.0/${name}` });
const installer = asset('MindTrace-2.5.0-setup.exe');
const portable = asset('MindTrace-2.5.0-portable.exe');
const release = {
  tag_name: 'v2.5.0',
  html_url: releaseUrl,
  assets: [asset('mindtrace-2.5.0-source.zip'), portable, asset('SHA256SUMS.txt'), installer],
};
const checkOpts = { owner: 'gatesenman', repo: 'mindtrace', currentVersion: '2.4.9' };

test('only offers the requested package for the latest version', async () => {
  for (const [packageKind, expected] of [['setup', installer], ['portable', portable], [null, null]]) {
    const result = await checkForUpdate({ ...checkOpts, packageKind, fetchImpl: async () => Response.json(release) });
    assert.equal(result.available, true);
    assert.equal(result.downloadUrl, expected?.browser_download_url ?? null);
  }
  const result = await checkForUpdate({
    ...checkOpts, packageKind: 'setup',
    fetchImpl: async () => Response.json({ ...release, assets: [portable, asset('MindTrace-2.4.9-setup.exe')] }),
  });
  assert.equal(result.downloadUrl, null);
  assert.equal(result.releaseUrl, releaseUrl);
});

test('an up-to-date installation has no download action', async () => {
  const result = await checkForUpdate({
    ...checkOpts, currentVersion: '2.5.0', packageKind: 'setup',
    fetchImpl: async () => Response.json(release),
  });
  assert.equal(result.ok, true);
  assert.equal(result.available, false);
  assert.equal(result.downloadUrl, null);
});

test('check failures return messages and local-only mode prevents the network request', async () => {
  const cases = [
    [async () => { throw new TypeError('fetch failed'); }, /网络连接/],
    [async () => { throw new DOMException('', 'TimeoutError'); }, /超时/],
    [async () => new Response('bad JSON'), /无法读取/],
    [async () => new Response(null, { status: 404 }), /尚未发布/],
    [async () => new Response(null, { status: 403 }), /HTTP 403/],
    [async () => Response.json({ tag_name: 'unversioned' }), /版本号无效/],
  ];
  for (const [fetchImpl, message] of cases) {
    const result = await checkForUpdate({ ...checkOpts, fetchImpl });
    assert.equal(result.ok, false);
    assert.match(result.message, message);
  }
  const fetchImpl = test.mock.fn();
  const result = await checkForUpdate({ ...checkOpts, cfg: { privacy: { localOnly: true } }, fetchImpl });
  assert.equal(fetchImpl.mock.callCount(), 0);
  assert.equal(result.ok, false);
  assert.match(result.message, /仅本地模式/);
});

function makeFlow(t, opts = {}) {
  const {
    isPortable = false,
    isPackaged = true,
    platform = 'win32',
    arch = 'x64',
    onPrompt = ({ cancelId }) => cancelId,
    download = () => new Response('installer'),
  } = opts;
  const handlers = new Map();
  const cfg = { privacy: { localOnly: false } };
  const fetch = t.mock.method(globalThis, 'fetch', async (url) => {
    if (url.startsWith('https://api.github.com/')) return Response.json(release);
    assert.equal(url, installer.browser_download_url);
    return download();
  });
  const dialog = t.mock.fn(async (options) => ({ response: onPrompt(options, cfg) }));
  const openPath = t.mock.fn(async (file) => {
    try {
      assert.equal(path.basename(file), installer.name);
      assert.equal(await readFile(file, 'utf8'), 'installer');
    } finally {
      await rm(path.dirname(file), { recursive: true, force: true });
    }
    return '';
  });
  const openExternal = t.mock.fn(async () => {});
  const updater = registerGatesenmanUpdates({
    app: { isPackaged, getVersion: () => checkOpts.currentVersion },
    repo: checkOpts.repo, getConfig: () => cfg, platform, arch, portable: isPortable,
    dialog: { showMessageBox: dialog }, shell: { openExternal, openPath },
    ipcMain: { handle: (name, handler) => handlers.set(name, handler) },
  });
  return { ...updater, handlers, cfg, fetch, dialog, openPath, openExternal };
}

test('the portable build downloads in the browser and prompts the user to quit first', async (t) => {
  const flow = makeFlow(t, { isPortable: true, onPrompt: () => 0 });
  await flow.doUpdateFlow();
  const prompt = flow.dialog.mock.calls[0].arguments[0];
  assert.equal(prompt.buttons[0], '在浏览器下载便携版');
  assert.match(prompt.detail, /从托盘退出/);
  assert.deepEqual(flow.openExternal.mock.calls[0].arguments, [portable.browser_download_url]);
  assert.equal(flow.fetch.mock.callCount(), 1);
  assert.equal(flow.openPath.mock.callCount(), 0);
});

test('the installer is downloaded and opened once after confirmation', async (t) => {
  const flow = makeFlow(t, { onPrompt: () => 0 });
  const first = flow.doUpdateFlow();
  assert.equal(flow.doUpdateFlow(), first);
  await first;
  assert.equal(flow.dialog.mock.callCount(), 1);
  assert.equal(flow.fetch.mock.callCount(), 2);
  assert.equal(flow.openPath.mock.callCount(), 1);
  assert.equal(flow.openPath.mock.calls[0].error, undefined);
  assert.equal(flow.openExternal.mock.callCount(), 0);
});

test('developer and unsupported builds link to the release page', async (t) => {
  for (const opts of [{ isPackaged: false }, { platform: 'linux' }, { arch: 'arm64' }]) {
    await t.test(JSON.stringify(opts), async (sub) => {
      const flow = makeFlow(sub, { ...opts, onPrompt: () => 0 });
      await flow.doUpdateFlow();
      assert.deepEqual(flow.dialog.mock.calls[0].arguments[0].buttons, ['打开 Release 页面', '取消']);
      assert.deepEqual(flow.openExternal.mock.calls[0].arguments, [releaseUrl]);
      assert.equal(flow.fetch.mock.callCount(), 1);
    });
  }
});

test('cancel from the IPC entry point leaves downloads and the browser untouched', async (t) => {
  const flow = makeFlow(t);
  await flow.handlers.get('gatesenman:run-update')();
  assert.equal(flow.dialog.mock.callCount(), 1);
  assert.equal(flow.fetch.mock.callCount(), 1);
  assert.equal(flow.openPath.mock.callCount(), 0);
  assert.equal(flow.openExternal.mock.callCount(), 0);
});

test('a failed download is visible and the user can retry', async (t) => {
  const flow = makeFlow(t, {
    onPrompt: () => 0,
    download: () => new Response(null, { status: 503 }),
  });
  await flow.doUpdateFlow();
  await flow.doUpdateFlow();
  assert.equal(flow.dialog.mock.callCount(), 4);
  const error = flow.dialog.mock.calls[1].arguments[0];
  assert.equal(error.type, 'error');
  assert.match(error.message, /HTTP 503/);
  assert.equal(flow.openPath.mock.callCount(), 0);
});

test('local-only mode is checked again before downloading or opening a link', async (t) => {
  for (const isPortable of [false, true]) {
    await t.test(isPortable ? 'portable' : 'installer', async (sub) => {
      const flow = makeFlow(sub, { isPortable, onPrompt: (_, cfg) => { cfg.privacy.localOnly = true; return 0; } });
      await flow.doUpdateFlow();
      assert.equal(flow.fetch.mock.callCount(), 1);
      assert.equal(flow.openPath.mock.callCount(), 0);
      assert.equal(flow.openExternal.mock.callCount(), 0);
      assert.match(flow.dialog.mock.calls[1].arguments[0].message, /仅本地模式/);
    });
  }
});
