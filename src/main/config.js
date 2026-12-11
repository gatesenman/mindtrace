const { app } = require('electron');
const fs = require('fs');
const path = require('path');
const localStorage = require('../privacy/localStorage');

const THEMES = ['system', 'light', 'dark'];
const CLOSE_BEHAVIORS = ['tray', 'quit'];

const DEFAULTS = {
  authorized: false,
  onboardingCompleted: false,
  authorizedAt: null,
  theme: 'system',
  language: 'zh-CN',
  closeBehavior: 'tray',
  desktopNotifications: true,
  startCollectingOnLaunch: true,
  demoMode: false,
  collectors: {
    window: false,
    browser: false,
    documents: false,
    clipboard: false,
    screenshots: false,
    notes: false,
    ide: false,
    downloads: false,
    files: false,
    uia: false,
    context: false
  },
  noteFolders: [],
  downloadFolder: '',
  noteHotkey: 'CommandOrControl+Shift+N',
  wiki: {
    autoHourly: true,
    autoDaily: true,
    memoryMinConfidence: 0.75
  },
  privacy: {
    paused: false,
    captureSince: 0,
    blacklistApps: ['密码', 'Password', '1Password', 'Bitwarden', 'KeePass', '银行', 'Bank', '微信安全'],
    blacklistSites: ['password', 'banking', '支付宝', '网银', 'login'],
    blacklistKeywords: ['密码', '验证码', '身份证号', '银行卡', 'cvv'],
    clipboardMaxLen: 5000,
    screenshotIntervalSec: 300,
    idleThresholdSec: 300,
    autoRedact: true,
    pauseHotkey: 'CommandOrControl+Shift+M',
    onlyScreenshotApps: ['WeChat', 'WXWork', 'Feishu', 'DingTalk', '微信', '企业微信', '飞书', '钉钉'],
    expandWindowOcr: false,
    liveWindowVision: false,
    screenshotRetainDays: 14,
    activityRetainDays: 90,
    chatMaxMessages: 500,
    rules: [],
    sensitiveDetection: true,
    localOnly: true,
    allowCloudVision: false,
  },
  watchFolders: [],
  ai: {
    provider: 'deepseek',
    baseUrl: 'https://api.deepseek.com/v1',
    apiKey: '',
    model: 'deepseek-flash',
    visionModel: '',
    temperature: 0.3,
    autoSummarize: true,
    summarizeIntervalMin: 60,
    monthlyBudgetUsd: 0
  },
  api: {
    enabled: false,
    port: 17321,
    token: ''
  },
  calendar: {
    feedLinkEnabled: false
  },
  export: {
    vaultPath: ''
  }
};

const PRESETS = {
  deepseek: { baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-flash', models: ['deepseek-flash', 'deepseek-v4-pro'], label: 'DeepSeek', visionHint: 'DeepSeek 对话模型默认不用于识图；如需识图请填写多模态模型，测试连接会单独校验。' },
  qwen: { baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1', model: 'qwen-plus', label: '通义千问' },
  kimi: { baseUrl: 'https://api.moonshot.cn/v1', model: 'moonshot-v1-8k', label: 'Kimi' },
  openai: { baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini', label: 'OpenAI' },
  ollama: { baseUrl: 'http://127.0.0.1:11434/v1', model: 'llama3.2', label: 'Ollama 本地' },
  custom: { baseUrl: '', model: '', label: '自定义' }
};

function getConfigPath() {
  return path.join(app.getPath('userData'), 'config.json');
}

function loadConfig() {
  const p = getConfigPath();
  if (fs.existsSync(p)) {
    localStorage.initialize();
    const contents = fs.readFileSync(p);
    const encrypted = localStorage.isSealed(contents);
    let raw;
    try {
      raw = JSON.parse((encrypted ? localStorage.unseal(contents, 'config') : contents).toString('utf8'));
    } catch (_) { throw new Error('无法读取本机配置，请检查原账户和加密密钥'); }
    const cfg = deepMerge(JSON.parse(JSON.stringify(DEFAULTS)), raw);
    if (!THEMES.includes(cfg.theme)) cfg.theme = DEFAULTS.theme;
    if (!CLOSE_BEHAVIORS.includes(cfg.closeBehavior)) cfg.closeBehavior = DEFAULTS.closeBehavior;
    if (typeof cfg.desktopNotifications !== 'boolean') cfg.desktopNotifications = DEFAULTS.desktopNotifications;
    // 2.3.1：deepseek-chat / deepseek-reasoner 已于 2026-07 下线 → 迁移到 deepseek-flash
    if (cfg.ai && /deepseek\.com/.test(cfg.ai.baseUrl || '') && /^deepseek-(chat|reasoner)$/.test(String(cfg.ai.model || '').trim())) cfg.ai.model = 'deepseek-flash';
    if (cfg.ai && typeof cfg.ai.model === 'string') cfg.ai.model = cfg.ai.model.trim();
    if (cfg.ai && typeof cfg.ai.visionModel === 'string') cfg.ai.visionModel = cfg.ai.visionModel.trim();
    if (!encrypted) {
      cfg.privacy.localOnly = true;
      cfg.privacy.allowCloudVision = false;
      saveConfig(cfg);
    }
    return cfg;
  }
  return JSON.parse(JSON.stringify(DEFAULTS));
}

function saveConfig(cfg) {
  localStorage.initialize();
  const contents = localStorage.seal(Buffer.from(JSON.stringify(cfg, null, 2)), 'config');
  localStorage.atomicWrite(getConfigPath(), contents);
}

function deepMerge(a, b) {
  for (const k of Object.keys(b || {})) {
    if (b[k] && typeof b[k] === 'object' && !Array.isArray(b[k])) {
      a[k] = deepMerge(a[k] || {}, b[k]);
    } else {
      a[k] = b[k];
    }
  }
  return a;
}

module.exports = { DEFAULTS, PRESETS, THEMES, CLOSE_BEHAVIORS, loadConfig, saveConfig, getConfigPath };
