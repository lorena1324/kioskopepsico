import { e, num, pct, dur, fechaHora, estado, cifra, cifraFiltro, cifras, panel, tabla, vacio, falla } from "../ui.js";
import { columnas, barras, reparto } from "../graficas.js";
import { juntar } from "./maquila.js";
import { ocupacionJ3 } from "../capacidad.js";
import { aFecha, conOtroCanal, cumpleMeta, fueraDeMuelles, delPeriodo, desfaseCita, diaOperativo, enMuelle, enPatio, metaMuelle, muelles, noLlego, nombreTipologia, operativos, promedio, promedioLugar, resumenCitas, situacion, tiempos, tramoCita, TRAMOS } from "../calculo.js";

const TEXTO_NIVEL = { normal: "Sin dato", bueno: "Menos de 4 h", medio: "4 h o más", malo: "4 h o más" };
const solo3pd = (l) => l.filter((v) => v.canal === "3PD");

export function situacionTexto(v) {
  if (v.cancelado) return estado("malo", "Cancelado");
  if (v.horaSalida) return estado("bueno", "Salió");
  return estado("normal", enMuelle(v) ? `En muelle ${v.numeroMuelle || ""}`.trim() : "En patio");
}

/* ---------- Tablero de muelles ---------- */
export function tableroMuelles(d, canal) {
  return `<ol class="muelles">${muelles(d).map(({ n, vehiculo: v, otro, ajeno: a }) => {
    if (v) {
      const s = situacion(v, d.config);
      const av = Math.max(0, Math.min(100, Number(v.avance) || 0));
      return `<li class="ocupado ${s.nivel}" tabindex="0" role="button" data-dialogo="muelle:${e(n)}"><b class="n">${e(n)}</b><strong>${e(v.placa)}</strong><span>${e([canal === "bodega" ? canalDe(v, canal) : "", v.avanceTipo || v.tipo, nombreTipologia(v, d.config)].filter(Boolean).join(", "))}</span>
        <div class="avance" style="--p:${av}%"><i></i></div><span>${av} % de avance</span>${estado(s.nivel, dur(s.min))}${v.sinCabezote ? "<small>Sin cabezote</small>" : ""}${v.canal === "Otro" && canal !== "bodega" ? "<small>Sin canal</small>" : ""}</li>`;
    }
    if (a) {
      const s = situacion(a, d.config);
      return `<li class="ocupado otro" tabindex="0" role="button" data-dialogo="muelle:${e(n)}"><b class="n">${e(n)}</b><strong>${e(a.placa)}</strong><span>${e([canalDe(a, canal), a.avanceTipo || a.tipo].filter(Boolean).join(", "))}</span>${estado(s.nivel, dur(s.min))}</li>`;
    }
    return otro ? `<li class="otro"><b class="n">${e(n)}</b><strong>Ocupado</strong><span>${canal === "mq" ? "Otro canal" : "Vehículo de Maquila"}</span></li>` : `<li class="libre"><b class="n">${e(n)}</b><strong>Libre</strong></li>`;
  }).join("")}</ol>${avisoFuera(d, canal)}`;
}

/* Un vehículo anotado en un muelle que no es de la bodega: se dice para que lo corrijan en RECEPCION-INLO. */
function avisoFuera(d, canal) {
  const l = fueraDeMuelles(d), bodega = d.bodega || "J3";
  if (!l.length) return "";
  return `<ul class="fuera">${l.map((v) => `<li>${estado("medio", `${v.placa}${canal === "bodega" || v.canal === "MQ" ? ` (${canalDe(v, canal === "bodega" ? "bodega" : "3pd")})` : ""} está anotado en el muelle ${v.numeroMuelle || "sin número"}, que no es de ${bodega}.`)} <small>Corregir el muelle en RECEPCION-INLO.</small></li>`).join("")}</ul>`;
}

