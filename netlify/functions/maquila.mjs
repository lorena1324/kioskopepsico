/* =========================================================
   PUENTE HACIA LA API DE MAQUILA (PROYECTO-MQ-)

   El navegador nunca habla con Maquila ni ve su usuario: pide aquí con su
   sesión del kiosko, se revisa QUÉ puede ver, y esta función consulta con
   una cuenta de solo lectura guardada en las variables de Netlify.

   GET /api/maquila/<recurso>?desde=AAAA-MM-DD&hasta=AAAA-MM-DD
   GET /api/maquila/lote?p=<recurso>~<desde>~<hasta>&p=…   varios de una vez

   El lote existe por Maquila: cuenta cada inicio de sesión (8 en 15 min por
   cuenta). Si cada recurso fuera una petición, Netlify abriría varias copias
   de esta función y cada una iniciaría su propia sesión.

   Variables (Netlify → Site configuration → Environment variables):
     MQ_API_URL                 (opcional) otra dirección de Maquila, sin /api
     MQ_DOCUMENTO, MQ_CLAVE     cuenta con rol PANTALLA_TV
     MQ_REM_DOCUMENTO, MQ_REM_CLAVE   (opcional) cuenta con rol CONSULTA, para remisiones
   ========================================================= */

import { SUPABASE_URL, SUPABASE_CLAVE } from "../../public/js/config.js";

const MQ_DIRECCION = "https://proyecto-mq.netlify.app"; // pública; reenvía /api al backend en Render
const DIAS_MAXIMO = 93;
const COPIA_MS = 30_000;
const ESPERA_TRAS_FALLO_MS = 300_000; // Maquila bloquea tras 8 intentos en 15 min: no insistir
const LOTE_MAXIMO = 20;

