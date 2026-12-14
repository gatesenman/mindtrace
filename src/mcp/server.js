/**
 * MCP server (JSON-RPC 2.0 over HTTP, "streamable HTTP" style single-response).
 * POST /mcp  { jsonrpc:"2.0", id, method: initialize | tools/list | tools/call | ping }
 * Legacy: GET /mcp/tools, POST /mcp/call kept for compatibility.
 */
const http = require('http');
const crypto = require('crypto');
const store = require('../main/store');
const collection = require('../privacy/collectionSession');
const { redactText } = require('../privacy/redact');
const { requestUrl } = require('../api/localRequest');
const clients = require('./clients');

let server = null;
let getConfig = () => ({});
let hooks = {};
const PROTOCOL = '2025-03-26';

const TOOLS = [
  { name: 'search', description: '全文检索活动、笔记、OCR 与文件摘录。可按类型、应用、时间范围过滤。',
    inputSchema: { type: 'object', properties: { query: { type: 'string' }, type: { type: 'string' }, app: { type: 'string' }, from: { type: 'string', description: 'ISO 日期' }, to: { type: 'string' }, limit: { type: 'number' } }, required: ['query'] } },
  { name: 'get_timeline', description: '获取某天（或最近 24 小时）的活动时间线。',
    inputSchema: { type: 'object', properties: { day: { type: 'string', description: 'YYYY-MM-DD' }, type: { type: 'string' }, limit: { type: 'number' } } } },
  { name: 'get_wiki_page', description: '读取 Wiki 页面（时间卷/实体页），按 slug 或标题。',
    inputSchema: { type: 'object', properties: { slug: { type: 'string' }, title: { type: 'string' } } } },
  { name: 'list_wiki_pages', description: '列出 Wiki 页面目录。',
    inputSchema: { type: 'object', properties: { kind: { type: 'string' } } } },
  { name: 'get_memories', description: '获取已审核通过的记忆（事实/偏好/决策/待办）。',
    inputSchema: { type: 'object', properties: { kind: { type: 'string' } } } },
  { name: 'get_rollups', description: '获取小时/日/周/月汇总卷。',
    inputSchema: { type: 'object', properties: { level: { type: 'string', enum: ['hour', 'day', 'week', 'month'] } } } },
  { name: 'get_analytics', description: '生产力分析：专注会话、上下文切换、深度工作分、应用/项目时间分配。',
    inputSchema: { type: 'object', properties: { day: { type: 'string' }, range: { type: 'string', enum: ['day', 'week'] } } } },
  { name: 'add_note', description: '写入一条速记（Markdown），立即可被检索。',
    inputSchema: { type: 'object', properties: { title: { type: 'string' }, content: { type: 'string' }, tags: { type: 'array', items: { type: 'string' } } }, required: ['content'] } }
  ,
  { name: 'get_profile', description: '获取"关于我"的档案：偏好/习惯/技能/关系/个人事实/决策，以及开放中的承诺。不含私密记忆。',
    inputSchema: { type: 'object', properties: { budget: { type: 'number', description: 'token 预算，默认 1200' } } } },
  { name: 'recall', description: '按问题召回相关记忆、情景与承诺，遵守 token 预算（档案 ≤40%）。',
    inputSchema: { type: 'object', properties: { query: { type: 'string' }, budget: { type: 'number' }, include_history: { type: 'boolean' } }, required: ['query'] } },
  { name: 'get_episodes', description: '获取情景片段（≥15 分钟的活动块），可按日期与关键词过滤。',
    inputSchema: { type: 'object', properties: { day: { type: 'string' }, query: { type: 'string' }, limit: { type: 'number' } } } },
  { name: 'remember', description: '请知迹记住一件关于用户的事。写入后进入「待处理」由用户审核。',
    inputSchema: { type: 'object', properties: { text: { type: 'string' }, type: { type: 'string', enum: ['preference', 'habit', 'skill', 'relationship', 'fact_self', 'decision'] }, scope: { type: 'string', enum: ['normal', 'private'] } }, required: ['text'] } },
  { name: 'get_calendar', description: '读取日程、当前时间版本和出处。项目客户端只读取已分享的计划轨。',
    inputSchema: { type: 'object', properties: { from: { type: 'string', description: 'YYYY-MM-DD' }, days: { type: 'number' }, include_proposed: { type: 'boolean' }, include_history: { type: 'boolean' } } } },
  { name: 'propose_calendar_change', description: '根据 get_calendar 返回的日程引用提出改期，由用户在待处理确认。仅支持单次、非全天会议。',
    inputSchema: { type: 'object', properties: { id: { type: 'string' }, reference: { type: 'string' }, start: { type: 'string', description: '带时区的 ISO 8601 时间' } }, required: ['id', 'reference', 'start'] } },
  { name: 'add_calendar_item', description: '新增日程建议（进入待处理，需用户确认）。time 支持中文时间表达，如"明天下午3点"。',
    inputSchema: { type: 'object', properties: { title: { type: 'string' }, time: { type: 'string' }, kind: { type: 'string', enum: ['meeting', 'todo', 'deadline', 'reminder'] } }, required: ['title'] } },
  { name: 'complete_calendar_item', description: '把日程/待办标记为完成。',
    inputSchema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] } },
  { name: 'forget_subject', description: '请求遗忘某个人/项目/关键词（需在应用内确认后执行，MCP 只能发起请求）。',
    inputSchema: { type: 'object', properties: { subject: { type: 'string' } }, required: ['subject'] } }
];

