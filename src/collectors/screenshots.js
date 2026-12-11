const fs = require('fs');
const path = require('path');
const { createHash } = require('crypto');
const screenshotFiles = require('../privacy/screenshotFiles');
const collection = require('../privacy/collectionSession');
const store = require('../main/store');
const windowTracker = require('./windowTracker');
const prompts = require('../ai/prompts');
const { visionDescribe, parseJsonLoose } = require('../ai/client');
const status = require('../main/collectorStatus');
const { sampleHash, similar } = require('../worker/phash');
const { redactText, shouldDropCapture } = require('../privacy/redact');
const winocr = require('../ocr/winocr');
const tdedup = require('../ocr/textdedup');
const gate = require('../net/gate');
const { isSelfApp } = require('../main/appNames');
const { parseTitle } = require('../content/titleParse');
const localVision = require('../ai/localVision');
const noise = require('../core/noise');
let lastOcr = { lines: [], text: '', app: '' };

let timer = null;
let getConfig = () => ({});
let desktopCapturer = null;
let BrowserWindow = null;
let visionQueue = Promise.resolve();
let lastPhash = null;
let lastLiveFrame = null;
let liveRetryAfter = 0;
let activeCapture = null;
let bus = null;

function shotDir() {
  const dir = screenshotFiles.directory();
  screenshotFiles.assertDirectory(dir);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function shouldCaptureForApp(cfg, cur) {
  const only = cfg.privacy?.onlyScreenshotApps || [];
  if (!only.length) return true;
  if (!cur) return false;
  const hay = `${cur.app || ''} ${cur.process || ''} ${cur.title || ''}`.toLowerCase();
  return only.some(a => a && hay.includes(String(a).toLowerCase()));
}

function purgeOld(retainDays) {
  const days = retainDays || 14;
  const cutoff = Date.now() - days * 86400000;
  try {
    const dir = shotDir();
    for (const f of fs.readdirSync(dir)) {
      const full = path.join(dir, f);
      try {
        const st = fs.statSync(full);
        if (st.mtimeMs < cutoff) fs.unlinkSync(full);
      } catch (_) {}
    }
  } catch (_) {}
}

function canUseVision(cfg) {
  const ai = cfg.ai || {};
  const base = String(ai.baseUrl || '');
  const model = String(ai.visionModel || ai.model || '').trim();
  // No model configured → skip OCR quietly (screenshot file still saved)
  if (!model) return false;
  if (!ai.apiKey && !base.includes('11434') && !base.includes('localhost') && !base.includes('127.0.0.1')) {
    return false;
  }
  if (!gate.check(base, cfg, 'llm:vision').ok) return false;
  // visionModel preferred; otherwise allow known multimodal names or local endpoints
  if (ai.visionModel && String(ai.visionModel).trim()) return true;
  const m = model.toLowerCase();
  if (/127\.0\.0\.1|localhost/.test(base)) return true;
  return /gpt-4o|gpt-4\.1|vision|qwen-vl|qwen2-vl|llava|moondream|gemini|glm-4v|internvl|mock/.test(m);
}

/** 2.4：本地 OCR 优先（Windows.Media.Ocr），文本级去重；只有本地拿不到文字时才考虑云端识图 */
async function localOcr(cfg, id, png, phash, appName, title, session = collection.begin(getConfig, 'screenshots')) {
  if (!session.active()) return null;
  if (cfg.privacy?.ocrEngine === 'off') return null;
  if (!winocr.supported()) {
    status.ok('screenshots', '本地 OCR 仅 Windows 可用 · 已跳过识字（截图文件仍保存）');
    return null;
  }
  const r = await winocr.recognize(png, { key: phash, signal: session.signal });
  cfg = getConfig();
  if (!session.active()) return null;
  try { const dg = require('../content/diag'); if (r.ok && r.text) dg.inc('ocrOk'); else { dg.inc('ocrFail'); if (!r.ok) dg.err('ocr', r.error); } } catch (_) {}
  if (!r.ok) { status.ok('screenshots', '本地 OCR 不可用：' + String(r.error).slice(0, 40)); return null; }
  if (shouldDropCapture({ app_name: appName, window_title: title, content: r.text }, cfg).drop) {
    status.ok('screenshots', '本地 OCR 检测到敏感内容，已跳过识别结果');
    return { sensitive: true };
  }
  if (!r.text || r.text.replace(/\s/g, '').length < 12) return { empty: true };
  const sim = lastOcr.app === appName ? tdedup.similarity(r.text, lastOcr.text) : 0;
  const newLines = lastOcr.app === appName ? tdedup.delta(lastOcr.lines, r.lines) : r.lines;
  lastOcr = { lines: r.lines, text: r.text, app: appName };
  let text = r.text, description;
  const cross = store.dedupContent ? store.dedupContent({ type: 'screenshot', app_name: appName, window_title: title || '', content: r.text, started_at: Date.now() }) : { drop: false };
  if (cross.drop) { store.updateScreenshotDescription(id, '本地 OCR · 与界面文字（UIA）内容一致，已归并到同一对象', null); return { ok: true, duplicate: true, cross: true }; }
  if (sim >= 0.92) description = `本地 OCR · 与上一帧文字基本相同（相似度 ${Math.round(sim * 100)}%）`;
  else description = `本地 OCR · ${r.lines.length} 行${newLines.length < r.lines.length ? `（新增 ${newLines.length} 行）` : ''} · ${r.ms}ms`;
  if (cfg.privacy?.autoRedact !== false) text = redactText(text);
  store.updateScreenshotDescription(id, description, text);
  // 2.4.8：OCR 文字挂到同一窗口事件上，时间线/日报可直接看到"看了什么"
  try { const cur = windowTracker.getCurrent(); if (cur && cur.id && (!title || cur.title === title)) require('../content/enrich').attachText(cur.id, text, 'ocr', { cfg }); } catch (_) {}
  return { ok: true, duplicate: sim >= 0.92, lines: r.lines.length, newLines: newLines.length, ms: r.ms };
}

async function describeShot(cfg, id, file, phash, appName, title, session = collection.begin(getConfig, 'screenshots')) {
  if (!session.active()) return null;
  try {
    const png = screenshotFiles.read(file);
    const loc = await localOcr(cfg, id, png, phash, appName, title, session).catch(() => null);
    cfg = getConfig();
    if (!session.active() || loc?.sensitive || (loc?.ok && !cfg.ai?.visionAfterOcr)) return loc;
    if (!canUseVision(cfg)) return loc;
    const model = cfg.ai.visionModel || cfg.ai.model;
    const { content } = await visionDescribe(cfg, png, prompts.visionScreenshot, {
      model,
      signal: session.signal,
      max_tokens: 600
    });
    const parsed = parseJsonLoose(content);
    cfg = getConfig();
    if (!session.active() || parsed?.sensitive ||
        shouldDropCapture({ app_name: appName, window_title: title, content }, cfg).drop) return loc;
    let description = content;
    let ocr = null;
    if (parsed) {
      const parts = [
        parsed.app_guess && `应用：${parsed.app_guess}`,
        parsed.ui && `界面：${parsed.ui}`,
        parsed.activity && `活动：${parsed.activity}`,
        Array.isArray(parsed.key_text) && parsed.key_text.length ? `关键文本：${parsed.key_text.join('；')}` : null
      ].filter(Boolean);
      description = parts.join(' · ') || content;
      ocr = Array.isArray(parsed.key_text) ? parsed.key_text.join('\n') : null;
    }
    if (cfg.privacy?.autoRedact !== false) {
      description = redactText(description || '');
      if (ocr) ocr = redactText(ocr);
    }
    store.updateScreenshotDescription(id, description, ocr);
  } catch (e) {
    if (!session.active()) return null;
    console.error('visionDescribe', e.message);
    store.updateScreenshotDescription(id, `[识图失败] ${e.message}`.slice(0, 200), null);
  }
}

function captureMode(cfg, current) {
  if (!/^[1-9]\d*$/.test(current?.wid || '') || isSelfApp(current)) return null;
  const { app, process, title } = current;
  const privacy = cfg.privacy || {};
  const deny = [...(privacy.blacklistApps || []), ...(privacy.blacklistKeywords || [])];
  const name = `${app || ''} ${process || ''} ${title || ''}`.toLowerCase();
  if (!title?.trim() || deny.some((value) => value && name.includes(String(value).toLowerCase()))) return null;
  const { evaluatePolicy } = require('../pro');
  const row = { type: 'window', app_name: app, process_name: process, window_title: title };
  if (noise.classify(row).drop || evaluatePolicy(row, cfg).mode !== 'full' || shouldDropCapture(row, cfg).drop) return null;
  const eligibleForOcr = () => privacy.ocrEngine !== 'off' && winocr.supported() && parseTitle(current)?.kind !== 'browser';
  if (privacy.liveWindowVision === true) return eligibleForOcr() ? 'live' : null;
  if (shouldCaptureForApp(cfg, current)) return 'image';
  // No trusted site URL for screenshots. Leave browser context to the browser collector.
  if (privacy.expandWindowOcr === true && eligibleForOcr()) return 'ocr';
  return null;
}

async function captureWindowText(current, png, now, session, mode, frameKey) {
  const r = await winocr.recognize(png, { signal: session.signal });
  const cfg = getConfig();
  if (!session.active() || captureMode(cfg, current) !== mode) return null;
  if (!r.ok) { status.ok('screenshots', '本机 OCR 不可用，已跳过画面'); return null; }
  const row = {
    type: 'screenshot', app_name: current.app || current.process, process_name: current.process,
    window_title: current.title, started_at: now, ended_at: now, content: r.text,
    meta: { content_source: 'ocr', textOnly: true }
  };
  if (blockWindowText(row, cfg)) {
    if (mode === 'live') lastLiveFrame = frameKey;
    return null;
  }
  if (mode === 'live') {
    let description;
    try { description = await localVision.describe(png, { signal: session.signal }); }
    catch (e) {
      if (session.active()) {
        liveRetryAfter = Date.now() + 30000;
        status.err('screenshots', '本机视觉暂不可用。请在设置中检测模型。');
      }
      return null;
    }
    const latest = getConfig();
    if (!session.active() || captureMode(latest, current) !== mode) return null;
    lastLiveFrame = frameKey;
    if (blockWindowText({ ...row, content: description }, latest)) return null;
    row.content = description;
    row.meta.content_source = 'local-vision';
  }
  if (!row.content?.trim()) return null;
  row.content = redactText(row.content);
  const id = store.insertActivity(row);
  if (!id) return null;
  status.ok('screenshots', mode === 'live' ? '本机理解已保存（仅描述）' : '已保存前台窗口文字（未保存图像）');
  return { id, textOnly: true };
}

function blockWindowText(row, cfg) {
  const hay = `${row.window_title || ''}\n${row.content || ''}`.toLowerCase();
  const forbidden = [...(cfg.privacy?.blacklistKeywords || []), ...(cfg.privacy?.blacklistSites || []),
    cfg.api?.token, cfg.ai?.apiKey, cfg.calendar?.feedBearerToken, cfg.calendar?.feedLinkToken];
  return forbidden.some(value => value && hay.includes(String(value).toLowerCase())) ||
    shouldDropCapture(row, { ...cfg, privacy: { ...cfg.privacy, sensitiveDetection: true } }).drop;
}

function enqueueVision(id, file, phash, appName, title, session) {
  visionQueue = visionQueue.then(() => describeShot(getConfig(), id, file, phash, appName, title, session)).catch(() => {});
}

async function captureFrame(force = false) {
  const cfg = getConfig();
  const session = collection.begin(getConfig, 'screenshots');
  if (!session.active()) {
    if (!cfg.collectors?.screenshots) status.disabled('screenshots');
    return null;
  }
  if (!desktopCapturer) return null;
  if (cfg.privacy?.liveWindowVision === true && Date.now() < liveRetryAfter) return null;

  try {
    const idle = await windowTracker.getIdleSeconds();
    if (!session.active()) return null;
    const idleLimit = cfg.privacy?.idleThresholdSec || 300;
    if (!force && idle >= idleLimit) return null;

    const cur = await windowTracker.getForeground();
    const mode = session.active() && captureMode(cfg, cur);
    if (!mode) return null;

    const sources = await desktopCapturer.getSources({
      types: ['window'],
      thumbnailSize: { width: 1280, height: 720 }
    });
    const matches = sources.filter((source) => source.id.startsWith(`window:${cur.wid}:`) && source.name.trim() === cur.title.trim());
    if (!session.active() || matches.length !== 1) return null;
    const foreground = await windowTracker.getForeground();
    const currentConfig = getConfig();
    if (!session.active() || captureMode(currentConfig, foreground) !== mode ||
        foreground.wid !== cur.wid || foreground.pid !== cur.pid ||
        foreground.process !== cur.process || foreground.title !== cur.title) return null;
    const source = matches[0];
    if (source.thumbnail.isEmpty()) return null;
    const png = source.thumbnail.toPNG();
    const now = Date.now();
    if (mode === 'live') {
      const frameKey = `${foreground.wid}:${foreground.process}:${foreground.title}:${createHash('sha256').update(png).digest('hex')}`;
      if (frameKey === lastLiveFrame) return null;
      return await captureWindowText(foreground, png, now, session, mode, frameKey);
    }
    const phash = sampleHash(png);
    if (!force && similar(phash, lastPhash)) {
      status.ok('screenshots', '画面未变，跳过');
      return null;
    }
    lastPhash = phash;
    if (mode === 'ocr') return await captureWindowText(foreground, png, now, session, mode);
    const file = path.join(shotDir(), `shot-${now}.png`);
    screenshotFiles.write(file, png);
    const id = store.insertScreenshot({
      taken_at: now,
      file_path: file,
      app_name: cur?.app || null,
      window_title: cur?.title || null
    });
    store.insertActivity({
      type: 'screenshot',
      started_at: now,
      ended_at: now,
      app_name: cur?.app || '屏幕',
      window_title: cur?.title || '截图',
      file_path: file,
      content: null,
      meta: { screenshotId: id, visionPending: true, phash }
    });
    // 2.4：本地 OCR（Windows.Media.Ocr）优先，云端识图仅兜底
    enqueueVision(id, file, phash, cur?.app || '', cur?.title || '', session);
    status.ok('screenshots', '已截屏');
    return { id, file };
  } catch (e) {
    if (!session.active()) return null;
    console.error('screenshot', e.message);
    status.err('screenshots', e);
    return null;
  }
}

async function capture(force = false) {
  if (activeCapture) return null;
  const pending = captureFrame(force);
  activeCapture = pending;
  try { return await pending; }
  finally { activeCapture = null; }
}

let scheduleVersion = 0;
function start(opts = {}) {
  getConfig = opts.getConfig || getConfig;
  desktopCapturer = opts.desktopCapturer;
  BrowserWindow = opts.BrowserWindow;
  bus = opts.bus || null;
  stop();
  const version = scheduleVersion;
  let nextPurge = 0;
  const tick = async () => {
    const cfg = getConfig();
    const live = cfg.privacy?.liveWindowVision === true;
    await capture(false);
    if (version !== scheduleVersion) return;
    if (Date.now() >= nextPurge) {
      purgeOld(cfg.privacy?.screenshotRetainDays || 14);
      nextPurge = Date.now() + 3600000;
    }
    timer = setTimeout(tick, live ? localVision.INTERVAL_MS : Math.max(30, cfg.privacy?.screenshotIntervalSec || 300) * 1000);
  };
  timer = setTimeout(tick, getConfig().privacy?.liveWindowVision === true ? localVision.INTERVAL_MS : 15000);
}

function stop() {
  scheduleVersion++;
  if (timer) { clearTimeout(timer); timer = null; }
  winocr.stop();
  lastOcr = { lines: [], text: '', app: '' };
  lastPhash = null;
  lastLiveFrame = null;
  liveRetryAfter = 0;
}

module.exports = { start, stop, capture, shotDir, describeShot, localOcr, _resetOcr: () => { lastOcr = { lines: [], text: '', app: '' }; } };
