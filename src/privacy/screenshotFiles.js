const fs = require('node:fs');
const path = require('node:path');
const { app } = require('electron');
const storage = require('./localStorage');

const PURPOSE = 'screenshot';
const NAME = /^shot-(?:\d+|restored-[a-f\d-]+)\.png$/i;
const directory = () => path.join(app.getPath('userData'), 'screenshots');

function assertDirectory(dir = directory()) {
  try {
    if (!fs.lstatSync(dir).isDirectory()) throw new Error('截图目录不可用');
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
  }
}

function isOwned(file, dir = directory()) {
  return typeof file === 'string' && path.isAbsolute(file) && NAME.test(path.relative(dir, file));
}

function stat(file, dir = directory()) {
  if (!isOwned(file, dir)) return null;
  try {
    const entry = fs.lstatSync(path.resolve(file));
    return entry.isFile() ? entry : null;
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
    return null;
  }
}

function read(file) {
  assertDirectory();
  if (!stat(file)) throw new Error('截图文件不可用');
  const bytes = fs.readFileSync(path.resolve(file));
  if (!storage.isSealed(bytes)) return bytes; // readable while migrating older app versions
  storage.initialize();
  return storage.unseal(bytes, PURPOSE);
}

function plaintextSize(file, entry) {
  const fd = fs.openSync(path.resolve(file), 'r');
  try {
    const header = Buffer.alloc(5);
    fs.readSync(fd, header);
    return storage.isSealed(header) ? entry.size - storage.OVERHEAD : entry.size;
  } finally { fs.closeSync(fd); }
}

function write(file, png) {
  const dir = directory();
  assertDirectory(dir);
  if (!isOwned(file, dir)) throw new Error('截图路径无效');
  storage.initialize();
  fs.mkdirSync(dir, { recursive: true });
  storage.atomicWrite(path.resolve(file), storage.seal(png, PURPOSE));
}

function migrate() {
  const dir = directory();
  assertDirectory(dir);
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isFile() || !NAME.test(entry.name)) continue;
    const file = path.join(dir, entry.name);
    const bytes = fs.readFileSync(file);
    if (!storage.isSealed(bytes)) write(file, bytes);
  }
}

module.exports = { directory, assertDirectory, isOwned, stat, read, plaintextSize, write, migrate };
