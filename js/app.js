/* Preço Justo: interface. A lógica de cálculo está em core.js e o acesso à FIPE em fipe.js. */
(function () {
  'use strict';
  var PJ = window.PJ, F = window.PJ_FIPE, PR = PJ.PROFILES;
  var BASE_YEAR = new Date().getFullYear();
  var NOTAS = ['Ruim', 'Regular', 'Bom', 'Muito bom', 'Excelente'];
  var DEFAULTS = { mec: 4, lat: 3, pneus: 3, int: 4, motor: 4, freios: 4, pneusm: 3, pint: 3, ele: 4 };
  var CH = { W: 640, H: 290, l: 58, r: 26, t: 16, b: 30 };
  var SAVE_KEY = 'pj1:saved', MAX_SAVED = 20, MAX_COMPS = 8;

  function $(id) { return document.getElementById(id); }
  var brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
  function money(n) { return brl.format(Math.round(n)); }
  function signed(n) { return (n > 0 ? '+' : n < 0 ? '−' : '') + brl.format(Math.abs(Math.round(n))); }
  function pctTxt(p) { var v = Math.round(p * 10) / 10; return (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(1).replace('.', ',') + '%'; }
  function fmtInt(n) { return Math.round(n).toLocaleString('pt-BR'); }
  function fmtK(v) { return v >= 1000 ? (v / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' mil' : String(Math.round(v)); }
  function num(id) { var v = parseFloat($(id).value); return isFinite(v) ? v : 0; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function cap(s) { s = String(s || ''); return s.charAt(0).toUpperCase() + s.slice(1); }
  function cleanBrand(n) {
    var b = String(n || '').split(' - ').pop();
    return b === b.toUpperCase() ? b.charAt(0) + b.slice(1).toLowerCase() : b;
  }
  function type() { return $('tMoto').checked ? 'moto' : 'car'; }
  function mode() { return $('modeSell').checked ? 'sell' : 'buy'; }
  function store() { try { return window.localStorage; } catch (e) { return null; } }

  var V = { picked: null, series: [], trend: null, fipeSource: 'demo', sample: true, trendAuto: true, loadId: 0, ready: null, last: null, showTable: false, completing: false };
  var cons = {}, hist = { revisoes: true };
  var comps = [{ price: 65500, km: 76000 }, { price: 67900, km: 70000 }, { price: 64200, km: 85000 }];

  /* ---------- Fonte de dados ---------- */
  var REASONS = { json: 'resposta inesperada', http: 'o servidor recusou a consulta', timeout: 'tempo esgotado', rate: 'limite diário atingido' };
  function reasonText(c) { return REASONS[c] || 'sem acesso à API'; }
  function renderSource() {
    var m = F.mode(), el = $('source'), u = F.usage();
    if (m === 'init') { el.className = 'source'; el.innerHTML = '<span class="dot"></span><p>Conectando à tabela FIPE…</p>'; return; }
    if (m === 'demo') {
      el.className = 'source demo';
      el.innerHTML = '<span class="dot"></span><p><b>Modo demonstração.</b> Os veículos e valores desta tela são de exemplo e não vêm da tabela FIPE. Com o app publicado e a API acessível, a busca traz a FIPE real do mês.' +
        (F.lastError() ? ' <span class="use">(motivo: ' + esc(reasonText(F.lastError())) + ')</span>' : '') + '</p>';
      return;
    }
    el.className = 'source live';
    el.innerHTML = '<span class="dot"></span><p><b>FIPE ao vivo.</b> ' + (m === 'live-proxy' ? 'Consultas pelo servidor do app, com cache.' : 'Consulta direta pelo navegador.') +
      (m === 'live-direct' ? ' <span class="use">Consultas hoje: ' + u.used + ' de ' + u.limit + '.</span>' : '') + '</p>';
  }
  function errMsg(e) {
    if (e && e.code === 'rate') return 'Limite diário de consultas da FIPE atingido. Digite o valor manualmente ou tente amanhã.';
    if (e && e.code === 'http') return 'Essa combinação de ano e versão não foi encontrada na FIPE.';
    return 'Não foi possível consultar a FIPE agora. Digite o valor manualmente.';
  }
  function setBadge(kind, tag, msg) {
    var b = $('fipeBadge');
    b.className = 'badge ' + kind;
    b.innerHTML = tag ? '<span class="tag">' + esc(tag) + '</span><span>' + esc(msg) + '</span>' : '';
  }
  function showSourceBadge() {
    var p = V.picked;
    if (V.fipeSource === 'manual') setBadge('manual', 'Manual', 'Valor digitado por você.');
    else if (V.fipeSource === 'live' && p) setBadge('live', 'FIPE', cap(p.refMonth || '') + ' · cód. ' + (p.codeFipe || ''));
    else if (V.fipeSource === 'demo') setBadge('', 'Exemplo', 'Valor de exemplo, fora da tabela FIPE.');
  }

  /* ---------- Conservação, histórico e anúncios ---------- */
  function renderSliders() {
    var p = PR[type()];
    $('sliders').innerHTML = p.sliders.map(function (s) {
      if (!cons[s.id]) cons[s.id] = DEFAULTS[s.id] || 4;
      return '<div class="slider"><div class="top"><label class="lbl" for="s_' + s.id + '">' + esc(s.label) + '</label><span class="val" id="v_' + s.id + '"></span></div>' +
        '<input type="range" id="s_' + s.id + '" data-id="' + s.id + '" min="1" max="5" step="1" value="' + cons[s.id] + '">' +
        '<small>' + esc(s.help) + ' Peso ' + Math.round(s.w * 100) + '%.</small></div>';
    }).join('');
  }
  function renderHist() {
    var box = $('hist');
    box.innerHTML = '';
    PR[type()].hist.forEach(function (h) {
      var l = document.createElement('label'); l.className = 'check'; l.setAttribute('for', 'h_' + h.id);
      var cb = document.createElement('input'); cb.type = 'checkbox'; cb.id = 'h_' + h.id; cb.dataset.id = h.id; cb.checked = !!hist[h.id];
      var t = document.createElement('span'); t.className = 't'; t.textContent = h.label;
      var p = document.createElement('span'); p.className = 'p ' + (h.pct > 0 ? 'pos' : 'neg'); p.textContent = pctTxt(h.pct);
      l.appendChild(cb); l.appendChild(t); l.appendChild(p); box.appendChild(l);
    });
  }
  function renderComps() {
    $('comps').innerHTML = comps.map(function (c, i) {
      return '<div class="comp"><div class="field"><label for="cp_' + i + '">Anúncio ' + (i + 1) + ': preço (R$)</label><input type="number" id="cp_' + i + '" data-i="' + i + '" data-f="price" inputmode="decimal" min="0" step="100" value="' + esc(c.price) + '"></div>' +
        '<div class="field"><label for="ck_' + i + '">Quilometragem</label><input type="number" id="ck_' + i + '" data-i="' + i + '" data-f="km" inputmode="numeric" min="0" step="1000" value="' + esc(c.km) + '"></div>' +
        '<button type="button" class="ghost" data-remove="' + i + '" aria-label="Remover anúncio ' + (i + 1) + '">Remover</button>' +
        '<div class="info" id="ci_' + i + '"></div></div>';
    }).join('');
    $('addComp').disabled = comps.length >= MAX_COMPS;
  }

  /* ---------- Estado e cálculo ---------- */
  function readState() {
    var h = {}; PR[type()].hist.forEach(function (x) { h[x.id] = !!hist[x.id]; });
    return {
      type: type(), mode: mode(), ano: num('ano') || BASE_YEAR, km: num('km'), fipe: num('fipe'), ask: num('ask'),
      cons: cons, hist: h, trend: num('trend'), liq: num('liq'),
      comps: comps.map(function (c) { return { price: parseFloat(c.price) || 0, km: parseFloat(c.km) || 0 }; }).filter(function (c) { return c.price > 0; }),
      repairs: num('repairs'), debts: num('debts'), margin: num('margin'), baseYear: BASE_YEAR,
      fipeSource: V.fipeSource, seriesLen: V.series.length
    };
  }

  var lastSummary = '';
  function render() {
    var s = readState(), r = PJ.compute(s), sell = s.mode === 'sell';
    V.last = { s: s, r: r };
    PR[s.type].sliders.forEach(function (sl) { var el = $('v_' + sl.id); if (el) el.textContent = cons[sl.id] + ' · ' + NOTAS[cons[sl.id] - 1]; });
    $('kmNote').textContent = 'Esperado para o ano: ' + fmtInt(r.esperado) + ' km' + (r.kmInformed ? '' : ' (não informada)');
    $('askLabel').textContent = sell ? 'Seu preço de anúncio (R$)' : 'Preço pedido (R$)';
    $('fairLabel').textContent = sell ? 'Preço justo para vender' : 'Preço justo para pagar';
    $('dockLabel').textContent = sell ? 'Preço justo (venda)' : 'Preço justo';
    $('fair').textContent = money(r.fair);
    $('dockFair').textContent = money(r.fair);
    $('rangeTxt').textContent = money(r.low) + ' a ' + money(r.high);
    $('totalAdj').textContent = pctTxt(r.totalPct);
    $('resale').textContent = money(r.resale);
    $('resaleStat').hidden = sell;
    $('stats').className = 'stats' + (sell ? ' single' : '');

    var st = sell ? [['Anunciar por', r.strategy.sell.list], ['Fechar bem em', r.strategy.sell.target], ['Não venda abaixo de', r.strategy.sell.floor]]
                  : [['Abrir a oferta em', r.strategy.buy.open], ['Alvo de fechamento', r.strategy.buy.target], ['Não passe de', r.strategy.buy.cap]];
    $('strategy').innerHTML = st.map(function (x) { return '<div class="st"><div class="k">' + x[0] + '</div><div class="v">' + money(x[1]) + '</div></div>'; }).join('');

    var v = PJ.verdict(r.gap, s.mode), dp = $('dockPill');
    $('verdictBox').hidden = !v;
    if (v) {
      $('verdictPill').className = 'pill ' + v.cls; $('verdictPill').textContent = v.t;
      $('gapTxt').textContent = (sell ? 'Seu preço ' : 'Pedido ') + money(s.ask) + ' (' + pctTxt(r.gap) + ' sobre o justo)';
      $('verdictMsg').textContent = v.m;
      dp.className = 'pill ' + v.cls; dp.textContent = v.t;
    } else { dp.className = 'pill none'; dp.textContent = sell ? 'Sem preço de anúncio' : 'Sem preço pedido'; }

    /* Régua: onde o preço pedido cai em relação à faixa de negociação. */
    var gg = $('gauge'), hasAsk = s.ask > 0;
    gg.hidden = !(r.fair > 0);
    if (r.fair > 0) {
      var glo = Math.min(r.low, hasAsk ? s.ask : r.low) * 0.97, ghi = Math.max(r.high, hasAsk ? s.ask : r.high) * 1.03;
      var gp = function (x) { return Math.max(0, Math.min(100, (x - glo) / (ghi - glo) * 100)); };
      $('gZone').style.left = gp(r.low) + '%'; $('gZone').style.width = (gp(r.high) - gp(r.low)) + '%';
      $('gFair').style.left = gp(r.fair) + '%';
      $('gAsk').hidden = !hasAsk;
      if (hasAsk) { $('gAsk').style.left = gp(s.ask) + '%'; $('gAskTxt').textContent = (sell ? 'Seu preço ' : 'Pedido ') + money(s.ask); }
      $('gLo').textContent = money(r.low); $('gHi').textContent = money(r.high);
    }

    var c = r.confidence, cc = c.level === 'alta' ? 'pos' : c.level === 'média' ? 'warn' : 'neg';
    $('confPill').className = 'pill ' + cc; $('confPill').textContent = c.level;
    $('confBar').style.width = c.score + '%';
    $('confTip').textContent = c.tips.length ? c.tips.slice(0, 2).join(' ') : 'Estimativa feita com dados completos.';

    renderBreakdown(s, r);
    renderCompInfo(r);
    drawChart();
    updateCompleteBtn();
    lastSummary = buildSummary(s, r);
  }

  function renderBreakdown(s, r) {
    var rows = [], scale = 20;
    function bar(cls, pct) { return '<div class="bar">' + (cls ? '<b class="' + cls + '" style="width:' + (Math.min(Math.abs(pct) / scale, 1) * 50) + '%"></b>' : '') + '</div>'; }
    rows.push('<div class="r tot"><div class="n">Valor na FIPE</div><div class="a">' + money(s.fipe) + '</div></div>');
    r.rows.forEach(function (x) {
      var val = s.fipe * x.pct / 100, cls = x.pct > 0.04 ? 'pos' : x.pct < -0.04 ? 'neg' : '';
      var note = x.key === 'km' ? (r.kmInformed ? fmtInt(s.km) + ' km, esperado ' + fmtInt(r.esperado) : 'Quilometragem não informada')
        : x.key === 'cons' ? 'Nota média ' + r.avg.toFixed(2).replace('.', ',') + ' de 5' : '';
      rows.push('<div class="r"><div class="n">' + esc(x.label) + (note ? '<em>' + esc(note) + '</em>' : '') + '</div><div class="a ' + cls + '">' + signed(val) + '<i>' + pctTxt(x.pct) + '</i></div>' + bar(cls, x.pct) + '</div>');
    });
    if (r.comps.used > 0) {
      var cc = r.compVal > 1 ? 'pos' : r.compVal < -1 ? 'neg' : '', cp = r.compVal / (s.fipe || 1) * 100;
      rows.push('<div class="r"><div class="n">Anúncios comparáveis<em>' + r.comps.used + ' de ' + r.comps.n + ' no cálculo · peso ' + Math.round(r.comps.weight * 100) + '%</em></div><div class="a ' + cc + '">' + signed(r.compVal) + '<i>' + pctTxt(cp) + '</i></div>' + bar(cc, cp) + '</div>');
    }
    if (r.repairs > 0) rows.push('<div class="r"><div class="n">Reparos e revisão</div><div class="a neg">' + signed(-r.repairs) + '</div></div>');
    if (r.debts > 0) rows.push('<div class="r"><div class="n">Débitos a quitar</div><div class="a neg">' + signed(-r.debts) + '</div></div>');
    if (r.clamped) rows.push('<div class="r"><div class="n"><em>Ajuste total limitado a ' + pctTxt(r.totalPct) + ' da FIPE</em></div><div class="a"></div></div>');
    rows.push('<div class="r tot"><div class="n">Preço justo</div><div class="a">' + money(r.fair) + '</div></div>');
    $('breakdown').innerHTML = rows.join('');
  }
  function renderCompInfo(r) {
    var k = 0;
    comps.forEach(function (c, i) {
      var el = $('ci_' + i); if (!el) return;
      if (parseFloat(c.price) > 0) {
        var it = r.comps.items[k++];
        el.className = 'info' + (it.excluded ? ' out' : '');
        el.textContent = it.excluded ? 'Fora do cálculo: muito distante da mediana.' : 'Equivale a ' + money(it.adj) + ' com a quilometragem deste veículo.';
      } else { el.textContent = ''; el.className = 'info'; }
    });
    $('compsNote').textContent = r.comps.n ? r.comps.used + ' de ' + r.comps.n + ' no cálculo, peso ' + Math.round(r.comps.weight * 100) + '%.' : 'Nenhum anúncio. Com 3 ou mais o resultado fica mais firme.';
  }
  function buildSummary(s, r) {
    var nome = $('modelo').value.trim() || 'Veículo';
    return [
      (s.mode === 'sell' ? 'Venda: ' : 'Compra: ') + nome + ' ' + s.ano + (s.km > 0 ? ', ' + fmtInt(s.km) + ' km' : ''),
      'FIPE: ' + money(s.fipe) + (V.fipeSource === 'live' && V.picked ? ' (' + cap(V.picked.refMonth || '') + ')' : V.fipeSource === 'demo' ? ' (exemplo)' : ''),
      'Preço justo: ' + money(r.fair) + ' (faixa ' + money(r.low) + ' a ' + money(r.high) + ')',
      s.ask > 0 ? (s.mode === 'sell' ? 'Meu preço: ' : 'Preço pedido: ') + money(s.ask) + ' (' + pctTxt(r.gap) + ' sobre o justo)' : '',
      'Ajustes: km ' + pctTxt(r.rows[0].pct) + ', conservação ' + pctTxt(r.rows[1].pct) + ', histórico ' + pctTxt(r.rows[2].pct) + ', tendência ' + pctTxt(r.rows[3].pct) + ', revenda ' + pctTxt(r.rows[4].pct),
      r.comps.n ? 'Anúncios: ' + r.comps.used + ' de ' + r.comps.n + ' no cálculo' : '',
      r.repairs > 0 ? 'Reparos: ' + money(r.repairs) : '', r.debts > 0 ? 'Débitos: ' + money(r.debts) : '',
      'Confiança: ' + r.confidence.level
    ].filter(Boolean).join('\n');
  }

  /* ---------- Gráfico da FIPE ---------- */
  function geom(n, nice) {
    var pw = CH.W - CH.l - CH.r, ph = CH.H - CH.t - CH.b;
    return {
      pw: pw, ph: ph,
      x: function (i) { return CH.l + (n === 1 ? 0 : i * pw / (n - 1)); },
      y: function (v) { return CH.t + ph * (1 - (v - nice.min) / (nice.max - nice.min)); }
    };
  }
  function drawChart() {
    var box = $('chartBox'), ser = V.series, n = ser.length, sell = mode() === 'sell';
    $('tableBtn').hidden = n < 2;
    if (n < 2) {
      box.innerHTML = '<div class="chartempty">' + (V.picked ? 'A FIPE não devolveu meses suficientes para este veículo.' : 'Escolha um veículo na busca para ver a evolução da FIPE nos últimos meses.') + '</div>';
      $('chartStats').innerHTML = ''; $('chartTable').hidden = true;
      $('chartMeta').textContent = 'Escolha um veículo para ver os últimos meses da tabela.';
      $('chartStatus').textContent = '';
      return;
    }
    /* O desenho usa a largura real da caixa, para os textos manterem o tamanho no celular. */
    CH.W = Math.max(300, Math.min(720, Math.round(box.clientWidth) || 640));
    CH.H = CH.W < 480 ? 240 : 290;
    var s = V.last.s, r = V.last.r, lastP = ser[n - 1].price;
    var prices = ser.map(function (p) { return p.price; }), mn0 = Math.min.apply(null, prices), mx0 = Math.max.apply(null, prices);
    var spread = Math.max(mx0 - mn0, lastP * 0.02);
    /* Preço pedido e preço justo só entram no gráfico se não achatarem a curva da FIPE. */
    function reach(v) { return v > 0 && v >= mn0 - spread && v <= mx0 + spread; }
    var refs = [], hidden = [];
    [{ cls: 'ask', v: s.ask, t: (sell ? 'Seu preço ' : 'Pedido ') + money(s.ask) }, { cls: 'fair', v: r.fair, t: 'Justo ' + money(r.fair) }].forEach(function (x) {
      if (reach(x.v)) refs.push(x); else if (x.v > 0) hidden.push(x.t);
    });
    var vals = prices.concat(refs.map(function (x) { return x.v; }));
    var nice = PJ.niceScale(Math.min.apply(null, vals), Math.max.apply(null, vals), 4), g = geom(n, nice);
    V.geo = g;
    var out = [];
    out.push('<svg viewBox="0 0 ' + CH.W + ' ' + CH.H + '" role="img" aria-label="Evolução da FIPE de ' + esc(ser[0].label) + ' a ' + esc(ser[n - 1].label) + ': de ' + money(ser[0].price) + ' para ' + money(lastP) + '">');
    nice.ticks.forEach(function (t) {
      var y = g.y(t);
      out.push('<line class="gridline" x1="' + CH.l + '" x2="' + (CH.W - CH.r) + '" y1="' + y.toFixed(1) + '" y2="' + y.toFixed(1) + '"/><text class="axis" x="' + (CH.l - 8) + '" y="' + (y + 4).toFixed(1) + '" text-anchor="end">' + fmtK(t) + '</text>');
    });
    var step = Math.ceil(n / 6);
    for (var i = n - 1; i >= 0; i -= step) out.push('<text class="axis" x="' + g.x(i).toFixed(1) + '" y="' + (CH.H - 8) + '" text-anchor="middle">' + esc(ser[i].label) + '</text>');
    var line = ser.map(function (p, i) { return (i ? 'L' : 'M') + g.x(i).toFixed(1) + ' ' + g.y(p.price).toFixed(1); }).join(' ');
    var base = g.y(nice.min).toFixed(1);
    out.push('<path class="area" d="' + line + ' L' + g.x(n - 1).toFixed(1) + ' ' + base + ' L' + g.x(0).toFixed(1) + ' ' + base + ' Z"/>');
    refs.forEach(function (x, k) {
      var y = g.y(x.v), close = refs.length === 2 && Math.abs(g.y(refs[0].v) - g.y(refs[1].v)) < 16;
      var ly = (close && k === 1) ? y + 15 : y - 6;
      out.push('<line class="refline ' + x.cls + '" x1="' + CH.l + '" x2="' + (CH.W - CH.r) + '" y1="' + y.toFixed(1) + '" y2="' + y.toFixed(1) + '"/><text class="reflabel" x="' + (CH.l + 6) + '" y="' + ly.toFixed(1) + '">' + esc(x.t) + '</text>');
    });
    out.push('<path class="line" d="' + line + '"/>');
    out.push('<circle class="end" cx="' + g.x(n - 1).toFixed(1) + '" cy="' + g.y(lastP).toFixed(1) + '" r="5"/>');
    var ey = g.y(lastP), below = ser[n - 2].price > lastP && ey + 22 < CH.H - CH.b;
    out.push('<text class="endlabel" x="' + (g.x(n - 1) - 9).toFixed(1) + '" y="' + (below ? ey + 20 : ey - 11).toFixed(1) + '" text-anchor="end">' + money(lastP) + '</text>');
    out.push('<g class="cross" id="cross" style="display:none"><line id="crossLine" x1="0" x2="0" y1="' + CH.t + '" y2="' + (CH.t + g.ph) + '"/><circle id="crossDot" cx="0" cy="0" r="5"/></g>');
    out.push('<rect id="hit" x="' + CH.l + '" y="0" width="' + g.pw + '" height="' + CH.H + '" fill="transparent"/></svg>');
    out.push('<div class="tip" id="tip" hidden></div>');
    box.innerHTML = out.join('');
    drawStats(ser);
    drawTable(ser);
    $('chartMeta').textContent = (V.fipeSource === 'demo' ? 'Histórico simulado a partir de valores de exemplo. ' : '') + n + (n === 1 ? ' mês' : ' meses') + ' de ' + ser[0].label + ' a ' + ser[n - 1].label + '.';
    var msg = '';
    if (V.fipeSource === 'demo') msg = 'Dados de exemplo. Na versão publicada, o gráfico mostra a FIPE real.';
    else if (n < 12) msg = 'A API gratuita traz poucos meses. Use “Completar o ano” para buscar os demais, um mês por consulta.';
    if (hidden.length) msg += (msg ? ' ' : '') + hidden.join(' e ') + ' ' + (hidden.length > 1 ? 'ficam fora' : 'fica fora') + ' da faixa do gráfico.';
    if (!V.completing) $('chartStatus').textContent = msg;
  }
  function drawStats(ser) {
    var n = ser.length, t = V.trend || PJ.trendFromSeries(ser), prices = ser.map(function (p) { return p.price; });
    var mn = Math.min.apply(null, prices), mx = Math.max.apply(null, prices);
    var mnP = ser[prices.indexOf(mn)], mxP = ser[prices.indexOf(mx)];
    function cell(k, v, cls) { return '<div class="cstat"><div class="k">' + k + '</div><div class="v ' + (cls || '') + '">' + v + '</div></div>'; }
    $('chartStats').innerHTML =
      (t ? cell('Últimos ' + t.months + ' meses', pctTxt(t.pct), t.pct > 0.05 ? 'pos' : t.pct < -0.05 ? 'neg' : '') + cell('No período (' + t.monthsTotal + ' meses)', pctTxt(t.pctTotal), t.pctTotal > 0.05 ? 'pos' : t.pctTotal < -0.05 ? 'neg' : '') : '') +
      cell('Mínima (' + esc(mnP.label) + ')', money(mn)) + cell('Máxima (' + esc(mxP.label) + ')', money(mx));
  }
  function drawTable(ser) {
    var rows = ser.map(function (p, i) {
      var d = i ? (p.price - ser[i - 1].price) / ser[i - 1].price * 100 : null;
      return '<tr><td>' + esc(cap(p.month || p.label)) + '</td><td>' + money(p.price) + '</td><td>' + (d === null ? '—' : pctTxt(d)) + '</td></tr>';
    }).reverse().join('');
    $('chartTable').innerHTML = '<table class="mt"><thead><tr><th>Mês</th><th>Valor</th><th>Variação</th></tr></thead><tbody>' + rows + '</tbody></table>';
    $('chartTable').hidden = !V.showTable;
  }
  function hoverAt(i) {
    var ser = V.series, n = ser.length; if (n < 2) return;
    i = Math.max(0, Math.min(n - 1, i));
    var cross = $('cross'), tip = $('tip'); if (!cross || !tip) return;
    var g = V.geo; if (!g) return;
    var x = g.x(i), y = g.y(ser[i].price);
    cross.style.display = '';
    $('crossLine').setAttribute('x1', x); $('crossLine').setAttribute('x2', x);
    $('crossDot').setAttribute('cx', x); $('crossDot').setAttribute('cy', y);
    var d = i ? (ser[i].price - ser[i - 1].price) / ser[i - 1].price * 100 : null;
    tip.innerHTML = '<span>' + esc(cap(ser[i].month || ser[i].label)) + '</span><b>' + money(ser[i].price) + '</b><span>' + (d === null ? 'Primeiro mês' : pctTxt(d) + ' sobre o mês anterior') + '</span>';
    tip.hidden = false;
    tip.style.left = Math.max(14, Math.min(86, x / CH.W * 100)) + '%';
    V.hover = i;
  }
  function hoverOff() { var c = $('cross'), t = $('tip'); if (c) c.style.display = 'none'; if (t) t.hidden = true; V.hover = -1; }
  $('chartBox').addEventListener('pointermove', function (e) {
    var svg = this.querySelector('svg'); if (!svg || V.series.length < 2) return;
    var rect = svg.getBoundingClientRect(), vx = (e.clientX - rect.left) / rect.width * CH.W, pw = CH.W - CH.l - CH.r;
    hoverAt(Math.round((vx - CH.l) / (pw / (V.series.length - 1))));
  });
  $('chartBox').addEventListener('pointerleave', hoverOff);
  $('chartBox').addEventListener('blur', hoverOff);
  $('chartBox').addEventListener('keydown', function (e) {
    if (V.series.length < 2) return;
    var cur = V.hover < 0 ? V.series.length : V.hover;
    if (e.key === 'ArrowLeft') { hoverAt(cur - 1); e.preventDefault(); }
    else if (e.key === 'ArrowRight') { hoverAt(cur + 1); e.preventDefault(); }
    else if (e.key === 'Escape') hoverOff();
  });
  var resizeTimer = null, lastW = 0;
  window.addEventListener('resize', function () {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () {
      var w = Math.round($('chartBox').clientWidth);
      if (w !== lastW && V.last) { lastW = w; drawChart(); }
    }, 150);
  });
  $('tableBtn').addEventListener('click', function () {
    V.showTable = !V.showTable;
    this.setAttribute('aria-pressed', String(V.showTable));
    this.textContent = V.showTable ? 'Ocultar tabela' : 'Ver como tabela';
    $('chartTable').hidden = !V.showTable || V.series.length < 2;
  });

  function updateCompleteBtn() {
    var b = $('completeBtn'), missing = 12 - V.series.length;
    b.hidden = !(V.picked && V.picked.codeFipe && missing > 0) || V.completing;
    if (!b.hidden) b.textContent = 'Completar o ano (faltam ' + missing + ')';
  }
  $('completeBtn').addEventListener('click', async function () {
    var p = V.picked, id = V.loadId; if (!p || V.completing) return;
    V.completing = true; this.hidden = true;
    try {
      var merged = await F.completeYear(p.type, p.codeFipe, p.yearCode, V.series, function (i, n) {
        $('chartStatus').textContent = 'Buscando mês ' + i + ' de ' + n + '…';
      }, function () { return id !== V.loadId; });
      if (id === V.loadId) { V.series = merged; $('chartStatus').textContent = ''; }
    } catch (e) {
      if (e.partial && id === V.loadId) V.series = e.partial;
      $('chartStatus').textContent = errMsg(e);
    }
    V.completing = false;
    if (id === V.loadId) { applyTrend(); render(); }
    renderSource();
  });

  /* ---------- Tendência sugerida pela FIPE ---------- */
  var TREND_LABEL = { '4': 'em alta forte', '2': 'em alta', '0': 'estável', '-2': 'em queda', '-4': 'em queda forte' };
  function applyTrend() {
    V.trend = PJ.trendFromSeries(V.series);
    if (V.trend && V.trendAuto) $('trend').value = String(V.trend.bucket);
    updateTrendNote();
  }
  function updateTrendNote() {
    var t = V.trend, note = $('trendNote'), use = $('trendUse');
    if (!t) { note.textContent = 'Com o gráfico da FIPE carregado, a tendência é sugerida automaticamente.'; use.hidden = true; return; }
    var txt = 'FIPE em ' + (t.pct >= 0 ? 'alta' : 'queda') + ' de ' + Math.abs(t.pct).toFixed(1).replace('.', ',') + '% nos últimos ' + t.months + ' meses.';
    if (V.trendAuto) { note.textContent = 'Sugerido pela FIPE. ' + txt; use.hidden = true; }
    else { note.textContent = 'Você alterou manualmente. ' + txt; use.hidden = false; use.textContent = 'Usar a sugestão (' + TREND_LABEL[String(t.bucket)] + ')'; }
  }
  $('trend').addEventListener('change', function () { V.trendAuto = false; updateTrendNote(); });
  $('trendUse').addEventListener('click', function () { V.trendAuto = true; applyTrend(); render(); });

  /* ---------- Busca e seleção do veículo ---------- */
  var searchSeq = 0, active = -1, shown = [], debounce = null, warmed = false;
  function closeResults() { $('results').hidden = true; $('q').setAttribute('aria-expanded', 'false'); $('q').removeAttribute('aria-activedescendant'); active = -1; }
  function setActive(i) {
    active = i;
    var items = $('results').querySelectorAll('li[data-i]');
    items.forEach(function (li) { li.setAttribute('aria-selected', String(+li.dataset.i === i)); });
    var cur = items[i];
    if (cur) { $('q').setAttribute('aria-activedescendant', cur.id); cur.scrollIntoView({ block: 'nearest' }); }
  }
  function showResults(out) {
    shown = out.results; var ul = $('results');
    if (!shown.length) {
      ul.innerHTML = '<li class="none" role="presentation">' + (out.reason === 'no-brand'
        ? 'Não achei essa marca. Digite a marca, como “honda” ou “fiat”, ou um modelo conhecido, como “onix”.'
        : 'Achei a marca, mas nenhum modelo com esse nome. Tente com menos palavras.') + '</li>';
      $('searchNote').textContent = '';
    } else {
      ul.innerHTML = shown.map(function (m, i) {
        return '<li role="option" id="opt-' + i + '" data-i="' + i + '" aria-selected="false"><span class="nm">' + esc(m.name) + '</span><span class="meta">' + esc(cleanBrand(m.brandName)) + ' · ' + (m.type === 'cars' ? 'Carro' : 'Moto') + '</span></li>';
      }).join('');
      $('searchNote').textContent = shown.length + (shown.length === 1 ? ' resultado' : ' resultados') + '. Use as setas e Enter, ou toque no veículo.';
    }
    ul.hidden = false; $('q').setAttribute('aria-expanded', 'true'); active = -1;
  }
  async function doSearch() {
    var q = $('q').value.trim(), seq = ++searchSeq;
    if (q.length < 2) { closeResults(); $('searchNote').textContent = ''; return; }
    $('searchNote').textContent = 'Buscando…';
    try {
      await V.ready;
      var out = await F.search(q, 40);
      if (seq !== searchSeq) return;
      showResults(out);
    } catch (e) {
      if (seq !== searchSeq) return;
      closeResults(); $('searchNote').textContent = errMsg(e);
    }
    renderSource();
  }
  $('q').addEventListener('focus', function () {
    if (warmed) return; warmed = true;
    V.ready.then(function () { return Promise.all([F.brands('cars'), F.brands('motorcycles')]); }).then(renderSource, function () { warmed = false; });
  });
  $('q').addEventListener('input', function () { clearTimeout(debounce); debounce = setTimeout(doSearch, 180); });
  $('q').addEventListener('keydown', function (e) {
    var open = !$('results').hidden && shown.length;
    if (e.key === 'ArrowDown' && open) { setActive((active + 1) % shown.length); e.preventDefault(); }
    else if (e.key === 'ArrowUp' && open) { setActive((active - 1 + shown.length) % shown.length); e.preventDefault(); }
    else if (e.key === 'Enter' && open) { var i = active >= 0 ? active : (shown.length === 1 ? 0 : -1); if (i >= 0) { pick(shown[i]); e.preventDefault(); } }
    else if (e.key === 'Escape') closeResults();
  });
  $('q').addEventListener('blur', function () { setTimeout(closeResults, 150); });
  $('results').addEventListener('pointerdown', function (e) {
    var li = e.target.closest('li[data-i]'); if (!li) return;
    e.preventDefault(); pick(shown[+li.dataset.i]);
  });

  async function pick(item, opts) {
    closeResults();
    var id = ++V.loadId;
    if (V.sample && !(opts && opts.keepInputs)) {
      $('ask').value = ''; $('km').value = ''; comps = [{ price: '', km: '' }]; renderComps(); V.sample = false;
    }
    var apiTypeIsMoto = item.type === 'motorcycles';
    if (type() !== (apiTypeIsMoto ? 'moto' : 'car')) { (apiTypeIsMoto ? $('tMoto') : $('tCar')).checked = true; renderSliders(); renderHist(); }
    $('q').value = cleanBrand(item.brandName) + ' ' + item.name;
    $('modelo').value = cleanBrand(item.brandName) + ' ' + item.name;
    setBadge('', 'FIPE', 'Buscando versões…');
    try {
      var years = await F.years(item.type, item.brandId, item.modelId);
      if (id !== V.loadId) return;
      V.picked = { type: item.type, brandId: item.brandId, modelId: item.modelId, years: years, name: item.name };
      var sel = $('fyear');
      sel.innerHTML = years.map(function (y) { var yi = PJ.yearInfo(y); return '<option value="' + esc(yi.code) + '">' + esc(yi.label) + '</option>'; }).join('');
      $('fyearBox').hidden = false;
      var pickY = PJ.pickYear(years, num('ano') || BASE_YEAR);
      if (pickY) sel.value = pickY.code;
      V.series = []; V.trend = null; V.trendAuto = true;
      await loadVehicle();
    } catch (e) {
      if (id !== V.loadId) return;
      setBadge('err', 'Erro', errMsg(e));
    }
    renderSource();
  }

  async function loadVehicle() {
    var p = V.picked; if (!p) return;
    var id = ++V.loadId, code = $('fyear').value;
    setBadge('', 'FIPE', 'Buscando o valor do mês…');
    V.series = []; V.trend = null;
    try {
      var v = await F.priceByModel(p.type, p.brandId, p.modelId, code);
      if (id !== V.loadId) return;
      p.codeFipe = v.codeFipe; p.yearCode = code; p.refMonth = v.referenceMonth;
      $('fipe').value = Math.round(v.price);
      $('ano').value = v.modelYear && v.modelYear !== 32000 ? v.modelYear : BASE_YEAR;
      V.fipeSource = F.mode() === 'demo' ? 'demo' : 'live';
      showSourceBadge(); applyTrend(); render();
    } catch (e) {
      if (id !== V.loadId) return;
      setBadge('err', 'Erro', errMsg(e)); render(); return;
    }
    try {
      var ser = await F.history(p.type, p.codeFipe, code);
      if (id !== V.loadId) return;
      V.series = ser; applyTrend(); render();
    } catch (e) {
      if (id !== V.loadId) return;
      $('chartStatus').textContent = 'O histórico da FIPE não pôde ser carregado. O valor atual continua válido.';
    }
    renderSource();
  }
  $('fyear').addEventListener('change', function () { V.trendAuto = true; loadVehicle(); });
  var yearTimer = null;
  $('ano').addEventListener('input', function () {
    clearTimeout(yearTimer);
    yearTimer = setTimeout(function () {
      var p = V.picked, a = num('ano'); if (!p || !a) return;
      var m = p.years.map(PJ.yearInfo).filter(function (y) { return y.year === a; })[0];
      if (m && m.code !== $('fyear').value) { $('fyear').value = m.code; V.trendAuto = true; loadVehicle(); }
    }, 600);
  });
  $('fipe').addEventListener('input', function () { V.fipeSource = 'manual'; showSourceBadge(); });

  /* Exemplo inicial no modo demonstração: tela completa desde o primeiro uso. */
  async function loadExample() {
    try {
      var out = await F.search('onix plus', 5);
      if (!out.results.length) return;
      $('ano').value = BASE_YEAR - 4;
      await pick(out.results[0], { keepInputs: true });
      var f = num('fipe'); if (!f) return;
      $('km').value = 52000; $('ask').value = Math.round(f * 1.07 / 100) * 100;
      comps = [{ price: Math.round(f * 1.04 / 100) * 100, km: 48000 }, { price: Math.round(f * 1.07 / 100) * 100, km: 61000 }, { price: Math.round(f * 1.02 / 100) * 100, km: 55000 }];
      renderComps(); cons.lat = 4; cons.pneus = 4; renderSliders(); V.sample = true;
      render();
    } catch (e) { /* mantém o exemplo estático */ }
  }

  /* ---------- Eventos gerais ---------- */
  $('sliders').addEventListener('input', function (e) { var id = e.target.dataset.id; if (id) { cons[id] = +e.target.value; render(); } });
  $('hist').addEventListener('change', function (e) { var id = e.target.dataset.id; if (id) { hist[id] = e.target.checked; render(); } });
  $('comps').addEventListener('input', function (e) {
    var i = e.target.dataset.i, f = e.target.dataset.f;
    if (i !== undefined && f) { comps[+i][f] = e.target.value; render(); }
  });
  $('comps').addEventListener('click', function (e) {
    var b = e.target.closest('[data-remove]'); if (!b) return;
    comps.splice(+b.dataset.remove, 1); if (!comps.length) comps.push({ price: '', km: '' });
    renderComps(); render();
  });
  $('addComp').addEventListener('click', function () { if (comps.length < MAX_COMPS) { comps.push({ price: '', km: '' }); renderComps(); render(); } });
  document.querySelectorAll('input[name="vtype"]').forEach(function (el) {
    el.addEventListener('change', function () {
      if (V.picked && V.picked.type !== (type() === 'moto' ? 'motorcycles' : 'cars')) { V.picked = null; V.series = []; V.trend = null; $('fyearBox').hidden = true; V.fipeSource = 'manual'; showSourceBadge(); updateTrendNote(); }
      renderSliders(); renderHist(); render();
    });
  });
  document.querySelectorAll('input[name="mode"]').forEach(function (el) { el.addEventListener('change', render); });
  ['ano', 'km', 'fipe', 'ask', 'trend', 'liq', 'margin', 'repairs', 'debts', 'modelo'].forEach(function (id) { $(id).addEventListener('input', render); $(id).addEventListener('change', render); });

  $('copyBtn').addEventListener('click', function () {
    var st = $('copyStatus'), fb = $('fallback');
    function manual() { fb.value = lastSummary; fb.hidden = false; fb.focus(); fb.select(); st.textContent = 'Selecione e copie o texto abaixo.'; }
    try { navigator.clipboard.writeText(lastSummary).then(function () { fb.hidden = true; st.textContent = 'Resumo copiado.'; }, manual); } catch (e) { manual(); }
  });

  /* ---------- Avaliações salvas (neste navegador) ---------- */
  function loadSaved() { var s = store(); if (!s) return []; try { return JSON.parse(s.getItem(SAVE_KEY)) || []; } catch (e) { return []; } }
  function writeSaved(list) { var s = store(); if (!s) return false; try { s.setItem(SAVE_KEY, JSON.stringify(list)); return true; } catch (e) { return false; } }
  function snapshot() {
    return {
      type: type(), mode: mode(), source: V.fipeSource, cons: JSON.parse(JSON.stringify(cons)), hist: JSON.parse(JSON.stringify(hist)), comps: JSON.parse(JSON.stringify(comps)),
      fields: { modelo: $('modelo').value, ano: $('ano').value, km: $('km').value, fipe: $('fipe').value, ask: $('ask').value, trend: $('trend').value, liq: $('liq').value, margin: $('margin').value, repairs: $('repairs').value, debts: $('debts').value }
    };
  }
  function applySnapshot(sn) {
    (sn.type === 'moto' ? $('tMoto') : $('tCar')).checked = true;
    (sn.mode === 'sell' ? $('modeSell') : $('modeBuy')).checked = true;
    cons = sn.cons || {}; hist = sn.hist || {}; comps = (sn.comps && sn.comps.length) ? sn.comps : [{ price: '', km: '' }];
    Object.keys(sn.fields).forEach(function (k) { $(k).value = sn.fields[k]; });
    V.picked = null; V.series = []; V.trend = null; V.trendAuto = false; V.sample = false; V.fipeSource = 'manual'; V.loadId++;
    $('fyearBox').hidden = true; $('q').value = '';
    renderSliders(); renderHist(); renderComps(); setBadge('manual', 'Salva', 'Valor da FIPE de quando você salvou.'); updateTrendNote(); render();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  function renderSaved() {
    var list = loadSaved(), box = $('saved');
    if (!list.length) { box.innerHTML = '<p class="empty">Nenhuma avaliação salva. Use “Salvar avaliação” para comparar veículos depois. Elas ficam só neste navegador.</p>'; return; }
    box.innerHTML = list.map(function (it) {
      var d = new Date(it.t), vd = it.cls ? '<span class="pill ' + it.cls + '">' + esc(it.verdict) + '</span>' : '';
      return '<div class="it"><div><div class="nm">' + esc(it.name) + '</div><div class="sub">' + money(it.fair) + ' · ' + d.toLocaleDateString('pt-BR') + '</div></div>' + vd +
        '<div class="btns"><button type="button" class="ghost small" data-open="' + it.id + '">Abrir</button><button type="button" class="ghost small" data-del="' + it.id + '">Remover</button></div></div>';
    }).join('');
  }
  $('saveBtn').addEventListener('click', function () {
    var s = V.last.s, r = V.last.r, v = PJ.verdict(r.gap, s.mode), list = loadSaved();
    var item = { id: String(Date.now()), t: Date.now(), name: ($('modelo').value.trim() || 'Veículo') + ' ' + s.ano, fair: r.fair, verdict: v ? v.t : '', cls: v ? v.cls : '', snap: snapshot() };
    list.unshift(item);
    var ok = writeSaved(list.slice(0, MAX_SAVED));
    $('copyStatus').textContent = ok ? 'Avaliação salva neste navegador.' : 'Não foi possível salvar: o navegador bloqueou o armazenamento.';
    renderSaved();
  });
  $('saved').addEventListener('click', function (e) {
    var o = e.target.closest('[data-open]'), d = e.target.closest('[data-del]'), list = loadSaved();
    if (o) { var it = list.filter(function (x) { return x.id === o.dataset.open; })[0]; if (it) applySnapshot(it.snap); }
    if (d) { writeSaved(list.filter(function (x) { return x.id !== d.dataset.del; })); renderSaved(); }
  });

  /* ---------- Início ---------- */
  renderSliders(); renderHist(); renderComps(); renderSaved(); showSourceBadge(); render(); renderSource();
  V.ready = F.init().then(function (m) { renderSource(); if (m === 'demo') return loadExample(); });
})();
