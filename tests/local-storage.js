const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { randomBytes } = require('node:crypto');
const { app, ipcMain } = require('electron');
const db = require('../src/main/db');
const storage = require('../src/privacy/localStorage');
const { DEFAULTS, loadConfig, saveConfig } = require('../src/main/config');
const screenshots = require('../src/privacy/screenshotFiles');
const logger = require('../src/main/logger');
const store = require('../src/main/store');
const browser = require('../src/collectors/browserHistory');
const capture = require('../src/collectors/screenshots');
const tracker = require('../src/collectors/windowTracker');
const collection = require('../src/privacy/collectionSession');
const workerHost = require('../src/worker/host');

const ORIGINAL = 'localplaintextcanary';
const WAL = 'newsensitivecanary';
const PNG = Buffer.from('89504e470d0a1a0a07060504030201', 'hex');

async function testDb(dir, forceSqlJs) {
  fs.mkdirSync(dir);
  app.setPath('userData', dir);
  storage.initialize();
  const encryptionKey = storage.keyFor('sqlite');
  const file = path.join(dir, 'mindtrace.db');
  let opened = await db.open(file, { forceSqlJs });
  const engine = opened.engine;
  if (!forceSqlJs && process.platform === 'win32' && process.arch === 'x64') assert.equal(engine, 'better-sqlite3');
  const fts = engine === 'better-sqlite3' ? 'fts5' : 'fts4';
  opened.exec(`CREATE VIRTUAL TABLE kb USING ${fts}(text)`);
  opened.run('INSERT INTO kb(text) VALUES (?)', [ORIGINAL]);
  opened.persist();
  opened.close();
  assert.ok(fs.readFileSync(file).includes(Buffer.from(ORIGINAL)));

  opened = await db.open(file, { forceSqlJs, encryptionKey });
  try {
    assert.equal(opened.all('SELECT text FROM kb WHERE kb MATCH ?', [ORIGINAL])[0].text, ORIGINAL);
    opened.transaction(() => opened.run('INSERT INTO kb(text) VALUES (?)', [WAL]), { durable: true });
    const journal = file + '-wal';
    if (engine === 'better-sqlite3') {
      assert.ok(fs.statSync(journal).size > 0);
      assert.equal(fs.readFileSync(journal).includes(Buffer.from(WAL)), false);
    }
  } finally { opened.close(); }
  const persisted = fs.readFileSync(file);
  assert.notEqual(persisted.subarray(0, 16).toString(), 'SQLite format 3\0');
  assert.equal(persisted.includes(Buffer.from(ORIGINAL)), false);
  assert.equal(persisted.includes(Buffer.from(WAL)), false);
  await assert.rejects(db.open(file, { forceSqlJs }), /密钥/);
  await assert.rejects(db.open(file, { forceSqlJs, encryptionKey: randomBytes(32) }));
  opened = await db.open(file, { forceSqlJs, encryptionKey });
  try { assert.equal(opened.all('SELECT text FROM kb WHERE kb MATCH ?', [WAL])[0].text, WAL); }
  finally { opened.close(); }
  console.log(`PASS encrypted database migration, reopen and search (${engine})`);
}

