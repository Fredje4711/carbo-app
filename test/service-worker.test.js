import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
const source = readFileSync(new URL('../service-worker.js', import.meta.url), 'utf8');
function worker(fetchPage = async () => new Response('server error', { status: 503 })) {
  const events = {}; const deleted = []; const saved = []; let skipped = false;
  const fallback = new Response('offline app');
  vm.runInNewContext(source, {
    URL, Response, AbortController, setTimeout, clearTimeout,
    self: { registration: { scope: 'https://example.com/' }, location: { origin: 'https://example.com' }, clients: { claim: async () => {} }, skipWaiting: () => { skipped = true; }, addEventListener: (type, action) => { events[type] = action; } },
    caches: { keys: async () => ['carbo-app-v7', source.match(/carbo-app-v\d+/)[0], 'other-app'], delete: async key => { deleted.push(key); }, match: async () => fallback, open: async () => ({ addAll: async () => {}, match: async () => fallback, put: async (...args) => saved.push(args) }) },
    fetch: fetchPage,
  });
  return { events, deleted, saved, skipped: () => skipped };
}
test('een nieuwe online pagina vervangt de offline versie niet vóór activatie', async () => {
  const w = worker(async () => new Response('new release'));
  let pending;
  w.events.fetch({ request: { method: 'GET', mode: 'navigate', url: 'https://example.com/' }, respondWith: value => { pending = value; } });
  assert.equal(await (await pending).text(), 'new release');
  assert.equal(w.saved.length, 0);
});
test('updates wachten op gebruiker en verwijderen alleen eigen oude caches', async () => {
  const w = worker(); let pending;
  w.events.install({ waitUntil: value => { pending = value; } }); await pending; assert.equal(w.skipped(), false);
  w.events.message({ data: { type: 'SKIP_WAITING' } }); assert.equal(w.skipped(), true);
  w.events.activate({ waitUntil: value => { pending = value; } }); await pending;
  assert.deepEqual(w.deleted, ['carbo-app-v7']);
});
test('serviceworker raakt analyse en audioverzoeken niet aan', () => {
  const w = worker();
  for (const request of [{ method: 'POST', url: 'https://example.com/api/proxy' }, { method: 'GET', url: 'https://example.com/api/whisper' }]) w.events.fetch({ request, respondWith: () => assert.fail('API request intercepted') });
});
test('serverfout overschrijft de werkende offline startpagina niet', async () => {
  const w = worker(); let pending;
  w.events.fetch({ request: { method: 'GET', mode: 'navigate', url: 'https://example.com/' }, respondWith: value => { pending = value; } });
  assert.equal(await (await pending).text(), 'offline app'); assert.equal(w.saved.length, 0);
});
test('offline handleiding gebruikt de eigen pagina op beide app-paden', async () => {
  for (const prefix of ['', 'carbo-app/']) {
    const scope = 'https://example.com/' + prefix;
    const events = {};
    vm.runInNewContext(source, {
      URL, Response, AbortController, setTimeout, clearTimeout,
      self: { registration: { scope }, location: new URL(scope), addEventListener(type, fn) { events[type] = fn; } },
      fetch: async () => { throw Error('offline'); },
      caches: { open: async () => ({ match: async path => path }) },
    });
    for (const path of ['handleiding/', 'handleiding/index.html', 'handleiding/index.html#scanner']) {
      let pending;
      events.fetch({ request: { url: scope + path, method: 'GET', mode: 'navigate' }, respondWith(value) { pending = value; } });
      assert.equal(await pending, scope + 'handleiding/index.html');
    }
  }
});
