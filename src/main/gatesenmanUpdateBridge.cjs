'use strict';
/**
 * Drop-in Electron bridge: version check + download latest Release asset + copyright About.
 * Copyright © 2026 gaosichun540（ken · https://x.com/gaosichun540）
 *
 */
const { createWriteStream } = require('fs');
const { mkdtemp, rm } = require('fs/promises');
const os = require('os');
const path = require('path');
const { Readable } = require('stream');
const { pipeline } = require('stream/promises');
const gate = require('../net/gate');
const { checkForUpdate, COPYRIGHT } = require('./githubReleaseUpdate.js');

async function downloadToTemp(url, filename, cfg) {
  const res = await gate.gatedFetch(url, {
    headers: { 'User-Agent': 'gatesenman-updater', Accept: 'application/octet-stream' },
    redirect: 'follow',
    signal: AbortSignal.timeout(600000),
  }, { cfg, purpose: 'release:download' });
  if (!res.ok || !res.body) {
    await res.body?.cancel();
    throw new Error(`下载失败（HTTP ${res.status}）`);
  }
  const dir = await mkdtemp(path.join(os.tmpdir(), 'mindtrace-update-'));
  const dest = path.join(dir, path.basename(filename));
  try {
    await pipeline(Readable.fromWeb(res.body), createWriteStream(dest));
    return dest;
  } catch (err) {
    await rm(dir, { recursive: true, force: true }).catch(() => {});
    throw err;
  }
}