function testFiles(dir) {
  fs.mkdirSync(dir);
  app.setPath('userData', dir);
  const config = path.join(dir, 'config.json');
  assert.equal(loadConfig().privacy.localOnly, true);
  assert.equal(loadConfig().authorized, false);
  assert.equal(loadConfig().api.enabled, false);
  assert.equal(loadConfig().calendar.feedLinkEnabled, false);
  fs.writeFileSync(config, JSON.stringify({ ai: { apiKey: 'local-config-fixture' }, privacy: { localOnly: false } }));
  assert.equal(loadConfig().ai.apiKey, 'local-config-fixture');
  assert.equal(loadConfig().privacy.localOnly, true);
  assert.equal(loadConfig().privacy.allowCloudVision, false);
  assert.equal(fs.readFileSync(config).includes(Buffer.from('local-config-fixture')), false);
  assert.equal(loadConfig().ai.apiKey, 'local-config-fixture');
  const feed = require('../src/calendar/feed');
  const enabled = feed.configureLink(loadConfig(), true);
  const token = enabled.calendar.feedLinkToken;
  saveConfig(enabled);
  assert.equal(fs.readFileSync(config).includes(Buffer.from(token)), false);
  assert.equal(loadConfig().calendar.feedLinkToken, token);
  const redact = require('../src/privacy/redact');
  assert.equal(redact.shouldDropCapture({ url: feed.settings(enabled).link }, { privacy: { sensitiveDetection: false } }).drop, true);
  assert.equal(redact.redactText(token, { autoRedact: false }), '[敏感-Key]');
  const shotDir = screenshots.directory();
  fs.mkdirSync(shotDir);
  const file = path.join(shotDir, 'shot-10.png');
  fs.writeFileSync(file, PNG);
  screenshots.migrate();
  screenshots.migrate(); // no double encryption
  assert.equal(fs.readFileSync(file).includes(PNG), false);
  assert.deepEqual(screenshots.read(file), PNG);
  assert.equal(screenshots.plaintextSize(file, fs.statSync(file)), PNG.length);
  const corrupt = fs.readFileSync(file);
  corrupt[corrupt.length - 1] ^= 1;
  fs.writeFileSync(file, corrupt);
  assert.throws(() => screenshots.read(file), /完整性校验失败/);
  const log = path.join(dir, 'crash.log');
  fs.writeFileSync(log, 'old-log-fixture\n');
  logger.initLogger();
  logger.appendLog('ERROR', 'new-log-fixture');
  const tail = logger.readLogTail();
  for (const marker of ['old-log-fixture', 'new-log-fixture']) {
    assert.ok(tail.includes(marker));
    assert.equal(fs.readFileSync(log).includes(Buffer.from(marker)), false);
  }
  console.log('PASS config, screenshot and log migration, reopen and authentication');
}

