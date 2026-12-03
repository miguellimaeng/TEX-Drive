// Teste ponta a ponta no Chromium (resolução do iPad 3: 1024x768) com rede simulada e GPS simulado.
// Uso: node tests/e2e.js   (requer: npm i -D playwright ou Playwright global)
var path = require('path'), http = require('http'), fs = require('fs');
var pw = require('playwright');
var ROOT = path.resolve(__dirname, '..');
var OUT = path.join(__dirname, 'screens');
var MIME = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png' };
var PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
var fails = [], passes = 0;
function ok(c, m) { if (c) { passes++; console.log('  ok   ' + m); } else { fails.push(m); console.log('  FAIL ' + m); } }

// rota simulada: reta de ~2 km para o leste a partir de -26.4800,-49.0800
function fakeRoute() {
  var c = [], i;
  for (i = 0; i <= 20; i++) c.push([-49.08 + i * 0.001, -26.48]);
  return { routes: [
    { distance: 2000, duration: 240, geometry: { type: 'LineString', coordinates: c },
      legs: [{ steps: [
        { distance: 1000, name: 'Rua A', maneuver: { type: 'depart', modifier: 'straight' } },
        { distance: 1000, name: 'Rua B', maneuver: { type: 'turn', modifier: 'right' } },
        { distance: 0, name: 'Rua B', maneuver: { type: 'arrive' } } ] }] },
    { distance: 2300, duration: 300, geometry: { type: 'LineString', coordinates: c.map(function (p) { return [p[0], p[1] + 0.0004]; }) }, legs: [{ steps: [{ distance: 2300, name: 'Av. C', maneuver: { type: 'depart' } }, { distance: 0, name: 'Av. C', maneuver: { type: 'arrive' } }] }] }
  ] };
}

