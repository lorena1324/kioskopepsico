/* PANORAMA: el resumen. Cada tarjeta abre su detalle o lleva a su sección de Maquila o 3PD. */
import { e, num, pct, dur, fecha, fechaHora, estado, tabla, vacio } from "../ui.js";
import { anillo, lineas } from "../graficas.js";
import { icono, muelleSvg } from "../iconos.js";
import { juntar } from "./maquila.js";
import { canalDe, detalleMuelle, dialogoJ3, situacionTexto } from "./vehiculos.js";
import { conOtroCanal, diaOperativo, enMuelle, enPatio, fueraDeMuelles, nombreTipologia, resumenCitas, situacion, sumarDias, tiempos } from "../calculo.js";
import { ocupacionJ3 } from "../capacidad.js";
import { POSICIONES_J3 } from "../config.js";
import { cambio, cumplimientoGeneral, estadoMaquila, evolucion, novedades, patioGeneral, rangoPrevio, vehiculosDe } from "../resumen.js";

const hay = (x) => x && !x.error;
const cerrado = (r) => r.hasta < diaOperativo();
const NIVEL = { alta: ["malo", "Alta"], media: ["medio", "Media"], baja: ["normal", "Baja"] };
const BODEGAS = ["J3", "J4", "B9"];
const DE_MAQUILA = ["mq.cumplimiento", "mq.averias", "mq.remisiones", "mq.inventario", "mq.vehiculos"], DE_3PD = ["3pd.muelles", "3pd.vehiculos", "3pd.tiempos"];

/* ---------- datos ---------- */
const copias = new Map(); // 10 min: son hasta 90 días y no cambian cada minuto
export function olvidarCopias() { copias.clear(); } // al cerrar sesión: otro usuario puede tener otra visión

function leerEvolucion(api, n, si) {
  const llave = `${n}|${diaOperativo()}`, copia = copias.get(llave);
  if (copia && Date.now() - copia.en < 600_000) return copia.datos;
  const r = { desde: sumarDias(diaOperativo(), 1 - n), hasta: diaOperativo() };
  const datos = juntar({ ...(si.mq ? { c: api.maquila("cumplimiento", r) } : {}), ...(si.tpd ? { v: api.vehiculos("3pd", r) } : {}) })
    .then((x) => ({ puntos: evolucion(x.c, x.v, r), errores: [x.c, x.v].filter((y) => y?.error).length }));
  copias.set(llave, { en: Date.now(), datos });
  datos.then((x) => { if (x.errores) copias.delete(llave); }, () => copias.delete(llave));
  return datos;
}

async function cargar(api, r, { perfil, filtros }) {
  const ve = (s) => perfil.secciones.some((p) => p.startsWith(s)), antes = rangoPrevio(r), p = {};
  if (ve("mq.cumplimiento")) { p.c = api.maquila("cumplimiento", r); p.h = api.maquila("hora", r); }
  if (ve("mq.averias")) p.a = api.maquila("averias", r);
  if (ve("mq.remisiones")) p.r = api.maquila("remisiones", r);
  if (ve("mq.inventario")) p.i = api.maquila("inventario", r);
  if (ve("mq.vehiculos")) { p.vm = api.vehiculos("mq", r); p.vmAntes = api.vehiculos("mq", antes); }
  if (ve("3pd.")) { p.v = api.vehiculos("3pd", r); p.vAntes = api.vehiculos("3pd", antes); p.alm = totalPosiciones(p.v).then((t) => api.almacenamiento(t)); }
  // Las otras bodegas: solo lo de ahora (muelles y patio), sin importar el periodo elegido.
  const hoy = { desde: diaOperativo(), hasta: diaOperativo() };
  for (const b of BODEGAS) if (perfil.secciones.includes(`bodegas.${b.toLowerCase()}`) && (b !== "J3" || !perfil.secciones.includes("3pd.muelles"))) p[`b${b}`] = api.bodega(b, hoy);
  if (cerrado(r)) { // un día a medias no se compara con uno completo
    if (p.c) p.cAntes = api.maquila("cumplimiento", antes);
    if (p.a) p.aAntes = api.maquila("averias", antes);
    if (p.r) p.rAntes = api.maquila("remisiones", antes);
  }
  const si = { mq: ve("mq.cumplimiento"), tpd: ve("3pd.tiempos") };
  if (si.mq || si.tpd) p.ev = leerEvolucion(api, Number(filtros.dias || 7), si);
  return juntar(p);
}

