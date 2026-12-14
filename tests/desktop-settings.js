const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { once } = require('node:events');
const { setTimeout: delay } = require('node:timers/promises');
const { app, nativeTheme } = require('electron');
const { loginOptions, readLogin, changeLogin } = require('../src/main/desktopLogin');

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mindtrace-desktop-settings-'));
app.setPath('userData', root);
const mainCreated = once(app, 'browser-window-created');
const watchdog = setTimeout(() => { console.error('Desktop settings test timed out'); app.exit(1); }, 25000);
let quittingFromClose = false;
app.on('will-quit', () => {
  clearTimeout(watchdog);
  if (!quittingFromClose) {
    console.error('Window close must only quit in quit mode');
    app.exit(1);
    return;
  }
  console.log('PASS close-to-tray keeps MindTrace running; quit mode exits it');
});
process.on('exit', () => {
  try { fs.rmSync(root, { recursive: true, force: true }); } catch (_) {}
});

function testLogin() {
  const portable = { PORTABLE_EXECUTABLE_FILE: 'C:/Apps/MindTrace-portable.exe' };
  let settings = { openAtLogin: false, executableWillLaunchAtLogin: false };
  const osApp = {
    isPackaged: true,
    getLoginItemSettings: () => settings,
    setLoginItemSettings({ path, openAtLogin }) {
      assert.equal(path, portable.PORTABLE_EXECUTABLE_FILE);
      settings = { openAtLogin, executableWillLaunchAtLogin: openAtLogin };
    }
  };
  const options = loginOptions(osApp, 'win32', portable);
  assert.equal(loginOptions({ isPackaged: false }, 'win32', portable), null);
  assert.equal(loginOptions(osApp, 'linux'), null);
  assert.deepEqual(changeLogin(osApp, true, options), { ok: true });
  assert.equal(readLogin(osApp, options).enabled, true);
  settings.executableWillLaunchAtLogin = false;
  assert.equal(readLogin(osApp, options).enabled, false, 'respect Windows disabling startup');
  assert.deepEqual(changeLogin(osApp, false, options), { ok: true });
  settings = { status: 'requires-approval', openAtLogin: true };
  assert.deepEqual(readLogin(osApp, loginOptions(osApp, 'darwin')),
    { supported: true, enabled: false, requiresApproval: true });
  console.log('PASS packaged and portable login configuration, Windows override and macOS approval state');
}

async function until(check) {
  for (let i = 0; i < 80; i++) {
    if (await check()) return;
    await delay(50);
  }
  assert.fail('Renderer did not apply the preference');
}

async function testCapture(evaluate) {
  const worker = require('../src/worker/host');
  const readButton = () => evaluate(`(() => {
    const button = document.getElementById('btn-pause');
    return [button.textContent.trim(), document.getElementById('capture-announcement').textContent,
      button.title, button.getAttribute('aria-label'), button.dataset.mode, button.dataset.status, button.disabled];
  })()`);
  async function expectButton(status, action, mode, tone, running) {
    await until(async () => (await readButton())[0] === status);
    assert.deepEqual(await readButton(), [status, status, status + ' · ' + action, status + '，' + action, mode, tone, false]);
    assert.equal(worker.isStarted(), running);
  }
  const click = () => evaluate('document.getElementById("btn-pause").click()');

  await expectButton('等待开始采集', '开始采集', 'resume', 'off', false);
  assert.equal((await evaluate('window.mindtrace.getState()')).config.privacy.paused, false);
  assert.equal((await evaluate('window.mindtrace.r24("backfill", { days: 1 })')).ok, false);
  await evaluate('window.mindtrace.setConfig({ privacy: { idleThresholdSec: 180 } })');
  await expectButton('等待开始采集', '开始采集', 'resume', 'off', false);
  await click();
  await expectButton('采集中', '暂停采集', 'pause', 'on', true);
  for (const enabled of [true, false]) {
    assert.deepEqual(await evaluate(`window.mindtrace.setDesktopPreference('startCollectingOnLaunch', ${enabled})`), { ok: true });
    await expectButton('采集中', '暂停采集', 'pause', 'on', true);
  }
  await evaluate('window.mindtrace.setConfig({ privacy: { idleThresholdSec: 240 } })');
  await expectButton('采集中', '暂停采集', 'pause', 'on', true);
  await click();
  await expectButton('已暂停', '恢复采集', 'resume', 'pause', false);
  await evaluate('document.getElementById("net-pill").click()');
  assert.equal(await evaluate('document.activeElement.id'), 'net-ledger');
  await click();
  await expectButton('采集中', '暂停采集', 'pause', 'on', true);

  await evaluate('window.mindtrace.setConfig({ collectors: { downloads: false } })');
  await until(async () => (await readButton())[0] === '未开启采集项');
  assert.deepEqual((await readButton()).slice(1), ['未开启采集项', '未开启采集项 · 去开启采集项',
    '未开启采集项，去开启采集项', 'setup', 'off', false]);
  await click();
  assert.equal(await evaluate('document.body.dataset.view'), 'collect');
  await evaluate('window.mindtrace.setConfig({ authorized: false, onboardingCompleted: false })');
  await until(async () => (await readButton())[0] === '未就绪');
  assert.deepEqual(await readButton(), ['未就绪', '未就绪', '未就绪', '未就绪', 'setup', 'off', true]);
  console.log('PASS startup collection disabled, manual start, live settings changes, pause/resume and disabled sources');
}

