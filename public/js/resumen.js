/* Indicadores del panorama. Sin pantalla: se prueban solos. Nada se inventa: lo que no hay queda en null. */
import { aFecha, cumpleMeta, delPeriodo, diaOperativo, enMuelle, enPatio, operativos, promedioLugar, situacion, sumarDias } from "./calculo.js";
import { dec, dur, num, pct } from "./ui.js";

const hay = (x) => x && !x.error;

export const diasDe = (r) => Math.round((Date.parse(r.hasta) - Date.parse(r.desde)) / 86_400_000) + 1;
export function rangoPrevio(r) {
  const n = diasDe(r);
  return { desde: sumarDias(r.desde, -n), hasta: sumarDias(r.hasta, -n) };
}

/* Del periodo anterior solo lo que ya había pasado a esta misma hora: si no, "hoy" siempre perdería contra ayer completo. */
export function hastaLaMismaHora(lista, r, ahora = Date.now()) {
  if (r.hasta !== diaOperativo(ahora)) return lista;
  const corte = ahora - diasDe(r) * 86_400_000;
  return lista.filter((v) => aFecha(v.horaEntrada) <= corte).map((v) => (v.horaSalida && aFecha(v.horaSalida) > corte ? { ...v, horaSalida: null } : v));
}

export function cambio(actual, previo) {
  if (actual === null || actual === undefined || !previo) return null;
  return Math.round(((actual - previo) / previo) * 100);
}

const soloCanal = (d, canal) => (canal === "3PD" ? d.vehiculos.filter((v) => v.canal === "3PD") : d.vehiculos);

/* Cifras de un grupo de vehículos, con el periodo anterior si se pudo leer. */
export function vehiculosDe(d, previo, canal, r) {
  if (!hay(d)) return null;
  const todos = soloCanal(d, canal), periodo = delPeriodo({ ...d, vehiculos: todos }), lista = operativos(periodo);
  const antes = hay(previo) ? hastaLaMismaHora(operativos(delPeriodo({ ...previo, vehiculos: soloCanal(previo, canal) })), r) : null;
  const salidas = lista.filter((v) => v.horaSalida).length;
  return {
    lista, todos, entradas: lista.length, salidas, cancelados: periodo.length - lista.length,
    muelle: todos.filter(enMuelle).length, patio: todos.filter(enPatio).length,
    meta: cumpleMeta(lista, d.config),
    antes, cambioEntradas: antes && cambio(lista.length, antes.length), cambioSalidas: antes && cambio(salidas, antes.filter((v) => v.horaSalida).length),
  };
}

/* Hoy el día va a medias: se juzga contra la meta acumulada a la última hora, no contra el día entero. */
export function estadoMaquila(c, h, r) {
  if (!hay(c) || !c.mfr.programadoCajas) return null;
  if (r.desde === r.hasta && r.hasta === diaOperativo()) {
    const z = hay(h) ? h.cierre : null;
    if (!z || z.estado === "SIN_DATO") return null;
    return { nivel: z.estado === "CUMPLE" ? "bueno" : "medio", texto: z.estado === "CUMPLE" ? "Va en la meta" : "Va atrasada", detalle: `${num(z.realCajas)} de ${num(z.objetivoCajas)} cajas hasta la última hora` };
  }
  const n = { VERDE: "bueno", AMARILLO: "medio", ROJO: "malo" }[c.mfr.semaforo];
  return n ? { nivel: n, texto: { bueno: "En meta", medio: "Cerca de la meta", malo: "Bajo la meta" }[n], detalle: `${num(c.mfr.fabricadoCajas)} de ${num(c.mfr.programadoCajas)} cajas` } : null;
}

export const GRAVEDAD = { alta: 0, media: 1, baja: 2 };

