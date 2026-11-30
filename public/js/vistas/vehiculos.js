import { e, num, pct, dur, fechaHora, estado, cifra, cifras, panel, tabla, vacio, falla } from "../ui.js";
import { columnas, barras, reparto } from "../graficas.js";
import { juntar } from "./maquila.js";
import { aFecha, delPeriodo, desfaseCita, enMuelle, enPatio, metaMuelle, muelles, noLlego, promedio, resumenCitas, situacion, tiempos, tramoCita, TRAMOS } from "../calculo.js";

const TEXTO_NIVEL = { normal: "Sin meta", bueno: "En tiempo", medio: "Pasó la meta", malo: "Dobló la meta" };
const solo3pd = (l) => l.filter((v) => v.canal === "3PD");

export function situacionTexto(v) {
  if (v.cancelado) return estado("malo", "Cancelado");
  if (v.horaSalida) return estado("bueno", "Salió");
  return estado("normal", enMuelle(v) ? `En muelle ${v.numeroMuelle || ""}`.trim() : "En patio");
}

/* ---------- Tablero de muelles ---------- */
export function tableroMuelles(d, canal) {
  return `<ol class="muelles">${muelles(d).map(({ n, vehiculo: v, otro }) => {
    if (v) {
      const s = situacion(v, d.config);
      const av = Math.max(0, Math.min(100, Number(v.avance) || 0));
      return `<li class="ocupado ${s.nivel}"><b class="n">${e(n)}</b><strong>${e(v.placa)}</strong><span>${e([v.avanceTipo || v.tipo, v.tipologiaNombre].filter(Boolean).join(", "))}</span>
        <div class="avance" style="--p:${av}%"><i></i></div><span>${av} % de avance</span>${estado(s.nivel, `${dur(s.min)}${s.meta ? ` de ${dur(s.meta)}` : ""}`)}${v.sinCabezote ? "<small>Sin cabezote</small>" : ""}${v.canal === "Otro" ? "<small>Sin canal</small>" : ""}</li>`;
    }
    return otro ? `<li class="otro"><b class="n">${e(n)}</b><strong>Ocupado</strong><span>${canal === "mq" ? "Otro canal" : "Vehículo de Maquila"}</span></li>` : `<li class="libre"><b class="n">${e(n)}</b><strong>Libre</strong></li>`;
  }).join("")}</ol>`;
}

const tablaPatio = (d, lista) => tabla([
  { t: "Placa", v: (v) => `<b>${e(v.placa)}</b>` }, { t: "Operación", v: (v) => e(v.tipo) }, { t: "Vehículo", v: (v) => e(v.tipologiaNombre || "Sin tipología") },
  { t: "Cita", v: (v) => e(v.programado ? fechaHora(v.horaProgramacion) : "Sin cita") },
  { t: "Espera", v: (v) => { const s = situacion(v, d.config); return estado(s.nivel, dur(s.min)); } },
], [...lista].sort((a, b) => situacion(b, d.config).min - situacion(a, d.config).min), "No hay vehículos esperando en patio.");

const muellesVista = {
  sinPeriodo: true,
  cargar: (api, r) => juntar({ d: api.vehiculos("3pd", r) }),
  pintar({ d }) {
    if (d.error) return falla(d.error);
    const lista = muelles(d), patio = d.vehiculos.filter(enPatio), activos = d.vehiculos.filter((v) => !v.horaSalida);
    const alertas = activos.filter((v) => ["medio", "malo"].includes(situacion(v, d.config).nivel)).length;
    return `<div class="rejilla"><section class="panel ancho">${cifras(
      cifra("En muelle", num(activos.filter(enMuelle).length)), cifra("En patio", num(patio.length)),
      cifra("Muelles libres", `${lista.filter((m) => !m.vehiculo && !m.otro).length} de ${lista.length}`), cifra("Pasaron su meta", num(alertas), "en muelle o en patio"))}</section>
      ${panel("Muelles", tableroMuelles(d, "3pd"), { clase: "ancho" })}${panel("En patio", tablaPatio(d, patio), { clase: "ancho", nota: `Límite de espera: ${dur(Number(d.config.limitePatio) || 0)}.` })}</div>`;
  },
};