async function testShell(main, evaluate) {
  main.setSize(1024, 680);
  await until(() => evaluate('innerWidth === 1024 && innerHeight === 680'));
  await evaluate('window.mindtrace.setConfig({ onboardingCompleted: true })');
  await evaluate('refreshState()');
  const measure = () => evaluate(`(() => {
    const nav = document.getElementById('nav');
    const settings = nav.querySelector('[data-view="ai"]');
    const bounds = el => el.getBoundingClientRect();
    return {
      lastItemFits: bounds(settings).bottom <= bounds(nav).bottom,
      toolbarFits: bounds(document.querySelector('.cmd-trigger')).right <= bounds(document.getElementById('btn-pause')).left &&
          bounds(document.getElementById('net-pill')).right <= bounds(document.getElementById('win-min')).left &&
          bounds(document.getElementById('win-close')).right <= innerWidth,
      nativeScrollbars: [nav, document.querySelector('.main')].every(el =>
        getComputedStyle(el).scrollbarWidth === 'auto' && getComputedStyle(el, '::-webkit-scrollbar').width === 'auto')
    };
  })()`);
  const expected = { lastItemFits: true, toolbarFits: true, nativeScrollbars: true };
  assert.deepEqual(await measure(), expected);
  await evaluate('document.getElementById("btn-sidebar-toggle").click()');
  assert.deepEqual(await measure(), expected);
  await evaluate('document.getElementById("btn-sidebar-toggle").click()');
  await evaluate('document.getElementById("btn-pause").click()');
  assert.equal(await evaluate('document.body.dataset.view'), 'collect');
  assert.equal((await evaluate('window.mindtrace.getState()')).config.authorized, false);
  await evaluate('document.getElementById("net-pill").click()');
  assert.equal(await evaluate('document.getElementById("tab-usage").getAttribute("aria-selected")'), 'true');
  assert.equal(await evaluate('document.activeElement.id'), 'net-ledger');
  await until(() => evaluate('document.getElementById("net-pill-text").textContent === "仅本地"'));
  assert.ok(await evaluate('document.querySelector("#panel-about #app-version-label").textContent.startsWith("v")'));

  main.webContents.setZoomFactor(2);
  await until(() => evaluate('innerWidth === 512'));
  const zoomed = await measure();
  assert.equal(zoomed.toolbarFits, true);
  assert.equal(zoomed.nativeScrollbars, true);
  await evaluate('document.getElementById("btn-sidebar-toggle").focus()');
  function key(keyCode) {
    main.webContents.sendInputEvent({ type: 'keyDown', keyCode });
    main.webContents.sendInputEvent({ type: 'keyUp', keyCode });
  }
  const active = id => until(() => evaluate(`document.activeElement.id === '${id}'`));
  for (const id of ['btn-cmd-open', 'btn-pause', 'recall-btn', 'net-pill', 'btn-theme', 'win-min', 'win-max', 'win-close']) {
    key('Tab');
    await active(id);
    assert.equal(await evaluate('document.activeElement.matches(":focus-visible")'), true);
    if (id === 'btn-cmd-open') {
      key('Space');
      await active('cmd-input');
      key('Escape');
      await active('btn-cmd-open');
    }
  }
  main.webContents.setZoomFactor(1);
  console.log('PASS native scrollbars, full sidebar, and keyboard-accessible toolbar at 100% and 200% zoom');
}

