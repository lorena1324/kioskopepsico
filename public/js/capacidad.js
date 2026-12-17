/* Capacidad de Maquila y 3PD. Sin pantalla: se prueba solo. Lo que no hay queda en null. */
import { aFecha, LIMITE_MIN, cumpleMeta, delPeriodo, diaOperativo, muelles, noLlego, operativos, resumenCitas, sumarDias, tiempos, tramoCita } from "./calculo.js";
import { cambio } from "./resumen.js";

export const MESES_ATRAS = 6;
const parte = (a, b) => (b ? (a / b) * 100 : null);
const suma = (l, f) => l.reduce((a, x) => a + (f(x) || 0), 0);

/* ---------- meses ---------- */
export function inicioDeMes(dia, atras = 0) {
  const [a, m] = dia.split("-").map(Number), d = new Date(Date.UTC(a, m - 1 - atras, 1));
  return d.toISOString().slice(0, 10);
}

/* Seis meses en tramos que aceptan las dos fuentes (máximo 93 días cada uno). */
export function tramosDeMeses(hasta, meses = MESES_ATRAS, paso = 3) {
  const l = [];
  for (let k = meses - 1; k >= 0; k -= paso) {
    const fin = sumarDias(inicioDeMes(hasta, k - paso), -1);
    l.push({ desde: inicioDeMes(hasta, k), hasta: k - paso < 0 || fin > hasta ? hasta : fin });
  }
  return l;
}

const listaDeMeses = (hasta, meses = MESES_ATRAS) => Array.from({ length: meses }, (_, i) => inicioDeMes(hasta, meses - 1 - i).slice(0, 7));

/* Variación contra el mes anterior POR DÍA CERRADO: un mes que apenas empieza no se compara por su total. */
function conVariacion(filas) {
  return filas.map((f, i) => ({ ...f, variacion: i ? cambio(f.porDia, filas[i - 1].porDia) : null }));
}

export function mesesMaquila(porDia, hasta, hoy = diaOperativo()) {
  return conVariacion(listaDeMeses(hasta).map((mes) => {
    const l = porDia.filter((d) => String(d.fechaOperativa).startsWith(mes)), cerrados = l.filter((d) => String(d.fechaOperativa).slice(0, 10) < hoy && d.programadoCajas > 0);
    const programado = suma(l, (d) => d.programadoCajas), realizado = suma(l, (d) => d.fabricadoCajas);
    return { mes, programado, realizado, cumplimiento: parte(realizado, programado), porDia: cerrados.length ? Math.round(suma(cerrados, (d) => d.fabricadoCajas) / cerrados.length) : null };
  }));
}

export function meses3pd(vehiculos, config, corte, hasta, hoy = diaOperativo()) {
  const dia = (t) => (aFecha(t) ? diaOperativo(aFecha(t).getTime(), corte) : "");
  const ops = operativos(vehiculos).filter((v) => v.canal === "3PD");
  return conVariacion(listaDeMeses(hasta).map((mes) => {
    const l = ops.filter((v) => dia(v.horaEntrada).startsWith(mes)), despachados = l.filter((v) => v.horaSalida);
    const cerrados = despachados.filter((v) => dia(v.horaEntrada) < hoy), dias = new Set(cerrados.map((v) => dia(v.horaEntrada))).size;
    return { mes, entradas: l.length, despachados: despachados.length, meta: cumpleMeta(l, config).pct, citas: resumenCitas(l).enHora, porDia: dias ? Math.round((cerrados.length / dias) * 10) / 10 : null };
  }));
}

