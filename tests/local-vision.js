const assert = require('node:assert/strict');
const { setImmediate: nextTick } = require('node:timers/promises');
const vision = require('../src/ai/localVision');

async function run() {
  const original = globalThis.fetch;
  const image = Buffer.from('synthetic image');
  const progress = [];
  let installed = false;
  let cloud = false;
  let online = true;
  let inferences = 0;
  let slow = false;
  let incomplete = false;
  let tagsPending = false;
  const json = data => new Response(JSON.stringify(data));
  globalThis.fetch = async (url, opts) => {
    const parsed = new URL(url);
    assert.equal(parsed.origin, 'http://127.0.0.1:11434');
    assert.equal(opts.redirect, 'error');
    opts.signal.throwIfAborted();
    if (!online) throw new Error('offline');
    if (parsed.pathname === '/api/tags') {
      assert.equal(opts.method, 'GET');
      if (tagsPending) { tagsPending = false; return json({ models: [] }); }
      return json({ models: installed ? [{ model: vision.MODEL, size: 123, remote_host: cloud ? 'https://example.invalid' : undefined }] : [] });
    }
    const body = JSON.parse(opts.body);
    assert.equal(body.model, vision.MODEL);
    assert.equal(opts.method, 'POST');
    if (parsed.pathname === '/api/pull') {
      assert.deepEqual(body, { model: vision.MODEL, stream: true, insecure: false });
      installed = !incomplete;
      tagsPending = installed;
      const enc = new TextEncoder();
      return new Response(new ReadableStream({ start(stream) {
        stream.enqueue(enc.encode('{"status":"pull'));
        stream.enqueue(enc.encode('ing digest","completed":4,"total":8}\n'));
        if (!incomplete) stream.enqueue(enc.encode('{"status":"success"}'));
        stream.close();
      } }));
    }
    assert.equal(parsed.pathname, '/api/chat');
    inferences++;
    assert.equal(body.stream, false);
    assert.deepEqual(body.messages[0].images, [image.toString('base64')]);
    if (slow) await new Promise((resolve, reject) => opts.signal.addEventListener('abort', () => reject(opts.signal.reason), { once: true }));
    return json({ done: true, message: { content: '红色' } });
  };

  try {
    online = false;
    assert.deepEqual(await vision.status(), { running: false, installed: false });
    online = true;
    await assert.rejects(vision.describe(image), /未安装/);
    assert.equal(inferences, 0);
    incomplete = true;
    await assert.rejects(vision.pull(), /未完成/);
    incomplete = false;
    await vision.pull({ onProgress: p => progress.push(p) });
    assert.deepEqual(progress, [{ phase: 'download', percent: 50 }, { phase: 'done', percent: null }]);
    cloud = true;
    await assert.rejects(vision.describe(image), /未安装/);
    assert.equal(inferences, 0);
    cloud = false;
    assert.equal(await vision.describe(image, { test: true }), '红色');
    slow = true;
    const ctl = new AbortController();
    const pending = vision.describe(image, { signal: ctl.signal });
    const rejected = assert.rejects(pending, { name: 'AbortError' });
    await nextTick();
    ctl.abort();
    await rejected;
    console.log('PASS loopback-only local vision, missing/cloud-tagged models, download progress and cancellation');
  } finally { globalThis.fetch = original; }
}

run().catch(e => { console.error(e); process.exitCode = 1; });
