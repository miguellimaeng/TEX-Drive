'use strict';
var u = require('./_util');
// Clima atual (Open-Meteo).
module.exports = async function (req, res) {
  var q = req.query || {};
  var lat = u.num(q.lat, -90, 90), lon = u.num(q.lon, -180, 180);
  if (lat === null || lon === null) return u.fail(res, 400, 'Coordenadas inválidas');
  try {
    var r = await u.upstream('https://api.open-meteo.com/v1/forecast?latitude=' + lat.toFixed(2) + '&longitude=' + lon.toFixed(2) + '&current=temperature_2m,weather_code');
    await u.sendJson(res, r, 'public, s-maxage=600, max-age=300');
  } catch (e) {
    u.fail(res, 502, 'Serviço de clima indisponível');
  }
};