/* Todo lo que pintan las tarjetas y sus detalles sale de aquí, una sola vez. */
function armar(d, r) {
  const v3 = vehiculosDe(d.v, d.vAntes, "3PD", r), vm = vehiculosDe(d.vm, d.vmAntes, "MQ", r), ops = [];
  if (hay(d.c) || vm) ops.push({ grupo: "mq", nombre: "Maquila", activa: (hay(d.c) && d.c.mfr.programadoCajas > 0) || !!(vm && (vm.entradas || vm.muelle || vm.patio)), detalle: hay(d.c) ? `${num(d.c.mfr.programadoCajas)} cajas programadas` : `${num(vm.entradas)} entradas de vehículos` });
  if (v3) ops.push({ grupo: "3pd", nombre: "3PD", activa: !!(v3.entradas || v3.muelle || v3.patio), detalle: `${num(v3.entradas)} entradas, ${num(v3.muelle + v3.patio)} adentro` });
  const incompletas = [["mq", [d.c, d.a, d.r, d.i, d.vm]], ["3pd", [d.v]]].filter(([, l]) => l.some((y) => y?.error)).map(([g]) => g);
  return { v3, vm, ops, incompletas, avisos: novedades(d, r), general: cumplimientoGeneral(d, v3), patio: patioGeneral([v3, vm]), em: estadoMaquila(d.c, d.h, r) };
}

/* ---------- piezas ---------- */
/* El color dice si es bueno o malo; la flecha y el número, hacia dónde. */
function tendencia(n, { unidad = " %", mejor = "subir", neutro = false } = {}) {
  if (n === null || n === undefined) return "";
  const clase = neutro || n === 0 ? "plano" : (n > 0) === (mejor === "subir") ? "bien" : "mal";
  return `<span class="tend ${clase}" title="Contra el periodo anterior">${n === 0 ? "Igual" : `${n > 0 ? "▲ +" : "▼ −"}${e(Math.abs(n))}${e(unidad)}`}</span>`;
}

const kpi = (clave, ic, titulo, valor, extra = "", clase = "") =>
  `<button type="button" class="kpi ${clase}" data-dialogo="${clave}">${icono(ic)}<span class="kpi-t">${e(titulo)}</span><span class="kpi-v"><b>${e(valor)}</b>${extra}</span></button>`;

const kpiJ3 = (j) => kpi("j3", "bodega", "Muelles J3 ahora", pct(Math.round(j.pct)), `<small>${num(j.ocupados)} de ${num(j.total)} ocupados</small><i class="barrita azul"><i style="width:${j.pct}%"></i></i>`);

/* Posiciones de la bodega: es lo de ahora, no depende del periodo. */
const kpiAlmacen = (a) => kpi("almacen", "caja", "Posiciones J3", pct(Math.round(a.pct)), `<small title="${num(a.libres)} libres">${num(a.ocupadas)} de ${num(a.total)} ocupadas</small><i class="barrita azul"><i style="width:${Math.min(100, a.pct)}%"></i></i>`);

const renglon = (seccion, ic, titulo, valor, extra = "", nota = "") =>
  `<a class="renglon" href="#/${seccion}">${icono(ic)}<span>${e(titulo)}${nota ? `<small>${e(nota)}</small>` : ""}</span><b>${e(valor)}</b>${extra}</a>`;

const avisoCorto = (t) => `<p class="aviso-corto">${icono("info")}<span>${e(t)}</span></p>`;

function insignia(avisos, activa, incompleta) {
  const n = avisos.filter((x) => x.gravedad !== "baja").length;
  if (n) return `<span class="insignia medio">${n === 1 ? "1 novedad" : `${n} novedades`}</span>`;
  if (incompleta) return '<span class="insignia normal">Información incompleta</span>';
  return activa ? '<span class="insignia bueno">En control</span>' : '<span class="insignia normal">Sin movimiento</span>';
}