(async function () {
  var srv = http.createServer(function (q, r) {
    var u = q.url.split('?')[0]; if (u === '/') u = '/index.html';
    var f = path.join(ROOT, u);
    if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.statusCode = 404; return r.end(); }
    r.setHeader('Content-Type', MIME[path.extname(f)] || 'application/octet-stream'); r.end(fs.readFileSync(f));
  }).listen(0);
  var base = 'http://localhost:' + srv.address().port;
  var browser = await pw.chromium.launch();
  var ctx = await browser.newContext({ viewport: { width: 1024, height: 768 }, deviceScaleFactor: 1, geolocation: { latitude: -26.48, longitude: -49.08, accuracy: 20 }, permissions: ['geolocation'], locale: 'pt-BR' });
  var page = await ctx.newPage();
  var errors = [], tileFail = false, tileKeys = {}, api = { tile: 0, geocode: 0, route: 0, weather: 0, radios: 0 };
  page.on('pageerror', function (e) { errors.push(String(e)); });
  page.on('console', function (m) { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
  await ctx.route('**/api/tile**', function (r) { api.tile++; tileKeys[r.request().url()] = (tileKeys[r.request().url()] || 0) + 1; if (tileFail) return r.abort('internetdisconnected'); r.fulfill({ contentType: 'image/png', body: PNG }); });
  await ctx.route('**/api/geocode**', function (r) { api.geocode++; r.fulfill({ contentType: 'application/json', body: JSON.stringify([{ display_name: 'Praça Central, Joinville', lat: '-26.4800', lon: '-49.0600' }]) }); });
  await ctx.route('**/api/route**', function (r) { api.route++; r.fulfill({ contentType: 'application/json', body: JSON.stringify(fakeRoute()) }); });
  await ctx.route('**/api/maxspeed**', function (r) { r.fulfill({ contentType: 'application/json', body: JSON.stringify({ maxspeed: 60 }) }); });
  await ctx.route('**/api/weather**', function (r) { api.weather++; r.fulfill({ contentType: 'application/json', body: JSON.stringify({ current: { temperature_2m: 24.5, weather_code: 1 } }) }); });
  await ctx.route('**/api/radios**', function (r) { api.radios++; r.fulfill({ contentType: 'application/json', body: JSON.stringify([{ name: 'Rádio Teste FM', url_resolved: 'https://example.invalid/stream', tags: 'rock,pop', codec: 'MP3', favicon: '', lastcheckok: 1 }]) }); });

  console.log('Dashboard');
  await page.goto(base + '/', { waitUntil: 'load' });
  await page.waitForSelector('#realmap');
  await page.waitForTimeout(1500);
  ok(errors.length === 0, 'sem erros de JavaScript ao abrir (' + errors.join(' | ') + ')');
  ok(await page.evaluate(function () { return !!window.L && !!document.querySelector('#maprot .leaflet-tile-pane'); }), 'Leaflet local carregado e mapa criado');
  ok(api.tile > 0, 'imagens de mapa pedidas ao servidor do app (' + api.tile + ')');
  ok(await page.evaluate(function () { return document.querySelectorAll('#nav button').length === 5; }), 'menu com 5 botões');
  ok(/Clima: 24.5/.test(await page.textContent('#weather')), 'clima exibido via /api/weather');
  await page.screenshot({ path: path.join(OUT, '01-dashboard.png') });

  console.log('Busca e rota');
  await page.fill('#dest', 'Praça Central');
  await page.click('text=Buscar');
  await page.waitForSelector('#results .result');
  ok(api.geocode === 1, 'busca de endereço via /api/geocode');
  await page.click('#results .result');
  await page.waitForFunction(function () { return document.querySelectorAll('.routechoice').length === 2; }, null, { timeout: 8000 });
  ok(api.route >= 1, 'rota calculada automaticamente após escolher o destino');
  ok(await page.isEnabled('#quickGo'), 'botão Ir agora habilitado');
  ok((await page.evaluate(function () { return TEX.state().autoStartAt; })) > 0, 'contagem de início automático iniciada');
  ok(/Iniciando em/.test(await page.textContent('#quickState')), 'contagem visível: ' + (await page.textContent('#quickState')));
  await page.screenshot({ path: path.join(OUT, '02-rota-pronta.png') });
  await page.click('#autoCancel');
  ok((await page.evaluate(function () { return TEX.state().autoStartAt; })) === 0, 'cancelar início automático funciona');
  await page.waitForTimeout(300);
  ok(await page.evaluate(function () { return document.body.className.indexOf('driving') < 0; }), 'rota não iniciou após cancelar');

  console.log('Navegação (mapa girando pela direção)');
  await page.click('#quickGo');
  await page.waitForFunction(function () { return document.body.className.indexOf('driving') >= 0; }, null, { timeout: 8000 });
  ok(true, 'modo condução ativado por Ir agora');
  // desloca o carro para o leste em passos (≈ 90° de direção)
  var lon = -49.08;
  for (var i = 0; i < 6; i++) {
    lon += 0.0006;
    await ctx.setGeolocation({ latitude: -26.48, longitude: lon, accuracy: 15 });
    await page.waitForTimeout(700);
  }
  var st = await page.evaluate(function () {
    var r = document.getElementById('maprot'), t = r.style.transform || r.style.webkitTransform || '';
    return { transform: t, turn: (document.getElementById('navturn') || {}).textContent, next: (document.getElementById('navnext') || {}).textContent, speed: (document.getElementById('speed') || {}).textContent, size: [r.clientWidth, r.clientHeight], frame: [document.getElementById('realmap').clientWidth, document.getElementById('realmap').clientHeight] };
  });
  console.log('   ', JSON.stringify(st), JSON.stringify(await page.evaluate(function () { return TEX.state(); })));
  var m = /rotate\((-?[\d.]+)deg\)/.exec(st.transform);
  ok(!!m && Math.abs(Math.abs(parseFloat(m[1])) - 90) < 25, 'mapa girou para a direção do deslocamento (' + (m ? m[1] : 'sem rotação') + '°)');
  ok(st.size[0] >= st.frame[0] && st.size[1] >= st.frame[1], 'camada do mapa cobre a janela ao girar (' + st.size + ' ≥ ' + st.frame + ')');
  ok(/Vire|Siga|Inicie/.test(st.turn || ''), 'instrução de navegação exibida: ' + st.turn);
  var lim = await page.evaluate(function () { var b = document.getElementById('limitBadge'); return { show: b.style.display !== 'none', txt: b.textContent, st: TEX.state() }; });
  ok(lim.show && lim.txt === '60', 'limite de velocidade da via exibido: ' + lim.txt);
  ok(lim.st.tileCache > 0, 'imagens de mapa guardadas no cache local (' + lim.st.tileCache + ')');
  await page.screenshot({ path: path.join(OUT, '03-navegando.png') });

  await page.click('text=Mapa: direção');
  await page.waitForTimeout(400);
  ok(await page.evaluate(function () { return /rotate\((-?0|0)(\.0+)?deg\)/.test(document.getElementById('maprot').style.transform || '') || (document.getElementById('maprot').style.transform || '').indexOf('rotate(0') === 0 || document.getElementById('rotBtn').textContent.indexOf('norte') >= 0; }), 'alternância para norte fixo');
  await page.screenshot({ path: path.join(OUT, '04-norte-fixo.png') });
  await page.click('text=Mapa: norte');
  await page.click('text=Encerrar rota');
  await page.waitForFunction(function () { return document.body.className.indexOf('driving') < 0; });
  ok(true, 'encerrar rota volta ao painel');

  console.log('Música');
  await page.click('#nav button:nth-child(3)');
  await page.waitForSelector('#quickStations .qstation');
  ok(api.radios >= 1, 'rádios por gênero via /api/radios');
  await page.screenshot({ path: path.join(OUT, '05-musica.png') });

  console.log('Veículo e menu Mais');
  await page.click('#nav button:nth-child(4)');
  await page.waitForSelector('#odo');
  await page.click('#nav button:nth-child(5)');
  await page.waitForSelector('#moreOverlay', { state: 'visible' });
  ok(true, 'botão Mais abre o menu');
  await page.click('text=Ajustes');
  await page.waitForSelector('#legacyChoice');
  await page.screenshot({ path: path.join(OUT, '06-ajustes.png') });

  console.log('Início automático real, cache offline e preferências');
  var pa = await ctx.newPage();
  await pa.goto(base + '/', { waitUntil: 'load' }); await pa.waitForSelector('#realmap'); await pa.waitForTimeout(800);
  await pa.fill('#dest', 'Praça Central'); await pa.click('text=Buscar'); await pa.waitForSelector('#results .result'); await pa.click('#results .result');
  await pa.waitForFunction(function () { return document.body.className.indexOf('driving') >= 0; }, null, { timeout: 12000 });
  ok(true, 'rota iniciou sozinha após a contagem (sem tocar em Ir agora)');
  await pa.evaluate(function () { TEX.voice(); });
  await pa.reload({ waitUntil: 'load' }); await pa.waitForSelector('#realmap'); await pa.waitForTimeout(600);
  ok((await pa.evaluate(function () { return TEX.state().voice; })) === false, 'voz desligada continua desligada após reabrir');
  await pa.close();
  var before = api.tile; tileFail = true;
  var po = await ctx.newPage();
  await po.goto(base + '/', { waitUntil: 'load' }); await po.waitForSelector('#realmap'); await po.waitForTimeout(1800);
  var loaded = await po.evaluate(function () { return document.querySelectorAll('#maprot .leaflet-tile-loaded').length; });
  ok(loaded > 0, 'mapa exibe imagens do cache com a rede de mapas fora do ar (' + loaded + ' imagens)');
  tileFail = false; await po.close();

  console.log('Modo Legacy (iPad antigo, vertical 768x1024)');
  var p2 = await ctx.newPage(); await p2.setViewportSize({ width: 768, height: 1024 });
  await p2.addInitScript(function () { try { localStorage.setItem('texLegacyMode', '"on"'); } catch (e) {} });
  await p2.goto(base + '/', { waitUntil: 'load' }); await p2.waitForTimeout(1200);
  ok(await p2.evaluate(function () { return document.body.className.indexOf('legacy') >= 0; }), 'classe legacy aplicada');
  await p2.screenshot({ path: path.join(OUT, '07-legacy-vertical.png') });

  console.log('Compatibilidade ES5');
  ok(errors.length === 0, 'nenhum erro de JavaScript durante todo o teste (' + errors.join(' | ') + ')');
  await browser.close(); srv.close();
  console.log('\n' + passes + ' ok, ' + fails.length + ' falhas'); process.exit(fails.length ? 1 : 0);
})().catch(function (e) { console.error(e); process.exit(2); });