async function testCollectors(dir) {
  fs.mkdirSync(dir);
  app.setPath('userData', dir);
  storage.initialize();
  await store.initStore({ encryptionKey: storage.keyFor('sqlite') });
  const cfg = loadConfig();
  cfg.collectors.screenshots = true;
  cfg.collectors.browser = true;
  cfg.privacy.onlyScreenshotApps = [];
  cfg.privacy.ocrEngine = 'off';

  let requested = 0;
  let sourceId = 'window:9:0';
  let frame = PNG;
  let waitForSources;
  const normal = { app: 'Editor', process: 'editor', title: 'Project notes', wid: '42' };
  let foreground = normal;
  const originalForeground = tracker.getForeground;
  const originalIdle = tracker.getIdleSeconds;
  tracker.getForeground = async () => foreground;
  tracker.getIdleSeconds = async () => 0;
  const getConfig = () => cfg;
  capture.start({
    getConfig,
    desktopCapturer: { async getSources({ types }) {
      requested++;
      assert.deepEqual(types, ['window']);
      if (waitForSources) await waitForSources();
      return [{ id: sourceId, name: foreground.title, thumbnail: { isEmpty: () => false, toPNG: () => frame } }];
    } },
  });

  const originalAppData = process.env.LOCALAPPDATA;
  try {
    assert.equal(await capture.capture(true), null);
    assert.equal(requested, 0);
    if (process.platform === 'win32') {
      process.env.LOCALAPPDATA = path.join(dir, 'browser-fixture');
      const profile = path.join(process.env.LOCALAPPDATA, 'Google', 'Chrome', 'User Data', 'Default');
      fs.mkdirSync(profile, { recursive: true });
      const history = await db.open(path.join(profile, 'History'), { forceSqlJs: true });
      history.exec('CREATE TABLE urls(url, title, last_visit_time, visit_count)');
      const now = (Date.now() + 11644473600000) * 1000;
      history.run('INSERT INTO urls VALUES (?, ?, ?, ?)', ['https://work.example.invalid/', 'Project page', now, 1]);
      history.run('INSERT INTO urls VALUES (?, ?, ?, ?)', ['https://banking.example.invalid/', 'Sensitive page', now, 1]);
      history.run('INSERT INTO urls VALUES (?, ?, ?, ?)', ['https://paused.example.invalid/', 'Paused page', now - 2000, 1]);
      history.persist();
      history.close();
      await browser.poll({ getConfig });
      assert.deepEqual(store.all("SELECT url FROM activities WHERE type='browser'"), []);
      cfg.authorized = true;
      cfg.privacy.paused = true;
      await browser.poll({ getConfig });
      assert.deepEqual(store.all("SELECT url FROM activities WHERE type='browser'"), []);
      cfg.privacy.paused = false;
      cfg.privacy.captureSince = now / 1000 - 11644473600000 - 1;
      const result = await browser.poll({ getConfig });
      assert.equal(result.added, 1);
      assert.deepEqual(store.all("SELECT url FROM activities WHERE type='browser'"), [{ url: 'https://work.example.invalid/' }]);
    }
    cfg.authorized = true;
    cfg.privacy.paused = true;
    assert.equal(await capture.capture(true), null);
    cfg.privacy.paused = false;
    foreground = { ...normal, app: '1Password' };
    assert.equal(await capture.capture(true), null);
    assert.equal(requested, 0);
    foreground = normal;
    assert.equal(await capture.capture(true), null, 'a matching title alone must not authorize a window');
    sourceId = 'window:42:0';
    let captureStarted;
    const awaitingSources = new Promise(resolve => { captureStarted = resolve; });
    let finishCapture;
    waitForSources = () => {
      captureStarted();
      return new Promise(resolve => { finishCapture = resolve; });
    };
    const pending = capture.capture(true);
    await awaitingSources;
    cfg.privacy.paused = true;
    workerHost.stop({ discard: true });
    cfg.privacy.paused = false;
    finishCapture();
    assert.equal(await pending, null, 'a screenshot started before pause stays cancelled after resume');
    assert.equal(store.all('SELECT id FROM screenshots').length, 0);
    waitForSources = null;
    const result = await capture.capture(true);
    assert.deepEqual(screenshots.read(result.file), PNG);
    assert.equal(fs.readFileSync(result.file).includes(PNG), false);

    const ocr = require('../src/ocr/winocr');
    const originalSupported = ocr.supported;
    const originalRecognize = ocr.recognize;
    let ocrStarted;
    const awaitingOcr = new Promise(resolve => { ocrStarted = resolve; });
    let finishOcr;
    try {
      delete cfg.privacy.ocrEngine;
      ocr.supported = () => true;
      ocr.recognize = () => {
        ocrStarted();
        return new Promise(resolve => { finishOcr = resolve; });
      };
      const shot = await capture.capture(true);
      await awaitingOcr;
      cfg.authorized = false;
      workerHost.stop({ discard: true });
      cfg.authorized = true;
      finishOcr({ ok: true, lines: ['Old screenshot text'], text: 'Old screenshot text', ms: 2 });
      await new Promise(resolve => setImmediate(resolve));
      assert.equal(store.get('SELECT ocr_text FROM screenshots WHERE id=?', [shot.id]).ocr_text, null);
    } finally {
      ocr.supported = originalSupported;
      ocr.recognize = originalRecognize;
    }

    const vision = require('../src/ai/localVision');
    const originalDescribe = vision.describe;
    let ocrText = 'Independent desktop project context';
    let description = 'Editing the quarter planning document';
    let asked = 0;
    try {
      ocr.supported = () => true;
      ocr.recognize = async () => ({ ok: true, text: ocrText });
      vision.describe = async () => { asked++; return description; };
      cfg.privacy.onlyScreenshotApps = ['WeChat'];
      delete cfg.privacy.ocrEngine;
      const imageCount = () => store.get('SELECT count(*) AS n FROM screenshots').n;
      const initial = imageCount();
      assert.equal(await capture.capture(true), null, 'non-allowlisted windows are opt-in');
      cfg.privacy.expandWindowOcr = true;
      const text = await capture.capture(true);
      assert.equal(text.textOnly, true);
      assert.deepEqual(store.get('SELECT content, file_path FROM activities WHERE id=?', [text.id]),
        { content: ocrText, file_path: null });
      assert.equal(imageCount(), initial);
      assert.equal(asked, 0, 'expanded OCR never calls vision');

      cfg.privacy.liveWindowVision = true;
      foreground = { ...normal, app: 'Chrome', process: 'chrome', title: 'Project notes - Google Chrome' };
      assert.equal(await capture.capture(true), null, 'do not infer on browsers without a trusted site URL');
      foreground = normal;
      cfg.privacy.rules = [{ match: 'editor', scope: 'app', mode: 'title' }];
      assert.equal(await capture.capture(true), null, 'title-only apps must not send pixel data to the model');
      cfg.privacy.rules = [];
      ocrText = '验证码：301234';
      assert.equal(await capture.capture(true), null);
      assert.equal(asked, 0, 'privacy screening precedes local visual inference');
      ocrText = 'Reviewed initiative briefing';
      frame = Buffer.concat([PNG, Buffer.from('second frame')]);
      description = '验证码：701234';
      assert.equal(await capture.capture(true), null, 'do not store sensitive model output');
      assert.equal(await capture.capture(true), null);
      assert.equal(asked, 1, 'do not repeat inference for a rejected description on the same frame');
      frame = Buffer.concat([PNG, Buffer.from('third frame')]);
      description = 'Editing the quarter planning document';
      const live = await capture.capture(true);
      assert.equal(live.textOnly, true);
      assert.deepEqual(store.get('SELECT content, file_path FROM activities WHERE id=?', [live.id]),
        { content: description, file_path: null });
      assert.equal(imageCount(), initial);
      assert.equal(await capture.capture(true), null);
      assert.equal(asked, 2, 'unchanged frames are not sent again');

      frame = Buffer.concat([PNG, Buffer.from('changed frame')]);
      let finishVision;
      let seenSignal;
      let started;
      const awaitingVision = new Promise(resolve => { started = resolve; });
      vision.describe = (_image, { signal }) => {
        seenSignal = signal;
        started();
        return new Promise(resolve => { finishVision = resolve; });
      };
      const pendingVision = capture.capture(true);
      await awaitingVision;
      assert.equal(await capture.capture(true), null, 'only one frame can be processed at a time');
      cfg.privacy.paused = true;
      workerHost.stop({ discard: true });
      cfg.privacy.paused = false;
      assert.equal(seenSignal.aborted, true);
      finishVision('Late result must not enter the knowledge base');
      assert.equal(await pendingVision, null);
      assert.equal(store.searchFts('Late result', 10).length, 0);
    } finally {
      ocr.supported = originalSupported;
      ocr.recognize = originalRecognize;
      vision.describe = originalDescribe;
    }
  } finally {
    if (originalAppData === undefined) delete process.env.LOCALAPPDATA;
    else process.env.LOCALAPPDATA = originalAppData;
    capture.stop();
    tracker.getForeground = originalForeground;
    tracker.getIdleSeconds = originalIdle;
    store.closeStore();
  }
  console.log('PASS collection authorization, pause, sensitive filters, foreground-only capture and local visual inference');
}

