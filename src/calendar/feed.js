const { randomBytes } = require('crypto');

function settings(cfg) {
  const url = `http://127.0.0.1:${cfg.api?.port || 17321}/calendar/feed.ics`;
  const token = cfg.calendar?.feedLinkEnabled === true && cfg.calendar.feedLinkToken;
  return { url, link: token ? `${url}?token=${encodeURIComponent(token)}` : null, linkEnabled: !!token, apiEnabled: !!cfg.api?.enabled };
}

function configureLink(cfg, enabled, rotate = false) {
  const calendar = { ...cfg.calendar, feedLinkEnabled: enabled === true };
  if (!calendar.feedLinkEnabled) delete calendar.feedLinkToken;
  else if (rotate || !calendar.feedLinkToken) calendar.feedLinkToken = 'mtcal_' + randomBytes(24).toString('hex');
  return { ...cfg, calendar };
}

module.exports = { settings, configureLink };
