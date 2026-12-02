/* =========================================================
   KIOSKO PEPSICO — posiciones ocupadas de la bodega J3

   Función de Supabase del proyecto de RECEPCION-INLO. Consulta el
   saldo de inventario del WMS de Iztech (User.BI.InventoryBalance) y
   cuenta las ubicaciones de J3 que tienen mercancía. El kiosko resta
   ese número de las posiciones ofrecidas (public/js/config.js).

   El token de Iztech es el MISMO secreto que ya usa la función de
   picking (IZTECH_TOKEN): no sale de Supabase. Al kiosko solo le llega
   el conteo, nunca filas del inventario.

   Quién puede: quien tenga en el kiosko alguna sección de 3PD
   (se le pregunta a public.kiosko_perfil() con su propia sesión).

   GET /functions/v1/kiosko-ocupacion
       → { bodega, ocupadas, filas, consultadoEn, columnas: { bodega, ubicacion, cantidad }, ejemplos }

   Puesta en marcha: ver supabase/LEEME-ocupacion.md.

   Escrito sin tipos para poder probarlo igual en Node (pruebas/ocupacion.test.mjs).
   ========================================================= */

const URL_BASE = "https://zhllvr6nqg.execute-api.us-west-2.amazonaws.com/prod/views/";
/* La primera que traiga la ubicación de cada saldo. */
const VISTAS = ["User.BI.InventoryBalance.List.View1", "User.BI.InventoryDaily.List.View1"];
const BODEGA = "J3";
const TOMA = 10000;
const MAX_PAGINAS = 30;
const COPIA_MS = 5 * 60_000; // el saldo cambia despacio y la vista es grande

/* Iztech no publica el nombre de cada columna: se busca entre los nombres que usa en sus otras vistas. */
const POSIBLES = {
  bodega: ["WarehouseCode", "Warehouse", "WarehouseName"],
  ubicacion: ["LocationCode", "Location", "LocationName", "LocatorCode", "Locator", "BinCode", "Bin", "PositionCode", "Position"],
  cantidad: ["PrimaryQty", "OnHandQty", "OnHandQuantity", "Quantity", "Qty", "BalanceQty", "AvailableQty"],
};

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
};
const responder = (cuerpo, estado = 200) => new Response(JSON.stringify(cuerpo), { status: estado, headers: { ...CORS, "Content-Type": "application/json", "Cache-Control": "no-store" } });

export function columnasDe(fila) {
  const nombres = Object.keys(fila || {});
  const buscar = (lista) => lista.find((n) => nombres.includes(n)) ?? nombres.find((n) => lista.some((c) => n.toLowerCase() === c.toLowerCase())) ?? null;
  return { bodega: buscar(POSIBLES.bodega), ubicacion: buscar(POSIBLES.ubicacion), cantidad: buscar(POSIBLES.cantidad) };
}

/* Una ubicación cuenta una vez aunque tenga varias referencias o lotes; con saldo 0 está libre. */
export function contar(filas, col, bodega = BODEGA) {
  const ocupadas = new Set();
  for (const f of filas) {
    if (col.bodega && String(f[col.bodega] ?? "").trim().toUpperCase() !== bodega) continue;
    if (col.cantidad && !(Number(f[col.cantidad]) > 0)) continue;
    const u = String(f[col.ubicacion] ?? "").trim().toUpperCase();
    if (u) ocupadas.add(u);
  }
  return ocupadas;
}

async function consulta(token, parametros, vista) {
  const r = await fetch(URL_BASE + vista + "?" + new URLSearchParams(parametros), { headers: { token, Accept: "application/json" }, signal: AbortSignal.timeout(50_000) });
  if (!r.ok) throw new Error("Iztech respondió HTTP " + r.status);
  const c = await r.json();
  // Con el token mal puesto Iztech responde HTTP 200 con otro `code`.
  if (!c || c.code !== 200 || !Array.isArray(c.message)) throw new Error("Iztech rechazó la consulta (code " + c?.code + ")");
  return c.message;
}

export async function leerOcupacion(token) {
  // Primero una fila, para saber cómo se llaman las columnas.
  let col = null, vista = null;
  const vistas = {};
  for (const v of VISTAS) {
    const primera = await consulta(token, { take: "1", skip: "0" }, v);
    vistas[v] = Object.keys(primera[0] || {});
    const c = columnasDe(primera[0]);
    if (c.ubicacion) { col = c; vista = v; break; }
  }
  if (!col) return { error: "SIN_COLUMNA", columnas: vistas };

  // Filtro fijo (nada que venga del usuario entra al where de Iztech).
  const where = col.bodega ? `"${col.bodega}"='${BODEGA}'` : "";
  const select = [col.bodega, col.ubicacion, col.cantidad].filter(Boolean).join(",");
  const filas = [];
  let paginas = 0;
  for (let skip = 0; paginas < MAX_PAGINAS; skip += TOMA) {
    const p = await consulta(token, { take: String(TOMA), skip: String(skip), select, ...(where ? { where } : {}), orderby: col.ubicacion }, vista);
    filas.push(...p);
    paginas++;
    if (p.length < TOMA) break;
  }
  const ocupadas = contar(filas, col);
  return {
    bodega: BODEGA, ocupadas: ocupadas.size, filas: filas.length, truncado: paginas >= MAX_PAGINAS,
    consultadoEn: new Date().toISOString(), vista, columnas: col, ejemplos: [...ocupadas].slice(0, 8),
  };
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

let copia = null, enCurso = null;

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

    if (copia && Date.now() - copia.en < COPIA_MS) return responder(copia.datos);
    enCurso ??= leerOcupacion(token).finally(() => { enCurso = null; });
    const datos = await enCurso;
    if (datos.error) return responder({ codigo: "SIN_COLUMNA", mensaje: "No se encontró la columna de ubicación en el inventario de Iztech.", columnas: datos.columnas }, 502);
    copia = { en: Date.now(), datos };
    return responder(datos);
  } catch (e) {
    console.error("[kiosko-ocupacion]", e);
    return responder({ codigo: "IZTECH", mensaje: "No se pudo consultar el inventario de Iztech." }, 502);
  }
});
