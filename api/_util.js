'use strict';
// Utilitários compartilhados das funções /api (somente destinos fixos: não é proxy aberto).
var UA = 'TexDrive-PWA/2.0 (navegacao pessoal)';

function num(v, min, max) {
  var n = Number(v);
  return isFinite(n) && n >= min && n <= max ? n : null;
}

async function upstream(url, opts) {
  opts = opts || {};
  var ctl = new AbortController();
  var t = setTimeout(function () { ctl.abort(); }, opts.timeout || 12000);
  try {
    return await fetch(url, {
      signal: ctl.signal,
      headers: { 'User-Agent': UA, 'Accept': opts.accept || 'application/json' },
      redirect: 'follow'
    });
  } finally {
    clearTimeout(t);
  }
}

function fail(res, status, msg) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify({ error: msg }));
}

async function sendJson(res, r, cache) {
  var body = await r.text();
  res.statusCode = r.status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', r.ok ? cache : 'no-store');
  res.end(body);
}

module.exports = { num: num, upstream: upstream, fail: fail, sendJson: sendJson };
