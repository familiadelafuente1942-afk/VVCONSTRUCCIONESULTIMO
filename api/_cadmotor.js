// Motor de CAD Check: abre el PDF del plano en el servidor (MuPDF), lee la capa de texto con su posición
// (cotas, niveles, nombres de locales, rótulo) y renderiza cada hoja en recortes de alta resolución que se
// solapan, para que la IA vea los textos chicos sin achicar la hoja. También arma el recorte ampliado de cada
// observación para la verificación y como evidencia en el pedido al estudio.
import * as mupdf from "mupdf";

const TILE = 1400, SOLAPE = 220, MAX_TILES = 24, OV = 1568;
export function abrir(buf) { return mupdf.Document.openDocument(buf, "application/pdf"); }
export function paginas(doc) { return doc.countPages(); }
const norm = (v, t) => Math.round((v / t) * 1000);
function textos(page, W, H) {
  const J = JSON.parse(page.toStructuredText("preserve-whitespace").asJSON()); const out = [];
  for (const b of J.blocks || []) for (const l of b.lines || []) { const t = String(l.text || "").trim(); if (!t) continue; out.push({ t: t.slice(0, 120), x: norm(l.bbox.x, W), y: norm(l.bbox.y, H), w: norm(l.bbox.w, W), h: norm(l.bbox.h, H) }); }
  return out;
}
function jpg(page, m, clip) {
  // clip en puntos de la hoja: [x0,y0,x1,y1]
  const r = clip ? mupdf.Rect.transform(clip, m) : mupdf.Rect.transform(page.getBounds(), m);
  const box = [Math.floor(r[0]), Math.floor(r[1]), Math.ceil(r[2]), Math.ceil(r[3])];
  const pix = new mupdf.Pixmap(mupdf.ColorSpace.DeviceRGB, box, false); pix.clear(255);
  const dev = new mupdf.DrawDevice(m, pix); page.run(dev, mupdf.Matrix.identity); dev.close();
  const out = pix.asJPEG(82); pix.destroy && pix.destroy(); return { buf: Buffer.from(out), w: box[2] - box[0], h: box[3] - box[1] };
}
// prepara una hoja: textos + vista general + recortes. Devuelve los JPEG para subirlos.
export function prepararHoja(doc, n) {
  const page = doc.loadPage(n); const [bx0, by0, bx1, by1] = page.getBounds(); const W = bx1 - bx0, H = by1 - by0;
  const tx = textos(page, W, H);
  const so = OV / Math.max(W, H); const ov = jpg(page, mupdf.Matrix.scale(so, so));
  // escala de los recortes: la mayor que entra en MAX_TILES recortes de TILE px (máx 4 = 288 dpi)
  const paso = TILE - SOLAPE; let s = Math.min(4, Math.max(1.5, Math.sqrt((MAX_TILES * paso * paso) / (W * H))));
  while (Math.ceil((W * s - SOLAPE) / paso) * Math.ceil((H * s - SOLAPE) / paso) > MAX_TILES && s > 1.2) s -= 0.1;
  const cols = Math.max(1, Math.ceil((W * s - SOLAPE) / paso)), filas = Math.max(1, Math.ceil((H * s - SOLAPE) / paso));
  const tiles = []; const m = mupdf.Matrix.scale(s, s); const tw = TILE / s, pa = paso / s;
  for (let f = 0; f < filas; f++) for (let c = 0; c < cols; c++) {
    const x0 = bx0 + Math.min(c * pa, Math.max(0, W - tw)), y0 = by0 + Math.min(f * pa, Math.max(0, H - tw));
    const x1 = Math.min(bx1, x0 + tw), y1 = Math.min(by1, y0 + tw);
    const im = jpg(page, m, [x0, y0, x1, y1]);
    tiles.push({ ...im, zona: [norm(x0 - bx0, W), norm(y0 - by0, H), norm(x1 - bx0, W), norm(y1 - by0, H)] });
  }
  return { W, H, s: Math.round(s * 72), escaneado: tx.length < 3, tx, ov, tiles };
}
// recorte ampliado de una zona (coordenadas 0-1000 de la hoja) con margen, para verificar una observación
export function recorte(doc, n, z) {
  const page = doc.loadPage(n); const [bx0, by0, bx1, by1] = page.getBounds(); const W = bx1 - bx0, H = by1 - by0;
  let [x0, y0, x1, y1] = (Array.isArray(z) && z.length === 4 ? z : [0, 0, 1000, 1000]).map((v) => Math.max(0, Math.min(1000, Number(v) || 0)));
  if (x1 < x0) [x0, x1] = [x1, x0]; if (y1 < y0) [y0, y1] = [y1, y0];
  const mx = Math.max(60, (x1 - x0) * 0.35), my = Math.max(60, (y1 - y0) * 0.35);
  x0 = Math.max(0, x0 - mx); x1 = Math.min(1000, x1 + mx); y0 = Math.max(0, y0 - my); y1 = Math.min(1000, y1 + my);
  const cx0 = bx0 + (x0 / 1000) * W, cy0 = by0 + (y0 / 1000) * H, cx1 = bx0 + (x1 / 1000) * W, cy1 = by0 + (y1 / 1000) * H;
  const lado = Math.max(cx1 - cx0, cy1 - cy0); const s = Math.min(6, Math.max(0.4, 1400 / lado));
  return { ...jpg(page, mupdf.Matrix.scale(s, s), [cx0, cy0, cx1, cy1]), zona: [Math.round(x0), Math.round(y0), Math.round(x1), Math.round(y1)] };
}

