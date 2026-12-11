'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const handler = require('../api/fipe.js');
const { buildUpstream, cacheHeader, pathParts } = handler;

test('aceita só rotas conhecidas', () => {
  assert.equal(buildUpstream(['references'], {}).url, 'https://fipe.api.br/api/v2/references');
  assert.ok(buildUpstream(['cars', 'brands'], {}));
  assert.ok(buildUpstream(['motorcycles', 'brands', '25', 'models', '9002', 'years', '2021-1'], {}));
  assert.ok(buildUpstream(['cars', '005340-6', 'years', '2014-3', 'history'], {}));
  assert.equal(buildUpstream(['admin'], {}), null);
  assert.equal(buildUpstream(['cars', 'brands', '..', 'models'], {}), null);
  assert.equal(buildUpstream(['cars', 'brands', 'a/b', 'models'], {}), null);
  assert.equal(buildUpstream([], {}), null);
});

test('repassa só reference numérico', () => {
  assert.equal(buildUpstream(['cars', 'X-1', 'years', '2020-1'], { reference: '337' }).url.endsWith('?reference=337'), true);
  assert.equal(buildUpstream(['cars', 'X-1', 'years', '2020-1'], { reference: '3;DROP' }), null);
  assert.equal(buildUpstream(['cars', 'X-1', 'years', '2020-1'], { other: 'x' }).url.includes('?'), false);
});

test('cache longo para mês passado, curto para lista de referências', () => {
  assert.match(cacheHeader('cars/X/years/2020-1', true), /2592000/);
  assert.match(cacheHeader('references', false), /s-maxage=3600/);
  assert.match(cacheHeader('cars/brands', false), /21600/);
});

function mockRes() {
  const r = { headers: {}, code: 0, body: null };
  r.setHeader = (k, v) => { r.headers[k] = v; };
  r.status = (c) => { r.code = c; return r; };
  r.json = (b) => { r.body = b; return r; };
  r.send = (b) => { r.body = b; return r; };
  return r;
}

test('handler repassa a resposta, usa o token e rejeita métodos e rotas inválidas', async () => {
  process.env.FIPE_TOKEN = 'segredo';
  let seen;
  global.fetch = async (url, opts) => { seen = { url, opts }; return { ok: true, status: 200, text: async () => '[{"code":"1"}]' }; };
  let res = mockRes();
  await handler({ method: 'GET', query: { path: ['references'] } }, res);
  assert.equal(res.code, 200);
  assert.equal(res.body, '[{"code":"1"}]');
  assert.equal(seen.opts.headers.authorization, 'Bearer segredo');
  assert.match(res.headers['Cache-Control'], /s-maxage=3600/);

  res = mockRes();
  await handler({ method: 'POST', query: { path: ['references'] } }, res);
  assert.equal(res.code, 405);

  res = mockRes();
  await handler({ method: 'GET', query: { path: ['etc', 'passwd'] } }, res);
  assert.equal(res.code, 400);

  global.fetch = async () => ({ ok: false, status: 429, text: async () => '{"error":"limit"}' });
  res = mockRes();
  await handler({ method: 'GET', query: { path: ['cars', 'brands'] } }, res);
  assert.equal(res.code, 429);
  assert.equal(res.headers['Cache-Control'], 'no-store');

  global.fetch = async () => { throw new Error('rede'); };
  res = mockRes();
  await handler({ method: 'GET', query: { path: ['cars', 'brands'] } }, res);
  assert.equal(res.code, 502);
  delete process.env.FIPE_TOKEN;
});

test('caminho vindo da URL, de texto com barras ou de lista', () => {
  assert.deepEqual(pathParts({ url: '/api/fipe/cars/brands/21/models?x=1' }), ['cars', 'brands', '21', 'models']);
  assert.deepEqual(pathParts({ url: '/api/fipe/references' }), ['references']);
  assert.deepEqual(pathParts({ query: { path: 'cars/brands' }, url: '/api/fipe' }), ['cars', 'brands']);
  assert.deepEqual(pathParts({ query: { path: ['motorcycles', 'brands'] } }), ['motorcycles', 'brands']);
  assert.deepEqual(pathParts({ url: '/api/fipe' }), []);
});

test('handler usa a URL quando o framework não preenche query.path', async () => {
  let seen;
  global.fetch = async (url) => { seen = url; return { ok: true, status: 200, text: async () => '[]' }; };
  const res = mockRes();
  await handler({ method: 'GET', url: '/api/fipe/cars/XYZ-1/years/2020-1?reference=337', query: {} }, res);
  assert.equal(res.code, 200);
  assert.equal(seen, 'https://fipe.api.br/api/v2/cars/XYZ-1/years/2020-1?reference=337');
});
