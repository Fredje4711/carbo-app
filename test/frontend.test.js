import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { webcrypto } from 'node:crypto';
import { normalizeAnalysis, formatGrams } from '../lib/analysis.js';
import { validMealImage, addHistory } from '../lib/local-data.js';
import { CREDIT_KEY, FEEDBACK_CODE, parseCredits, creditValue } from '../lib/credits.js';
import { meal, noMeal } from './fixtures.js';

const source = readFileSync(new URL('../script.js', import.meta.url), 'utf8').replace(/^import .*;\r?\n/gm, '').replace('refreshCredits(); syncUI(); setupInstallation(); initializeStorage();', '');
class Element {
  setAttribute(name, value) { this[name] = value; }
  constructor() { this.value = ''; this.hidden = false; this.disabled = false; this.dataset = {}; this.children = []; this.events = {}; this.classList = { toggle() {} }; }
  addEventListener(type, action) { (this.events[type] ??= []).push(action); }
  async emit(type, event = {}) { await Promise.all((this.events[type] || []).map(action => action({ preventDefault() {}, ...event }))); }
  appendChild(child) { this.children.push(child); }
  replaceChildren() { this.children = []; }
  focus() {} scrollIntoView() {} removeAttribute(name) { delete this[name]; }
  showModal() { this.open = true; } close() { this.open = false; }
}
function deferred() { let resolve; const promise = new Promise(done => { resolve = done; }); return { resolve, promise }; }
function harness(options = {}) {
  const elements = new Map();
  const get = id => { if (!elements.has(id)) elements.set(id, new Element()); return elements.get(id); };
  const stored = new Map(); const local = new Map();
  const document = new Element(); document.getElementById = get; document.body = new Element();
  document.createElement = tag => tag === 'canvas' ? { getContext: () => ({ fillRect() {}, drawImage() {} }), toDataURL: () => 'data:image/jpeg;base64,dGVzdA==' } : new Element();
  const window = new Element();
  const stream = { stopped: false, getTracks() { return [{ stop: () => { stream.stopped = true; } }]; } };
  class Recorder extends Element {
    static isTypeSupported() { return true; }
    constructor() { super(); this.state = 'inactive'; this.mimeType = 'audio/webm'; }
    start() { this.state = 'recording'; }
    stop() { this.state = 'inactive'; this.emit('dataavailable', { data: new Blob(['audio']) }); this.emit('stop'); }
  }
  const context = vm.createContext({
    console, document, window, navigator: { onLine: true, mediaDevices: { getUserMedia: async () => stream } },
    location: { hostname: 'localhost' }, matchMedia: () => ({ matches: false, addEventListener() {} }),
    localStorage: { getItem: key => stored.get(key) ?? null, setItem: (key, value) => stored.set(key, value) },
    createLocalData: () => ({ get: async key => local.get(key), put: async (key, value) => local.set(key, value), delete: async key => local.delete(key), clear: async () => local.clear() }),
    normalizeAnalysis, formatGrams, validMealImage, addHistory, CREDIT_KEY, FEEDBACK_CODE, parseCredits, creditValue,
    setTimeout, clearTimeout, setInterval, clearInterval, AbortController, AbortSignal, Blob, FormData, URL, crypto: webcrypto, MediaRecorder: Recorder,
    fetch: async () => ({ ok: true, json: async () => ({ analysis: structuredClone(meal) }) }),
    createImageBitmap: async () => ({ width: 100, height: 100, close() {} }),
    ...options,
  });
  vm.runInContext(source + '\nthis.app = { state, analyze, resetApp, selectImage, toggleRecording, cancelWork, finishRecording, initializeStorage, clearSavedData, syncUI, refreshCredits, requestJson, setupInstallation, setWorker(worker) { waitingWorker = worker; } };', context);
  context.app.state.mode = 'idle'; context.app.refreshCredits(); context.app.syncUI();
  return { app: context.app, context, get, stored, local, stream };
}
const flush = () => new Promise(resolve => setImmediate(resolve));