async function testInterruptedCollection(dir) {
  fs.mkdirSync(dir);
  app.setPath('userData', dir);
  storage.initialize();
  await store.initStore({ encryptionKey: storage.keyFor('sqlite') });
  const cfg = { authorized: true, collectors: {}, privacy: {} };
  const getConfig = () => cfg;
  const count = () => store.get('SELECT count(*) AS count FROM activities').count;
  try {
    workerHost.start({ getConfig });
    workerHost.getBus().push({ type: 'note', title: 'Queued before pause', content: 'Queued activity' });
    cfg.privacy.paused = true;
    workerHost.stop({ discard: true });
    assert.equal(count(), 0);

    cfg.privacy.paused = false;
    workerHost.start({ getConfig });
    workerHost.getBus().push({ type: 'note', title: 'Queued before revoke', content: 'Revoked activity' });
    cfg.authorized = false;
    workerHost.getBus().flushNow();
    assert.equal(count(), 0);
    workerHost.stop({ discard: true });

    cfg.authorized = true;
    workerHost.start({ getConfig });
    workerHost.getBus().push({ type: 'note', title: 'Queued before quit', content: 'Normal shutdown activity' });
    workerHost.stop();
    assert.equal(count(), 1, 'a normal shutdown can save authorized buffered activity');

    const resolver = require('../src/content/docResolver');
    const enrich = require('../src/content/enrich');
    const originalResolve = resolver.resolvePath;
    const originalExtract = resolver.extractSnippet;
    cfg.collectors.window = cfg.collectors.documents = true;
    const row = { type: 'window', started_at: Date.now(), app_name: 'Word', process_name: 'WINWORD', window_title: 'Notes.docx - Word' };
    const id = store.insertActivity(row);
    let reading;
    const extractionStarted = new Promise(resolve => { reading = resolve; });
    let finishRead;
    try {
      resolver.resolvePath = async () => ({ path: path.join(dir, 'Notes.docx'), via: 'test' });
      resolver.extractSnippet = () => {
        reading();
        return new Promise(resolve => { finishRead = resolve; });
      };
      const session = collection.begin(getConfig, 'window');
      const enriched = enrich.enrichWindow(id, row, { cfg, session });
      await extractionStarted;
      cfg.authorized = false;
      workerHost.stop({ discard: true });
      cfg.authorized = true;
      finishRead('This text must not be written');
      assert.equal(await enriched, null);
      assert.deepEqual(store.get('SELECT file_path, content FROM activities WHERE id=?', [id]), { file_path: null, content: null });
    } finally {
      resolver.resolvePath = originalResolve;
      resolver.extractSnippet = originalExtract;
    }

    const page = require('../src/content/pageBody');
    const pageUrl = 'https://page-cancellation.example.invalid/';
    let requestSignal;
    let finishRequest;
    cfg.privacy.localOnly = false;
    const body = page.attachPageBody(id, pageUrl, {
      cfg,
      session: collection.begin(getConfig, 'window'),
      fetchImpl: (_url, { signal }) => {
        requestSignal = signal;
        return new Promise(resolve => { finishRequest = resolve; });
      }
    });
    workerHost.invalidateCaptures();
    assert.equal(requestSignal.aborted, true);
    finishRequest({
      ok: true,
      text: async () => '<p>' + 'This cancelled page must stay out of the knowledge base. '.repeat(3) + '</p>'
    });
    assert.equal(await body, false);
    assert.equal(store.get('SELECT content FROM activities WHERE id=?', [id]).content, null);

    const backfill = require('../src/core/backfill');
    cfg.privacy.paused = true;
    assert.equal((await backfill.run({ getConfig })).ok, false);
    cfg.privacy.paused = false;
    const progress = [];
    const result = await backfill.run({ getConfig, onProgress(event) {
      progress.push(event.key);
      workerHost.invalidateCaptures();
    } });
    assert.equal(result.ok, false);
    assert.equal(result.total, 0);
    assert.deepEqual(progress, ['browser']);

    const downloads = require('../src/collectors/downloads');
    const mammoth = require('mammoth');
    const originalRawText = mammoth.extractRawText;
    cfg.downloadFolder = path.join(dir, 'downloads');
    fs.mkdirSync(cfg.downloadFolder);
    fs.writeFileSync(path.join(cfg.downloadFolder, 'Example.docx'), 'read through the fixture extractor');
    try {
      let finishDownload;
      mammoth.extractRawText = () => new Promise(resolve => { finishDownload = resolve; });
      const saved = [];
      const scan = downloads.scan({ force: true, getConfig, sink: event => saved.push(event) });
      cfg.authorized = false;
      workerHost.stop({ discard: true });
      cfg.authorized = true;
      finishDownload({ value: 'The cancelled download excerpt' });
      assert.equal((await scan).added, 0);
      assert.deepEqual(saved, []);
      mammoth.extractRawText = async () => ({ value: 'Fresh authorized download excerpt' });
      assert.equal((await downloads.scan({ force: true, getConfig, sink: event => saved.push(event) })).added, 1);
      assert.equal(saved[0].content, 'Fresh authorized download excerpt');
    } finally {
      mammoth.extractRawText = originalRawText;
    }
  } finally {
    workerHost.stop({ discard: true });
    store.closeStore();
  }
  console.log('PASS interrupted collection, queued activity, document enrichment and backfill');
}

