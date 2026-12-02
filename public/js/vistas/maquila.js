import { e, num, plan, dec, pct, fecha, estado, semaforo, textoSemaforo, cifra, cifraFiltro, cifras, panel, tabla, vacio, falla } from "../ui.js";
import { columnas, barras, avance } from "../graficas.js";

/* Carga varias cosas sin que el error de una tumbe las demás. */
export async function juntar(promesas) {
  const llaves = Object.keys(promesas);
  const r = await Promise.allSettled(Object.values(promesas));
  // Sesión vencida o sin red: lo maneja la aplicación, no la vista.
  const grave = r.find((x) => x.status === "rejected" && ["SESION", "SIN_RED"].includes(x.reason.codigo));
  if (grave) throw grave.reason;
  return Object.fromEntries(llaves.map((k, i) => [k, r[i].status === "fulfilled" ? r[i].value : { error: r[i].reason }]));
}

export const ESTADOS = {
  BORRADOR: ["normal", "Fabricada"], ENTREGADA: ["normal", "Entregada al OPA"], APROBADA: ["bueno", "Aprobada por el OPA"],
  VALIDADA: ["bueno", "Validada"], RECHAZADA: ["malo", "Rechazada"], EN_RECTIFICACION: ["medio", "En rectificación"],
};

/* ---------- Cumplimiento ---------- */
const cumplimiento = {
  cargar: (api, r) => juntar({ c: api.maquila("cumplimiento", r), h: api.maquila("hora", r) }),
  pintar({ c, h }, { rango }) {
    if (c.error) return falla(c.error);
    const m = c.mfr, varios = rango.desde !== rango.hasta;
    const productos = h.error ? [] : h.productos.filter((p) => p.meta || p.real).sort((a, b) => b.meta - a.meta);
    return `<div class="rejilla">
      <section class="panel protagonista"><header><h2>Fabricado contra lo programado</h2>${estado(semaforo(m.semaforo), textoSemaforo(m.semaforo))}</header>
        <div class="grande">${e(pct(m.cumplimiento))}</div>${avance(m.cumplimiento, c.meta)}<p class="pie">La meta es ${e(pct(c.meta))}. Cuenta lo aprobado por el OPA.</p></section>
      <section class="panel">${cifras(
        cifra("Programado", plan(m.programadoCajas), m.programadoCajas ? "cajas" : "no hay cajas cargadas"), cifra("Fabricado", num(m.fabricadoCajas), "cajas"),
        cifra("Faltante", m.programadoCajas ? num(m.faltanteCajas) : "Sin dato", m.programadoCajas ? "cajas" : ""), cifra("Extraoficiales", num(m.extraoficialesCajas), "cajas, aparte de la meta"))}</section>
      ${varios ? panel("Cumplimiento por día", columnas(c.porDia.map((d) => ({
        x: fecha(d.fechaOperativa), v: d.cumplimiento, apagada: (d.cumplimiento ?? 0) < c.meta,
        tip: `${fecha(d.fechaOperativa)}: ${pct(d.cumplimiento)}, ${num(d.fabricadoCajas)} de ${num(d.programadoCajas)} cajas` })),
        { meta: c.meta, formato: (v) => `${dec(v)} %`, nombreV: "Cumplimiento", nombreRef: "Meta", aria: "Cumplimiento por día" }), { clase: "ancho" }) : ""}
      ${panel(`Hora a hora del ${fecha(rango.hasta)}`, h.error ? falla(h.error) : h.filas.length ? columnas(h.filas.map((f) => ({
        x: f.hora, v: f.realCajas, ref: f.metaCajas, tip: `${f.hora}: ${num(f.realCajas)} cajas reales, meta ${num(f.metaCajas)}` })),
        { nombreV: "Cajas reales", nombreRef: "Meta de la hora", aria: "Cajas por hora contra la meta" }) : vacio("No hay programación cargada para ese día."), { clase: "ancho" })}
      ${panel("Por turno", c.porTurno.length ? barras(c.porTurno.map((t) => ({ nombre: t.nombre, v: t.cumplimiento, nota: `${num(t.fabricadoCajas)} de ${num(t.programadoCajas)}`, tip: `${t.nombre}: ${textoSemaforo(t.semaforo)}` })), { formato: pct }) : vacio("Sin turnos en el periodo."))}
      ${panel("Por tipo de armado", c.porArmado.length ? barras(c.porArmado.map((t) => ({ nombre: t.nombre, v: t.cumplimiento, nota: `${num(t.fabricadoCajas)} de ${num(t.programadoCajas)}`, tip: `${t.nombre}: ${textoSemaforo(t.semaforo)}` })), { formato: pct }) : vacio("Sin armados en el periodo."))}
      ${panel(`Referencias del ${fecha(rango.hasta)}`, tabla([
        { t: "Código", v: (p) => e(p.codigo) }, { t: "Producto", v: (p) => e(p.descripcion) },
        { t: "Meta", c: "n", v: (p) => num(p.meta) }, { t: "Real", c: "n", v: (p) => num(p.real) },
        { t: "Avance", c: "n", v: (p) => pct(p.meta ? (p.real / p.meta) * 100 : null) }], productos, "No hay referencias programadas ese día."), { clase: "ancho" })}
      ${c.motivos.length ? panel("Motivos del faltante", barras(c.motivos.map((x) => ({ nombre: x.texto, v: x.veces, nota: x.veces === 1 ? "vez" : "veces" }))), { clase: "ancho" }) : ""}
    </div>`;
  },
};

