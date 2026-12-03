'use strict';
var u = require('./_util');
var HOSTS = ['de1', 'de2', 'fi1', 'nl1'];
// Catálogo de rádios brasileiras (Radio Browser) com espelhos de reserva.
module.exports = async function (req, res) {
  var q = req.query || {};
  var name = String(q.name || '').slice(0, 80), tag = String(q.tag || '').slice(0, 40);
  var qs = '?countrycode=BR&hidebroken=true&limit=40&order=clickcount&reverse=true&name=' + encodeURIComponent(name) + '&tag=' + encodeURIComponent(tag);
  for (var i = 0; i < HOSTS.length; i++) {
    try {
      var r = await u.upstream('https://' + HOSTS[i] + '.api.radio-browser.info/json/stations/search' + qs, { timeout: 8000 });
      if (r.ok) return await u.sendJson(res, r, 'public, s-maxage=600, max-age=300');
    } catch (e) { /* tenta o próximo espelho */ }
  }
  u.fail(res, 502, 'Catálogo de rádios indisponível');
};