/* Lo que se ve al tocar un muelle, aquí y en el panorama. */
export function detalleMuelle(datos, n, canal) {
  const m = muelles(datos).find((y) => y.n === n);
  if (!m?.vehiculo && !m?.ajeno) return { titulo: `Muelle ${n}`, nota: "", cuerpo: vacio(m?.otro ? (canal === "mq" ? "Ocupado por un vehículo del otro canal." : "Ocupado por un vehículo de Maquila.") : "Está libre.") };
  const v = m.vehiculo || m.ajeno, s = situacion(v, datos.config), t = tiempos(v), dato = (a, b) => `<div><dt>${e(a)}</dt><dd>${b}</dd></div>`;
  return { titulo: `Muelle ${n}: ${v.placa}`, nota: "", cuerpo: `<dl class="ficha-vehiculo">${dato("Canal", e(canalDe(v, canal)))}${dato("Operación", e(v.avanceTipo || v.tipo))}${dato("Vehículo", e(nombreTipologia(v, datos.config) || "Sin tipología"))}${dato("Avance", `${num(Math.max(0, Math.min(100, Number(v.avance) || 0)))} %`)}${dato("Entrada", e(fechaHora(v.horaEntrada)))}${dato("Cita", e(v.programado ? fechaHora(v.horaProgramacion) : "Sin cita"))}${dato("En patio", dur(t.patio))}${dato("En muelle", dur(t.muelle))}${dato("Máximo permitido", "4 h")}${dato("Estado", estado(s.nivel, TEXTO_NIVEL[s.nivel]))}</dl>` };
}

/* Canal que se muestra: en el tablero de 3PD lo ajeno es Maquila, y al revés. En Bodegas, el canal tal como lo anotó RECEPCION-INLO. */
export const canalDe = (v, canal) => (v.canal === "MQ" ? "Maquila" : v.canal === "3PD" ? "3PD"
  : canal === "bodega" ? String(v.canalTexto || "").trim() || "Sin canal" : canal === "mq" ? "3PD" : "Maquila");

/* Nivel de J3 muelle por muelle. Del otro canal se ve la placa solo si quien mira también tiene visión de ese canal. */
export function dialogoJ3(datos) {
  const j = ocupacionJ3(datos), patio = solo3pd(datos.vehiculos).filter(enPatio).length;
  return { titulo: `Ocupación de J3: ${pct(Math.round(j.pct))}`, nota: `${num(j.ocupados)} de ${num(j.total)} muelles con vehículo en este momento, ${num(j.libres)} libres y ${num(patio)} de 3PD esperando en patio.`, cuerpo: tabla([
    { t: "Muelle", v: (m) => `<b>${e(m.n)}</b>` }, { t: "Estado", v: (m) => estado(m.ocupado ? "normal" : "bueno", m.ocupado ? "Ocupado" : "Libre") },
    { t: "Vehículo", v: (m) => { const v = m.vehiculo || m.ajeno; return v ? `${e(v.placa)}<small>${e([m.ajeno ? "Maquila" : "", v.avanceTipo || v.tipo].filter(Boolean).join(", "))}</small>` : m.otro ? "Maquila" : ""; } },
    { t: "Lleva", c: "n", v: (m) => { const v = m.vehiculo || m.ajeno; if (!v) return ""; const s = situacion(v, datos.config); return estado(s.nivel, dur(s.min)); } }], j.lista, "") };
}

const tablaPatio = (d, lista) => tabla([
  { t: "Placa", v: (v) => `<b>${e(v.placa)}</b>` }, { t: "Operación", v: (v) => e(v.tipo) }, { t: "Vehículo", v: (v) => e(nombreTipologia(v, d.config) || "Sin tipología") },
  { t: "Cita", v: (v) => e(v.programado ? fechaHora(v.horaProgramacion) : "Sin cita") },
  { t: "Espera", v: (v) => { const s = situacion(v, d.config); return estado(s.nivel, dur(s.min)); } },
], [...lista].sort((a, b) => situacion(b, d.config).min - situacion(a, d.config).min), "No hay vehículos esperando en patio.");