function cabeza(grupo, ic, nombre, sub, secciones, perfil, x) {
  const destino = perfil.secciones.includes(grupo === "mq" ? "mq.cumplimiento" : "3pd.vehiculos") ? `${grupo}.capacidad` : secciones.find((s) => perfil.secciones.includes(s)), op = x.ops.find((o) => o.grupo === grupo);
  return `<header>${icono(ic)}<div><h2>${nombre}</h2><p>${sub}</p></div>${insignia(x.avisos.filter((a) => a.grupo === grupo), op?.activa, x.incompletas.includes(grupo))}<a class="ver-mas" href="#/${destino}">Ver detalle</a></header>`;
}

function tarjetaMaquila(d, x, perfil) {
  const r = [], antes = hay(d.cAntes) ? d.cAntes : null;
  const errores = [...new Set([d.c, d.a, d.r, d.i].filter((y) => y?.error).map((y) => y.error.message))];
  if (hay(d.c)) r.push(renglon("mq.cumplimiento", "caja", "Producción", d.c.mfr.programadoCajas || d.c.mfr.fabricadoCajas ? num(d.c.mfr.fabricadoCajas) : "Sin plan", tendencia(antes && cambio(d.c.mfr.fabricadoCajas, antes.mfr.fabricadoCajas)), `${d.c.mfr.programadoCajas ? `de ${num(d.c.mfr.programadoCajas)} cajas` : d.c.mfr.fabricadoCajas ? "cajas, sin programación cargada" : "no hay cajas cargadas en el periodo"}${d.c.kilos ? `, ${num(d.c.kilos)} kg` : ""}`));
  if (hay(d.a)) r.push(renglon("mq.averias", "alerta", "Averías", pct(d.a.total.porcentaje), tendencia(hay(d.aAntes) ? cambio(d.a.total.porcentaje, d.aAntes.total.porcentaje) : null, { mejor: "bajar" }), `máximo ${pct(d.a.maximoPorcentaje)}`));
  if (hay(d.r)) r.push(renglon("mq.remisiones", "remision", "Remisiones", d.r.total ? num(d.r.total) : "Ninguna", tendencia(hay(d.rAntes) ? cambio(d.r.total, d.rAntes.total) : null, { neutro: true }), `${num((d.r.porEstado.APROBADA || 0) + (d.r.porEstado.VALIDADA || 0))} aprobadas`));
  if (hay(d.i)) {
    const t = d.i.existencias.length, ok = t - d.i.existencias.filter((m) => m.agotado).length;
    r.push(renglon("mq.inventario", "caja", "Inventario", t ? pct(Math.round((ok / t) * 100)) : "Sin dato", "", "materiales con existencia"));
  }
  const aro = hay(d.c) ? `<a class="aro" href="#/mq.cumplimiento">${anillo(d.c.mfr.cumplimiento, "Cumplimiento")}${x.em ? estado(x.em.nivel, x.em.texto) : ""}</a>` : "";
  const medio = r.length || errores.length ? `<div class="renglones">${r.join("")}${errores.map(avisoCorto).join("")}</div>` : "";
  const veh = x.vm ? `<a class="subtarjeta" href="#/mq.vehiculos"><h3>${icono("camion")}Vehículos en operación</h3><div class="duo"><span><small>En muelle</small><b>${num(x.vm.muelle)}</b></span><span><small>En patio</small><b>${num(x.vm.patio)}</b></span></div>
    <div class="atendidos">${icono("check")}<span>Atendidos</span><b>${num(x.vm.salidas)}</b>${tendencia(x.vm.cambioSalidas)}</div></a>` : d.vm?.error ? avisoCorto(d.vm.error.message) : "";
  return `<section class="op" data-grupo="mq">${cabeza("mq", "fabrica", "Maquila", "Producción y empaque, planta Santo Domingo", DE_MAQUILA, perfil, x)}<div class="op-cuerpo">${aro}${medio}${veh}</div></section>`;
}

