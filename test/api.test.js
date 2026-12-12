import test from "node:test";
import assert from "node:assert/strict";
import { extractResponseText, isTrustedVercelPreview } from "../lib/server.js";
import analysisHandler, { validateInput } from "../api/proxy.js";
import { meal, noMeal } from './fixtures.js';

const validImage = `data:image/jpeg;base64,${Buffer.from("test").toString("base64")}`;

test('onderscheidt een leeg tegoed van tijdelijke drukte zonder providergegevens te delen', async t => {
  const previous = process.env.OPENAI_API_KEY;
  process.env.OPENAI_API_KEY = 'test';
  t.after(() => {
    if (previous === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = previous;
  });
  const logs = t.mock.method(console, 'error', () => {});
  for (const [code,type,expected] of [['credit_balance_exhausted','insufficient_quota',503],[null,'insufficient_quota',503],['rate_limit_exceeded','requests',429]]) {
    const mock = t.mock.method(globalThis,'fetch',async () => Response.json({error:{code,type,message:'private-detail'}},{status:429}));
    const res = {setHeader(){},status(s){this.result=s;return this},json(body){this.body=body}};
    await analysisHandler({method:'POST',headers:{'content-type':'application/json'},socket:{remoteAddress:'192.0.2.90'},body:{image:validImage}},res);
    mock.mock.restore();
    assert.equal(res.result,expected);
    assert.equal(res.body.error.includes('tijdelijk druk'),expected===429);
    assert.doesNotMatch(JSON.stringify(res.body),/private-detail|quota|exhausted/);
  }
  assert.doesNotMatch(JSON.stringify(logs.mock.calls),/private-detail/);
});

test("validateInput accepteert de vaste scannerinvoer", () => {
  assert.equal(validateInput({ image: validImage, description: "een boterham" }), null);
});

test("validateInput weigert een willekeurig OpenAI-request", () => {
  assert.equal(validateInput({ model: "ander-model", messages: [] }), "Geen afbeelding ontvangen.");
});

test("validateInput weigert niet-ondersteunde data-URL's", () => {
  assert.match(validateInput({ image: "data:text/plain;base64,dGVzdA==" }), /JPEG/);
});

test("extractResponseText leest Responses API-uitvoer", () => {
  const data = {
    output: [{ content: [{ type: "output_text", text: '{"meal_detected":true}' }] }],
  };
  assert.equal(extractResponseText(data), '{"meal_detected":true}');
});

test("alleen previewhosts binnen het eigen Vercel-team worden toegestaan", () => {
  assert.equal(isTrustedVercelPreview("https://carbo-nm2k6kvr0-fredje4711-gmailcoms-projects.vercel.app"), true);
  assert.equal(isTrustedVercelPreview("https://carbo-app-git-test-fredje4711-gmailcoms-projects.vercel.app"), true);
  assert.equal(isTrustedVercelPreview("https://carbo-aanvaller.vercel.app"), false);
  assert.equal(isTrustedVercelPreview("https://ander-project-fredje4711-gmailcoms-projects.vercel.app"), false);
});

test("analysehandler bepaalt zelf endpoint, model en prompt", async () => {
  const previousKey = process.env.OPENAI_API_KEY;
  const previousFetch = globalThis.fetch;
  process.env.OPENAI_API_KEY = "test-key-not-secret";
  let captured;
  globalThis.fetch = async (url, options) => {
    captured = { url, body: JSON.parse(options.body) };
    return {
      ok: true,
      json: async () => ({
        id: "resp_test",
        output: [{ content: [{ type: "output_text", text: JSON.stringify(noMeal) }] }],
      }),
    };
  };

  const req = {
    method: "POST",
    headers: { "content-type": "application/json", "x-forwarded-for": "192.0.2.10" },
    socket: {},
    body: { image: validImage, description: "test" },
  };
  const result = { status: null, payload: null, headers: {} };
  const res = {
    setHeader(name, value) { result.headers[name] = value; },
    status(code) { result.status = code; return this; },
    json(payload) { result.payload = payload; return this; },
  };

  try {
    await analysisHandler(req, res);
    assert.equal(result.status, 200);
    assert.equal(captured.url, "https://api.openai.com/v1/responses");
    assert.equal(captured.body.model, "gpt-4o-mini");
    assert.equal(captured.body.input[0].content[1].type, "input_image");
    assert.equal("messages" in captured.body, false);
    assert.equal(captured.body.store, false);
  } finally {
    globalThis.fetch = previousFetch;
    if (previousKey === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = previousKey;
  }
});

test('analysehandler weigert onvolledige of tegenstrijdige resultaten en accepteert een ontbrekende beschrijving', async () => {
  const previousKey = process.env.OPENAI_API_KEY;
  const previousFetch = globalThis.fetch;
  process.env.OPENAI_API_KEY = 'test-key';
  try {
    for (const [output, status, expected] of [
      [meal, 'completed', 200], [noMeal, 'completed', 200],
      [{ meal_detected: false }, 'completed', 502],
      [meal, 'incomplete', 502],
      [{ ...meal, items: [{ ...meal.items[0], carbs_min_g: 100 }] }, 'completed', 502],
    ]) {
      globalThis.fetch = async (_url, options) => {
        assert.match(JSON.parse(options.body).input[0].content[0].text, /geen aanvullende beschrijving/);
        return { ok: true, json: async () => ({ status, output_text: JSON.stringify(output) }) };
      };
      const result = {};
      const res = { setHeader() {}, status(code) { result.code = code; return this; }, json(data) { result.data = data; return this; } };
      await analysisHandler({ method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': '192.0.2.20' }, body: { image: validImage } }, res);
      assert.equal(result.code, expected);
      if (expected === 200 && output.meal_detected) assert.equal(result.data.analysis.total.carbs_best_g, 64);
    }
  } finally {
    globalThis.fetch = previousFetch;
    if (previousKey === undefined) delete process.env.OPENAI_API_KEY; else process.env.OPENAI_API_KEY = previousKey;
  }
});