/* ---------- Maquila ---------- */
/* c = { dias: [{ dia, turnos, lineas, personal }], lineasActivas } */
export function capacidadMaquila(c) {
  const dias = c.dias.map((d) => {
    const horasTurnos = suma(d.turnos, (t) => t.horas), requeridas = suma(d.lineas, (l) => l.horas), disponibles = horasTurnos * c.lineasActivas;
    return { dia: d.dia, requeridas, disponibles, ocupacion: parte(requeridas, disponibles), maximo: suma(d.lineas, (l) => l.maximo), programado: suma(d.turnos, (t) => t.programado), realizado: suma(d.turnos, (t) => t.realizado), hay: requeridas > 0 };
  });
  const conPlan = dias.filter((d) => d.hay), clave = (t) => t.nombre;
  const agrupar = (listas, crear) => { const m = new Map(); for (const x of listas) { const k = clave(x); m.set(k, crear(m.get(k), x)); } return [...m.values()]; };
  const porHoras = (d) => suma(d.turnos, (t) => t.horas);
  const conPlanOriginal = c.dias.filter((d) => suma(d.lineas, (l) => l.horas) > 0);
  const horasPorLinea = suma(conPlanOriginal, porHoras);
  return {
    dias,
    ocupacion: parte(suma(conPlan, (d) => d.requeridas), suma(conPlan, (d) => d.disponibles)),
    maximo: suma(conPlan, (d) => d.maximo), programado: suma(conPlan, (d) => d.programado), realizado: suma(conPlan, (d) => d.realizado),
    lineas: agrupar(conPlanOriginal.flatMap((d) => d.lineas), (a, x) => ({ nombre: x.nombre, horas: (a?.horas || 0) + x.horas, maximo: (a?.maximo || 0) + x.maximo, programado: (a?.programado || 0) + x.programado }))
      .map((l) => ({ ...l, ocupacion: parte(l.horas, horasPorLinea) })),
    turnos: agrupar(conPlanOriginal.flatMap((d) => d.turnos), (a, x) => ({ nombre: x.nombre, maximo: (a?.maximo || 0) + x.maximo, programado: (a?.programado || 0) + x.programado, realizado: (a?.realizado || 0) + x.realizado }))
      .map((t) => ({ ...t, cumplimiento: parte(t.realizado, t.programado) })),
    personal: (() => { const l = conPlanOriginal.map((d) => d.personal).filter((p) => p && p.requeridas); return l.length ? { requeridas: suma(l, (p) => p.requeridas), cubiertas: suma(l, (p) => p.cubiertas), cobertura: parte(suma(l, (p) => p.cubiertas), suma(l, (p) => p.requeridas)) } : null; })(),
  };
}

/* ---------- 3PD ---------- */
/* Ratos en cada muelle, del historial: [{ n, ini, fin }]. */
export function ratosEnMuelle(v, ahora = Date.now()) {
  const h = [...(v.historial || [])].filter((x) => aFecha(x.fecha)).sort((a, b) => aFecha(a.fecha) - aFecha(b.fecha)), l = [];
  let n = null, ini = null;
  const cerrar = (fin) => { if (n !== null && fin > ini) l.push({ n, ini, fin }); n = null; };
  for (const x of h) {
    const f = aFecha(x.fecha).getTime();
    if (x.tipo === "entrada" || x.tipo === "ubicacion") {
      const m = /^Muelle\s+([^\s-]+)/.exec(x.ubicacion || "");
      if (x.tipo === "ubicacion" && !m && !/^Patio/.test(x.ubicacion || "")) continue; // sitio sin reconocer: sigue donde estaba
      cerrar(f);
      if (m) { n = m[1]; ini = f; }
    } else cerrar(f);
  }
  if (!v.horaSalida) cerrar(ahora);
  return l;
}

