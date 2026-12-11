const fs = require('fs');
const path = require('path');
const { randomUUID } = require('crypto');
const { app } = require('electron');
const store = require('../main/store');
const schema = require('../core/schema');
const { openArchive, writeArchive, MAX_IMAGE } = require('./backupArchive');

const TABLES = [
  'activities', 'screenshots', 'knowledge_cards', 'journals', 'topics', 'chat_messages',
  'wiki_pages', 'memories', 'rollups', 'llm_usage', 'jobs', 'audit_log',
  'documents', 'chunks', 'entities', 'entity_aliases', 'mentions', 'claims', 'links',
  'merge_suggestions', 'page_revisions', 'kb_log', 'evidence', 'tombstones', 'memory_events',
  'episodes', 'calendar_events', 'calendar_rules', 'daily_plans', 'kv', 'objects',
];
const FORMAT = 'mindtrace-backup';

function dumpAll() {
  schema.migrate();
  return Object.fromEntries(TABLES.map((table) => [table, store.all(`SELECT * FROM "${table}"`)]));
}

function counts(data) {
  return Object.fromEntries(TABLES.map((table) => [table, data[table].length]));
}

function imageSources(data) {
  const files = new Set(data.screenshots.map((row) => row.file_path));
  for (const row of data.activities) {
    if (row.type === 'screenshot') files.add(row.file_path);
  }
  files.delete(null);
  files.delete(undefined);
  files.delete('');
  return files;
}

function shotDirectory() {
  return path.join(app.getPath('userData'), 'screenshots');
}

function isOwnedImage(file, dir) {
  if (typeof file !== 'string' || !path.isAbsolute(file)) return false;
  const name = path.relative(dir, file);
  return /^shot-(?:\d+|restored-[a-f\d-]+)\.png$/i.test(name);
}

function existingImage(file, dir) {
  if (!isOwnedImage(file, dir)) return null;
  try {
    const stat = fs.lstatSync(path.resolve(file));
    return stat.isFile() ? stat : null;
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
    return null;
  }
}

function assertShotDirectory(dir) {
  try {
    if (!fs.lstatSync(dir).isDirectory()) throw new Error('截图目录不可用');
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
  }
}

function backup(filePath, passphrase) {
  const data = dumpAll();
  const sources = imageSources(data);
  const dir = shotDirectory();
  assertShotDirectory(dir);
  const images = [];
  for (const source of sources) {
    const stat = existingImage(source, dir);
    if (!stat) continue;
    if (stat.size <= 0 || stat.size > MAX_IMAGE) throw new Error('有截图文件为空或超过 16 MB，无法备份');
    images.push({ source, size: stat.size });
  }
  const createdAt = Date.now();
  const bytes = writeArchive(filePath, passphrase, { format: FORMAT, version: 3, created_at: createdAt, data, images });
  return {
    ok: true, path: filePath, bytes, encrypted: true, counts: counts(data),
    images: images.length, missingImages: sources.size - images.length,
  };
}

function validateData(manifest) {
  if (manifest.format !== FORMAT || !manifest.data || typeof manifest.data !== 'object' || Array.isArray(manifest.data)) {
    throw new Error('备份格式无效');
  }
  if (Object.keys(manifest.data).some((table) => !TABLES.includes(table))) throw new Error('备份包含不支持的数据表');
  const data = {};
  for (const table of TABLES) {
    const rows = !Object.hasOwn(manifest.data, table) && manifest.version === 2 ? [] : manifest.data[table];
    if (!Array.isArray(rows)) throw new Error(`备份缺少有效的 ${table} 记录`);
    const columns = store.all(`PRAGMA table_info("${table}")`);
    const allowed = new Set(columns.map((column) => column.name));
    const required = columns.filter((column) => column.pk || (column.notnull && column.dflt_value === null));
    for (const row of rows) {
      if (!row || typeof row !== 'object' || Array.isArray(row) || !Object.keys(row).length ||
          required.some((column) => row[column.name] == null) ||
          Object.entries(row).some(([key, value]) => !allowed.has(key) ||
            (value !== null && typeof value !== 'string' && !Number.isFinite(value)))) {
        throw new Error(`备份中有不兼容的 ${table} 记录`);
      }
    }
    data[table] = rows;
  }
  return data;
}

