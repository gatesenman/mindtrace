/**
 * DB adapter. Primary: better-sqlite3 (native, WAL, FTS5) loaded from native/<platform>-<arch>/.
 * Fallback: sql.js (in-memory + export; FTS4 only). Exposes a uniform run/all/get/exec API.
 */
const fs = require('fs');
const path = require('path');
const localStorage = require('../privacy/localStorage');
const DB_PURPOSE = 'sqlite-snapshot';
const SQLITE_HEADER = Buffer.from('SQLite format 3\0');

function nativeBindingPath() {
  const dir = `${process.platform}-${process.arch}`;
  const p = path.join(__dirname, '..', '..', 'native', dir, 'better_sqlite3.node');
  return p.replace(`app.asar${path.sep}`, `app.asar.unpacked${path.sep}`);
}

const norm = (params) => (params || []).map(v => v === undefined ? null : typeof v === 'boolean' ? (v ? 1 : 0) : v);

function databaseHeader(file) {
  if (!fs.existsSync(file)) return Buffer.alloc(0);
  const fd = fs.openSync(file, 'r');
  try {
    const header = Buffer.alloc(16);
    return header.subarray(0, fs.readSync(fd, header, 0, header.length, 0));
  } finally { fs.closeSync(fd); }
}

function configureEncryption(db, dbPath, header, key) {
  const fromPlaintext = header.equals(SQLITE_HEADER);
  if (fromPlaintext) {
    db.pragma('wal_checkpoint(TRUNCATE)');
    if (db.pragma('journal_mode = DELETE', { simple: true }) !== 'delete') {
      throw new Error('知识库正被其他程序使用，无法加密迁移');
    }
  }
  db.pragma("cipher = 'sqlcipher'");
  db.pragma('legacy = 4');
  db.pragma(`${fromPlaintext ? 'rekey' : 'key'} = "x'${key.toString('hex')}'"`);
  db.prepare('SELECT sqlite3mc_version() AS version').get();
  db.prepare('SELECT count(*) FROM sqlite_schema').get();
  if (fromPlaintext && databaseHeader(dbPath).equals(SQLITE_HEADER)) throw new Error('未能加密现有知识库');
}

async function open(dbPath, { forceSqlJs = false, encryptionKey } = {}) {
  const header = databaseHeader(dbPath);
  const snapshot = localStorage.isSealed(header);
  const encryptedNative = header.length > 0 && !header.equals(SQLITE_HEADER) && !snapshot;
  if (encryptedNative && !encryptionKey) throw new Error('打开加密知识库需要本机密钥');
  if (!snapshot && !forceSqlJs && process.env.MINDTRACE_SQLJS !== '1') {
    let db;
    try {
      const Database = require('better-sqlite3-multiple-ciphers');
      db = new Database(dbPath, { nativeBinding: nativeBindingPath() });
      if (encryptionKey) configureEncryption(db, dbPath, header, encryptionKey);
      db.pragma('temp_store = MEMORY');
      db.pragma('journal_mode = WAL');
      db.pragma('synchronous = NORMAL');
      const cache = new Map();
      const prep = (sql) => { let s = cache.get(sql); if (!s) { s = db.prepare(sql); if (cache.size > 500) cache.clear(); cache.set(sql, s); } return s; };
      function transaction(fn, { durable = false } = {}) {
        if (!durable) return db.transaction(fn)();
        db.pragma('synchronous = FULL');
        try { return db.transaction(fn)(); }
        finally {
          try { db.pragma('synchronous = NORMAL'); }
          catch (err) { console.warn('[db] could not reset synchronous mode:', err.message); }
        }
      }
      return {
        engine: 'better-sqlite3',
        exec: (sql) => db.exec(sql),
        run: (sql, p) => prep(sql).run(...norm(p)),
        all: (sql, p) => { const s = prep(sql); return s.reader ? s.all(...norm(p)) : (s.run(...norm(p)), []); },
        transaction,
        persist: () => { try { db.pragma('wal_checkpoint(PASSIVE)'); } catch (_) {} },
        needsPersist: false,
        close: () => db.close(),
        raw: db
      };
    } catch (e) {
      try { db?.close(); } catch (_) {}
      if (encryptedNative || (encryptionKey && fs.existsSync(nativeBindingPath()))) throw e;
      console.error('[db] better-sqlite3 unavailable, falling back to sql.js:', e.message);
    }
  }
  if (encryptedNative) throw new Error('无法用备用引擎打开加密知识库');
  if (encryptionKey && fs.existsSync(dbPath + '-wal') && fs.statSync(dbPath + '-wal').size > 0) {
    throw new Error('请用原 SQLite 引擎打开知识库并迁移尚未合并的写入');
  }
  const initSqlJs = require('sql.js');
  const SQL = await initSqlJs();
  let data = header.length ? fs.readFileSync(dbPath) : null;
  if (snapshot) {
    if (!encryptionKey) throw new Error('打开加密知识库需要本机密钥');
    data = localStorage.unseal(data, DB_PURPOSE, encryptionKey);
  }
  let db = data ? new SQL.Database(data) : new SQL.Database();
  data = null;
  function persist() {
    const exported = Buffer.from(db.export());
    localStorage.atomicWrite(dbPath, encryptionKey ? localStorage.seal(exported, DB_PURPOSE, encryptionKey) : exported);
  }
  function transaction(fn, { durable = false } = {}) {
    // sql.js commits in memory. Keep a copy until the exported file is on disk.
    const before = durable ? db.export() : null;
    db.run('SAVEPOINT mindtrace_transaction');
    let committed = false;
    try {
      const result = fn();
      db.run('RELEASE mindtrace_transaction');
      committed = true;
      if (durable) persist();
      return result;
    } catch (err) {
      if (committed) {
        db.close();
        db = new SQL.Database(before);
      } else {
        db.run('ROLLBACK TO mindtrace_transaction');
        db.run('RELEASE mindtrace_transaction');
      }
      throw err;
    }
  }
  return {
    engine: 'sql.js',
    exec: (sql) => db.run(sql),
    run: (sql, p) => db.run(sql, norm(p)),
    all: (sql, p) => {
      const st = db.prepare(sql);
      try {
        st.bind(norm(p));
        const rows = [];
        while (st.step()) rows.push(st.getAsObject());
        return rows;
      } finally { st.free(); }
    },
    transaction,
    persist,
    needsPersist: true,
    close: () => db.close(),
    get raw() { return db; }
  };
}

module.exports = { open, nativeBindingPath };
