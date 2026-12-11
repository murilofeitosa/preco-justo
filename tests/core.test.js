'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const PJ = require('../js/core.js');

const BASE = 2026;
const car = {
  type: 'car', ano: 2020, km: 78000, fipe: 62000, ask: 66900,
  cons: { mec: 4, lat: 3, pneus: 3, int: 4 }, hist: { revisoes: true },
  trend: 0, liq: 0, comps: [], repairs: 0, debts: 0, margin: 10,
  baseYear: BASE, fipeSource: 'live', seriesLen: 12
};

test('parsePrice lê o formato da API', () => {
  assert.equal(PJ.parsePrice('R$ 62.000,00'), 62000);
  assert.equal(PJ.parsePrice('R$ 1.234.567,89'), 1234567.89);
  assert.ok(Number.isNaN(PJ.parsePrice('abc')));
});

test('quilometragem: carro e moto usam escalas diferentes', () => {
  const c = PJ.kmPct(78000, 2020, 'car', BASE); // esperado 72.000
  assert.equal(c.esperado, 72000);
  assert.ok(Math.abs(c.pct - -0.96) < 1e-9);
  const m = PJ.kmPct(42000, 2020, 'moto', BASE); // esperado 42.000
  assert.equal(m.esperado, 42000);
  assert.equal(m.pct, 0);
  assert.equal(PJ.kmPct(0, 2020, 'car', BASE).informed, false);
  assert.equal(PJ.kmPct(400000, 2020, 'car', BASE).pct, -16);
  assert.ok(Math.abs(PJ.kmPct(1000, 2020, 'car', BASE).pct - 7.1) < 1e-9);
  assert.equal(PJ.kmPct(1000, 2016, 'car', BASE).pct, 8); // teto do bônus
});

test('conservação: nota 4 não altera, 5 soma, 1 desconta', () => {
  assert.equal(PJ.consPct(4), 0);
  assert.equal(PJ.consPct(5), 2.5);
  assert.equal(PJ.consPct(1), -12);
});

test('compute sem anúncios usa só a FIPE ajustada', () => {
  const r = PJ.compute(car);
  assert.ok(r.fair > 55000 && r.fair < 64000, String(r.fair));
  assert.equal(r.comps.used, 0);
  assert.equal(r.compVal, 0);
});

test('ajuste total fica entre -45% e +15%', () => {
  const worst = PJ.compute(Object.assign({}, car, {
    km: 300000, cons: { mec: 1, lat: 1, pneus: 1, int: 1 }, hist: { leilao: true, sinistro: true }, trend: -4, liq: -2.5
  }));
  assert.equal(worst.totalPct, -45);
  assert.ok(worst.clamped);
  const best = PJ.compute(Object.assign({}, car, {
    km: 5000, cons: { mec: 5, lat: 5, pneus: 5, int: 5 }, hist: { unico: true, revisoes: true, garantia: true }, trend: 4, liq: 1.5
  }));
  assert.equal(best.totalPct, 15);
});

test('débitos e reparos descontam em reais', () => {
  const a = PJ.compute(car), b = PJ.compute(Object.assign({}, car, { debts: 1500, repairs: 2500 }));
  assert.ok(Math.abs(a.fair - b.fair - 4000) < 1e-6);
});

test('anúncios: normaliza por km, exclui outlier e pondera', () => {
  const k = PJ.kmPct(78000, 2020, 'car', BASE).pct;
  const ca = PJ.analyzeComps([
    { price: 65000, km: 78000 }, { price: 66000, km: 78000 }, { price: 64000, km: 78000 }, { price: 99000, km: 78000 }
  ], k, 2020, 'car', BASE);
  assert.equal(ca.n, 4);
  assert.equal(ca.used, 3);
  assert.equal(ca.items[3].excluded, true);
  assert.equal(ca.median, 65000);
  assert.ok(Math.abs(ca.weight - 0.5) < 1e-9);
  // anúncio com mais km vale menos que o preço pedido, ao ser trazido para o km do veículo
  const hi = PJ.analyzeComps([{ price: 60000, km: 140000 }], k, 2020, 'car', BASE);
  assert.ok(hi.items[0].adj > 60000);
  // peso máximo de 60%
  const many = PJ.analyzeComps(Array.from({ length: 8 }, () => ({ price: 65000, km: 78000 })), k, 2020, 'car', BASE);
  assert.equal(many.weight, 0.6);
});

test('anúncios entram no preço justo', () => {
  const noComps = PJ.compute(car).fair;
  const withComps = PJ.compute(Object.assign({}, car, { comps: [{ price: 80000, km: 78000 }, { price: 81000, km: 78000 }, { price: 79000, km: 78000 }] })).fair;
  assert.ok(withComps > noComps);
});

test('veredito muda com o modo', () => {
  assert.equal(PJ.verdict(-5, 'buy').t, 'Bom negócio');
  assert.equal(PJ.verdict(-5, 'sell').t, 'Venda rápida');
  assert.equal(PJ.verdict(12, 'buy').t, 'Acima do mercado');
  assert.equal(PJ.verdict(12, 'sell').t, 'Muito acima');
  assert.equal(PJ.verdict(null, 'buy'), null);
});

test('confiança sobe com dados reais, anúncios, km e histórico', () => {
  const low = PJ.compute(Object.assign({}, car, { fipeSource: 'demo', km: 0, seriesLen: 3 })).confidence;
  assert.equal(low.level, 'baixa');
  const ads = [{ price: 65000, km: 78000 }, { price: 66000, km: 70000 }, { price: 64000, km: 80000 }];
  const high = PJ.compute(Object.assign({}, car, { comps: ads })).confidence;
  assert.equal(high.level, 'alta');
  assert.equal(high.score, 100);
});