function tarjeta3pd(d, x, perfil) {
  const ve = (s) => perfil.secciones.includes(s), encabezado = cabeza("3pd", "bodega", "3PD", "Recepción y despacho, bodega J3", DE_3PD, perfil, x);
  if (!x.v3) return `<section class="op" data-grupo="3pd">${encabezado}${avisoCorto(d.v?.error?.message || "Sin información")}</section>`;
  const c = resumenCitas(x.v3.lista), r = [];
  if (ve("3pd.vehiculos")) r.push(renglon("3pd.vehiculos", "camion", "Entraron", num(x.v3.entradas)), renglon("3pd.vehiculos", "check", "Despachados", num(x.v3.salidas), tendencia(x.v3.cambioSalidas)), renglon("3pd.vehiculos", "alerta", "Cancelados", num(x.v3.cancelados)));
  if (ve("3pd.tiempos")) r.push(renglon("3pd.tiempos", "calendario", "A la hora de su cita", c.enHora === null ? "Sin citas" : pct(c.enHora)));
  const aro = ve("3pd.tiempos") ? `<a class="aro" href="#/3pd.tiempos">${anillo(x.v3.meta.pct, "Menos de 4 h")}<small>${x.v3.meta.conMeta ? `${num(x.v3.meta.enMeta)} de ${num(x.v3.meta.conMeta)} en muelle` : "Sin salidas"}</small></a>` : "";
  const veh = ve("3pd.vehiculos") || ve("3pd.muelles") ? `<a class="subtarjeta" href="#/${ve("3pd.muelles") ? "3pd.muelles" : "3pd.vehiculos"}"><h3>${icono("camion")}Vehículos en operación</h3><div class="duo"><span><small>En muelle</small><b>${num(x.v3.muelle)}</b></span><span><small>En patio</small><b>${num(x.v3.patio)}</b></span></div></a>` : "";
  return `<section class="op" data-grupo="3pd">${encabezado}<div class="op-cuerpo">${aro}<div class="renglones">${r.join("")}</div>${veh}</div></section>`;
}

/* El andén de una bodega ahora mismo: cada puerta abre su detalle.
   J3 desde 3PD (con Maquila aparte); J4, B9, o J3 desde Bodegas, con todos los canales juntos. */
function anden(datos, bodega = "J3", deBodegas = false) {
  const j = ocupacionJ3(datos), patio = datos.vehiculos.filter((v) => (deBodegas || v.canal === "3PD") && enPatio(v)).length, fuera = fueraDeMuelles(datos);
  const llave = (n) => (deBodegas ? `muelle:${bodega}:${n}` : `muelle:${n}`);
  const puertas = j.lista.map(({ n, vehiculo: v, otro, ajeno: a, ocupado }) => {
    const s = v ? situacion(v, datos.config) : null, sa = a ? situacion(a, datos.config) : null;
    const texto = v ? `Muelle ${n}: ${v.placa}${deBodegas ? `, ${canalDe(v, "bodega")}` : ""}, ${dur(s.min)}` : a ? `Muelle ${n}: ${a.placa}, de Maquila, ${dur(sa.min)}` : otro ? `Muelle ${n}: vehículo de Maquila` : `Muelle ${n}: libre`;
    const clase = v ? s.nivel : a ? `otro ${sa.nivel}` : otro ? "otro" : "libre";
    return `<button type="button" class="muelle ${clase}" data-grupo="${otro && !v ? "mq" : "3pd"}" data-dialogo="${e(llave(n))}" data-tip="${e(texto)}" aria-label="${e(texto)}"><b class="num">${e(n)}</b>${muelleSvg(ocupado)}<strong>${v ? e(v.placa) : a ? e(a.placa) : otro ? "Maquila" : "Libre"}</strong><small>${v ? e(dur(s.min)) : a ? `Maquila, ${e(dur(sa.min))}` : "&nbsp;"}</small></button>`;
  }).join("");
  const aviso = fuera.length ? `<p class="fuera-anden">${estado("medio", `${fuera.map((v) => `${v.placa} en el muelle ${v.numeroMuelle}`).join(", ")}: no es muelle de ${bodega}`)}</p>` : "";
  return `<section class="anden" data-bodega="${bodega}"><header><h2>Muelles de ${bodega} ahora</h2><p>${num(j.ocupados)} de ${num(j.total)} ocupados, ${num(patio)}${deBodegas ? "" : " de 3PD"} en patio</p>${deBodegas ? "" : `<ul class="clave"><li class="bueno">Menos de 4 h</li><li class="malo">4 h o más</li><li class="otro">Maquila</li></ul>`}<a class="enlace" href="#/${deBodegas ? `bodegas.${bodega.toLowerCase()}` : "3pd.muelles"}">Ver ${bodega}</a></header>${aviso}<div class="puertas" style="--n:${j.total}">${puertas}</div></section>`;
}