test('extra invoer blijft behouden, portie opent het vak en nieuwe maaltijd ruimt op', async () => {
  const { app, get } = harness();
  app.resetApp();
  assert.ok(get('resetBtn').hidden && get('charCount').hidden && get('extraFields').hidden);
  await get('extraToggle').emit('click');
  assert.equal(get('extraToggle')['aria-expanded'], 'true');
  get('description').value = '200 g';
  await get('description').emit('input');
  assert.equal(get('charCount').textContent, '5/800');
  assert.ok(!get('charCount').hidden && !get('resetBtn').hidden);
  await get('extraToggle').emit('click');
  assert.ok(get('extraFields').hidden);
  app.state.image = 'data:image/jpeg;base64,dGVzdA==';
  await app.analyze();
  assert.equal(get('doseWarning').hidden, false);
  await get('correctPortionBtn').emit('click');
  assert.equal(get('extraFields').hidden, false);
  assert.equal(get('description').value, '200 g');
  await get('newMealBtn').emit('click');
  assert.ok(get('doseWarning').hidden && get('extraFields').hidden && get('resetBtn').hidden);
});

test('wissen tijdens opname stuurt geen audio op en voegt geen tekst toe', async () => {
  let requests = 0;
  const { app, stream, get } = harness({ fetch: async () => { requests++; throw new Error('Unexpected request'); } });
  await app.toggleRecording(); assert.equal(app.state.mode, 'recording');
  app.resetApp(); await flush();
  assert.equal(requests, 0); assert.equal(stream.stopped, true); assert.equal(get('description').value, '');
});
test('late microfoontoestemming na wissen sluit de microfoon direct', async () => {
  const permission = deferred();
  const { app, context, stream } = harness();
  context.navigator.mediaDevices.getUserMedia = () => permission.promise;
  const pending = app.toggleRecording(); app.resetApp(); permission.resolve(stream); await pending;
  assert.equal(stream.stopped, true); assert.equal(app.state.mode, 'idle');
});
test('analyse is geblokkeerd tijdens opnemen en tekstomzetting', async () => {
  const { app, get } = harness(); app.state.image = 'data:image/jpeg;base64,dGVzdA==';
  await app.toggleRecording(); assert.equal(get('analyzeButton').disabled, true);
  await app.analyze(); assert.equal(app.state.mode, 'recording'); app.cancelWork();
  app.state.mode = 'transcribing'; app.syncUI(); assert.equal(get('analyzeButton').disabled, true);
});
test('wissen tijdens tekstomzetting negeert het late antwoord', async () => {
  const response = deferred(); const { app, get } = harness({ fetch: () => response.promise });
  await app.toggleRecording(); await app.toggleRecording();
  assert.equal(app.state.mode, 'transcribing'); app.resetApp();
  response.resolve({ ok: true, json: async () => ({ text: 'oude beschrijving' }) }); await flush();
  assert.equal(get('description').value, ''); assert.equal(app.state.mode, 'idle');
});
test('geannuleerde analyse bewaart invoer, negeert laat resultaat en verbruikt geen scan', async () => {
  const response = deferred(); const { app, get } = harness({ fetch: () => response.promise });
  app.state.image = 'data:image/jpeg;base64,dGVzdA=='; get('description').value = 'pasta';
  const pending = app.analyze(); await flush(); app.cancelWork();
  response.resolve({ ok: true, json: async () => ({ analysis: meal }) }); await pending;
  assert.equal(app.state.credits, 50); assert.equal(app.state.analysis, null); assert.equal(get('description').value, 'pasta'); assert.ok(app.state.image);
});
test('niet-herkende maaltijd verbergt totalen en kost geen scan', async () => {
  const { app, get } = harness({ fetch: async () => ({ ok: true, json: async () => ({ analysis: noMeal }) }) });
  app.state.image = 'data:image/jpeg;base64,dGVzdA=='; await app.analyze();
  assert.equal(get('totalPanel').hidden, true); assert.equal(get('result-title').textContent, 'Geen bruikbare schatting'); assert.equal(app.state.credits, 50);
});
test('foutieve serveruitvoer laat invoer staan en biedt opnieuw proberen', async () => {
  const { app, get } = harness({ fetch: async () => ({ ok: true, json: async () => ({ analysis: { meal_detected: true } }) }) });
  app.state.image = 'data:image/jpeg;base64,dGVzdA=='; await app.analyze();
  assert.equal(app.state.retry, true); assert.equal(app.state.credits, 50); assert.ok(app.state.image); assert.equal(get('resultSection').hidden, true);
});
test('laatste fotokeuze wint ook wanneer de eerste foto later klaar is', async () => {
  const first = deferred(); let call = 0;
  const { app, context } = harness({ createImageBitmap: async () => ++call === 1 ? first.promise : { width: 100, height: 100, close() {} } });
  let pixels = 0;
  context.document.createElement = tag => tag === 'canvas' ? { getContext: () => ({ fillRect() {}, drawImage() {} }), toDataURL: () => `data:image/jpeg;base64,${++pixels}` } : new Element();
  const event = () => ({ target: { files: [{ size: 100, type: 'image/jpeg', name: 'foto.jpg' }], value: 'foto.jpg' } });
  const pending = app.selectImage(event()); await app.selectImage(event()); const latest = app.state.image;
  first.resolve({ width: 100, height: 100, close() {} }); await pending;
  assert.equal(app.state.image, latest); assert.equal(app.state.mode, 'idle');
});
test('wissen tijdens fotoverkleining herstelt de oude foto niet', async () => {
  const decoded = deferred(); const { app } = harness({ createImageBitmap: () => decoded.promise });
  const pending = app.selectImage({ target: { files: [{ size: 100, type: 'image/jpeg', name: 'foto.jpg' }] } });
  app.resetApp(); decoded.resolve({ width: 100, height: 100, close() {} }); await pending;
  assert.equal(app.state.image, null);
});
test('feedbackcode geeft blijvend onbeperkt en succesvolle scans verminderen dat niet', async () => {
  const { app, get, stored } = harness(); get('refillCode').value = FEEDBACK_CODE;
  await get('refillForm').emit('submit'); assert.equal(stored.get(CREDIT_KEY), 'unlimited');
  app.state.image = 'data:image/jpeg;base64,dGVzdA=='; await app.analyze();
  assert.equal(app.state.credits, Infinity); assert.equal(get('creditCount').textContent, 'Onbeperkt');
});
test('bewaren slaat alleen op verzoek de foto, beschrijving en analyse op', async () => {
  const { app, local, stored, get } = harness(); app.state.image = 'data:image/jpeg;base64,dGVzdA==';
  get('description').value = '100 g friet';
  await app.analyze(); await flush(); assert.equal(local.size, 0);
  await get('saveMealBtn').emit('click');
  const entry = local.get('history')[0];
  assert.equal(entry.image, app.state.image); assert.equal(entry.description, '100 g friet');
  assert.equal(entry.analysis.total.carbs_best_g, app.state.analysis.total.carbs_best_g);
  await get('saveMealBtn').emit('click'); assert.equal(local.get('history').length, 1);
  assert.equal(stored.get(CREDIT_KEY), '49');
  app.resetApp(); await flush(); await app.initializeStorage();
  assert.equal(app.state.history.length, 1);
  await get('historyList').children[0].emit('click');
  assert.equal(app.state.image, entry.image); assert.equal(get('description').value, entry.description);
  assert.equal(get('preview').src, entry.image); assert.equal(get('resultSection').hidden, false);
  assert.equal(stored.get(CREDIT_KEY), '49');
  await app.clearSavedData(); assert.equal(local.size, 0); assert.equal(app.state.history.length, 0);
});

