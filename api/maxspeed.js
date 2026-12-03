'use strict';
var u = require('./_util');
var HOSTS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter', 'https://overpass.private.coffee/api/interpreter'];
// Limite de velocidade (tag maxspeed do OpenStreetMap) da via mais próxima. Resposta em cache por ~110 m.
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
  lat = Math.round(lat * 1000) / 1000; lon = Math.round(lon * 1000) / 1000;
  var name = String(q.name || '').replace(/["\\\n\r]/g, '').slice(0, 80);
  function query(withName) {
    return '[out:json][timeout:8];way(around:35,' + lat + ',' + lon + ')[highway][maxspeed]' + (withName && name ? '[name="' + name + '"]' : '') + ';out tags 8;';
  }
  var why = [];
  async function ask(text) {
    for (var i = 0; i < HOSTS.length; i++) {
      try {
        var r = await u.upstream(HOSTS[i] + '?data=' + encodeURIComponent(text), { timeout: 9000 });
        var tx = await r.text();
        if (r.ok) { try { return JSON.parse(tx); } catch (e2) { why.push(i + ':json:' + tx.slice(0, 120).replace(/\s+/g, ' ')); continue; } }
        why.push(i + ':' + r.status);
      } catch (e) { why.push(i + ':' + (e && e.name) + ':' + (e && e.cause && (e.cause.code || e.cause.message))); }
    }
    return null;
  }
  var d = await ask(query(true));
  if (d && (!d.elements || !d.elements.length) && name) d = await ask(query(false));
  if (!d) return u.fail(res, 502, 'Serviço de limites indisponível (' + why.join(',') + ')');
  var best = 0;
  (d.elements || []).forEach(function (e) { if (!best) best = parse(e.tags && e.tags.maxspeed); });
  res.statusCode = 200;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'public, s-maxage=86400, max-age=600');
  res.end(JSON.stringify({ maxspeed: best || null }));
};