const fullAccess = { fullAccess: true };
function availableTools(client) {
  if (client.fullAccess) return TOOLS;
  return TOOLS.filter(t => t.name === 'get_calendar' || (client.propose && t.name === 'propose_calendar_change'));
}
const referenceFor = e => `${e.id}@${e.schedule_version}`;
const isoDate = ts => ts == null ? null : new Date(ts).toISOString();

function text(obj) {
  return { content: [{ type: 'text', text: typeof obj === 'string' ? obj : JSON.stringify(obj, null, 2) }] };
}
function dayRange(day) {
  if (!day) return [Date.now() - 86400000, Date.now()];
  const a = new Date(day + 'T00:00:00').getTime();
  return [a, a + 86400000];
}

async function callTool(name, args = {}, client = fullAccess) {
  if (!getConfig().api?.enabled || !collection.begin(getConfig).active()) {
    return { isError: true, ...text('采集已暂停或未授权') };
  }
  if (!availableTools(client).some(tool => tool.name === name)) return { isError: true, ...text('客户端未获此工具的授权') };
  const pro = require('../pro');
  pro.audit('mcp', 'call', TOOLS.find(t => t.name === name)?.name || 'unknown');
  const allowed = (content, title) => !!pro.applyPolicy({ type: 'note', app_name: 'MCP', content, window_title: title })?.content;
  const blocked = () => ({ isError: true, ...text('内容未通过隐私规则') });
  switch (name) {
    case 'search': {
      const q = String(args.query || args.q || '').trim();
      let rows = store.searchFts(q, Math.min(200, args.limit || 50));
      const ids = rows.map(r => r.id).filter(Boolean);
      const full = ids.length ? store.all(`SELECT id,type,app_name,window_title,url,file_path,started_at,substr(content,1,300) content FROM activities WHERE id IN (${ids.map(() => '?').join(',')})`, ids) : [];
      let out = full.length ? full : rows;
      if (args.type) out = out.filter(r => r.type === args.type);
      if (args.app) out = out.filter(r => String(r.app_name || r.app || '').toLowerCase().includes(String(args.app).toLowerCase()));
      if (args.from) out = out.filter(r => !r.started_at || r.started_at >= new Date(args.from).getTime());
      if (args.to) out = out.filter(r => !r.started_at || r.started_at <= new Date(args.to).getTime() + 86399999);
      return text({ query: q, count: out.length, results: out });
    }
    case 'get_timeline': {
      const [from, to] = dayRange(args.day);
      return text(store.searchActivities({ from, to, type: args.type, limit: Math.min(500, args.limit || 200) }));
    }
    case 'get_wiki_page': {
      const key = args.slug || args.title;
      const page = store.get(`SELECT kind,slug,title,body_md,updated_at FROM wiki_pages WHERE slug=? OR title=? LIMIT 1`, [key, key]);
      return page ? text(page) : { isError: true, ...text('未找到页面: ' + key) };
    }
    case 'list_wiki_pages':
      return text(store.listWiki(args.kind).map(p => ({ kind: p.kind, slug: p.slug, title: p.title, updated_at: p.updated_at })));
    case 'get_memories':
      require('../core/schema').migrate();
      return text(store.listMemories(args.kind, { excludePrivate: true }).map(m => ({ kind: m.kind, text: m.text, confidence: m.confidence, updated_at: m.updated_at })));
    case 'get_rollups':
      return text(store.getRollups(args.level || 'day').slice(0, 30));
    case 'get_analytics': {
      if (args.range === 'week') return text(pro.weeklyReview(args.day ? new Date(args.day).getTime() : Date.now()));
      const [from, to] = args.day ? dayRange(args.day) : (() => { const d = new Date(); d.setHours(0, 0, 0, 0); return [d.getTime(), d.getTime() + 86400000]; })();
      return text(pro.analytics(from, to));
    }
    case 'add_note': {
      const content = String(args.content || '').trim();
      if (!content) return { isError: true, ...text('content 不能为空') };
      const title = String(args.title || content.slice(0, 40));
      const tags = Array.isArray(args.tags) ? args.tags.filter(t => typeof t === 'string') : [];
      if (!allowed(content, title) || (args.title && !allowed(title, title)) ||
          tags.some(tag => tag && !allowed(tag, title))) return blocked();
      const now = Date.now();
      const row = { type: 'note', started_at: now, ended_at: now, app_name: 'MCP', window_title: redactText(title), content, meta: { source: 'mcp', tags: tags.map(tag => redactText(tag)) } };
      const id = store.insertActivity(row);
      if (id) store.persist();
      return text({ ok: !!id, id });
    }
    case 'get_profile': { require('../core/schema').migrate(); return text(require('../memory').getProfile({ budget: args.budget || 1200, scope: 'mcp' })); }
    case 'recall': { require('../core/schema').migrate(); return text(require('../memory').recall(String(args.query || ''), { budget: args.budget || 2000, scope: 'mcp', includeHistory: !!args.include_history })); }
    case 'get_episodes': {
      require('../core/schema').migrate();
      const [from, to] = args.day ? dayRange(args.day) : [Date.now() - 7 * 86400000, Date.now()];
      return text(require('../calendar/blocks').getEpisodes({ from, to, q: args.query, limit: Math.min(100, args.limit || 30) }));
    }
    case 'remember': {
      const content = String(args.text || '').trim();
      if (!allowed(content)) return blocked();
      const types = TOOLS.find(t => t.name === name).inputSchema.properties.type.enum;
      require('../core/schema').migrate();
      const r = require('../memory').remember(redactText(content), { type: types.includes(args.type) ? args.type : undefined, scope: args.scope });
      return text({ ...r, note: r.op === 'SKIP' ? '未写入：' + r.reason : '已提交，等待用户在「待处理」中审核' });
    }
    case 'get_calendar': {
      require('../core/schema').migrate();
      const cal = require('../calendar');
      const from = args.from ? new Date(args.from + 'T00:00:00+08:00').getTime() : Date.now() - 3600000;
      if (!Number.isFinite(from)) return { isError: true, ...text('from 须为 YYYY-MM-DD') };
      const to = from + Math.max(1, Math.min(62, Number(args.days) || 7)) * 86400000;
      const includeProposed = client.fullAccess && !!args.include_proposed;
      const range = client.fullAccess
        ? cal.listRange(from, to, { includeProposed })
        : { plan: cal.planRange(from, to, { includeProposed: false, project: client.project }), actual: [] };
      const plan = cal.subscriptionEvents(range.plan, getConfig()).map(e => {
        const source = cal.scheduleSource(e);
        const out = { id: e.id, kind: e.kind_label, title: e.title, start: isoDate(e.start_at), end: isoDate(e.end_at),
          status: e.status, version: e.schedule_version, reference: referenceFor(e), origin: source.origin,
          confirmed_by_user: source.confirmedByUser,
          evidence: source.evidence.slice(0, 5).map(s => client.fullAccess
            ? { id: s.id, observed_at: isoDate(s.ts), app: s.app_name, activity: s.started_at && s.event_id ? 'mt://event/' + s.event_id : null }
            : { id: s.id, observed_at: isoDate(s.ts) }) };
        if (args.include_history) out.history = cal.scheduleHistory(e.id).filter(v => v.previous_start_at != null).map(v => ({
          version: v.schedule_version, status: 'superseded', start: isoDate(v.previous_start_at), end: isoDate(v.previous_end_at)
        }));
        return out;
      });
      return text({ plan, actual: range.actual.slice(0, 80).map(b => ({ title: b.title, minutes: b.minutes, start: isoDate(b.start) })) });
    }
    case 'propose_calendar_change': {
      require('../core/schema').migrate();
      const cal = require('../calendar');
      const event = typeof args.id === 'string' && cal.row(args.id);
      const start = typeof args.start === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d(?:\.\d{1,3})?)?(?:Z|[+-]\d\d:\d\d)$/.test(args.start) ? Date.parse(args.start) : NaN;
      if (!event || event.kind !== 'meeting' || event.status !== 'confirmed' || event.change_of || event.rrule ||
          event.all_day || !Number.isFinite(event.start_at) || !Number.isFinite(start) || start === event.start_at ||
          (!client.fullAccess && event.project_id !== client.project) || args.reference !== referenceFor(event) ||
          !cal.subscriptionEvents([event], getConfig()).length) {
        return { isError: true, ...text('改期需要可访问的当前会议版本和带时区的新时间') };
      }
      if (!allowed(event.title, event.title)) return blocked();
      const end = event.end_at == null ? null : start + (event.end_at - event.start_at);
      if (end != null && !Number.isFinite(new Date(end).getTime())) return { isError: true, ...text('会议结束时间无效') };
      const existing = store.get(`SELECT id,status FROM calendar_events WHERE created_by='mcp' AND status IN ('proposed','dismissed')
        AND change_of=? AND schedule_version=? AND start_at=? AND project_id IS ?`, [event.id, event.schedule_version, start, event.project_id]);
      if (existing?.status === 'dismissed') return { isError: true, ...text('该版本的同一改期建议已被忽略') };
      const proposal = existing ? { id: existing.id, status: 'proposed' } : cal.proposeChange(event, {
        start_at: start, end_at: end, project_id: event.project_id, notes: 'MCP 改期建议，待用户确认'
      }, { by: 'mcp' });
      return text(proposal);
    }
    case 'add_calendar_item': {
      const title = String(args.title || '').trim();
      const time = String(args.time || '');
      if (!allowed(title, title) || (time && !allowed(time, title))) return blocked();
      const kinds = TOOLS.find(t => t.name === name).inputSchema.properties.kind.enum;
      require('../core/schema').migrate();
      const t = time ? require('../calendar/zhtime').parse(time, Date.now())[0] : null;
      const id = require('../calendar').create({ kind: kinds.includes(args.kind) ? args.kind : 'todo', title: redactText(title).slice(0, 80), start_at: t?.start ?? null, end_at: t?.end ?? null, status: 'proposed', notes: '来自 MCP' }, { by: 'mcp' });
      return text({ id, status: 'proposed', start: t ? new Date(t.start).toISOString() : null, note: '已加入「待处理」，用户确认后生效' });
    }
    case 'complete_calendar_item': { require('../core/schema').migrate(); return text({ ok: require('../calendar').complete(String(args.id)) }); }
    case 'forget_subject': {
      const subject = String(args.subject || '').trim();
      if (!allowed(subject)) return blocked();
      require('../core/schema').migrate();
      const id = require('crypto').randomUUID();
      store.run(`INSERT INTO merge_suggestions (id,a,b,score,reason,status,created_at) VALUES (?,?,?,?,?,?,?)`, [id, 'forget', redactText(subject), 1, '遗忘请求（来自 MCP）', 'forget_request', Date.now()]);
      return text({ requested: true, note: '遗忘需要用户在应用内确认' });
    }
    default:
      return { isError: true, ...text('未知工具: ' + name) };
  }
}

