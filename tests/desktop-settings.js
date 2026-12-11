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
  await until(() => evaluate('document.getElementById("net-pill-text").textContent === "仅本地"'));
  assert.ok(await evaluate('document.querySelector("#panel-about #app-version-label").textContent.startsWith("v")'));
  console.log('PASS native scrollbars, full sidebar and top-right actions at minimum window size');
}

async function run() {
  testLogin();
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
  assert.equal((await evaluate('window.mindtrace.getState()')).config.authorized, false);
  assert.deepEqual(await write('theme', 'dark'), { ok: true });
  assert.deepEqual(await write('desktopNotifications', false), { ok: true });
  assert.deepEqual(await read(), {
    theme: 'dark', closeBehavior: 'tray', desktopNotifications: false,
    login: { supported: false, enabled: false, requiresApproval: false }
  });
  const persisted = require('../src/main/config').loadConfig();
  assert.equal(persisted.theme, 'dark');
  assert.equal(persisted.desktopNotifications, false);
  assert.equal(persisted.authorized, false);
  assert.equal(persisted.privacy.paused, false);
  console.log('PASS shared native theme, system mode, validation and encrypted desktop preferences');

  main.close();
  assert.equal(main.isDestroyed(), false);
  assert.equal(main.isVisible(), false);
  assert.deepEqual(await write('closeBehavior', 'quit'), { ok: true });
  assert.equal(require('../src/main/config').loadConfig().closeBehavior, 'quit');
  quittingFromClose = true;
  main.close();
}

run().catch(err => { console.error(err); app.exit(1); });