const RECURSOS = {
  cumplimiento: {
    seccion: "mq.cumplimiento", cuenta: "TABLEROS",
    leer: async (pedir, r) => {
      const [c, dia] = await Promise.all([
        pedir("/mfr/mensual", r),
        // Los kilos solo los da el tablero del día; si no salen, el resto se muestra igual.
        r.desde === r.hasta ? pedir("/mfr/dia", { fecha: r.hasta }).catch(() => null) : null,
      ]);
      return {
        kilos: dia?.mfr?.producidoKg ?? null,
        meta: c.meta, mfr: c.mfr, averias: c.averias, personas: c.personas, porDia: c.porDia,
        porTurno: c.porTurno ?? [], porArmado: c.porArmado ?? [], motivos: (c.motivos ?? []).slice(0, 8),
      };
    },
  },
  // Capacidad por línea y turno: el tablero de cada día, máximo los últimos 7 del periodo.
  capacidad: {
    seccion: "mq.cumplimiento", cuenta: "TABLEROS",
    leer: async (pedir, r) => {
      const dias = [];
      for (let t = Date.parse(r.hasta); t >= Date.parse(r.desde) && dias.length < 7; t -= 86_400_000) dias.unshift(new Date(t).toISOString().slice(0, 10));
      const [lineas, ...tableros] = await Promise.all([pedir("/mfr/lineas", {}), ...dias.map((fecha) => pedir("/mfr/dia", { fecha }))]);
      return {
        lineasActivas: lineas.filter((l) => l.activo).length,
        dias: tableros.map((d, i) => ({
          dia: dias[i],
          turnos: (d.turnos ?? []).map((t) => ({ nombre: t.nombre, horas: t.horasTurno ?? 0, maximo: t.maxCajas, programado: t.targetCajas, realizado: t.producidoCajas })),
          lineas: (d.lineas ?? []).map((l) => ({ nombre: l.nombre, horas: l.horasProgramadas, maximo: l.maxCajas, programado: l.targetCajas })).filter((l) => l.horas > 0),
          personal: d.personal ? { requeridas: d.personal.requeridasDpp, cubiertas: d.personal.cubiertasDpp } : null,
        })),
      };
    },
  },
  hora: {
    seccion: "mq.cumplimiento", cuenta: "TABLEROS",
    leer: async (pedir, r) => {
      const h = await pedir("/mfr/hora-a-hora", { fecha: r.hasta });
      return {
        fecha: h.fechaOperativa,
        filas: h.total?.filas ?? [],
        cierre: h.pepsico?.hayObjetivo ? h.pepsico.alCierreDeLaUltimaHora : null,
        totalMeta: h.total?.totalMetaCajas ?? 0, totalReal: h.total?.totalRealCajas ?? 0,
        productos: (h.productos ?? []).map((p) => ({ codigo: p.codigo, descripcion: p.descripcion, meta: p.totalMetaCajas, real: p.totalRealCajas })),
      };
    },
  },
  averias: {
    seccion: "mq.averias", cuenta: "TABLEROS",
    leer: async (pedir, r) => {
      const a = await pedir("/averias/informe", r);
      return {
        maximoPorcentaje: a.maximoPorcentaje, total: a.total, porDia: a.porDia, porCausal: a.porCausal,
        topMateriales: (a.topMateriales ?? []).map(({ codigo, nombre, unidad, clase, averiada }) => ({ codigo, nombre, unidad, clase, averiada })),
        conclusion: a.conclusion ?? [],
      };
    },
  },
  remisiones: {
    seccion: "mq.remisiones", cuenta: "REMISIONES",
    leer: async (pedir, r) => {
      const [resumen, lista, turnos] = await Promise.all([
        pedir("/remisiones/resumen", r),
        pedir("/remisiones", { ...r, pagina: "1", porPagina: "100" }),
        pedir("/catalogos/turnos", {}).catch(() => []), // solo da el nombre del turno
      ]);
      const nombreTurno = Object.fromEntries((turnos ?? []).map((t) => [t.id, t.nombre]));
      return {
        porEstado: resumen.porEstado, total: resumen.total,
        items: lista.items.map((x) => ({
          consecutivo: x.consecutivo, estado: x.estado, fechaOperativa: x.fechaOperativa, turno: nombreTurno[x.turnoId] ?? "",
          codigo: x.producto?.codigo, producto: x.producto?.descripcion, cajas: x.cantidadCajas, estibas: x.descripcionEstibas,
          extraoficial: !!x.extraoficial, motivoRechazo: x.motivoUltimoRechazo ?? null,
        })),
      };
    },
  },
  inventario: {
    seccion: "mq.inventario", cuenta: "TABLEROS",
    leer: async (pedir, r) => {
      const [ex, al] = await Promise.all([
        pedir("/inventario/existencias", {}),
        pedir("/inventario/alertas", { fecha: r.hasta }).catch((e) => ({ alertas: [], error: e.message })),
      ]);
      return {
        consultadoEn: ex.consultadoEn, avisos: ex.avisos ?? [],
        existencias: (ex.existencias ?? []).map(({ codigo, nombre, unidad, clase, cantidad, disponible, agotado, diasEnBodegaMax }) =>
          ({ codigo, nombre, unidad, clase, cantidad, disponible, agotado, diasEnBodegaMax })),
        alertas: al.alertas ?? [], alertasError: al.error ?? null,
      };
    },
  },
};

/* ---------- errores ---------- */
class Falla extends Error {
  constructor(estado, codigo, mensaje) { super(mensaje); this.estado = estado; this.codigo = codigo; }
}

