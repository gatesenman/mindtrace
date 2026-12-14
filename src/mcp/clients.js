const { createHash, randomBytes, randomUUID } = require('crypto');
const { secretMatches, tokenMatches } = require('../api/localRequest');

const digest = (value) => createHash('sha256').update(value).digest('hex');

function projectName(value) {
  if (value == null || value === '') return null;
  if (typeof value !== 'string' || value.length > 60 || /[\x00-\x1f\x7f]/.test(value)) throw new Error('项目名称须为 1–60 个字符');
  return value.trim() || null;
}

function create({ label, project, propose } = {}) {
  if (typeof label !== 'string' || !label.trim() || label.length > 60) throw new Error('请输入 1–60 个字符的客户端名称');
  const name = projectName(project);
  if (!name) throw new Error('请输入要授权的项目名称');
  const token = 'mtmcp_' + randomBytes(32).toString('hex');
  return {
    token,
    client: { id: randomUUID(), label: label.trim(), project: name, propose: propose === true, tokenHash: digest(token) }
  };
}

function list(cfg) {
  return Array.isArray(cfg.api?.calendarClients) ? cfg.api.calendarClients : [];
}

function authenticate(header, cfg) {
  if (tokenMatches(header, cfg.api?.token)) return { fullAccess: true };
  if (typeof header !== 'string' || !/^Bearer mtmcp_[a-f0-9]{64}$/.test(header)) return null;
  const hash = digest(header.slice(7));
  return list(cfg).find(client => typeof client.project === 'string' && client.project &&
    secretMatches(hash, client.tokenHash)) || null;
}

module.exports = { projectName, create, list, authenticate };