/* ---------- Averías ---------- */
const averias = {
  cargar: (api, r) => juntar({ a: api.maquila("averias", r) }),
  pintar({ a }, { rango }) {
    if (a.error) return falla(a.error);
    const t = a.total;
    return `<div class="rejilla">
      <section class="panel protagonista"><header><h2>Averías sobre lo fabricado</h2>${t.porcentaje === null ? estado("normal", "Sin fabricación") : estado(t.excede ? "malo" : "bueno", t.excede ? "Sobre el máximo" : "Dentro del máximo")}</header>
        <div class="grande">${e(pct(t.porcentaje))}</div><p class="pie">El máximo permitido es ${e(pct(a.maximoPorcentaje))}.</p></section>
      <section class="panel">${cifras(cifra("Averiado", dec(t.averiada), t.unidadesMezcladas ? "suma de unidades distintas" : ""), cifra("Registros", num(t.registros)),
        cifra("PI", dec(t.porClase?.PI?.averiada), pct(t.porClase?.PI?.porcentaje)), cifra("Insumos", dec(t.porClase?.INSUMO?.averiada), pct(t.porClase?.INSUMO?.porcentaje)))}</section>
      ${rango.desde !== rango.hasta ? panel("Porcentaje por día", columnas(a.porDia.map((d) => ({ x: fecha(d.fechaOperativa), v: d.porcentaje, tip: `${fecha(d.fechaOperativa)}: ${pct(d.porcentaje)}, ${dec(d.averiada)} averiado` })),
        { meta: a.maximoPorcentaje, formato: (v) => `${dec(v)} %`, nombreV: "Averías", nombreRef: "Máximo", aria: "Porcentaje de averías por día" }), { clase: "ancho" }) : ""}
      ${panel("Por causal", a.porCausal.length ? barras(a.porCausal.map((c) => ({ nombre: c.nombre, v: c.averiada, nota: pct(c.participacion) })), { formato: dec }) : vacio("No hay averías reportadas en el periodo."))}
      ${panel("Materiales con más averías", tabla([
        { t: "Código", v: (m) => e(m.codigo) }, { t: "Material", v: (m) => e(m.nombre) }, { t: "Clase", v: (m) => e(m.clase === "INSUMO" ? "Insumo" : m.clase) },
        { t: "Averiado", c: "n", v: (m) => `${dec(m.averiada)} ${e(m.unidad)}` }], a.topMateriales.slice(0, 12), "No hay averías reportadas en el periodo."))}
      ${a.conclusion.length ? panel("Conclusión del periodo", `<ul class="frases">${a.conclusion.map((f) => `<li>${e(f)}</li>`).join("")}</ul>`, { clase: "ancho" }) : ""}
    </div>`;
  },
};

