/* =========================================================
   KIOSKO PEPSICO — posiciones ocupadas de la bodega J3

   Función de Supabase del proyecto de RECEPCION-INLO. Lee el inventario
   diario del WMS de Iztech (User.BI.InventoryDaily) y cuenta las estibas
   de J3 en las secciones de almacenamiento: cada estiba ocupa una
   posición. El kiosko resta ese número de las ubicaciones totales que se
   configuran en RECEPCION-INLO.

   Iztech no publica la ubicación de cada saldo (ni InventoryBalance ni
   InventoryDaily traen esa columna); por eso se usa InventoryItemCount,
   que es la cantidad de estibas de cada saldo.

   El token de Iztech es el MISMO secreto que ya usa la función de
   picking (IZTECH_TOKEN): no sale de Supabase. Al kiosko solo le llegan
   totales, nunca filas del inventario.

   Quién puede: quien tenga en el kiosko alguna sección de 3PD
   (se le pregunta a public.kiosko_perfil() con su propia sesión).

   GET /functions/v1/kiosko-ocupacion
       → { bodega, ocupadas, porSeccion, cuentan, fecha, consultadoEn }

   GET /functions/v1/kiosko-ocupacion?que=cobertura
       Días de inventario por SKU de J3: saldo de hoy (User.BI.InventoryBalance)
       sobre lo despachado por día en los últimos 30 días (User.BI.OutboundTransactions).
       → { bodega, dias, desde, hasta, skus: [{ codigo, nombre, unidad, saldo, salidas, porDia, cobertura }], consultadoEn }

   Puesta en marcha: ver supabase/LEEME-ocupacion.md.

   Escrito sin tipos para poder probarlo igual en Node (pruebas/ocupacion.test.mjs).
   ========================================================= */

const URL_BASE = "https://zhllvr6nqg.execute-api.us-west-2.amazonaws.com/prod/views/";
const VISTA = "User.BI.InventoryDaily.List.View1";
const BODEGA = "J3";
const TOMA = 10000;
const MAX_PAGINAS = 30;
const COPIA_MS = 5 * 60_000; // el inventario diario cambia despacio
const SALDO = "User.BI.InventoryBalance.List.View1";
const SALIDAS = "User.BI.OutboundTransactions.List.View1";
const DIAS_SALIDAS = 30;
const COPIA_COBERTURA_MS = 30 * 60_000;

/* Solo las secciones de almacenamiento ocupan posiciones; Picking, Recibo, Averías y tránsito no. */
export const cuentaComoPosicion = (seccion) => /^almacenamiento/i.test(String(seccion || "").trim());

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
};
const responder = (cuerpo, estado = 200) => new Response(JSON.stringify(cuerpo), { status: estado, headers: { ...CORS, "Content-Type": "application/json", "Cache-Control": "no-store" } });

/* Estibas por sección, y cuántas ocupan posición. */
export function contar(filas) {
  const porSeccion = {};
  for (const f of filas) {
    const s = String(f.StorageSectionName ?? "").trim() || "Sin sección";
    porSeccion[s] = (porSeccion[s] || 0) + (Number(f.InventoryItemCount) || 0);
  }
  const cuentan = Object.keys(porSeccion).filter(cuentaComoPosicion);
  return { porSeccion, cuentan, ocupadas: cuentan.reduce((a, s) => a + porSeccion[s], 0) };
}

async function consulta(token, parametros, vista = VISTA) {
  const r = await fetch(URL_BASE + vista + "?" + new URLSearchParams(parametros), { headers: { token, Accept: "application/json" }, signal: AbortSignal.timeout(50_000) });
  if (!r.ok) throw new Error("Iztech respondió HTTP " + r.status);
  const c = await r.json();
  // Con el token mal puesto Iztech responde HTTP 200 con otro `code`.
  if (!c || c.code !== 200 || !Array.isArray(c.message)) throw new Error("Iztech rechazó la consulta (code " + c?.code + ")");
  return c.message;
}

export async function leerOcupacion(token) {
  // Filtros fijos: nada que venga del usuario entra al where de Iztech.
  const bodega = `"WarehouseCode"='${BODEGA}'`;
  const ultimo = await consulta(token, { take: "1", skip: "0", select: "SnapshotDate", where: bodega, orderby: "SnapshotDate desc" });
  const fecha = String(ultimo[0]?.SnapshotDate ?? "").slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return { error: "SIN_CORTE" };
  const where = `${bodega} and "SnapshotDate"='${fecha}'`;
  const filas = [];
  let paginas = 0;
  for (let skip = 0; paginas < MAX_PAGINAS; skip += TOMA) {
    const p = await consulta(token, { take: String(TOMA), skip: String(skip), select: "SnapshotDate,StorageSectionName,InventoryItemCount", where });
    filas.push(...p);
    paginas++;
    if (p.length < TOMA) break;
  }
  // Por si Iztech ignorara el filtro de fecha: solo cuenta el corte pedido.
  const c = contar(filas.filter((f) => String(f.SnapshotDate ?? "").slice(0, 10) === fecha));
  return { bodega: BODEGA, ...c, fecha, truncado: paginas >= MAX_PAGINAS, consultadoEn: new Date().toISOString() };
}

/* ---------- Días de inventario por SKU ---------- */
const clave = (codigo, unidad) => `${codigo}|${unidad}`;
const texto = (v) => String(v ?? "").trim();

