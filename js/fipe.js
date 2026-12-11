/* Cliente da tabela FIPE: proxy próprio, acesso direto ou demonstração, com cache e contador de uso. */
(function () {
  'use strict';
  var CFG = window.PJ_CONFIG || {}, PJ = window.PJ;
  var DAY = 864e5, WEEK = 7 * DAY, YEAR = 365 * DAY;
  var mode = 'init', lastError = '', memory = {}, fromNet = false;

  function store() { try { return window.localStorage; } catch (e) { return null; } }
  function lsGet(k) { var s = store(); if (!s) return null; try { return JSON.parse(s.getItem(k)); } catch (e) { return null; } }
  function lsSet(k, v) { var s = store(); if (!s) return; try { s.setItem(k, JSON.stringify(v)); } catch (e) { /* armazenamento cheio ou bloqueado */ } }
  function dayKey() { return 'pj1:count:' + new Date().toISOString().slice(0, 10); }
  function bump() { lsSet(dayKey(), (lsGet(dayKey()) || 0) + 1); }
  function usage() { return { used: lsGet(dayKey()) || 0, limit: CFG.dailyLimit || 500, live: mode.indexOf('live') === 0 }; }
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function fail(msg, code) { var e = new Error(msg); e.code = code; return e; }

  function qs(q) {
    var p = [];
    for (var k in (q || {})) if (q[k] != null && q[k] !== '') p.push(encodeURIComponent(k) + '=' + encodeURIComponent(q[k]));
    return p.length ? '?' + p.join('&') : '';
  }
  function net(base, path, query) {
    var ctl = new AbortController(), timer = setTimeout(function () { ctl.abort(); }, CFG.requestTimeoutMs || 8000);
    return fetch(base + path + qs(query), { headers: { accept: 'application/json' }, signal: ctl.signal })
      .then(function (res) {
        if (res.status === 429) throw fail('Limite diário de consultas da FIPE atingido.', 'rate');
        if (!res.ok) throw fail('HTTP ' + res.status, 'http');
        return res.text();
      })
      .then(function (text) { try { return JSON.parse(text); } catch (e) { throw fail('Resposta fora do formato esperado.', 'json'); } })
      .then(function (v) { clearTimeout(timer); return v; }, function (e) { clearTimeout(timer); throw e.name === 'AbortError' ? fail('Tempo esgotado.', 'timeout') : e; });
  }
  function transport(path, query) {
    if (mode === 'demo') return window.PJ_DEMO.route(path, query);
    bump(); fromNet = true;
    return net(mode === 'live-proxy' ? CFG.proxyBase : CFG.directBase, path, query);
  }

  /* Escolhe a fonte: proxy, direto ou demonstração. */
  function init() {
    var tries = [['live-proxy', CFG.proxyBase], ['live-direct', CFG.directBase]];
    function next(i) {
      if (i >= tries.length) { mode = 'demo'; return Promise.resolve(mode); }
      if (!tries[i][1]) return next(i + 1);
      return net(tries[i][1], '/references').then(function (r) {
        if (Array.isArray(r) && r.length) { mode = tries[i][0]; return mode; }
        throw fail('Lista de referências vazia.', 'json');
      }).catch(function (e) { lastError = e.code || e.message; return next(i + 1); });
    }
    return next(0);
  }

  function cached(key, ttl, loader) {
    var k = (mode === 'demo' ? 'pj1d:' : 'pj1:') + key, hit = memory[k];
    if (hit && Date.now() - hit.t < ttl) return Promise.resolve(hit.v);
    if (mode !== 'demo') {
      var s = lsGet(k);
      if (s && Date.now() - s.t < ttl) { memory[k] = s; return Promise.resolve(s.v); }
    }
    return loader().then(function (v) {
      var rec = { t: Date.now(), v: v };
      memory[k] = rec;
      if (mode !== 'demo') lsSet(k, rec);
      return v;
    });
  }

  function items(r) {
    var arr = Array.isArray(r) ? r : (r && (r.models || r.modelos || r.items)) || [];
    return arr.map(function (x) { return { code: String(x.code != null ? x.code : x.codigo), name: x.name || x.nome || '' }; });
  }
  function vehicle(r) {
    return {
      price: PJ.parsePrice(r.price), brand: r.brand, model: r.model, modelYear: Number(r.modelYear),
      fuel: r.fuel, codeFipe: r.codeFipe, referenceMonth: r.referenceMonth, vehicleType: r.vehicleType
    };
  }

  function references() {
    return cached('refs', 6 * 36e5, function () {
      return transport('/references').then(function (r) {
        return r.map(function (x) { return { code: String(x.code != null ? x.code : x.codigo), month: x.month || x.mes || '' }; })
          .sort(function (a, b) { return Number(b.code) - Number(a.code); });
      });
    });
  }
  function latestRef() { return references().then(function (r) { return r[0] ? r[0].code : '0'; }); }
  function brands(t) { return cached('brands:' + t, WEEK, function () { return transport('/' + t + '/brands').then(items); }); }
  function models(t, b) { return cached('models:' + t + ':' + b, WEEK, function () { return transport('/' + t + '/brands/' + b + '/models').then(items); }); }
  function years(t, b, m) { return cached('years:' + t + ':' + b + ':' + m, WEEK, function () { return transport('/' + t + '/brands/' + b + '/models/' + m + '/years').then(items); }); }
  function priceByModel(t, b, m, y) {
    return latestRef().then(function (ref) {
      return cached('price:' + t + ':' + b + ':' + m + ':' + y + ':' + ref, YEAR, function () {
        return transport('/' + t + '/brands/' + b + '/models/' + m + '/years/' + y).then(vehicle);
      });
    });
  }
  function priceByCode(t, code, y, ref) {
    return (ref ? Promise.resolve(ref) : latestRef()).then(function (r) {
      return cached('pricec:' + t + ':' + code + ':' + y + ':' + r, YEAR, function () {
        return transport('/' + t + '/' + code + '/years/' + y, ref ? { reference: ref } : null).then(vehicle);
      });
    });
  }
  function history(t, code, y) {
    return latestRef().then(function (ref) {
      return cached('hist:' + t + ':' + code + ':' + y + ':' + ref, DAY, function () {
        return transport('/' + t + '/' + code + '/years/' + y + '/history').then(function (r) {
          return PJ.normalizeSeries((r && (r.priceHistory || r.history)) || []);
        });
      });
    });
  }

  /* Completa os últimos 12 meses consultando um mês por vez (respeita a cota). */
  function completeYear(t, code, y, series, onProgress, shouldStop) {
    return references().then(function (refs) {
      var have = {};
      series.forEach(function (p) { have[p.key] = true; });
      var missing = refs.slice(0, 12).filter(function (r) {
        var pm = PJ.parseRefMonth(r.month);
        return !pm || !have[pm.y * 12 + pm.m];
      });
      var points = [], i = 0;
      function step() {
        if (i >= missing.length || (shouldStop && shouldStop())) return Promise.resolve();
        var r = missing[i++];
        if (onProgress) onProgress(i, missing.length);
        fromNet = false;
        return priceByCode(t, code, y, r.code).then(function (v) {
          if (isFinite(v.price) && v.price > 0) points.push({ month: r.month, price: v.price, ref: r.code });
          return fromNet ? sleep(350) : null;
        }, function (e) { if (e.code === 'rate') throw e; }).then(step);
      }
      return step().then(function () { return PJ.mergeSeries(series, points); }, function (e) {
        e.partial = PJ.mergeSeries(series, points); throw e;
      });
    });
  }

  /* Busca por nome: a API não tem endpoint de busca. Combina marcas e modelos no navegador. */
  function search(query, max) {
    var tokens = PJ.normalize(query).split(' ').filter(Boolean);
    if (!tokens.length) return Promise.resolve({ results: [], reason: '' });
    var types = ['cars', 'motorcycles'];
    return Promise.all(types.map(brands)).then(function (all) {
      var plan = [];
      types.forEach(function (t, i) {
        var m = PJ.matchBrands(tokens, all[i]);
        m.brands.forEach(function (b) { plan.push({ type: t, brand: b, rest: m.rest }); });
      });
      plan = plan.slice(0, 4);
      if (!plan.length) return { results: [], reason: 'no-brand' };
      return Promise.all(plan.map(function (p) { return models(p.type, p.brand.code); })).then(function (lists) {
        var out = [];
        plan.forEach(function (p, i) {
          PJ.rankModels(lists[i], p.rest, 40).forEach(function (m) {
            out.push({ type: p.type, brandId: p.brand.code, brandName: p.brand.name, modelId: m.code, name: m.name });
          });
        });
        return { results: out.slice(0, max || 40), reason: out.length ? '' : 'no-model' };
      });
    });
  }

  window.PJ_FIPE = {
    init: init, mode: function () { return mode; }, lastError: function () { return lastError; }, usage: usage,
    references: references, brands: brands, models: models, years: years,
    priceByModel: priceByModel, priceByCode: priceByCode, history: history, completeYear: completeYear, search: search
  };
})();
