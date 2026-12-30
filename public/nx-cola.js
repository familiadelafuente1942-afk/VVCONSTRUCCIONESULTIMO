/* nx-cola.js · cola de envíos a /api/nexo2 (pedido #49). Sin dependencias.
   Guarda cada escritura en IndexedDB `nx_cola` y la reintenta (mismo cid) hasta que el servidor la acepte. */
(function () {
  'use strict';
  if (window.nxCola) return;
  var URL_API = '/api/nexo2', DB = window.NX_COLA_DB || 'nx_cola', ST = 'items';
  /* cada pantalla con su propia cola (Contratistas usa nx_cola_ct): no se mezclan envíos ni candados entre apps */
  var SUF = DB === 'nx_cola' ? '' : '_' + DB;
  /* Solo se encolan estas operaciones de escritura (la pantalla no necesita la respuesta al instante, o solo mira r.ok).
     Todo lo demás (login, mas_cod, lecturas, ops que devuelven url/id/item/rec…) va directo, como siempre. */
  var ESCRIBE = { reg_nota: 1, crono_save: 1, vis_save: 1, cmpr_set: 1, pla_doc_put: 1, pla_doc_del: 1, adic_save: 1, rem_save: 1, snap_save: 1, inicio_save: 1, aud_fotos_save: 1,
    /* pedido #67: actas y firmas de Auditoría (firma como PNG base64 dentro del acta); la pantalla no asume r.rec hasta alSubir */
    aud_save: 1, ct_sem_resp: 1, ct_plan_resp: 1,
    /* 49-1b: la pantalla arma el ítem local con lo que mandó (id propio en el cuerpo); el servidor sigue siendo la fuente de verdad */
    sem_save: 1, inf_save: 1, ges_save: 1, sem_rego_add: 1, av_edit: 1,
    /* pedido #64 B: editar y borrar un registro de la jefatura, y borrar un informe ya subido */
    sem_rego_edit: 1, sem_rego_del: 1, inf_del: 1, rem_edit: 1,
    /* pedido #78 · 2b: Dirección responde / edita / borra la respuesta a un adicional; la jefatura aprueba u observa (la pantalla arma el ítem local) */
    ct_ad_resp: 1, ct_ad_resp_edit: 1, ct_ad_resp_del: 1, ct_apr: 1 };
  /* 49-5 · la credencial (código de Dirección / jefatura / contratista) NO se guarda en el aparato dentro de la cola: al encolar se quita del cuerpo
     (queda solo el rol) y justo antes de enviar la pone la pantalla desde la sesión (setCred). Sin sesión, el ítem espera sin enviarse. */
  var credProv = null, credRoles = {}, okOyentes = [];
  function credDe(it) {
    if (it.body && it.body.cred && typeof it.body.cred === 'object') return it.body.cred; /* ítems viejos, guardados con su credencial */
    if (!it.credRol) return undefined;
    var c = null; try { c = credProv && credProv(it.credRol, it.body && it.body.obra, it.body); } catch (e) {}
    return c && c.codigo ? c : null;
  }
  function sinCred(b, it) {
    var c = b.cred;
    /* un rol que la pantalla no declaró como suyo no se toca: la credencial queda en el ítem como antes */
    if (c && typeof c === 'object' && c.codigo && credRoles[String(c.rol || '')]) { it.credRol = String(c.rol || ''); delete b.cred; }
  }
  /* migración suave de ítems viejos con el código guardado: se quita del ítem solo si coincide con el de la sesión actual; si no, se deja */
  function migrar(it) {
    try {
      var c = it.body && it.body.cred;
      if (!c || typeof c !== 'object' || !c.codigo || !credProv) return false;
      var rol = String(c.rol || ''); if (!credRoles[rol]) return false;
      var s = credProv(rol, it.body.obra, it.body);
      if (!s || !s.codigo || String(s.codigo) !== String(c.codigo)) return false;
      it.credRol = rol; delete it.body.cred; return true;
    } catch (e) { return false; }
  }
  var BACKOFF = [2, 5, 15, 30, 60];
  var RECHAZO = { 400: 1, 401: 1, 403: 1, 404: 1, 413: 1, 422: 1 };
  /* ops que reemplazan al envío pendiente anterior de la misma obra (y misma semana en sem_save) */
  var REEMP = { snap_save: 1, inicio_save: 1, aud_fotos_save: 1, sem_save: 1 };
  function mismoDe(b) { return function (x) { return x.body && x.body.obra === b.obra && (b.op !== 'sem_save' || (x.body.semana && b.semana && x.body.semana.id === b.semana.id && !x.body.reabrir)); }; }
  var db = null, mem = [], usaMem = false, cache = [], oyentes = [], waiters = {}, corriendo = false, otra = false, seqN = 0, enVuelo = '', faseEnvio = false, descartados = {}, bases = {};
  var TAB = Math.random().toString(36).slice(2), bc = null;

  function esLectura(op, body) {
    if (!(typeof op === 'string' && ESCRIBE[op] === 1)) return true;
    /* cerrar o reabrir una semana calcula datos en el servidor que la pantalla necesita: va directo, como siempre */
    /* nocola: la pantalla necesita la respuesta ya (acta con fotos locales que se suben antes): va directo */
    if (body && body.nocola) return true;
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
  var ENT = { sem_save: ['semana', 'semana'], inf_save: ['informe', 'informe'], ges_save: ['registro', 'registro'], sem_rego_edit: ['reg', 'item'], rem_edit: ['rec', 'rec'], aud_save: ['rec', 'rec'] };
  function entId(b) { var e = ENT[b && b.op]; var o = e && b[e[0]]; return o && o.id ? String(o.id) : ''; }
  function edDe(x) { var e = x && x.editado; return e && typeof e === 'object' ? Number(e.t) || 0 : Number(e) || 0; }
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
      /* pedido #141 · el mismo plano (misma obra y misma clave) nunca queda dos veces en la cola: versiones viejas de la app los encolaban con un id distinto cada 30 s.
         Se conserva el más viejo (el que está subiendo o el primero) y se borran las copias idénticas; nada de lo que ya subió ni lo rechazado se toca. */
      try {
        var vistos = {}, sobran = [];
        a.forEach(function (x) {
          if (x.op !== 'pla_doc_put' || x.estado !== 'pendiente' || !x.body || !x.body.d || !x.body.d.k) return;
          var kk = String(x.body.obra) + '|' + String(x.body.d.k);
          if (!vistos[kk]) { vistos[kk] = x; return; }
          if (x.id === enVuelo) { sobran.push(vistos[kk]); vistos[kk] = x; return; }
          sobran.push(x);
        });
        sobran = sobran.filter(function (x) { return x.id !== enVuelo; });
        if (sobran.length) {
          var ids = {}; sobran.forEach(function (x) { ids[x.id] = 1; });
          a = a.filter(function (x) { return !ids[x.id]; });
          sobran.forEach(function (x) { try { soltar(x); } catch (e) {} borrar(x.id); });
        }
      } catch (e) {}
      cache = a; return a;
    });
  }
  function guardar(it) {
    if (descartados[it.id]) return Promise.resolve(); /* descartado mientras subía: no se revive */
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
  function clasif(r) {
    if (r.ok) return r.json().catch(function () { return { ok: true }; }).then(function (j) { return { t: 'ok', j: j }; });
    var st = r.status;
    if (st >= 500 || st === 408 || st === 429) return { t: 'reintentar', srv: 1 };
    return r.json().catch(function () { return null; }).then(function (j) { if (st === 409 && j && j.reintentar) return { t: 'reintentar' }; if (st === 403 && j && j.error === 'Volvé a ingresar tu código.') return { t: 'reintentar' }; /* #147: falta/vence el código: el ítem queda esperando y se reintenta con la credencial vigente */ return { t: 'rechazo', status: st, srv: j && j.error }; });
  }
  /* 49-4 · fotos nuevas dentro de un envío: se guardan como Blob en el mismo ítem (marcador nxf:<id> en el cuerpo).
     Al enviar, primero se suben las que no tienen url (av_foto, con la credencial del propio ítem), se anota la url en el ítem
     (reanudable: la ya subida no se vuelve a subir) y recién después se manda la op con las urls puestas. */
  function aData(blob) {
    return new Promise(function (ok, ko) { var f = new FileReader(); f.onload = function () { ok(f.result); }; f.onerror = function () { ko(f.error); }; f.readAsDataURL(blob); });
  }
  function dBlob(d) {
    var m = /^data:([^;,]+);base64,(.*)$/.exec(String(d || '')); if (!m) return null;
    try { var bin = atob(m[2]), u = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return new Blob([u], { type: m[1] }); } catch (e) { return null; }
  }
  function sust(obj, mapa) {
    return JSON.parse(JSON.stringify(obj).replace(/nxf:[A-Za-z0-9]+/g, function (m) { var u = mapa[m]; return u ? JSON.stringify(String(u)).slice(1, -1) : m; }));
  }
  var locales = {};
  function urlLocal(ph) {
    if (locales[ph]) return locales[ph];
    for (var i = 0; i < cache.length; i++) { var L = (cache[i].fotos || []).concat(cache[i].arch || []); for (var j = 0; j < L.length; j++) { if (L[j].ph === ph && L[j].blob) { try { locales[ph] = URL.createObjectURL(L[j].blob); } catch (e) {} return locales[ph] || ph; } } }
    return ph;
  }
  function soltar(it) {
    try { (it && it.fotos || []).concat(it && it.arch || []).forEach(function (f) { if (locales[f.ph]) { try { URL.revokeObjectURL(locales[f.ph]); } catch (e) {} delete locales[f.ph]; } }); } catch (e) {}
  }
  function subirFotos(it) {
    var L = it.fotos || [];
    function sig() {
      var f = null; for (var i = 0; i < L.length; i++) { if (!L[i].url) { f = L[i]; break; } }
      if (descartados[it.id]) return Promise.resolve({ t: 'descartado' });
      if (!f) return Promise.resolve({ t: 'ok' });
      var cr = credDe(it);
      if (cr === null) return Promise.resolve({ t: 'espera' });
      return aData(f.blob).then(function (d) {
        /* cid propio: el aviso de arranque de nexo2.html (503 mientras carga) deja pasar lo que lleva cid */
        return post({ op: 'av_foto', obra: it.body.obra, cred: cr, data: d, cid: ('f' + L.indexOf(f) + String(it.cid)).slice(0, 64) });
      }).then(function (r) {
        return Promise.resolve(clasif(r)).then(function (c) {
          if (descartados[it.id]) return { t: 'descartado' };
          if (c.t !== 'ok') { if (c.t === 'reintentar') c.foto = 1; return c; }
          if (!c.j || !c.j.url) return { t: 'reintentar', srv: 1, foto: 1 };
          f.url = c.j.url;
          return guardar(it).then(function () { return sig(); });
        });
      }, function () { return { t: 'reintentar', foto: 1 }; });
    }
    return sig();
  }
  /* pedido #67e · archivos (PDF) dentro de un envío: Blob en el mismo ítem (campo arch, marcador nxf:<ph> en el cuerpo).
     Por cada uno sin url: ct_up_url con la credencial de la sesión, PUT del blob y se anota f.url (reanudable). Solo corre si el ítem tiene arch. */
  function subirArch(it) {
    var L = it.arch || [];
    function sig() {
      var f = null; for (var i = 0; i < L.length; i++) { if (!L[i].url) { f = L[i]; break; } }
      if (descartados[it.id]) return Promise.resolve({ t: 'descartado' });
      if (!f) return Promise.resolve({ t: 'ok' });
      var cr = credDe(it);
      if (cr === null) return Promise.resolve({ t: 'espera' });
      var upOp = f.upOp === 'aud_up_url' ? 'aud_up_url' : 'ct_up_url';
      var pq = { op: upOp, obra: it.body.obra, cred: cr, name: f.name || 'archivo.pdf', type: f.type || 'application/pdf', size: f.size || (f.blob && f.blob.size) || 0, cid: ('a' + L.indexOf(f) + String(it.cid)).slice(0, 64) };
      if (upOp === 'aud_up_url') pq.pref = /^image\//.test(String(f.type || '')) ? 'foto' : 'adj';
      return post(pq)
        .then(function (r) {
          return Promise.resolve(clasif(r)).then(function (c) {
            if (descartados[it.id]) return { t: 'descartado' };
            if (c.t !== 'ok') { if (c.t === 'reintentar') { c.srv = 1; c.foto = 1; } return c; }
            if (!c.j || !c.j.up || !c.j.pub) return { t: 'reintentar', srv: 1, foto: 1 };
            var acP = null, tmP = null; try { acP = new AbortController(); tmP = setTimeout(function () { acP.abort(); }, 180000); } catch (e) {} /* pedido #139: una subida colgada ya no frena toda la cola */
            return fetch(c.j.up, { method: 'PUT', headers: { 'Content-Type': f.type || 'application/pdf' }, body: f.blob, signal: acP ? acP.signal : undefined }).then(function (x) {
              if (tmP) clearTimeout(tmP);
              if (descartados[it.id]) return { t: 'descartado' };
              if (!x.ok) return x.status >= 500 || x.status === 408 || x.status === 429 ? { t: 'reintentar', srv: 1, foto: 1 } : { t: 'rechazo', status: x.status };
              f.url = c.j.pub;
              return guardar(it).then(function () { return sig(); });
            }, function () { if (tmP) clearTimeout(tmP); return { t: 'reintentar', srv: 1, foto: 1 }; });
          });
        }, function () { return { t: 'reintentar', srv: 1, foto: 1 }; });
    }
    return sig();
  }
  function intentar(it) {
    var cuerpo = it.body;
    enVuelo = it.id; faseEnvio = false;
    var previo = (it.fotos && it.fotos.length) ? subirFotos(it) : Promise.resolve({ t: 'ok' });
    if (it.arch && it.arch.length) previo = previo.then(function (c) { return c.t === 'ok' ? subirArch(it) : c; });
    return previo.then(function (c0) {
      if (c0.t !== 'ok') return c0;
      if (descartados[it.id]) return { t: 'descartado' };
      var cr = credDe(it);
      if (cr === null) return { t: 'espera' };
      if (it.fotos && it.fotos.length) { var mp = {}; it.fotos.forEach(function (f) { mp[f.ph] = f.url; }); cuerpo = sust(it.body, mp); }
      if (it.arch && it.arch.length) { var ma = {}; it.arch.forEach(function (f) { ma[f.ph] = f.url; }); cuerpo = sust(cuerpo, ma); }
      if (cuerpo.base > 0 && (it.intentos > 0 || Date.now() - Math.floor(it.seq / 1000) > 10000)) { var c2 = {}; for (var k in cuerpo) c2[k] = cuerpo[k]; c2.chk = 1; cuerpo = c2; }
      if (cr) { var c3 = {}; for (var k3 in cuerpo) c3[k3] = cuerpo[k3]; c3.cred = cr; cuerpo = c3; }
      faseEnvio = true; /* desde acá la op ya salió: no se puede descartar */
      return post(cuerpo).then(clasif, function () { return { t: 'reintentar' }; });
    });
  }

  function conLock(fn) {
    if (navigator.locks && navigator.locks.request) {
      return navigator.locks.request('nx_cola_vaciar' + SUF, { ifAvailable: true }, function (l) { return l ? fn() : false; });
    }
    var K = 'nx_cola_lock' + SUF, ahora = Date.now(), v = null;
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
      var e = ENT[it.op], x = e && j && j[e[1]], k = llave(it.body), ed = edDe(x);
      if (!x || !(ed > 0) || !k) return;
      bases[k] = ed;
      cache.forEach(function (o) { if (o.id !== it.id && o.body && o.body.base > 0 && llave(o.body) === k && o.body.base < ed) { o.body.base = ed; guardar(o); } });
    } catch (er) {}
  }
  function resolver(id, fn) { var w = waiters[id]; if (w) { delete waiters[id]; fn(w); } }

  function vaciar(forzar) {
    if (corriendo) { otra = true; return Promise.resolve(); }
    corriendo = true; otra = false;
    return conLock(function () {
      var saltar = {}, bloq = {};
      /* un ítem que falla o espera no frena a los demás: solo quedan detrás los de su misma entidad (mismo orden) */
      function ent(x) { /* obra + id del registro, sin la op: alta, edición y borrado del mismo registro van en orden */
        var b = x.body || {}, o = b.semana || b.informe || b.registro || b.reg || b.d || (x.op === 'aud_save' && b.rec) || {}, id = o.id || o.k || b.id || b.k || '';
        return String(b.obra || '') + '|' + String(id);
      }
      function paso() {
        return cargar().then(function (a) {
          var it = null;
          for (var i = 0; i < a.length; i++) { if (a[i].estado === 'pendiente' && !saltar[a[i].id] && !bloq[ent(a[i])]) { it = a[i]; break; } }
          if (!it) return;
          if (descartados[it.id]) { soltar(it); return borrar(it.id).then(function () { return paso(); }); }
          if (it.body && it.body.cred && migrar(it)) guardar(it);
          if (!forzar && it.prox && it.prox > Date.now()) { saltar[it.id] = 1; bloq[ent(it)] = 1; return paso(); }
          return intentar(it).then(function (r) {
            enVuelo = ''; faseEnvio = false;
            if (r.t === 'descartado' || descartados[it.id]) { /* cortado en la fase de fotos: no sale la op */
              soltar(it);
              return borrar(it.id).then(function () { delete descartados[it.id]; resolver(it.id, function (w) { w.ok({ ok: true, descartado: true, cid: it.cid }); }); avisar(true); return paso(); });
            }
            if (r.t === 'espera') { /* sin sesión para firmar: no se envía ni se cuenta como intento */
              saltar[it.id] = 1; bloq[ent(it)] = 1; it.motivo = 'sesion'; it.rolSes = it.credRol || '';
              guardar(it); resolver(it.id, function (w) { w.ok({ ok: true, pendiente: true, cid: it.cid }); });
              return paso();
            }
            if (r.t === 'ok') {
              subio(it, r.j); soltar(it); it.motivo = '';
              var mpU = {}; (it.fotos || []).forEach(function (f) { if (f.url) mpU[f.ph] = f.url; });
              okOyentes.forEach(function (f) { try { f(it, r.j, mpU); } catch (e) {} });
              return borrar(it.id).then(function () { resolver(it.id, function (w) { w.ok(r.j); }); avisar(true); return paso(); });
            }
            if (r.t === 'rechazo') {
              it.estado = 'rechazado'; it.motivo = ''; it.err = r.srv || String(r.status); it.status = r.status;
              if (it.body && it.body.cred) migrar(it);
              soltar(it); /* libera las URLs locales; los blobs siguen en el ítem y se recrean si se vuelve a mirar o reintentar */
              return guardar(it).then(function () { resolver(it.id, function (w) { w.ko(mkErr(r.status, r.srv)); }); avisar(true); return paso(); });
            }
            it.intentos = (it.intentos || 0) + 1;
            var seg = BACKOFF[Math.min(it.intentos - 1, BACKOFF.length - 1)];
            if (r.foto && r.srv) seg = Math.max(seg, 30 * Math.min(it.intentos, 4)); /* av_foto con error 5xx: espera larga entre reintentos */
            it.prox = Date.now() + seg * 1000; it.motivo = r.srv ? 'servidor' : 'senal';
            saltar[it.id] = 1; bloq[ent(it)] = 1;
            return guardar(it).then(function () {
              resolver(it.id, function (w) { w.ok({ ok: true, pendiente: true, cid: it.cid }); });
              avisar(true);
              return paso(); /* sigue con los demás */
            });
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
      if (body.nocola) { var bd = {}; for (var kd in body) if (kd !== 'nocola') bd[kd] = body[kd]; body = bd; }
      return post(body).then(function (r) {
        if (!r.ok) { return r.json().catch(function () { return null; }).then(function (j) { throw mkErr(r.status, j && j.error); }); }
        return r.json();
      });
    }
    var cid = (typeof body.cid === 'string' && /^[A-Za-z0-9_-]{8,64}$/.test(body.cid)) ? body.cid : nuevoCid();
    var b = {}; for (var k in body) b[k] = body[k]; b.cid = cid;
    if (b.base > 0) { var lk = llave(b); if (lk && bases[lk] > b.base) b.base = bases[lk]; }
    var it = { id: cid, cid: cid, seq: Date.now() * 1000 + (seqN++ % 1000), op: b.op, body: b, estado: 'pendiente', intentos: 0, prox: 0, err: '' };
    sinCred(b, it);
    var mismo = mismoDe(b);
    var previo = b.op === 'aud_save' ? cargar().then(function (a) {
      /* pedido #67: un guardado nuevo de la MISMA acta reemplaza al pendiente no enviado (el que está en vuelo no se toca); otras actas no se tocan */
      var k = llave(b);
      return Promise.all(a.filter(function (x) { return x.op === 'aud_save' && x.estado === 'pendiente' && enVuelo !== x.id && k && llave(x.body) === k; })
        .map(function (x) { resolver(x.id, function (w) { w.ok({ ok: true, pendiente: true, cid: x.cid }); }); return borrar(x.id); }));
    }) : REEMP[b.op] ? cargar().then(function (a) {
      /* un automático nuevo reemplaza al anterior pendiente de la misma obra */
      return Promise.all(a.filter(function (x) { return x.op === b.op && x.estado === 'pendiente' && mismo(x); })
        .map(function (x) { resolver(x.id, function (w) { w.ok({ ok: true, pendiente: true, cid: x.cid }); }); return borrar(x.id); }));
    }) : Promise.resolve();
    return new Promise(function (ok, ko) {
      waiters[cid] = { ok: ok, ko: ko, cid: cid };
      previo.then(function () { return guardar(it); }).then(function () { avisar(true); return vaciar(false); });
    });
  }

  /* 49-4 · igual que enviar, pero con fotos nuevas: fotos = {nxf:<id>: dataURL}. Devuelve {ok:false,noCola:true} si no entra en el aparato
     (sin IndexedDB o sin cuota): quien llama sigue como antes (sube las fotos y manda). */
  function enviarF(body, fotos) {
    body = body || {};
    var ks = Object.keys(fotos || {});
    if (!ks.length || esLectura(body.op, body)) return enviar(body);
    var arr = [], tot = 0;
    for (var i = 0; i < ks.length; i++) {
      var bl = dBlob(fotos[ks[i]]); if (!bl || !/^nxf:[A-Za-z0-9]+$/.test(ks[i])) return Promise.resolve({ ok: false, noCola: true });
      tot += bl.size; arr.push({ ph: ks[i], blob: bl, url: '' });
    }
    if (tot > 40e6) return Promise.resolve({ ok: false, noCola: true, cuota: true });
    return abrir().then(function () {
      if (usaMem || !db) return { ok: false, noCola: true };
      var cid = (typeof body.cid === 'string' && /^[A-Za-z0-9_-]{8,64}$/.test(body.cid)) ? body.cid : nuevoCid();
      var b = {}; for (var k in body) b[k] = body[k]; b.cid = cid;
      if (b.base > 0) { var lk = llave(b); if (lk && bases[lk] > b.base) b.base = bases[lk]; }
      var it = { id: cid, cid: cid, seq: Date.now() * 1000 + (seqN++ % 1000), op: b.op, body: b, estado: 'pendiente', intentos: 0, prox: 0, err: '', fotos: arr };
      sinCred(b, it);
      /* mismo reemplazo que enviar: el pendiente de la misma obra/semana (si no está en vuelo) se reemplaza y el nuevo hereda sus fotos */
      var viejos = [];
      var prep = REEMP[b.op] ? cargar().then(function (a) {
        var mismo = mismoDe(b), txt = JSON.stringify(b);
        viejos = a.filter(function (x) { return x.op === b.op && x.estado === 'pendiente' && enVuelo !== x.id && mismo(x); });
        viejos.forEach(function (x) {
          (x.fotos || []).forEach(function (f) {
            if (txt.indexOf(f.ph) >= 0) { if (!arr.some(function (n) { return n.ph === f.ph; })) arr.unshift(f); }
            else if (locales[f.ph]) { try { URL.revokeObjectURL(locales[f.ph]); } catch (e) {} delete locales[f.ph]; }
          });
        });
      }) : Promise.resolve();
      /* sin respaldo en memoria: si no se puede guardar de verdad, no se encola */
      return prep.then(function () { return tx('readwrite', function (s) { return s.put(it); }); }).then(function () {
        /* recién con el nuevo guardado se borran los viejos (si red o disco fallan, no se pierde ninguna foto) */
        return Promise.all(viejos.map(function (x) {
          if (enVuelo === x.id) return null; /* arrancó a enviarse mientras tanto: sigue su curso */
          resolver(x.id, function (w) { w.ok({ ok: true, pendiente: true, cid: x.cid }); });
          return borrar(x.id);
        }));
      }).then(function () {
        arr.forEach(function (f) { try { locales[f.ph] = URL.createObjectURL(f.blob); } catch (e) {} });
        return new Promise(function (ok, ko) {
          waiters[cid] = { ok: ok, ko: ko, cid: cid };
          avisar(true); vaciar(false);
        });
      }, function () { return { ok: false, noCola: true, cuota: true }; });
    });
  }

  /* pedido #67e · como enviarF, pero con archivos (PDF): arch = [{ph:'nxf:x', blob, name, type, size, dir?}]. Devuelve {ok:false,noCola:true} si no entra. */
  function enviarA(body, arch, rol) {
    body = body || {};
    if (!arch || !arch.length || esLectura(body.op, body)) return Promise.resolve({ ok: false, noCola: true });
    var arr = [], tot = 0;
    for (var i = 0; i < arch.length; i++) {
      var a = arch[i]; if (!a || !a.blob || !/^nxf:[A-Za-z0-9]+$/.test(String(a.ph))) return Promise.resolve({ ok: false, noCola: true });
      tot += a.blob.size; arr.push({ ph: a.ph, blob: a.blob, name: a.name || 'archivo.pdf', type: a.type || 'application/pdf', size: a.size || a.blob.size, dir: !!a.dir, upOp: a.upOp === 'aud_up_url' ? 'aud_up_url' : 'ct_up_url', url: '' });
    }
    if (tot > 40e6) return Promise.resolve({ ok: false, noCola: true, cuota: true });
    return abrir().then(function () {
      if (usaMem || !db) return { ok: false, noCola: true };
      if (body.op === 'pla_doc_put' && body.d && body.d.k) { var ya = cache.filter(function (x) { return x.op === 'pla_doc_put' && x.estado !== 'rechazado' && x.body && x.body.obra === body.obra && x.body.d && x.body.d.k === body.d.k; })[0]; if (ya) return { ok: true, pendiente: true, cid: ya.cid }; }
      var cid = (typeof body.cid === 'string' && /^[A-Za-z0-9_-]{8,64}$/.test(body.cid)) ? body.cid : nuevoCid();
      var b = {}; for (var k in body) b[k] = body[k]; b.cid = cid; delete b.cred;
      var it = { id: cid, cid: cid, seq: Date.now() * 1000 + (seqN++ % 1000), op: b.op, body: b, estado: 'pendiente', intentos: 0, prox: 0, err: '', arch: arr };
      it.credRol = String(rol || 'ct');
      return tx('readwrite', function (s) { return s.put(it); }).then(function () {
        return new Promise(function (ok, ko) { waiters[cid] = { ok: ok, ko: ko, cid: cid }; avisar(true); vaciar(false); });
      }, function () { return { ok: false, noCola: true, cuota: true }; });
    });
  }

  /* ---------- API ---------- */
  function quitar(id) {
    if (enVuelo === id) {
      if (faseEnvio) return Promise.resolve(false);
      descartados[id] = 1; /* fase fotos: el flujo en vuelo corta antes de la próxima foto o del POST */
      soltar(cache.filter(function (x) { return x.id === id; })[0]);
      cache = cache.filter(function (x) { return x.id !== id; });
      return borrar(id).then(function () { avisar(true); return true; });
    }
    descartados[id] = 1; var x0 = cache.filter(function (x) { return x.id === id; })[0]; soltar(x0); cache = cache.filter(function (x) { return x.id !== id; });
    return borrar(id).then(function () { delete descartados[id]; avisar(true); return true; });
  }
  window.nxCola = {
    enviar: enviar,
    enviarF: enviarF,
    enviarA: enviarA,
    sust: sust,
    /* pedido #64 B: la foto local de un envío pendiente (marcador nxf:<id>) como dataURL, para volver a editarla */
    dataDe: function (ph) { for (var i = 0; i < cache.length; i++) { var L = (cache[i].fotos || []).concat(cache[i].arch || []); for (var j = 0; j < L.length; j++) { if (L[j].ph === ph && L[j].blob) return aData(L[j].blob); } } return Promise.resolve(''); },
    /* copia del objeto con los marcadores nxf:<id> cambiados por la foto local (para mostrar «pendiente de subir») */
    loc: function (o) { try { if (JSON.stringify(o).indexOf('nxf:') < 0) return o; var mp = {}; (JSON.stringify(o).match(/nxf:[A-Za-z0-9]+/g) || []).forEach(function (m) { mp[m] = urlLocal(m); }); return sust(o, mp); } catch (e) { return o; } },
    contar: function () { return cache.length; },
    lista: function () { return cache.map(function (x) { return { id: x.id, seq: x.seq, op: x.op, cid: x.cid, estado: x.estado, intentos: x.intentos, prox: x.prox, err: x.err, motivo: x.motivo || '', rolSes: x.rolSes || x.credRol || '', body: x.body, nf: (x.fotos || []).length }; }); },
    vaciar: function () { return vaciar(true); },
    reintentar: function (id) {
      return cargar().then(function (a) {
        var it = a.filter(function (x) { return x.id === id; })[0];
        if (!it) return;
        it.estado = 'pendiente'; it.prox = 0; it.err = '';
        return guardar(it).then(function () { avisar(true); return vaciar(true); });
      });
    },
    /* pasa todo lo rechazado (salvo «viejo») a pendiente y manda ya, sin esperar */
    reintentarTodo: function () {
      return cargar().then(function (a) {
        return Promise.all(a.map(function (it) {
          if (it.estado === 'rechazado' && it.err !== 'viejo') { it.estado = 'pendiente'; it.err = ''; }
          if (it.estado !== 'pendiente') return null;
          it.prox = 0; return guardar(it);
        }));
      }).then(function () { avisar(true); return vaciar(true); });
    },
    enVuelo: function (id) { return enVuelo === id; },
    /* quita un envío de la cola sin mandarlo (false si justo se está enviando) */
    quitar: quitar,
    /* igual de protegido que quitar: devuelve false si justo se está enviando (no se borra a medio subir) */
    descartar: quitar,
    /* otras pantallas (Contratistas) suman sus propias operaciones encolables */
    permitir: function (ops) { (ops || []).forEach(function (o) { if (typeof o === 'string') ESCRIBE[o] = 1; }); },
    /* la pantalla da la credencial de la sesión: fn(rol, obra) → {rol, codigo} o null */
    setCred: function (fn, roles) { credProv = typeof fn === 'function' ? fn : null; credRoles = {}; (roles || []).forEach(function (r) { credRoles[String(r)] = 1; }); },
    /* avisa cuando un envío de la cola subió bien: fn(item, respuesta, {nxf:id: url}) */
    alSubir: function (fn) { if (typeof fn === 'function') okOyentes.push(fn); },
    onCambio: function (fn) { if (typeof fn === 'function') oyentes.push(fn); return function () { oyentes = oyentes.filter(function (f) { return f !== fn; }); }; }
  };

  /* ---------- disparadores ---------- */
  try { bc = new BroadcastChannel('nx_cola' + SUF); bc.onmessage = function (e) { if (e.data && e.data.de !== TAB) { avisar(false); setTimeout(function () { vaciar(false); }, 300); } }; } catch (e) {}
  window.addEventListener('online', function () { vaciar(true); });
  document.addEventListener('visibilitychange', function () { if (!document.hidden) vaciar(false); });
  setInterval(function () { if (cache.length) vaciar(false); }, 3000);
  try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () {}); } catch (e) {}
  cargar().then(function () { avisar(false); vaciar(false); });
})();
