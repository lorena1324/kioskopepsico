/* Única salida del kiosko: Supabase (sesión y 3PD) y el puente de Maquila. */
import { SUPABASE_URL, SUPABASE_CLAVE, FUNCION_OCUPACION, POSICIONES_J3 } from "./config.js";

const LLAVE = "kiosko_sesion";
let sesion = leer();
let renovando = null;

export class ErrorKiosko extends Error {
  constructor(codigo, mensaje) { super(mensaje); this.codigo = codigo; }
}

function leer() {
  try { return JSON.parse(sessionStorage.getItem(LLAVE) || localStorage.getItem(LLAVE)); } catch { return null; }
}

function guardar(datos, recordar) {
  sesion = { token: datos.access_token, renovar: datos.refresh_token, vence: Date.now() + (datos.expires_in - 60) * 1000, recordar };
  (recordar ? sessionStorage : localStorage).removeItem(LLAVE);
  (recordar ? localStorage : sessionStorage).setItem(LLAVE, JSON.stringify(sesion));
}

function olvidar() {
  sesion = null;
  localStorage.removeItem(LLAVE);
  sessionStorage.removeItem(LLAVE);
}

async function pedir(url, opciones) {
  try {
    return await fetch(url, { ...opciones, signal: AbortSignal.timeout(45_000) });
  } catch {
    throw new ErrorKiosko("SIN_RED", "No hay conexión. Revise la red e intente de nuevo.");
  }
}