async function handleRpc(msg, client = fullAccess) {
  const { id, method, params } = msg || {};
  const ok = (result) => ({ jsonrpc: '2.0', id, result });
  const err = (code, message) => ({ jsonrpc: '2.0', id, error: { code, message } });
  if (!msg || msg.jsonrpc !== '2.0' || !method) return err(-32600, 'Invalid Request');
  if (method === 'initialize') {
    return ok({ protocolVersion: PROTOCOL, capabilities: { tools: { listChanged: false } }, serverInfo: { name: 'mindtrace', version: hooks.version || '2.2.0' }, instructions: client.fullAccess ? '知迹 MindTrace：个人桌面活动知识库。先用 search / get_timeline 检索，再用 get_wiki_page 读汇总。' : '知迹 MindTrace：使用 get_calendar 读取已分享的项目日程。' });
  }
  if (method === 'notifications/initialized') return null;
  if (method === 'ping') return ok({});
  if (method === 'tools/list') return ok({ tools: availableTools(client) });
  if (method === 'tools/call') {
    const name = params?.name;
    if (!availableTools(client).some(t => t.name === name)) return err(-32602, 'Tool unavailable');
    try { return ok(await callTool(name, params.arguments || {}, client)); }
    catch (e) { return ok({ isError: true, ...text(e.message) }); }
  }
  return err(-32601, 'Method not found: ' + method);
}

