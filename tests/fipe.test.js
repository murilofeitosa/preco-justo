'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');

global.window = global;
global.PJ_CONFIG = { proxyBase: '/api/fipe', directBase: 'https://api.test/v2', requestTimeoutMs: 500, dailyLimit: 500 };
global.PJ = require('../js/core.js');
require('../js/demo-data.js');
require('../js/fipe.js');

const calls = [];
// API "ao vivo" falsa: reaproveita as rotas da demonstração, só que passando pela rede simulada.
global.fetch = async (url) => {
  calls.push(url);
  if (url.startsWith('/api/fipe')) return { ok: false, status: 404, text: async () => '<html>404</html>' };
  const u = new URL(url);
  const path = u.pathname.replace('/v2', '');
  const query = Object.fromEntries(u.searchParams);
  try {
    const body = await window.PJ_DEMO.route(path, query);
    return { ok: true, status: 200, text: async () => JSON.stringify(body) };
  } catch (e) { return { ok: false, status: 404, text: async () => '{}' }; }
};

test('detecta a fonte: proxy ausente, acesso direto funciona', async () => {
  const mode = await window.PJ_FIPE.init();
  assert.equal(mode, 'live-direct');
  assert.equal(calls[0], '/api/fipe/references');
});

test('busca "honda biz" encontra a moto', async () => {
  const r = await window.PJ_FIPE.search('honda biz');
  assert.ok(r.results.length >= 1);
  assert.equal(r.results[0].type, 'motorcycles');
  assert.match(r.results[0].name, /BIZ/);
});

test('busca "onix" e "gol" resolvem a marca pelo apelido do modelo', async () => {
  const o = await window.PJ_FIPE.search('onix');
  assert.ok(o.results.length >= 2 && o.results.every((x) => x.type === 'cars' && /Onix/i.test(x.name)));
  const g = await window.PJ_FIPE.search('gol');
  assert.equal(g.results[0].brandName, 'VW - VolksWagen');
});

test('busca sem marca nem apelido explica o motivo', async () => {
  const r = await window.PJ_FIPE.search('zzzz');
  assert.equal(r.reason, 'no-brand');
  const m = await window.PJ_FIPE.search('honda zzzz');
  assert.equal(m.reason, 'no-model');
});

test('segunda busca usa o cache e não chama a rede', async () => {
  const before = calls.length;
  await window.PJ_FIPE.search('honda biz');
  await window.PJ_FIPE.search('honda biz 125');
  assert.equal(calls.length, before);
});

test('preço, histórico e série do ano', async () => {
  const F = window.PJ_FIPE;
  const s = await F.search('honda biz');
  const m = s.results[0];
  const years = await F.years(m.type, m.brandId, m.modelId);
  const pick = PJ.pickYear(years, 2021);
  assert.equal(pick.year, 2021);
  const v = await F.priceByModel(m.type, m.brandId, m.modelId, pick.code);
  assert.ok(v.price > 5000 && v.price < 30000, String(v.price));
  assert.equal(v.codeFipe, 'EX-9002');
  const hist = await F.history(m.type, v.codeFipe, pick.code);
  assert.equal(hist.length, 3);
  assert.ok(hist[0].key < hist[2].key);
  const progress = [];
  const full = await F.completeYear(m.type, v.codeFipe, pick.code, hist, (i, n) => progress.push([i, n]));
  assert.equal(full.length, 12);
  assert.equal(progress.length, 9);
  for (let i = 1; i < full.length; i++) assert.ok(full[i].key > full[i - 1].key);
  // o mês atual do histórico bate com o preço atual
  assert.equal(full[full.length - 1].price, v.price);
}, { timeout: 15000 });

test('contador de uso sobe só com chamadas de rede', () => {
  assert.equal(window.PJ_FIPE.usage().live, true);
});

test('cai para demonstração quando nada responde', async () => {
  // reimporta o módulo com rede quebrada
  delete require.cache[require.resolve('../js/fipe.js')];
  global.fetch = async () => { throw new TypeError('Failed to fetch'); };
  require('../js/fipe.js');
  const mode = await window.PJ_FIPE.init();
  assert.equal(mode, 'demo');
  const r = await window.PJ_FIPE.search('yamaha fazer');
  assert.match(r.results[0].name, /FAZER/);
});