function summarize(manifest, data, sources, available) {
  const createdAt = typeof manifest.created_at === 'number' ? new Date(manifest.created_at).getTime() : NaN;
  return {
    ok: true,
    version: manifest.version,
    created_at: Number.isFinite(createdAt) ? createdAt : null,
    counts: counts(data),
    images: available,
    missingImages: sources.size - available,
  };
}

function removeImage(file) {
  try { fs.rmSync(file, { force: true }); }
  catch (err) { console.warn('[backup] screenshot cleanup:', err.code || err.message); }
}

function pathKey(file) {
  const normalized = path.resolve(file);
  return process.platform === 'win32' ? normalized.toLowerCase() : normalized;
}

function applyRestore(archive, data, sources, legacyPaths, onRestored) {
  const dir = shotDirectory();
  assertShotDirectory(dir);
  const previous = imageSources({
    screenshots: store.all('SELECT file_path FROM screenshots'),
    activities: store.all("SELECT type, file_path FROM activities WHERE type='screenshot'"),
  });
  const paths = new Map();
  const created = [];
  let summary;
  try {
    for (const image of archive.manifest.images) {
      const bytes = archive.readImage(image.source);
      if (!created.length) fs.mkdirSync(dir, { recursive: true });
      const file = path.join(dir, `shot-restored-${randomUUID()}.png`);
      const fd = fs.openSync(file, 'wx', 0o600);
      try {
        created.push(file);
        fs.writeFileSync(fd, bytes, { flush: true });
      } finally { fs.closeSync(fd); }
      paths.set(image.source, file);
    }
    for (const source of legacyPaths) {
      if (existingImage(source, dir)) paths.set(source, path.resolve(source));
    }
    summary = summarize(archive.manifest, data, sources, paths.size);
    store.transaction(() => {
      for (const table of TABLES) {
        store.run(`DELETE FROM "${table}"`);
        for (const row of data[table]) {
          const values = table === 'screenshots' ? { ...row, file_path: paths.get(row.file_path) || '' }
            : table === 'activities' && row.type === 'screenshot' ? { ...row, file_path: paths.get(row.file_path) || null }
              : row;
          const keys = Object.keys(values);
          const columns = keys.map((column) => `"${column}"`).join(',');
          const placeholders = keys.map(() => '?').join(',');
          store.run(`INSERT INTO "${table}" (${columns}) VALUES (${placeholders})`, Object.values(values));
        }
      }
      store.reindexFts({ strict: true });
      schema.reindex();
      onRestored(summary);
    }, { durable: true });
  } catch (err) {
    for (const file of created) removeImage(file);
    throw err;
  }
  store.resetCaptureCaches();
  const kept = new Set([...paths.values()].map(pathKey));
  for (const file of previous) {
    if (isOwnedImage(file, dir) && !kept.has(pathKey(file))) removeImage(path.resolve(file));
  }
  return summary;
}

function prepareRestore(filePath, passphrase) {
  const archive = openArchive(filePath, passphrase);
  try {
    const data = validateData(archive.manifest);
    const sources = imageSources(data);
    const images = archive.manifest.images;
    if (images.some((image) => !sources.has(image.source))) throw new Error('备份包含未关联的截图');
    const dir = shotDirectory();
    assertShotDirectory(dir);
    const legacyPaths = archive.manifest.version === 2
      ? [...sources].filter((file) => existingImage(file, dir)) : [];
    return {
      summary: summarize(archive.manifest, data, sources, images.length + legacyPaths.length),
      apply: (onRestored = () => {}) => applyRestore(archive, data, sources, legacyPaths, onRestored),
      close: archive.close,
    };
  } catch (err) {
    archive.close();
    throw err;
  }
}

module.exports = { TABLES, backup, prepareRestore, dumpAll };
