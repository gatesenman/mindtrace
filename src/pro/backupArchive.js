const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const zlib = require('zlib');

// MTBK3: magic, salt, manifest length, encrypted gzip manifest, then encrypted images.
// Every record has a random IV and is authenticated with its position in the archive.
const MAGIC = 'MTBK3';
const HEADER_BYTES = 25;
const RECORD_OVERHEAD = 28;
const MAX_MANIFEST = 256 * 1024 * 1024;
const MAX_PACKED_MANIFEST = MAX_MANIFEST + 1024 * 1024;
const MAX_IMAGE = 16 * 1024 * 1024;
const PNG_HEADER = Buffer.from('89504e470d0a1a0a', 'hex');

function assertScreenshot(data) {
  if (!data.subarray(0, PNG_HEADER.length).equals(PNG_HEADER)) throw new Error('备份中包含无效的截图文件');
}

function readAt(fd, length, position) {
  const buffer = Buffer.allocUnsafe(length);
  let read = 0;
  while (read < length) {
    const n = fs.readSync(fd, buffer, read, length - read, position + read);
    if (!n) throw new Error('备份文件不完整');
    read += n;
  }
  return buffer;
}

function deriveKey(passphrase, salt) {
  if (typeof passphrase !== 'string' || !passphrase.length) throw new Error('请输入备份口令');
  return crypto.scryptSync(passphrase, salt, 32, { N: 16384, r: 8, p: 1 });
}

function seal(key, plain, index) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from(`${MAGIC}:${index}`));
  const content = Buffer.concat([cipher.update(plain), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), content]);
}

function unseal(key, buffer, index) {
  try {
    const cipher = crypto.createDecipheriv('aes-256-gcm', key, buffer.subarray(0, 12));
    if (index !== undefined) cipher.setAAD(Buffer.from(`${MAGIC}:${index}`));
    cipher.setAuthTag(buffer.subarray(12, RECORD_OVERHEAD));
    return Buffer.concat([cipher.update(buffer.subarray(RECORD_OVERHEAD)), cipher.final()]);
  } catch (_) {
    throw new Error('口令错误或备份已损坏（完整性校验失败）');
  }
}

function parseManifest(packed) {
  try {
    const json = zlib.gunzipSync(packed, { maxOutputLength: MAX_MANIFEST });
    return JSON.parse(json.toString('utf8'));
  } catch (_) {
    throw new Error('备份数据无法读取，文件可能已损坏或过大');
  }
}

function writeArchive(target, passphrase, manifest) {
  const salt = crypto.randomBytes(16);
  const key = deriveKey(passphrase, salt);
  const json = Buffer.from(JSON.stringify(manifest));
  if (json.length > MAX_MANIFEST) throw new Error('备份中的数据库记录超过 256 MB，无法导出');
  const metadata = seal(key, zlib.gzipSync(json), 0);
  const header = Buffer.alloc(HEADER_BYTES);
  header.write(MAGIC);
  salt.copy(header, 5);
  header.writeUInt32BE(metadata.length, 21);

  fs.mkdirSync(path.dirname(target), { recursive: true });
  const tempDir = fs.mkdtempSync(path.join(path.dirname(target), '.mindtrace-backup-'));
  const pending = path.join(tempDir, 'backup.mtbak');
  let bytes = header.length + metadata.length;
  try {
    const fd = fs.openSync(pending, 'wx', 0o600);
    try {
      fs.writeFileSync(fd, header);
      fs.writeFileSync(fd, metadata);
      for (const [i, image] of manifest.images.entries()) {
        const imageFd = fs.openSync(path.resolve(image.source), 'r');
        let data;
        try {
          if (fs.fstatSync(imageFd).size !== image.size) throw new Error('截图在备份期间发生变化，请重试');
          data = readAt(imageFd, image.size, 0);
        } finally {
          fs.closeSync(imageFd);
        }
        assertScreenshot(data);
        const record = seal(key, data, i + 1);
        fs.writeFileSync(fd, record);
        bytes += record.length;
      }
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
    fs.renameSync(pending, target);
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
  return bytes;
}

function readCurrent(fd, size, passphrase) {
  const header = readAt(fd, HEADER_BYTES, 0);
  const length = header.readUInt32BE(21);
  if (length <= RECORD_OVERHEAD || length > MAX_PACKED_MANIFEST || HEADER_BYTES + length > size) {
    throw new Error('备份索引无效');
  }
  const key = deriveKey(passphrase, header.subarray(5, 21));
  const metadata = readAt(fd, length, HEADER_BYTES);
  const manifest = parseManifest(unseal(key, metadata, 0));
  if (manifest?.version !== 3 || !Array.isArray(manifest.images)) throw new Error('不支持此备份版本');
  const offsets = new Map();
  let end = HEADER_BYTES + length;
  for (const [index, image] of manifest.images.entries()) {
    if (typeof image?.source !== 'string' || offsets.has(image.source) ||
        !Number.isInteger(image.size) || image.size <= 0 || image.size > MAX_IMAGE) {
      throw new Error('备份截图索引无效');
    }
    offsets.set(image.source, { index: index + 1, position: end, length: image.size + RECORD_OVERHEAD });
    end += image.size + RECORD_OVERHEAD;
  }
  if (end !== size) throw new Error('备份文件长度与索引不符');
  return {
    manifest,
    readImage(source) {
      const { index, position, length } = offsets.get(source);
      const data = unseal(key, readAt(fd, length, position), index);
      assertScreenshot(data);
      return data;
    },
  };
}

function openArchive(filePath, passphrase) {
  const fd = fs.openSync(filePath, 'r');
  try {
    const stat = fs.fstatSync(fd);
    if (!stat.isFile()) throw new Error('请选择知迹备份文件');
    const magic = readAt(fd, 5, 0).toString();
    if (magic === MAGIC) {
      return { ...readCurrent(fd, stat.size, passphrase), close: () => fs.closeSync(fd) };
    }
    if (magic !== 'MTBK0' && magic !== 'MTBK2') throw new Error('不是知迹备份文件');
    if (stat.size > MAX_PACKED_MANIFEST) throw new Error('旧备份文件过大');
    const buf = readAt(fd, stat.size - 5, 5);
    const packed = magic === 'MTBK2' ? unseal(deriveKey(passphrase, buf.subarray(0, 16)), buf.subarray(16)) : buf;
    const manifest = parseManifest(packed);
    if (manifest?.version !== 2) throw new Error('不支持此备份版本');
    fs.closeSync(fd);
    return { manifest: { ...manifest, images: [] }, close() {} };
  } catch (err) {
    fs.closeSync(fd);
    throw err;
  }
}

module.exports = { writeArchive, openArchive, MAX_IMAGE };