const auth = (ruta, cuerpo, token) => pedir(`${SUPABASE_URL}/auth/v1/${ruta}`, {
  method: "POST",
  headers: { apikey: SUPABASE_CLAVE, "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
  body: JSON.stringify(cuerpo),
});

async function token() {
  if (!sesion) throw new ErrorKiosko("SESION", "Inicie sesión.");
  if (Date.now() < sesion.vence) return sesion.token;
  renovando ??= (async () => {
    const r = await auth("token?grant_type=refresh_token", { refresh_token: sesion.renovar });
    if (r.status >= 500 || r.status === 429) throw new ErrorKiosko("SIN_RED", "El servicio de usuarios no responde. Se reintentará.");
    if (!r.ok) { olvidar(); throw new ErrorKiosko("SESION", "La sesión venció. Inicie sesión de nuevo."); }
    const datos = await r.json();
    if (sesion) guardar(datos, sesion.recordar); // pudo cerrar sesión mientras tanto
  })().finally(() => { renovando = null; });
  await renovando;
  if (!sesion) throw new ErrorKiosko("SESION", "Inicie sesión.");
  return sesion.token;
}

async function rpc(nombre, cuerpo = {}) {
  const r = await pedir(`${SUPABASE_URL}/rest/v1/rpc/${nombre}`, {
    method: "POST",
    headers: { apikey: SUPABASE_CLAVE, Authorization: `Bearer ${await token()}`, "Content-Type": "application/json" },
    body: JSON.stringify(cuerpo),
  });
  if (r.status === 401) { olvidar(); throw new ErrorKiosko("SESION", "La sesión venció. Inicie sesión de nuevo."); }
  const datos = await r.json().catch(() => null);
  if (r.ok) return datos;
  if (datos?.code === "PGRST202") throw new ErrorKiosko("SIN_INSTALAR", "Falta instalar el kiosko en Supabase (archivo supabase/kiosko.sql).");
  if (datos?.message === "SIN_VISION") throw new ErrorKiosko("SIN_VISION", "Su usuario no tiene visión de esta información.");
  if (datos?.message === "NO_A_SI_MISMO") throw new ErrorKiosko("NO_A_SI_MISMO", "No puede quitarse a sí mismo el rol de administrador ni desactivarse.");
  throw new ErrorKiosko("ERROR", "Supabase no pudo responder esta consulta.");
}

/* Lo que una vista pide de Maquila a la vez viaja en una sola petición (ver netlify/functions/maquila.mjs).
   Los periodos largos le cuestan a Maquila: van después y de a uno, para no frenar lo demás ni pasarse del tiempo. */
const LOTE = 20, LARGO_MS = 8 * 86_400_000;
let cola = null, largas = Promise.resolve();

function encolar(recurso, desde, hasta) {
  if (!cola) { cola = new Map(); setTimeout(vaciar, 10); }
  const p = `${recurso}~${desde}~${hasta}`;
  if (!cola.has(p)) {
    const x = { larga: Date.parse(hasta) - Date.parse(desde) >= LARGO_MS };
    x.promesa = new Promise((si, no) => { x.si = si; x.no = no; });
    cola.set(p, x);
  }
  return cola.get(p).promesa;
}

async function vaciar() {
  const todas = [...cola], cortas = todas.filter(([, x]) => !x.larga);
  cola = null;
  const primero = [];
  for (let i = 0; i < cortas.length; i += LOTE) primero.push(enviar(cortas.slice(i, i + LOTE)));
  await Promise.all(primero);
  for (const parte of todas.filter(([, x]) => x.larga)) largas = largas.then(() => enviar([parte]));
}

async function enviar(partes) {
  try {
    const r = await pedir(`/api/maquila/lote?${new URLSearchParams(partes.map(([p]) => ["p", p]))}`, { headers: { Authorization: `Bearer ${await token()}` } });
    const datos = await r.json().catch(() => null);
    if (r.status === 401) olvidar();
    if (!r.ok || !Array.isArray(datos)) throw new ErrorKiosko(datos?.codigo || "ERROR", datos?.mensaje || "El puente de Maquila no respondió.");
    partes.forEach(([, x], i) => {
      const d = datos[i];
      if (d?.estado === 200 && d.cuerpo) x.si(d.cuerpo);
      else x.no(new ErrorKiosko(d?.cuerpo?.codigo || "ERROR", d?.cuerpo?.mensaje || "El puente de Maquila no respondió."));
    });
  } catch (err) { for (const [, x] of partes) x.no(err); }
}

export const api = {
  haySesion: () => !!sesion,

  async entrar(correo, clave, recordar) {
    const r = await auth("token?grant_type=password", { email: correo, password: clave });
    if (r.status === 429) throw new ErrorKiosko("LIMITE", "Demasiados intentos. Espere unos minutos e intente de nuevo.");
    if (!r.ok) throw new ErrorKiosko("CREDENCIALES", r.status >= 500 ? "El servicio de usuarios no responde. Intente en un momento." : "Correo o contraseña incorrectos.");
    guardar(await r.json(), recordar);
    try { return await this.perfil(); } catch (e) { olvidar(); throw e; }
  },

  async perfil() {
    const p = await rpc("kiosko_perfil");
    if (!p) { olvidar(); throw new ErrorKiosko("SIN_ACCESO", "Su usuario todavía no tiene visión en el kiosko. Pida acceso al administrador."); }
    return p;
  },

  async salir() {
    const t = sesion?.token;
    olvidar();
    if (t) await auth("logout?scope=local", {}, t).catch(() => {});
  },

  vehiculos: (segmento, { desde, hasta }) => rpc("kiosko_vehiculos", { segmento, desde, hasta }),
  bodega: (bodega, { desde, hasta }) => rpc("kiosko_bodega", { bodega, desde, hasta }),

  maquila: (recurso, { desde, hasta }) => encolar(recurso, desde, hasta),

  /* Posiciones de J3: las ocupadas vienen del WMS; el total, de config.js. */
  /* Posiciones de J3: las ocupadas vienen del WMS; el total, de config.js.
     Es un dato extra: si falla, sale "Sin dato" en su tarjeta y nada más (nunca cierra la sesión ni tumba la pantalla). */
  async almacenamiento(total = POSICIONES_J3) {
    let r, d;
    try {
      r = await pedir(`${SUPABASE_URL}/functions/v1/${FUNCION_OCUPACION}`, { headers: { apikey: SUPABASE_CLAVE, Authorization: `Bearer ${await token()}` } });
      d = await r.json().catch(() => null);
    } catch (err) {
      if (err.codigo === "SESION") throw err;
      throw new ErrorKiosko("WMS", "No se pudo leer la ocupación de la bodega: falta publicar la función en Supabase o no responde.");
    }
    if (r.status === 404) throw new ErrorKiosko("WMS", "Falta publicar en Supabase la función de ocupación de la bodega.");
    if (!r.ok || !d || typeof d.ocupadas !== "number") throw new ErrorKiosko("WMS", d?.mensaje || "No se pudo leer la ocupación de la bodega.");
    return {
      total, ocupadas: d.ocupadas, libres: Math.max(0, total - d.ocupadas), pct: (d.ocupadas / total) * 100,
      porSeccion: d.porSeccion || {}, cuentan: d.cuentan || [], fecha: d.fecha || null, consultadoEn: d.consultadoEn, truncado: !!d.truncado,
    };
  },

  /* Días de inventario por SKU de J3 (saldo de Iztech sobre las salidas de los últimos 30 días). Nunca tumba la vista. */
  async cobertura() {
    let r, d;
    try {
      r = await pedir(`${SUPABASE_URL}/functions/v1/${FUNCION_OCUPACION}?que=cobertura`, { headers: { apikey: SUPABASE_CLAVE, Authorization: `Bearer ${await token()}` } });
      d = await r.json().catch(() => null);
    } catch (err) {
      if (err.codigo === "SESION") throw err;
      throw new ErrorKiosko("WMS", "No se pudieron leer los días de inventario del WMS.");
    }
    if (!r.ok || !d || !Array.isArray(d.skus)) throw new ErrorKiosko("WMS", d?.mensaje || "No se pudieron leer los días de inventario del WMS.");
    return d;
  },

  usuarios: () => rpc("kiosko_admin_lista"),
  guardarUsuario: (u) => rpc("kiosko_admin_guardar", { usuario: u.id, nuevo_nombre: u.nombre, nuevo_rol: u.rol, nuevas_secciones: u.secciones, nuevo_activo: u.activo }),
};