const muellesVista = {
  sinPeriodo: true,
  dialogo: (clave, { d, o }) => (d.error ? null : detalleMuelle(conOtroCanal(d, o), clave.slice(7), "3pd")),
  cargar: (api, r, { perfil }) => juntar({ d: api.vehiculos("3pd", r), ...(perfil.secciones.includes("mq.vehiculos") ? { o: api.vehiculos("mq", r) } : {}) }),
  pintar({ d, o }) {
    if (d.error) return falla(d.error);
    const t = conOtroCanal(d, o), lista = muelles(t), patio = d.vehiculos.filter(enPatio), activos = d.vehiculos.filter((v) => !v.horaSalida);
    const alertas = activos.filter((v) => ["medio", "malo"].includes(situacion(v, d.config).nivel)).length;
    return `<div class="rejilla"><section class="panel ancho">${cifras(
      cifra("Ocupación de J3", pct(Math.round(ocupacionJ3(d).pct)), "muelles con vehículo"), cifra("En muelle", num(activos.filter(enMuelle).length)), cifra("En patio", num(patio.length)),
      cifra("Muelles libres", `${lista.filter((m) => !m.vehiculo && !m.otro).length} de ${lista.length}`), cifra("Llevan 4 h o más", num(alertas), "en muelle o en patio"))}</section>
      ${panel("Muelles", tableroMuelles(t, "3pd"), { clase: "ancho" })}${panel("En patio", tablaPatio(d, patio), { clase: "ancho", nota: "Máximo 4 horas en patio." })}</div>`;
  },
};

/* ---------- Listados (3PD y canal MQ) ---------- */
function columnasDe(d) {
  return [
    { t: "Placa", v: (v) => `<b>${e(v.placa)}</b>`, x: (v) => v.placa },
    { t: "Canal", v: (v) => e(v.canal === "Otro" ? "Sin canal" : v.canal), x: (v) => v.canal },
    { t: "Operación", v: (v) => `${e(v.tipo)}<small>${e(v.modalidad || "")}</small>`, x: (v) => v.tipo },
    { t: "Vehículo", v: (v) => e(nombreTipologia(v, d.config) || "Sin tipología"), x: (v) => nombreTipologia(v, d.config) },
    { t: "Cita", v: (v) => e(v.programado ? fechaHora(v.horaProgramacion) : "Sin cita"), x: (v) => (v.programado ? v.horaProgramacion : "") },
    { t: "Entrada", v: (v) => e(noLlego(v) ? "No llegó" : fechaHora(v.horaEntrada)), x: (v) => (noLlego(v) ? "" : v.horaEntrada) },
    { t: "Salida", v: (v) => e(noLlego(v) ? "" : fechaHora(v.horaSalida)), x: (v) => (noLlego(v) ? "" : v.horaSalida || "") },
    { t: "Patio", c: "n", v: (v) => dur(tiempos(v).patio), x: (v) => tiempos(v).patio },
    { t: "Muelle", c: "n", v: (v) => { const m = tiempos(v).muelle, meta = metaMuelle(v, d.config); return `${dur(m)}${meta && m >= meta ? "<small>4 h o más</small>" : ""}`; }, x: (v) => tiempos(v).muelle },
    { t: "Estado", v: situacionTexto, x: (v) => (v.cancelado ? "Cancelado" : v.horaSalida ? "Salió" : enMuelle(v) ? "En muelle" : "En patio") },
  ];
}

/* La lectura trae siempre los que están adentro ahora: en un periodo ya cerrado solo salen si se piden. */
function filtrar(d, f, canalInicial) {
  const canal = f.canal ?? canalInicial, suyos = new Set(delPeriodo(d)), vigente = d.hasta >= diaOperativo(Date.now(), d.corte);
  return d.vehiculos.filter((v) => (suyos.has(v) || (!v.horaSalida && (vigente || f.estado === "dentro"))) && (!canal || v.canal === canal) && (!f.texto || String(v.placa || "").toLowerCase().includes(f.texto.toLowerCase())) &&
    (!f.estado || (f.estado === "dentro" ? !v.horaSalida : f.estado === "salio" ? v.horaSalida && !v.cancelado : v.cancelado)));
}

