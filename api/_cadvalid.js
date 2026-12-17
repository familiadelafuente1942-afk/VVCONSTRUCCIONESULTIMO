// CAD Check · validaciones DETERMINÍSTICAS (sin IA) con la capa de texto del PDF (mupdf): cuadro de superficies, hojas contra el
// índice de planos, rótulo completo y coherente, escala declarada contra las cotas. No dependen de lo que lea el modelo.
// Cada validación: { k, est: "ok" | "alerta" | "no_verificable", txt, ev: [{ hoja, valor }] }. «No verificable» es un resultado válido: nunca se inventa.
// Los textos vienen de _cadmotor.textos: [{ t, x, y, w, h }] con x e y en 0-1000 de la hoja.

// tolerancia explícita del cuadro de superficies: el mayor entre 0,5 % del total y 0,1 m2
export const TOL_SUP = { rel: 0.005, abs: 0.1 };
export const tolSup = (total) => Math.max(TOL_SUP.abs, Math.abs(total) * TOL_SUP.rel);
const f2 = (n) => Number(n).toLocaleString("es-AR", { maximumFractionDigits: 2 });
const V = (k, est, txt, ev) => ({ k, est, txt, ev: (ev || []).slice(0, 8) });
const nrm = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();

// número en formato argentino, solo si TODO el texto es un número (con unidad opcional)
export function numAR(s) {
  s = String(s || ""); if (s.length > 40) return NaN;
  const t = s.trim().replace(/\s*(m2|m²|mts?2?|m)\.?$/i, "").replace(/\s/g, ""); if (!t) return NaN;
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(t)) return Number(t.replace(/\./g, "").replace(",", "."));
  if (/^\d+,\d+$/.test(t)) return Number(t.replace(",", "."));
  if (/^\d+\.\d{1,2}$/.test(t)) return Number(t);
  if (/^\d+$/.test(t)) return Number(t);
  return NaN;
}
// textos agrupados por fila (misma altura), cada fila ordenada de izquierda a derecha
function filas(tx, tol = 4) {
  const F = []; tx.slice().sort((a, b) => a.y - b.y).forEach((t) => { const f = F.find((q) => Math.abs(q.y - t.y) <= tol); if (f) f.L.push(t); else F.push({ y: t.y, L: [t] }); });
  F.forEach((f) => f.L.sort((a, b) => a.x - b.x)); return F;
}

