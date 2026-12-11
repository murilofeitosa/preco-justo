/* Preço Justo: lógica pura (sem DOM, sem rede). Roda no navegador e no Node para testes. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PJ = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* ---------- Perfis: carro e moto têm critérios próprios ---------- */
  var COMMON_HIST = [
    { id: 'unico', label: 'Único dono', pct: 1.5 },
    { id: 'revisoes', label: 'Revisões em dia, com comprovante', pct: 2 },
    { id: 'manual', label: 'Manual e chave reserva', pct: 0.5 },
    { id: 'garantia', label: 'Ainda na garantia de fábrica', pct: 2 }
  ];
  var COMMON_NEG = [
    { id: 'mods', label: 'Modificações fora de fábrica', pct: -3 },
    { id: 'leilao', label: 'Ex-leilão ou recuperado de sinistro', pct: -20 }
  ];
  var PROFILES = {
    car: {
      label: 'Carro', apiType: 'cars',
      kmYear: 12000, kmStep: 10000, kmPen: 1.6, kmMaxPen: 16, kmBonus: 1.0, kmMaxBonus: 8,
      sliders: [
        { id: 'mec', label: 'Mecânica', w: 0.4, help: 'Motor, câmbio, suspensão, vazamentos, ruídos.' },
        { id: 'lat', label: 'Lataria e pintura', w: 0.25, help: 'Amassados, repinturas, ferrugem, diferença de tom.' },
        { id: 'pneus', label: 'Pneus e freios', w: 0.2, help: 'Desgaste, idade dos pneus, discos e pastilhas.' },
        { id: 'int', label: 'Interior', w: 0.15, help: 'Bancos, painel, cheiro, ar-condicionado e vidros.' }
      ],
      hist: COMMON_HIST.concat([
        { id: 'sinistro', label: 'Batida ou sinistro reparado', pct: -6 },
        { id: 'frota', label: 'Ex-aplicativo, táxi ou locadora', pct: -5 }
      ], COMMON_NEG)
    },
    moto: {
      label: 'Moto', apiType: 'motorcycles',
      kmYear: 7000, kmStep: 5000, kmPen: 1.8, kmMaxPen: 18, kmBonus: 1.0, kmMaxBonus: 8,
      sliders: [
        { id: 'motor', label: 'Motor e transmissão', w: 0.35, help: 'Ruídos, fumaça, marcha lenta, corrente, coroa e pinhão.' },
        { id: 'freios', label: 'Freios e suspensão', w: 0.25, help: 'Pastilhas, discos, vazamento nas bengalas, folga na direção.' },
        { id: 'pneusm', label: 'Pneus', w: 0.15, help: 'Desgaste, ressecamento, idade.' },
        { id: 'pint', label: 'Pintura e carenagens', w: 0.15, help: 'Riscos, trincas, tanque, escapamento, sinais de queda.' },
        { id: 'ele', label: 'Elétrica e painel', w: 0.1, help: 'Bateria, faróis, setas, painel, partida.' }
      ],
      hist: COMMON_HIST.concat([
        { id: 'queda', label: 'Queda ou sinistro reparado', pct: -6 },
        { id: 'entrega', label: 'Uso intenso em entregas ou moto-táxi', pct: -6 }
      ], COMMON_NEG)
    }
  };

  var COMP_DISCOUNT = 0.95;   // anúncio vira preço de fechamento
  var OUTLIER = 0.25;         // anúncio a mais de 25% da mediana sai do cálculo
  var TOTAL_MIN = -45, TOTAL_MAX = 15;

  /* ---------- Utilidades ---------- */
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function median(arr) {
    if (!arr.length) return 0;
    var a = arr.slice().sort(function (x, y) { return x - y; }), m = Math.floor(a.length / 2);
    return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
  }
  function normalize(s) {
    return String(s == null ? '' : s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
      .replace(/[^a-z0-9]+/g, ' ').trim();
  }
  function parsePrice(s) {
    if (typeof s === 'number') return s;
    var t = String(s || '').replace(/[^\d,]/g, '').replace(',', '.');
    var n = parseFloat(t);
    return isFinite(n) ? n : NaN;
  }

  /* ---------- Quilometragem e conservação ---------- */
  function kmPct(km, ano, profile, baseYear) {
    var p = PROFILES[profile] || PROFILES.car;
    var idade = Math.max(baseYear - ano, 1), esperado = p.kmYear * idade;
    if (!(km > 0)) return { pct: 0, esperado: esperado, informed: false };
    var d = (km - esperado) / p.kmStep;
    var pct = d > 0 ? -Math.min(d * p.kmPen, p.kmMaxPen) : Math.min(-d * p.kmBonus, p.kmMaxBonus);
    return { pct: pct || 0, esperado: esperado, informed: true };
  }
  function consPct(avg) { return avg >= 4 ? (avg - 4) * 2.5 : (avg - 4) * 4; }
  function consAvg(profile, values) {
    var p = PROFILES[profile] || PROFILES.car, sum = 0;
    p.sliders.forEach(function (s) { sum += (values && values[s.id] ? values[s.id] : 4) * s.w; });
    return sum;
  }

  /* ---------- Anúncios comparáveis ---------- */
  function analyzeComps(comps, subjectKmPct, ano, profile, baseYear) {
    var items = (comps || []).filter(function (c) { return c && c.price > 0; }).map(function (c) {
      var adKm = c.km > 0 ? kmPct(c.km, ano, profile, baseYear).pct : subjectKmPct;
      return { price: c.price, km: c.km || 0, adj: c.price * (1 + (subjectKmPct - adKm) / 100), excluded: false };
    });
    var med = median(items.map(function (i) { return i.adj; }));
    if (items.length >= 3) {
      items.forEach(function (i) { i.excluded = Math.abs(i.adj - med) / med > OUTLIER; });
    }
    var used = items.filter(function (i) { return !i.excluded; });
    var m = median(used.map(function (i) { return i.adj; }));
    return {
      items: items, n: items.length, used: used.length, median: m,
      weight: used.length ? Math.min(0.6, 0.2 + 0.1 * used.length) : 0
    };
  }

  /* ---------- Cálculo principal ---------- */
  function compute(s) {
    var profile = s.type === 'moto' ? 'moto' : 'car';
    var k = kmPct(s.km, s.ano, profile, s.baseYear);
    var avg = consAvg(profile, s.cons);
    var cP = consPct(avg);
    var hP = 0;
    PROFILES[profile].hist.forEach(function (h) { if (s.hist && s.hist[h.id]) hP += h.pct; });
    var raw = k.pct + cP + hP + (s.trend || 0) + (s.liq || 0);
    var tot = clamp(raw, TOTAL_MIN, TOTAL_MAX);
    var adj = s.fipe * (1 + tot / 100);
    var ca = analyzeComps(s.comps, k.pct, s.ano, profile, s.baseYear);
    var base = adj, compVal = 0;
    if (ca.used > 0) {
      var cAdj = ca.median * COMP_DISCOUNT * (1 + (cP + hP) / 100);
      base = (1 - ca.weight) * adj + ca.weight * cAdj;
      compVal = base - adj;
    }
    var deductions = (s.debts || 0) + (s.repairs || 0);
    var fair = Math.max(base - deductions, 0);
    var gap = (s.ask > 0 && fair > 0) ? (s.ask - fair) / fair * 100 : null;
    return {
      profile: profile, esperado: k.esperado, kmInformed: k.informed, avg: avg,
      rows: [
        { key: 'km', label: 'Quilometragem', pct: k.pct },
        { key: 'cons', label: 'Conservação', pct: cP },
        { key: 'hist', label: 'Histórico', pct: hP },
        { key: 'trend', label: 'Tendência de preço', pct: s.trend || 0 },
        { key: 'liq', label: 'Facilidade de revenda', pct: s.liq || 0 }
      ],
      totalPct: tot, clamped: tot !== raw, adj: adj, comps: ca, compVal: compVal,
      debts: s.debts || 0, repairs: s.repairs || 0, fair: fair,
      low: fair * 0.95, high: fair * 1.04,
      resale: fair * (1 - (s.margin || 0) / 100), gap: gap,
      strategy: {
        buy: { open: fair * 0.93, target: fair * 0.98, cap: fair * 1.04 },
        sell: { list: fair * 1.06, target: fair, floor: fair * 0.95 }
      },
      confidence: confidence(s, ca)
    };
  }

  /* ---------- Veredito por modo ---------- */
  function verdict(gap, mode) {
    if (gap === null || gap === undefined) return null;
    if (mode === 'sell') {
      if (gap <= -8) return { cls: 'warn', t: 'Abaixo do justo', m: 'Seu preço está bem abaixo do valor justo. Você pode estar deixando dinheiro na mesa.' };
      if (gap <= -3) return { cls: 'pos', t: 'Venda rápida', m: 'Preço atraente. Tende a vender rápido, com pouca negociação.' };
      if (gap <= 4) return { cls: 'ok', t: 'Preço justo', m: 'Seu preço está dentro da faixa esperada para este veículo.' };
      if (gap <= 10) return { cls: 'warn', t: 'Acima do justo', m: 'Pode demorar a vender. Deixe margem só se houver diferenciais comprovados.' };
      return { cls: 'neg', t: 'Muito acima', m: 'Preço bem acima do mercado. Compradores informados vão ignorar o anúncio.' };
    }
    if (gap <= -8) return { cls: 'warn', t: 'Abaixo do mercado', m: 'Preço bem abaixo do justo. Investigue histórico, documentação e estado antes de fechar.' };
    if (gap <= -3) return { cls: 'pos', t: 'Bom negócio', m: 'O preço pedido está abaixo do valor justo estimado.' };
    if (gap <= 4) return { cls: 'ok', t: 'Preço justo', m: 'O preço pedido está dentro da faixa esperada para este veículo.' };
    if (gap <= 10) return { cls: 'warn', t: 'Negociável', m: 'Há espaço para baixar. Use os critérios ao lado como argumento.' };
    return { cls: 'neg', t: 'Acima do mercado', m: 'O pedido passa bastante do valor justo. Só compensa com diferencial comprovado.' };
  }

  /* ---------- Confiança da estimativa ---------- */
  function confidence(s, ca) {
    var score = 0, tips = [];
    if (s.fipeSource === 'live') score += 40;
    else if (s.fipeSource === 'manual') { score += 25; tips.push('Busque o veículo para trazer a FIPE do mês.'); }
    else { score += 10; tips.push('Os valores da FIPE são de exemplo. Publique o app para usar dados reais.'); }
    if (ca.used >= 3) score += 30;
    else if (ca.used > 0) { score += 15; tips.push('Adicione ao menos 3 anúncios comparáveis.'); }
    else tips.push('Adicione 3 anúncios comparáveis da sua região.');
    if (s.km > 0) score += 15; else tips.push('Informe a quilometragem.');
    if ((s.seriesLen || 0) >= 6) score += 15;
    else tips.push('Complete o histórico da FIPE para medir a tendência.');
    var level = score >= 75 ? 'alta' : score >= 45 ? 'média' : 'baixa';
    return { score: score, level: level, tips: tips };
  }

  /* ---------- Tendência a partir do histórico ---------- */
  function trendFromSeries(series) {
    if (!series || series.length < 2) return null;
    var last = series[series.length - 1].price;
    var back = Math.min(3, series.length - 1);
    var ref = series[series.length - 1 - back].price;
    var first = series[0].price;
    var pct = (last - ref) / ref * 100;
    var bucket = pct >= 3 ? 4 : pct >= 1 ? 2 : pct > -1 ? 0 : pct > -3 ? -2 : -4;
    return { pct: pct, months: back, bucket: bucket, pctTotal: (last - first) / first * 100, monthsTotal: series.length - 1 };
  }

  /* ---------- Série mensal da FIPE ---------- */
  var MONTHS = ['janeiro', 'fevereiro', 'marco', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  var MONTH_ABBR = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
  function parseRefMonth(text) {
    var t = normalize(text), m = /([a-z]+)\s+(?:de\s+)?(\d{4})/.exec(t);
    if (!m) return null;
    var idx = -1;
    for (var i = 0; i < 12; i++) if (MONTHS[i] === m[1] || MONTH_ABBR[i] === m[1].slice(0, 3)) { idx = i; break; }
    return idx < 0 ? null : { y: +m[2], m: idx };
  }
  function monthLabel(pm) { return pm ? MONTH_ABBR[pm.m] + '/' + String(pm.y).slice(2) : '?'; }
  function normalizeSeries(history) {
    var map = {};
    (history || []).forEach(function (h) {
      var price = parsePrice(h.price), pm = parseRefMonth(h.month);
      if (!isFinite(price) || price <= 0) return;
      var key = pm ? pm.y * 12 + pm.m : 'r' + h.reference;
      map[key] = { key: pm ? pm.y * 12 + pm.m : Number(h.reference) || 0, ref: String(h.reference || ''), label: monthLabel(pm), month: h.month, price: price };
    });
    return Object.keys(map).map(function (k) { return map[k]; }).sort(function (a, b) { return a.key - b.key; });
  }
  function mergeSeries(a, b) {
    return normalizeSeries([].concat(a, b).map(function (p) { return { month: p.month, price: p.price, reference: p.ref }; }));
  }

  /* ---------- Busca de veículos (sem endpoint de nome na API) ---------- */
  var ALIASES = {
    gol: 'volkswagen', polo: 'volkswagen', virtus: 'volkswagen', tcross: 'volkswagen', saveiro: 'volkswagen', nivus: 'volkswagen', fox: 'volkswagen', voyage: 'volkswagen', jetta: 'volkswagen', amarok: 'volkswagen',
    onix: 'chevrolet', prisma: 'chevrolet', cruze: 'chevrolet', tracker: 'chevrolet', s10: 'chevrolet', spin: 'chevrolet', celta: 'chevrolet', montana: 'chevrolet', cobalt: 'chevrolet',
    argo: 'fiat', mobi: 'fiat', uno: 'fiat', palio: 'fiat', strada: 'fiat', toro: 'fiat', cronos: 'fiat', siena: 'fiat', pulse: 'fiat', fastback: 'fiat',
    hb20: 'hyundai', creta: 'hyundai', i30: 'hyundai', tucson: 'hyundai',
    corolla: 'toyota', hilux: 'toyota', etios: 'toyota', yaris: 'toyota',
    civic: 'honda', fit: 'honda', city: 'honda', hrv: 'honda', crv: 'honda',
    kwid: 'renault', sandero: 'renault', logan: 'renault', duster: 'renault', captur: 'renault',
    ka: 'ford', fiesta: 'ford', ecosport: 'ford', ranger: 'ford', focus: 'ford',
    compass: 'jeep', renegade: 'jeep',
    cg: 'honda', biz: 'honda', pop: 'honda', pcx: 'honda', bros: 'honda', xre: 'honda', cb: 'honda', titan: 'honda', fan: 'honda', twister: 'honda', hornet: 'honda',
    fazer: 'yamaha', factor: 'yamaha', xtz: 'yamaha', crosser: 'yamaha', lander: 'yamaha', nmax: 'yamaha', mt: 'yamaha', neo: 'yamaha',
    burgman: 'suzuki', yes: 'suzuki', gsx: 'suzuki'
  };
  function brandWords(name) { return normalize(name).split(' '); }
  function matchBrands(tokens, brands) {
    var matched = [], rest = [];
    function add(b) { if (matched.indexOf(b) < 0) matched.push(b); }
    tokens.forEach(function (t) {
      var hit = false;
      brands.forEach(function (b) {
        var w = brandWords(b.name);
        if (w.indexOf(t) >= 0 || (t.length >= 3 && w.some(function (x) { return x.indexOf(t) === 0; }))) { add(b); hit = true; }
      });
      if (hit) return;
      var alias = ALIASES[t];
      if (alias) {
        brands.forEach(function (b) { if (normalize(b.name).indexOf(alias) >= 0) add(b); });
      }
      rest.push(t);
    });
    return { brands: matched, rest: rest };
  }
  function rankModels(models, tokens, limit) {
    var out = [];
    models.forEach(function (m) {
      var n = normalize(m.name), score = 0, ok = true;
      for (var i = 0; i < tokens.length; i++) {
        var idx = n.indexOf(tokens[i]);
        if (idx < 0) { ok = false; break; }
        score += idx;
      }
      if (ok) out.push({ m: m, score: score, n: n });
    });
    out.sort(function (a, b) { return a.score - b.score || (a.n < b.n ? -1 : a.n > b.n ? 1 : 0); });
    return out.slice(0, limit || 40).map(function (x) { return x.m; });
  }

  /* ---------- Anos da FIPE ---------- */
  function yearInfo(y) {
    var code = String(y.code), n = parseInt(code, 10);
    var zero = n === 32000;
    return { code: code, year: zero ? null : n, zero: zero, label: zero ? 'Zero km' : y.name };
  }
  function pickYear(years, ano) {
    var infos = years.map(yearInfo);
    var exact = infos.filter(function (i) { return i.year === ano; });
    if (exact.length) return exact[0];
    var real = infos.filter(function (i) { return i.year; }).sort(function (a, b) { return b.year - a.year; });
    return real[0] || infos[0] || null;
  }

  /* ---------- Escala do gráfico ---------- */
  function niceScale(min, max, count) {
    count = count || 4;
    if (!(max > min)) { var pad = Math.abs(max) * 0.05 || 1; min -= pad; max += pad; }
    var raw = (max - min) / count, mag = Math.pow(10, Math.floor(Math.log10(raw))), nrm = raw / mag;
    var step = (nrm <= 1 ? 1 : nrm <= 2 ? 2 : nrm <= 2.5 ? 2.5 : nrm <= 5 ? 5 : 10) * mag;
    var lo = Math.floor(min / step) * step, hi = Math.ceil(max / step) * step, ticks = [];
    for (var v = lo; v <= hi + step / 2; v += step) ticks.push(Math.round(v * 100) / 100);
    return { min: lo, max: hi, step: step, ticks: ticks };
  }

  return {
    PROFILES: PROFILES, ALIASES: ALIASES, TOTAL_MIN: TOTAL_MIN, TOTAL_MAX: TOTAL_MAX,
    median: median, normalize: normalize, parsePrice: parsePrice,
    kmPct: kmPct, consPct: consPct, consAvg: consAvg, analyzeComps: analyzeComps,
    compute: compute, verdict: verdict, confidence: confidence, trendFromSeries: trendFromSeries,
    parseRefMonth: parseRefMonth, monthLabel: monthLabel, normalizeSeries: normalizeSeries, mergeSeries: mergeSeries,
    matchBrands: matchBrands, rankModels: rankModels, yearInfo: yearInfo, pickYear: pickYear, niceScale: niceScale
  };
});
