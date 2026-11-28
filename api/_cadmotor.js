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
