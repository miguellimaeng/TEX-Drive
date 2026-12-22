'use strict';
var u = require('./_util');
var HOSTS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter', 'https://overpass.private.coffee/api/interpreter'];
var VALHALLA = 'https://valhalla1.openstreetmap.de/locate';
// Limite de velocidade (tag maxspeed do OpenStreetMap) da via mais próxima.
// Fonte principal: Valhalla (FOSSGIS, a mesma entidade das rotas). Reserva: espelhos Overpass.
function plain(s) { return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim(); }
// Prefere a via com o nome da rota (até 35 m); sem ela, só aceita uma via a até 15 m,
// para não mostrar o limite de uma rua paralela.
function pickEdge(edges, name) {
  var near = (edges || []).filter(function (e) { return e && e.edge_info && Number(e.distance) <= 35; })
    .sort(function (a, b) { return a.distance - b.distance; });
  var same = name ? near.filter(function (e) { return (e.edge_info.names || []).some(function (n) { return plain(n) === plain(name); }); }) : [];
  var pool = same.length ? same : near.filter(function (e) { return e.distance <= 15; }).slice(0, 1);
  for (var i = 0; i < pool.length; i++) {
    var v = Number(pool[i].edge_info.speed_limit);
    if (v >= 10 && v <= 130) return v;
  }
  return 0;
}
function parse(v) {
  v = String(v || '').trim();
  var m = /^(\d{2,3})(?:\s*km\/h)?$/.exec(v);
  if (m) return Number(m[1]);
  if (/^(\d{2,3})\s*mph$/.test(v)) return Math.round(parseInt(v, 10) * 1.609);
  if (v === 'BR:urban') return 60;
  if (v === 'BR:motorway') return 110;
  return 0;
}
module.exports = async function (req, res) {
  var q = req.query || {};
  var lat = u.num(q.lat, -90, 90), lon = u.num(q.lon, -180, 180);
  if (lat === null || lon === null) return u.fail(res, 400, 'Coordenadas inválidas');
  lat = Math.round(lat * 10000) / 10000; lon = Math.round(lon * 10000) / 10000;
  var name = String(q.name || '').replace(/["\\\n\r]/g, '').slice(0, 80);
  function query(withName) {
    return '[out:json][timeout:8];way(around:35,' + lat + ',' + lon + ')[highway][maxspeed]' + (withName && name ? '[name="' + name + '"]' : '') + ';out tags 8;';
  }
  function answer(limit, source) {
    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'public, s-maxage=86400, max-age=600');
    res.end(JSON.stringify({ maxspeed: limit || null, source: source }));
  }
  var why = [];
  try {
    var ask1 = { locations: [{ lat: lat, lon: lon, radius: 35 }], costing: 'auto', verbose: true };
    var v = await u.upstream(VALHALLA + '?json=' + encodeURIComponent(JSON.stringify(ask1)), { timeout: 5000 });
    if (v.ok) {
      var found = await v.json();
      if (Array.isArray(found) && found[0] && Array.isArray(found[0].edges)) return answer(pickEdge(found[0].edges, name), 'valhalla');
      why.push('v:formato');
    } else why.push('v:' + v.status);
  } catch (e0) { why.push('v:' + (e0 && e0.name)); }
  async function ask(text) {
    for (var i = 0; i < HOSTS.length; i++) {
      try {
        var r = await u.upstream(HOSTS[i] + '?data=' + encodeURIComponent(text), { timeout: 5000 });
        var tx = await r.text();
        if (r.ok) { try { return JSON.parse(tx); } catch (e2) { why.push(i + ':json:' + tx.slice(0, 120).replace(/\s+/g, ' ')); continue; } }
        why.push(i + ':' + r.status);
      } catch (e) { why.push(i + ':' + (e && e.name) + ':' + (e && e.cause && (e.cause.code || e.cause.message))); }
    }
    return null;
  }
  var d = await ask(query(true));
  if (d && (!d.elements || !d.elements.length) && name) d = await ask(query(false));
  if (!d) {
    console.warn('maxspeed: ' + why.join(','));
    return u.fail(res, 502, 'Serviço de limites indisponível');
  }
  var best = 0;
  (d.elements || []).forEach(function (e) { if (!best) best = parse(e.tags && e.tags.maxspeed); });
  answer(best, 'overpass');
};
module.exports.pickEdge = pickEdge;
