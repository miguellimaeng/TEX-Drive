'use strict';
var u = require('./_util');
// Busca de endereços (Nominatim/OpenStreetMap), limitada ao Brasil.
module.exports = async function (req, res) {
  var q = String((req.query && req.query.q) || '').trim();
  if (q.length < 3 || q.length > 200) return u.fail(res, 400, 'Consulta inválida');
  try {
    var r = await u.upstream('https://nominatim.openstreetmap.org/search?format=jsonv2&countrycodes=br&limit=5&accept-language=pt-BR&q=' + encodeURIComponent(q));
    await u.sendJson(res, r, 'public, s-maxage=86400, max-age=3600');
  } catch (e) {
    u.fail(res, 502, 'Serviço de endereços indisponível');
  }
};
