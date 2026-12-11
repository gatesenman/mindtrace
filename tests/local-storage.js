const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { randomBytes } = require('node:crypto');
const { app } = require('electron');
const db = require('../src/main/db');
const storage = require('../src/privacy/localStorage');
const { loadConfig } = require('../src/main/config');
const screenshots = require('../src/privacy/screenshotFiles');
const logger = require('../src/main/logger');
const store = require('../src/main/store');
const browser = require('../src/collectors/browserHistory');
const capture = require('../src/collectors/screenshots');
const tracker = require('../src/collectors/windowTracker');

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
  fs.writeFileSync(config, JSON.stringify({ ai: { apiKey: 'local-config-fixture' }, privacy: { localOnly: false } }));
  assert.equal(loadConfig().ai.apiKey, 'local-config-fixture');
  assert.equal(loadConfig().privacy.localOnly, true);
  assert.equal(loadConfig().privacy.allowCloudVision, false);
  assert.equal(fs.readFileSync(config).includes(Buffer.from('local-config-fixture')), false);
  assert.equal(loadConfig().ai.apiKey, 'local-config-fixture');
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
      return [{ id: sourceId, name: normal.title, thumbnail: { isEmpty: () => false, toPNG: () => PNG } }];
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
      history.persist();
      history.close();
      await browser.poll({ getConfig });
      assert.deepEqual(store.all("SELECT url FROM activities WHERE type='browser'"), []);
      cfg.authorized = true;
      cfg.privacy.paused = true;
      await browser.poll({ getConfig });
      assert.deepEqual(store.all("SELECT url FROM activities WHERE type='browser'"), []);
      cfg.privacy.paused = false;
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
    const result = await capture.capture(true);
    assert.deepEqual(screenshots.read(result.file), PNG);
    assert.equal(fs.readFileSync(result.file).includes(PNG), false);
  } finally {
    if (originalAppData === undefined) delete process.env.LOCALAPPDATA;
    else process.env.LOCALAPPDATA = originalAppData;
    capture.stop();
    tracker.getForeground = originalForeground;
    tracker.getIdleSeconds = originalIdle;
    store.closeStore();
  }
  console.log('PASS collection authorization, pause, sensitive filters and foreground-only capture');
}

app.whenReady().then(async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mindtrace-local-storage-'));
  let exitCode = 0;
  try {
    await testDb(path.join(root, 'default'), false);
    await testDb(path.join(root, 'sqljs'), true);
    testFiles(path.join(root, 'files'));
    await testCollectors(path.join(root, 'collectors'));
  } catch (err) {
    console.error(err);
    exitCode = 1;
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
    app.exit(exitCode);
  }
});
