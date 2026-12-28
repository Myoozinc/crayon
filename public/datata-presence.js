/* DATATA · sello de privacidad (v7). Cifra TODO lo que esta web envía al canal de telemetría con la clave pública de
   DATATA: solo la Mac de DATATA puede leerlo. Si el navegador no puede cifrar, no se envía nada (nunca en texto plano).
   La presencia en vivo (Supabase) deja de llevar IP, ciudad o país. */
(function () {
  'use strict';
  if (window.__dtSeal) return;
  var PUB = 'BFYtub4IFr0ejL+QWX5T2JEusHFl4K2WI58zhCSJbx+W0CMOCmyX5U4msmtG588N5RIV2KH+VoF/b0M3PjLt4uQ=';
  var TOPIC = /^https:\/\/ntfy\.sh\/myoozlabs_live_telemetry_v2_e829fa\/?(\?.*)?$/;
  // Buzón propio de DATATA. Lo que la página dirige al canal de antes (TOPIC) sale cifrado hacia aquí
  var DT_BOX = 'https://www.myoozinc.com/labs/reulive/api/dt';
  var S = (window.crypto && window.crypto.subtle) || null, pubP = null;
  function b64(buf) { var u = new Uint8Array(buf), s = ''; for (var i = 0; i < u.length; i++) s += String.fromCharCode(u[i]); return btoa(s); }
  function unb64(s) { var b = atob(s), u = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; }
  function seal(text) {
    if (!S) return Promise.reject(new Error('sin cifrado'));
    pubP = pubP || S.importKey('raw', unb64(PUB), { name: 'ECDH', namedCurve: 'P-256' }, false, []);
    return Promise.all([pubP, S.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])]).then(function (r) {
      var eph = r[1];
      return S.deriveBits({ name: 'ECDH', public: r[0] }, eph.privateKey, 256).then(function (bits) {
        var info = new TextEncoder().encode('datata-v7'), m = new Uint8Array(32 + info.length);
        m.set(new Uint8Array(bits)); m.set(info, 32);
        return S.digest('SHA-256', m);
      }).then(function (h) { return S.importKey('raw', h, 'AES-GCM', false, ['encrypt']); }).then(function (k) {
        var iv = window.crypto.getRandomValues(new Uint8Array(12));
        return Promise.all([S.encrypt({ name: 'AES-GCM', iv: iv }, k, new TextEncoder().encode(String(text))), S.exportKey('raw', eph.publicKey)])
          .then(function (x) { return JSON.stringify({ dt: 7, k: b64(x[1]), i: b64(iv), c: b64(x[0]) }); });
      });
    });
  }
  window.__dtSeal = seal;
  window.__dtNoGeo = function (o) {
    var c = {}; for (var k in o) if (!/^(ip|city|country|cc|region|lat|lon|org|tz)$/.test(k)) c[k] = o[k]; return c;
  };
  function hdr(h, name) {
    if (!h) return null;
    if (typeof h.get === 'function') return h.get(name);
    for (var k in h) if (k.toLowerCase() === name.toLowerCase()) return h[k];
    return null;
  }
  function dropHdr(h, name) {
    if (!h) return h;
    if (typeof h.delete === 'function') { h.delete(name); return h; }
    var c = {}; for (var k in h) if (k.toLowerCase() !== name.toLowerCase()) c[k] = h[k]; return c;
  }
  var of = window.fetch;
  if (of) window.fetch = function (input, init) {
    try {
      var url = typeof input === 'string' ? input : (input && input.url) || '';
      if (TOPIC.test(url) && init && init.body != null && String(init.method || 'GET').toUpperCase() !== 'GET') {
        var n = {}; for (var k in init) n[k] = init[k];
        if (hdr(init.headers, 'X-DT-Plain')) { n.headers = dropHdr(init.headers, 'X-DT-Plain'); return of.call(window, DT_BOX, n); }  // aviso sin datos personales
        return seal(init.body).then(function (b) { n.body = b; return of.call(window, DT_BOX, n); });
      }
    } catch (e) {}
    return of.apply(window, arguments);
  };
  var nav = window.navigator, ob = nav && nav.sendBeacon && nav.sendBeacon.bind(nav);
  if (ob) nav.sendBeacon = function (url, data) {
    if (TOPIC.test(String(url))) {
      seal(typeof data === 'string' ? data : '').then(function (b) { try { of && of.call(window, DT_BOX, { method: 'POST', body: b, keepalive: true }); } catch (e) {} }).catch(function () {});
      return true;
    }
    return ob(url, data);
  };
})();
/* DATATA · presencia en directo (v4)
   Avisa al dashboard cuando alguien entra, cambia de estado y sale (al cerrar la pestaña).
   - Pocos mensajes (el canal gratuito tiene un límite diario): entrada, salida, cambios reales
     y una señal de vida cada 2 min (5 min con la pestaña oculta).
   - Canal en vivo (Supabase Realtime): el servidor detecta al instante cuando la pestaña se cierra o se corta.
     Solo lleva app, página y estado (sin IP ni ubicación, que van por el aviso de entrada).
   - La misma persona conserva su identificador al pasar de una app del ecosistema a otra por un enlace.
   Cambia APP por la clave de la app en DATATA:
   myooz · reu · stem · acopio_v · acopio_c · indep · dijimu · venezuela · nona · label · myoozu */