/* Tiempo ocupado de cada muelle sobre el tiempo transcurrido. Dos vehículos a la vez en el mismo muelle no suman doble. */
export function ocupacionMuelles(datos, extra = [], ahora = Date.now()) {
  const corte = `T${String(datos.corte).padStart(2, "0")}:00`, ini = aFecha(datos.desde + corte).getTime(), fin = Math.min(ahora, aFecha(sumarDias(datos.hasta, 1) + corte).getTime());
  const total = Math.max(0, fin - ini), ratos = [...datos.vehiculos, ...extra].flatMap((v) => ratosEnMuelle(v, ahora));
  const lista = muelles(datos).map(({ n }) => {
    let ocupado = 0, hasta = -Infinity;
    for (const r of ratos.filter((x) => x.n === n).sort((a, b) => a.ini - b.ini)) {
      const a = Math.max(r.ini, ini, hasta), b = Math.min(r.fin, fin);
      if (b > a) { ocupado += b - a; hasta = b; }
    }
    return { n, minutos: Math.round(ocupado / 60000), ocupacion: parte(ocupado, total) };
  });
  return { lista, general: lista.length ? parte(suma(lista, (m) => m.minutos), (total / 60000) * lista.length) : null };
}

/* Nivel de J3 en este momento: muelles con vehículo, de cualquier canal, sobre los muelles de la bodega. */
export function ocupacionJ3(datos) {
  const lista = muelles(datos).map((m) => ({ ...m, ocupado: !!m.vehiculo || m.otro })), ocupados = lista.filter((m) => m.ocupado).length;
  return { lista, total: lista.length, ocupados, libres: lista.length - ocupados, pct: parte(ocupados, lista.length) };
}

/* Cuántos hubo adentro al mismo tiempo. En un empate, primero el que sale. */
export function picoSimultaneo(lista) {
  const ev = lista.flatMap((v) => [[aFecha(v.horaEntrada)?.getTime(), 1], ...(v.horaSalida ? [[aFecha(v.horaSalida)?.getTime(), -1]] : [])]).filter(([t]) => t).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  let n = 0, pico = 0;
  for (const [, d] of ev) { n += d; if (n > pico) pico = n; }
  return pico;
}

export function capacidad3pd(datos, extra = [], previos = []) {
  const periodo = delPeriodo({ ...datos, vehiculos: datos.vehiculos.filter((v) => v.canal === "3PD") }), lista = operativos(periodo), capacidad = Number(datos.config.capacidadDiaria) || 0;
  const porDia = [];
  for (let d = datos.desde; d <= datos.hasta; d = sumarDias(d, 1)) {
    const l = lista.filter((v) => diaOperativo(aFecha(v.horaEntrada).getTime(), datos.corte) === d);
    porDia.push({ dia: d, entradas: l.length, despachados: l.filter((v) => v.horaSalida).length });
  }
  const tipos = ["Cargue", "Descargue", "Ambos"].map((tipo) => {
    const l = lista.filter((v) => v.tipo === tipo), s = l.filter((v) => v.horaSalida && tiempos(v).muelle > 0);
    return { tipo, entradas: l.length, despachados: l.filter((v) => v.horaSalida).length, promedio: s.length ? Math.round(suma(s, (v) => tiempos(v).muelle) / s.length) : null };
  });
  return {
    lista, porDia, tipos, capacidad, j3: ocupacionJ3(datos), entradas: lista.length, despachados: lista.filter((v) => v.horaSalida).length,
    usoDiario: capacidad ? parte(lista.length / porDia.length, capacidad) : null,
    muelles: ocupacionMuelles(datos, [...extra, ...previos]), pico: picoSimultaneo([...lista, ...operativos(delPeriodo({ ...datos, vehiculos: extra }))]), meta: cumpleMeta(lista, datos.config),
    inconvenientes: inconvenientes3pd(periodo, datos),
  };
}

/* Lo que salió mal, con los vehículos que lo forman. */
export function inconvenientes3pd(periodo, datos) {
  const ops = operativos(periodo), limite = LIMITE_MIN;
  return [
    { clave: "muelle", nombre: "Pasaron 4 horas en muelle", lista: ops.filter((v) => v.horaSalida && tiempos(v).muelle >= limite) },
    { clave: "patio", nombre: "Pasaron 4 horas en patio", lista: limite ? ops.filter((v) => tiempos(v).patio >= limite) : [] },
    { clave: "tarde", nombre: "Llegaron 31 min o más después de su cita", lista: ops.filter((v) => tramoCita(v) === "muy-tarde") },
    { clave: "cancelado", nombre: "Operaciones canceladas", lista: periodo.filter((v) => v.cancelado) },
    { clave: "nollego", nombre: "De ellas, citas que no llegaron", lista: periodo.filter(noLlego) },
  ].filter((x) => x.lista.length);
}