function send(res, code, obj, extra = {}) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...extra });
  res.end(obj == null ? '' : JSON.stringify(obj));
}

function start(opts = {}) {
  getConfig = opts.getConfig || getConfig;
  hooks = opts.hooks || hooks;
  stop();
  const cfg = getConfig();
  if (!cfg.api?.enabled || !cfg.api.token) return;
  const port = (cfg.api?.port || 17321) + 1;
  server = http.createServer(async (req, res) => {
    const url = requestUrl(req, port);
    if (!url) return send(res, 403, { error: 'local clients only' });
    const auth = () => clients.authenticate(req.headers.authorization, getConfig());
    let client = auth();
    if (!client) return send(res, 401, { error: 'unauthorized' });
    const session = collection.begin(getConfig);
    const active = () => getConfig().api?.enabled && session.active();
    const inactive = () => send(res, 403, { error: 'collection inactive' });
    if (!active()) return inactive();
    try {
      let body = null;
      if (req.method === 'POST') {
        const chunks = [];
        for await (const c of req) chunks.push(c);
        if (!(client = auth())) return send(res, 401, { error: 'unauthorized' });
        if (!active()) return inactive();
        const raw = Buffer.concat(chunks).toString('utf8');
        try { body = raw ? JSON.parse(raw) : {}; } catch { return send(res, 400, { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }); }
      }
      if (url.pathname === '/mcp' && req.method === 'POST') {
        const sessionId = req.headers['mcp-session-id'] || crypto.randomUUID();
        if (Array.isArray(body)) {
          const out = (await Promise.all(body.map(msg => handleRpc(msg, client)))).filter(Boolean);
          return send(res, 200, out, { 'Mcp-Session-Id': sessionId });
        }
        const out = await handleRpc(body, client);
        if (!out) return send(res, 202, null, { 'Mcp-Session-Id': sessionId });
        return send(res, 200, out, { 'Mcp-Session-Id': sessionId });
      }
      if (url.pathname === '/mcp/tools' && req.method === 'GET') return send(res, 200, { tools: availableTools(client) });
      if (url.pathname === '/mcp/call' && req.method === 'POST') {
        return send(res, 200, await callTool(body.tool || body.name, body.arguments || body.args || {}, client));
      }
      return send(res, 404, { error: 'not found' });
    } catch (e) {
      return send(res, 500, { error: e.message });
    }
  });
  server.on('error', e => console.error('MCP server', e.message));
  server.listen(port, '127.0.0.1');
}

function stop() { if (server) { try { server.close(); } catch (_) {} server = null; } }

module.exports = { start, stop, handleRpc, callTool, TOOLS };
