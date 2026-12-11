const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { app, safeStorage } = require('electron');

const MAGIC = Buffer.from('MTLE1');
const NONCE_BYTES = 12;
const TAG_BYTES = 16;
const OVERHEAD = MAGIC.length + NONCE_BYTES + TAG_BYTES;
let accountKey;
let accountRoot;

function atomicWrite(file, bytes) {
  const pending = path.join(path.dirname(file), `.mindtrace-write-${crypto.randomUUID()}`);
  try {
    fs.writeFileSync(pending, bytes, { flag: 'wx', mode: 0o600, flush: true });
    fs.renameSync(pending, file);
  } catch (err) {
    try { fs.rmSync(pending, { force: true }); } catch (_) {}
    throw err;
  }
}

function accountSupportsEncryption() {
  return safeStorage.isEncryptionAvailable() &&
    (process.platform !== 'linux' || safeStorage.getSelectedStorageBackend() !== 'basic_text');
}

function initialize() {
  const root = app.getPath('userData');
  if (accountKey && accountRoot === root) return;
  if (!accountSupportsEncryption()) throw new Error('系统安全密钥存储不可用，无法打开本机数据');
  fs.mkdirSync(root, { recursive: true });
  const keyFile = path.join(root, 'local-data.key');
  if (fs.existsSync(keyFile)) {
    let hex;
    try { hex = safeStorage.decryptString(fs.readFileSync(keyFile)); }
    catch (_) { throw new Error('无法读取本机加密密钥，请使用原系统账户或从加密备份恢复'); }
    if (!/^[a-f0-9]{64}$/.test(hex)) throw new Error('本机加密密钥损坏');
    accountKey = Buffer.from(hex, 'hex');
  } else {
    const config = path.join(root, 'config.json');
    if (fs.existsSync(config) && isSealed(fs.readFileSync(config))) {
      throw new Error('找不到本机加密密钥，请使用原系统账户或从加密备份恢复');
    }
    const newKey = crypto.randomBytes(32);
    atomicWrite(keyFile, safeStorage.encryptString(newKey.toString('hex')));
    accountKey = newKey;
  }
  accountRoot = root;
}

function keyFor(purpose) {
  if (!accountKey) throw new Error('本机加密尚未初始化');
  return crypto.createHmac('sha256', accountKey).update('mindtrace:' + purpose).digest();
}

function isSealed(contents) {
  return contents.subarray(0, MAGIC.length).equals(MAGIC);
}

function seal(contents, purpose, key = keyFor(purpose)) {
  const nonce = crypto.randomBytes(NONCE_BYTES);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, nonce);
  cipher.setAAD(Buffer.from(purpose));
  const encrypted = Buffer.concat([cipher.update(contents), cipher.final()]);
  return Buffer.concat([MAGIC, nonce, cipher.getAuthTag(), encrypted]);
}

function unseal(contents, purpose, key = keyFor(purpose)) {
  if (!isSealed(contents) || contents.length < OVERHEAD) throw new Error('本机加密数据格式无效');
  const tagOffset = MAGIC.length + NONCE_BYTES;
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, contents.subarray(MAGIC.length, tagOffset));
  decipher.setAAD(Buffer.from(purpose));
  decipher.setAuthTag(contents.subarray(tagOffset, OVERHEAD));
  try { return Buffer.concat([decipher.update(contents.subarray(OVERHEAD)), decipher.final()]); }
  catch (_) { throw new Error('本机加密数据完整性校验失败'); }
}

module.exports = { initialize, keyFor, isSealed, seal, unseal, atomicWrite, OVERHEAD };
