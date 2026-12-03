'use strict';
var u = require('./_util');
var PROFILES = { car: 'routed-car', bike: 'routed-bike', foot: 'routed-foot' };
// Rotas (OSRM / routing.openstreetmap.de). c = "lon,lat;lon,lat"
module.exports = async function (req, res) {
  var q = req.query || {};
  var prof = PROFILES[q.p];
  var m = /^(-?\d{1,3}(?:\.\d+)?),(-?\d{1,2}(?:\.\d+)?);(-?\d{1,3}(?:\.\d+)?),(-?\d{1,2}(?:\.\d+)?)$/.exec(String(q.c || ''));
  if (!prof || !m) return u.fail(res, 400, 'Parâmetros inválidos');
  var a = [u.num(m[1], -180, 180), u.num(m[2], -90, 90), u.num(m[3], -180, 180), u.num(m[4], -90, 90)];
  if (a.indexOf(null) >= 0) return u.fail(res, 400, 'Coordenadas inválidas');
  try {
    var r = await u.upstream('https://routing.openstreetmap.de/' + prof + '/route/v1/driving/' + a[0] + ',' + a[1] + ';' + a[2] + ',' + a[3] + '?overview=full&geometries=geojson&steps=true&alternatives=true&annotations=maxspeed', { timeout: 20000 });
    await u.sendJson(res, r, 'no-store');
  } catch (e) {
    u.fail(res, 502, 'Serviço de rotas indisponível');
  }
};
