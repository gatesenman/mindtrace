/**
 * DB adapter. Primary: better-sqlite3 (native, WAL, FTS5) loaded from native/<platform>-<arch>/.
 * Fallback: sql.js (in-memory + export; FTS4 only). Exposes a uniform run/all/get/exec API.
 */
const fs = require('fs');
const path = require('path');

function nativeBindingPath() {
  const dir = `${process.platform}-${process.arch}`;
  const p = path.join(__dirname, '..', '..', 'native', dir, 'better_sqlite3.node');
  return p.replace(`app.asar${path.sep}`, `app.asar.unpacked${path.sep}`);
}

const norm = (params) => (params || []).map(v => v === undefined ? null : typeof v === 'boolean' ? (v ? 1 : 0) : v);

async function open(dbPath, { forceSqlJs = false } = {}) {
  if (!forceSqlJs && process.env.MINDTRACE_SQLJS !== '1') {
    try {
      const Database = require('better-sqlite3');
      const db = new Database(dbPath, { nativeBinding: nativeBindingPath() });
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
      console.error('[db] better-sqlite3 unavailable, falling back to sql.js:', e.message);
    }
  }
  const initSqlJs = require('sql.js');
  const SQL = await initSqlJs();
  let db = fs.existsSync(dbPath) ? new SQL.Database(fs.readFileSync(dbPath)) : new SQL.Database();
  function persist() {
    const tmp = dbPath + '.tmp';
    try {
      fs.writeFileSync(tmp, Buffer.from(db.export()), { flush: true });
      fs.renameSync(tmp, dbPath);
    } catch (err) {
      try { fs.rmSync(tmp, { force: true }); } catch (_) {}
      throw err;
    }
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