/* ---------- Remisiones ---------- */
const COL_REM = [
  { t: "Remisión", v: (r) => `<b>${e(r.consecutivo)}</b>`, x: (r) => r.consecutivo },
  { t: "Día", v: (r) => e(fecha(r.fechaOperativa)), x: (r) => String(r.fechaOperativa).slice(0, 10) },
  { t: "Turno", v: (r) => e(r.turno), x: (r) => r.turno },
  { t: "Producto", v: (r) => `${e(r.producto)}<small>${e(r.codigo)}${r.extraoficial ? ", extraoficial" : ""}</small>`, x: (r) => `${r.codigo} ${r.producto}` },
  { t: "Cajas", c: "n", v: (r) => num(r.cajas), x: (r) => r.cajas },
  { t: "Estibas", v: (r) => e(r.estibas), x: (r) => r.estibas },
  { t: "Estado", v: (r) => estado(...(ESTADOS[r.estado] || ["normal", r.estado])) + (r.estado === "RECHAZADA" && r.motivoRechazo ? `<small>${e(r.motivoRechazo)}</small>` : ""), x: (r) => ESTADOS[r.estado]?.[1] || r.estado },
];
const filtrarRem = (d, f) => d.items.filter((r) => (!f.estado || r.estado === f.estado) &&
  (!f.texto || `${r.consecutivo} ${r.codigo} ${r.producto}`.toLowerCase().includes(f.texto.toLowerCase())));

const remisiones = {
  cargar: (api, r) => juntar({ d: api.maquila("remisiones", r) }),
  pintar({ d }, { filtros: f }) {
    if (d.error) return falla(d.error);
    const filas = filtrarRem(d, f);
    return `<div class="rejilla"><section class="panel ancho"><div class="cifras">${Object.entries(ESTADOS).map(([k, [, n]]) => cifraFiltro(n, num(d.porEstado[k] ?? 0), `estado=${k}`, f.estado === k)).join("")}</div></section>
    ${panel("Remisiones del periodo", `<div class="filtros"><input type="search" data-filtro="texto" value="${e(f.texto || "")}" placeholder="Buscar remisión o producto" aria-label="Buscar">
      <select data-filtro="estado" aria-label="Estado"><option value="">Todos los estados</option>${Object.entries(ESTADOS).map(([k, [, n]]) => `<option value="${k}" ${f.estado === k ? "selected" : ""}>${e(n)}</option>`).join("")}</select>
      <button type="button" data-descargar>Descargar Excel</button></div>` + tabla(COL_REM, filas, "No hay remisiones con ese filtro en el periodo."),
      { clase: "ancho", nota: d.total > d.items.length ? `Se muestran las ${d.items.length} más recientes de ${num(d.total)}. La descarga trae las mismas. Para ver otras, elija menos días.` : `${num(d.total)} en total.` })}</div>`;
  },
  descarga: ({ d }, { filtros }) => (d.error ? null : { nombre: "maquila-remisiones", columnas: COL_REM, filas: filtrarRem(d, filtros) }),
};