export function novedades(d, r) {
  const l = [];
  const pon = (grupo, gravedad, titulo, detalle, seccion) => l.push({ grupo, gravedad, titulo, detalle, seccion });
  const em = estadoMaquila(d.c, d.h, r);
  if (em && em.nivel !== "bueno") pon("mq", em.nivel === "malo" ? "alta" : "media", `Producción: ${em.texto.toLowerCase()}`, em.detalle, "mq.cumplimiento");
  if (hay(d.a) && d.a.total.excede) pon("mq", "alta", "Averías sobre el máximo", `${pct(d.a.total.porcentaje)}, máximo ${pct(d.a.maximoPorcentaje)}`, "mq.averias");
  if (hay(d.r)) {
    const n = d.r.porEstado.RECHAZADA || 0, m = d.r.porEstado.EN_RECTIFICACION || 0;
    if (n) pon("mq", "media", n === 1 ? "1 remisión rechazada" : `${n} remisiones rechazadas`, "El OPA no las aceptó", "mq.remisiones");
    if (m) pon("mq", "baja", m === 1 ? "1 remisión en rectificación" : `${m} remisiones en rectificación`, "En corrección", "mq.remisiones");
  }
  if (hay(d.i)) {
    for (const a of d.i.alertas.filter((x) => x.gravedad === "CRITICA")) pon("mq", "alta", "Material que no alcanza", `${a.descripcion}${a.falta ? `: faltan ${dec(a.falta)} ${a.unidad || ""}` : ""}`.trim(), "mq.inventario");
    const n = d.i.existencias.filter((m) => m.agotado).length;
    if (n) pon("mq", "baja", n === 1 ? "1 material agotado" : `${num(n)} materiales agotados`, "Sin existencia en bodega", "mq.inventario");
  }
  for (const [x, grupo, seccion] of [[d.v, "3pd", "3pd.muelles"], [d.vm, "mq", "mq.vehiculos"]]) {
    if (!hay(x)) continue;
    for (const v of x.vehiculos.filter((z) => !z.horaSalida)) {
      const s = situacion(v, x.config);
      if (s.nivel !== "medio" && s.nivel !== "malo") continue;
      pon(grupo, s.nivel === "malo" ? "alta" : "media", `${v.placa} lleva más de 4 horas en ${s.lugar.toLowerCase()}${s.lugar === "Muelle" && v.numeroMuelle ? ` ${v.numeroMuelle}` : ""}`, `Lleva ${dur(s.min)}, el máximo es 4 h`, seccion);
    }
  }
  return l.sort((a, b) => GRAVEDAD[a.gravedad] - GRAVEDAD[b.gravedad]);
}

/* Promedio simple de lo que se pueda medir: producción de Maquila y 3PD atendidos en menos de 4 horas. */
export function cumplimientoGeneral(d, v3) {
  const partes = [];
  if (hay(d.c) && d.c.mfr.cumplimiento !== null) partes.push({ nombre: "Maquila", detalle: "Cajas fabricadas contra lo programado", valor: d.c.mfr.cumplimiento, seccion: "mq.cumplimiento" });
  if (v3 && v3.meta.pct !== null) partes.push({ nombre: "3PD", detalle: "Vehículos que salieron del muelle en menos de 4 horas", valor: v3.meta.pct, seccion: "3pd.tiempos" });
  return { valor: partes.length ? partes.reduce((a, p) => a + p.valor, 0) / partes.length : null, partes };
}

/* Un punto por día: Maquila = cumplimiento del día; 3PD = atendidos en menos de 4 horas, de los que entraron ese día. */
export function evolucion(c, v, r) {
  const porDia = new Map();
  for (let d = r.desde; d <= r.hasta; d = sumarDias(d, 1)) porDia.set(d, { dia: d, mq: null, tpd: null, lista: [] });
  if (hay(c)) for (const x of c.porDia) { const p = porDia.get(String(x.fechaOperativa).slice(0, 10)); if (p && x.programadoCajas) p.mq = x.cumplimiento; }
  if (hay(v)) {
    for (const x of operativos(v.vehiculos)) if (x.canal === "3PD" && x.horaEntrada) porDia.get(diaOperativo(aFecha(x.horaEntrada).getTime(), v.corte))?.lista.push(x);
    for (const p of porDia.values()) p.tpd = cumpleMeta(p.lista, v.config).pct;
  }
  return [...porDia.values()].map(({ dia, mq, tpd }) => ({ dia, mq, tpd }));
}

/* Tiempo en patio de todos los vehículos que el usuario puede ver. */
export function patioGeneral(grupos) {
  const g = grupos.filter(Boolean);
  if (!g.length) return null;
  const a = promedioLugar(g.flatMap((x) => x.lista), "patio");
  const antes = g.every((x) => x.antes) ? promedioLugar(g.flatMap((x) => x.antes), "patio").promedio : null;
  return { ...a, diferencia: a.promedio !== null && antes !== null ? a.promedio - antes : null };
}