// ===== 1) Cuadro de superficies: suma de parciales contra el total declarado =====
const RE_SUP = /(cuadro|planilla|resumen)\s+de\s+(superficies?|[aá]reas?)|^superficies?$/i;
export function valSuperficies(tx, hoja) {
  const hd = tx.find((t) => RE_SUP.test(t.t)); if (!hd) return [];
  const todas = filas(tx.filter((t) => t.y > hd.y + 2 && t.y < hd.y + 450 && t.x >= hd.x - 60 && t.x <= hd.x + 600));
  const rows = []; let ult = hd.y; for (const f of todas) { if (f.y - ult > 45 || rows.length >= 60) break; ult = f.y; rows.push(f); }
  // celdas de una fila: números sueltos o «Local 12,50 m2» en una misma línea (la posición del número se estima por el largo del texto)
  const cel = (f) => { const nums = [], lab = []; for (const t of f.L) { const v = numAR(t.t); if (Number.isFinite(v)) { nums.push({ x: t.x, w: t.w, v }); continue; }
      const m = /^(.*\S)\s+(\d[\d.,]*)\s*(?:m2|m²|mts?2?)?\s*$/i.exec(t.t); const v2 = m ? numAR(m[2]) : NaN;
      if (Number.isFinite(v2)) { const k = t.t.length ? m[1].length / t.t.length : 0; nums.push({ x: t.x + t.w * k, w: t.w * (1 - k), v: v2 }); lab.push(m[1]); } else lab.push(t.t); }
    return { nums, lab: lab.join(" ").trim() }; };
  const esTot = (f) => /\btotal(es)?\b/i.test(f.L.map((t) => t.t).join(" "));
  const prim = rows.find((f) => esTot(f) && cel(f).nums.length);
  if (!prim) return [V("superficies", "no_verificable", "Cuadro de superficies sin fila de total legible", [{ hoja, valor: hd.t }])];
  const pc = cel(prim).nums.pop(); const L0 = pc.x, R0 = pc.x + pc.w;
  const colVal = (f) => { const c = cel(f).nums.filter((q) => Math.abs(q.x - L0) <= 30 || Math.abs(q.x + q.w - R0) <= 30); return c.length ? c[c.length - 1] : null; };
  const out = []; let cur = [], T = [], todos = [];
  for (const f of rows) {
    const c = colVal(f); if (!c) continue; const lab = cel(f).lab || "(sin nombre)";
    if (!esTot(f)) { cur.push({ lab, v: c.v }); todos.push({ lab, v: c.v }); continue; }
    const s = (a) => a.reduce((n, q) => n + q.v, 0); const tol = tolSup(c.v);
    const cand = cur.length ? [cur, [...cur, ...T], todos] : T.length ? [T] : []; if (!cand.length) continue;
    const bien = cand.find((a) => a.length && Math.abs(s(a) - c.v) <= tol); const usado = bien || cand[0];
    const dif = Math.round((s(usado) - c.v) * 100) / 100;
    out.push(V("superficies", bien ? "ok" : "alerta", bien ? `Cuadro de superficies: «${lab}» coincide con la suma de los parciales` : `Cuadro de superficies: los parciales suman ${f2(s(usado))} y «${lab}» dice ${f2(c.v)} (diferencia ${f2(dif)})`,
      [{ hoja, valor: `${usado.map((q) => f2(q.v)).join(" + ")} = ${f2(s(usado))} · total declarado ${f2(c.v)} · tolerancia ±${f2(tol)}` }]));
    T.push({ lab, v: c.v }); cur = [];
  }
  return out.length ? out : [V("superficies", "no_verificable", "Cuadro de superficies sin parciales para sumar", [{ hoja, valor: hd.t }])];
}

// ===== 2) Escala declarada contra las cotas leídas (solo con el texto: la cota mayor tiene que entrar en la hoja a esa escala) =====
export function valEscala(tx, W, H, hoja) {
  // escala: «1:50», «Esc./Escala 1/100»; «1/100» suelto solo si no es parte de una fecha (1/12/2024, 1/12/24) ni de «hoja/lámina/plano n/N»
  const esc = []; tx.forEach((t) => { const s = String(t.t || ""); if (s.length > 80) return; const m = /(?:^|\s)1\s*:\s*(\d{2,4})(?!\d)/.exec(s);
    if (m) { esc.push(Number(m[1])); return; }
    const m2 = /(?:esc(?:ala)?\.?)\s*:?\s*1\s*\/\s*(\d{2,4})(?!\d)/i.exec(s); if (m2) { esc.push(Number(m2[1])); return; }
    const m3 = /^\s*1\s*\/\s*(\d{2,4})\s*$/.exec(s); if (m3 && !/\b\d{1,2}\s*[\/.-]\s*\d{1,2}\s*[\/.-]\s*\d{2,4}\b/.test(s)) esc.push(Number(m3[1])); });
  // celdas del cuadro de superficies: no son cotas
  const hdS = tx.find((t) => RE_SUP.test(t.t)); const enCuadro = (t) => !!hdS && t.y > hdS.y + 2 && t.y < hdS.y + 450 && t.x >= hdS.x - 60 && t.x <= hdS.x + 600;
  if (!esc.length || !(W > 0) || !(H > 0)) return [];
  const cot = tx.map((t) => (!enCuadro(t) && /^\d{1,3}[.,]\d{2}$/.test(t.t.trim()) ? { t: t.t.trim(), v: numAR(t.t) } : null)).filter((c) => c && c.v >= 0.5 && c.v <= 150);
  const E = "1:" + Math.max(...esc);
  if (cot.length < 3) return [V("escala", "no_verificable", `Escala ${E}: hay muy pocas cotas legibles para compararla`, [{ hoja, valor: `${cot.length} cotas` }])];
  const mx = cot.reduce((a, c) => (c.v > a.v ? c : a)); const N = Math.max(...esc);
  const req = Math.round((mx.v * 1000) / N), hojaMm = Math.round((Math.max(W, H) * 25.4) / 72);
  const ev = [{ hoja, valor: `cota mayor ${mx.t} m a ${E} = ${req} mm · la hoja mide ${hojaMm} mm` }];
  if (req > hojaMm * 1.02) return [V("escala", "alerta", `La escala ${E} no es compatible con las cotas: la cota mayor no entra en la hoja`, ev)];
  if (req < hojaMm * 0.15) return [V("escala", "no_verificable", `Escala ${E}: las cotas leídas son chicas para compararlas con la hoja`, ev)];
  return [V("escala", "ok", `Escala ${E} compatible con las cotas leídas`, ev)];
}
export function validarHoja(tx, o) {
  const { W, H, hoja, trunc } = o || {}; tx = Array.isArray(tx) ? tx : [];
  if (trunc) return [V("texto", "no_verificable", "Texto de la hoja truncado: las validaciones no son confiables", [{ hoja, valor: "texto truncado" }])];
  if (tx.length < 5) return [];
  let out = []; try { out = out.concat(valSuperficies(tx, hoja)); } catch (e) {} try { out = out.concat(valEscala(tx, W, H, hoja)); } catch (e) {} return out;
}