/* ---------- Inventario ---------- */
const CLASE = { PT: "Producto terminado", PI: "Producto intermedio", INSUMO: "Insumo" };
const TIPO_ALERTA = { NO_ALCANZA_DPP: "No alcanza para lo programado", AGOTADO: "Agotado", PT_SIN_RECETA: "Producto sin receta" };
const COL_INV = [
  { t: "Código", v: (m) => e(m.codigo), x: (m) => m.codigo }, { t: "Material", v: (m) => e(m.nombre), x: (m) => m.nombre },
  { t: "Clase", v: (m) => e(CLASE[m.clase] || "Sin clasificar"), x: (m) => CLASE[m.clase] || "Sin clasificar" },
  { t: "Cantidad", c: "n", v: (m) => `${dec(m.cantidad)} ${e(m.unidad)}`, x: (m) => m.cantidad },
  { t: "Disponible", c: "n", v: (m) => dec(m.disponible), x: (m) => m.disponible },
  { t: "Días en bodega", c: "n", v: (m) => (m.diasEnBodegaMax === null ? "" : num(m.diasEnBodegaMax)), x: (m) => m.diasEnBodegaMax },
  { t: "Estado", v: (m) => (m.agotado ? estado("malo", "Agotado") : estado("bueno", "Con existencia")), x: (m) => (m.agotado ? "Agotado" : "Con existencia") },
];
const filtrarInv = (d, f) => d.existencias.filter((m) => (!f.agotado || m.agotado) && (!f.clase || m.clase === f.clase) && (!f.texto || `${m.codigo} ${m.nombre}`.toLowerCase().includes(f.texto.toLowerCase())))
  .sort((a, b) => Number(b.agotado) - Number(a.agotado) || a.nombre.localeCompare(b.nombre));

const inventario = {
  sinPeriodo: true,
  cargar: (api, r) => juntar({ d: api.maquila("inventario", r) }),
  pintar({ d }, { filtros: f, rango }) {
    if (d.error) return falla(d.error);
    const orden = [...d.alertas].sort((a, b) => Number(b.gravedad === "CRITICA") - Number(a.gravedad === "CRITICA"));
    const criticas = orden.filter((a) => a.gravedad === "CRITICA").length;
    const cuerpoAlertas = d.alertasError ? falla({ message: d.alertasError }) : tabla([
      { t: "Gravedad", v: (a) => estado(a.gravedad === "CRITICA" ? "malo" : "medio", a.gravedad === "CRITICA" ? "Crítica" : "Advertencia") },
      { t: "Qué pasa", v: (a) => e(TIPO_ALERTA[a.tipo] || a.tipo) }, { t: "Material", v: (a) => `${e(a.descripcion)}<small>${e(a.codigo)}</small>` },
      { t: "Falta", c: "n", v: (a) => (a.falta ? `${dec(a.falta)} ${e(a.unidad)}` : "") }], orden, "No hay alertas para este día.");
    return `<div class="rejilla"><section class="panel ancho">${cifras(cifra("Materiales", num(d.existencias.length)), cifraFiltro("Agotados", num(d.existencias.filter((m) => m.agotado).length), "agotado=1", f.agotado),
      cifra("Alertas críticas", d.alertasError ? "Sin dato" : num(criticas)), cifra("Advertencias", d.alertasError ? "Sin dato" : num(orden.length - criticas)))}</section>
    ${panel(`Alertas para lo programado el ${fecha(rango.hasta)}`, cuerpoAlertas, { clase: "ancho" })}
    ${panel("Existencias actuales", `<div class="filtros"><input type="search" data-filtro="texto" value="${e(f.texto || "")}" placeholder="Buscar material" aria-label="Buscar">
      <select data-filtro="clase" aria-label="Clase"><option value="">Todas las clases</option>${Object.entries(CLASE).map(([k, n]) => `<option value="${k}" ${f.clase === k ? "selected" : ""}>${n}</option>`).join("")}</select>
      <button type="button" data-descargar>Descargar Excel</button></div>` + tabla(COL_INV, filtrarInv(d, f), "No hay materiales con ese filtro."), { clase: "ancho", nota: d.avisos.join(" ") })}</div>`;
  },
  descarga: ({ d }, { filtros }) => (d.error ? null : { nombre: "maquila-existencias", columnas: COL_INV, filas: filtrarInv(d, filtros) }),
};

export const vistasMaquila = { "mq.cumplimiento": cumplimiento, "mq.averias": averias, "mq.remisiones": remisiones, "mq.inventario": inventario };
