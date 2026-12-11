const fs = require('fs');
const path = require('path');
const { app } = require('electron');
const storage = require('../privacy/localStorage');

let logPath = null;

function initLogger() {
  storage.initialize();
  logPath = path.join(app.getPath('userData'), 'crash.log');
  if (fs.existsSync(logPath)) {
    const contents = fs.readFileSync(logPath);
    if (!storage.isSealed(contents)) writeLog(contents);
  }
  return logPath;
}

function writeLog(contents) {
  const bounded = contents.subarray(Math.max(0, contents.length - 256 * 1024));
  storage.atomicWrite(logPath, storage.seal(bounded, 'crash-log'));
}

function readLogTail(file = logPath, lines = 200) {
  if (!file || !fs.existsSync(file)) return '';
  const contents = fs.readFileSync(file);
  const decoded = storage.isSealed(contents) ? storage.unseal(contents, 'crash-log') : contents;
  return decoded.toString('utf8').split('\n').slice(-lines).join('\n');
}

function appendLog(level, msg, err) {
  try {
    if (!logPath) initLogger();
    const line = `[${new Date().toISOString()}] [${level}] ${msg}${err ? ' | ' + (err.stack || err.message || err) : ''}\n`;
    writeLog(Buffer.from(readLogTail() + line));
  } catch (_) {}
}

function installProcessHandlers() {
  process.on('uncaughtException', (err) => {
    appendLog('FATAL', 'uncaughtException', err);
    console.error('uncaughtException', err);
  });
  process.on('unhandledRejection', (err) => {
    appendLog('ERROR', 'unhandledRejection', err);
    console.error('unhandledRejection', err);
  });
}

function getLogPath() { return logPath; }

module.exports = { initLogger, appendLog, installProcessHandlers, getLogPath, readLogTail };