async function testAutomaticProcessing(dir) {
  fs.mkdirSync(dir);
  app.setPath('userData', dir);
  storage.initialize();
  await store.initStore({ encryptionKey: storage.keyFor('sqlite') });
  const pipeline = require('../src/core/pipeline');
  const summarizer = require('../src/ai/summarizer');
  const wiki = require('../src/wiki/engine');
  const pro = require('../src/pro');
  const cfg = {
    authorized: true,
    privacy: { localOnly: true },
    ai: { baseUrl: 'http://127.0.0.1:11434/v1', autoSummarize: true }
  };
  pro.init({ getConfig: () => cfg });
  const startSession = () => collection.begin(() => cfg);
  const originalFetch = globalThis.fetch;
  const hour = Date.now() - 3600000;
  const count = (table) => store.get(`SELECT COUNT(*) AS n FROM ${table}`).n;

  // Simulate a response whose body finishes after pause and resume.
  async function interrupt(run, output) {
    let bodyReady;
    let responseReceived;
    const entered = new Promise(resolve => { responseReceived = resolve; });
    globalThis.fetch = async (_url, { signal }) => ({
      ok: true,
      json: () => new Promise(resolve => {
        bodyReady = () => resolve({ choices: [{ message: { content: JSON.stringify(output) } }] });
        responseReceived(signal);
      })
    });
    const running = run(startSession());
    const signal = await entered;
    cfg.privacy.paused = true;
    workerHost.stop({ discard: true });
    cfg.privacy.paused = false;
    assert.equal(signal.aborted, true);
    bodyReady();
    return { running };
  }

  try {
    store.insertActivity({
      type: 'note', started_at: hour, app_name: '笔记', window_title: '自动处理测试',
      content: '这是一段足够长的示例笔记，用来测试从活动整理知识时，系统能安全丢弃已经取消的模型任务。'
    });
    const extraction = await interrupt(({ signal }) => pipeline.run({ cfg, signal }), {
      entities: [{ name: '临时结果不应入库', type: 'project', chunk: 'c0' }]
    });
    await assert.rejects(extraction.running, { name: 'AbortError' });
    assert.equal(count('entities'), 0);
    assert.equal(count('chunks'), 1);
    assert.equal(store.get('SELECT extracted_at FROM chunks').extracted_at, null);
    assert.equal(pipeline.lastRun(), null);

    const autoSummary = await interrupt((session) => summarizer.maybeAutoSummarize(cfg, session), [
      { title: '过期卡片', kind: 'note' }
    ]);
    await autoSummary.running;
    assert.equal(count('knowledge_cards'), 0);

    const hourly = await interrupt(({ signal }) => wiki.runIncrementalRollups(cfg, { signal }), {
      headline: '过期小时卷', bullets: ['过期摘要']
    });
    await assert.rejects(hourly.running, { name: 'AbortError' });
    const daily = await interrupt(({ signal }) => wiki.buildDayRollup(cfg, wiki.dayKey(hour), { signal }), {
      title: '过期日报', summary: '过期摘要', learnings: ['过期学习记录']
    });
    await assert.rejects(daily.running, { name: 'AbortError' });
    assert.equal(count('rollups'), 0);
    assert.equal(count('wiki_pages'), 0);
    assert.equal(count('journals'), 0);
    assert.equal(count('knowledge_cards'), 0);

    cfg.privacy.paused = true;
    let requests = 0;
    globalThis.fetch = async () => { requests++; return { ok: false, text: async () => '' }; };
    await summarizer.maybeAutoSummarize(cfg, startSession());
    assert.equal(requests, 0);

    // Explicit runs can process saved records, including the batch left by the aborted job.
    const manual = await pipeline.run({ cfg: { ai: {} } });
    assert.equal(manual.batches, 1);
    assert.ok(store.get('SELECT extracted_at FROM chunks').extracted_at);
    assert.ok(await wiki.buildHourRollup({ ai: {} }, wiki.hourKey(hour)));
    assert.equal(count('rollups'), 1);
  } finally {
    globalThis.fetch = originalFetch;
    store.closeStore();
  }
  console.log('PASS automatic extraction, summary and rollup cancellation; manual processing still works');
}

