(function () {
  "use strict";
  var names = [
      "Dashboard",
      "Navegação",
      "Computador de bordo",
      "Multimídia",
      "Meu Peugeot",
      "Viagens",
      "OBD2",
      "Configurações"
    ],
    icons = ["⌂", "➤", "◴", "♫", "▣", "↗", "⌁", "⚙"],
    page = 0,
    pos = null,
    watch = null,
    start = null,
    dist = 0,
    max = 0,
    prev = null,
    storage = true,
    ACC_MAX = 100; // iPad antigo: precisão do GPS costuma ficar entre 20 e 100 m
  function load(k, d) {
    try {
      var raw = localStorage.getItem(k);
      if (raw === null) return d;
      var v = JSON.parse(raw);
      return v === null ? d : v;
    } catch (e) {
      storage = false;
      return d;
    }
  }
  function save(k, v) {
    try {
      localStorage.setItem(k, JSON.stringify(v));
      return true;
    } catch (e) {
      storage = false;
      alert("Armazenamento indisponível");
      return false;
    }
  }
  var logs = load("texlogs", []),
    trips = load("textrips", []),
    theme = "dark",
    themeMode = "manual",
    lite = load("texLite", false),
    driving = false;
  function el(id) {
    return document.getElementById(id);
  }
  function esc(s) {
    return String(s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }
  function panel(t, b, w) {
    return (
      '<section class="panel ' +
      (w || "") +
      '"><h2>' +
      t +
      "</h2>" +
      b +
      "</section>"
    );
  }
  function metric(id, label) {
    return (
      '<div class="metric" id="' + id + '">—</div><small>' + label + "</small>"
    );
  }
  var active = false,
    voice = load("texVoice", true) !== false,
    progress = null,
    off = 0,
    lastFix = 0,
    lastSpoken = "",
    alternatives = [],
    history = load("texhistory", []),
    shortcuts = load("texshortcuts", {}),
    lastAuto = 0;
  var lm = null,
    marker = null,
    line = null,
    pin = null,
    destination = null,
    route = null,
    results = [],
    favorites = load("texfavorites", []),
    searchCache = load("texsearchcache", {}),
    lastSearch = 0,
    lastRoute = 0,
    searchBusy = false,
    routeBusy = false,
    routeSeq = 0,
    searchSeq = 0,
    follow = true,
    weather = null,
    weatherBusy = false,
    lastWeather = 0;

  var mapExpanded = false,
    navPending = false,
    navGo = false,
    navFailure = "",
    navHeading = null,
    headingAnchor = null,
    zoomLast = null;
  var headingUp = load("texHeadingUp", true) !== false,
    mapRot = 0,
    zoomBias = 0;
  function rotWanted() {
    return headingUp && active;
  }
  function setRot(deg) {
    mapRot = deg;
    var r = el("maprot");
    if (!r) return;
    var t = "rotate(" + -deg + "deg)";
    r.style.webkitTransform = t;
    r.style.transform = t;
  }
  // Quando o mapa gira, a camada do Leaflet precisa cobrir qualquer ângulo: quadrado com a diagonal da janela.
  function rotLayout() {
    var f = el("realmap"),
      r = el("maprot");
    if (!f || !r) return false;
    var on = rotWanted(),
      w = f.clientWidth,
      h = f.clientHeight,
      k = (on ? "r" : "n") + w + "x" + h;
    if (r.getAttribute("data-k") === k) return false;
    r.setAttribute("data-k", k);
    if (on) {
      var d = Math.ceil(Math.sqrt(w * w + h * h));
      r.style.width = d + "px";
      r.style.height = d + "px";
      r.style.left = Math.round((w - d) / 2) + "px";
      r.style.top = Math.round((h - d) / 2) + "px";
      setRot(mapRot);
    } else {
      r.style.width = "100%";
      r.style.height = "100%";
      r.style.left = "0";
      r.style.top = "0";
      setRot(0);
    }
    if (lm) lm.invalidateSize({ pan: false });
    return true;
  }
  function rotUpdate() {
    if (!rotWanted() || navHeading === null) return;
    var diff = ((((navHeading - mapRot) % 360) + 540) % 360) - 180;
    if (Math.abs(diff) < 2) return;
    setRot(mapRot + diff * 0.5);
  }
  function routeReadyGPS() {
    return !!(
      pos &&
      isFinite(pos.latitude) &&
      isFinite(pos.longitude) &&
      isFinite(pos.accuracy) &&
      pos.accuracy <= ACC_MAX &&
      Date.now() - lastFix < 15000
    );
  }
  function bearingBetween(a, b) {
    var rad = Math.PI / 180,
      p = a.latitude * rad,
      q = b.latitude * rad,
      d = (b.longitude - a.longitude) * rad;
    return (
      (Math.atan2(
        Math.sin(d) * Math.cos(q),
        Math.cos(p) * Math.sin(q) - Math.sin(p) * Math.cos(q) * Math.cos(d)
      ) /
        rad +
        360) %
      360
    );
  }
  function recordHeading(c) {
    if (!c || !isFinite(c.accuracy) || c.accuracy > ACC_MAX) return;
    if (
      typeof c.heading === "number" &&
      isFinite(c.heading) &&
      c.heading >= 0 &&
      c.heading <= 360 &&
      typeof c.speed === "number" &&
      c.speed > 1
    ) {
      navHeading = c.heading;
      headingAnchor = c;
      return;
    }
    if (!headingAnchor) {
      headingAnchor = c;
      return;
    }
    var d = meters(
      [headingAnchor.longitude, headingAnchor.latitude],
      [c.longitude, c.latitude]
    );
    if (d >= Math.max(12, c.accuracy, headingAnchor.accuracy)) {
      navHeading = bearingBetween(headingAnchor, c);
      headingAnchor = c;
    }
  }
  function navZoom(speed) {
    return typeof speed === "number" && isFinite(speed)
      ? speed >= 25
        ? 15
        : speed >= 13
          ? 16
          : speed >= 5
            ? 17
            : 18
      : 17;
  }
  function navCamera() {
    if (!lm || !routeReadyGPS() || !follow) return;
    var xy = [pos.latitude, pos.longitude];
    if (active) {
      rotLayout();
      rotUpdate();
      var z =
        travelProfile === "foot"
          ? 18
          : travelProfile === "bike"
            ? Math.max(17, navZoom(pos.speed))
            : navZoom(pos.speed);
      z = Math.max(10, Math.min(19, z + zoomBias));
      if (zoomLast !== z || lm.getZoom() !== z) {
        lm.setZoom(z, { animate: false });
        zoomLast = z;
      }
      var fr = el("realmap"),
        p = lm.project(xy, z),
        offset = Math.round((fr ? fr.clientHeight : lm.getSize().y) * 0.2),
        h =
          ((rotWanted() ? mapRot : navHeading === null ? 0 : navHeading) *
            Math.PI) /
          180;
      lm.panTo(
        lm.unproject(
          L.point(p.x + Math.sin(h) * offset, p.y - Math.cos(h) * offset),
          z
        ),
        { animate: false }
      );
    } else if (!route) {
      if (lm.getZoom() < 15) lm.setView(xy, 16, { animate: false });
      else lm.panTo(xy, { animate: false });
    }
  }
  function navResize() {
    setTimeout(function () {
      rotLayout();
      if (lm) {
        lm.invalidateSize({ pan: false });
        navCamera();
      }
      ytPosition();
    }, 180);
  }
  function expandMap() {
    if (page !== 0) {
      page = 0;
      mapExpanded = true;
      render();
      navResize();
    } else {
      mapExpanded = !mapExpanded;
      if (active) {
        autoExpand = mapExpanded;
        save("texAutoExpand", autoExpand);
      }
      applyTheme();
      navLabels();
      navResize();
    }
  }
  function navLabels() {
    quickFavoriteList();
    recentQuick();
    navHud();
    profileUI();
    routeChoices();
    compassUI();
    set("expandBtn", mapExpanded ? "Voltar ao painel" : "Expandir mapa ⛶");
    set("rotBtn", headingUp ? "Mapa: direção ↻" : "Mapa: norte ⬆");
    var cd = autoStartAt ? Math.max(1, Math.ceil((autoStartAt - Date.now()) / 1000)) : 0;
    var ac = el("autoCancel");
    if (ac) ac.style.display = cd ? "" : "none";
    set(
      "quickState",
      navFailure ||
        (cd ? "Iniciando em " + cd + " s…" : "") ||
        (routeBusy
          ? "Calculando rota…"
          : navPending
            ? "Aguardando GPS preciso…"
            : active
              ? "Em navegação"
              : route
                ? "Rota pronta. Toque em Ir agora."
                : destination
                  ? "Destino selecionado"
                  : "Escolha seu destino")
    );
    var lt = el("lastTrip");
    if (lt) {
      lt.disabled = !history.length;
      var ls = lt.querySelector("span");
      if (ls)
        ls.textContent = history.length
          ? history[0].name.split(",")[0].slice(0, 22)
          : "Última rota";
    }
    var e = el("quickGo");
    if (e) {
      e.disabled = !destination || active;
      e.textContent = navGo
        ? "Aguardando rota…"
        : cd
          ? "Ir agora ▶ (" + cd + " s)"
          : "Ir agora ▶";
    }
    var q = el("quickDest");
    if (q) q.style.display = active || driving ? "none" : "";
    set(
      "miniEta",
      route
        ? new Date(
            (progress ? lastFix : route.calculatedAt) +
              (progress ? progress.seconds : route.duration) * 1000
          ).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })
        : "—"
    );
    set(
      "miniRemaining",
      route
        ? ((progress ? progress.remaining : route.distance) / 1000).toFixed(1) +
            " km · " +
            Math.round((progress ? progress.seconds : route.duration) / 60) +
            " min"
        : "—"
    );
    set(
      "miniSpeed",
      routeReadyGPS() && typeof pos.speed === "number" && isFinite(pos.speed)
        ? Math.round(pos.speed * 3.6) + " km/h"
        : "—"
    );
    set(
      "miniMedia",
      ytSpec
        ? ytTitle || "YouTube"
        : spSrc
          ? "Spotify incorporado"
          : mediaName || "Áudio local / rádio"
    );
    set("miniPlay", el("player").paused ? "▶" : "Ⅱ");
    var qf = el("quickRadio");
    if (qf) {
      qf.disabled = !radioFavorites.length;
      qf.textContent = radioFavorites.length
        ? "Rádio favorita ▶"
        : "Salve uma rádio favorita";
    }
    if (active && (!routeReadyGPS() || off)) {
      set("miniEta", "—");
      set("miniRemaining", "Aguardando GPS / rota");
    }
  }
  function quickSearch() {
    return (
      '<div id="quickDest" class="quickdest">' +
      profilePanel() +
      '<div class="fields"><input id="dest" placeholder="Para onde vamos?" onkeydown="if(event.keyCode===13)TEX.search()"><button onclick="TEX.search()">Buscar</button></div><div class="routequick bigtiles"><button onclick="TEX.shortcutGo(\'casa\')">⌂<span>Casa</span></button><button onclick="TEX.shortcutGo(\'trabalho\')">▣<span>Trabalho</span></button><button id="lastTrip" onclick="TEX.recentGo(0)">↺<span>Última rota</span></button><button id="tileRadio" onclick="TEX.resumeAudio()">♫<span>Rádio</span></button><button onclick="TEX.go(1)">★<span>Favoritos</span></button></div><p id="searchstatus" class="muted">Pesquise endereço, cidade ou estabelecimento.</p><div id="results"></div><div id="dashRecent"></div><div id="quickRoutes"></div><small id="quickState" class="destonly"></small><button id="quickGo" class="primary destonly" onclick="TEX.irAgora()" disabled>Ir agora ▶</button><button id="autoCancel" class="destonly" style="display:none" onclick="TEX.autoCancel()">Cancelar início automático</button><button class="destonly" onclick="TEX.clearRoute()">Limpar destino</button></div>'
    );
  }
  function navTop() {
    return '<div class="navtop"><small id="activeProfile"></small><button id="expandBtn" onclick="TEX.expandMap()">Expandir mapa ⛶</button><button onclick="TEX.center()">◎ Recentralizar</button><button id="rotBtn" class="navonly" onclick="TEX.rotToggle()">Mapa</button><button id="voicebtn" class="navonly" onclick="TEX.voice()">Voz</button><button class="destonly" onclick="TEX.navStop()">Encerrar rota</button></div>';
  }
  function navMini() {
    return '<div class="navmini"><div><small>Chegada</small><strong id="miniEta" style="display:block;color:#00d4ff;font-size:23px">—</strong><small id="miniRemaining">—</small></div><div><small>Velocidade GPS</small><strong id="miniSpeed" style="display:block;font-size:22px">—</strong></div><div><small>Áudio</small><strong id="miniMedia" style="display:block">—</strong><button id="quickRadio" onclick="TEX.radioSaved(0)">Rádio favorita ▶</button></div><div class="mediaactions"><button aria-label="Anterior" onclick="TEX.mediaNext(-1)">◀◀</button><button id="miniPlay" aria-label="Pausar ou reproduzir" onclick="TEX.mediaToggle()">▶</button><button aria-label="Próxima" onclick="TEX.mediaNext(1)">▶▶</button></div></div>';
  }
  function navError(msg) {
    navFailure = msg;
    navPending = false;
    navGo = false;
    set("routestatus", msg);
    set("quickState", msg);
    navLabels();
  }
  function navTick() {
    if (
      !navPending ||
      !destination ||
      routeBusy ||
      Date.now() - lastRoute < 1100 ||
      !routeReadyGPS()
    )
      return;
    navPending = false;
    calculate(false);
  }
  function irAgora() {
    if (!destination) {
      navError("Selecione um destino.");
      return;
    }
    navFailure = "";
    navGo = true;
    if (route && routeReadyGPS()) {
      navStart();
      return;
    }
    navPending = true;
    gps();
    navLabels();
    navTick();
  }
  function endNavigation(clear) {
    navPending = false;
    navGo = false;
    navFailure = "";
    autoStartAt = 0;
    pendingAuto = false;
    routeSeq++;
    active = false;
    progress = null;
    driving = false;
    mapExpanded = false;
    follow = true;
    zoomLast = null;
    zoomBias = 0;
    setRot(0);
    if (clear) {
      destination = null;
      route = null;
      alternatives = [];
      results = [];
    }
    page = 0;
    render();
    navResize();
  }
  function quickMedia() {
    return '<div class="quickmedia"><button onclick="TEX.resumeAudio()">▶ Continuar áudio</button><button onclick="TEX.go(3)">Minha música / rádios</button><button onclick="TEX.spotify()">Spotify oficial ↗</button></div><div id="dashFav"></div>';
  }

  var autoExpand = load("texAutoExpand", false) === true,
    autoGo = load("texAutoGo", true) !== false,
    autoStartAt = 0,
    pendingAuto = false;
  function autoCancel() {
    autoStartAt = 0;
    pendingAuto = false;
    navLabels();
  }
  function autoStartTick() {
    if (!autoStartAt) return;
    if (!destination || !route || active || navGo) {
      autoStartAt = 0;
      return;
    }
    if (Date.now() >= autoStartAt) {
      autoStartAt = 0;
      irAgora();
    } else navLabels();
  }
  function viewSettings() {
    return panel(
      "Preferências de navegação",
      '<button id="autoExpandPref" onclick="TEX.autoExpand()">Mapa expandido automático: ' +
        (autoExpand ? "sim" : "não") +
        '</button><button id="autoGoPref" onclick="TEX.autoGoToggle()">Iniciar rota automaticamente (5 s): ' +
        (autoGo ? "sim" : "não") +
        '</button><p class="muted">Memoriza a preferência para iniciar novas rotas. Mapa 2D com norte para cima e seta direcional.</p>'
    );
  }
  function toggleAutoExpand() {
    autoExpand = !autoExpand;
    save("texAutoExpand", autoExpand);
    set(
      "autoExpandPref",
      "Mapa expandido automático: " + (autoExpand ? "sim" : "não")
    );
  }
  function quickFavoriteList() {
    var e = el("dashFav");
    if (!e) return;
    var html = radioFavorites
      .slice(0, 3)
      .map(function (r, i) {
        return (
          '<button class="dashstation" onclick="TEX.radioSaved(' +
          i +
          ')">♫ ' +
          esc(r.name) +
          "</button>"
        );
      })
      .join("");
    if (e.innerHTML !== html) e.innerHTML = html;
  }
  function recentQuick() {
    var e = el("dashRecent");
    if (!e) return;
    var html = (destination ? [] : history.slice(0, 3))
      .map(function (r, i) {
        return (
          '<button class="result" onclick="TEX.recentGo(' +
          i +
          ')">' +
          esc(r.name) +
          "</button>"
        );
      })
      .join("");
    if (e.innerHTML !== html) e.innerHTML = html;
  }
  function navInstructionSymbol(st) {
    var m = (st && st.m) || {},
      d = m.modifier || "";
    if (m.type === "arrive") return "⚑";
    if (m.type === "roundabout" || m.type === "rotary") return "⟳";
    if (d === "uturn") return "↶";
    if (d.indexOf("left") >= 0) return "↰";
    if (d.indexOf("right") >= 0) return "↱";
    return "↑";
  }
  function navHud() {
    set(
      "turnSymbol",
      active && routeReadyGPS() && !off && progress
        ? progress.symbol || "↑"
        : ""
    );
    set(
      "roadName",
      active && routeReadyGPS() && !off && progress ? progress.road || "" : ""
    );
  }

  var travelProfile = load("texProfile", "car"),
    altLines = [],
    moreOpen = false;
  var profiles = {
    car: { label: "Carro", engine: "car" },
    moto: { label: "Moto", engine: "car" },
    bike: { label: "Bicicleta", engine: "bike" },
    foot: { label: "A pé", engine: "foot" }
  };
  if (!Object.prototype.hasOwnProperty.call(profiles, travelProfile))
    travelProfile = "car";
  function routingURL(profile, a, b) {
    var c = a.longitude + "," + a.latitude + ";" + b.lon + "," + b.lat;
    return svc(
      "/api/route?p=" + profiles[profile].engine + "&c=" + c,
      "https://routing.openstreetmap.de/routed-" +
        profiles[profile].engine +
        "/route/v1/driving/" +
        c +
        "?overview=full&geometries=geojson&steps=true&alternatives=true"
    );
  }
  function profilePanel() {
    return (
      '<div class="profilebar" id="profilebar">' +
      Object.keys(profiles)
        .map(function (k) {
          return (
            '<button data-profile="' +
            k +
            '" onclick="TEX.profile(\'' +
            k +
            "')\">" +
            profiles[k].label +
            "</button>"
          );
        })
        .join("") +
      '</div><small id="profileNote"></small>'
    );
  }
  function profileChange(k) {
    if (
      active ||
      driving ||
      !Object.prototype.hasOwnProperty.call(profiles, k) ||
      k === travelProfile
    )
      return;
    travelProfile = k;
    autoStartAt = 0;
    pendingAuto = !!destination;
    save("texProfile", k);
    routeSeq++;
    route = null;
    alternatives = [];
    progress = null;
    navGo = false;
    navFailure = "";
    navPending = !!destination;
    drawRoute();
    updateRoute();
    navLabels();
    if (destination) {
      gps();
      navTick();
    }
  }
  function profileUI() {
    var p = el("profilebar");
    if (p) {
      Array.prototype.forEach.call(p.querySelectorAll("button"), function (b) {
        var selected = b.getAttribute("data-profile") === travelProfile;
        b.className = selected ? "active" : "";
        b.setAttribute("aria-pressed", selected ? "true" : "false");
        b.disabled = active || driving;
      });
    }
    set(
      "profileNote",
      travelProfile === "moto"
        ? "Moto: aproximação com perfil de carro; restrições específicas não verificadas."
        : "Perfil: " + profiles[travelProfile].label
    );
    set("activeProfile", profiles[travelProfile].label);
  }
  function compareRoutes(rs) {
    var fastest = 0,
      shortest = 0;
    rs.forEach(function (r, i) {
      if (r.duration < rs[fastest].duration) fastest = i;
      if (r.distance < rs[shortest].distance) shortest = i;
    });
    return { fastest: fastest, shortest: shortest };
  }
  function routeChoices() {
    var e = el("quickRoutes") || el("alts");
    if (!e) return;
    if (active || driving) {
      if (e.innerHTML) e.innerHTML = "";
      return;
    }
    var best = compareRoutes(alternatives);
    var h = alternatives
      .map(function (r, i) {
        var label =
          (i === best.fastest ? "Mais rápida" : "Alternativa " + (i + 1)) +
          (i === best.shortest ? " · Menor distância" : "");
        return (
          '<button class="routechoice ' +
          (route === r ? "active" : "") +
          '" onclick="TEX.alt(' +
          i +
          ')" aria-pressed="' +
          (route === r ? "true" : "false") +
          '"><strong>' +
          Math.max(1, Math.round(r.duration / 60)) +
          " min</strong> · " +
          (r.distance / 1000).toFixed(1) +
          " km<small>" +
          label +
          "</small></button>"
        );
      })
      .join("");
    if (h)
      h +=
        '<small class="routehint">' +
        (alternatives.length === 1
          ? "O serviço retornou apenas uma rota."
          : "Selecione a rota e toque em Ir agora.") +
        " Sem trânsito ao vivo ou garantia de evitar pedágios.</small>";
    if (e.innerHTML !== h) e.innerHTML = h;
  }
  function chooseAlt(i) {
    if (active || driving || !alternatives[i]) return;
    autoStartAt = 0;
    adopt(alternatives[i]);
    drawRoute();
    updateRoute();
    navLabels();
  }
  function cardinal(h) {
    return ["N", "NE", "L", "SE", "S", "SO", "O", "NO"][
      Math.round((((h % 360) + 360) % 360) / 45) % 8
    ];
  }

  var legacyPreference = load("texLegacyMode", "auto"),
    legacyDetected = detectLegacy(navigator.userAgent || ""),
    legacyMode =
      legacyPreference === "on" ||
      (legacyPreference !== "off" && legacyDetected),
    sensorHeading = null,
    sensorAt = 0,
    sensorStatus = "Não iniciado",
    sensorListening = false,
    diagSeq = 0;
  function detectLegacy(ua) {
    var m = ua.match(/(?:CPU(?: iPhone)? OS|iPhone OS)\s+(\d+)[_\d]*/i);
    return !!(m && Number(m[1]) <= 11);
  }
  function sensorRead(e) {
    var h = e.webkitCompassHeading;
    if (
      typeof h === "number" &&
      isFinite(h) &&
      h >= 0 &&
      h <= 360 &&
      (typeof e.webkitCompassAccuracy !== "number" ||
        (e.webkitCompassAccuracy >= 0 && e.webkitCompassAccuracy <= 45))
    ) {
      sensorHeading = (h + 360) % 360;
      sensorAt = Date.now();
      sensorStatus = "Sensor magnético ativo";
    } else if (
      e.absolute === true &&
      typeof e.alpha === "number" &&
      isFinite(e.alpha)
    ) {
      sensorHeading = (360 - e.alpha) % 360;
      sensorAt = Date.now();
      sensorStatus = "Orientação absoluta disponível";
    }
  }
  function sensorStart() {
    if (sensorListening) return;
    if (!window.DeviceOrientationEvent) {
      sensorStatus = "Sensor indisponível";
      return;
    }
    var D = window.DeviceOrientationEvent;
    function listen() {
      if (sensorListening) return;
      sensorListening = true;
      window.addEventListener("deviceorientation", sensorRead, false);
      window.addEventListener("deviceorientationabsolute", sensorRead, false);
      sensorStatus = "Aguardando leitura do sensor";
      diagUpdate();
    }
    if (typeof D.requestPermission === "function") {
      try {
        D.requestPermission().then(
          function (v) {
            if (v === "granted") listen();
            else {
              sensorStatus = "Permissão recusada";
              diagUpdate();
            }
          },
          function () {
            sensorStatus = "Permissão indisponível";
            diagUpdate();
          }
        );
      } catch (e) {
        sensorStatus = "Permissão indisponível";
      }
    } else listen();
  }
  function headingInfo() {
    if (
      routeReadyGPS() &&
      navHeading !== null &&
      typeof pos.speed === "number" &&
      pos.speed > 1
    )
      return { h: navHeading, source: "GPS" };
    if (sensorHeading !== null && Date.now() - sensorAt < 5000)
      return { h: sensorHeading, source: "Sensor" };
    if (routeReadyGPS() && navHeading !== null)
      return { h: navHeading, source: "Último rumo GPS" };
    return { h: null, source: "Sem direção" };
  }
  function legacySet() {
    if (driving) return;
    var e = el("legacyChoice");
    if (!e) return;
    legacyPreference = e.value;
    save("texLegacyMode", legacyPreference);
    legacyMode =
      legacyPreference === "on" ||
      (legacyPreference === "auto" && legacyDetected);
    render();
    navResize();
  }
  function carTips() {
    return panel(
      "Dicas para o iPad no carro",
      '<ul class="tipbox"><li><strong>Tela sempre acesa:</strong> Ajustes do iPad → Geral → Auto-Bloqueio → <strong>Nunca</strong>.</li><li><strong>Brilho:</strong> reduza à noite; o tema do app já é escuro.</li><li><strong>Energia:</strong> use carregador veicular de boa qualidade com cabo de 30 pinos; bateria antiga cai rápido com GPS ligado.</li><li><strong>GPS:</strong> deixe o iPad com céu aberto no painel por 1–2 minutos antes de sair; o primeiro sinal do iPad 3 demora.</li><li><strong>Ícone na Tela de Início:</strong> se o GPS pedir permissão toda vez, teste também pelo Safari normal.</li><li><strong>Mapa em cache:</strong> <span id="tileInfo"></span></li></ul>'
    );
  }
  function legacySettings() {
    return panel(
      "Compatibilidade do dispositivo",
      '<p>Modo atual: <strong id="legacyStatus"></strong></p><select id="legacyChoice" onchange="TEX.legacySet()"><option value="auto"' +
        (legacyPreference === "auto" ? " selected" : "") +
        '>Automático</option><option value="on"' +
        (legacyPreference === "on" ? " selected" : "") +
        '>Legacy (iPad antigo)</option><option value="off"' +
        (legacyPreference === "off" ? " selected" : "") +
        '>Completo</option></select><button onclick="TEX.sensorStart()">Ativar bússola física</button><button onclick="TEX.runDiag()">Testar conexão e funções</button><div id="diagInfo"></div><p id="diagNetwork">Teste de rede ainda não executado.</p><p class="muted">O iOS 9 não oferece Service Worker. Mapas e rotas precisam de internet. Players externos dependem do serviço e do navegador.</p>'
    );
  }
  function diagUpdate() {
    if (!el("diagInfo")) return;
    set("legacyStatus", legacyMode ? "Legacy · interface leve" : "Completo");
    var lines = [
      "GPS: " +
        (routeReadyGPS()
          ? "posição recebida, precisão " + Math.round(pos.accuracy) + " m"
          : navigator.geolocation
            ? "API disponível; aguardando posição"
            : "API ausente"),
      "Bússola: " + sensorStatus,
      "Mapa: " +
        (window.L ? "biblioteca carregada" : "biblioteca indisponível"),
      "Voz: " +
        (window.speechSynthesis && window.SpeechSynthesisUtterance
          ? "API disponível; teste de áudio necessário"
          : "API ausente"),
      "Áudio MP3: " +
        (el("player").canPlayType("audio/mpeg") || "não informado"),
      "Cache offline: " +
        ("serviceWorker" in navigator ? "API disponível" : "não suportado"),
      "Armazenamento local: " + (storage ? "disponível" : "indisponível")
    ];
    var h = lines
      .map(function (x) {
        return "<p>" + esc(x) + "</p>";
      })
      .join("");
    if (el("diagInfo").innerHTML !== h) el("diagInfo").innerHTML = h;
  }
  function runDiag() {
    gps();
    sensorStart();
    diagUpdate();
    var seq = ++diagSeq;
    set("diagNetwork", "Testando conexão com serviço de clima…");
    requestAny(
      svc(
        "/api/weather?lat=-26.48&lon=-49.08",
        "https://api.open-meteo.com/v1/forecast?latitude=-26.48&longitude=-49.08&current=temperature_2m"
      ),
      function (err, d) {
        if (seq !== diagSeq) return;
        set(
          "diagNetwork",
          err
            ? "Teste HTTPS externo: " + err
            : d && d.current
              ? "Teste HTTPS externo: resposta válida"
              : "Teste HTTPS externo: resposta inesperada"
        );
        diagUpdate();
      }
    );
  }

  function compassUI() {
    var info = headingInfo(),
      h = info.h;
    set(
      "compassValue",
      h === null ? "—" : cardinal(h) + " " + (Math.round(h) % 360) + "°"
    );
    set("compassSource", info.source);
    var a = el("compassArrow");
    if (a) {
      a.setAttribute("transform", "rotate(" + (h === null ? 0 : h) + " 24 24)");
      a.style.opacity = h === null ? ".25" : "1";
    }
  }
  function compassHTML() {
    return '<button class="compass" onclick="TEX.center()" aria-label="Bússola, toque para recentralizar" title="Norte fixo; direção GPS ou sensor do aparelho"><svg viewBox="0 0 48 48" width="48" height="48"><circle cx="24" cy="24" r="22" fill="#0b1726" stroke="#50718c"/><g fill="#cde2f4" font-size="7" text-anchor="middle"><text x="24" y="9">N</text><text x="24" y="45">S</text><text x="5" y="27">O</text><text x="43" y="27">L</text></g><g id="compassArrow"><path d="M24 11L30 25L24 22L18 25Z" fill="#00d4ff"/><path d="M24 37L18 25L24 28L30 25Z" fill="#8aa5bd"/></g></svg><small id="compassValue">—</small><small id="compassSource">Sem direção</small></button>';
  }
  function shortcutGo(k) {
    if (shortcuts[k]) {
      selectDestination(shortcuts[k]);
      irAgora();
    } else {
      TEX.go(1);
      set(
        "searchstatus",
        "Pesquise o endereço e salve como " +
          (k === "casa" ? "casa" : "trabalho") +
          "."
      );
    }
  }
  function recentGo(i) {
    if (history[i]) {
      selectDestination(history[i]);
      irAgora();
    }
  }
  function menuHTML() {
    var items = [
      [0, "Início"],
      [1, "GPS"],
      [3, "Música"],
      [4, "Veículo"]
    ];
    return (
      items
        .map(function (x) {
          return (
            '<button type="button" class="' +
            (page === x[0] ? "active" : "") +
            '" onclick="TEX.go(' +
            x[0] +
            ')">' +
            iconSvg(x[0]) +
            x[1] +
            "</button>"
          );
        })
        .join("") +
      '<button type="button" id="moreButton" aria-haspopup="dialog" aria-expanded="' +
      (moreOpen ? "true" : "false") +
      '" class="' +
      ([2, 5, 6, 7].indexOf(page) >= 0 ? "active" : "") +
      '" onclick="TEX.more()">' +
      iconSvg(7) +
      "Mais</button>"
    );
  }
  function closeMore() {
    moreOpen = false;
    var e = el("moreOverlay");
    if (e) {
      e.hidden = true;
      e.style.display = "none";
    }
    var b = el("moreButton");
    if (b) b.setAttribute("aria-expanded", "false");
  }
  function toggleMore() {
    if (driving) return;
    if (moreOpen) {
      closeMore();
      return;
    }
    var e = el("moreOverlay");
    if (!e) return;
    moreOpen = true;
    var b = el("moreButton");
    if (b) b.setAttribute("aria-expanded", "true");
    e.hidden = false;
    e.style.display = "flex";
  }
  function moreSelect(i) {
    closeMore();
    TEX.go(i);
  }

  function map() {
    return (
      (page === 1
        ? '<button onclick="TEX.expandMap()">Expandir mapa ⛶</button>'
        : "") +
      '<div class="mapframe"><div id="realmap" class="realmap" aria-label="Mapa interativo"><div id="maprot"></div></div>' +
      compassHTML() +
      '<div class="mapzoom"><button type="button" aria-label="Aproximar" onclick="TEX.zoom(1)">+</button><button type="button" aria-label="Afastar" onclick="TEX.zoom(-1)">−</button></div><div class="mapspeed"><div id="limitBadge" class="limitbadge" style="display:none"></div><div class="mapspeedbox"><strong id="mapSpeed">—</strong><small>km/h</small></div></div><small class="osmattr">© OpenStreetMap</small></div><div class="maptools"><button onclick="TEX.gps()">Ativar GPS</button><button onclick="TEX.center()">Minha posição</button><button onclick="TEX.go(1)">Destino e rotas</button></div><small id="mapnotice">Mapa online. GPS depende de permissão.</small><p id="coords">GPS não iniciado</p><a href="https://www.openstreetmap.org/fixthemap" target="_blank" rel="noopener">Reportar erro no mapa</a>'
    );
  }
  // Cache das imagens de mapa já exibidas (IndexedDB). Não baixa regiões inteiras: a política de uso
  // dos mapas do OpenStreetMap proíbe download em massa. Serve para falhas de sinal em áreas já vistas.
  var TILE_MAX = 500,
    TILE_TTL = 14 * 86400000,
    tdb = null,
    tdbState = 0,
    tdbWait = [],
    tcount = 0,
    twrites = true;
  function tdbOpen(cb) {
    if (tdbState === 2) return cb(tdb);
    tdbWait.push(cb);
    if (tdbState === 1) return;
    tdbState = 1;
    function done(db) {
      tdb = db;
      tdbState = 2;
      var q = tdbWait;
      tdbWait = [];
      q.forEach(function (f) {
        f(tdb);
      });
    }
    try {
      var r = window.indexedDB.open("texTiles", 1);
      r.onupgradeneeded = function () {
        var st = r.result.createObjectStore("t");
        st.createIndex("t", "t");
      };
      r.onsuccess = function () {
        try {
          var c = r.result.transaction("t", "readonly").objectStore("t").count();
          c.onsuccess = function () {
            tcount = c.result || 0;
            done(r.result);
          };
          c.onerror = function () {
            done(r.result);
          };
        } catch (e) {
          done(null);
        }
      };
      r.onerror = r.onblocked = function () {
        done(null);
      };
    } catch (e) {
      done(null);
    }
  }
  function tileGet(key, cb) {
    tdbOpen(function (db) {
      if (!db) return cb(null);
      try {
        var q = db.transaction("t", "readonly").objectStore("t").get(key);
        q.onsuccess = function () {
          var v = q.result;
          cb(v && Date.now() - v.t < TILE_TTL ? v.d : null);
        };
        q.onerror = function () {
          cb(null);
        };
      } catch (e) {
        cb(null);
      }
    });
  }
  function tilePut(key, data) {
    if (!twrites) return;
    tdbOpen(function (db) {
      if (!db) return;
      try {
        var tx = db.transaction("t", "readwrite"),
          st = tx.objectStore("t");
        st.put({ d: data, t: Date.now() }, key);
        tcount++;
        tx.onerror = tx.onabort = function () {
          twrites = false; // cota do navegador atingida ou erro: para de gravar
        };
        if (tcount > TILE_MAX) {
          var n = tcount - TILE_MAX + 50;
          tcount -= n;
          var cur = st.index("t").openCursor();
          cur.onsuccess = function () {
            var c = cur.result;
            if (c && n-- > 0) {
              c["delete"]();
              c["continue"]();
            }
          };
        }
      } catch (e) {
        twrites = false;
      }
    });
  }
  function cachedTiles(url, opts) {
    var Layer = L.TileLayer.extend({
      createTile: function (coords, done) {
        var self = this,
          tile = document.createElement("img"),
          key = coords.z + "/" + coords.x + "/" + coords.y,
          fromCache = false;
        tile.alt = "";
        tile.onload = function () {
          if (!fromCache) {
            setTimeout(function () {
              try {
                var c = document.createElement("canvas");
                c.width = tile.naturalWidth || 256;
                c.height = tile.naturalHeight || 256;
                c.getContext("2d").drawImage(tile, 0, 0);
                tilePut(key, c.toDataURL("image/png"));
              } catch (e) {
                /* imagem de outro domínio: não grava */
              }
            }, 60);
          }
          self._tileOnLoad(done, tile);
        };
        tile.onerror = function (e) {
          self._tileOnError(done, tile, e);
        };
        if (!window.indexedDB) {
          tile.src = this.getTileUrl(coords);
          return tile;
        }
        var net = this.getTileUrl(coords);
        tileGet(key, function (data) {
          if (data) {
            fromCache = true;
            tile.src = data;
          } else tile.src = net;
        });
        return tile;
      }
    });
    return new Layer(url, opts);
  }
  function initMap() {
    if (!el("realmap")) return;
    if (!window.L) {
      set(
        "mapnotice",
        "Biblioteca de mapas indisponível. Verifique a internet."
      );
      return;
    }
    lm = L.map("maprot", {
      zoomControl: false,
      attributionControl: false,
      zoomAnimation: !legacyMode,
      fadeAnimation: !legacyMode,
      markerZoomAnimation: !legacyMode,
      preferCanvas: false
    }).setView(
      pos ? [pos.latitude, pos.longitude] : [-14.2, -51.9],
      pos ? 15 : 4
    );
    var tiles = cachedTiles(
      useProxy
        ? "/api/tile?z={z}&x={x}&y={y}"
        : "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
      {
        maxZoom: 19,
        updateWhenIdle: legacyMode,
        keepBuffer: legacyMode ? 1 : 2,
        detectRetina: false
      }
    );
    var tileOk = 0,
      tileBad = 0;
    tiles
      .on("tileload", function () {
        tileOk++;
      })
      .on("tileerror", function () {
        tileBad++;
        set(
          "mapnotice",
          "Algumas imagens do mapa não carregaram. Verifique a conexão."
        );
        // servidor do app sem resposta nas primeiras imagens: tenta o endereço direto uma única vez
        if (useProxy && tileOk === 0 && tileBad === 6) {
          tiles.setUrl("https://tile.openstreetmap.org/{z}/{x}/{y}.png");
        }
      })
      .addTo(lm);
    if (rotWanted()) {
      rotLayout();
      lm.dragging.disable();
    }
    lm.on("dragstart", function () {
      follow = false;
    });
    marker = null;
    line = null;
    pin = null;
    altLines = [];
    drawRoute();
    if (pos) drawPosition();
  }
  function drawPosition() {
    if (!lm || !pos || !routeReadyGPS()) return;
    var xy = [pos.latitude, pos.longitude];
    if (!marker) {
      marker = L.marker(xy, {
        icon: L.divIcon({
          className: "navarrow",
          iconSize: [44, 44],
          iconAnchor: [22, 22],
          html: '<svg viewBox="0 0 44 44" width="44" height="44"><circle cx="22" cy="22" r="20" fill="#008bff" opacity=".25"/><circle class="navdot" cx="22" cy="22" r="8" fill="#fff" stroke="#007bff" stroke-width="3"/><g class="arrowrot"><path d="M22 5L37 36L22 29L7 36Z" fill="#f8fdff" stroke="#007bff" stroke-width="3"/></g></svg>'
        }),
        zIndexOffset: 1000,
        interactive: false
      }).addTo(lm);
    } else marker.setLatLng(xy);
    var e = marker.getElement(),
      g = e && e.querySelector(".arrowrot");
    if (g) {
      g.setAttribute(
        "transform",
        "rotate(" +
          (navHeading === null
            ? 0
            : navHeading - (rotWanted() ? mapRot : 0)) +
          " 22 22)"
      );
      g.style.display = navHeading === null ? "none" : "";
      var dot = e.querySelector(".navdot");
      if (dot) dot.style.display = navHeading === null ? "" : "none";
    }
    navCamera();
  }
  function drawRoute() {
    if (!lm) return;
    altLines.forEach(function (x) {
      lm.removeLayer(x);
    });
    altLines = [];
    if (line) {
      lm.removeLayer(line);
      line = null;
    }
    if (pin) {
      lm.removeLayer(pin);
      pin = null;
    }
    if (destination)
      pin = L.circleMarker([destination.lat, destination.lon], {
        radius: 9,
        color: "#ffffff",
        fillColor: "#e85d04",
        fillOpacity: 1
      }).addTo(lm);
    if (route) {
      if (!active)
        alternatives.forEach(function (r, i) {
          if (r !== route) {
            var l = L.geoJSON(r.geometry, {
              style: { color: "#929eb0", weight: 5, opacity: 0.7 }
            }).addTo(lm);
            l.on("click", function () {
              chooseAlt(i);
            });
            altLines.push(l);
          }
        });
      line = L.geoJSON(route.geometry, {
        style: { color: "#007bff", weight: 7, opacity: 0.95 }
      }).addTo(lm);
      if (active) {
        navCamera();
      } else lm.fitBounds(line.getBounds(), { padding: [22, 22] });
    } else if (destination) lm.setView([destination.lat, destination.lon], 14);
  }
  var useProxy = /^https?:$/.test(location.protocol);
  // svc(): endereço do serviço pelo servidor do próprio app (evita falhas de certificado/CORS do iOS 9);
  // o endereço direto fica como alternativa.
  function svc(proxy, direct) {
    return useProxy ? [proxy, direct] : [direct];
  }
  function requestAny(urls, cb) {
    var i = 0;
    (function next(lastErr) {
      if (i >= urls.length) return cb(lastErr || "Serviço indisponível");
      request(urls[i++], function (err, d) {
        if (err) return next(err);
        cb(null, d);
      });
    })();
  }
  function request(url, cb) {
    var x = new XMLHttpRequest();
    x.open("GET", url, true);
    x.timeout = 20000;
    x.onload = function () {
      if (x.status !== 200)
        return cb("Serviço indisponível (HTTP " + x.status + ")");
      try {
        var data = JSON.parse(x.responseText);
      } catch (e) {
        return cb("Resposta inválida");
      }
      cb(null, data);
    };
    x.onerror = function () {
      cb("Falha de conexão ou bloqueio do serviço");
    };
    x.ontimeout = function () {
      cb("Tempo de espera excedido");
    };
    x.send();
  }
  function showResults() {
    if (!el("results")) return;
    el("results").innerHTML =
      results
        .map(function (r, i) {
          return (
            '<button class="result" onclick="TEX.choose(' +
            i +
            ')">' +
            esc(r.name) +
            "</button>"
          );
        })
        .join("") || "<small>Nenhum resultado.</small>";
  }
  function search() {
    var q = val("dest").trim();
    if (q.length < 3)
      return set("searchstatus", "Informe pelo menos 3 caracteres.");
    if (location.protocol === "file:")
      return set(
        "searchstatus",
        "Publique em HTTPS antes de pesquisar (identificação do site exigida)."
      );
    if (searchBusy || Date.now() - lastSearch < 1100)
      return set("searchstatus", "Aguarde antes de pesquisar novamente.");
    var key = q.toLowerCase();
    if (Object.prototype.hasOwnProperty.call(searchCache, key)) {
      results = searchCache[key];
      showResults();
      set("searchstatus", "Resultados salvos da pesquisa anterior.");
      return;
    }
    lastSearch = Date.now();
    searchBusy = true;
    var seq = ++searchSeq;
    set("searchstatus", "Pesquisando…");
    requestAny(
      svc(
        "/api/geocode?q=" + encodeURIComponent(q),
        "https://nominatim.openstreetmap.org/search?format=jsonv2&countrycodes=br&limit=5&q=" +
          encodeURIComponent(q)
      ),
      function (err, d) {
        searchBusy = false;
        if (seq !== searchSeq) return;
        if (err) return set("searchstatus", err);
        if (!Array.isArray(d))
          return set("searchstatus", "Resposta inesperada");
        results = d
          .map(function (r) {
            return {
              name: r.display_name,
              lat: Number(r.lat),
              lon: Number(r.lon)
            };
          })
          .filter(function (r) {
            return isFinite(r.lat) && isFinite(r.lon);
          });
        if (Object.keys(searchCache).length >= 40) searchCache = {};
        searchCache[key] = results;
        try {
          localStorage.setItem("texsearchcache", JSON.stringify(searchCache));
        } catch (e) {}
        showResults();
        set("searchstatus", results.length + " resultado(s) · OpenStreetMap");
      }
    );
  }
  function choose(i) {
    selectDestination(results[i]);
  }
  function selectDestination(d) {
    if (!d) return;
    results = [];
    if (el("results")) el("results").innerHTML = "";
    if (el("dest")) el("dest").value = d.name;
    driving = false;
    navGo = false;
    navPending = false;
    active = false;
    progress = null;
    alternatives = [];
    destination = d;
    route = null;
    routeSeq++;
    autoStartAt = 0;
    pendingAuto = true;
    applyTheme();
    drawRoute();
    updateRoute();
    navFailure = "";
    navPending = true;
    navGo = false;
    gps();
    set(
      "searchstatus",
      "Destino selecionado. Calculando rota automaticamente."
    );
    navLabels();
    navTick();
  }
  function calculate(auto) {
    if (!destination) return navError("Selecione um destino.");
    if (!pos) {
      navPending = true;
      gps();
      navLabels();
      return;
    }
    if (!routeReadyGPS()) {
      if (!auto) {
        navPending = true;
        gps();
        navLabels();
      }
      return;
    }
    if (routeBusy || Date.now() - lastRoute < 1100) {
      if (!auto) navPending = true;
      navLabels();
      return;
    }
    navPending = false;
    routeBusy = true;
    lastRoute = Date.now();
    var seq = ++routeSeq;
    set("routestatus", "Calculando rota…");
    var url = routingURL(travelProfile, pos, destination);
    requestAny(url, function (err, d) {
      routeBusy = false;
      if (seq !== routeSeq) {
        navTick();
        return;
      }
      if (err) return navError(err);
      if (!d || !d.routes || !d.routes.length)
        return navError("Nenhuma rota rodoviária encontrada.");
      var r = d.routes[0];
      if (
        !r.geometry ||
        !Array.isArray(r.geometry.coordinates) ||
        r.geometry.coordinates.length < 2 ||
        !isFinite(r.distance) ||
        !isFinite(r.duration)
      )
        return navError("Rota inválida.");
      alternatives = d.routes.filter(function (x) {
        return (
          x.geometry &&
          Array.isArray(x.geometry.coordinates) &&
          x.geometry.coordinates.length >= 2 &&
          isFinite(x.distance) &&
          x.distance >= 0 &&
          isFinite(x.duration) &&
          x.duration >= 0
        );
      });
      if (!alternatives.length) return navError("Nenhuma rota válida.");
      adopt(alternatives[compareRoutes(alternatives).fastest]);
      if (auto && driving) active = true;
      drawRoute();
      updateRoute();
      set(
        "routestatus",
        "Rota calculada · OSRM/FOSSGIS · sem trânsito ao vivo"
      );
      navFailure = "";
      if (navGo) {
        navStart();
      } else {
        navPending = false;
        if (autoGo && pendingAuto && !active) {
          autoStartAt = Date.now() + 5000;
          pendingAuto = false;
        }
        navUpdate();
        navLabels();
      }
    });
  }
  function updateRoute() {
    navUI();
    set("destinationlabel", destination ? destination.name : "Não definido");
    set(
      "routedistance",
      route
        ? ((progress ? progress.remaining : route.distance) / 1000).toFixed(1) +
            " km"
        : "—"
    );
    set(
      "routetime",
      route
        ? Math.round((progress ? progress.seconds : route.duration) / 60) +
            " min"
        : "—"
    );
    set(
      "routeeta",
      route
        ? new Date(
            (progress ? lastFix : route.calculatedAt) +
              (progress ? progress.seconds : route.duration) * 1000
          ).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })
        : "—"
    );
    if (
      active &&
      (!pos || Date.now() - lastFix > 30000 || pos.accuracy > ACC_MAX || off)
    ) {
      set("navturn", "Acompanhamento suspenso");
      set("navnext", "—");
      set("routedistance", "—");
      set("routetime", "—");
      set("routeeta", "—");
    }
    if (el("favorites"))
      el("favorites").innerHTML =
        favorites
          .map(function (f, i) {
            return (
              '<button class="result" onclick="TEX.favorite(' +
              i +
              ')">' +
              esc(f.name) +
              "</button>"
            );
          })
          .join("") || "<small>Nenhum favorito salvo.</small>";
  }
  function routePanel() {
    return (
      '<p id="destinationlabel">Não definido</p><div class="routeinfo"><span id="routedistance">—</span> · <span id="routetime">—</span><small>Chegada estimada: <span id="routeeta">—</span></small></div><p id="routestatus" class="muted">Inicie a navegação para acompanhar o trajeto.</p><button onclick="TEX.calculate()">Recalcular (opcional)</button> <button onclick="TEX.clearRoute()">Limpar</button>' +
      navPanel()
    );
  }

  function adopt(r) {
    route = r;
    route.calculatedAt = Date.now();
    progress = null;
    off = 0;
    lastSpoken = "";
    var c = r.geometry.coordinates,
      cum = [0],
      i;
    for (i = 1; i < c.length; i++)
      cum.push(cum[i - 1] + meters(c[i - 1], c[i]));
    r.texCum = cum;
    r.texSteps = [];
    var along = 0;
    (r.legs || []).forEach(function (l) {
      (l.steps || []).forEach(function (st) {
        r.texSteps.push({
          at: along,
          m: st.maneuver || {},
          name: st.name || ""
        });
        along += st.distance || 0;
      });
    });
  }
  function meters(a, b) {
    var k = Math.PI / 180,
      x = (b[0] - a[0]) * k * Math.cos(((a[1] + b[1]) * k) / 2),
      y = (b[1] - a[1]) * k;
    return 6371000 * Math.sqrt(x * x + y * y);
  }
  function match(r, p, prior) {
    var c = r.geometry.coordinates,
      cu = r.texCum,
      best = null,
      k = Math.PI / 180,
      scale = Math.cos(p[1] * k),
      i;
    for (i = 1; i < c.length; i++) {
      var a = c[i - 1],
        b = c[i],
        x = (b[0] - a[0]) * scale,
        y = b[1] - a[1],
        u = (p[0] - a[0]) * scale,
        v = p[1] - a[1],
        den = x * x + y * y,
        t = den ? Math.max(0, Math.min(1, (u * x + v * y) / den)) : 0,
        d =
          6371000 *
          k *
          Math.sqrt(Math.pow(u - t * x, 2) + Math.pow(v - t * y, 2)),
        along = cu[i - 1] + t * (cu[i] - cu[i - 1]);
      if (prior != null && along < prior - 100) continue;
      if (!best || d < best.cross) best = { cross: d, along: along };
    }
    return best;
  }
  function instruction(st) {
    if (!st) return "Siga a rota";
    var m = st.m,
      mod = m.modifier || "",
      dir =
        {
          right: "à direita",
          left: "à esquerda",
          "slight right": "levemente à direita",
          "slight left": "levemente à esquerda",
          "sharp right": "acentuadamente à direita",
          "sharp left": "acentuadamente à esquerda",
          straight: "em frente",
          uturn: "retorno"
        }[mod] || "";
    var t =
      m.type === "arrive"
        ? "Chegada ao destino"
        : m.type === "depart"
          ? "Inicie o trajeto"
          : m.type === "roundabout" || m.type === "rotary"
            ? "Na rotatória, " +
              (m.exit ? "use a saída " + m.exit : "siga a rota")
            : m.type === "merge"
              ? "Entre na via " + dir
              : mod === "uturn"
                ? "Faça o retorno"
                : m.type === "turn"
                  ? "Vire " + dir
                  : m.type === "fork"
                    ? "Mantenha-se " + dir
                    : m.type === "on ramp" || m.type === "off ramp"
                      ? "Pegue a alça " + dir
                      : m.type === "end of road"
                        ? "No fim da via, vire " + dir
                        : "Siga " + dir;
    return t + (st.name && m.type !== "arrive" ? " · " + st.name : "");
  }
  function speak(t) {
    if (!voice || !window.speechSynthesis || !window.SpeechSynthesisUtterance)
      return;
    try {
      var u = new SpeechSynthesisUtterance(t);
      u.lang = "pt-BR";
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(u);
    } catch (e) {
      set("navmsg", "Voz indisponível");
    }
  }
  function navStart() {
    closeMore();
    if (!destination) return navError("Selecione um destino.");
    if (!route || !routeReadyGPS()) {
      navPending = true;
      navGo = true;
      gps();
      navLabels();
      return;
    }
    if (!route.texSteps.length)
      return navError("Serviço não retornou instruções.");
    navGo = false;
    navPending = false;
    navFailure = "";
    active = true;
    follow = true;
    driving = true;
    page = 0;
    mapExpanded = autoExpand;
    zoomBias = 0;
    mapRot = navHeading === null ? 0 : navHeading;
    voice = load("texVoice", true) !== false;
    ytClose();
    spClose();
    progress = null;
    lastSpoken = "";
    history = history.filter(function (h) {
      return h.lat !== destination.lat || h.lon !== destination.lon;
    });
    history.unshift(destination);
    history = history.slice(0, 20);
    save("texhistory", history);
    render();
    navResize();
    speak("Navegação iniciada");
    navUpdate();
  }
  function navUpdate() {
    if (!active || !route || !routeReadyGPS()) {
      navUI();
      return;
    }
    var p = [pos.longitude, pos.latitude],
      m = match(route, p, progress && progress.along);
    if (!m) {
      navUI();
      return;
    }
    if (m.cross > Math.max(65, pos.accuracy * 2)) {
      off++;
      set("navmsg", "Fora da rota · aguardando confirmação");
      set("navturn", "Acompanhamento suspenso");
      set("navnext", "—");
      set("routedistance", "—");
      set("routeeta", "—");
      set("routetime", "—");
      if (off >= 3 && Date.now() - lastAuto > 60000 && !routeBusy) {
        lastAuto = Date.now();
        calculate(true);
      }
      return;
    }
    off = 0;
    var total = route.texCum[route.texCum.length - 1],
      fraction = total ? Math.min(1, m.along / total) : 0,
      done = route.distance * fraction,
      remaining = Math.max(0, route.distance - done),
      steps = route.texSteps,
      idx = 0;
    while (idx < steps.length - 1 && steps[idx].at < done + 15) idx++;
    var st = steps[idx],
      next = Math.max(0, st.at - done);
    progress = {
      along: m.along,
      remaining: remaining,
      seconds: route.duration * (1 - fraction),
      next: next,
      text: instruction(st),
      symbol: navInstructionSymbol(st),
      road: (st && st.name) || ""
    };
    if (remaining < 35 && meters(p, [destination.lon, destination.lat]) < 60) {
      active = false;
      progress.remaining = 0;
      progress.seconds = 0;
      progress.text = "Destino alcançado";
      speak(progress.text);
      driving = false;
      applyTheme();
      navResize();
    } else if (next < 300) {
      var key = idx + ":" + (next < 70 ? "near" : "far");
      if (key !== lastSpoken) {
        lastSpoken = key;
        speak("Em " + Math.round(next / 10) * 10 + " metros. " + progress.text);
      }
    }
    updateRoute();
  }
  // Limite de velocidade da via: consulta o OpenStreetMap (tag maxspeed) pelo servidor do app.
  // Pode não existir para vias sem a informação; nesse caso a placa não aparece.
  var limitVal = 0,
    limitAt = 0,
    limitReq = 0,
    limitPos = null,
    limitBusy = false;
  function limitFetch() {
    if (
      limitBusy ||
      !routeReadyGPS() ||
      Date.now() - limitReq < 8000 ||
      !useProxy
    )
      return;
    var here = [pos.longitude, pos.latitude];
    if (limitPos && meters(limitPos, here) < 60 && Date.now() - limitReq < 30000)
      return;
    limitBusy = true;
    limitReq = Date.now();
    limitPos = here;
    var road = (progress && progress.road) || "";
    request(
      "/api/maxspeed?lat=" +
        pos.latitude.toFixed(5) +
        "&lon=" +
        pos.longitude.toFixed(5) +
        "&name=" +
        encodeURIComponent(road),
      function (err, d) {
        limitBusy = false;
        if (!err && d && typeof d.maxspeed === "number" && d.maxspeed > 0) {
          limitVal = d.maxspeed;
          limitAt = Date.now();
        } else if (!err) {
          limitVal = 0;
        } else {
          limitReq = Date.now() + 120000; // serviço indisponível: tenta de novo só em ~2 min
        }
      }
    );
  }
  function limitUI() {
    var b = el("limitBadge");
    if (!b) return;
    set(
      "mapSpeed",
      routeReadyGPS() && typeof pos.speed === "number" && isFinite(pos.speed)
        ? Math.round(pos.speed * 3.6)
        : "—"
    );
    if (active && !off) limitFetch();
    var lim = active && limitVal && Date.now() - limitAt < 60000 ? limitVal : 0;
    if (!lim) {
      b.style.display = "none";
      return;
    }
    var v =
      routeReadyGPS() && typeof pos.speed === "number" && isFinite(pos.speed)
        ? pos.speed * 3.6
        : 0;
    b.style.display = "block";
    b.className = "limitbadge" + (v > lim + 3 ? " over" : "");
    b.textContent = String(lim);
    b.title = "Limite de velocidade da via (OpenStreetMap), km/h";
  }
  function navPanel() {
    return '<div class="navguide"><strong id="navturn">Navegação assistida</strong><div id="navnext" class="routeinfo">—</div><p id="navmsg" class="muted"></p><button class="primary" onclick="TEX.navStart()">Ir agora ▶</button> <button onclick="TEX.navStop()">Encerrar navegação</button> <button id="voicebtn" onclick="TEX.voice()">Voz desligada</button><div id="alts"></div><p><button onclick="TEX.shortcut(\'casa\',false)">Casa</button> <button onclick="TEX.shortcut(\'trabalho\',false)">Trabalho</button></p><button onclick="TEX.shortcut(\'casa\',true)">Salvar como casa</button> <button onclick="TEX.shortcut(\'trabalho\',true)">Salvar como trabalho</button><div id="recent"></div></div>';
  }
  function navUI() {
    set("navturn", progress ? progress.text : "Navegação assistida");
    set(
      "navnext",
      progress
        ? progress.remaining === 0
          ? "Chegada"
          : Math.round(progress.next) + " m"
        : "—"
    );
    set(
      "navmsg",
      active
        ? !pos || Date.now() - lastFix > 30000 || pos.accuracy > ACC_MAX
          ? "GPS impreciso ou desatualizado · acompanhamento suspenso"
          : off
            ? "Fora da rota · aguardando recálculo"
            : "Em navegação · estimativas sem trânsito ao vivo"
        : "Navegação inativa"
    );
    set("voicebtn", voice ? "Voz ligada" : "Voz desligada");
    routeChoices();
    if (el("recent"))
      el("recent").innerHTML = history.length
        ? "<h2>Destinos recentes</h2>" +
          history
            .map(function (h, i) {
              return (
                '<button class="result" onclick="TEX.recent(' +
                i +
                ')">' +
                esc(h.name) +
                "</button>"
              );
            })
            .join("")
        : "";
  }

  function getWeather() {
    if (!pos || weatherBusy || Date.now() - lastWeather < 600000) return;
    lastWeather = Date.now();
    weatherBusy = true;
    requestAny(
      svc(
        "/api/weather?lat=" + pos.latitude.toFixed(2) + "&lon=" + pos.longitude.toFixed(2),
        "https://api.open-meteo.com/v1/forecast?latitude=" +
          pos.latitude.toFixed(2) +
          "&longitude=" +
          pos.longitude.toFixed(2) +
          "&current=temperature_2m,weather_code"
      ),
      function (err, d) {
        weatherBusy = false;
        weather = !err && d.current ? d.current : null;
        updateWeather();
      }
    );
  }
  function updateWeather() {
    var c = weather && weather.weather_code;
    var desc =
      c === 0
        ? "Céu limpo"
        : c <= 3
          ? "Nuvens"
          : c <= 48
            ? "Nevoeiro"
            : c <= 67
              ? "Chuva"
              : c <= 77
                ? "Neve"
                : c <= 86
                  ? "Pancadas"
                  : "Trovoadas";
    set(
      "weather",
      weather
        ? "Clima: " + weather.temperature_2m + " °C · " + desc + " (Open-Meteo)"
        : "Clima: indisponível ou aguardando GPS"
    );
  }

  var radioFavorites = load("texradios", []),
    radioResults = [],
    mediaName = "",
    mediaError = "",
    mediaStation = null,
    mediaQueue = [],
    mediaIndex = 0,
    objectUrl = null;
  var iconPaths = [
    "M3 12a9 9 0 0 1 18 0 M12 12l5-5 M4 16h16",
    "M3 10L21 3l-7 18-3-8-8-3z",
    "M4 20v-6h3v6 M10 20V9h3v11 M16 20V4h3v16",
    "M9 18V5l12-2v13 M9 18c0 3-6 3-6 0s6-3 6 0 M21 16c0 3-6 3-6 0s6-3 6 0",
    "M3 16V9l3-5h12l3 5v7z M3 10h18 M6 16v3 M18 16v3 M6 13h2 M16 13h2",
    "M5 3a3 3 0 0 1 0 6 3 3 0 0 1 0-6 M19 15a3 3 0 0 1 0 6 3 3 0 0 1 0-6 M5 9v6q0 3 4 3h7",
    "M3 8h4l3-3h7v3h4v10H7l-4-4z M1 10v6 M21 10h2v6h-2",
    "M12 3v3 M12 18v3 M3 12h3 M18 12h3 M6 6l2 2 M16 16l2 2 M6 18l2-2 M16 8l2-2 M12 7a5 5 0 1 0 0 10 5 5 0 1 0 0-10"
  ];
  function iconSvg(i) {
    return (
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' +
      iconPaths[i] +
      '"/></svg>'
    );
  }
  function gauge() {
    var ticks = "";
    for (var i = 0; i <= 24; i++) {
      var a = i * 11.25 - 135,
        r = (a * Math.PI) / 180,
        x = 100 + 78 * Math.sin(r),
        y = 100 - 78 * Math.cos(r),
        xx = 100 + (i % 2 === 0 ? 67 : 72) * Math.sin(r),
        yy = 100 - (i % 2 === 0 ? 67 : 72) * Math.cos(r);
      ticks +=
        '<path d="M' +
        x +
        " " +
        y +
        "L" +
        xx +
        " " +
        yy +
        '" stroke="#83c9ed" stroke-width="' +
        (i % 2 === 0 ? 2 : 1) +
        '"/>';
      if (i % 4 === 0)
        ticks +=
          '<text x="' +
          (100 + 56 * Math.sin(r)) +
          '" y="' +
          (104 - 56 * Math.cos(r)) +
          '" fill="#b9d9e9" font-size="9" text-anchor="middle">' +
          i * 10 +
          "</text>";
    }
    return (
      '<div class="gauge"><svg viewBox="0 0 200 200"><defs><linearGradient id="arc"><stop stop-color="#00e5ff"/><stop offset="1" stop-color="#275bba"/></linearGradient></defs><circle cx="100" cy="100" r="89" fill="#071521" stroke="#345a76"/><path d="M41 159 A83 83 0 1 1 159 159" fill="none" stroke="url(#arc)" stroke-width="7"/>' +
      ticks +
      '<g id="needle" style="visibility:hidden"><path d="M100 100L47 153" stroke="#00e5ff" stroke-width="3"/></g><circle cx="100" cy="100" r="4" fill="#00bfff"/></svg><div class="gaugevalue"><span id="speed">—</span><small>km/h · GPS</small></div></div>'
    );
  }

  var yt = null,
    ytSpec = null,
    ytReady = false,
    ytAllowed = false,
    ytLoading = false,
    ytMsg = "Confirme que está estacionado para usar o YouTube.",
    ytTitle = "",
    ytFav = load("texYoutubeFavorites", []),
    spSrc = "",
    spMsg = "";
  if (!Array.isArray(ytFav)) ytFav = [];
  function ytParse(raw) {
    var m =
      /^https:\/\/(youtu\.be|(?:www\.|m\.|music\.)?youtube\.com)\/([^\s#]*)$/i.exec(
        String(raw).trim()
      );
    if (!m) return null;
    var tail = m[2],
      id = "",
      list = "",
      v = /(?:^|[?&])v=([A-Za-z0-9_-]{11})(?:&|$)/.exec(tail),
      l = /(?:^|[?&])list=([A-Za-z0-9_-]{10,100})(?:&|$)/.exec(tail);
    if (v) id = v[1];
    if (l) list = l[1];
    if (m[1].toLowerCase() === "youtu.be") {
      v = /^([A-Za-z0-9_-]{11})(?:\?|$)/.exec(tail);
      if (v) id = v[1];
    } else {
      v = /^(?:shorts|live|embed)\/([A-Za-z0-9_-]{11})(?:\?|$)/.exec(tail);
      if (v) id = v[1];
    }
    return id || list ? { id: id, list: list } : null;
  }
  function spParse(raw) {
    var m =
      /^https:\/\/open\.spotify\.com\/(?:intl-[a-z]{2}\/)?(?:embed\/)?(track|album|playlist|artist)\/([A-Za-z0-9]{22})(?:[?#][^\s]*)?$/.exec(
        String(raw).trim()
      );
    return m ? "https://open.spotify.com/embed/" + m[1] + "/" + m[2] : "";
  }
  function ytSafe() {
    return !!(
      ytAllowed &&
      !driving &&
      pos &&
      typeof pos.speed === "number" &&
      isFinite(pos.speed) &&
      pos.speed >= 0 &&
      pos.speed < 0.5 &&
      pos.accuracy <= ACC_MAX &&
      Date.now() - lastFix < 15000 &&
      !document.hidden
    );
  }
  function ytControls() {
    return '<div class="ytbox"><strong>YouTube</strong><small id="ytTitle"></small><div id="ytSlot" class="ytSlot"></div><p id="ytMsg" role="status"></p><div class="ytButtons"><button onclick="TEX.ytPrev()" aria-label="Anterior">◀◀</button><button onclick="TEX.ytToggle()" id="ytToggle" aria-label="Reproduzir ou pausar">▶</button><button onclick="TEX.ytNext()" aria-label="Próxima">▶▶</button><button onclick="TEX.ytClose()">Encerrar</button></div></div><div class="spbox"><strong>Spotify</strong><div id="spSlot" class="spSlot"></div><small id="spMsg"></small><button onclick="TEX.spClose()">Encerrar Spotify</button></div>';
  }
  function ytPanel() {
    return panel(
      "YouTube e Spotify · players oficiais",
      '<p>Use os players incorporados somente com o veículo estacionado. Ligue o GPS e confirme abaixo. Se houver movimento, perda de GPS ou modo condução, a reprodução incorporada será encerrada. Para ouvir em movimento, use rádio ou áudio local; Spotify externo depende do iPad.</p><button onclick="TEX.ytPark()">Confirmar estacionamento e ligar GPS</button><div class="fields"><input id="ytUrl" type="url" placeholder="Link de vídeo ou playlist YouTube"><button onclick="TEX.ytLoad()">Carregar YouTube</button><button onclick="TEX.ytSave()">Favoritar</button></div><div id="ytFav"></div><div class="fields"><input id="spUrl" type="url" placeholder="Link Spotify: música, álbum ou playlist"><button onclick="TEX.spLoad()">Carregar Spotify</button></div><p class="muted">Cole links públicos. O Spotify pode limitar a prévia, exigir login ou não funcionar neste navegador.</p>' +
        ytControls()
    );
  }
  function ytPark() {
    if (driving) return alert("Saia do modo condução.");
    ytAllowed = true;
    gps();
    ytMsg =
      "Aguardando GPS preciso com velocidade zero. Confirme somente se estacionado.";
    ytUI();
  }
  function ytSave() {
    var e = el("ytUrl");
    if (!e || !ytParse(e.value)) return alert("Link YouTube inválido.");
    var v = e.value.trim();
    if (ytFav.indexOf(v) < 0) {
      ytFav.push(v);
      ytFav = ytFav.slice(-30);
      save("texYoutubeFavorites", ytFav);
    }
    ytUI();
  }
  function ytLoad() {
    var e = el("ytUrl");
    var v = ytParse(e ? e.value : "");
    if (!v) return alert("Cole um link válido do YouTube.");
    ytStart(v);
  }
  function ytFavorite(i) {
    ytStart(ytParse(ytFav[i] || ""));
  }
  function ytStart(v) {
    if (!v) return;
    if (!ytSafe()) {
      ytMsg =
        "Bloqueado: confirme estacionamento e aguarde GPS com velocidade zero.";
      ytUI();
      return;
    }
    ytClose(false);
    spClose();
    el("player").pause();
    ytSpec = v;
    ytMsg = "Carregando player oficial…";
    ytUI();
    if (page === 3 && el("ytSlot"))
      el("ytSlot").scrollIntoView(legacyMode ? true : { block: "center" });
    ytPosition();
    if (window.YT && typeof window.YT.Player === "function") {
      ytInit();
      return;
    }
    if (!ytLoading) {
      ytLoading = true;
      var a = document.createElement("script");
      a.src = "https://www.youtube.com/iframe_api";
      a.onerror = function () {
        ytLoading = false;
        ytClose(false);
        ytMsg = "API YouTube indisponível.";
        ytUI();
      };
      document.head.appendChild(a);
      setTimeout(function () {
        if (ytLoading) {
          ytLoading = false;
          ytClose(false);
          ytMsg = "API YouTube não respondeu.";
          ytUI();
        }
      }, 20000);
    }
  }
  window.onYouTubeIframeAPIReady = function () {
    ytLoading = false;
    if (ytSpec && ytSafe()) ytInit();
  };
  function ytInit() {
    if (!ytSpec || !ytSafe()) return;
    var v = ytSpec,
      h = el("ytPersist");
    h.innerHTML = '<div id="ytFrame"></div>';
    ytPosition();
    var o = {
      width: "100%",
      height: "100%",
      playerVars: {
        autoplay: 0,
        controls: 1,
        playsinline: 1,
        origin: location.origin
      },
      events: {
        onReady: function () {
          ytReady = true;
          ytMsg = "Pronto. Toque no player para reproduzir.";
          ytUI();
        },
        onStateChange: function (e) {
          if (!ytSpec) return;
          if (!ytSafe()) {
            ytClose();
            return;
          }
          if (e.data === 1) el("player").pause();
          ytMsg =
            e.data === 1
              ? "Reproduzindo"
              : e.data === 2
                ? "Pausado"
                : e.data === 0
                  ? "Finalizado"
                  : e.data === 3
                    ? "Carregando"
                    : "Pronto";
          ytUI();
        },
        onError: function (e) {
          ytMsg =
            "Vídeo indisponível ou incorporação bloqueada (" + e.data + ").";
          ytUI();
        }
      }
    };
    if (v.list) {
      o.playerVars.listType = "playlist";
      o.playerVars.list = v.list;
    }
    if (v.id) o.videoId = v.id;
    try {
      yt = new window.YT.Player("ytFrame", o);
    } catch (e) {
      ytClose(false);
      ytMsg = "Não foi possível iniciar o YouTube.";
      ytUI();
    }
  }
  function embedPosition(holder, slot, active, onHidden) {
    var h = el(holder),
      e = el(slot);
    if (!h) return;
    if (!active || !e || !ytSafe()) {
      h.style.display = "none";
      return;
    }
    var r = e.getBoundingClientRect();
    if (
      r.width < 200 ||
      r.height < 200 ||
      r.top < 0 ||
      r.bottom > window.innerHeight ||
      r.left < 0 ||
      r.right > window.innerWidth
    ) {
      if (h.style.display !== "none" && onHidden) onHidden();
      h.style.display = "none";
      return;
    }
    h.style.display = "block";
    h.style.left = r.left + "px";
    h.style.top = r.top + "px";
    h.style.width = r.width + "px";
    h.style.height = r.height + "px";
  }
  function ytPosition() {
    embedPosition("ytPersist", "ytSlot", !!ytSpec, function () {
      if (ytReady && yt)
        try {
          yt.pauseVideo();
        } catch (e) {}
    });
    embedPosition("spPersist", "spSlot", !!spSrc, function () {
      spClose();
    });
  }
  function ytUI() {
    var e = el("ytSlot");
    if (e) e.style.display = ytSpec ? "block" : "none";
    e = el("spSlot");
    if (e) e.style.display = spSrc ? "block" : "none";
    set("ytMsg", ytMsg);
    set("spMsg", spMsg || "Player incorporado disponível na aba Multimídia.");
    if (ytReady && yt) {
      try {
        var d = yt.getVideoData();
        if (d && d.title) ytTitle = d.title;
        set("ytToggle", yt.getPlayerState() === 1 ? "Ⅱ" : "▶");
      } catch (e) {}
    }
    set("ytTitle", ytTitle);
    var f = el("ytFav");
    if (f) {
      var markup = ytFav
        .map(function (u, i) {
          return (
            '<button class="station" onclick="TEX.ytFavorite(' +
            i +
            ')">' +
            esc(u) +
            "</button>"
          );
        })
        .join("");
      if (f.innerHTML !== markup) f.innerHTML = markup;
    }
    ytPosition();
  }
  function ytClose(reset) {
    var p = yt;
    yt = null;
    ytSpec = null;
    ytReady = false;
    ytTitle = "";
    if (p)
      try {
        p.destroy();
      } catch (e) {}
    el("ytPersist").innerHTML = "";
    if (reset !== false) {
      ytAllowed = false;
      ytMsg = "YouTube encerrado. Confirme estacionamento para reproduzir.";
    }
    ytUI();
  }
  function ytAction(fn) {
    if (!ytSafe()) {
      ytClose();
      return;
    }
    if (!ytReady || !yt) return;
    try {
      fn(yt);
    } catch (e) {
      ytMsg = "Controle indisponível.";
      ytUI();
    }
  }
  function ytToggle() {
    ytAction(function (p) {
      if (p.getPlayerState() === 1) p.pauseVideo();
      else p.playVideo();
    });
  }
  function ytPrev() {
    if (ytSpec && ytSpec.list)
      ytAction(function (p) {
        p.previousVideo();
      });
    else {
      ytMsg = "Anterior disponível em playlists.";
      ytUI();
    }
  }
  function ytNext() {
    if (ytSpec && ytSpec.list)
      ytAction(function (p) {
        p.nextVideo();
      });
    else {
      ytMsg = "Próxima faixa disponível em playlists.";
      ytUI();
    }
  }
  function spLoad() {
    var e = el("spUrl"),
      src = spParse(e ? e.value : "");
    if (!src)
      return alert(
        "Cole um link válido de música, álbum, artista ou playlist Spotify."
      );
    if (!ytSafe()) {
      spMsg = "Confirme estacionamento e aguarde GPS preciso.";
      ytUI();
      return;
    }
    ytClose(false);
    spClose();
    el("player").pause();
    spSrc = src;
    spMsg =
      "Use os controles oficiais do Spotify. Reprodução completa não garantida.";
    var frame = document.createElement("iframe");
    frame.src = src;
    frame.title = "Spotify player";
    frame.setAttribute(
      "allow",
      "autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
    );
    el("spPersist").appendChild(frame);
    ytUI();
    if (page === 3 && el("spSlot"))
      el("spSlot").scrollIntoView(legacyMode ? true : { block: "center" });
    ytPosition();
  }
  function spClose() {
    spSrc = "";
    el("spPersist").innerHTML = "";
    spMsg = "Spotify incorporado encerrado.";
    ytUI();
  }
  function ytGuard() {
    if ((ytSpec || spSrc) && (!ytSafe() || (page !== 0 && page !== 3))) {
      ytClose();
      spClose();
      return;
    }
    if (ytSpec || spSrc) ytUI();
  }
  window.addEventListener("resize", ytPosition);
  window.addEventListener("scroll", ytPosition, true);
  document.addEventListener("visibilitychange", ytGuard);

  function mediaWidget() {
    return '<div class="mediahead"><div class="mediaart">♫</div><strong id="medianame">Nenhum áudio</strong><small id="mediastate">Selecione uma fonte</small></div><div class="mediaactions"><button onclick="TEX.mediaNext(-1)" aria-label="Anterior">◀◀</button><button class="mediabtn" onclick="TEX.mediaToggle()" id="mediatoggle" aria-label="Reproduzir ou pausar">▶</button><button onclick="TEX.mediaNext(1)" aria-label="Próximo">▶▶</button></div><small id="mediaerror" class="mediaerror"></small>';
  }
  function cockpit() {
    return (
      '<div class="cockpit"><div class="leftstack">' +
      panel(
        "Velocidade GPS",
        gauge() +
          '<small id="accuracy">Precisão: —</small>'
      ) +
      panel(
        "Hora local",
        '<div class="clocktile" id="dashclock">—</div><small id="dashdate"></small>'
      ) +
      panel(
        "Meteorologia",
        '<p id="weather">Aguardando GPS</p><p id="maintAlert" class="muted"></p>'
      ) +
      '</div><div class="centerstack">' +
      panel(
        "Navegação",
        navTop() +
          quickSearch() +
          '<div class="turnbanner"><span id="turnSymbol" class="turnsymbol"></span><strong id="navnext">—</strong><span id="navturn">Selecione um destino</span><small id="roadName" style="display:block"></small><small id="navmsg" style="display:block;color:#d0e8f5"></small></div>' +
          map() +
          navMini()
      ) +
      '</div><div class="rightstack">' +
      panel(
        "Chegada prevista",
        '<div class="metric" id="routeeta">—</div><p id="destinationlabel">Sem destino</p><div class="routeinfo"><span><small>Distância</small><br><span id="routedistance">—</span></span><span><small>Tempo</small><br><span id="routetime">—</span></span></div><p><button onclick="TEX.go(1)">Gerenciar rota</button></p>'
      ) +
      panel(
        "Multimídia",
        mediaWidget() +
          ytControls() +
          quickMedia() +
          '<button onclick="TEX.go(3)">Abrir mídia</button> <button onclick="TEX.spotify()">Spotify ↗</button>'
      ) +
      panel(
        "Viagem atual",
        metric("distance", "km registrados") +
          '<button onclick="TEX.begin()">Iniciar</button> <button onclick="TEX.stop()">Encerrar</button>'
      ) +
      "</div></div>"
    );
  }

  var vehicle = load("texvehicle", { odometer: null }),
    fuel = load("texfuel", []),
    services = load("texservices", []);
  function spotifyPanel() {
    return panel(
      "Spotify · serviço externo",
      '<p>Acesse sua conta no aplicativo oficial. O acesso à conta Spotify permanece no serviço oficial. O player incorporado é limitado e só funciona estacionado.</p><button class="spotifylink" onclick="TEX.spotify()">Abrir Spotify ↗</button><p class="muted">O player local será pausado. Retorne ao TEX Drive após iniciar a música. Continuidade do áudio e GPS em segundo plano dependem do iPad. Controles do Spotify permanecem no serviço oficial.</p>'
    );
  }
  function spotify() {
    if (ytSpec || spSrc) {
      ytClose();
      spClose();
    }
    el("player").pause();
    window.open("https://open.spotify.com/", "_blank", "noopener,noreferrer");
  }
  function money(n) {
    return "R$ " + n.toFixed(2).replace(".", ",");
  }
  function fuelStats() {
    var cost = 0,
      liters = 0,
      km = 0,
      used = 0,
      last = null,
      pending = 0;
    fuel
      .slice()
      .sort(function (a, b) {
        return a.km - b.km;
      })
      .forEach(function (f) {
        cost += f.cost;
        liters += f.liters;
        if (last !== null) pending += f.liters;
        if (f.full) {
          if (last !== null && f.km > last) {
            km += f.km - last;
            used += pending;
          }
          last = f.km;
          pending = 0;
        }
      });
    return { cost: cost, liters: liters, km: km, used: used };
  }
  function vehiclePage() {
    var st = fuelStats(),
      total = st.cost,
      groups = { Combustível: st.cost };
    logs.forEach(function (l) {
      var n = Number(String(l[2]).replace("R$ ", ""));
      if (isFinite(n) && n >= 0) {
        total += n;
        var k = l[1].split(" · ")[0];
        groups[k] = (groups[k] || 0) + n;
      }
    });
    var bars = Object.keys(groups)
      .map(function (k) {
        return (
          "<p>" +
          esc(k) +
          " · " +
          money(groups[k]) +
          '</p><div class="vehiclebar"><span style="width:' +
          (total ? (100 * groups[k]) / total : 0) +
          '%"></span></div>'
        );
      })
      .join("");
    return (
      panel(
        "Meu Peugeot · 2008 Griffe 2019",
        '<div class="fields"><input id="odo" type="number" min="0" placeholder="Quilometragem atual" value="' +
          (vehicle.odometer === null ? "" : vehicle.odometer) +
          '"><button onclick="TEX.odo()">Salvar km</button></div><div class="vehiclemetrics">' +
          panel("Despesas registradas", money(total)) +
          panel(
            "Consumo tanque a tanque",
            st.used > 0 ? (st.km / st.used).toFixed(2) + " km/L" : "—"
          ) +
          panel("Combustível registrado", money(st.cost)) +
          panel("Litros registrados", st.liters.toFixed(2) + " L") +
          "</div><small>Consumo calculado somente entre registros de tanque cheio, incluindo abastecimentos intermediários. Não é telemetria.</small>"
      ) +
      panel(
        "Abastecimento",
        '<div class="fields"><input id="fdate" type="date"><input id="fkm" type="number" placeholder="Odômetro km"><input id="fl" type="number" step="0.01" placeholder="Litros"><input id="fc" type="number" step="0.01" placeholder="Total R$"><label><input id="ff" type="checkbox"> Tanque cheio</label><button onclick="TEX.fuel()">Registrar</button></div>' +
          table(
            fuel.map(function (f) {
              return [
                f.date,
                f.km + " km · " + f.liters + " L" + (f.full ? " · cheio" : ""),
                money(f.cost)
              ];
            })
          )
      ) +
      panel(
        "Manutenção e lembretes",
        '<div class="fields"><input id="sname" placeholder="Ex.: troca de óleo"><input id="sdate" type="date"><input id="skm" type="number" placeholder="Próxima revisão km"><button onclick="TEX.service()">Salvar lembrete</button></div>' +
          table(
            services.map(function (t) {
              var due =
                (t.date && t.date <= new Date().toISOString().slice(0, 10)) ||
                (t.km !== null &&
                  vehicle.odometer !== null &&
                  vehicle.odometer >= t.km);
              return [
                t.date || "Sem data",
                t.name + (t.km !== null ? " · " + t.km + " km" : ""),
                due ? "Vencimento atingido" : "Planejado"
              ];
            })
          ) +
          "<small>Alertas exibidos no aplicativo; sem notificações em segundo plano. Intervalos definidos por você conforme manual.</small>"
      ) +
      panel("Distribuição das despesas", bars)
    );
  }
  function dueServices() {
    var today = new Date().toISOString().slice(0, 10);
    return services.filter(function (t) {
      return (
        (t.date && t.date <= today) ||
        (t.km !== null &&
          t.km !== undefined &&
          vehicle.odometer !== null &&
          vehicle.odometer >= t.km)
      );
    });
  }
  function maintAlert() {
    var d = dueServices();
    set(
      "maintAlert",
      d.length
        ? "⚠ Manutenção: " +
            d
              .slice(0, 2)
              .map(function (t) {
                return t.name;
              })
              .join(", ") +
            (d.length > 2 ? " +" + (d.length - 2) : "")
        : ""
    );
  }
  function numberField(id) {
    var v = val(id);
    return v.trim() === "" ? null : Number(v);
  }
  function odo() {
    var k = numberField("odo");
    if (k === null || !isFinite(k) || k < 0)
      return alert("Informe quilometragem válida");
    vehicle.odometer = k;
    save("texvehicle", vehicle);
    render();
  }
  function addFuel() {
    var k = numberField("fkm"),
      l = numberField("fl"),
      c = numberField("fc");
    if (
      !val("fdate") ||
      k === null ||
      !isFinite(k) ||
      k < 0 ||
      !(l > 0) ||
      !isFinite(l) ||
      !(c > 0) ||
      !isFinite(c)
    )
      return alert("Preencha os dados válidos");
    if (
      fuel.some(function (f) {
        return f.km === k;
      })
    )
      return alert("Já existe abastecimento nesse odômetro");
    fuel.push({
      date: val("fdate"),
      km: k,
      liters: l,
      cost: c,
      full: el("ff").checked
    });
    save("texfuel", fuel);
    if (vehicle.odometer === null || k > vehicle.odometer) {
      vehicle.odometer = k;
      save("texvehicle", vehicle);
    }
    render();
  }
  function addService() {
    var n = val("sname").trim(),
      d = val("sdate"),
      k = numberField("skm");
    if (!n || (!d && k === null) || (k !== null && (!isFinite(k) || k < 0)))
      return alert("Informe descrição e data ou quilometragem válida");
    services.push({ name: n, date: d, km: k });
    save("texservices", services);
    render();
  }

  var quickStations = [],
    quickGenre = "",
    quickBusy = false,
    quickMessage = "Escolha um estilo para buscar estações reais.",
    quickSeq = 0,
    lastAudio = load("texLastAudio", null),
    musicResults = [],
    musicMessage = "Busca oficial do YouTube: configure a chave em Ajustes.",
    musicBusy = false,
    musicSeq = 0;
  function genreButtons() {
    return '<div class="genres"><button onclick="TEX.genre(\'\')">Mais ouvidas</button><button onclick="TEX.genre(\'rock\')">Rock</button><button onclick="TEX.genre(\'mpb\')">MPB</button><button onclick="TEX.genre(\'sertanejo\')">Sertanejo</button><button onclick="TEX.genre(\'pop\')">Pop</button><button onclick="TEX.genre(\'80s\')">Anos 80</button><button onclick="TEX.genre(\'90s\')">Anos 90</button><button onclick="TEX.genre(\'electronic\')">Eletrônica</button></div>';
  }
  function quickStationList() {
    var h = el("quickStations");
    if (!h) return;
    var html = quickStations
      .map(function (r, i) {
        return (
          '<div class="qstation"><button onclick="TEX.quickPlay(' +
          i +
          ')">' +
          esc(r.name) +
          "<small>" +
          esc((r.tags || "").slice(0, 60)) +
          '</small></button><button aria-label="Favoritar estação" onclick="TEX.quickFav(' +
          i +
          ')">☆</button></div>'
        );
      })
      .join("");
    if (h.innerHTML !== html) h.innerHTML = html;
    set("quickRadioStatus", quickMessage);
  }
  function stationFrom(r) {
    return {
      name: String(r.name || "Estação"),
      url: r.url_resolved,
      tags: String(r.tags || ""),
      codec: String(r.codec || ""),
      logo: /^https:\/\//i.test(r.favicon || "") ? r.favicon : ""
    };
  }
  function genre(g) {
    if (driving || quickBusy) return;
    quickGenre = g;
    quickBusy = true;
    var seq = ++quickSeq;
    quickMessage = "Buscando estações…";
    quickStationList();
    requestAny(
      svc(
        "/api/radios?tag=" + encodeURIComponent(g),
        "https://de1.api.radio-browser.info/json/stations/search?countrycode=BR&hidebroken=true&limit=40&order=clickcount&reverse=true&tag=" +
          encodeURIComponent(g)
      ),
      function (err, d) {
        if (seq !== quickSeq) return;
        quickBusy = false;
        if (err || !Array.isArray(d)) {
          quickMessage = err || "Catálogo indisponível.";
          quickStationList();
          return;
        }
        quickStations = d
          .filter(function (r) {
            return (
              /^https:\/\//i.test(r.url_resolved || "") && r.lastcheckok !== 0
            );
          })
          .map(stationFrom)
          .slice(0, 24);
        quickMessage = quickStations.length + " estações · Radio Browser";
        quickStationList();
      }
    );
  }
  function quickPlay(i) {
    if (driving) return;
    var r = quickStations[i];
    if (r) {
      mediaQueue = [];
      sourceAudio(r.url, r.name, r);
    }
  }
  function quickFav(i) {
    if (driving) return;
    var r = quickStations[i];
    if (!r) return;
    if (
      !radioFavorites.some(function (x) {
        return x.url === r.url;
      })
    ) {
      radioFavorites.push(r);
      save("texradios", radioFavorites);
    }
    quickMessage = "Favorita: " + r.name;
    quickStationList();
    radioList();
    navLabels();
  }
  function resumeAudio() {
    if (mediaName) {
      mediaToggle();
      return;
    }
    if (
      lastAudio &&
      lastAudio.station &&
      /^https:\/\//i.test(lastAudio.station.url)
    ) {
      var r = lastAudio.station;
      mediaQueue = [];
      sourceAudio(r.url, r.name, r);
      return;
    }
    if (radioFavorites.length) {
      radioSaved(0);
      return;
    }
    if (!driving) TEX.go(3);
    else set("miniMedia", "Escolha uma rádio antes de dirigir");
  }
  function musicKey() {
    try {
      return localStorage.getItem("texYTKey") || "";
    } catch (e) {
      return "";
    }
  }
  function saveMusicKey() {
    var e = el("youtubeKey");
    if (!e) return;
    var k = e.value.trim();
    if (k && !/^[A-Za-z0-9_-]{20,100}$/.test(k))
      return alert("Formato de chave inválido.");
    try {
      if (k) localStorage.setItem("texYTKey", k);
      else localStorage.removeItem("texYTKey");
      e.value = "";
      set(
        "musicKeyStatus",
        k
          ? "Chave salva neste dispositivo. Restrinja-a à API YouTube e ao domínio TEX Drive."
          : "Chave removida."
      );
    } catch (e) {
      set("musicKeyStatus", "Armazenamento indisponível.");
    }
  }
  function musicSettings() {
    return panel(
      "Busca oficial YouTube",
      '<p>Opcional: chave de API do seu projeto Google Cloud, restrita ao domínio e à YouTube Data API v3. A chave fica neste aparelho, não no GitHub. Não informe senha nem segredo de cliente.</p><input id="youtubeKey" type="password" autocomplete="off" placeholder="Chave da API"><button onclick="TEX.saveMusicKey()">Salvar / remover chave</button><p id="musicKeyStatus">' +
        (musicKey()
          ? "Chave configurada neste dispositivo."
          : "Chave ainda não configurada.") +
        '</p><a target="_blank" rel="noopener" href="https://console.cloud.google.com/apis/credentials">Google Cloud · credenciais</a>'
    );
  }
  function musicSearch() {
    if (driving || musicBusy) return;
    var e = el("musicQuery"),
      q = e ? e.value.trim() : "";
    if (q.length < 2) {
      musicMessage = "Informe uma música ou artista.";
      musicList();
      return;
    }
    var key = musicKey();
    if (!key) {
      musicMessage =
        "Configure a chave oficial do YouTube em Ajustes. Enquanto isso, use as rádios e favoritos.";
      musicList();
      return;
    }
    musicBusy = true;
    var seq = ++musicSeq;
    musicMessage = "Buscando no YouTube…";
    musicList();
    request(
      "https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&videoEmbeddable=true&videoCategoryId=10&safeSearch=moderate&maxResults=12&q=" +
        encodeURIComponent(q) +
        "&key=" +
        encodeURIComponent(key),
      function (err, d) {
        if (seq !== musicSeq) return;
        musicBusy = false;
        if (err || !d || !Array.isArray(d.items)) {
          musicMessage =
            "Busca indisponível. Verifique a chave, restrições e cota da API.";
          musicList();
          return;
        }
        musicResults = d.items
          .filter(function (v) {
            return (
              v.id && /^[A-Za-z0-9_-]{11}$/.test(v.id.videoId) && v.snippet
            );
          })
          .map(function (v) {
            return {
              id: v.id.videoId,
              title: String(v.snippet.title || "Vídeo"),
              channel: String(v.snippet.channelTitle || "")
            };
          });
        musicMessage = musicResults.length + " resultados do YouTube";
        musicList();
      }
    );
  }
  function musicList() {
    var h = el("musicResults");
    if (!h) return;
    var html = musicResults
      .map(function (r, i) {
        return (
          '<div class="qstation"><button onclick="TEX.musicPlay(' +
          i +
          ')">' +
          esc(r.title) +
          "<small>" +
          esc(r.channel) +
          '</small></button><button aria-label="Favoritar vídeo" onclick="TEX.musicFav(' +
          i +
          ')">☆</button></div>'
        );
      })
      .join("");
    if (h.innerHTML !== html) h.innerHTML = html;
    set("musicStatus", musicMessage);
  }
  function musicPlay(i) {
    if (driving || !musicResults[i]) return;
    ytStart({ id: musicResults[i].id, list: "" });
  }
  function musicFav(i) {
    var r = musicResults[i];
    if (!r || driving) return;
    var u = "https://www.youtube.com/watch?v=" + r.id;
    if (ytFav.indexOf(u) < 0) {
      ytFav.push(u);
      ytFav = ytFav.slice(-30);
      save("texYoutubeFavorites", ytFav);
    }
    musicMessage = "Adicionado aos favoritos: " + r.title;
    musicList();
    ytUI();
  }
  function audioHome() {
    return panel(
      "Música sem complicação",
      '<div class="musicHero"><button class="primary" onclick="TEX.resumeAudio()">▶ Continuar ouvindo</button><button onclick="TEX.spotify()">Spotify oficial ↗</button></div><h2>Rádios por estilo · sem copiar links</h2>' +
        genreButtons() +
        '<p id="quickRadioStatus"></p><div id="quickStations"></div><h2>Pesquisar músicas no YouTube</h2><div class="fields"><input id="musicQuery" placeholder="Música ou artista" onkeydown="if(event.keyCode===13)TEX.musicSearch()"><button onclick="TEX.musicSearch()">Buscar</button></div><p id="musicStatus"></p><div id="musicResults"></div><p class="muted">YouTube: reprodução somente estacionado e com player visível. Spotify oficial: reprodução e conta dependem do serviço e do aparelho.</p>'
    );
  }

  function iphoneGuide() {
    return panel(
      "Música pelo iPhone (recomendado)",
      '<ol class="tipbox"><li>No iPhone, abra Ajustes → Bluetooth e conecte ao <strong>Peugeot</strong> (o carro vira a caixa de som).</li><li>Abra o Spotify, YouTube Music ou Apple Música no iPhone e toque a playlist.</li><li>Deixe o TEX Drive no iPad só com mapa e GPS. O som e os controles ficam no iPhone ou nos botões do volante.</li><li>O iPad pode continuar com rádio próprio: o app pausa o áudio do iPad se você iniciar vídeo.</li></ol><p class="muted">Motivo: Spotify e YouTube Music exigem navegador moderno, que o iPad 3 (iOS 9) não tem.</p>'
    );
  }
  function mediaPage() {
    return (
      audioHome() +
      iphoneGuide() +
      ytPanel() +
      spotifyPanel() +
      '<div class="row">' +
      panel(
        "Agora tocando",
        mediaWidget() +
          '<label>Volume <input id="mediavol" type="range" min="0" max="1" step="0.1" onchange="document.getElementById(\'player\').volume=Number(this.value)"></label><p class="muted">No iPad, use os controles físicos de volume. Áudio permanece ao trocar de módulo.</p>'
      ) +
      panel(
        "Biblioteca local",
        '<input type="file" accept="audio/*" multiple onchange="TEX.audioFile(this)"><p>Selecione músicas ou podcasts salvos no aparelho.</p><div id="queuelabel"></div><h2>Endereço de áudio autorizado</h2><div class="fields"><input id="stream" placeholder="https://..." type="url"><button onclick="TEX.stream()">Reproduzir</button></div>'
      ) +
      "</div>" +
      panel(
        "Rádios brasileiras",
        '<div class="fields"><input id="radioquery" placeholder="Nome da rádio"><input id="radiotag" placeholder="Gênero (opcional)"><button onclick="TEX.radioSearch()">Buscar rádios</button></div><small id="radiostatus">Catálogo comunitário Radio Browser. Disponibilidade e direitos variam por estação.</small><div class="fields" id="radioresults"></div>'
      ) +
      panel(
        "Favoritas",
        '<div class="fields" id="radiofavorites"></div><button onclick="TEX.radioFav()">Favoritar estação atual</button>'
      )
    );
  }
  function mediaUI() {
    var a = el("player");
    set(
      "medianame",
      ytSpec
        ? ytTitle || "YouTube"
        : spSrc
          ? "Spotify incorporado"
          : mediaName || "Nenhum áudio"
    );
    set("dockname", mediaName);
    set(
      "mediastate",
      !mediaName
        ? "Selecione uma fonte"
        : a.paused
          ? "Pausado / aguardando"
          : "Reproduzindo"
    );
    set("mediatoggle", a.paused ? "▶" : "Ⅱ");
    set("docktoggle", a.paused ? "▶" : "Ⅱ");
    set("mediaerror", mediaError);
    set(
      "queuelabel",
      mediaQueue.length
        ? mediaQueue.length + " arquivo(s) na fila"
        : "Nenhum arquivo selecionado"
    );
    if (el("mediavol")) el("mediavol").value = a.volume;
    el("playerdock").style.display =
      mediaName && page !== 0 && page !== 3 ? "block" : "none";
    radioList();
    ytUI();
    quickStationList();
    musicList();
  }
  function playAudio() {
    var a = el("player");
    try {
      var promise = a.play();
      if (promise && promise.catch)
        promise.catch(function () {
          mediaError =
            "Reprodução não iniciada. Toque em reproduzir ou tente outra fonte.";
          mediaUI();
        });
    } catch (e) {
      mediaError = "Áudio indisponível";
      mediaUI();
    }
  }
  function sourceAudio(url, name, station) {
    if (ytSpec || spSrc) {
      ytClose();
      spClose();
    }
    var a = el("player");
    a.pause();
    if (objectUrl && objectUrl !== url) {
      URL.revokeObjectURL(objectUrl);
      objectUrl = null;
    }
    mediaName = name;
    mediaStation = station;
    mediaError = "";
    if (station) {
      lastAudio = { station: station };
      save("texLastAudio", lastAudio);
    }
    a.src = url;
    playAudio();
    mediaUI();
  }
  function mediaToggle() {
    if (ytSpec) {
      ytToggle();
      return;
    }
    if (spSrc) return;
    var a = el("player");
    if (!mediaName) {
      resumeAudio();
      return;
    }
    if (a.paused) playAudio();
    else a.pause();
    mediaUI();
  }
  function mediaFiles(input) {
    mediaQueue = Array.prototype.slice.call(input.files || []);
    mediaIndex = 0;
    if (mediaQueue.length) playLocal();
  }
  function playLocal() {
    var f = mediaQueue[mediaIndex];
    if (!f) return;
    var u = URL.createObjectURL(f);
    sourceAudio(u, f.name, null);
    objectUrl = u;
  }
  function mediaNext(n) {
    if (ytSpec) {
      if (n < 0) ytPrev();
      else ytNext();
      return;
    }
    if (spSrc) return;
    if (mediaStation && radioFavorites.length) {
      var ix = -1;
      radioFavorites.forEach(function (r, i) {
        if (r.url === mediaStation.url) ix = i;
      });
      radioSaved(
        ix < 0
          ? n > 0
            ? 0
            : radioFavorites.length - 1
          : (ix + n + radioFavorites.length) % radioFavorites.length
      );
      return;
    }
    if (mediaStation || !mediaQueue.length) return;
    mediaIndex = (mediaIndex + n + mediaQueue.length) % mediaQueue.length;
    playLocal();
  }
  function manualStream() {
    var u = val("stream").trim();
    if (!/^https:\/\//i.test(u))
      return alert("Informe uma URL HTTPS autorizada");
    mediaQueue = [];
    sourceAudio(u, "Áudio online", null);
  }
  function radioSearch() {
    var q = val("radioquery"),
      tag = val("radiotag");
    set("radiostatus", "Buscando…");
    requestAny(
      svc(
        "/api/radios?name=" + encodeURIComponent(q) + "&tag=" + encodeURIComponent(tag),
        "https://de1.api.radio-browser.info/json/stations/search?countrycode=BR&hidebroken=true&limit=40&order=clickcount&reverse=true&name=" +
          encodeURIComponent(q) +
          "&tag=" +
          encodeURIComponent(tag)
      ),
      function (err, d) {
        if (err || !Array.isArray(d)) {
          set("radiostatus", err || "Resposta inválida");
          return;
        }
        radioResults = d
          .filter(function (r) {
            return /^https:\/\//i.test(r.url_resolved || "");
          })
          .map(function (r) {
            return {
              name: r.name,
              url: r.url_resolved,
              tags: r.tags || "",
              codec: r.codec || "",
              logo: /^https:\/\//i.test(r.favicon || "") ? r.favicon : ""
            };
          });
        radioList();
        set(
          "radiostatus",
          radioResults.length + " estações HTTPS · Radio Browser"
        );
      }
    );
  }
  function radioList() {
    function card(r, i, fn) {
      return (
        '<button class="station" onclick="TEX.' +
        fn +
        "(" +
        i +
        ')">' +
        (r.logo
          ? '<img loading="lazy" alt="" src="' +
            esc(r.logo) +
            '" width="32" height="32" style="object-fit:contain;vertical-align:middle;margin-right:8px" onerror="this.style.display=\'none\'">'
          : "♫ ") +
        esc(r.name) +
        "<small>" +
        esc((r.tags || "").slice(0, 65)) +
        " · " +
        esc(r.codec || "") +
        "</small></button>"
      );
    }
    if (el("radioresults"))
      el("radioresults").innerHTML = radioResults
        .map(function (r, i) {
          return card(r, i, "radioPlay");
        })
        .join("");
    if (el("radiofavorites"))
      el("radiofavorites").innerHTML =
        radioFavorites
          .map(function (r, i) {
            return card(r, i, "radioSaved");
          })
          .join("") || "<small>Nenhuma estação favorita</small>";
  }
  function radioPlay(i) {
    var r = radioResults[i];
    if (r) {
      mediaQueue = [];
      sourceAudio(r.url, r.name, r);
    }
  }
  function radioSaved(i) {
    var r = radioFavorites[i];
    if (r) {
      mediaQueue = [];
      sourceAudio(r.url, r.name, r);
    }
  }
  function radioFav() {
    if (!mediaStation) return alert("Selecione uma estação primeiro");
    if (
      !radioFavorites.some(function (r) {
        return r.url === mediaStation.url;
      })
    ) {
      radioFavorites.push(mediaStation);
      save("texradios", radioFavorites);
    }
    radioList();
  }
  var audio = el("player");
  ["play", "pause", "playing", "waiting"].forEach(function (e) {
    audio.addEventListener(e, mediaUI);
  });
  audio.addEventListener("error", function () {
    mediaError = "Fonte indisponível ou formato não suportado.";
    mediaUI();
  });
  audio.addEventListener("ended", function () {
    if (mediaQueue.length && mediaIndex < mediaQueue.length - 1) mediaNext(1);
    else mediaUI();
  });

  function table(rows) {
    if (!rows.length) return '<p class="muted">Nenhum registro.</p>';
    return (
      "<table><thead><tr><th>Data / destino</th><th>Descrição</th><th>Valor</th></tr></thead><tbody>" +
      rows
        .map(function (r) {
          return (
            "<tr><td>" +
            esc(r[0]) +
            "</td><td>" +
            esc(r[1]) +
            "</td><td>" +
            esc(r[2]) +
            "</td></tr>"
          );
        })
        .join("") +
      "</tbody></table>"
    );
  }
  function render() {
    if ((ytSpec || spSrc) && page !== 0 && page !== 3) {
      ytClose();
      spClose();
    }
    document.body.setAttribute("data-page", page);
    if (lm) {
      lm.remove();
      lm = null;
    }
    el("nav").innerHTML = menuHTML();
    var b = "";
    if (page === 0) b = cockpit();
    if (page === 1)
      b =
        panel("GPS e localização", map()) +
        panel(
          "Destino",
          profilePanel() +
            '<div class="fields"><input id="dest" placeholder="Endereço ou estabelecimento"><button onclick="TEX.search()">Pesquisar</button></div><p id="searchstatus" class="muted">Pesquisa manual no Brasil. Endereço enviado ao serviço externo.</p><div id="results"></div><button onclick="TEX.external()">Abrir pesquisa externa</button>'
        );
    if (page === 1)
      b += panel(
        "Rotas e alternativas",
        routePanel() +
          '<p><button onclick="TEX.saveFavorite()">Salvar destino favorito</button></p><div id="favorites"></div>'
      );
    if (page === 2)
      b =
        '<div class="row">' +
        panel("Velocidade", metric("speed", "km/h GPS")) +
        panel("Distância", metric("distance", "km GPS")) +
        panel("Máxima", metric("max", "km/h GPS")) +
        panel("Duração", metric("elapsed", "minutos")) +
        "</div>" +
        panel(
          "Registro do trajeto",
          '<button onclick="TEX.begin()">Iniciar</button> <button onclick="TEX.stop()">Encerrar</button><p id="accuracy">Precisão: —</p><p class="muted">Não equivale à telemetria do veículo. GPS em segundo plano não garantido.</p>'
        );
    if (page === 3) b = mediaPage();
    if (page === 4)
      b =
        vehiclePage() +
        panel(
          "Peugeot 2008 Griffe 2019",
          '<div class="fields"><input id="date" type="date"><select id="kind"><option>Abastecimento</option><option>Manutenção</option><option>Seguro</option><option>IPVA</option><option>Outros</option></select><input id="desc" placeholder="Descrição / km"><input id="cost" type="number" min="0" step="0.01" placeholder="Valor R$"><button onclick="TEX.addLog()">Salvar</button></div>'
        ) +
        panel("Histórico de despesas", table(logs));
    if (page === 5)
      b =
        panel(
          "Planejamento de viagens",
          '<div class="fields"><input id="origin" placeholder="Origem"><input id="destination" placeholder="Destino"><input id="km" type="number" placeholder="Distância estimada km"><input id="eff" type="number" placeholder="Consumo km/L"><input id="price" type="number" placeholder="Preço R$/L"><button onclick="TEX.plan()">Calcular e salvar</button></div><p>Distância informada manualmente. Não inclui pedágios.</p>'
        ) + panel("Viagens registradas", table(trips));
    if (page === 6)
      b = panel(
        "Diagnóstico veicular",
        '<div class="row">' +
          panel("RPM", metric("rpm", "sem conexão")) +
          panel("Temperatura", metric("temp", "sem conexão")) +
          panel("Bateria", metric("volt", "sem conexão")) +
          "</div><p>Integração OBD2 não implementada. Nenhum dado simulado. Será necessária uma ponte compatível de leitura.</p>"
      );
    if (page === 7)
      b =
        legacySettings() +
        carTips() +
        viewSettings() +
        musicSettings() +
        panel(
          "Preferências",
          '<button onclick="TEX.backup()">Exportar backup JSON</button><p><label>Restaurar backup JSON <input type="file" accept=".json,application/json" onchange="TEX.restore(this)"></label></p><p class="muted">A restauração substitui os registros locais após confirmação. Exporte uma cópia antes.</p><p><a href="diagnostic/index.html">Ferramenta de diagnóstico</a></p><p>Armazenamento: ' +
            (storage ? "disponibilidade preliminar" : "indisponível") +
            '</p><p>Instalação: Safari → Compartilhar → Adicionar à Tela de Início.</p><p id="installStatus"></p><button onclick="TEX.lite()">Alternar modo leve</button><p id="prefStatus"></p><p>Offline: registros locais e interface; mapas, novas rotas, clima e rádios dependem da internet.</p>'
        );
    el("main").innerHTML =
      "<h1>" +
      names[page] +
      "</h1><small>V2.2 · Navegação assistida online · modo Legacy para iPad antigo · homologação física pendente</small>" +
      b;
    // No Safari iOS 10, falhas do mapa ou mídia não podem impedir os demais botões.
    try { initMap(); } catch (mapError) {
      if (window.texBootErrors) window.texBootErrors.push("Mapa: " + mapError.message);
      set("mapnotice", "Mapa não carregou; os demais controles continuam disponíveis.");
      lm = null;
    }
    try { updateRoute(); } catch (routeError) {
      if (window.texBootErrors) window.texBootErrors.push("Rota: " + routeError.message);
    }
    try { updateWeather(); } catch (weatherError) {
      if (window.texBootErrors) window.texBootErrors.push("Clima: " + weatherError.message);
    }
    try { maintAlert(); } catch (maintError) {
      if (window.texBootErrors) window.texBootErrors.push("Manutenção: " + maintError.message);
    }
    try { mediaUI(); } catch (mediaError) {
      if (window.texBootErrors) window.texBootErrors.push("Mídia: " + mediaError.message);
    }
    if ((page === 1 || page === 0) && results.length) showResults();
    update();
    navLabels();
    if (page === 3 && !quickStations.length && !quickBusy) genre("");
  }
  function applyTheme() {
    theme = "dark";
    themeMode = "manual";
    document.body.className =
      theme +
      (lite ? " lite" : "") +
      (driving ? " driving" : "") +
      (mapExpanded ? " mapexpanded" : "") +
      (destination ? " hasdest" : "") +
      (active ? " navon" : "") +
      (legacyMode ? " legacy" : "");
    set(
      "prefStatus",
      "Tema: escuro premium" + " · modo leve: " + (lite ? "ativo" : "inativo")
    );
    set("driveToggle", driving ? "Sair da condução" : "Condução");
  }
  function connectivity() {
    set(
      "offlineStatus",
      navigator.onLine === false
        ? "Sem internet · serviços externos podem estar indisponíveis."
        : "Rede disponível · serviços externos não verificados"
    );
  }
  function set(id, v) {
    if (el(id)) el(id).textContent = v;
  }
  function update() {
    applyTheme();
    diagUpdate();
    ytGuard();
    navTick();
    navLabels();
    if (marker && marker.getElement())
      marker.getElement().style.opacity = routeReadyGPS() ? "1" : ".35";
    set(
      "installStatus",
      window.texCacheStatus || "Cache não confirmado. Use HTTPS."
    );
    set("dashdate", new Date().toLocaleDateString("pt-BR"));
    set(
      "dashclock",
      new Date().toLocaleTimeString("pt-BR", {
        hour: "2-digit",
        minute: "2-digit"
      })
    );
    set(
      "clock",
      new Date().toLocaleTimeString("pt-BR", {
        hour: "2-digit",
        minute: "2-digit"
      })
    );
    limitUI();
    autoStartTick();
    set(
      "tileInfo",
      tcount
        ? tcount + " imagens guardadas neste aparelho (usadas quando o sinal falha em áreas já vistas)."
        : "vazio por enquanto; as imagens vistas com internet ficam guardadas automaticamente."
    );
    set("distance", dist.toFixed(2));
    set("max", start ? max.toFixed(0) : "—");
    set("elapsed", start ? ((Date.now() - start) / 60000).toFixed(1) : "—");
    if (el("needle")) {
      var speed =
        pos &&
        pos.speed != null &&
        isFinite(pos.speed) &&
        pos.accuracy <= ACC_MAX &&
        Date.now() - lastFix < 30000
          ? Math.max(0, pos.speed * 3.6)
          : null;
      el("needle").setAttribute(
        "transform",
        "rotate(" +
          (speed === null ? 0 : Math.min(240, speed) * 1.125) +
          " 100 100)"
      );
      el("needle").style.visibility = speed === null ? "hidden" : "visible";
      set("speed", speed === null ? "—" : Math.round(speed));
    }
    if (pos) {
      set(
        "speed",
        pos.speed == null ||
          !isFinite(pos.speed) ||
          pos.accuracy > ACC_MAX ||
          Date.now() - lastFix > 30000
          ? "—"
          : (pos.speed * 3.6).toFixed(0)
      );
      set(
        "accuracy",
        Date.now() - lastFix > 30000
          ? "GPS desatualizado"
          : "Precisão: " + pos.accuracy.toFixed(0) + " m"
      );
      set("coords", pos.latitude.toFixed(5) + ", " + pos.longitude.toFixed(5));
      if (el("maplink")) {
        el("maplink").hidden = false;
        el("maplink").href =
          "https://www.openstreetmap.org/?mlat=" +
          pos.latitude +
          "&mlon=" +
          pos.longitude +
          "#map=16/" +
          pos.latitude +
          "/" +
          pos.longitude;
      }
    }
  }
  function gps() {
    if (watch !== null) return;
    if (!navigator.geolocation) {
      set("status", "GPS indisponível");
      return;
    }
    set("status", "Buscando GPS…");
    watch = navigator.geolocation.watchPosition(
      function (p) {
        // cópia dos valores: o navegador pode reaproveitar o mesmo objeto entre leituras
        var cc = p.coords;
        pos = {
          latitude: cc.latitude,
          longitude: cc.longitude,
          accuracy: cc.accuracy,
          speed: cc.speed,
          heading: cc.heading,
          altitude: cc.altitude
        };
        lastFix = p.timestamp || Date.now();
        recordHeading(pos);
        set("status", "GPS ativo");
        if (start && pos.accuracy <= ACC_MAX) {
          if (pos.speed != null) max = Math.max(max, pos.speed * 3.6);
          if (prev) {
            var r = Math.PI / 180,
              a = Math.sin(((pos.latitude - prev.latitude) * r) / 2),
              b = Math.sin(((pos.longitude - prev.longitude) * r) / 2),
              h =
                a * a +
                Math.cos(prev.latitude * r) *
                  Math.cos(pos.latitude * r) *
                  b *
                  b;
            var d = 12742 * Math.asin(Math.sqrt(Math.min(1, h)));
            if (d * 1000 > Math.max(10, pos.accuracy, prev.accuracy)) {
              dist += d;
              prev = pos;
            }
          } else prev = pos;
        }
        drawPosition();
        getWeather();
        navUpdate();
        navTick();
        update();
      },
      function (e) {
        // Erros passageiros (sinal perdido, tempo esgotado) mantêm o último ponto: o app já trata
        // posição antiga como "desatualizada". Só a permissão negada limpa tudo.
        if (e.code !== 1) {
          set(
            "status",
            e.code === 3 ? "GPS sem resposta · aguardando" : "GPS sem sinal · aguardando"
          );
          return;
        }
        set("status", "GPS: permissão negada");
        if (watch !== null) {
          navigator.geolocation.clearWatch(watch);
          watch = null;
        }
        pos = null;
        navHeading = null;
        headingAnchor = null;
        prev = null;
        progress = null;
        off = 0;
        if (marker && lm) {
          lm.removeLayer(marker);
          marker = null;
        }
        navError("Permita o GPS nas configurações e toque em Ir agora.");
        navUI();
        set("speed", "—");
        set("accuracy", "Precisão: —");
        set("coords", "Localização indisponível");
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 }
    );
  }
  function stop() {
    if (active) {
      alert("Encerre a rota antes de desligar o GPS.");
      return;
    }
    navPending = false;
    navGo = false;
    active = false;
    progress = null;
    if (start) {
      trips.push([
        new Date(start).toLocaleDateString(),
        "Trajeto GPS",
        dist.toFixed(2) + " km"
      ]);
      save("textrips", trips);
    }
    start = null;
    prev = null;
    if (watch !== null) {
      navigator.geolocation.clearWatch(watch);
      watch = null;
    }
    pos = null;
    set("status", "GPS encerrado");
    render();
  }
  function val(i) {
    return el(i).value;
  }
  function validateBackup(b) {
    function fail() {
      throw new Error("Estrutura de backup inválida ou incompatível.");
    }
    function str(v) {
      if (typeof v !== "string" || v.length > 10000) fail();
      return v;
    }
    function num(v, min, max) {
      if (typeof v !== "number" || !isFinite(v) || v < min || v > max) fail();
      return v;
    }
    function arr(v, fn) {
      if (!Array.isArray(v) || v.length > 20000) fail();
      return v.map(fn);
    }
    function obj(v) {
      if (!v || typeof v !== "object" || Array.isArray(v)) fail();
      return v;
    }
    function date(v) {
      str(v);
      if (v && !/^\d{4}-\d{2}-\d{2}$/.test(v)) fail();
      return v;
    }
    function row(v) {
      if (!Array.isArray(v) || v.length !== 3) fail();
      return v.map(str);
    }
    function dest(v) {
      obj(v);
      return {
        name: str(v.name),
        lat: num(Number(v.lat), -90, 90),
        lon: num(Number(v.lon), -180, 180)
      };
    }
    function url(v, empty) {
      str(v);
      if (!(empty && v === "") && !/^https:\/\//i.test(v)) fail();
      return v;
    }
    obj(b);
    obj(b.vehicle);
    obj(b.shortcuts);
    var sc = {};
    ["home", "work", "casa", "trabalho"].forEach(function (k) {
      if (Object.prototype.hasOwnProperty.call(b.shortcuts, k))
        sc[k] = dest(b.shortcuts[k]);
    });
    return {
      texvehicle: {
        odometer:
          b.vehicle.odometer === null ? null : num(b.vehicle.odometer, 0, 1e9)
      },
      texfuel: arr(b.fuel, function (v) {
        obj(v);
        if (typeof v.full !== "boolean") fail();
        return {
          date: date(v.date),
          km: num(v.km, 0, 1e9),
          liters: num(v.liters, 0.000001, 1e6),
          cost: num(v.cost, 0.000001, 1e9),
          full: v.full
        };
      }),
      texservices: arr(b.services, function (v) {
        obj(v);
        return {
          name: str(v.name),
          date: date(v.date),
          km: v.km === null ? null : num(v.km, 0, 1e9)
        };
      }),
      texlogs: arr(b.logs, row),
      textrips: arr(b.trips, row),
      texfavorites: arr(b.favorites, dest),
      texhistory: arr(b.history, dest),
      texshortcuts: sc,
      texradios: arr(b.radios, function (v) {
        obj(v);
        return {
          name: str(v.name),
          url: url(v.url, false),
          tags: str(v.tags || ""),
          codec: str(v.codec || ""),
          logo: url(v.logo || "", true)
        };
      })
    };
  }
  function restoreBackup(input) {
    var f = input.files && input.files[0];
    if (!f) return;
    if (f.size > 5 * 1024 * 1024) {
      alert("Arquivo superior a 5 MB.");
      input.value = "";
      return;
    }
    var reader = new FileReader();
    reader.onerror = function () {
      alert("Não foi possível ler o arquivo.");
    };
    reader.onload = function () {
      try {
        var data = validateBackup(JSON.parse(reader.result));
        if (
          !confirm(
            "Substituir registros locais pelos dados deste backup? Exporte uma cópia dos dados atuais antes de confirmar."
          )
        )
          return;
        var keys = Object.keys(data),
          old = {},
          written = [];
        keys.forEach(function (k) {
          old[k] = localStorage.getItem(k);
        });
        try {
          keys.forEach(function (k) {
            localStorage.setItem(k, JSON.stringify(data[k]));
            written.push(k);
          });
        } catch (e) {
          written.forEach(function (k) {
            try {
              if (old[k] === null) localStorage.removeItem(k);
              else localStorage.setItem(k, old[k]);
            } catch (ignore) {}
          });
          throw new Error(
            "Falha no armazenamento. Verifique seus dados antes de repetir."
          );
        }
        alert("Backup restaurado. O aplicativo será recarregado.");
        location.reload();
      } catch (e) {
        alert(e.message || "Backup inválido.");
      } finally {
        input.value = "";
      }
    };
    reader.readAsText(f);
  }
  window.TEX = {
    legacySet: legacySet,
    sensorStart: sensorStart,
    runDiag: runDiag,
    closeMore: closeMore,
    moreSelect: moreSelect,
    profile: profileChange,
    shortcutGo: shortcutGo,
    recentGo: recentGo,
    more: toggleMore,
    autoExpand: toggleAutoExpand,
    genre: genre,
    quickPlay: quickPlay,
    quickFav: quickFav,
    resumeAudio: resumeAudio,
    saveMusicKey: saveMusicKey,
    musicSearch: musicSearch,
    musicPlay: musicPlay,
    musicFav: musicFav,
    expandMap: expandMap,
    autoCancel: autoCancel,
    autoGoToggle: function () {
      autoGo = !autoGo;
      save("texAutoGo", autoGo);
      if (!autoGo) autoCancel();
      set("autoGoPref", "Iniciar rota automaticamente (5 s): " + (autoGo ? "sim" : "não"));
    },
    state: function () {
      return {
        navHeading: navHeading,
        mapRot: mapRot,
        headingUp: headingUp,
        active: active,
        accuracy: pos ? pos.accuracy : null,
        fixAgeMs: pos ? Date.now() - lastFix : null,
        zoom: lm ? lm.getZoom() : null,
        anchor: headingAnchor ? [headingAnchor.longitude, headingAnchor.accuracy] : null,
        lon: pos ? pos.longitude : null,
        tileCache: tcount,
        voice: voice,
        limit: limitVal,
        autoStartAt: autoStartAt,
        legacy: legacyMode
      };
    },
    zoom: function (d) {
      zoomBias = Math.max(-4, Math.min(3, zoomBias + d));
      if (lm && !active) lm.setZoom(lm.getZoom() + d);
      else navCamera();
    },
    rotToggle: function () {
      headingUp = !headingUp;
      save("texHeadingUp", headingUp);
      if (lm) {
        if (headingUp && active) lm.dragging.disable();
        else lm.dragging.enable();
      }
      rotLayout();
      navCamera();
      navLabels();
    },
    irAgora: irAgora,
    ytPark: ytPark,
    ytLoad: ytLoad,
    ytSave: ytSave,
    ytFavorite: ytFavorite,
    ytToggle: ytToggle,
    ytPrev: ytPrev,
    ytNext: ytNext,
    ytClose: ytClose,
    spLoad: spLoad,
    spClose: spClose,
    restore: restoreBackup,
    drive: function () {
      closeMore();
      driving = !driving;
      if (driving) {
        ytClose();
        spClose();
      } else if (active) {
        driving = true;
        return;
      }
      if (driving && page !== 0) {
        page = 0;
        render();
      }
      applyTheme();
      if (lm)
        setTimeout(function () {
          if (lm) lm.invalidateSize();
        }, 150);
    },
    autoTheme: function () {
      themeMode = "manual";
      save("texThemeMode", themeMode);
      applyTheme();
    },
    lite: function () {
      lite = !lite;
      save("texLite", lite);
      applyTheme();
    },
    spotify: spotify,
    odo: odo,
    fuel: addFuel,
    service: addService,
    navStart: navStart,
    navStop: function () {
      endNavigation(true);
    },
    voice: function () {
      voice = !voice;
      save("texVoice", voice);
      navUI();
      if (voice) speak("Orientação por voz ativada");
    },
    alt: chooseAlt,
    shortcut: function (k, store) {
      if (store) {
        if (!destination) return alert("Selecione um destino");
        shortcuts[k] = destination;
        save("texshortcuts", shortcuts);
        navUI();
      } else if (shortcuts[k]) selectDestination(shortcuts[k]);
    },
    recent: function (i) {
      selectDestination(history[i]);
    },
    search: search,
    choose: choose,
    calculate: calculate,
    center: function () {
      follow = true;
      if (routeReadyGPS() && lm) {
        if (active) navCamera();
        else lm.setView([pos.latitude, pos.longitude], 16);
      } else gps();
    },
    clearRoute: function () {
      endNavigation(true);
    },
    saveFavorite: function () {
      if (!destination) return set("routestatus", "Selecione um destino.");
      if (
        !favorites.some(function (f) {
          return f.lat === destination.lat && f.lon === destination.lon;
        })
      ) {
        favorites.push(destination);
        save("texfavorites", favorites);
      }
      updateRoute();
    },
    favorite: function (i) {
      selectDestination(favorites[i]);
    },
    go: function (i) {
      if (driving && i !== 0) return;
      closeMore();
      mapExpanded = false;
      page = i;
      render();
    },
    gps: gps,
    begin: function () {
      if (start) return;
      start = Date.now();
      dist = 0;
      max = 0;
      prev = null;
      gps();
      update();
    },
    stop: stop,
    external: function () {
      var d = val("dest").trim();
      if (d)
        window.open(
          "https://www.openstreetmap.org/search?query=" + encodeURIComponent(d),
          "_blank"
        );
    },
    audioFile: mediaFiles,
    stream: manualStream,
    mediaToggle: mediaToggle,
    mediaNext: mediaNext,
    radioSearch: radioSearch,
    radioPlay: radioPlay,
    radioFav: radioFav,
    radioSaved: radioSaved,
    addLog: function () {
      var c = val("cost");
      if (
        !val("date") ||
        !val("desc") ||
        c === "" ||
        Number(c) < 0 ||
        !isFinite(Number(c))
      )
        return alert("Preencha data, descrição e valor válido");
      logs.push([
        val("date"),
        val("kind") + " · " + val("desc"),
        "R$ " + Number(c).toFixed(2)
      ]);
      save("texlogs", logs);
      render();
    },
    plan: function () {
      var k = Number(val("km")),
        e = Number(val("eff")),
        p = Number(val("price"));
      if (
        !val("origin") ||
        !val("destination") ||
        !(
          k > 0 &&
          e > 0 &&
          p > 0 &&
          isFinite(k) &&
          isFinite(e) &&
          isFinite(p) &&
          isFinite((k / e) * p)
        )
      )
        return alert("Preencha origem, destino e valores positivos");
      trips.push([
        val("destination"),
        val("origin") + " · " + k + " km · " + (k / e).toFixed(1) + " L",
        "R$ " + ((k / e) * p).toFixed(2)
      ]);
      save("textrips", trips);
      render();
    },
    theme: function () {
      themeMode = "manual";
      save("texThemeMode", themeMode);
      theme = "dark";
      save("textheme", theme);
      applyTheme();
    },
    backup: function () {
      var a = document.createElement("a");
      a.href = URL.createObjectURL(
        new Blob(
          [
            JSON.stringify(
              {
                schema: 1,
                vehicle: vehicle,
                fuel: fuel,
                services: services,
                logs: logs,
                trips: trips,
                theme: theme,
                favorites: favorites,
                history: history,
                shortcuts: shortcuts,
                radios: radioFavorites
              },
              null,
              2
            )
          ],
          { type: "application/json" }
        )
      );
      a.download = "tex-drive-backup.json";
      document.body.appendChild(a);
      a.click();
      setTimeout(function () {
        URL.revokeObjectURL(a.href);
        if (a.parentNode) a.parentNode.removeChild(a);
      }, 3000);
    }
  };
  applyTheme();
  connectivity();
  window.addEventListener("online", connectivity);
  window.addEventListener("offline", connectivity);
  render();
  gps();
  if (legacyDetected) sensorStart();
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" || e.keyCode === 27) closeMore();
  });
  setInterval(function () {
    update();
    if (active && !routeReadyGPS()) {
      set("navmsg", "GPS desatualizado · acompanhamento suspenso");
      set("navnext", "—");
      set("navturn", "Acompanhamento suspenso");
      set("routedistance", "—");
      set("routeeta", "—");
      set("routetime", "—");
    }
    if (pos && Date.now() - lastFix > 30000) set("status", "GPS desatualizado");
  }, 1000);
})();
