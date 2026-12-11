const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const zlib = require('node:zlib');
const { app } = require('electron');
const store = require('../src/main/store');
const schema = require('../src/core/schema');
const pro = require('../src/pro');
const { writeArchive } = require('../src/pro/backupArchive');
const screenshotFiles = require('../src/privacy/screenshotFiles');
const storage = require('../src/privacy/localStorage');

const PASSWORD = 'test backup passphrase';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jFxoAAAAASUVORK5CYII=', 'base64');

async function openStore(dir, forceSqlJs) {
  fs.mkdirSync(dir, { recursive: true });
  app.setPath('userData', dir);
  storage.initialize();
  const db = await store.initStore({ forceSqlJs, encryptionKey: storage.keyFor('sqlite') });
  pro.init();
  schema.reset();
  schema.migrate();
  return db.engine;
}

function legacyArchive(data, encrypted) {
  const manifest = { format: 'mindtrace-backup', version: 2, created_at: 123, data };
  const packed = zlib.gzipSync(JSON.stringify(manifest));
  if (!encrypted) return Buffer.concat([Buffer.from('MTBK0'), packed]);
  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12);
  const key = crypto.scryptSync(PASSWORD, salt, 32, { N: 16384, r: 8, p: 1 });
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const content = Buffer.concat([cipher.update(packed), cipher.final()]);
  return Buffer.concat([Buffer.from('MTBK2'), salt, iv, cipher.getAuthTag(), content]);
}