test('mislukt bewaren behoudt de maaltijd en biedt opnieuw bewaren', async () => {
  const { app, get } = harness({ createLocalData: () => ({ put: async () => { throw new Error('Vol'); } }) });
  app.state.image = 'data:image/jpeg;base64,dGVzdA=='; await app.analyze();
  await get('saveMealBtn').emit('click');
  assert.ok(app.state.image); assert.ok(app.state.analysis); assert.equal(app.state.history.length, 0);
  assert.equal(get('saveMealBtn').disabled, false); assert.match(get('saveMealStatus').textContent, /niet gelukt/);
});

test('invoer, analyse en sluiten schrijven geen tijdelijke maaltijd', async () => {
 const { app, get, local, context } = harness(); app.state.image = 'data:image/jpeg;base64,dGVzdA==';
 get('description').value = '100 g friet'; await get('description').emit('input');
 await app.analyze(); await context.window.emit('pagehide'); await flush();
 assert.equal(local.size, 0);
});

test('een bewaarde maaltijd openen vraagt eerst bevestiging bij onbewaarde invoer', async () => {
  const { app, get } = harness(); app.state.image = 'data:image/jpeg;base64,dGVzdA==';
  await app.analyze(); await get('saveMealBtn').emit('click');
  get('description').value = 'nieuwe portie'; await get('description').emit('input');
  await get('historyList').children[0].emit('click');
  assert.equal(get('confirmDialog').open, true); assert.equal(get('confirmAccept').textContent, 'Openen');
  await get('confirmCancel').emit('click'); assert.equal(get('description').value, 'nieuwe portie');
});