// ===== Plano marcado: una nube roja numerada en cada observación, solo las hojas que tienen observaciones =====
// docs: [{ buf, marcas: [{ hoja, zona:[x0,y0,x1,y1] (0-1000), num, txt }] }]  → Buffer del PDF
export function marcar(docs) {
  const out = new mupdf.PDFDocument(); let n = 0;
  for (const d of docs) {
    const doc = abrir(d.buf); const porHoja = new Map(); const grafts = [];
    for (const m of d.marcas || []) { const h = Math.max(0, Math.min(doc.countPages() - 1, m.hoja || 0)); if (!porHoja.has(h)) porHoja.set(h, []); porHoja.get(h).push(m); }
    for (const [h, L] of [...porHoja.entries()].sort((a, b) => a[0] - b[0])) {
      const page = doc.loadPage(h); const [bx0, by0, bx1, by1] = page.getBounds(); const W = bx1 - bx0, H = by1 - by0;
      const fs = Math.max(12, Math.round(Math.min(W, H) / 55)); let enHoja = 0;
      for (const m of L) {
        const z = (m.zona || [0, 0, 1000, 1000]).map(Number); const todo = z[0] <= 5 && z[1] <= 5 && z[2] >= 995 && z[3] >= 995;
        if (!todo) {
          const pad = 0.006; const r = [bx0 + Math.max(0, z[0] / 1000 - pad) * W, by0 + Math.max(0, z[1] / 1000 - pad) * H, bx0 + Math.min(1, z[2] / 1000 + pad) * W, by0 + Math.min(1, z[3] / 1000 + pad) * H];
          const a = page.createAnnotation("Square"); a.setRect(r); a.setColor([0.86, 0.12, 0.12]); a.setBorderWidth(Math.max(2, fs / 6)); a.setContents(m.num + " · " + String(m.txt || "").slice(0, 300)); a.update();
          const ty = r[1] - fs * 1.5 >= by0 ? r[1] - fs * 1.5 : r[3] + 2;
          const t = page.createAnnotation("FreeText"); t.setRect([r[0], ty, r[0] + fs * 5, ty + fs * 1.4]); t.setContents(m.num); t.setDefaultAppearance("Helv", fs, [0.86, 0.12, 0.12]); t.setBorderWidth(0); t.update();
        } else {
          // falta en toda la hoja: etiqueta arriba a la izquierda
          const y = by0 + fs * (1 + enHoja * 1.6); enHoja++;
          const t = page.createAnnotation("FreeText"); t.setRect([bx0 + fs, y, bx0 + Math.min(W - fs, fs * 40), y + fs * 1.4]); t.setContents(m.num + " (toda la hoja): " + String(m.txt || "").slice(0, 120)); t.setDefaultAppearance("Helv", fs * 0.8, [0.86, 0.12, 0.12]); t.setBorderWidth(0); t.update();
        }
      }
      grafts.push(h);
    }
    // las marcas se "hornean" en el dibujo para que no se pierdan al copiar las hojas
    if (grafts.length) { try { doc.bake(true, true); } catch (e) {} for (const h of grafts) { out.graftPage(-1, doc, h); n++; } }
  }
  return { buf: n ? Buffer.from(out.saveToBuffer("garbage,compress").asUint8Array()) : null, hojas: n };
}