const json = (cuerpo, estado = 200) =>
  new Response(JSON.stringify(cuerpo), { status: estado, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

/* ---------- quién pide ---------- */
async function perfilDe(autorizacion) {
  const r = await fetch(`${SUPABASE_URL}/rest/v1/rpc/kiosko_perfil`, {
    method: "POST",
    headers: { apikey: SUPABASE_CLAVE, Authorization: autorizacion, "Content-Type": "application/json" },
    body: "{}", signal: AbortSignal.timeout(8000),
  }).catch(() => { throw new Falla(502, "SIN_SUPABASE", "No hay conexión con el servicio de usuarios."); });
  if (r.status === 401 || r.status === 403) throw new Falla(401, "SESION", "La sesión venció. Inicie sesión de nuevo.");
  if (!r.ok) throw new Falla(502, "SIN_SUPABASE", "El servicio de usuarios no respondió.");
  const perfil = await r.json();
  if (!perfil) throw new Falla(403, "SIN_VISION", "Su usuario no tiene visión en el kiosko.");
  return perfil;
}

/* ---------- sesión con Maquila ---------- */
const sesiones = new Map(); // cuenta → Promise<token>
const ultimoFallo = new Map(); // cuenta → { en, falla }

function credenciales(cuenta) {
  const e = process.env;
  if (cuenta === "REMISIONES" && e.MQ_REM_DOCUMENTO && e.MQ_REM_CLAVE) return { llave: "REMISIONES", documento: e.MQ_REM_DOCUMENTO, clave: e.MQ_REM_CLAVE };
  if (e.MQ_DOCUMENTO && e.MQ_CLAVE) return { llave: "TABLEROS", documento: e.MQ_DOCUMENTO, clave: e.MQ_CLAVE };
  throw new Falla(503, "MQ_SIN_CONFIGURAR", "Maquila todavía no está conectada al kiosko.");
}

const base = () => {
  const u = (process.env.MQ_API_URL || MQ_DIRECCION).trim().replace(/\/+$/, "");
  return `${u}/api`;
};

async function iniciar({ llave, documento, clave }) {
  const previo = ultimoFallo.get(llave);
  if (previo && Date.now() - previo.en < ESPERA_TRAS_FALLO_MS) throw previo.falla;
  let r;
  try {
    r = await fetch(`${base()}/auth/login`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ documento, contrasena: clave }), signal: AbortSignal.timeout(20_000),
    });
  } catch (e) {
    if (e instanceof Falla) throw e;
    throw new Falla(502, "MQ_SIN_CONEXION", "Maquila no responde en este momento.");
  }
  const cuerpo = r.ok ? await r.json().catch(() => null) : null;
  const token = cuerpo?.token;
  if (!token) {
    const falla = new Falla(502, "MQ_ACCESO", r.status === 429 ? "Maquila recibió demasiados inicios de sesión. El kiosko vuelve a intentar en unos minutos."
      : r.status >= 500 ? `El servidor de Maquila respondió con error (${r.status}).` : `Maquila no aceptó la cuenta del kiosko (${r.status}).`);
    ultimoFallo.set(llave, { en: Date.now(), falla });
    throw falla;
  }
  ultimoFallo.delete(llave);
  return token;
}

function tokenDe(cred) {
  if (!sesiones.has(cred.llave)) {
    const p = iniciar(cred);
    sesiones.set(cred.llave, p);
    p.catch(() => { if (sesiones.get(cred.llave) === p) sesiones.delete(cred.llave); });
  }
  return sesiones.get(cred.llave);
}

function cliente(cuenta) {
  const cred = credenciales(cuenta);
  return async function pedir(ruta, parametros, reintento = false) {
    const promesa = tokenDe(cred);
    const token = await promesa;
    const q = new URLSearchParams(parametros).toString();
    let r;
    try {
      r = await fetch(`${base()}${ruta}${q ? `?${q}` : ""}`, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(20_000) });
    } catch (e) {
      if (e instanceof Falla) throw e;
      throw new Falla(502, "MQ_SIN_CONEXION", "Maquila no responde en este momento.");
    }
    if (r.status === 401 && !reintento) {
      if (sesiones.get(cred.llave) === promesa) sesiones.delete(cred.llave);
      return pedir(ruta, parametros, true);
    }
    if (r.status === 403) throw new Falla(502, "MQ_PERMISO", "La cuenta del kiosko en Maquila no tiene permiso para esta información.");
    if (!r.ok) {
      const c = await r.json().catch(() => ({}));
      throw new Falla(502, "MQ_ERROR", c.mensaje || (Array.isArray(c.message) ? c.message.join(". ") : c.message) || `Maquila respondió ${r.status}.`);
    }
    return r.json();
  };
}