async function testTimelinePrivacy(dir) {
  fs.mkdirSync(dir);
  app.setPath('userData', dir);
  storage.initialize();
  await store.initStore({ encryptionKey: storage.keyFor('sqlite') });
  const schema = require('../src/core/schema');
  schema.reset();
  schema.migrate();
  const cfg = { authorized: false, privacy: { paused: false }, ai: { apiKey: 'fixture', baseUrl: 'https://models.example.test/v1', model: 'fixture' } };
  const handlers = new Map();
  const originalHandle = ipcMain.handle;
  const originalFetch = globalThis.fetch;
  try {
    ipcMain.handle = (name, handler) => handlers.set(name, handler);
    require('../src/main/timelineIpc').register({ store, getConfig: () => cfg, v23: { budget: { allow: () => true } } });
    const icons = () => handlers.get('tl-icons')(null, [{ k: 'a', url: 'https://website.example.test/page' }, { k: 'b', url: 'https://other.example.test/page' }]);
    const summary = () => handlers.get('tl-ai-summary')(null, [{ id: 'test', app: 'fixture', snippet: '未完成的摘要' }]);
    const inflight = [];
    globalThis.fetch = (url, { signal }) => new Promise(resolve => inflight.push({ url, signal, resolve }));
    const assertInactive = async () => {
      assert.deepEqual(await icons(), {});
      assert.deepEqual(await summary(), {});
      assert.equal(inflight.length, 0);
    };
    await assertInactive();
    cfg.authorized = true;
    cfg.privacy.paused = true;
    await assertInactive();

    cfg.privacy.paused = false;
    const pending = [icons(), summary()];
    assert.equal(inflight.length, 2);
    cfg.privacy.paused = true;
    collection.invalidate();
    cfg.privacy.paused = false;
    for (const req of inflight) {
      assert.ok(req.signal.aborted, req.url);
      req.resolve({ ok: true, arrayBuffer: async () => PNG,
        json: async () => ({ choices: [{ message: { content: '{"test":"过期摘要"}' } }] }) });
    }
    assert.deepEqual(await Promise.all(pending), [{}, {}]);
    assert.equal(inflight.length, 2, 'a stale batch cannot request the second icon after resume');
    assert.equal(require('../src/common/util').kvGet('tlsum2:test', null), null);
  } finally {
    ipcMain.handle = originalHandle;
    globalThis.fetch = originalFetch;
    store.closeStore();
  }
  console.log('PASS timeline automation skips inactive collection and discards in-flight enrichment');
}

