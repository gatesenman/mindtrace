const http = require('http');
const store = require('../main/store');
const summarizer = require('../ai/summarizer');
const collection = require('../privacy/collectionSession');
const { secretMatches, tokenMatches, requestUrl } = require('./localRequest');

let server = null;
let getConfig = () => ({});

function json(res, code, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(code, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', c => chunks.push(c));
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      if (!raw) return resolve({});
      try { resolve(JSON.parse(raw)); } catch (e) { reject(e); }
    });
  });
}

function start(opts = {}) {
  getConfig = opts.getConfig || getConfig;
  stop();
  const cfg = getConfig();
  if (!cfg.api?.enabled || !cfg.api.token) return;
  const port = cfg.api.port || 17321;

  server = http.createServer(async (req, res) => {
    const url = requestUrl(req, port);
    if (!url) return json(res, 403, { error: 'local clients only' });
    const cfgNow = getConfig();
    const feed = req.method === 'GET' && url.pathname === '/calendar/feed.ics';
    const token = feed ? cfgNow.calendar?.feedBearerToken : cfgNow.api?.token;
    const linkOk = feed && cfgNow.calendar?.feedLinkEnabled === true &&
      secretMatches(url.searchParams.get('token'), cfgNow.calendar.feedLinkToken);
    if (!linkOk && !tokenMatches(req.headers.authorization, token)) return json(res, 401, { error: 'unauthorized' });

    const session = collection.begin(getConfig);
    const active = () => getConfig().api?.enabled && session.active();
    const inactive = () => json(res, 403, { error: 'collection inactive' });
    if (!active()) return inactive();
    try {
      if (feed) {
        const ics = require('../calendar').exportIcs({ subscriptionConfig: cfgNow });
        res.writeHead(200, { 'Content-Type': 'text/calendar; charset=utf-8', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' });
        return res.end(ics);
      }
      if (req.method === 'GET' && url.pathname === '/health') {
        const pkg = require('../../package.json');
        return json(res, 200, { ok: true, name: 'MindTrace', version: pkg.version || '2.0.0' });
      }
      if (req.method === 'GET' && url.pathname === '/stats/today') {
        return json(res, 200, store.getTodayStats());
      }
      if (req.method === 'GET' && url.pathname === '/activities') {
        const q = url.searchParams.get('q') || undefined;
        const type = url.searchParams.get('type') || undefined;
        const limit = parseInt(url.searchParams.get('limit') || '50', 10);
        return json(res, 200, { items: store.searchActivities({ q, type, limit }) });
      }
      if (req.method === 'GET' && url.pathname === '/cards') {
        const kind = url.searchParams.get('kind');
        const items = kind
          ? store.all(`SELECT * FROM knowledge_cards WHERE kind=? ORDER BY updated_at DESC LIMIT 100`, [kind])
          : store.all(`SELECT * FROM knowledge_cards ORDER BY updated_at DESC LIMIT 100`);
        return json(res, 200, { items });
      }
      if (req.method === 'GET' && url.pathname === '/journals') {
        return json(res, 200, { items: store.all(`SELECT * FROM journals ORDER BY period_key DESC LIMIT 60`) });
      }
      if (req.method === 'POST' && url.pathname === '/ask') {
        const body = await readBody(req);
        if (!active()) return inactive();
        if (!body.question) return json(res, 400, { error: 'question required' });
        const result = await summarizer.askHistory(cfgNow, body.question, session);
        if (!active()) return inactive();
        if (typeof result === 'string') return json(res, 200, { answer: result, citations: [] });
        return json(res, 200, { answer: result.answer, citations: result.citations || [] });
      }
      if (req.method === 'GET' && url.pathname === '/topics') {
        return json(res, 200, { items: store.all(`SELECT * FROM topics ORDER BY updated_at DESC LIMIT 100`) });
      }
      if (req.method === 'GET' && url.pathname.startsWith('/journals/')) {
        const day = decodeURIComponent(url.pathname.slice('/journals/'.length));
        const item = store.get(`SELECT * FROM journals WHERE period_key=?`, [day]);
        return item ? json(res, 200, item) : json(res, 404, { error: 'not found' });
      }
      if (req.method === 'POST' && url.pathname === '/summarize') {
        const body = await readBody(req);
        if (!active()) return inactive();
        const journal = await summarizer.buildDailyJournal(cfgNow, body.day, session);
        if (!active()) return inactive();
        return json(res, 200, { ok: true, journal });
      }
      if (req.method === 'POST' && url.pathname === '/extract-cards') {
        const body = await readBody(req);
        if (!active()) return inactive();
        const ids = await summarizer.extractCardsFromRecent(cfgNow, body.hours || 12, session);
        if (!active()) return inactive();
        return json(res, 200, { ok: true, ids });
      }
      if (req.method === 'POST' && url.pathname === '/cluster-topics') {
        const ids = await summarizer.clusterTopics(cfgNow, session);
        if (!active()) return inactive();
        return json(res, 200, { ok: true, ids });
      }
      if (req.method === 'GET' && url.pathname === '/mcp/tools') {
        return json(res, 200, {
          tools: [
            { name: 'search_activities', description: '搜索桌面活动时间线' },
            { name: 'list_knowledge_cards', description: '列出知识卡片' },
            { name: 'ask_history', description: '基于个人历史问答' },
            { name: 'today_stats', description: '今日统计' }
          ]
        });
      }
      json(res, 404, { error: 'not found' });
    } catch (e) {
      if (!active()) return inactive();
      json(res, 500, { error: e.message });
    }
  });

  server.on('error', e => console.error('API server', e.message));
  server.listen(port, '127.0.0.1', () => {
    console.log(`MindTrace API http://127.0.0.1:${port}`);
  });
}

function stop() {
  if (server) {
    try { server.close(); } catch (_) {}
    server = null;
  }
}

module.exports = { start, stop };