/* Vehículos de Maquila que J3 puede atender por día (dato de operación de PepsiCo).
   RECEPCION-INLO no guarda el destino del vehículo, así que se mide por cargue y descargue;
   el detalle por destino va como referencia. */
export const PLAN_MQ = [
  { tipo: "Cargue", nombre: "Cargues", min: 10, max: 13, detalle: ["Nacionales, arrumado: 5 a 8", "Para Innova: 5 en promedio"] },
  { tipo: "Descargue", nombre: "Descargues", min: 10, max: 12, detalle: ["Paletizado Funza: 8 a 10", "Oriente: 2 en promedio"] },
];

/* Cargues y descargues de Maquila por día operativo, contra PLAN_MQ. "Ambos" cuenta en los dos.
   El día en curso va a medias: no entra al promedio si hay días cerrados. */
export function vehiculosMqPorDia(datos, hoy = diaOperativo(Date.now(), datos.corte)) {
  const hasta = datos.hasta < hoy ? datos.hasta : hoy, dias = [];
  for (let d = datos.desde; d <= hasta; d = sumarDias(d, 1)) dias.push(d);
  const lista = operativos(delPeriodo(datos)).filter((v) => v.canal === "MQ");
  const diaDe = (v) => diaOperativo(aFecha(v.horaEntrada)?.getTime() ?? 0, datos.corte);
  const porDia = dias.map((dia) => {
    const l = lista.filter((v) => diaDe(v) === dia);
    return { dia, enCurso: dia === hoy, ...Object.fromEntries(PLAN_MQ.map((p) => [p.tipo, l.filter((v) => v.tipo === p.tipo || v.tipo === "Ambos").length])) };
  });
  const cerrados = porDia.some((x) => !x.enCurso) ? porDia.filter((x) => !x.enCurso) : porDia;
  const tipos = PLAN_MQ.map((p) => {
    const n = cerrados.map((x) => x[p.tipo]);
    const promedio = n.length ? suma(n, (x) => x) / n.length : null;
    return { ...p, promedio, dentro: n.filter((x) => x >= p.min && x <= p.max).length, debajo: n.filter((x) => x < p.min).length, encima: n.filter((x) => x > p.max).length, dias: n.length,
      nivel: promedio === null ? "normal" : promedio > p.max ? "malo" : promedio < p.min ? "medio" : "bueno" };
  });
  return { porDia, tipos, dias: cerrados.length, soloHoy: !porDia.some((x) => !x.enCurso) };
}

/* Meta de PepsiCo para 3PD: días de inventario por SKU. */
export const META_DIAS_INVENTARIO = 7.8;

/* Días de inventario: saldo sobre salidas por día. El total se mide en cajas, la unidad de casi todo J3. */
export function resumenCobertura(c, meta = META_DIAS_INVENTARIO) {
  const skus = c.skus.map((s) => ({ ...s, nivel: s.cobertura === null ? "normal" : s.cobertura <= meta ? "bueno" : "malo" }))
    .sort((a, b) => (b.cobertura ?? -1) - (a.cobertura ?? -1)); // los que no salieron van al final: ya tienen su cifra aparte
  const cajas = skus.filter((s) => s.unidad === "CARTON"), porDia = suma(cajas, (s) => s.porDia);
  return {
    meta, skus, total: porDia ? suma(cajas, (s) => s.saldo) / porDia : null,
    enMeta: skus.filter((s) => s.nivel === "bueno").length, sobre: skus.filter((s) => s.nivel === "malo").length, sinSalidas: skus.filter((s) => s.nivel === "normal").length,
  };
}