function registerGatesenmanUpdates(opts) {
  const {
    app,
    Menu,
    dialog,
    shell,
    ipcMain,
    owner = 'gatesenman',
    repo,
    productName,
    getConfig = () => ({}),
    platform = process.platform,
    arch = process.arch,
    portable = Boolean(process.env.PORTABLE_EXECUTABLE_FILE),
  } = opts;
  if (!app || !repo) throw new Error('registerGatesenmanUpdates requires app and repo');
  const title = productName || repo;
  const packageKind = app.isPackaged && platform === 'win32' && arch === 'x64'
    ? (portable ? 'portable' : 'setup')
    : null;

  async function doCheck() {
    return checkForUpdate({ owner, repo, currentVersion: app.getVersion(), packageKind, cfg: getConfig() });
  }

  async function openReleaseLink(url) {
    const verdict = gate.check(url, getConfig(), 'release:open');
    if (!verdict.ok) {
      gate.record(url, 'release:open', verdict);
      throw new Error(verdict.reason);
    }
    await shell.openExternal(url);
  }

  async function showUpdateError(err) {
    await dialog?.showMessageBox({
      type: 'error',
      title: `${title} — 更新失败`,
      message: err.message,
      detail: '请重新检查更新，或打开 GitHub Release 页面手动下载。',
    });
  }

  async function promptForUpdate() {
    const info = await doCheck();
    if (!dialog) return info;
    if (!info.ok || !info.available) {
      await dialog.showMessageBox({
        type: info.ok ? 'info' : 'warning',
        title: `${title} — 检查更新`,
        message: info.message,
      });
      return info;
    }
    const downloadLabel = packageKind === 'portable' ? '在浏览器下载便携版' : '下载并打开安装包';
    const buttons = info.downloadUrl
      ? [downloadLabel, '打开 Release 页面', '取消']
      : ['打开 Release 页面', '取消'];
    let detail = '请到发布页选择适合当前平台的文件。';
    if (info.assetName) {
      detail = info.assetName;
      if (packageKind === 'portable') detail += '\n下载后，请先从托盘退出知迹，再运行新版。';
    }
    const { response } = await dialog.showMessageBox({
      type: 'info',
      title: `${title} — 发现新版本`,
      message: info.message,
      detail,
      buttons,
      defaultId: 0,
      cancelId: buttons.length - 1,
    });
    try {
      if (info.downloadUrl && response === 0) {
        if (packageKind === 'portable') {
          await openReleaseLink(info.downloadUrl);
        } else {
          const file = await downloadToTemp(info.downloadUrl, info.assetName, getConfig());
          const err = await shell.openPath(file);
          if (err) throw new Error(err);
        }
      } else if (response === (info.downloadUrl ? 1 : 0)) {
        await openReleaseLink(info.releaseUrl);
      }
    } catch (err) {
      await showUpdateError(err);
    }
    return info;
  }

  let activeFlow;
  function doUpdateFlow() {
    activeFlow ??= promptForUpdate().finally(() => { activeFlow = null; });
    return activeFlow;
  }

  function showUpdates() {
    void doUpdateFlow().catch((err) => console.warn('[gatesenman-update]', err));
  }

  async function showAbout() {
    if (!dialog) return;
    await dialog.showMessageBox({
      type: 'info',
      title: `关于 ${title}`,
      message: `${title} v${app.getVersion()}`,
      detail: `${COPYRIGHT}\n仓库：https://github.com/${owner}/${repo}\n发布：https://github.com/${owner}/${repo}/releases`,
    });
  }

  if (ipcMain && typeof ipcMain.handle === 'function') {
    ipcMain.handle('gatesenman:check-update', async () => doCheck());
    ipcMain.handle('gatesenman:run-update', doUpdateFlow);
    ipcMain.handle('gatesenman:about', async () => {
      await showAbout();
      return { version: app.getVersion(), copyright: COPYRIGHT };
    });
    ipcMain.handle('gatesenman:copyright', async () => COPYRIGHT);
  }

  function buildHelpSubmenu() {
    return [
      { label: '检查更新…', click: showUpdates },
      { label: '关于', click: () => { void showAbout(); } },
      { type: 'separator' },
      {
        label: '打开 GitHub Release',
        click: () => {
          void openReleaseLink(`https://github.com/${owner}/${repo}/releases/latest`)
            .catch(showUpdateError)
            .catch((err) => console.warn('[gatesenman-update]', err));
        },
      },
    ];
  }

  function installMenu() {
    if (!Menu) return;
    try {
      const help = {
        label: '帮助',
        submenu: buildHelpSubmenu(),
      };
      const existing = Menu.getApplicationMenu();
      if (existing) {
        const items = existing.items.map((i) => {
          // rebuild shallow template from existing is hard; append Help if missing
          return { label: i.label, submenu: i.submenu };
        });
        const hasHelp = items.some((i) => /帮助|Help/.test(String(i.label || '')));
        if (hasHelp) {
          // Rebuild menu with Help items augmented
          const template = [];
          for (const item of existing.items) {
            const label = String(item.label || '');
            if (/帮助|Help/.test(label)) {
              const sub = (item.submenu?.items || []).map((s) => ({
                label: s.label,
                type: s.type,
                role: s.role,
                click: s.click,
                accelerator: s.accelerator,
                enabled: s.enabled,
              }));
              // avoid duplicates
              if (!sub.some((s) => /检查更新/.test(String(s.label || '')))) {
                sub.unshift(...buildHelpSubmenu(), { type: 'separator' });
              }
              template.push({ label, submenu: sub });
            } else {
              template.push(item);
            }
          }
          Menu.setApplicationMenu(Menu.buildFromTemplate(template));
          return;
        }
        Menu.setApplicationMenu(Menu.buildFromTemplate([...existing.items, help]));
        return;
      }
      // Minimal default menu with Help
      Menu.setApplicationMenu(
        Menu.buildFromTemplate([
          ...(process.platform === 'darwin'
            ? [{ label: app.name, submenu: [{ role: 'about' }, { type: 'separator' }, { role: 'quit' }] }]
            : []),
          { label: '文件', submenu: [{ role: 'quit', label: '退出' }] },
          { label: '编辑', submenu: [{ role: 'copy' }, { role: 'paste' }, { role: 'selectAll' }] },
          help,
        ])
      );
    } catch (e) {
      console.warn('[gatesenman-update] installMenu failed', e);
    }
  }

  // Defer until app ready when possible
  if (app.isReady && app.isReady()) installMenu();
  else if (app.whenReady) app.whenReady().then(installMenu).catch(() => installMenu());
  else installMenu();

  return { doCheck, doUpdateFlow, showUpdates, showAbout, COPYRIGHT };
}

module.exports = { registerGatesenmanUpdates, downloadToTemp, COPYRIGHT };
