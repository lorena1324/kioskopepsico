import { MUELLES } from "./config.js";

/* Reglas de 3PD, las mismas de RECEPCION-INLO (shared/services/eventos.js y config.js). Sin pantalla: se prueban solas. */

/* RECEPCION guarda la hora de Colombia sin zona ("2026-11-30T07:40"): se fija aquí para que no dependa del equipo. */
export function aFecha(t) {
  if (!t) return null;
  const d = new Date(/Z$|[+-]\d{2}:?\d{2}$/.test(t) && t.includes("T") ? t : t + "-05:00");
  return Number.isNaN(d.getTime()) ? null : d;
}

/* Día operativo de 6 a 6, hora de Colombia (Maquila y 3PD usan el mismo corte). */
export function diaOperativo(ms = Date.now(), corte = 6) {
  return new Date(ms - (5 + corte) * 3_600_000).toISOString().slice(0, 10);
}

export function sumarDias(dia, n) {
  const d = new Date(dia + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export const TRAMOS = [
  { clave: "muy-temprano", nombre: "31+ min antes", estado: "malo" },
  { clave: "temprano", nombre: "11 a 30 antes", estado: "medio" },
  { clave: "en-hora", nombre: "En hora (± 10 min)", estado: "bueno" },
  { clave: "tarde", nombre: "11 a 30 después", estado: "medio" },
  { clave: "muy-tarde", nombre: "31+ min después", estado: "malo" },
];

/* Cita cancelada de alguien que nunca llegó: RECEPCION le pone horaEntrada = hora de la cita. No es una llegada. */
export const noLlego = (v) => !!v.cancelado && !v.llegoCancelado;

export function desfaseCita(v) {
  if (!v.programado) return null;
  const cita = aFecha(v.horaProgramacion), llegada = aFecha(v.horaEntrada);
  if (!cita || !llegada) return null;
  let min = (llegada - cita) / 60000;
  if (min > 720) min -= 1440;
  else if (min < -720) min += 1440;
  return Math.round(min);
}

export function tramoCita(v) {
  const m = desfaseCita(v);
  if (m === null) return null;
  return m <= -31 ? "muy-temprano" : m <= -11 ? "temprano" : m <= 10 ? "en-hora" : m <= 30 ? "tarde" : "muy-tarde";
}

export function resumenCitas(lista) {
  const n = Object.fromEntries(TRAMOS.map((t) => [t.clave, 0]));
  let total = 0;
  for (const v of lista) {
    const t = tramoCita(v);
    if (t) { n[t]++; total++; }
  }
  return { total, sinCita: lista.length - total, enHora: total ? Math.round((n["en-hora"] / total) * 100) : null, tramos: TRAMOS.map((t) => ({ ...t, n: n[t.clave] })) };
}

const lugarDe = (u) => ((u || "").startsWith("Patio") ? "patio" : (u || "").startsWith("Muelle") ? "muelle" : null);

export function tiempos(v, ahora = Date.now()) {
  const eventos = v.historial?.length ? v.historial : [
    { fecha: v.horaEntrada, tipo: "entrada", ubicacion: v.destino },
    ...(v.horaSalida ? [{ fecha: v.horaSalida, tipo: "salida" }] : []),
  ];
  const h = eventos.filter((x) => aFecha(x.fecha)).sort((a, b) => aFecha(a.fecha) - aFecha(b.fecha));
  const r = { patio: 0, muelle: 0 };
  let lugar = null, desde = null;
  const cerrar = (hasta) => { if (lugar && desde !== null && hasta > desde) r[lugar] += (hasta - desde) / 60000; };
  for (const x of h) {
    const f = aFecha(x.fecha).getTime();
    if (x.tipo === "entrada") { lugar = lugarDe(x.ubicacion); desde = f; }
    else if (x.tipo === "ubicacion") { cerrar(f); lugar = lugarDe(x.ubicacion) ?? lugar; desde = f; }
    else if (x.tipo === "salida" || x.tipo === "cancelacion") { cerrar(f); lugar = null; desde = null; }
  }
  if (!v.horaSalida) cerrar(ahora);
  return { patio: Math.round(r.patio), muelle: Math.round(r.muelle) };
}

/* Regla de PepsiCo: ningún vehículo puede pasar 4 horas, ni en muelle ni en patio.
   Reemplaza las metas por tipo de vehículo y el límite de patio de RECEPCION-INLO. */
export const LIMITE_MIN = 240;

/* Se conserva el nombre: todas las cifras de "a tiempo" en muelle usan este límite. */
export const metaMuelle = () => LIMITE_MIN;

/* Antes de las 4 horas va bien; desde las 4 horas, se pasó. */
export const nivel = (min, limite = LIMITE_MIN) => (!limite ? "normal" : min >= limite ? "malo" : "bueno");

export const enMuelle = (v) => !v.horaSalida && (v.ubicacion === "Muelle" || (v.destino || "").startsWith("Muelle"));
export const enPatio = (v) => !v.horaSalida && !enMuelle(v);

export function situacion(v, config, ahora = Date.now()) {
  if (enMuelle(v)) {
    const min = tiempos(v, ahora).muelle;
    return { lugar: "Muelle", min, meta: LIMITE_MIN, nivel: nivel(min) };
  }
  const min = Math.max(0, Math.round((ahora - (aFecha(v.horaEntrada)?.getTime() ?? ahora)) / 60000));
  return { lugar: "Patio", min, meta: LIMITE_MIN, nivel: nivel(min) };
}

export function muelles(datos) {
  const total = MUELLES[datos.bodega || "J3"] || Number(datos.config?.muelles) || MUELLES.J3;
  const primero = Math.max(1, Number(datos.config?.primerMuelle) || 1);
  const lista = Array.from({ length: total }, (_, i) => String(primero + i));
  const ocupan = datos.vehiculos.filter(enMuelle);
  // Del otro canal llega solo el número; si quien mira también ve ese canal, llegan sus vehículos (delOtroCanal).
  const ajenos = (datos.delOtroCanal || []).filter(enMuelle);
  const otros = new Set([...(datos.muellesOtroCanal || []), ...ajenos.map((v) => v.numeroMuelle)].filter((n) => n !== null && n !== undefined && n !== "").map(String));
  return lista.map((n) => {
    const vehiculo = ocupan.find((v) => String(v.numeroMuelle) === n) || null;
    return { n, vehiculo, otro: otros.has(n), ajeno: (!vehiculo && ajenos.find((v) => String(v.numeroMuelle) === n)) || null };
  });
}

/* Vehículos que RECEPCION-INLO anotó en un muelle que no es de la bodega: no abren un muelle de más, se avisan aparte. */
export function fueraDeMuelles(datos) {
  const lista = new Set(muelles(datos).map((m) => m.n));
  return [...datos.vehiculos, ...(datos.delOtroCanal || [])].filter((v) => enMuelle(v) && !lista.has(String(v.numeroMuelle ?? "")));
}

/* Suma al tablero de muelles los vehículos del otro canal, cuando quien mira tiene visión de los dos. */
export const conOtroCanal = (datos, otro) => (otro && !otro.error && Array.isArray(otro.vehiculos) ? { ...datos, delOtroCanal: otro.vehiculos } : datos);

export const promedio = (lista) => (lista.length ? lista.reduce((a, b) => a + b, 0) / lista.length : null);

/* Lo cancelado no operó: no entra a ninguna cifra de desempeño (igual que RECEPCION-INLO). */
export const operativos = (lista) => lista.filter((v) => !v.cancelado);

/* promedioMinutos() de RECEPCION-INLO: solo visitas terminadas que SÍ pasaron por ahí; un cero no es "salió al instante". */
export function promedioLugar(lista, lugar) {
  const min = [];
  for (const v of lista) {
    if (!v.horaSalida) continue;
    const m = tiempos(v)[lugar];
    if (m > 0) min.push(m);
  }
  return { promedio: min.length ? Math.round(promedio(min)) : null, n: min.length };
}

/* Vehículos que salieron del muelle antes de las 4 horas. */
export function cumpleMeta(lista, config) {
  const con = lista.filter((v) => v.horaSalida);
  const en = con.filter((v) => tiempos(v).muelle < LIMITE_MIN).length;
  return { conMeta: con.length, enMeta: en, pct: con.length ? Math.round((en / con.length) * 100) : null };
}

/* El nombre vigente manda; la copia del registro es el respaldo. */
export function nombreTipologia(v, config) {
  if (!v.tipologia) return "";
  return (config?.tipologias || []).find((t) => t.id === v.tipologia)?.nombre || v.tipologiaNombre || "";
}

/* Los que entraron en el periodo: la lista trae además los activos que entraron antes. */
export function delPeriodo(datos) {
  const hora = `T${String(datos.corte).padStart(2, "0")}:00`;
  const ini = datos.desde + hora, fin = sumarDias(datos.hasta, 1) + hora;
  return datos.vehiculos.filter((v) => v.horaEntrada >= ini && v.horaEntrada < fin);
}