/* ---------- Listados (3PD y canal MQ) ---------- */
function columnasDe(d) {
  return [
    { t: "Placa", v: (v) => `<b>${e(v.placa)}</b>`, x: (v) => v.placa },
    { t: "Canal", v: (v) => e(v.canal === "Otro" ? "Sin canal" : v.canal), x: (v) => v.canal },
    { t: "Operación", v: (v) => `${e(v.tipo)}<small>${e(v.modalidad || "")}</small>`, x: (v) => v.tipo },
    { t: "Vehículo", v: (v) => e(v.tipologiaNombre || "Sin tipología"), x: (v) => v.tipologiaNombre || "" },
    { t: "Cita", v: (v) => e(v.programado ? fechaHora(v.horaProgramacion) : "Sin cita"), x: (v) => (v.programado ? v.horaProgramacion : "") },
    { t: "Entrada", v: (v) => e(noLlego(v) ? "No llegó" : fechaHora(v.horaEntrada)), x: (v) => (noLlego(v) ? "" : v.horaEntrada) },
    { t: "Salida", v: (v) => e(noLlego(v) ? "" : fechaHora(v.horaSalida)), x: (v) => (noLlego(v) ? "" : v.horaSalida || "") },
    { t: "Patio", c: "n", v: (v) => dur(tiempos(v).patio), x: (v) => tiempos(v).patio },
    { t: "Muelle", c: "n", v: (v) => { const m = tiempos(v).muelle, meta = metaMuelle(v, d.config); return `${dur(m)}${meta && m > meta ? "<small>sobre la meta</small>" : ""}`; }, x: (v) => tiempos(v).muelle },
    { t: "Estado", v: situacionTexto, x: (v) => (v.cancelado ? "Cancelado" : v.horaSalida ? "Salió" : enMuelle(v) ? "En muelle" : "En patio") },
  ];
}

function filtrar(d, f, canalInicial) {
  const canal = f.canal ?? canalInicial;
  return d.vehiculos.filter((v) => (!canal || v.canal === canal) && (!f.texto || String(v.placa || "").toLowerCase().includes(f.texto.toLowerCase())) &&
    (!f.estado || (f.estado === "dentro" ? !v.horaSalida : f.estado === "salio" ? v.horaSalida && !v.cancelado : v.cancelado)));
}

function listado(segmento, titulo, canalInicial) {
  return {
    cargar: (api, r) => juntar({ d: api.vehiculos(segmento, r) }),
    pintar({ d }, { filtros: f }) {
      if (d.error) return falla(d.error);
      const base = segmento === "3pd" ? solo3pd(d.vehiculos) : d.vehiculos;
      const entraron = delPeriodo({ ...d, vehiculos: base }), otros = d.vehiculos.filter((v) => v.canal === "Otro").length;
      const opcion = (v, t, actual) => `<option value="${v}" ${actual === v ? "selected" : ""}>${t}</option>`;
      const canal = f.canal ?? canalInicial;
      return `<div class="rejilla"><section class="panel ancho">${cifras(
        cifra("Llegaron", num(entraron.filter((v) => !noLlego(v)).length)), cifra("Adentro ahora", num(base.filter((v) => !v.horaSalida).length)),
        cifra("Cargues", num(entraron.filter((v) => v.tipo === "Cargue" && !v.cancelado).length)), cifra("Descargues", num(entraron.filter((v) => v.tipo === "Descargue" && !v.cancelado).length)),
        cifra("Cargue y descargue", num(entraron.filter((v) => v.tipo === "Ambos" && !v.cancelado).length)), cifra("Cancelados", num(entraron.filter((v) => v.cancelado).length)))}</section>
      ${segmento === "mq" ? panel("Muelles con vehículos de Maquila", tableroMuelles(d, "mq"), { clase: "ancho" }) : ""}
      ${panel(titulo, `<div class="filtros"><input type="search" data-filtro="texto" value="${e(f.texto || "")}" placeholder="Buscar placa" aria-label="Buscar placa">
        <select data-filtro="estado" aria-label="Estado">${opcion("", "Todos", f.estado || "")}${opcion("dentro", "Adentro ahora", f.estado)}${opcion("salio", "Ya salieron", f.estado)}${opcion("cancelado", "Cancelados", f.estado)}</select>
        ${segmento === "3pd" ? `<select data-filtro="canal" aria-label="Canal">${opcion("3PD", "Canal 3PD", canal)}${opcion("Otro", "Sin canal", canal)}${opcion("", "3PD y sin canal", canal)}</select>` : ""}
        <button type="button" data-descargar>Descargar Excel</button></div>` + tabla(columnasDe(d), filtrar(d, f, canalInicial), "No hay vehículos con ese filtro en el periodo."),
        { clase: "ancho", nota: segmento === "3pd" && otros ? `${num(otros)} ${otros === 1 ? "vehículo quedó" : "vehículos quedaron"} sin canal en recepción y no ${otros === 1 ? "cuenta" : "cuentan"} en las cifras.` : "" })}</div>`;
    },
    descarga: ({ d }, { filtros }) => (d.error ? null : { nombre: `${segmento}-vehiculos`, columnas: columnasDe(d), filas: filtrar(d, filtros, canalInicial) }),
  };
}