/* ---------- fechas ---------- */
const fechaValida = (t) => /^\d{4}-\d{2}-\d{2}$/.test(t ?? "") && !Number.isNaN(Date.parse(t)) && new Date(t).toISOString().slice(0, 10) === t;

function rango(desde, hasta) {
  if (!fechaValida(desde) || !fechaValida(hasta)) throw new Falla(400, "FECHA", "Las fechas no son válidas.");
  const dias = (Date.parse(hasta) - Date.parse(desde)) / 86_400_000 + 1;
  if (dias < 1 || dias > DIAS_MAXIMO) throw new Falla(400, "FECHA", `El periodo debe tener entre 1 y ${DIAS_MAXIMO} días.`);
  return { desde, hasta };
}

/* ---------- entrada ---------- */
const copias = new Map();

const deFalla = (e) => {
  if (e instanceof Falla) return { estado: e.estado, cuerpo: { codigo: e.codigo, mensaje: e.message } };
  console.error("maquila:", e?.message);
  return { estado: 500, cuerpo: { codigo: "ERROR", mensaje: "No fue posible leer la información de Maquila." } };
};

/* El permiso se revisa SIEMPRE, también cuando el dato sale de la copia. */
async function leer(nombre, desde, hasta, perfil) {
  const recurso = Object.hasOwn(RECURSOS, nombre) ? RECURSOS[nombre] : null;
  if (!recurso) throw new Falla(404, "NO_EXISTE", "Información desconocida.");
  if (!perfil.secciones?.includes(recurso.seccion)) throw new Falla(403, "SIN_VISION", "Su usuario no tiene visión de esta información.");

  const r = rango(desde, hasta);
  const llave = `${nombre}|${r.desde}|${r.hasta}`;
  const copia = copias.get(llave);
  if (copia && Date.now() - copia.en < COPIA_MS) return copia.datos;

  const datos = recurso.leer(cliente(recurso.cuenta), r);
  if (copias.size > 200) copias.clear();
  copias.set(llave, { en: Date.now(), datos });
  datos.catch(() => copias.delete(llave));
  return datos;
}

export default async function maquila(peticion) {
  try {
    if (peticion.method !== "GET") throw new Falla(405, "METODO", "Solo lectura.");
    const url = new URL(peticion.url);
    const nombre = url.pathname.split("/").filter(Boolean).pop();
    if (nombre !== "lote" && !Object.hasOwn(RECURSOS, nombre)) throw new Falla(404, "NO_EXISTE", "Información desconocida.");
    const autorizacion = peticion.headers.get("authorization") ?? "";
    if (!/^Bearer \S+$/.test(autorizacion)) throw new Falla(401, "SESION", "Inicie sesión.");
    const perfil = await perfilDe(autorizacion);
    if (nombre !== "lote") return json(await leer(nombre, url.searchParams.get("desde"), url.searchParams.get("hasta"), perfil));

    const partes = url.searchParams.getAll("p").map((p) => p.split("~"));
    if (!partes.length || partes.length > LOTE_MAXIMO) throw new Falla(400, "LOTE", `Pida entre 1 y ${LOTE_MAXIMO} informaciones.`);
    return json(await Promise.all(partes.map(([n, desde, hasta]) => leer(n, desde, hasta, perfil).then((cuerpo) => ({ estado: 200, cuerpo }), deFalla))));
  } catch (e) {
    const { estado, cuerpo } = deFalla(e);
    return json(cuerpo, estado);
  }
}

export const config = { path: "/api/maquila/:recurso" };