test('tendência a partir da série', () => {
  const s = (arr) => arr.map((p, i) => ({ price: p, key: i }));
  assert.equal(PJ.trendFromSeries(s([100])), null);
  assert.equal(PJ.trendFromSeries(s([100, 100, 100, 100])).bucket, 0);
  assert.equal(PJ.trendFromSeries(s([110, 108, 106, 100])).bucket, -4);
  assert.equal(PJ.trendFromSeries(s([100, 100, 100, 102])).bucket, 2);
  assert.equal(PJ.trendFromSeries(s([100, 100, 100, 104])).bucket, 4);
  const t = PJ.trendFromSeries(s([100, 99, 98, 97, 96, 95]));
  assert.equal(t.months, 3);
  assert.ok(t.pctTotal < -4.9 && t.pctTotal > -5.1);
});

test('mês de referência em português', () => {
  assert.deepEqual(PJ.parseRefMonth('dezembro de 2026'), { y: 2026, m: 11 });
  assert.deepEqual(PJ.parseRefMonth('março de 2026'), { y: 2026, m: 2 });
  assert.deepEqual(PJ.parseRefMonth('janeiro/2025'), { y: 2025, m: 0 });
  assert.equal(PJ.parseRefMonth('???'), null);
  assert.equal(PJ.monthLabel({ y: 2026, m: 11 }), 'dez/26');
});

test('série: ordena, remove duplicados e preços inválidos', () => {
  const s = PJ.normalizeSeries([
    { month: 'dezembro de 2026', price: 'R$ 60.000,00', reference: '337' },
    { month: 'outubro de 2026', price: 'R$ 62.000,00', reference: '335' },
    { month: 'novembro de 2026', price: 'R$ 61.000,00', reference: '336' },
    { month: 'novembro de 2026', price: 'R$ 61.000,00', reference: '336' },
    { month: 'setembro de 2026', price: 'inválido', reference: '334' }
  ]);
  assert.deepEqual(s.map((p) => p.price), [62000, 61000, 60000]);
  assert.deepEqual(s.map((p) => p.label), ['out/26', 'nov/26', 'dez/26']);
  const merged = PJ.mergeSeries(s, [{ month: 'setembro de 2026', price: 63000, reference: '334', ref: '334' }]);
  assert.equal(merged.length, 4);
  assert.equal(merged[0].price, 63000);
});

const brands = [
  { code: '25', name: 'HONDA' }, { code: '26', name: 'YAMAHA' }, { code: '59', name: 'VW - VolksWagen' },
  { code: '23', name: 'GM - Chevrolet' }, { code: '21', name: 'Fiat' }, { code: '30', name: 'KAWASAKI' }
];
test('busca: marca, apelido de modelo e abreviações', () => {
  let r = PJ.matchBrands(['honda', 'biz'], brands);
  assert.deepEqual(r.brands.map((b) => b.code), ['25']);
  assert.deepEqual(r.rest, ['biz']);
  r = PJ.matchBrands(['onix'], brands);
  assert.deepEqual(r.brands.map((b) => b.code), ['23']);
  assert.deepEqual(r.rest, ['onix']);
  r = PJ.matchBrands(['vw', 'gol'], brands);
  assert.deepEqual(r.brands.map((b) => b.code), ['59']);
  assert.deepEqual(r.rest, ['gol']);
  r = PJ.matchBrands(['ka'], brands); // 'ka' é Ford (alias), não Kawasaki
  assert.equal(r.brands.length, 0);
  r = PJ.matchBrands(['xyz'], brands);
  assert.equal(r.brands.length, 0);
});

test('busca: filtra e ordena modelos', () => {
  const models = [{ code: '1', name: 'BIZ 125 ES' }, { code: '2', name: 'CG 160 START' }, { code: '3', name: 'BIZ 110 i' }, { code: '4', name: 'NXR 160 BROS ESDD' }];
  assert.deepEqual(PJ.rankModels(models, ['biz']).map((m) => m.code), ['3', '1']); // empate: ordem alfabética
  assert.deepEqual(PJ.rankModels(models, ['biz', '125']).map((m) => m.code), ['1']);
  assert.deepEqual(PJ.rankModels(models, ['160']).map((m) => m.code).sort(), ['2', '4']);
  assert.equal(PJ.rankModels(models, []).length, 4);
});

test('anos da FIPE: zero km e escolha do ano', () => {
  const years = [{ code: '32000-1', name: '32000 Gasolina' }, { code: '2022-1', name: '2022 Gasolina' }, { code: '2020-1', name: '2020 Gasolina' }];
  assert.equal(PJ.yearInfo(years[0]).zero, true);
  assert.equal(PJ.yearInfo(years[0]).label, 'Zero km');
  assert.equal(PJ.pickYear(years, 2020).code, '2020-1');
  assert.equal(PJ.pickYear(years, 2010).code, '2022-1');
  assert.equal(PJ.pickYear([], 2020), null);
});

test('escala do gráfico cobre os dados com marcas redondas', () => {
  const sc = PJ.niceScale(61234, 64890, 4);
  assert.ok(sc.min <= 61234 && sc.max >= 64890);
  assert.ok(sc.ticks.length >= 3 && sc.ticks.length <= 8);
  const flat = PJ.niceScale(50000, 50000, 4);
  assert.ok(flat.max > flat.min);
});
