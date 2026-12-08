// Adicionales cargados en NEXO 2 (certificados "adic_<obra>") para traerlos a Finanzas cliente. SOLO LECTURA.
const URL_BASE = process.env.SUPABASE_URL || "https://qaubkwiwtszebdgfrizr.supabase.co";
const f = (v) => Number(String(v == null ? "" : v).replace(/\./g, "").replace(",", ".").replace(/[^\d.-]/g, "")) || 0;
const NOM0 = { o1: "Los Puentes 132", o2: "Castores 475", o3: "Golf 293", o4: "Los Puentes 246" };
export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  const sk = process.env.SUPABASE_SERVICE_KEY; if (!sk) { res.status(500).json({ error: "Falta SUPABASE_SERVICE_KEY" }); return; }
  const H = { apikey: sk, Authorization: "Bearer " + sk };
  try {
    const q = async (filtro) => { const r = await fetch(`${URL_BASE}/rest/v1/nexo2_estado?select=clave,valor&limit=500&${filtro}`, { headers: H }); if (!r.ok) throw new Error("db " + r.status); return r.json(); };
    const [adic, snaps] = await Promise.all([q("clave=like.adic_*"), q("clave=like.snap_*")]);
    const nombre = { ...NOM0 };
    for (const s of snaps) { const id = String(s.clave).slice(5); if (s.valor && s.valor.nombre) nombre[id] = s.valor.nombre; }
    const out = [];
    for (const r of adic) {
      const nid = String(r.clave).slice(5);
      for (const c of (r.valor && r.valor.items) || []) {
        const tot = ["materiales", "manoObra", "equipos", "subcontratos", "otros"].reduce((t, k) => { const x = (c.cotiz || {})[k] || {}; return t + f(x.cant) * f(x.punit); }, 0);
        const res_ = String(c.resolucion || "");
        out.push({ id: nid + "_" + c.id, obra: nombre[nid] || nid, nro: c.adicionalNro || "", ubicacion: c.ubicacion || "", texto: String(c.descripcionTecnica || "").slice(0, 160), fecha: c.fecha || "", monto: Math.round(tot), dias: c.incidenciaPlazo === "sin" ? 0 : Math.round(f(c.diasIncidencia)), estado: res_ === "Rechazado" ? "rechazado" : /^(APROBADO|Aprobado)/.test(res_) ? "aprobado" : "pendiente", editado: c.editado || 0 });
      }
    }
    res.status(200).json({ ok: true, items: out, ahora: Date.now() });
  } catch (e) { res.status(500).json({ error: String(e.message || e) }); }
}