// ===== Comparación de versiones: qué textos (cotas, niveles, nombres) aparecieron, desaparecieron o cambiaron =====
const nt = (s) => String(s || "").toLowerCase().replace(/\s+/g, " ").trim();
export function difTextos(a, b) {
  const cerca = (p, q) => Math.abs(p.x - q.x) <= 12 && Math.abs(p.y - q.y) <= 12;
  const quitados = (a || []).filter((p) => !(b || []).some((q) => nt(q.t) === nt(p.t) && cerca(p, q)));
  const nuevos = (b || []).filter((q) => !(a || []).some((p) => nt(p.t) === nt(q.t) && cerca(p, q)));
  // un texto quitado y uno nuevo en el mismo lugar = un cambio (ej. cota 4.50 → 4.60)
  const cambios = [], usados = new Set();
  for (const p of quitados) { const q = nuevos.find((q, i) => !usados.has(i) && cerca(p, q)); if (q) { usados.add(nuevos.indexOf(q)); cambios.push({ de: p.t, a: q.t, x: q.x, y: q.y }); } }
  const solosQ = quitados.filter((p) => !cambios.some((c) => c.de === p.t && Math.abs(c.x - p.x) <= 12 && Math.abs(c.y - p.y) <= 12));
  const solosN = nuevos.filter((q, i) => !usados.has(i));
  return { cambios: cambios.slice(0, 120), quitados: solosQ.slice(0, 120), nuevos: solosN.slice(0, 120) };
}
export function textosHoja(doc, n) {
  if (n >= doc.countPages()) return null;
  const page = doc.loadPage(n); const [bx0, by0, bx1, by1] = page.getBounds();
  return textos(page, bx1 - bx0, by1 - by0);
}
export function vistaHoja(doc, n) {
  if (n >= doc.countPages()) return null;
  const page = doc.loadPage(n); const b = page.getBounds(); const s = OV / Math.max(b[2] - b[0], b[3] - b[1]);
  return jpg(page, mupdf.Matrix.scale(s, s));
}

// ¿Qué es la hoja? Se mide en una miniatura: render (poco blanco y mucho color), tapa (casi toda blanca) o plano.
export function tipoHoja(doc, n) {
  const page = doc.loadPage(n); const b = page.getBounds(); const k = 96 / Math.max(1, b[2] - b[0]);
  const pm = page.toPixmap(mupdf.Matrix.scale(k, k), mupdf.ColorSpace.DeviceRGB, false); const px = pm.getPixels(), c = pm.getNumberOfComponents(), N = pm.getWidth() * pm.getHeight();
  let bl = 0, co = 0; for (let j = 0; j < px.length; j += c) { const r = px[j], g = px[j + 1], u = px[j + 2]; if (r > 235 && g > 235 && u > 235) bl++; if (Math.max(r, g, u) - Math.min(r, g, u) > 24) co++; }
  pm.destroy && pm.destroy(); const blanco = bl / N, color = co / N;
  if (blanco < 0.33 && (color >= 0.1 || blanco < 0.1)) return "render";
  return blanco > 0.95 ? "tapa" : "plano";
}
export function esRender(doc, n) { return tipoHoja(doc, n) === "render"; }
// título de la lámina según el rótulo (ej. «ARQUITECTURA - PB»)
export function tituloHoja(doc, n) {
  try { const J = JSON.parse(doc.loadPage(n).toStructuredText().asJSON()); const L = []; for (const b of J.blocks || []) for (const l of b.lines || []) { const t = String(l.text || "").replace(/\s+/g, " ").trim(); if (t) L.push(t); }
    const t = L.find((x) => /^(ARQUITECTURA|ESTRUCTURA|INSTALACI|PLANTA|CORTE|VISTA|FOT FOS$|DETALLE|MAMPOSTER|CARPINTER|SOLADO|CIELORRASO)/i.test(x) && x.length < 60); const e = L.find((x) => /^1:\d{2,3}$/.test(x));
    return t ? t + (e ? " · " + e : "") : ""; } catch (e) { return ""; }
}
export function renderJpg(doc, n, ancho = 1600) { const page = doc.loadPage(n); const b = page.getBounds(); const k = Math.min(2, ancho / Math.max(1, b[2] - b[0])); return jpg(page, mupdf.Matrix.scale(k, k)); }