// ===== 3) Datos de la hoja para las validaciones del plano: rótulo, código de hoja, índice =====
const RE_FECHA = /\b\d{1,2}\s*[\/.\-]\s*\d{1,2}\s*[\/.\-]\s*\d{2,4}\b|\b(ene|feb|mar|abr|may|jun|jul|ago|sep|set|oct|nov|dic)[a-z]*\.?\s*(de\s*)?\d{2,4}\b/i;
const RE_ESC = /1\s*[:/]\s*\d{1,4}|^s\s*\/?\s*e\.?$|sin escala|indicada|gr[aá]fica/i;
function campo(tx, re, ok) {
  for (const t of tx) {
    if (t.t.length > 90) continue; const m = re.exec(t.t); if (!m) continue; let val = (m[1] || m[2] || "").trim();
    if (!val) { const der = tx.filter((q) => q !== t && Math.abs(q.y - t.y) <= 8 && q.x > t.x).sort((a, b) => a.x - b.x)[0]; const aba = tx.filter((q) => q.y > t.y && q.y - t.y <= 35 && Math.abs(q.x - t.x) <= 80).sort((a, b) => a.y - b.y)[0]; val = ((der && der.t) || (aba && aba.t) || "").trim(); }
    return { lab: true, val: ok(val) ? val : "" };
  }
  return { lab: false, val: "" };
}
const normFecha = (s) => { const m = /(\d{1,2})\s*[\/.\-]\s*(\d{1,2})\s*[\/.\-]\s*(\d{2,4})/.exec(s || ""); if (!m) return nrm(s); const y = m[3].length === 2 ? "20" + m[3] : m[3]; return `${+m[1]}/${+m[2]}/${y}`; };
export const codigoNorm = (a, n) => String(a || "").toUpperCase() + String(Number(n));
export function datosHoja(tx) {
  tx = Array.isArray(tx) ? tx : []; if (tx.length < 5) return null;
  const obra = campo(tx, /^(?:obra|proyecto|emprendimiento)\s*(?::\s*(.*)|)$/i, (v) => v.length >= 2);
  let fecha = campo(tx, /^fecha\s*(?::\s*(.*)|)$/i, (v) => RE_FECHA.test(v));
  if (!fecha.val) { const b = tx.find((t) => t.x > 400 && t.y > 500 && RE_FECHA.test(t.t) && t.t.length <= 20); if (b) fecha = { lab: true, val: b.t.trim() }; }
  const rev = campo(tx, /^(?:rev(?:isi[oó]n)?|versi[oó]n)\.?\s*(?:[:.]\s*(.*)|\s+([A-Z0-9]{1,4}))?$/i, (v) => /^[A-Z]?\d{0,2}[A-Z]?$/i.test(v) && v.length <= 4 && !/^(fecha|descr|obs)/i.test(v));
  let esc = campo(tx, /^(?:escala|esc\.?)\s*(?::\s*(.*)|)$/i, (v) => RE_ESC.test(v));
  if (!esc.val) { const b = tx.find((t) => RE_ESC.test(t.t) && t.t.length <= 24); if (b) esc = { lab: true, val: b.t.trim() }; }
  const hay = [obra, fecha, rev, esc].filter((c) => c.lab).length >= 2;
  // código de la hoja (A-01, Lámina 3…) y «hoja n de N»
  let cod = "", codRaw = "", nh = null;
  for (const t of tx) { const s = t.t.trim(); let m = /^(?:l[aá]mina|plano|hoja|l[aá]m\.?|pl\.?)\s*(?:n[°ºo]\.?|nro\.?)?\s*:?\s*(\d{1,3})\s*(?:\/|de)\s*(\d{1,3})$/i.exec(s); if (m) { nh = [Number(m[1]), Number(m[2])]; if (!cod) { cod = codigoNorm("", m[1]); codRaw = m[1]; } continue; }
    m = /^(?:l[aá]mina|plano|hoja|l[aá]m\.?|pl\.?)\s*(?:n[°ºo]\.?|nro\.?)?\s*:?\s*([A-Z]{1,3})?\s?[-.]?\s?(\d{1,3})$/i.exec(s); if (m && !cod) { cod = codigoNorm(m[1], m[2]); codRaw = s.replace(/^\S+\s*(n[°ºo]\.?\s*)?:?\s*/i, ""); continue; }
    m = /^([A-Z]{1,3})\s?[-.]\s?(\d{2})$/.exec(s); if (m && !cod && t.x > 550 && t.y > 650) { cod = codigoNorm(m[1], m[2]); codRaw = s; } }
  // índice de planos
  let idx = null; const hi = tx.find((t) => /^(?:[ií]ndice|listado|lista)\s+de\s+(?:planos|l[aá]minas|hojas|documentaci[oó]n)|^[ií]ndice$/i.test(t.t.trim()));
  if (hi) { idx = []; const raw = {}; for (const t of tx) { if (t.y <= hi.y || t.y > hi.y + 600) continue; const s = t.t.trim(); let m = /^([A-Z]{1,3})\s?[-.]?\s?(\d{1,3})(?![\d,])/.exec(s); let c = m ? codigoNorm(m[1], m[2]) : ""; if (!c) { m = /^(?:l[aá]m\.?|hoja|plano)?\s*(\d{1,3})\s*[-–.)]\s*[A-Za-zÁÉÍÓÚ]/i.exec(s); c = m ? codigoNorm("", m[1]) : ""; } if (c && !idx.some((q) => q.c === c) && idx.length < 80) idx.push({ c, r: s.slice(0, 20) }); } }
  return { rot: { obra: obra.val, fecha: fecha.val, rev: rev.val, esc: esc.val, hay }, cod, codRaw, nh, idx, esIdx: !!hi };
}

