/* nx-cola.js · cola de envíos a /api/nexo2 (pedido #49). Sin dependencias.
   Guarda cada escritura en IndexedDB `nx_cola` y la reintenta (mismo cid) hasta que el servidor la acepte. */
(function () {
  'use strict';
  if (window.nxCola) return;
  var URL_API = '/api/nexo2', DB = 'nx_cola', ST = 'items';
  /* Solo se encolan estas operaciones de escritura (la pantalla no necesita la respuesta al instante, o solo mira r.ok).
     Todo lo demás (login, mas_cod, lecturas, ops que devuelven url/id/item/rec…) va directo, como siempre. */
  var ESCRIBE = { reg_nota: 1, crono_save: 1, cmpr_set: 1, pla_doc_put: 1, pla_doc_del: 1, adic_save: 1, snap_save: 1, aud_fotos_save: 1,
    /* 49-1b: la pantalla arma el ítem local con lo que mandó (id propio en el cuerpo); el servidor sigue siendo la fuente de verdad */
    sem_save: 1, inf_save: 1, ges_save: 1, sem_rego_add: 1, av_edit: 1 };
  var BACKOFF = [2, 5, 15, 30, 60];
  var RECHAZO = { 400: 1, 401: 1, 403: 1, 404: 1, 413: 1, 422: 1 };
  var db = null, mem = [], usaMem = false, cache = [], oyentes = [], waiters = {}, corriendo = false, otra = false, seqN = 0, enVuelo = '', descartados = {}, bases = {};
  var TAB = Math.random().toString(36).slice(2), bc = null;

  function esLectura(op, body) {
    if (!(typeof op === 'string' && ESCRIBE[op] === 1)) return true;
    /* cerrar o reabrir una semana calcula datos en el servidor que la pantalla necesita: va directo, como siempre */
    if (op === 'sem_save' && body && (body.reabrir || (body.semana && body.semana.est === 'cerrada'))) return true;
    return false;
  }
  function nuevoCid() {
    var c = '';
    try { c = crypto.randomUUID().replace(/-/g, ''); } catch (e) {}
    if (!c) c = (Date.now().toString(36) + Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2)).replace(/[^A-Za-z0-9]/g, '');
    return c.slice(0, 64).padEnd(8, '0');
  }
  /* 49-1b · sem_save / inf_save / ges_save pisan el documento entero: el aparato manda `base` (el `editado` de la copia del servidor que vio)
     y, si el envío esperó en la cola, el servidor lo compara (chk) y rechaza con «viejo» en vez de pisar lo más nuevo. */
  var ENT = { sem_save: ['semana', 'semana'], inf_save: ['informe', 'informe'], ges_save: ['registro', 'registro'] };
  function entId(b) { var e = ENT[b && b.op]; var o = e && b[e[0]]; return o && o.id ? String(o.id) : ''; }
  function llave(b) { var i = entId(b); return i ? b.op + '|' + b.obra + '|' + i : ''; }
  function mkErr(status, srv) { var er = new Error(String(status)); er.status = status; if (srv) er.srv = srv; return er; }

  /* ---------- almacenamiento ---------- */
  function abrir() {
    return new Promise(function (ok) {
      if (db || usaMem) return ok();
      var tm = setTimeout(function () { if (!db) usaMem = true; ok(); }, 2500);
      var ok0 = ok; ok = function () { clearTimeout(tm); ok0(); };
      try {
        if (!window.indexedDB) { usaMem = true; return ok(); }
        var rq = indexedDB.open(DB, 1);
        rq.onupgradeneeded = function () { try { rq.result.createObjectStore(ST, { keyPath: 'id' }); } catch (e) {} };
        rq.onsuccess = function () { db = rq.result; db.onclose = function () { db = null; }; ok(); };
        rq.onerror = rq.onblocked = function () { usaMem = true; ok(); };
      } catch (e) { usaMem = true; ok(); }
    });
  }
  function tx(modo, fn) {
    return new Promise(function (ok, ko) {
      try {
        var t = db.transaction(ST, modo), s = t.objectStore(ST), r = fn(s);
        t.oncomplete = function () { ok(r && r.result); };
        t.onerror = t.onabort = function () { ko(t.error || new Error('idb')); };
      } catch (e) { ko(e); }
    });
  }
  function cargar() {
    return abrir().then(function () {
      if (usaMem) return mem.slice();
      return tx('readonly', function (s) { return s.getAll(); }).catch(function () { usaMem = true; return mem.slice(); });
    }).then(function (a) {
      a = (a || []).sort(function (x, y) { return x.seq - y.seq; });
      cache = a; return a;
    });
  }
  function guardar(it) {
    return abrir().then(function () {
      if (usaMem) { var i = mem.findIndex(function (x) { return x.id === it.id; }); if (i < 0) mem.push(it); else mem[i] = it; return; }
      return tx('readwrite', function (s) { return s.put(it); }).catch(function () { usaMem = true; mem.push(it); });
    });
  }
  function borrar(id) {
    return abrir().then(function () {
      mem = mem.filter(function (x) { return x.id !== id; });
      if (usaMem) return;
      return tx('readwrite', function (s) { return s.delete(id); }).catch(function () {});
    });
  }
  function avisar(local) {
    cargar().then(function () {
      oyentes.forEach(function (f) { try { f(cache.length); } catch (e) {} });
      if (local && bc) { try { bc.postMessage({ de: TAB }); } catch (e) {} }
    });
  }

  /* ---------- envío ---------- */
  function post(body) {
    var ac = null, tm = null;
    try { ac = new AbortController(); tm = setTimeout(function () { ac.abort(); }, 45000); } catch (e) {}
    return fetch(URL_API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: ac ? ac.signal : undefined })
      .then(function (r) { if (tm) clearTimeout(tm); return r; }, function (e) { if (tm) clearTimeout(tm); throw e; });
  }
  /* devuelve {t:'ok',j} | {t:'reintentar'} | {t:'rechazo',status,srv} */
  function intentar(it) {
    var cuerpo = it.body;
    if (cuerpo.base > 0 && (it.intentos > 0 || Date.now() - Math.floor(it.seq / 1000) > 10000)) { cuerpo = {}; for (var k in it.body) cuerpo[k] = it.body[k]; cuerpo.chk = 1; }
    enVuelo = it.id;
    return post(cuerpo).then(function (r) {
      if (r.ok) return r.json().catch(function () { return { ok: true }; }).then(function (j) { return { t: 'ok', j: j }; });
      var st = r.status;
      if (st >= 500 || st === 408 || st === 429) return { t: 'reintentar' };
      return r.json().catch(function () { return null; }).then(function (j) { if (st === 409 && j && j.reintentar) return { t: 'reintentar' }; return { t: 'rechazo', status: st, srv: j && j.error }; });
    }, function () { return { t: 'reintentar' }; });
  }

  function conLock(fn) {
    if (navigator.locks && navigator.locks.request) {
      return navigator.locks.request('nx_cola_vaciar', { ifAvailable: true }, function (l) { return l ? fn() : false; });
    }
    var K = 'nx_cola_lock', ahora = Date.now(), v = null;
    try { v = JSON.parse(localStorage.getItem(K) || 'null'); } catch (e) {}
    if (v && v.tab !== TAB && ahora - v.t < 15000) return Promise.resolve(false);
    var hb = setInterval(function () { try { localStorage.setItem(K, JSON.stringify({ tab: TAB, t: Date.now() })); } catch (e) {} }, 4000);
    try { localStorage.setItem(K, JSON.stringify({ tab: TAB, t: ahora })); } catch (e) {}
    return Promise.resolve().then(fn).then(function (r) { clearInterval(hb); try { localStorage.removeItem(K); } catch (e) {} return r; },
      function (e) { clearInterval(hb); try { localStorage.removeItem(K); } catch (e2) {} throw e; });
  }

  /* tras subir, la base de lo que sigue en cola (y de lo que se encole) pasa a ser el `editado` que devolvió el servidor: el aparato no se pisa a sí mismo */
  function subio(it, j) {
    try {
      var e = ENT[it.op], x = e && j && j[e[1]], k = llave(it.body);
      if (!x || !(x.editado > 0) || !k) return;
      bases[k] = x.editado;
      cache.forEach(function (o) { if (o.id !== it.id && o.body && o.body.base > 0 && llave(o.body) === k && o.body.base < x.editado) { o.body.base = x.editado; guardar(o); } });
    } catch (er) {}
  }
  function resolver(id, fn) { var w = waiters[id]; if (w) { delete waiters[id]; fn(w); } }

  function vaciar(forzar) {
    if (corriendo) { otra = true; return Promise.resolve(); }
    corriendo = true; otra = false;
    return conLock(function () {
      function paso() {
        return cargar().then(function (a) {
          var it = null;
          for (var i = 0; i < a.length; i++) { if (a[i].estado === 'pendiente') { it = a[i]; break; } }
          if (!it) return;
          if (descartados[it.id]) { return borrar(it.id).then(function () { return paso(); }); }
          if (!forzar && it.prox && it.prox > Date.now()) return;
          return intentar(it).then(function (r) {
            enVuelo = '';
            if (r.t === 'ok') {
              subio(it, r.j);
              return borrar(it.id).then(function () { resolver(it.id, function (w) { w.ok(r.j); }); avisar(true); return paso(); });
            }
            if (r.t === 'rechazo') {
              it.estado = 'rechazado'; it.err = r.srv || String(r.status); it.status = r.status;
              return guardar(it).then(function () { resolver(it.id, function (w) { w.ko(mkErr(r.status, r.srv)); }); avisar(true); return paso(); });
            }
            it.intentos = (it.intentos || 0) + 1;
            it.prox = Date.now() + BACKOFF[Math.min(it.intentos - 1, BACKOFF.length - 1)] * 1000;
            return guardar(it).then(function () {
              resolver(it.id, function (w) { w.ok({ ok: true, pendiente: true, cid: it.cid }); });
              avisar(true);
            }); /* se corta: se conserva el orden */
          });
        });
      }
      return paso();
    }).then(function (r) { corriendo = false; return r; }, function () { corriendo = false; })
      .then(function () {
        if (otra) { otra = false; return vaciar(forzar); }
        /* si otra pestaña tenía el turno, no esperar a nadie: quienes aguardan quedan como pendientes */
        Object.keys(waiters).forEach(function (id) { resolver(id, function (w) { w.ok({ ok: true, pendiente: true, cid: w.cid }); }); });
      });
  }

  function enviar(body) {
    body = body || {};
    if (esLectura(body.op, body)) {
      return post(body).then(function (r) {
        if (!r.ok) { return r.json().catch(function () { return null; }).then(function (j) { throw mkErr(r.status, j && j.error); }); }
        return r.json();
      });
    }
    var cid = (typeof body.cid === 'string' && /^[A-Za-z0-9_-]{8,64}$/.test(body.cid)) ? body.cid : nuevoCid();
    var b = {}; for (var k in body) b[k] = body[k]; b.cid = cid;
    if (b.base > 0) { var lk = llave(b); if (lk && bases[lk] > b.base) b.base = bases[lk]; }
    var it = { id: cid, cid: cid, seq: Date.now() * 1000 + (seqN++ % 1000), op: b.op, body: b, estado: 'pendiente', intentos: 0, prox: 0, err: '' };
    var REEMP = { snap_save: 1, aud_fotos_save: 1, sem_save: 1 };
    var mismo = function (x) { return x.body && x.body.obra === b.obra && (b.op !== 'sem_save' || (x.body.semana && b.semana && x.body.semana.id === b.semana.id && !x.body.reabrir)); };
    var previo = REEMP[b.op] ? cargar().then(function (a) {
      /* un automático nuevo reemplaza al anterior pendiente de la misma obra */
      return Promise.all(a.filter(function (x) { return x.op === b.op && x.estado === 'pendiente' && mismo(x); })
        .map(function (x) { resolver(x.id, function (w) { w.ok({ ok: true, pendiente: true, cid: x.cid }); }); return borrar(x.id); }));
    }) : Promise.resolve();
    return new Promise(function (ok, ko) {
      waiters[cid] = { ok: ok, ko: ko, cid: cid };
      previo.then(function () { return guardar(it); }).then(function () { avisar(true); return vaciar(false); });
    });
  }

  /* ---------- API ---------- */
  window.nxCola = {
    enviar: enviar,
    contar: function () { return cache.length; },
    lista: function () { return cache.map(function (x) { return { id: x.id, seq: x.seq, op: x.op, cid: x.cid, estado: x.estado, intentos: x.intentos, prox: x.prox, err: x.err, body: x.body }; }); },
    vaciar: function () { return vaciar(true); },
    reintentar: function (id) {
      return cargar().then(function (a) {
        var it = a.filter(function (x) { return x.id === id; })[0];
        if (!it) return;
        it.estado = 'pendiente'; it.prox = 0; it.err = '';
        return guardar(it).then(function () { avisar(true); return vaciar(true); });
      });
    },
    enVuelo: function (id) { return enVuelo === id; },
    /* quita un envío de la cola sin mandarlo (false si justo se está enviando) */
    quitar: function (id) {
      if (enVuelo === id) return Promise.resolve(false);
      descartados[id] = 1; cache = cache.filter(function (x) { return x.id !== id; });
      return borrar(id).then(function () { delete descartados[id]; avisar(true); return true; });
    },
    descartar: function (id) { return borrar(id).then(function () { avisar(true); }); },
    onCambio: function (fn) { if (typeof fn === 'function') oyentes.push(fn); return function () { oyentes = oyentes.filter(function (f) { return f !== fn; }); }; }
  };

  /* ---------- disparadores ---------- */
  try { bc = new BroadcastChannel('nx_cola'); bc.onmessage = function (e) { if (e.data && e.data.de !== TAB) { avisar(false); setTimeout(function () { vaciar(false); }, 300); } }; } catch (e) {}
  window.addEventListener('online', function () { vaciar(true); });
  document.addEventListener('visibilitychange', function () { if (!document.hidden) vaciar(false); });
  setInterval(function () { if (cache.length) vaciar(false); }, 3000);
  try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () {}); } catch (e) {}
  cargar().then(function () { avisar(false); vaciar(false); });
})();
