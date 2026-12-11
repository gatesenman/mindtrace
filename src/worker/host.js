/**
 * Collector host: batches events onto store via EventBus.
 * Runs in Main process but off hot UI path (timers only). Ready to move to utilityProcess.
 */
const { EventBus } = require('./bus');
const collection = require('../privacy/collectionSession');
const store = require('../main/store');
const windowTracker = require('../collectors/windowTracker');
const browserHistory = require('../collectors/browserHistory');
const clipboardCollector = require('../collectors/clipboard');
const documents = require('../collectors/documents');
const screenshots = require('../collectors/screenshots');
const notes = require('../collectors/notes');
const ide = require('../collectors/ide');
const downloads = require('../collectors/downloads');
const recentFiles = require('../collectors/recentFiles');
const uia = require('../collectors/uia');
const contextCollector = require('../collectors/context');
const collectorStatus = require('../main/collectorStatus');
const { appendLog } = require('../main/logger');
const wiki = require('../wiki/engine');

let bus = null;
let getConfig = () => ({});
let rollupTimer = null;
let started = false;

function createBus() {
  return new EventBus({
    intervalMs: 2500,
    maxBatch: 40,
    flush: (batch) => {
      const cfg = getConfig();
      if (!cfg.authorized || cfg.privacy?.paused) return;
      try { store.insertActivityBatch(batch); }
      catch (e) { appendLog('ERROR', 'bus.flush', e); }
    }
  });
}

/** Bridge legacy collectors that write directly to store — still OK.
 *  New collectors use bus.push.
 */
function start(opts = {}) {
  getConfig = opts.getConfig || getConfig;
  const clipboard = opts.clipboard;
  const desktopCapturer = opts.desktopCapturer;
  const BrowserWindow = opts.BrowserWindow;
  stop({ discard: true });
  const cfg = getConfig();
  if (!cfg.authorized || cfg.privacy?.paused) return;
  bus = createBus();
  bus.start();
  const cols = cfg.collectors || {};
  const safe = (name, fn) => {
    try { fn(); } catch (e) { collectorStatus.err(name, e); appendLog('ERROR', 'worker:' + name, e); }
  };

  // Legacy direct-store collectors
  if (cols.window) safe('window', () => windowTracker.start({ getConfig, intervalMs: 2000 }));
  else collectorStatus.disabled('window');
  if (cols.browser) safe('browser', () => browserHistory.start({ getConfig, intervalMs: 60000 }));
  else collectorStatus.disabled('browser');
  if (cols.clipboard) safe('clipboard', () => clipboardCollector.start({ getConfig, clipboard, windowTracker, BrowserWindow, intervalMs: 1500 }));
  else collectorStatus.disabled('clipboard');
  if (cols.documents) safe('documents', () => documents.start({ getConfig }));
  else collectorStatus.disabled('documents');
  if (cols.screenshots) safe('screenshots', () => screenshots.start({ getConfig, desktopCapturer, BrowserWindow, bus }));
  else collectorStatus.disabled('screenshots');

  // v2 bus collectors
  if (cols.notes) safe('notes', () => notes.start({ getConfig, bus, intervalMs: 8000 }));
  else collectorStatus.disabled('notes');
  if (cols.ide) safe('ide', () => ide.start({ getConfig, bus, intervalMs: 10 * 60 * 1000 }));
  else collectorStatus.disabled('ide');
  if (cols.downloads) safe('downloads', () => downloads.start({ getConfig, bus }));
  else collectorStatus.disabled('downloads');
  if (cols.files) safe('files', () => recentFiles.start({ getConfig, bus }));
  else collectorStatus.disabled('files');
  if (cols.uia) safe('uia', () => uia.start({ getConfig, bus, windowTracker, intervalMs: 8000 }));
  else collectorStatus.disabled('uia');
  if (cols.context) safe('context', () => contextCollector.start({ getConfig, windowTracker, intervalMs: 15000 }));
  else collectorStatus.disabled('context');

  rollupTimer = setInterval(() => {
    const session = collection.begin(getConfig);
    if (!session.active()) return;
    wiki.runIncrementalRollups(getConfig(), { signal: session.signal }).catch(e => {
      if (!session.signal.aborted) appendLog('ERROR', 'rollup', e);
    });
  }, 30 * 60 * 1000);

  started = true;
  return { bus };
}

function invalidateCaptures() {
  collection.invalidate();
  bus?.discard();
}

function stop({ discard = false } = {}) {
  if (discard) invalidateCaptures();
  else collection.invalidate();
  try { windowTracker.stop(); } catch (_) {}
  try { browserHistory.stop(); } catch (_) {}
  try { clipboardCollector.stop(); } catch (_) {}
  try { documents.stop(); } catch (_) {}
  try { screenshots.stop(); } catch (_) {}
  try { notes.stop(); } catch (_) {}
  try { ide.stop(); } catch (_) {}
  try { downloads.stop(); } catch (_) {}
  try { recentFiles.stop(); } catch (_) {}
  try { uia.stop(); } catch (_) {}
  try { contextCollector.stop(); } catch (_) {}
  if (bus) bus.stop();
  bus = null;
  if (rollupTimer) clearInterval(rollupTimer);
  rollupTimer = null;
  started = false;
}

function getBudget() { return bus ? bus.budget.snapshot() : null; }
function getBus() { return bus; }
function isStarted() { return started; }

function getContext() { try { return contextCollector.snapshot(); } catch (_) { return null; } }
module.exports = { start, stop, invalidateCaptures, getBudget, getBus, isStarted, notes, getContext };