async function testOnboarding() {
  const script = fs.readFileSync(path.join(__dirname, '../src/renderer/js/app.js'), 'utf8').split('(async function init()')[0];
  for (const choice of ['skip2', 'next2-none', 'next2-window', 'next2-window-manual']) {
    const config = structuredClone(DEFAULTS);
    const elements = new Map();
    const $ = id => {
      if (!elements.has(id)) {
        const classes = new Set();
      elements.set(id, { dataset: {}, children: [], addEventListener() {}, setAttribute(name, value) { this[name] = value; }, classList: {
          add: name => classes.add(name), remove: name => classes.delete(name), contains: name => classes.has(name),
          toggle(name, on) { if (on) classes.add(name); else classes.delete(name); }
        } });
      }
      return elements.get(id);
    };
    const authorization = [];
    const login = [];
    const viewed = [];
    let waitingForStart = false;
    const mindtrace = {
      getState: async () => ({ config, waitingForStart, loginSupported: choice !== 'next2-none' }),
      getPresets: async () => ({}),
      onStatus() {},
      setConfig: async patch => {
        for (const [key, value] of Object.entries(patch)) {
          config[key] = value && typeof value === 'object' ? { ...config[key], ...value } : value;
        }
      },
      authorize: async (ok, _collectors, startNow = true) => {
        authorization.push([ok, startNow]);
        config.authorized = ok;
        waitingForStart = !startNow;
        return { ok: true };
      },
      setDesktopPreference: async (key, value) => { login.push([key, value]); return { ok: true }; }
    };
    const context = vm.createContext({
      document: { getElementById: $, querySelectorAll: () => [], addEventListener() {} },
      window: { mindtrace, addEventListener() {} },
      viewed
    });
    vm.runInContext(script + '\nshowView = navigateTo = view => viewed.push(view); toast = () => {}; bind();', context);
    await vm.runInContext('refreshState()', context);
    const optedIn = choice.startsWith('next2-window');
    const startNow = choice !== 'next2-window-manual';
    for (const id of Object.keys(config.collectors)) {
      $('ob-c-' + id).checked = choice === 'skip2' || (optedIn && id === 'window');
    }
    $('ob-start').checked = startNow;
    $('ob-boot').checked = !optedIn;
    $('ob-next1').onclick();
    $(choice === 'skip2' ? 'ob-skip2' : 'ob-next2').onclick();
    $('ob-skip3').onclick();
    await $('ob-finish').onclick();
    assert.equal(config.onboardingCompleted, true, choice);
    assert.ok($('onboarding').classList.contains('hidden'), choice);
    assert.equal(viewed.at(-1), 'dashboard', choice);
    assert.equal(config.authorized, optedIn, choice);
    assert.equal(config.startCollectingOnLaunch, startNow, choice);
    assert.deepEqual(authorization, optedIn ? [[true, startNow]] : [], choice);
    assert.deepEqual(login, choice === 'skip2' ? [['login', true]] : [], choice);
    assert.deepEqual(config.collectors, { ...DEFAULTS.collectors, window: optedIn }, choice);
    if (!optedIn) {
      assert.equal($('status-text').textContent, '未授权采集', choice);
      assert.equal($('capture-announcement').textContent, '未授权采集', choice);
      assert.equal($('btn-pause')['aria-label'], '未授权采集，去授权采集', choice);
      assert.equal($('btn-authorize-collect').disabled, true, choice);
      await $('btn-pause').onclick();
      assert.equal(viewed.at(-1), 'collect', choice);
      $('c-window').checked = true;
      await $('btn-save-collect').onclick();
      assert.equal(config.authorized, false, choice);
      assert.equal($('btn-authorize-collect').disabled, false, choice);
      await $('btn-authorize-collect').onclick();
      assert.deepEqual(authorization, [[true, true]], choice);
      assert.ok($('collect-authorization').classList.contains('hidden'), choice);
    } else {
      assert.equal($('status-text').textContent, startNow ? '采集中' : '等待开始采集', choice);
    }
  }
  console.log('PASS onboarding completes without collection consent, with later explicit authorization available');
}

app.whenReady().then(async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mindtrace-local-storage-'));
  let exitCode = 0;
  try {
    await testOnboarding();
    await testDb(path.join(root, 'default'), false);
    await testDb(path.join(root, 'sqljs'), true);
    testFiles(path.join(root, 'files'));
    await testCollectors(path.join(root, 'collectors'));
    await testInterruptedCollection(path.join(root, 'interrupted'));
    await testAutomaticProcessing(path.join(root, 'automatic-processing'));
    await testTimelinePrivacy(path.join(root, 'timeline-privacy'));
  } catch (err) {
    console.error(err);
    exitCode = 1;
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
    app.exit(exitCode);
  }
});