/* Las demás bodegas que puede ver: J4 y B9 caben juntas en una fila. */
function andenesBodegas(d) {
  const l = BODEGAS.filter((b) => d[`b${b}`]);
  if (!l.length) return "";
  const una = (b) => (hay(d[`b${b}`]) ? anden(d[`b${b}`], b, true) : `<section class="anden"><header><h2>Muelles de ${b} ahora</h2><p>${e(d[`b${b}`].error.message)}</p></header></section>`);
  return `${l.includes("J3") ? una("J3") : ""}${l.some((b) => b !== "J3") ? `<div class="andenes">${l.filter((b) => b !== "J3").map(una).join("")}</div>` : ""}`;
}

const itemNovedad = (a) => `<a class="novedad ${NIVEL[a.gravedad][0]}" href="#/${a.seccion}">${icono(a.gravedad === "alta" ? "alerta" : a.gravedad === "media" ? "reloj" : "info")}<span><b>${e(a.titulo)}</b><small>${a.grupo === "mq" ? "Maquila" : "3PD"}: ${e(a.detalle)}</small></span><em>${NIVEL[a.gravedad][1]}</em></a>`;

function pintar(d, { perfil, rango, filtros }) {
  const x = armar(d, rango), dias = Number(filtros.dias || 7), ve = (s) => perfil.secciones.some((p) => p.startsWith(s));
  const grupos = [x.v3, x.vm].filter(Boolean), total = grupos.reduce((a, g) => a + g.entradas, 0);
  const antes = grupos.length && grupos.every((g) => g.antes) ? grupos.reduce((a, g) => a + g.antes.length, 0) : null;
  const serios = x.avisos.filter((a) => a.gravedad !== "baja").length, activas = x.ops.filter((o) => o.activa), g = x.general.valor;
  const fallas = Object.values(d).some((y) => y?.error);
  const control = serios ? ["medio", "alerta", "Requiere atención", serios === 1 ? "1 novedad por atender" : `${serios} novedades por atender`]
    : fallas ? ["normal", "info", "Información incompleta", "Ver qué falta por conectar"] : ["bueno", "check", "Operación en control", "Sin novedades por atender"];
  const series = [...(ve("mq.cumplimiento") ? [{ k: "mq", nombre: "Maquila: cumplimiento" }] : []), ...(ve("3pd.tiempos") ? [{ k: "tpd", nombre: "3PD: menos de 4 h en muelle" }] : [])];
  return `<div class="pano">
    <div class="kpis">
      ${grupos.length ? kpi("vehiculos", "camion", "Vehículos gestionados", num(total), tendencia(antes === null ? null : cambio(total, antes))) : ""}
      ${x.ops.length ? kpi("operaciones", "bodega", "Operaciones activas", num(activas.length), `<small>${e(activas.map((o) => o.nombre).join(" + ") || "Ninguna")}</small>`) : ""}
      ${kpi("alertas", "alerta", "Alertas activas", num(x.avisos.length), `<small>${x.avisos.length ? "Ver cuáles" : "Nada pendiente"}</small>`, x.avisos.length ? "naranja" : "")}
      ${kpi("general", "check", "Cumplimiento general", g === null ? "Sin dato" : pct(Math.round(g)), g === null ? "" : x.general.partes.length === 1 && x.incompletas.length ? `<small>Solo ${x.general.partes[0].nombre}</small>` : `<i class="barrita"><i style="width:${Math.min(100, g)}%"></i></i>`, "verde")}
      ${hay(d.v) && perfil.secciones.includes("3pd.muelles") ? kpiJ3(ocupacionJ3(d.v)) : ""}
      ${d.alm ? (hay(d.alm) ? kpiAlmacen(d.alm) : kpi("almacen", "caja", "Posiciones J3", "Sin dato", `<small>${num(totalDe(d.v))} en total, faltan las ocupadas</small>`)) : ""}
      ${x.patio ? kpi("patio", "reloj", "Espera en patio", dur(x.patio.promedio), tendencia(x.patio.diferencia, { unidad: " min", mejor: "bajar" })) : ""}
    </div>
    <div class="ops">${ve("mq.") ? tarjetaMaquila(d, x, perfil) : ""}${ve("3pd.") ? tarjeta3pd(d, x, perfil) : ""}</div>
    ${hay(d.v) && perfil.secciones.includes("3pd.muelles") ? anden(conOtroCanal(d.v, d.vm)) : ""}
    ${andenesBodegas(d)}
    <div class="bajos">
      ${d.ev ? `<section class="evolucion"><header><h2>Evolución del servicio</h2><div class="opciones" role="group" aria-label="Días de la evolución">${[7, 30, 90].map((n) => `<button type="button" data-poner="dias=${n}" aria-pressed="${n === dias}">${n} días</button>`).join("")}</div></header>
        ${hay(d.ev) ? lineas(d.ev.puntos, series) : vacio(d.ev.error.message)}</section>` : ""}
      <section class="novedades"><header><button type="button" class="control ${control[0]}" data-dialogo="${!serios && fallas ? "conexion" : "alertas"}">${icono(control[1])}<b>${control[2]}</b></button><p>${control[3]}</p>${x.avisos.length > 3 ? '<button type="button" class="enlace" data-dialogo="alertas">Ver todas</button>' : ""}</header>${x.avisos.length ? x.avisos.slice(0, 3).map(itemNovedad).join("") : vacio("No hay novedades en este momento.")}</section>
    </div></div>`;
}