/* saldo: filas de InventoryBalance; salidas: filas de OutboundTransactions. Misma unidad con misma unidad. */
export function cobertura(saldo, salidas, dias = DIAS_SALIDAS) {
  const skus = new Map();
  for (const f of saldo) {
    const codigo = texto(f.ItemCode1), unidad = texto(f.PrimaryUomCode);
    if (!codigo) continue;
    const k = clave(codigo, unidad);
    if (!skus.has(k)) skus.set(k, { codigo, nombre: texto(f.ItemName1), unidad, saldo: 0, salidas: 0 });
    skus.get(k).saldo += Number(f.PrimaryQty) || 0;
  }
  for (const f of salidas) {
    const s = skus.get(clave(texto(f.ItemCode1), texto(f.PrimaryUomCode)));
    if (s) s.salidas += Number(f.PrimaryQty) || 0;
  }
  return [...skus.values()].filter((s) => s.saldo > 0).map((s) => {
    const porDia = s.salidas / dias;
    return { ...s, porDia, cobertura: porDia > 0 ? s.saldo / porDia : null };
  });
}

async function todas(token, vista, select, where) {
  const filas = [];
  let paginas = 0;
  for (let skip = 0; paginas < MAX_PAGINAS; skip += TOMA) {
    const p = await consulta(token, { take: String(TOMA), skip: String(skip), select, where, orderby: "ItemCode1" }, vista);
    filas.push(...p);
    paginas++;
    if (p.length < TOMA) break;
  }
  return { filas, truncado: paginas >= MAX_PAGINAS };
}

export async function leerCobertura(token, hoy = new Date()) {
  const bodega = `"WarehouseCode"='${BODEGA}'`;
  const hasta = new Date(hoy.getTime() - 5 * 3_600_000).toISOString().slice(0, 10); // día de Colombia
  const desde = new Date(Date.parse(hasta + "T12:00:00Z") - DIAS_SALIDAS * 864e5).toISOString().slice(0, 10);
  // Iztech no publica sus columnas: si las salidas no traen el código del SKU, se dice cuáles traen.
  const muestra = await consulta(token, { take: "1", skip: "0", where: bodega }, SALIDAS);
  const columnas = Object.keys(muestra[0] || {});
  if (muestra.length && !["ItemCode1", "PrimaryQty", "PrimaryUomCode", "TransactionDate"].every((x) => columnas.includes(x))) return { error: "SIN_COLUMNA", columnas };
  const [saldo, salidas] = await Promise.all([
    todas(token, SALDO, "ItemCode1,ItemName1,PrimaryQty,PrimaryUomCode", bodega),
    // Los últimos 30 días cerrados: de `desde` hasta ayer.
    todas(token, SALIDAS, "ItemCode1,PrimaryQty,PrimaryUomCode", `${bodega} AND "TransactionDate">='${desde}' AND "TransactionDate"<'${hasta}'`),
  ]);
  return { bodega: BODEGA, dias: DIAS_SALIDAS, desde, hasta, skus: cobertura(saldo.filas, salidas.filas), truncado: saldo.truncado || salidas.truncado, consultadoEn: new Date().toISOString() };
}

/* ¿Quién pide? Su propia sesión responde: el kiosko decide qué ve cada quien. */
async function puede(autorizacion, apikey) {
  const r = await fetch(Deno.env.get("SUPABASE_URL") + "/rest/v1/rpc/kiosko_perfil", {
    method: "POST", body: "{}",
    headers: { apikey: apikey || Deno.env.get("SUPABASE_ANON_KEY"), Authorization: autorizacion, "Content-Type": "application/json" },
  });
  if (!r.ok) return null;
  const p = await r.json();
  return (p?.secciones || []).some((s) => String(s).startsWith("3pd.")) ? p : false;
}

let copia = null, enCurso = null, copiaCob = null, enCursoCob = null;

if (globalThis.Deno?.serve) Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    const token = Deno.env.get("IZTECH_TOKEN");
    if (!token) return responder({ codigo: "SIN_CONFIGURAR", mensaje: "Falta el secreto IZTECH_TOKEN en Supabase." }, 500);
    const autorizacion = req.headers.get("Authorization") || "";
    if (!/^Bearer \S+$/.test(autorizacion)) return responder({ codigo: "SESION", mensaje: "Inicie sesión." }, 401);
    const p = await puede(autorizacion, req.headers.get("apikey"));
    if (p === null) return responder({ codigo: "SESION", mensaje: "La sesión venció. Inicie sesión de nuevo." }, 401);
    if (!p) return responder({ codigo: "SIN_VISION", mensaje: "Su usuario no tiene visión de 3PD." }, 403);

    if (new URL(req.url).searchParams.get("que") === "cobertura") {
      if (copiaCob && Date.now() - copiaCob.en < COPIA_COBERTURA_MS) return responder(copiaCob.datos);
      enCursoCob ??= leerCobertura(token).finally(() => { enCursoCob = null; });
      const datos = await enCursoCob;
      if (datos.error) return responder({ codigo: "SIN_COLUMNA", mensaje: "Las salidas de Iztech no traen el código del SKU.", columnas: datos.columnas }, 502);
      copiaCob = { en: Date.now(), datos };
      return responder(datos);
    }

    if (copia && Date.now() - copia.en < COPIA_MS) return responder(copia.datos);
    enCurso ??= leerOcupacion(token).finally(() => { enCurso = null; });
    const datos = await enCurso;
    if (datos.error) return responder({ codigo: "SIN_CORTE", mensaje: "El inventario de Iztech todavía no tiene corte de J3." }, 502);
    copia = { en: Date.now(), datos };
    return responder(datos);
  } catch (e) {
    console.error("[kiosko-ocupacion]", e);
    return responder({ codigo: "IZTECH", mensaje: "No se pudo consultar el inventario de Iztech." }, 502);
  }
});
