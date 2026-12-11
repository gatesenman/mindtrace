function loginOptions(app, platform = process.platform, env = process.env) {
  if (!app.isPackaged) return null;
  if (platform === 'win32') return { path: env.PORTABLE_EXECUTABLE_FILE || process.execPath };
  return platform === 'darwin' ? {} : null;
}

function readLogin(app, options = loginOptions(app)) {
  if (!options) return { supported: false, enabled: false, requiresApproval: false };
  try {
    const status = app.getLoginItemSettings(options);
    return {
      supported: true,
      enabled: status.openAtLogin && (options.path ? status.executableWillLaunchAtLogin : status.status !== 'requires-approval'),
      requiresApproval: status.status === 'requires-approval'
    };
  } catch (_) { return { supported: true, enabled: false, requiresApproval: false, unavailable: true }; }
}

function changeLogin(app, enabled, options = loginOptions(app)) {
  if (!options) return { ok: false, error: '当前版本或系统不支持从知迹设置登录自启' };
  try {
    app.setLoginItemSettings({ ...options, openAtLogin: enabled });
    const login = readLogin(app, options);
    if (login.unavailable) return { ok: false, error: '无法读取系统登录项，请在系统设置中确认' };
    if (login.requiresApproval) return { ok: false, error: '请在 macOS 系统设置 → 登录项中批准知迹' };
    return login.enabled === enabled ? { ok: true } : { ok: false, error: '系统未应用登录自启设置' };
  } catch (_) { return { ok: false, error: '无法更新系统登录项' }; }
}

module.exports = { loginOptions, readLogin, changeLogin };