test('een offline gsm start geen analyse en kan het resultaat nog wissen', async () => {
  let requests = 0; const { app, context, get } = harness({ fetch: async () => { requests++; } });
  app.state.image = 'data:image/jpeg;base64,dGVzdA=='; context.navigator.onLine = false;
  await app.analyze(); assert.equal(requests, 0); assert.equal(get('analyzeButton').disabled, true);
  app.state.analysis = noMeal; app.syncUI(); assert.equal(get('analyzeButton').disabled, true); assert.equal(get('newMealBtn').disabled, false);
});
test('een timeout breekt ook de browseraanvraag af', async () => {
  let timeoutAction;
  const { app } = harness({
    setTimeout: action => { timeoutAction = action; return 1; }, clearTimeout() {},
    fetch: (_url, options) => new Promise((_resolve, reject) => options.signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })))),
  });
  const controller = new AbortController(); const pending = app.requestJson('/api/whisper', {}, controller);
  timeoutAction(); await assert.rejects(pending, /duurde te lang/); assert.equal(controller.signal.aborted, true);
});
test('onbeperkt blijft deze sessie werken wanneer schrijven naar opslag faalt', async () => {
  const { app, get, context, stored } = harness(); stored.set(CREDIT_KEY, '5');
  context.localStorage.setItem = () => { throw new Error('Quota exceeded'); };
  get('refillCode').value = FEEDBACK_CODE; await get('refillForm').emit('submit');
  app.state.image = 'data:image/jpeg;base64,dGVzdA=='; await app.analyze();
  assert.equal(app.state.credits, Infinity); assert.equal(get('creditCount').textContent, 'Onbeperkt');
});
test('heranalyse stuurt dezelfde foto en aanvullende tekst, en behoudt het formulier', async () => {
  const requests = [];
  const { app, get } = harness({ fetch: async (_url, options) => { requests.push(JSON.parse(options.body)); return { ok: true, json: async () => ({ analysis: meal }) }; } });
  app.state.image = 'data:image/jpeg;base64,dGVzdA=='; await app.analyze();
  assert.equal(get('analyzeButton').textContent, 'Opnieuw analyseren');
  get('description').value = '150 g friet'; await get('description').emit('input');
  assert.equal(get('resultSection').hidden, false);
  assert.match(get('resultContext').textContent, /Vorige schatting/);
  await get('analyzeButton').emit('click');
  assert.equal(requests.length, 2); assert.equal(requests[1].image, requests[0].image);
  assert.equal(requests[1].description, '150 g friet'); assert.ok(app.state.image);
  assert.equal(get('description').value, '150 g friet'); assert.equal(app.state.credits, 48);
  assert.equal(get('resultContext').hidden, true);
});
test('oude hersteldata verdwijnen terwijl bewaarde maaltijden behouden blijven', async () => {
 const { app, stored, local, get } = harness(); stored.set('carbo_remember_meals', '1');
 local.set('draft', { version: 1, savedAt: Date.now(), image: 'data:image/jpeg;base64,dGVzdA==', description: 'tijdelijk' });
 local.set('history', [{ id: 'bewaard', source: 'live-v1', date: Date.now(), image: 'data:image/jpeg;base64,dGVzdA==', description: 'bewaren', analysis: meal }]);
 await app.initializeStorage(); assert.equal(local.has('draft'), false); assert.equal(app.state.history.length, 1);
 assert.equal(app.state.image, null); assert.equal(get('description').value, '');
});