async function testRestore(root, forceSqlJs) {
  const source = path.join(root, 'source');
  const destination = path.join(root, 'destination');
  const sourceShots = path.join(source, 'screenshots');
  const targetShots = path.join(destination, 'screenshots');
  const present = path.join(sourceShots, 'shot-1.png');
  const missing = path.join(sourceShots, 'shot-2.png');
  const oldImage = path.join(targetShots, 'shot-3.png');
  const outside = path.join(root, 'shot-4.png');
  const archive = path.join(root, 'export.mtbak');

  const engine = await openStore(source, forceSqlJs);
  if (forceSqlJs) assert.equal(engine, 'sql.js');
  else if (process.platform === 'win32' && process.arch === 'x64') assert.equal(engine, 'better-sqlite3');
  fs.mkdirSync(sourceShots);
  fs.writeFileSync(present, PNG);
  fs.writeFileSync(outside, PNG);
  for (const [i, file] of [present, missing, outside].entries()) {
    store.insertScreenshot({ id: `shot-${i}`, file_path: file, taken_at: i + 1 });
  }
  store.insertActivity({ type: 'screenshot', started_at: 1, content: 'backupmarker', file_path: present });
  store.run("INSERT INTO documents (id, kind, title) VALUES ('doc', 'manual', 'Backup test')");
  store.run("INSERT INTO chunks (id, doc_id, text) VALUES ('chunk', 'doc', 'chunkbackupmarker')");
  store.run("INSERT INTO memories (id, kind, text, created_at, updated_at) VALUES ('memory', 'fact_self', 'memorybackupmarker', 1, 1)");
  store.run("INSERT INTO objects (hash, type, uri) VALUES ('obj', 'web', 'https://example.org')");

  assert.throws(() => pro.backup(archive, ''), /口令/);
  assert.equal(fs.existsSync(archive), false);
  const exported = pro.backup(archive, PASSWORD);
  assert.equal(exported.images, 1);
  assert.equal(exported.missingImages, 2);
  const valid = fs.readFileSync(archive);
  assert.equal(valid.subarray(0, 5).toString(), 'MTBK3');
  assert.equal(valid.includes(PNG), false);
  assert.equal(valid.length, exported.bytes);
  assert.equal(pro.backup(archive, PASSWORD).images, 1); // overwrite an existing archive

  const complete = pro.dumpAll();
  const invalid = path.join(root, 'bad-record.mtbak');
  const duplicate = path.join(root, 'duplicate.mtbak');
  const images = [{ source: present, size: PNG.length }];
  const manifest = { format: 'mindtrace-backup', version: 3, created_at: 123, images };
  writeArchive(invalid, PASSWORD, { ...manifest, data: { ...complete, activities: [{ ...complete.activities[0], badColumn: 'unexpected' }] } });
  writeArchive(duplicate, PASSWORD, { ...manifest, data: { ...complete, activities: [...complete.activities, ...complete.activities] } });
  store.closeStore();
  fs.rmSync(sourceShots, { recursive: true });

  await openStore(destination, forceSqlJs);
  fs.mkdirSync(targetShots);
  fs.writeFileSync(oldImage, PNG);
  store.insertScreenshot({ id: 'keep-shot', taken_at: 1, file_path: oldImage });
  store.insertActivity({ type: 'screenshot', started_at: 1, content: 'keepmarker', file_path: oldImage });
  store.persist(true);
  const targetDb = path.join(destination, 'mindtrace.db');
  const previous = pro.dumpAll();
  const assertOriginalData = () => {
    assert.deepEqual(pro.dumpAll(), previous);
    assert.deepEqual(fs.readdirSync(targetShots), ['shot-3.png']);
    assert.deepEqual(fs.readFileSync(oldImage), PNG);
    assert.equal(store.get("SELECT COUNT(*) c FROM fts_events WHERE fts_events MATCH 'keepmarker'").c, 1);
  };

  assert.throws(() => pro.prepareRestore(archive, 'wrong'), /口令错误/);
  assert.throws(() => pro.prepareRestore(invalid, PASSWORD), /不兼容/);
  const truncated = path.join(root, 'truncated.mtbak');
  fs.writeFileSync(truncated, valid.subarray(0, -1));
  assert.throws(() => pro.prepareRestore(truncated, PASSWORD), /文件长度/);
  const corruptIndex = path.join(root, 'corrupt-index.mtbak');
  const indexBytes = Buffer.from(valid);
  indexBytes.writeUInt32BE(0, 21);
  fs.writeFileSync(corruptIndex, indexBytes);
  assert.throws(() => pro.prepareRestore(corruptIndex, PASSWORD), /索引无效/);
  const corruptImage = path.join(root, 'corrupt-image.mtbak');
  const imageBytes = Buffer.from(valid);
  imageBytes[imageBytes.length - 1] ^= 1;
  fs.writeFileSync(corruptImage, imageBytes);
  assert.throws(() => pro.restore(corruptImage, PASSWORD), /完整性校验失败/);
  assertOriginalData();

  const preview = pro.prepareRestore(archive, PASSWORD);
  assert.equal(preview.summary.images, 1);
  assert.equal(preview.summary.missingImages, 2);
  assert.equal(preview.summary.counts.activities, 1);
  preview.close(); // cancel
  assertOriginalData();
  assert.throws(() => pro.restore(duplicate, PASSWORD), /UNIQUE constraint failed/i);
  assertOriginalData();

  const reindex = schema.reindex;
  try {
    schema.reindex = () => {
      reindex();
      throw new Error('simulated index failure');
    };
    assert.throws(() => pro.restore(archive, PASSWORD), /simulated index failure/);
    assertOriginalData();
  } finally { schema.reindex = reindex; }

  if (engine === 'sql.js') {
    const rename = fs.renameSync;
    const before = fs.readFileSync(targetDb);
    try {
      fs.renameSync = (from, to) => {
        if (to === targetDb) throw new Error('simulated persist failure');
        return rename(from, to);
      };
      assert.throws(() => pro.restore(archive, PASSWORD), /simulated persist failure/);
      assertOriginalData();
      assert.deepEqual(fs.readFileSync(targetDb), before);
    } finally { fs.renameSync = rename; }
  }

  assert.equal(pro.restore(archive, PASSWORD).images, 1);
  const restored = store.get("SELECT file_path FROM screenshots WHERE taken_at=1").file_path;
  assert.equal(path.dirname(restored), targetShots);
  assert.deepEqual(screenshotFiles.read(restored), PNG);
  assert.equal(fs.readFileSync(restored).includes(PNG), false);
  assert.equal(store.get('SELECT file_path FROM activities').file_path, restored);
  assert.equal(store.get("SELECT COUNT(*) c FROM screenshots WHERE file_path=''").c, 2);
  assert.equal(fs.existsSync(oldImage), false);
  assert.equal(store.get("SELECT COUNT(*) c FROM fts_events WHERE fts_events MATCH 'backupmarker'").c, 1);
  assert.equal(store.get("SELECT COUNT(*) c FROM chunks_fts WHERE chunks_fts MATCH 'chunkbackupmarker'").c, 1);
  assert.equal(store.get("SELECT COUNT(*) c FROM memories_fts WHERE memories_fts MATCH 'memorybackupmarker'").c, 1);
  assert.equal(store.get("SELECT uri FROM objects WHERE hash='obj'").uri, 'https://example.org');

  store.closeStore();
  await openStore(destination, forceSqlJs);
  assert.equal(store.get('SELECT file_path FROM activities').file_path, restored);
  assert.equal(pro.restore(archive, PASSWORD).images, 1);
  assert.equal(fs.readdirSync(targetShots).length, 1);
  assert.equal(fs.existsSync(restored), false);

  const local = store.get('SELECT file_path FROM activities').file_path;
  const legacyData = pro.dumpAll();
  delete legacyData.objects;
  legacyData.screenshots[1].file_path = outside;
  for (const encrypted of [false, true]) {
    const legacy = path.join(root, encrypted ? 'legacy2.mtbak' : 'legacy0.mtbak');
    fs.writeFileSync(legacy, legacyArchive(legacyData, encrypted));
    const result = pro.restore(legacy, encrypted ? PASSWORD : '');
    assert.equal(result.version, 2);
    assert.equal(result.images, 1);
    assert.equal(result.missingImages, 1);
    assert.equal(store.get('SELECT file_path FROM activities').file_path, local);
    assert.deepEqual(fs.readFileSync(outside), PNG);
  }
  store.closeStore();
  console.log(`PASS backup and restore (${engine})`);
}

app.whenReady().then(async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mindtrace-backup-test-'));
  let status = 0;
  try {
    await testRestore(path.join(root, 'default'), false);
    await testRestore(path.join(root, 'sqljs'), true);
  } catch (err) {
    console.error(err);
    status = 1;
  } finally {
    store.closeStore();
    fs.rmSync(root, { recursive: true, force: true });
    app.exit(status);
  }
});
