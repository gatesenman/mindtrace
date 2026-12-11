const { createHash, timingSafeEqual } = require('crypto');

function secretMatches(supplied, token) {
  if (typeof token !== 'string' || !token || typeof supplied !== 'string') return false;
  const digest = value => createHash('sha256').update(value).digest();
  return timingSafeEqual(digest(supplied), digest(token));
}

function tokenMatches(header, token) {
  return typeof header === 'string' && secretMatches(header.startsWith('Bearer ') ? header.slice(7) : header, token);
}

function requestUrl(req, port) {
  const host = req.headers.host;
  const suffix = Number(port) === 80 ? '' : `:${port}`;
  if (host !== `127.0.0.1${suffix}` && host !== `localhost${suffix}` &&
      host !== `127.0.0.1:${port}` && host !== `localhost:${port}`) return null;
  if (req.headers.origin !== undefined || !req.url?.startsWith('/')) return null;
  const base = `http://${host}`;
  try {
    const url = new URL(req.url, base);
    return url.origin === new URL(base).origin ? url : null;
  } catch (_) { return null; }
}

module.exports = { secretMatches, tokenMatches, requestUrl };
