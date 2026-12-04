/* TEX Drive V2.2 - inicializacao segura para Safari iOS 10 (ES5) */
(function (w, d) {
  "use strict";
  var errors = [];
  var prev = w.onerror;
  function failure(message) {
    if (errors.length < 6) errors.push(String(message || "Erro desconhecido"));
    w.texBootErrors = errors;
  }
  w.onerror = function (msg, src, line, col, err) {
    failure(String(msg) + " em " + String(src || "") + ":" + String(line || 0));
    if (typeof prev === "function") return prev.apply(this, arguments);
    return false;
  };
  function el(id) { return d.getElementById(id); }
  function add(parent, tag, content) {
    var x = d.createElement(tag);
    if (content) x.appendChild(d.createTextNode(content));
    parent.appendChild(x);
    return x;
  }
  function rescue() {
    if (w.TEX && typeof w.TEX.go === "function" && el("nav") && el("nav").getElementsByTagName("button").length) return;
    var n = el("nav"), m = el("main"), status = el("status");
    if (!n || !m) return;
    if (status) status.innerHTML = "Modo de recuperação iPad";
    n.innerHTML = "";
    m.innerHTML = "";
    add(m, "h1", "TEX Drive — Modo de recuperação");
    add(m, "p", "O navegador não conseguiu iniciar a interface completa. Use as funções básicas abaixo e o diagnóstico para identificar o erro.");
    var detail = add(m, "p", errors.length ? errors.join(" | ") : "Falha de carregamento do aplicativo; possível cache ou recurso não suportado.");
    detail.style.wordBreak = "break-word";
    function button(name, callback) {
      var b = add(n, "button", name);
      b.type = "button";
      b.onclick = callback;
      b.style.display = "block";
      b.style.width = "100%";
      return b;
    }
    button("Diagnóstico", function () { w.location.href = "/diagnostic/"; });
    button("Recarregar", function () { w.location.href = "/?compat=22"; });
    button("GPS básico", function () {
      if (!navigator.geolocation) { add(m, "p", "GPS indisponível neste Safari."); return; }
      add(m, "p", "Solicitando permissão para localização...");
      navigator.geolocation.getCurrentPosition(function (p) {
        var lat=p.coords.latitude, lon=p.coords.longitude;
        var a=add(m,"a","Abrir posição no mapa");
        a.href="https://www.openstreetmap.org/?mlat="+encodeURIComponent(lat)+"&mlon="+encodeURIComponent(lon)+"#map=16/"+encodeURIComponent(lat)+"/"+encodeURIComponent(lon);
        a.target="_blank";
      }, function (e) { add(m,"p","GPS: "+e.message); }, {enableHighAccuracy:true,timeout:20000});
    });
  }
  w.texBootCheck = rescue;
  if (d.readyState === "complete") w.setTimeout(rescue, 800);
  else w.addEventListener("load", function () { w.setTimeout(rescue, 800); }, false);
})(window, document);
