// Teste da função /api/maxspeed com a rede simulada. Uso: node tests/maxspeed.js
var assert = require('assert'), fn = require('../api/maxspeed.js');
function edge(name, d, limit) { return { distance: d, edge_info: { names: name ? [name] : [], speed_limit: limit } }; }
function reply(ok, body, status) { return { ok: ok, status: status || (ok ? 200 : 502), json: async function () { return JSON.parse(body); }, text: async function () { return body; } }; }
async function call(query, fetcher) {
  var out = { h: {} }, calls = [];
  global.fetch = async function (url) { calls.push(String(url)); return fetcher(String(url)); };
  await fn({ query: query }, { setHeader: function (k, v) { out.h[k] = v; }, end: function (b) { out.body = JSON.parse(b); }, set statusCode(v) { out.status = v; } });
  out.calls = calls; return out;
}
(async function () {
  var q = { lat: '-23.5613', lon: '-46.6565', name: 'Avenida Paulista' }, r;
  var isV = function (u) { return u.indexOf('valhalla') >= 0; };
  r = await call(q, function () { return reply(true, JSON.stringify([{ edges: [edge('Avenida Paulista', 2.9, 50)] }])); });
  assert.equal(r.body.maxspeed, 50); assert.equal(r.calls.length, 1);
  assert.equal(fn.pickEdge([edge('Marginal', 4, 90), edge('avenida paulista', 20, 50)], 'Avenida Paulista'), 50, 'prefere a via da rota');
  assert.equal(fn.pickEdge([edge('Rua Paralela', 25, 30)], 'Avenida Paulista'), 0, 'ignora rua paralela');
  assert.equal(fn.pickEdge([edge('Rua', 3, 255)], ''), 0, 'valor inválido');
  assert.equal(fn.pickEdge([edge('Rua', 3, 0)], ''), 0, 'via sem limite cadastrado');
  r = await call(q, function (u) { return isV(u) ? reply(false, '') : reply(true, '{"elements":[{"tags":{"maxspeed":"60"}}]}'); });
  assert.equal(r.body.maxspeed, 60); assert.equal(r.body.source, 'overpass');
  r = await call(q, function (u) { return isV(u) ? reply(false, '') : reply(true, '<?xml erro'); });
  assert.equal(r.status, 502); assert.equal(r.h['Cache-Control'], 'no-store');
  r = await call({ lat: 'x', lon: '1' }, function () { throw Error('não deveria chamar'); });
  assert.equal(r.status, 400);
  console.log('maxspeed: 9 verificações ok');
})().catch(function (e) { console.error(e); process.exit(1); });
