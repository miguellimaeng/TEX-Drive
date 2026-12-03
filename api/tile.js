'use strict';
var u = require('./_util');
// Imagens de mapa (OpenStreetMap). Cache longo na borda para respeitar a política de uso dos tiles.
module.exports = async function (req, res) {
  var q = req.query || {};
  var z = u.num(q.z, 0, 19), x = u.num(q.x, 0, 524287), y = u.num(q.y, 0, 524287);
  if (z === null || x === null || y === null || z % 1 || x % 1 || y % 1 || x >= Math.pow(2, z) || y >= Math.pow(2, z)) {
    res.statusCode = 400; res.end('bad tile'); return;
  }
  try {
    var r = await u.upstream('https://tile.openstreetmap.org/' + z + '/' + x + '/' + y + '.png', { accept: 'image/png' });
    if (!r.ok) { res.statusCode = r.status === 404 ? 404 : 502; res.setHeader('Cache-Control', 'no-store'); res.end(); return; }
    var buf = Buffer.from(await r.arrayBuffer());
    res.statusCode = 200;
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Cache-Control', 'public, s-maxage=604800, max-age=86400, stale-while-revalidate=86400');
    res.end(buf);
  } catch (e) {
    res.statusCode = 502; res.setHeader('Cache-Control', 'no-store'); res.end();
  }
};