test('een update wordt uitgesteld wanneer de huidige maaltijd niet kan worden opgeslagen', async () => {
  let posted = false;
  const { app, get } = harness({ createLocalData: () => ({ put: async () => { throw new Error('Full'); } }) });
  app.setupInstallation(); app.setWorker({ postMessage: () => { posted = true; } });
  app.state.image = 'data:image/jpeg;base64,dGVzdA==';
  await get('updateBtn').emit('click'); assert.equal(posted, false); assert.match(get('statusMessage').textContent, /Bewaar eerst/);
});

test('oude lokale demoresultaten worden niet als echte scans hersteld', async () => {
  const { app, stored, local } = harness(); stored.set('carbo_remember_meals', '1');
  local.set('history', [{ id: 'oude-demo', date: Date.now(), analysis: meal }]);
  local.set('draft', { version: 1, savedAt: Date.now(), image: 'data:image/jpeg;base64,dGVzdA==', description: '', analysis: meal });
  await app.initializeStorage();
  assert.equal(app.state.history.length, 0); assert.equal(app.state.image, null); assert.equal(local.has('draft'), false);
});

 test('uitlegvensters bewaren de invoer en starten geen scan of opname', async () => {
  let requests = 0;
  const { app, get } = harness({ fetch: async () => { requests++; } });
  app.state.image = 'data:image/jpeg;base64,dGVzdA=='; get('description').value = '100 g friet';
  for (const [id, title] of [['cameraHelpBtn', 'Maak foto'], ['fileHelpBtn', 'Kies foto'], ['recordHelpBtn', 'Spreek in'], ['portionHelpBtn', 'Portie verduidelijken'], ['descriptionHelpBtn', 'Extra informatie (optioneel)']]) {
    await get(id).emit('click');
    assert.equal(get('helpDialog').open, true); assert.equal(get('helpTitle').textContent, title);
    assert.ok(get('helpText').textContent.length > 20);
    await get('closeHelpBtn').emit('click'); assert.equal(get('helpDialog').open, false);
  }
  assert.equal(requests, 0); assert.equal(app.state.mode, 'idle'); assert.equal(app.state.recording, null);
  assert.equal(app.state.credits, 50); assert.ok(app.state.image); assert.equal(get('description').value, '100 g friet');
});

test('eigen toestel telt geen analyses, heranalyses of spraak mee', async () => {
  const { context, app, get } = harness();
  const actions = [];
  context.navigator.standalone = true;
  context.fetch = async (path,options) => {
    if (path === '/api/exclude') return { ok:true, json:async()=>({ok:true}) };
    actions.push(options.headers?.['X-Scanner-Action']);
    return {ok:true,json:async()=>({analysis:structuredClone(meal)})};
  };
  app.state.image = 'data:image/jpeg;base64,dGVzdA==';
  app.state.source = 'file';
  await app.analyze();
  context.location.hostname = 'carbo-app.vercel.app';
  await app.analyze();
  get('excludeCode').value = '1234567890123456';
  await get('excludeForm').emit('submit');
  assert.equal(get('excludeForm').hidden,true);
  await app.analyze();
  await app.requestJson('/api/whisper',{},new AbortController());
  assert.deepEqual(actions,[undefined,'again',undefined,undefined]);
});
