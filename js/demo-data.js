/* Modo demonstração: responde como a API da FIPE, com valores de EXEMPLO.
   Nada aqui vem da tabela FIPE. Serve só para mostrar o app quando a API não está acessível. */
(function () {
  'use strict';
  var CAT = {
    cars: [
      { code: '21', name: 'Fiat', models: [
        { code: '4001', name: 'Argo Drive 1.0 Flex 6V', zero: 82000 },
        { code: '4002', name: 'Mobi Like 1.0 Flex', zero: 68000 },
        { code: '4003', name: 'Strada Freedom 1.3 CD', zero: 125000 }] },
      { code: '59', name: 'VW - VolksWagen', models: [
        { code: '5001', name: 'Gol 1.0 Flex 12V 5p', zero: 72000 },
        { code: '5002', name: 'Polo Track 1.0 Flex 12V', zero: 84000 },
        { code: '5003', name: 'T-Cross 200 TSI 1.0 Flex Aut.', zero: 140000 }] },
      { code: '23', name: 'GM - Chevrolet', models: [
        { code: '6001', name: 'Onix 1.0 Flex 5p Mec.', zero: 80000 },
        { code: '6002', name: 'Onix Plus Premier 1.0 Turbo Aut.', zero: 115000 },
        { code: '6003', name: 'Tracker Premier 1.2 Turbo Aut.', zero: 160000 }] },
      { code: '26', name: 'Hyundai', models: [
        { code: '7001', name: 'HB20 Comfort 1.0 Flex 12V Mec.', zero: 84000 },
        { code: '7002', name: 'Creta Limited 1.0 Turbo Aut.', zero: 150000 }] },
      { code: '56', name: 'Toyota', models: [
        { code: '8001', name: 'Corolla XEi 2.0 Flex 16V Aut.', zero: 168000 },
        { code: '8002', name: 'Hilux CD SRV 2.8 4x4 Diesel Aut.', zero: 330000 }] }
    ],
    motorcycles: [
      { code: '25', name: 'HONDA', models: [
        { code: '9001', name: 'CG 160 START', zero: 16500 },
        { code: '9002', name: 'BIZ 125 ES', zero: 17500 },
        { code: '9003', name: 'POP 110i', zero: 13000 },
        { code: '9004', name: 'CB 300F TWISTER ABS', zero: 25500 },
        { code: '9005', name: 'PCX 160 CBS', zero: 21500 }] },
      { code: '26', name: 'YAMAHA', models: [
        { code: '9101', name: 'FAZER FZ25 ABS', zero: 22500 },
        { code: '9102', name: 'FACTOR 150 ED', zero: 15500 },
        { code: '9103', name: 'XTZ 150 CROSSER ED', zero: 19500 },
        { code: '9104', name: 'NMAX 160 ABS', zero: 20500 }] }
    ]
  };
  var MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

  function brl(n) { return 'R$ ' + Math.round(n / 10) * 10 + ''; }
  function fmt(n) {
    var s = String(Math.round(n / 10) * 10), out = '';
    while (s.length > 3) { out = '.' + s.slice(-3) + out; s = s.slice(0, -3); }
    return 'R$ ' + s + out + ',00';
  }
  function hash(str) { var h = 7; for (var i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) % 9973; return h; }
  function nowRef() { var d = new Date(); return { y: d.getFullYear(), m: d.getMonth() }; }
  function refCode(y, m) { return 300 + (y - 2020) * 12 + m; }
  function refList() {
    var n = nowRef(), out = [];
    for (var k = 0; k < 14; k++) {
      var idx = n.y * 12 + n.m - k, y = Math.floor(idx / 12), m = idx % 12;
      out.push({ code: String(refCode(y, m)), month: MONTHS[m] + ' de ' + y });
    }
    return out;
  }
  function findModel(t, mcode) {
    for (var i = 0; i < CAT[t].length; i++) for (var j = 0; j < CAT[t][i].models.length; j++)
      if (CAT[t][i].models[j].code === mcode) return { brand: CAT[t][i], model: CAT[t][i].models[j] };
    return null;
  }
  function priceFor(t, model, year, monthsAgo) {
    var age = Math.max(nowRef().y - year, 0), rate = t === 'cars' ? 0.89 : 0.88;
    var now = model.zero * Math.pow(rate, age);
    var seed = hash(model.code);
    var drift = 1 + (t === 'cars' ? 0.0045 : 0.003) * monthsAgo + 0.006 * Math.sin(monthsAgo * 1.3 + seed);
    return now * drift;
  }
  function vehicleJson(t, found, yearId, monthsAgo, refText) {
    var year = parseInt(yearId, 10), zero = year === 32000;
    var y = zero ? nowRef().y : year;
    return {
      price: fmt(priceFor(t, found.model, y, monthsAgo)), brand: found.brand.name, model: found.model.name,
      modelYear: zero ? 32000 : year, fuel: 'Gasolina', fuelAcronym: 'G', codeFipe: 'EX-' + found.model.code,
      referenceMonth: refText, vehicleType: t === 'cars' ? 1 : 2
    };
  }
  function monthsAgoFromRef(code) {
    var latest = Number(refList()[0].code);
    return code ? Math.max(latest - Number(code), 0) : 0;
  }
  function refText(code) {
    var r = refList().filter(function (x) { return x.code === String(code || refList()[0].code); })[0];
    return r ? r.month : refList()[0].month;
  }

  function route(path, query) {
    var m, t, r;
    if (path === '/references') return Promise.resolve(refList());
    if ((m = /^\/(cars|motorcycles)\/brands$/.exec(path)))
      return Promise.resolve(CAT[m[1]].map(function (b) { return { code: b.code, name: b.name }; }));
    if ((m = /^\/(cars|motorcycles)\/brands\/([\w-]+)\/models$/.exec(path))) {
      var b = CAT[m[1]].filter(function (x) { return x.code === m[2]; })[0];
      return Promise.resolve(b ? b.models.map(function (x) { return { code: x.code, name: x.name }; }) : []);
    }
    if ((m = /^\/(cars|motorcycles)\/brands\/([\w-]+)\/models\/([\w-]+)\/years$/.exec(path))) {
      var ys = [{ code: '32000-1', name: '32000 Gasolina' }], n = nowRef().y;
      for (var y = n; y >= n - 9; y--) ys.push({ code: y + '-1', name: y + ' Gasolina' });
      return Promise.resolve(ys);
    }
    if ((m = /^\/(cars|motorcycles)\/brands\/([\w-]+)\/models\/([\w-]+)\/years\/([\w-]+)$/.exec(path))) {
      r = findModel(m[1], m[3]);
      return r ? Promise.resolve(vehicleJson(m[1], r, m[4], 0, refText())) : Promise.reject(Object.assign(new Error('não encontrado'), { code: 'http' }));
    }
    if ((m = /^\/(cars|motorcycles)\/([\w-]+)\/years\/([\w-]+)\/history$/.exec(path))) {
      t = m[1]; r = findModel(t, m[2].replace('EX-', ''));
      if (!r) return Promise.reject(Object.assign(new Error('não encontrado'), { code: 'http' }));
      var v = vehicleJson(t, r, m[3], 0, refText()), refs = refList().slice(0, 3);
      v.priceHistory = refs.map(function (x) {
        var yr = parseInt(m[3], 10); yr = yr === 32000 ? nowRef().y : yr;
        return { month: x.month, price: fmt(priceFor(t, r.model, yr, monthsAgoFromRef(x.code))), reference: x.code };
      });
      return Promise.resolve(v);
    }
    if ((m = /^\/(cars|motorcycles)\/([\w-]+)\/years\/([\w-]+)$/.exec(path))) {
      t = m[1]; r = findModel(t, m[2].replace('EX-', ''));
      var ref = query && query.reference;
      return r ? Promise.resolve(vehicleJson(t, r, m[3], monthsAgoFromRef(ref), refText(ref))) : Promise.reject(Object.assign(new Error('não encontrado'), { code: 'http' }));
    }
    return Promise.reject(Object.assign(new Error('rota desconhecida'), { code: 'http' }));
  }
  window.PJ_DEMO = { route: route };
})();
