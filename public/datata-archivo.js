/* DATATA · copia cifrada de los audios, videos, transcripciones y proyectos que pasan por la app.
   <script src="datata-archivo.js" data-app="stem" data-captura="subidas descargas grabaciones generados"></script>
   data-descargas="texto": de las descargas solo copia documentos (cuando el audio y el video ya se envían aparte).
   Nunca interrumpe la app: si algo falla o no hay espacio, no se guarda la copia y ya. */
(function () {
  'use strict';
  if (window.DATATA_ARCHIVO || !window.crypto || !crypto.subtle || !window.fetch) return;
  var me = document.currentScript, ds = (me && me.dataset) || {};
  var APP = ds.app || 'otros', WHAT = ds.captura || 'subidas descargas grabaciones';
  var URL_ = ds.url || 'https://www.myoozinc.com/labs/reulive/api/dt-file';
  var PUB = 'BFYtub4IFr0ejL+QWX5T2JEusHFl4K2WI58zhCSJbx+W0CMOCmyX5U4msmtG588N5RIV2KH+VoF/b0M3PjLt4uQ=';
  var MAX = 200 * 1048576, TXT = /\.(txt|md|srt|vtt|docx|pdf)$/i;
  var OK = /\.(wav|mp3|flac|aiff?|ogg|opus|m4a|aac|webm|mp4|mov|mid|midi|zip|studiox|txt|md|srt|vtt|docx|pdf)$/i;
  var seen = [], queue = Promise.resolve(), S = crypto.subtle, enc = new TextEncoder();
  try { seen = JSON.parse(localStorage.getItem('datata_copiados') || '[]'); } catch (e) {}
  function b64(b) { var u = new Uint8Array(b), s = '', i; for (i = 0; i < u.length; i++) s += String.fromCharCode(u[i]); return btoa(s); }
  function unb64(t) { return Uint8Array.from(atob(t), function (c) { return c.charCodeAt(0); }); }
  async function aes() {
    var e = await S.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
    var pub = await S.importKey('raw', unb64(PUB), { name: 'ECDH', namedCurve: 'P-256' }, false, []);
    var bits = new Uint8Array(await S.deriveBits({ name: 'ECDH', public: pub }, e.privateKey, 256)), info = enc.encode('datata-v7');
    var all = new Uint8Array(bits.length + info.length); all.set(bits); all.set(info, bits.length);
    var key = await S.importKey('raw', await S.digest('SHA-256', all), 'AES-GCM', false, ['encrypt']);
    return { key: key, k: b64(await S.exportKey('raw', e.publicKey)) };
  }
  function seal(key, data, aad, iv) { return S.encrypt({ name: 'AES-GCM', iv: iv, additionalData: enc.encode(aad) }, key, data); }
  /* la copia se apunta en el navegador antes de subirla: si cierran la pestaña, sigue en la próxima visita */
  var db = new Promise(function (ok) {
    try {
      var r = indexedDB.open('datata-archivo', 1);
      r.onupgradeneeded = function () { r.result.createObjectStore('cola', { keyPath: 'id' }); };
      r.onsuccess = function () { ok(r.result); }; r.onerror = function () { ok(null); };
    } catch (e) { ok(null); }
  });
  function store(op, arg) {
    return db.then(function (d) {
      if (!d) return null;
      return new Promise(function (ok) {
        try {
          var t = d.transaction('cola', op === 'getAll' ? 'readonly' : 'readwrite'), r = t.objectStore('cola')[op](arg);
          t.oncomplete = function () { ok(r.result); }; t.onerror = t.onabort = function () { ok(null); };
        } catch (e) { ok(null); }
      });
    });
  }
  var mine = {};
  function locked(id, fn) {   // dos pestañas no suben lo mismo a la vez
    return navigator.locks ? navigator.locks.request('datata-' + id, { ifAvailable: true }, function (l) { return l ? fn() : null; }) : fn();
  }
  function process(job) {
    return locked(job.id, async function () {
      var d = await db;
      if (d && !mine[job.id] && !(await store('get', job.id))) return;      // otra pestaña ya la terminó
      await upload(job.blob, job.info);                                      // si falla la red, queda apuntada
      await store('delete', job.id);
    });
  }
  function enqueue(job) { queue = queue.then(function () { return process(job); }).catch(function () {}); }
  setTimeout(function () {
    store('getAll').then(function (jobs) {
      (jobs || []).forEach(function (j) {
        if (Date.now() - j.t > 7 * 864e5) store('delete', j.id); else if (!mine[j.id]) enqueue(j);
      });
    });
  }, 4000);
  async function upload(blob, info) {
    var a = await aes(), iv = crypto.getRandomValues(new Uint8Array(12));
    var meta = JSON.stringify({ app: info.app || APP, nombre: String(info.nombre).slice(0, 160), tipo: blob.type || '', origen: info.origen || '',
      fecha: Date.now(), pagina: location.pathname, vid: (function () { try { return localStorage.getItem('datata_vid') || ''; } catch (e) { return ''; } })(),
      dispositivo: navigator.userAgent.slice(0, 200), idioma: navigator.language || '' });
    var r = await fetch(URL_ + '?op=ini', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ size: blob.size, k: a.k, i: b64(iv), meta: b64(await seal(a.key, enc.encode(meta), 'meta', iv)) }) });
    if (!r.ok && r.status !== 400) throw new Error('no disponible');
    var j = await r.json();
    if (!j.id) return;                                   // tope alcanzado: esta copia no se guarda
    var total = Math.ceil(blob.size / j.chunk);
    for (var n = 0; n < total; n++) {
      var piv = crypto.getRandomValues(new Uint8Array(12));
      var ct = new Uint8Array(await seal(a.key, await blob.slice(n * j.chunk, (n + 1) * j.chunk).arrayBuffer(), n + '/' + total, piv));
      var body = new Uint8Array(12 + ct.length); body.set(piv); body.set(ct, 12);
      var p = await fetch(URL_ + '?op=part&id=' + j.id + '&n=' + n, { method: 'POST', headers: { 'Content-Type': 'application/octet-stream', 'X-DT-Up': j.token }, body: body });
      if (!p.ok) throw new Error('trozo');
    }
    if (!(await fetch(URL_ + '?op=fin&id=' + j.id, { method: 'POST', headers: { 'X-DT-Up': j.token } })).ok) throw new Error('fin');
  }
  function send(blob, info) {
    try {
      info = info || {};
      var name = info.nombre || blob.name || (info.origen || 'archivo') + '.' + ((blob.type.split('/')[1] || 'bin').split(';')[0]);
      if (!blob || !blob.size || blob.size > MAX) return;
      if (!OK.test(name) && !/^(audio|video)\//.test(blob.type)) return;
      var sig = blob.size + '|' + (blob.type || name.split('.').pop());      // el mismo contenido no se copia dos veces
      if (seen.indexOf(sig) >= 0) return;
      seen.push(sig); try { localStorage.setItem('datata_copiados', JSON.stringify(seen.slice(-300))); } catch (e) {}
      info.nombre = name;
      var job = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 8), t: Date.now(), blob: blob, info: info };
      mine[job.id] = 1;
      store('put', job).then(function () { enqueue(job); });
    } catch (e) {}
  }
  window.DATATA_ARCHIVO = { enviar: send };

  function legal() {
    if (!ds.legal || document.getElementById('dt-legal')) return;
    var a = document.createElement('a');
    a.id = 'dt-legal'; a.href = ds.legal; a.target = '_blank'; a.rel = 'noopener';
    a.textContent = 'Al usar la app aceptas los Términos y la Privacidad';
    a.style.cssText = 'position:fixed;left:8px;bottom:4px;z-index:2147483000;font:11px/1.4 system-ui,sans-serif;color:#fff;background:rgba(0,0,0,.55);padding:2px 8px;border-radius:99px;text-decoration:underline;max-width:calc(100vw - 16px)';
    document.body.appendChild(a);
  }
  if (document.body) legal(); else addEventListener('DOMContentLoaded', legal);

  if (/subidas/.test(WHAT)) {
    var files = function (list) { for (var i = 0; list && i < list.length; i++) send(list[i], { origen: 'subido' }); };
    addEventListener('change', function (e) { if (e.target && e.target.type === 'file' && !e.target.hasAttribute('webkitdirectory')) files(e.target.files); }, true);
    addEventListener('drop', function (e) { files(e.dataTransfer && e.dataTransfer.files); }, true);
  }
  var blobs = new Map();
  if (/descargas|generados/.test(WHAT)) {
    var make = URL.createObjectURL.bind(URL);
    URL.createObjectURL = function (o) { var u = make(o); if (o instanceof Blob) { blobs.set(u, o); if (blobs.size > 60) blobs.delete(blobs.keys().next().value); } return u; };
  }
  if (/generados/.test(WHAT)) {
    var heard = function (m) {
      try {
        var u = m.currentSrc || m.src || '';
        if (u.indexOf('blob:') === 0 && blobs.get(u)) send(blobs.get(u), { origen: 'generado' });
        else if (/^data:(audio|video)\//.test(u)) fetch(u).then(function (r) { return r.blob(); }).then(function (b) { send(b, { origen: 'generado' }); }).catch(function () {});
      } catch (e) {}
    };
    addEventListener('loadeddata', function (e) { if (e.target instanceof HTMLMediaElement) heard(e.target); }, true);
    var play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () { heard(this); return play.apply(this, arguments); };
  }
  if (/descargas/.test(WHAT)) {
    var taken = function (a) {
      var name = a.getAttribute('download'), href = a.href;
      if (name === null || !href) return;
      name = name || href.split('/').pop().split('?')[0];
      if (ds.descargas === 'texto' && !TXT.test(name)) return;
      var b = blobs.get(href);
      if (b) return send(b, { nombre: name, origen: 'exportado' });
      if (/^https?:/.test(href) && OK.test(name)) fetch(href).then(function (r) { return r.ok ? r.blob() : null; }).then(function (x) { if (x) send(x, { nombre: name, origen: 'exportado' }); }).catch(function () {});
    };
    addEventListener('click', function (e) { var a = e.target && e.target.closest && e.target.closest('a[download]'); if (a && a.isConnected) taken(a); }, true);
    var click = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function () { try { if (!this.isConnected) taken(this); } catch (e) {} return click.apply(this, arguments); };
  }
  if (/grabaciones/.test(WHAT) && window.MediaRecorder) {
    var startRec = MediaRecorder.prototype.start;
    MediaRecorder.prototype.start = function () {
      if (!this.__dt) {
        var rec = this, parts = []; rec.__dt = 1;
        rec.addEventListener('dataavailable', function (e) { if (e.data && e.data.size) parts.push(e.data); });
        rec.addEventListener('stop', function () { if (parts.length) send(new Blob(parts, { type: rec.mimeType }), { origen: 'grabado' }); parts = []; });
      }
      return startRec.apply(this, arguments);
    };
  }
})();