async function run() {
  testLogin();
  await app.whenReady();
  const { DEFAULTS, loadConfig, saveConfig } = require('../src/main/config');
  const downloadFolder = path.join(root, 'downloads');
  fs.mkdirSync(downloadFolder);
  saveConfig({
    ...structuredClone(DEFAULTS), authorized: true, onboardingCompleted: true,
    startCollectingOnLaunch: false, collectors: { ...DEFAULTS.collectors, downloads: true }, downloadFolder
  });
  require('../src/main/main');
  const [, main] = await mainCreated;
  await once(main, 'ready-to-show');
  const evaluate = (js) => main.webContents.executeJavaScript(js);
  const read = () => evaluate('window.mindtrace.getDesktopPreferences()');
  const write = (key, value) => evaluate(`window.mindtrace.setDesktopPreference(${JSON.stringify(key)}, ${JSON.stringify(value)})`);
  assert.equal((await read()).theme, 'system', 'first launch defaults to system appearance');
  assert.equal(nativeTheme.themeSource, 'system');
  await until(() => evaluate('!!window.MTUX && !document.getElementById("desktop-theme").disabled'));
  assert.equal(await evaluate('document.getElementById("tab-general").getAttribute("aria-selected")'), 'true');
  assert.equal(await evaluate('document.getElementById("desktop-login").disabled'), true);
  assert.equal(await evaluate('document.getElementById("desktop-start-collection").checked'), false);
  await testCapture(evaluate);
  await testShell(main, evaluate);

  const recallCreated = once(app, 'browser-window-created');
  await evaluate('document.getElementById("recall-btn").click()');
  const [, recall] = await recallCreated;
  if (recall.webContents.isLoadingMainFrame()) await once(recall.webContents, 'did-finish-load');
  for (const theme of ['dark', 'light', 'system']) {
    assert.deepEqual(await write('theme', theme), { ok: true });
    assert.equal(nativeTheme.themeSource, theme);
    const dark = nativeTheme.shouldUseDarkColors;
    await until(async () => (await evaluate('document.body.dataset.theme')) === (dark ? 'dark' : 'light') &&
       (await recall.webContents.executeJavaScript('document.body.classList.contains("dark")')) === dark);
  }
  assert.equal((await write('theme', 'invalid')).ok, false);
  assert.equal((await write('authorized', true)).ok, false);
  assert.equal((await write('startCollectingOnLaunch', 'true')).ok, false);
  assert.equal((await evaluate('window.mindtrace.getState()')).config.authorized, false);
  assert.deepEqual(await write('theme', 'dark'), { ok: true });
  assert.deepEqual(await write('desktopNotifications', false), { ok: true });
  assert.deepEqual(await write('startCollectingOnLaunch', true), { ok: true });
  assert.deepEqual(await read(), {
    theme: 'dark', startCollectingOnLaunch: true, closeBehavior: 'tray', desktopNotifications: false,
    login: { supported: false, enabled: false, requiresApproval: false }
  });
  const persisted = loadConfig();
  assert.equal(persisted.theme, 'dark');
  assert.equal(persisted.desktopNotifications, false);
  assert.equal(persisted.startCollectingOnLaunch, true);
  assert.equal(persisted.authorized, false);
  assert.equal(persisted.privacy.paused, false);
  console.log('PASS shared native theme, system mode, validation and encrypted desktop preferences');

  main.close();
  assert.equal(main.isDestroyed(), false);
  assert.equal(main.isVisible(), false);
  assert.deepEqual(await write('closeBehavior', 'quit'), { ok: true });
  assert.equal(loadConfig().closeBehavior, 'quit');
  quittingFromClose = true;
  main.close();
}

run().catch(err => { console.error(err); app.exit(1); });
