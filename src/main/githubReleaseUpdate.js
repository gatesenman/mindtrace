/**
 * GitHub Releases version check + online update helpers (CommonJS).
 * Copyright © 2026 gaosichun540（ken · https://x.com/gaosichun540）
 */
'use strict';

const { gatedFetch } = require('../net/gate');

function normalizeVersion(v) {
  return String(v || '')
    .trim()
    .replace(/^v/i, '')
    .split(/[+\-]/)[0]
    .trim();
}

function compareVersions(a, b) {
  const pa = normalizeVersion(a)
    .split('.')
    .map((x) => parseInt(x, 10) || 0);
  const pb = normalizeVersion(b)
    .split('.')
    .map((x) => parseInt(x, 10) || 0);
  const n = Math.max(pa.length, pb.length);
  for (let i = 0; i < n; i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d) return d > 0 ? 1 : -1;
  }
  return 0;
}

function pickAsset(assets, version, packageKind) {
  if (!Array.isArray(assets) || !['setup', 'portable'].includes(packageKind)) return null;
  const filename = `mindtrace-${version}-${packageKind}.exe`;
  return assets.find((asset) => (
    typeof asset?.name === 'string' &&
    asset.name.toLowerCase() === filename &&
    typeof asset.browser_download_url === 'string' &&
    asset.browser_download_url
  )) || null;
}

async function fetchLatestRelease(owner, repo, { cfg, fetchImpl } = {}) {
  const url = `https://api.github.com/repos/${owner}/${repo}/releases/latest`;
  const res = await gatedFetch(url, {
    headers: {
      Accept: 'application/vnd.github+json',
      'User-Agent': `${repo}-update-check`,
      'X-GitHub-Api-Version': '2022-11-28',
    },
    signal: AbortSignal.timeout(20000),
  }, { cfg, fetchImpl, purpose: 'release:check' });
  if (res.status === 404) {
    return { ok: false, message: '尚未发布 GitHub Release' };
  }
  if (!res.ok) {
    return { ok: false, message: `检查更新失败：HTTP ${res.status}` };
  }
  const data = await res.json();
  return { ok: true, data };
}

async function checkForUpdate({ owner, repo, currentVersion, packageKind, cfg, fetchImpl }) {
  const current = String(currentVersion || '').replace(/^v/i, '');
  const fail = (message) => ({ ok: false, current, available: false, message });
  try {
    const result = await fetchLatestRelease(owner, repo, { cfg, fetchImpl });
    if (!result.ok) return fail(result.message);
    const data = result.data;
    const latest = String(data?.tag_name || '').replace(/^v/i, '');
    if (!/^\d+\.\d+\.\d+$/.test(latest)) return fail('最新 Release 的版本号无效');
    const available = compareVersions(latest, current) > 0;
    const asset = available ? pickAsset(data.assets, latest, packageKind) : null;
    return {
      ok: true,
      current,
      latest,
      available,
      notes: data.body || '',
      releaseUrl: data.html_url || `https://github.com/${owner}/${repo}/releases/latest`,
      assetName: asset?.name ?? null,
      downloadUrl: asset?.browser_download_url ?? null,
      message: available
        ? `发现新版本 ${latest}（当前 ${current}）`
        : `已是最新版本（${current}）`,
    };
  } catch (err) {
    if (err.code === 'LOCAL_ONLY') return fail(err.message);
    if (err.name === 'TimeoutError') return fail('检查更新超时，请稍后重试。');
    if (err instanceof SyntaxError) return fail('GitHub 返回的发布信息无法读取，请稍后重试。');
    return fail('无法连接 GitHub 检查更新，请确认网络连接后重试。');
  }
}

module.exports = {
  compareVersions,
  normalizeVersion,
  pickAsset,
  fetchLatestRelease,
  checkForUpdate,
  COPYRIGHT: 'Copyright © 2026 gaosichun540（ken · https://x.com/gaosichun540）',
};