(function () {
  'use strict';
  var APP = 'crayon';
  if (/admin|moderador/i.test(location.pathname)) return; // los paneles internos no cuentan como visita
  try { if (window.self !== window.top) return; } catch (e) { return; } // dentro de otra página (p. ej. el mapa dentro de Por Venezuela): avisa la página que lo contiene
  if (window.__datataPresence) return;
  window.__datataPresence = 4;

  var TOPIC = 'https://ntfy.sh/myoozlabs_live_telemetry_v2_e829fa';
  var ECO = ['myoozlabs.vercel.app', 'myoozlabs.com', 'reu-live.vercel.app', 'toolboxlab.vercel.app', 'tinahmbuz-audiostems.hf.space',
    'centro-de-acopio-ven.vercel.app', 'acopio-col.vercel.app', 'indpendent.vercel.app', 'dijimu.vercel.app', 'studio-x-pro.vercel.app', 'porvenezuela.vercel.app', 'interfaz-hazel.vercel.app',
    'myoozinc.com', 'www.myoozinc.com', 'myoozu.vercel.app'];
  var RT_URL = 'wss://hcjjdryltrbagybpygdy.supabase.co/realtime/v1/websocket?apikey=sb_publishable_AFBWrOkX9RqVSfAvIXyeUA_6TCwEJve&vsn=1.0.0', RT_TOPIC = 'realtime:datata';
  var HB_VISIBLE = 120000, HB_HIDDEN = 300000, IDLE = 300;
  function get(s, k) { try { return s.getItem(k); } catch (e) { return null; } }
  function put(s, k, v) { try { s.setItem(k, v); } catch (e) {} }
  function rnd(n) { var s = ''; while (s.length < n) s += Math.random().toString(36).slice(2); return s.slice(0, n); }
  var LS = null, SS = null;
  try { LS = window.localStorage; SS = window.sessionStorage; } catch (e) {}
  var mem = {}, store = function (s) { return s || { getItem: function (k) { return mem[k] || null; }, setItem: function (k, v) { mem[k] = v; } }; };
  LS = store(LS); SS = store(SS);

  /* identificador del visitante: viene en el enlace desde otra app del ecosistema, o se crea aquí */
  var vid = '', from = '', ref = '';
  try { if (document.referrer) ref = new URL(document.referrer).hostname.replace(/^www\./, ''); } catch (e) {}
  try {
    var u = new URL(location.href), qv = u.searchParams.get('_dtv');
    if (qv && /^[a-z0-9]{6,24}$/.test(qv)) { vid = qv; from = (u.searchParams.get('_dtf') || '').slice(0, 16); }
    if (u.searchParams.has('_dtv') || u.searchParams.has('_dtf')) {
      u.searchParams.delete('_dtv'); u.searchParams.delete('_dtf');
      history.replaceState(history.state, '', u.pathname + u.search + u.hash);
    }
  } catch (e) {}
  if (vid) put(LS, 'datata_vid', vid); else vid = get(LS, 'datata_vid') || '';
  if (!vid) { vid = rnd(12); put(LS, 'datata_vid', vid); }

  /* pestaña: se conserva al recargar la misma pestaña */
  var K = 'datata_sid_' + APP, sid = '', since = 0;
  try { var sv = JSON.parse(get(SS, K) || 'null'); if (sv && sv.sid) { sid = sv.sid; since = sv.since; } } catch (e) {}
  function newSid() { sid = rnd(8); since = Date.now(); put(SS, K, JSON.stringify({ sid: sid, since: since })); }
  if (!sid) newSid();

  var geo = {};
  try { var g = JSON.parse(get(LS, 'datata_geo3') || 'null'); if (g && g.ip && g.cc && Date.now() - g.t < 6 * 3600000) { geo = g; try { window.__myoozGeo = geo; } catch (e) {} } } catch (e) {}

  /* actividad real de la persona (distingue "está usando la app" de "dejó la pestaña abierta") */
  var lastAct = Date.now(), actT = 0, sentIdle = false, lastSent = 0, left = false, started = false;
  function idleSecs() { return Math.max(0, Math.round((Date.now() - lastAct) / 1000)); }
  function act() {
    var n = Date.now(); if (n - actT < 1000) return; actT = n; lastAct = n;
    if (sentIdle && started && !left) send('heartbeat'); // vuelve a estar activa: aviso inmediato
  }
  ['pointerdown', 'pointermove', 'keydown', 'scroll', 'touchstart', 'wheel'].forEach(function (t) {
    window.addEventListener(t, act, { passive: true, capture: true });
  });

  function send(ev, beacon) {
    var idle = idleSecs();
    sentIdle = idle >= IDLE; lastSent = Date.now();
    if (ev !== 'leave') rtTrack(false);
    var locStr = [geo.city, geo.country].filter(Boolean).join(', ');
    var payloadObj = {
      v: 3, event: ev, app: APP, sid: sid, since: since, vid: vid, from: from,
      ip: geo.ip || '', city: geo.city || '', country: geo.country || '',
      cc: geo.cc || '', region: geo.region || '',
      url: location.pathname, userAgent: navigator.userAgent, ref: ref,
      vis: document.visibilityState || 'visible', idle: idle
    };
    if (ev === 'join') {
      payloadObj.text = '🟢 Cliente conectado en ' + (location.pathname || '/') + (locStr ? ' · ' + locStr : '');
    }
    var body = JSON.stringify(payloadObj);
    try {
      if (beacon && navigator.sendBeacon && navigator.sendBeacon(TOPIC, body)) return;
      var fetchInit = { method: 'POST', body: body, keepalive: true };
      if (ev === 'join') {
        fetchInit.headers = {
          'Title': '🟢 Cliente conectado · ' + (location.pathname || '/'),
          'Tags': 'bust_in_silhouette'
        };
      }
      fetch(TOPIC, fetchInit).catch(function () {});
    } catch (e) {}
  }
  /* canal en vivo: presencia en Supabase Realtime */
  var ws = null, wsRef = 0, wsJoin = '', wsOk = false, wsHb = null, wsRetry = 0, wsT = null, rtSig = '';
  function rtState() {
    return { v: 4, app: APP, sid: sid, since: since, vid: vid, from: from, url: location.pathname, ref: ref,
      dev: /Mobile|Android|iPhone|iPad/i.test(navigator.userAgent) ? 'Móvil' : 'Escritorio',
      vis: document.visibilityState || 'visible', idle: idleSecs() >= IDLE ? idleSecs() : 0 };
  }
  function rtPush(msg) { try { if (ws && ws.readyState === 1) ws.send(JSON.stringify(msg)); } catch (e) {} }
  function rtTrack(force) {
    if (!wsOk) return;
    var st = rtState(), sig = st.url + '|' + st.vis + '|' + (st.idle > 0) + '|' + sid;
    if (!force && sig === rtSig) return; rtSig = sig;
    rtPush({ topic: RT_TOPIC, event: 'presence', payload: { type: 'presence', event: 'track', payload: (window.__dtNoGeo ? window.__dtNoGeo(st) : st) }, ref: String(++wsRef), join_ref: wsJoin });
  }
  function rtConnect() {
    clearTimeout(wsT);
    if (left || !window.WebSocket || (ws && ws.readyState <= 1)) return;
    try { ws = new WebSocket(RT_URL); } catch (e) { return; }
    ws.onopen = function () {
      wsRetry = 0; wsJoin = String(++wsRef);
      rtPush({ topic: RT_TOPIC, event: 'phx_join', payload: { config: { broadcast: { self: false }, presence: { key: APP + ':' + sid, enabled: true }, private: false } }, ref: wsJoin, join_ref: wsJoin });
      clearInterval(wsHb);
      wsHb = setInterval(function () { rtPush({ topic: 'phoenix', event: 'heartbeat', payload: {}, ref: String(++wsRef) }); }, 25000);
    };
    ws.onmessage = function (e) {
      try { var m = JSON.parse(e.data); if (m.event === 'phx_reply' && m.ref === wsJoin && m.payload && m.payload.status === 'ok') { wsOk = true; rtTrack(true); } } catch (x) {}
    };
    ws.onclose = function () {
      wsOk = false; clearInterval(wsHb); ws = null;
      if (!left) wsT = setTimeout(rtConnect, Math.min(30000, 1000 * Math.pow(2, wsRetry++)));
    };
  }
  function rtClose() { clearTimeout(wsT); clearInterval(wsHb); wsOk = false; if (ws) { try { ws.close(); } catch (e) {} ws = null; } }

  function start() {
    if (started && !left) return;
    started = true; left = false;
    send('join');
    rtConnect();
  }
  function stop() {
    if (left || !started) return;
    left = true;
    send('leave', true);
    rtClose();
  }
  /* señal de vida espaciada + aviso cuando pasa a "sin actividad" */
  setInterval(function () {
    if (!started || left) return;
    var hidden = document.visibilityState === 'hidden';
    if ((idleSecs() >= IDLE) !== sentIdle) { send('heartbeat'); return; }
    if (Date.now() - lastSent >= (hidden ? HB_HIDDEN : HB_VISIBLE)) send('heartbeat');
  }, 20000);

  /* ubicación: /api/geo (Vercel Edge ~10ms) primero; respaldo ipapi.co / ipwho.is; nunca espera más de 1,5 s */
  function saveGeo(x) {
    geo = {
      ip: x.ip || '',
      city: x.city || '',
      country: x.country_name || x.country || '',
      cc: String(x.countryCode || x.country_code || '').toUpperCase(),
      region: String(x.region || x.region_code || '').toUpperCase(),
      t: Date.now()
    };
    put(LS, 'datata_geo3', JSON.stringify(geo));
    try { window.__myoozGeo = geo; } catch (e) {}
  }
  if (geo.ip && geo.cc) start();
  else {
    var t = setTimeout(start, 1500);
    var geoP = window.__myoozGeoPromise || (window.__myoozGeoPromise = fetch('/api/geo').then(function (r) { return r.json(); }).catch(function () { return null; }));
    Promise.resolve(geoP)
      .then(function (x) { if (!x || (!x.countryCode && !x.ip)) throw 0; saveGeo(x); })
      .catch(function () {
        return fetch('https://ipapi.co/json/')
          .then(function (r) { return r.json(); })
          .then(function (x) { if (!x || !x.ip) throw 0; saveGeo(x); })
          .catch(function () {
            return fetch('https://ipwho.is/').then(function (r) { return r.json(); }).then(function (x) { if (x && x.ip) saveGeo(x); }).catch(function () {});
          });
      })
      .then(function () { clearTimeout(t); if (!started) start(); else if (!left && (geo.ip || geo.cc)) send('heartbeat'); });
  }

  /* aviso inmediato al ocultar / volver a mostrar la pestaña */
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible') { lastAct = Date.now(); if (!ws && started && !left) rtConnect(); }
    if (started && !left) send('heartbeat');
  });

  /* apps de una sola página: avisar también cuando cambia de sección */
  var lastPath = location.pathname, navT = null;
  function onNav() {
    if (location.pathname === lastPath) return;
    lastPath = location.pathname;
    clearTimeout(navT);
    navT = setTimeout(function () { if (started && !left) send('heartbeat'); }, 250);
  }
  ['pushState', 'replaceState'].forEach(function (m) {
    var o = history[m];
    history[m] = function () { var r = o.apply(this, arguments); onNav(); return r; };
  });
  window.addEventListener('popstate', onNav);

  /* enlaces hacia otras apps del ecosistema: llevan el identificador para que cuente como la misma persona */
  function tag(href) {
    try {
      var x = new URL(href, location.href);
      if (x.host === location.host || ECO.indexOf(x.host.replace(/^www\./, '')) < 0) return href;
      x.searchParams.set('_dtv', vid); x.searchParams.set('_dtf', APP);
      return x.toString();
    } catch (e) { return href; }
  }
  function onLink(e) {
    var a = e.target && e.target.closest && e.target.closest('a[href]');
    if (!a) return;
    var h = tag(a.href); if (h !== a.href) a.href = h;
  }
  ['pointerdown', 'touchstart', 'click', 'auxclick', 'keydown'].forEach(function (t) {
    document.addEventListener(t, onLink, { capture: true, passive: true });
  });
  var wo = window.open;
  if (wo) window.open = function (url) { var a = [].slice.call(arguments); if (typeof url === 'string') a[0] = tag(url); return wo.apply(window, a); };

  window.addEventListener('pagehide', stop);
  window.addEventListener('pageshow', function (e) { if (e.persisted && left) { newSid(); rtSig = ''; started = false; start(); } });
  window.addEventListener('online', function () { if (started && !left) rtConnect(); });
})();