function listado(segmento, titulo, canalInicial) {
  return {
    dialogo: (clave, { d, o }) => (d.error ? null : detalleMuelle(conOtroCanal(d, o), clave.slice(7), segmento)),
    cargar: (api, r, { perfil }) => {
      const otro = segmento === "mq" ? "3pd" : "mq";
      return juntar({ d: api.vehiculos(segmento, r), ...(segmento === "mq" && perfil.secciones.includes(`${otro}.vehiculos`) ? { o: api.vehiculos(otro, r) } : {}) });
    },
    pintar({ d, o }, { filtros: f }) {
      if (d.error) return falla(d.error);
      const base = segmento === "3pd" ? solo3pd(d.vehiculos) : d.vehiculos;
      const entraron = delPeriodo({ ...d, vehiculos: base }), otros = d.vehiculos.filter((v) => v.canal === "Otro").length;
      const opcion = (v, t, actual) => `<option value="${v}" ${actual === v ? "selected" : ""}>${t}</option>`;
      const canal = f.canal ?? canalInicial;
      return `<div class="rejilla"><section class="panel ancho">${cifras(
        cifra("Entradas", num(operativos(entraron).length)), cifraFiltro("Salidas", num(operativos(entraron).filter((v) => v.horaSalida).length), "estado=salio", f.estado === "salio"), cifraFiltro("Adentro ahora", num(base.filter((v) => !v.horaSalida).length), "estado=dentro", f.estado === "dentro"),
        cifra("Cargues", num(entraron.filter((v) => v.tipo === "Cargue" && !v.cancelado).length)), cifra("Descargues", num(entraron.filter((v) => v.tipo === "Descargue" && !v.cancelado).length)),
        cifra("Cargue y descargue", num(entraron.filter((v) => v.tipo === "Ambos" && !v.cancelado).length)), cifraFiltro("Cancelados", num(entraron.filter((v) => v.cancelado).length), "estado=cancelado", f.estado === "cancelado"))}</section>
      ${segmento === "mq" ? panel("Muelles con vehículos de Maquila", tableroMuelles(conOtroCanal(d, o), "mq"), { clase: "ancho" }) : ""}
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
    const lista = operativos(solo3pd(delPeriodo(d)));
    const r = resumenCitas(lista), salieron = lista.filter((v) => v.horaSalida);
    const patio = promedioLugar(lista, "patio"), muelle = promedioLugar(lista, "muelle"), meta = cumpleMeta(lista, d.config);
    const horas = Array.from({ length: 24 }, (_, i) => (i + d.corte) % 24);
    const deHora = (v) => (aFecha(v.horaEntrada) ? new Date(aFecha(v.horaEntrada).getTime() - 5 * 3_600_000).getUTCHours() : -1);
    const tipos = Object.entries(salieron.reduce((a, v) => ((a[nombreTipologia(v, d.config) || "Sin tipología"] ??= []).push(v), a), {}))
      .map(([nombre, l]) => ({ nombre, v: promedio(l.map((x) => tiempos(x).muelle)), nota: `${l.length} ${l.length === 1 ? "vehículo" : "vehículos"}` })).sort((a, b) => b.v - a.v);
    const tarde = lista.filter((v) => ["tarde", "muy-tarde"].includes(tramoCita(v))).sort((a, b) => desfaseCita(b) - desfaseCita(a)).slice(0, 12);
    return `<div class="rejilla">
      <section class="panel protagonista"><header><h2>Llegaron a la hora de su cita</h2></header><div class="grande">${e(pct(r.enHora))}</div><p class="pie">${num(r.total)} vehículos con cita. ${num(r.sinCita)} entraron sin cita y no cuentan.</p></section>
      <section class="panel">${cifras(cifra("Promedio en patio", dur(patio.promedio), `${num(patio.n)} que pasaron por patio`), cifra("Promedio en muelle", dur(muelle.promedio), `${num(muelle.n)} que pasaron por muelle`), cifra("Cumplen su meta de muelle", pct(meta.pct), meta.conMeta ? `${num(meta.enMeta)} de ${num(meta.conMeta)} con meta` : "no hay metas configuradas"))}</section>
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
