let controller = new AbortController();

function begin(getConfig, source) {
  const { signal } = controller;
  return {
    signal,
    active() {
      if (signal.aborted) return false;
      const cfg = getConfig();
      return !!(cfg?.authorized && !cfg.privacy?.paused && (!source || cfg.collectors?.[source]));
    },
  };
}

function invalidate() {
  const previous = controller;
  controller = new AbortController();
  previous.abort();
}

module.exports = { begin, invalidate };