/* ---------- detalle de cada tarjeta ---------- */
const tablaVehiculos = (filas, siVacia) => tabla([
  { t: "Placa", v: (f) => `<b>${e(f.v.placa)}</b>` }, { t: "Operación", v: (f) => e(f.grupo) }, { t: "Tipo", v: (f) => `${e(f.v.tipo)}<small>${e(nombreTipologia(f.v, f.config))}</small>` },
  { t: "Entrada", v: (f) => e(fechaHora(f.v.horaEntrada)) }, { t: "Salida", v: (f) => e(fechaHora(f.v.horaSalida)) }, { t: "Patio", c: "n", v: (f) => dur(tiempos(f.v).patio) }, { t: "Estado", v: (f) => situacionTexto(f.v) },
], filas, siVacia);

/* Las ubicaciones totales se configuran en RECEPCION-INLO (Ocupación de bodega); sin ellas, las de config.js. */
export const totalDe = (v) => (v && !v.error && Number(v.config?.posicionesTotales)) || POSICIONES_J3;
export const totalPosiciones = (lectura) => lectura.then((v) => Number(v.config?.posicionesTotales) || undefined, () => undefined);

export function dialogoAlmacen(a) {
  if (a.error) return { titulo: "Posiciones de J3", nota: "Las ubicaciones totales salen de RECEPCION-INLO (Configuración, Ocupación de bodega). Las ocupadas, del inventario de Iztech.", cuerpo: `<ul class="frases"><li>${e(a.error.message)}</li></ul>` };
  const dato = (t, v) => `<div><dt>${e(t)}</dt><dd>${e(v)}</dd></div>`;
  const secciones = Object.entries(a.porSeccion || {}).sort((x, y) => y[1] - x[1]);
  const corte = a.fecha ? `corte del ${fecha(a.fecha)}` : "último corte";
  return { titulo: `Posiciones de J3: ${pct(Math.round(a.pct))} ocupadas`,
    nota: `Ubicaciones totales: RECEPCION-INLO (Configuración, Ocupación de bodega). Ocupadas: estibas de J3 en las secciones de almacenamiento del inventario de Iztech, ${corte}.${a.ocupadas > a.total ? " Hay más estibas que posiciones configuradas: revise las ubicaciones totales en RECEPCION-INLO." : ""}${a.truncado ? " El inventario era muy grande y se leyó solo una parte." : ""}`,
    cuerpo: `<dl class="ficha-vehiculo">${dato("Ubicaciones totales", num(a.total))}${dato("Ocupadas", num(a.ocupadas))}${dato("Libres", num(a.libres))}${dato("Ocupación", pct(Math.round(a.pct)))}</dl>${secciones.length ? tabla([
      { t: "Sección del inventario", v: ([s]) => e(s) }, { t: "Estibas", c: "n", v: ([, n]) => num(n) }, { t: "Ocupa posición", v: ([s]) => ((a.cuentan || []).includes(s) ? "Sí" : "No") }], secciones, "") : ""}` };
}