/* ---------- Citas y tiempos ---------- */
const citas = {
  cargar: (api, r) => juntar({ d: api.vehiculos("3pd", r) }),
  pintar({ d }) {
    if (d.error) return falla(d.error);
    const lista = solo3pd(delPeriodo(d)).filter((v) => !noLlego(v));
    const r = resumenCitas(lista), salieron = lista.filter((v) => v.horaSalida && !v.cancelado);
    const patio = promedio(salieron.map((v) => tiempos(v).patio)), muelle = promedio(salieron.map((v) => tiempos(v).muelle));
    const conMeta = salieron.filter((v) => metaMuelle(v, d.config));
    const cumplen = conMeta.filter((v) => tiempos(v).muelle <= metaMuelle(v, d.config)).length;
    const horas = Array.from({ length: 24 }, (_, i) => (i + d.corte) % 24);
    const deHora = (v) => (aFecha(v.horaEntrada) ? new Date(aFecha(v.horaEntrada).getTime() - 5 * 3_600_000).getUTCHours() : -1);
    const tipos = Object.entries(Object.groupBy ? Object.groupBy(salieron, (v) => v.tipologiaNombre || "Sin tipología") : salieron.reduce((a, v) => ((a[v.tipologiaNombre || "Sin tipología"] ??= []).push(v), a), {}))
      .map(([nombre, l]) => ({ nombre, v: promedio(l.map((x) => tiempos(x).muelle)), nota: `${l.length} ${l.length === 1 ? "vehículo" : "vehículos"}` })).sort((a, b) => b.v - a.v);
    const tarde = lista.filter((v) => ["tarde", "muy-tarde"].includes(tramoCita(v))).sort((a, b) => desfaseCita(b) - desfaseCita(a)).slice(0, 12);
    return `<div class="rejilla">
      <section class="panel protagonista"><header><h2>Llegaron a la hora de su cita</h2></header><div class="grande">${e(pct(r.enHora))}</div><p class="pie">${num(r.total)} vehículos con cita. ${num(r.sinCita)} llegaron sin cita y no cuentan.</p></section>
      <section class="panel">${cifras(cifra("Promedio en patio", dur(patio)), cifra("Promedio en muelle", dur(muelle)), cifra("Cumplen su meta de muelle", conMeta.length ? pct((cumplen / conMeta.length) * 100) : "Sin dato", conMeta.length ? `de ${conMeta.length} con meta` : "no hay metas configuradas"))}</section>
      ${panel("Puntualidad contra la cita", r.total ? reparto(r.tramos) : vacio("No hay vehículos con cita en el periodo."))}
      ${panel("Minutos en muelle por tipo de vehículo", tipos.length ? barras(tipos, { formato: dur }) : vacio("Todavía no ha salido ningún vehículo en el periodo."))}
      ${panel("Llegadas por hora", lista.length ? columnas(horas.map((h) => { const n = lista.filter((v) => deHora(v) === h).length; return { x: `${String(h).padStart(2, "0")}:00`, v: n, tip: `${String(h).padStart(2, "0")}:00: ${n} ${n === 1 ? "llegada" : "llegadas"}` }; }), { aria: "Llegadas por hora" }) : vacio("No hay llegadas en el periodo."), { clase: "ancho" })}
      ${panel("Más tarde que su cita", tabla([{ t: "Placa", v: (v) => `<b>${e(v.placa)}</b>` }, { t: "Cita", v: (v) => e(fechaHora(v.horaProgramacion)) }, { t: "Llegada", v: (v) => e(fechaHora(v.horaEntrada)) },
        { t: "Desfase", v: (v) => estado(TRAMOS.find((t) => t.clave === tramoCita(v)).estado, `${dur(desfaseCita(v))} tarde`) }], tarde, "Nadie llegó tarde a su cita en el periodo."), { clase: "ancho" })}</div>`;
  },
};

export const vistasVehiculos = {
  "3pd.muelles": muellesVista,
  "3pd.vehiculos": listado("3pd", "Vehículos de 3PD", "3PD"),
  "3pd.tiempos": citas,
  "mq.vehiculos": listado("mq", "Vehículos del canal Maquila", ""),
};