// ===== 4) Validaciones del plano entero: índice contra hojas, «hoja n de N» y rótulo completo y coherente =====
// info: [{ h (0-based), d: datosHoja(...) | null }]; total = cantidad de hojas del PDF
export function validarPlano(info, total) {
  const out = []; const I = (info || []).filter((x) => x && x.d);
  // rótulo
  const R = I.filter((x) => x.d.rot.hay);
  if (!R.length) out.push(V("rotulo", "no_verificable", "No se reconoce el rótulo en las hojas (obra, fecha, revisión, escala)", []));
  else for (const [c, n, nom] of [["obra", "obra", "Obra"], ["fecha", "fecha", "Fecha"], ["rev", "revisión", "Revisión"], ["esc", "escala", "Escala"]]) {
    const faltan = R.filter((x) => !x.d.rot[c]);
    if (faltan.length) { out.push(V("rotulo_" + c, "alerta", `Rótulo sin ${n} en ${faltan.length} hoja${faltan.length === 1 ? "" : "s"}`, faltan.map((x) => ({ hoja: x.h + 1, valor: "sin " + n })))); continue; }
    if (c !== "esc") { const val = new Map(); R.forEach((x) => { const k = c === "fecha" ? normFecha(x.d.rot[c]) : nrm(x.d.rot[c]); if (!val.has(k)) val.set(k, []); val.get(k).push(x); });
      if (val.size > 1) { out.push(V("rotulo_" + c, "alerta", `${nom} distinta entre hojas del mismo plano`, [...val.values()].map((L) => ({ hoja: L.map((x) => x.h + 1).join(", "), valor: L[0].d.rot[c] })))); continue; } }
    out.push(V("rotulo_" + c, "ok", `Rótulo con ${n} en todas las hojas${c !== "esc" ? " y coherente" : ""}`, [{ hoja: R[0].h + 1, valor: R[0].d.rot[c] }]));
  }
  // «hoja n de N» contra las hojas del PDF
  const NN = I.filter((x) => x.d.nh).map((x) => x.d.nh[1]); if (NN.length) { const cuenta = {}; NN.forEach((n) => (cuenta[n] = (cuenta[n] || 0) + 1)); const N = Number(Object.entries(cuenta).sort((a, b) => b[1] - a[1])[0][0]);
    const x0 = I.find((x) => x.d.nh && x.d.nh[1] === N);
    const nv = N !== total && total < N && x0.d.nh[0] > 1; // el PDF puede ser una lámina suelta de un juego mayor
    out.push(V("hojas_n", N === total ? "ok" : nv ? "no_verificable" : "alerta", N === total ? `El rótulo declara ${N} hoja${N === 1 ? "" : "s"} y el PDF las tiene` : `El rótulo declara ${N} hoja${N === 1 ? "" : "s"} y el PDF tiene ${total}`, [{ hoja: x0.h + 1, valor: `Hoja ${x0.d.nh[0]} de ${N}` }, { hoja: "PDF", valor: `${total} hoja${total === 1 ? "" : "s"}` }])); }
  // índice de planos
  const ix = I.find((x) => x.d.idx && x.d.idx.length >= 2);
  if (!ix) out.push(V("indice", "no_verificable", "No hay índice de planos legible para comparar con las hojas", []));
  else { const pres = new Map(); I.forEach((x) => { if (x.d.cod && !pres.has(x.d.cod)) pres.set(x.d.cod, x); });
    if (pres.size < 2) out.push(V("indice", "no_verificable", "Las hojas no tienen un código legible para compararlas con el índice", [{ hoja: ix.h + 1, valor: `índice con ${ix.d.idx.length} planos` }]));
    else { const en = new Set(ix.d.idx.map((q) => q.c)); const falt = ix.d.idx.filter((q) => !pres.has(q.c)); const sobr = [...pres.entries()].filter(([c, x]) => !en.has(c) && !x.d.esIdx); // la hoja del propio índice no cuenta como sobrante
      const ev = [...falt.map((q) => ({ hoja: ix.h + 1, valor: `${q.r} figura en el índice y no hay hoja con ese código` })), ...sobr.map(([c, x]) => ({ hoja: x.h + 1, valor: `${x.d.codRaw} no figura en el índice` }))];
      out.push(V("indice", ev.length ? "alerta" : "ok", ev.length ? `Índice de planos: ${falt.length} faltante${falt.length === 1 ? "" : "s"} y ${sobr.length} sobrante${sobr.length === 1 ? "" : "s"}` : "Las hojas coinciden con el índice de planos", ev.length ? ev : [{ hoja: ix.h + 1, valor: `${ix.d.idx.length} planos en el índice` }])); } }
  return out;
}
