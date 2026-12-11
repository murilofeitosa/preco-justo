'use strict';
/* Proxy da tabela FIPE para a Vercel.
   - Guarda o token da API no servidor (variável FIPE_TOKEN), nunca no navegador.
   - Só repassa rotas conhecidas e o parâmetro "reference".
   - Usa cache de borda: o preço de um veículo não muda dentro do mês, então várias pessoas
     consultando o mesmo carro gastam uma única requisição da cota. */

const UPSTREAM = (process.env.FIPE_UPSTREAM || 'https://fipe.api.br/api/v2').replace(/\/$/, '');
const TYPE = '(?:cars|motorcycles|trucks)';
const ALLOWED = [
  /^references$/,
  new RegExp('^' + TYPE + '/brands$'),
  new RegExp('^' + TYPE + '/brands/[\\w-]+/models$'),
  new RegExp('^' + TYPE + '/brands/[\\w-]+/models/[\\w-]+/years$'),
  new RegExp('^' + TYPE + '/brands/[\\w-]+/models/[\\w-]+/years/[\\w-]+$'),
  new RegExp('^' + TYPE + '/[\\w-]+/years/[\\w-]+$'),
  new RegExp('^' + TYPE + '/[\\w-]+/years/[\\w-]+/history$')
];

function buildUpstream(parts, query) {
  const segs = (Array.isArray(parts) ? parts : [parts]).filter(Boolean).map(String);
  if (!segs.length || !segs.every((s) => /^[\w-]+$/.test(s))) return null;
  const path = segs.join('/');
  if (!ALLOWED.some((re) => re.test(path))) return null;
  let url = UPSTREAM + '/' + path;
  const ref = query && query.reference;
  if (ref !== undefined && ref !== '') {
    if (!/^\d{1,6}$/.test(String(ref))) return null;
    url += '?reference=' + ref;
  }
  return { url, path, hasRef: ref !== undefined && ref !== '' };
}

function cacheHeader(path, hasRef) {
  if (hasRef) return 'public, s-maxage=2592000, stale-while-revalidate=86400'; // mês passado não muda
  if (path === 'references') return 'public, s-maxage=3600, stale-while-revalidate=86400';
  return 'public, s-maxage=21600, stale-while-revalidate=86400';
}

/* O caminho vem de req.query.path (texto ou lista) ou, se faltar, da própria URL.
   A regra de reescrita do vercel.json manda /api/fipe/* para esta função. */
function pathParts(req) {
  const q = req.query && req.query.path;
  if (q !== undefined && q !== '') return (Array.isArray(q) ? q : String(q).split('/')).filter(Boolean);
  try {
    return new URL(req.url || '', 'http://localhost').pathname.replace(/^\/api\/fipe\/?/, '').split('/').filter(Boolean);
  } catch (e) { return []; }
}
function refParam(req) {
  if (req.query && req.query.reference !== undefined) return req.query.reference;
  try { return new URL(req.url || '', 'http://localhost').searchParams.get('reference') ?? undefined; } catch (e) { return undefined; }
}

async function handler(req, res) {
  if (req.method !== 'GET') { res.setHeader('Allow', 'GET'); return res.status(405).json({ error: 'Método não permitido.' }); }
  const target = buildUpstream(pathParts(req), { reference: refParam(req) });
  if (!target) return res.status(400).json({ error: 'Rota não permitida.' });

  const headers = { accept: 'application/json' };
  if (process.env.FIPE_TOKEN) headers.authorization = 'Bearer ' + process.env.FIPE_TOKEN;

  try {
    const upstream = await fetch(target.url, { headers, signal: AbortSignal.timeout(9000) });
    const body = await upstream.text();
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', upstream.ok ? cacheHeader(target.path, target.hasRef) : 'no-store');
    return res.status(upstream.status).send(body);
  } catch (e) {
    res.setHeader('Cache-Control', 'no-store');
    return res.status(502).json({ error: 'A API da FIPE não respondeu.' });
  }
}

module.exports = handler;
module.exports.buildUpstream = buildUpstream;
module.exports.cacheHeader = cacheHeader;
module.exports.pathParts = pathParts;