function dialogo(clave, d, { rango, perfil }) {
  if (clave === "j3") return hay(d.v) ? dialogoJ3(conOtroCanal(d.v, d.vm)) : null;
  if (clave === "almacen") return d.alm ? dialogoAlmacen(d.alm) : null;
  const mb = /^muelle:(J3|J4|B9):(.+)$/.exec(clave);
  if (mb) return hay(d[`b${mb[1]}`]) ? detalleMuelle(d[`b${mb[1]}`], mb[2], "bodega") : null;
  if (clave.startsWith("muelle:")) return hay(d.v) ? detalleMuelle(conOtroCanal(d.v, d.vm), clave.slice(7), "3pd") : null;
  const x = armar(d, rango);
  const filas = [...(x.v3 ? x.v3.lista.map((v) => ({ v, grupo: "3PD", config: d.v.config })) : []), ...(x.vm ? x.vm.lista.map((v) => ({ v, grupo: "Maquila", config: d.vm.config })) : [])];
  const cuando = rango.desde === rango.hasta ? `el ${fecha(rango.hasta)}` : `del ${fecha(rango.desde)} al ${fecha(rango.hasta)}`;
  if (clave === "vehiculos") return { titulo: "Vehículos gestionados", nota: `Entraron ${cuando}. ${[x.v3 && `3PD: ${num(x.v3.entradas)}.`, x.vm && `Maquila: ${num(x.vm.entradas)}.`].filter(Boolean).join(" ")} No incluye cancelados ni vehículos sin canal.`, cuerpo: tablaVehiculos(filas.sort((a, b) => (a.v.horaEntrada < b.v.horaEntrada ? 1 : -1)), "No entró ningún vehículo en el periodo.") };
  if (clave === "patio" && x.patio) return { titulo: "Tiempo promedio en patio", nota: `${num(x.patio.n)} vehículos que ya salieron y pasaron por patio, del que más esperó al que menos.`, cuerpo: tablaVehiculos(filas.filter((f) => f.v.horaSalida && tiempos(f.v).patio > 0).sort((a, b) => tiempos(b.v).patio - tiempos(a.v).patio), "Ningún vehículo terminado pasó por patio en el periodo.") };
  if (clave === "operaciones") return { titulo: "Operaciones", nota: "Una operación está activa si tiene producción programada, entradas en el periodo o vehículos adentro.", cuerpo: `<div class="lista">${x.ops.map((o) => `<a class="item" href="#/${[...DE_MAQUILA, ...DE_3PD].find((s) => s.startsWith(`${o.grupo}.`) && perfil.secciones.includes(s))}"><span><b>${o.nombre}</b><small>${e(o.detalle)}</small></span>${estado(o.activa ? "bueno" : "normal", o.activa ? "Activa" : "Sin movimiento")}</a>`).join("")}</div>` };
  if (clave === "general") return { titulo: "Cumplimiento general", nota: "Promedio simple de los indicadores que hay para el periodo.", cuerpo: x.general.partes.length ? `<div class="lista">${x.general.partes.map((p) => `<${perfil.secciones.includes(p.seccion) ? `a class="item" href="#/${p.seccion}"` : 'div class="item"'}><span><b>${p.nombre}</b><small>${e(p.detalle)}</small></span><strong>${e(pct(Math.round(p.valor)))}</strong></${perfil.secciones.includes(p.seccion) ? "a" : "div"}>`).join("")}</div>` : vacio("Todavía no hay producción ni salidas con meta en el periodo.") };
  if (clave === "alertas") return { titulo: "Novedades que requieren atención", nota: x.avisos.length ? "Toque una para ir a su detalle." : "", cuerpo: x.avisos.length ? `<div class="lista">${x.avisos.map(itemNovedad).join("")}</div>` : vacio("No hay novedades en este momento.") };
  if (clave === "conexion") return { titulo: "Información incompleta", nota: "", cuerpo: `<ul class="frases">${[...new Set(Object.values(d).filter((y) => y?.error).map((y) => y.error.message))].map((t) => `<li>${e(t)}</li>`).join("")}</ul>` };
  return null;
}

export const panorama = { cargar, pintar, dialogo, recargaCon: ["dias"] };
