/* CAPACIDAD: la misma hoja para Maquila y 3PD (indicadores, ocupación, comparativo por mes e inconvenientes). */
import { cifra, cifras, dec, dur, e, estado, falla, fecha, fechaHora, num, panel, pct, plan, tabla, vacio } from "../ui.js";
import { barras, columnas } from "../graficas.js";
import { icono } from "../iconos.js";
import { juntar } from "./maquila.js";
import { dialogoJ3, situacionTexto } from "./vehiculos.js";
import { dialogoAlmacen, totalDe, totalPosiciones } from "./inicio.js";
import { conOtroCanal, diaOperativo, metaMuelle, nombreTipologia, sumarDias, tiempos } from "../calculo.js";
import { capacidad3pd, capacidadMaquila, meses3pd, mesesMaquila, resumenCobertura, tramosDeMeses, vehiculosMqPorDia } from "../capacidad.js";

const MES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const mes = (t) => `${MES[Number(t.slice(5)) - 1]} ${t.slice(0, 4)}`, mesCorto = (t) => MES[Number(t.slice(5)) - 1];
const ent = (n) => (n === null || n === undefined ? "Sin dato" : pct(Math.round(n)));
const cuando = (r) => (r.desde === r.hasta ? fecha(r.hasta) : `${fecha(r.desde)} al ${fecha(r.hasta)}`);

/* ---------- la hoja común ---------- */
const cabecera = (titulo, sub, nota) => `<header class="hoja-titulo"><p>${e(titulo)}. ${e(sub)}.</p><small>${e(nota)}</small></header>`;

const kpi = (ic, titulo, valor, nota = "", clave = "", clase = "") => {
  const dentro = `${icono(ic)}<span class="kpi-t">${e(titulo)}</span><span class="kpi-v"><b>${e(valor)}</b>${nota ? `<small>${e(nota)}</small>` : ""}</span>`;
  return clave ? `<button type="button" class="kpi ${clase}" data-dialogo="${clave}">${dentro}</button>` : `<div class="kpi quieta ${clase}">${dentro}</div>`;
};

const variacion = (v) => (v === null || v === undefined ? '<span class="tenue">Sin dato</span>' : `<span class="tend ${v > 0 ? "bien" : v < 0 ? "mal" : "plano"}">${v > 0 ? "▲ +" : v < 0 ? "▼ −" : ""}${Math.abs(v)} %</span>`);

/* filas: [{ nombre, v: mes → HTML }] con los meses en columnas, como el capacity de PepsiCo. */
const comparativo = (meses, filas) => `<div class="tabla"><table class="por-mes"><thead><tr><th scope="col">Concepto</th>${meses.map((m) => `<th scope="col" class="n">${mes(m.mes)}</th>`).join("")}</tr></thead><tbody>${filas.map((f) => `<tr><th scope="row">${e(f.nombre)}</th>${meses.map((m) => `<td class="n">${f.v(m)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;

const problema = (titulo, n, detalle, clave, href) => {
  const dentro = `${icono("alerta")}<span><b>${e(titulo)}</b>${detalle ? `<small>${e(detalle)}</small>` : ""}</span><em>${e(n)}</em>`;
  return href ? `<a class="novedad medio" href="#/${href}">${dentro}</a>` : clave ? `<button type="button" class="novedad medio" data-dialogo="${clave}">${dentro}</button>` : `<div class="novedad medio">${dentro}</div>`;
};

/* Meses: cambian poco y pesan; se guardan 10 min por fecha. */
const copias = new Map();
export function olvidarMeses() { copias.clear(); }
function guardado(llave, leer) {
  const c = copias.get(llave);
  if (c && Date.now() - c.en < 600_000) return c.datos;
  const datos = leer();
  copias.set(llave, { en: Date.now(), datos });
  datos.catch(() => copias.delete(llave));
  return datos;
}

/* ---------- Maquila ---------- */
const tablaPlanMq = (q) => tabla([
  { t: "Operación", v: (t) => `<b>${e(t.nombre)}</b><small>${e(t.detalle.join(". "))}</small>` },
  { t: "Capacidad", c: "n", v: (t) => `${t.min} a ${t.max}` },
  { t: q.soloHoy ? "Hoy" : "Real", c: "n", v: (t) => (t.promedio === null ? "Sin dato" : q.soloHoy ? num(t.promedio) : estado(t.nivel, dec(t.promedio))) }], q.tipos, "");
const maquila = {
  cargar: (api, r, { perfil }) => juntar({
    cap: api.maquila("capacidad", r), c: api.maquila("cumplimiento", r),
    meses: guardado(`mq${r.hasta}`, () => Promise.all(tramosDeMeses(r.hasta, 6, 1).map((t) => api.maquila("cumplimiento", t))).then((l) => mesesMaquila(l.flatMap((x) => x.porDia), r.hasta))),
    ...(perfil.secciones.includes("mq.averias") ? { a: api.maquila("averias", r) } : {}),
    ...(perfil.secciones.includes("mq.remisiones") ? { rem: api.maquila("remisiones", r) } : {}),
    ...(perfil.secciones.includes("mq.inventario") ? { i: api.maquila("inventario", r) } : {}),
    ...(perfil.secciones.includes("mq.vehiculos") ? { vm: api.vehiculos("mq", r) } : {}),
  }),

  pintar(d, { rango }) {
    const k = d.cap.error ? null : capacidadMaquila(d.cap), c = d.c.error ? null : d.c;
    const q = d.vm && !d.vm.error ? vehiculosMqPorDia(d.vm) : null;
    const dias = k ? d.cap.dias.length : 0, recorte = k && d.cap.dias.length && d.cap.dias[0].dia > rango.desde;
    const nota = recorte ? `Capacidad: últimos ${dias} días del periodo. Producción: ${cuando(rango)}.` : cuando(rango);
    const probl = [];
    if (c) {
      if (c.mfr.faltanteCajas > 0) probl.push(problema("Cajas que faltaron", num(c.mfr.faltanteCajas), `de ${num(c.mfr.programadoCajas)} programadas`, "", "mq.cumplimiento"));
      for (const m of c.motivos.slice(0, 4)) probl.push(problema(m.texto, m.veces, "motivo del faltante, registrado al cerrar el turno", "", "mq.cumplimiento"));
    }
    if (d.a && !d.a.error) for (const x of d.a.porCausal.slice(0, 2)) probl.push(problema(`Avería: ${x.nombre}`, dec(x.averiada), `${pct(x.participacion)} de lo averiado`, "", "mq.averias"));
    if (d.rem && !d.rem.error && d.rem.porEstado.RECHAZADA) probl.push(problema("Remisiones rechazadas", num(d.rem.porEstado.RECHAZADA), "por el OPA", "", "mq.remisiones"));
    if (d.i && !d.i.error) { const n = d.i.alertas.filter((x) => x.gravedad === "CRITICA").length; if (n) probl.push(problema("Materiales que no alcanzan", num(n), "para lo programado", "", "mq.inventario")); }
    if (k?.personal && k.personal.cobertura < 100) probl.push(problema("Personal por debajo de lo requerido", ent(k.personal.cobertura), `${num(k.personal.cubiertas)} de ${num(k.personal.requeridas)} personas`, "", ""));
    const errores = [...new Set(Object.values(d).filter((x) => x?.error).map((x) => x.error.message))];
    return `<div class="hoja">${cabecera("Capacidad y producción", "Maquila, planta Santo Domingo", nota)}
      ${errores.map((t) => falla({ message: t })).join("")}
      <div class="kpis">
        ${k ? kpi("reloj", "Ocupación de líneas", ent(k.ocupacion), `${num(d.cap.lineasActivas)} líneas activas`, "lineas") : ""}
        ${k ? kpi("caja", "Capacidad máxima", plan(k.maximo), k.maximo ? "cajas" : "", "lineas") : ""}
        ${c ? kpi("remision", "Programado", plan(c.mfr.programadoCajas), c.mfr.programadoCajas ? "cajas" : "") : ""}
        ${c ? kpi("fabrica", "Realizado", num(c.mfr.fabricadoCajas), "cajas") : ""}
        ${c ? kpi("check", "Cumplimiento", ent(c.mfr.cumplimiento), `meta ${pct(c.meta)}`, "", "verde") : ""}
        ${q ? kpi("camion", "Vehículos por día", q.tipos.every((t) => t.promedio !== null) ? dec(q.tipos.reduce((a, t) => a + t.promedio, 0)) : "Sin dato", `capacidad ${q.tipos.reduce((a, t) => a + t.min, 0)} a ${q.tipos.reduce((a, t) => a + t.max, 0)}`, "vehmq") : ""}
      </div>
      <div class="rejilla">
        ${k ? panel("Horas requeridas y disponibles", k.dias.some((x) => x.hay) ? columnas(k.dias.map((x) => ({ x: fecha(x.dia), v: x.requeridas, ref: x.disponibles, tip: `${fecha(x.dia)}: ${dec(x.requeridas)} h programadas de ${dec(x.disponibles)} h. Ocupación ${ent(x.ocupacion)}` })), { formato: (v) => `${dec(v)} h`, compacta: true, nombreV: "Horas de línea programadas", nombreRef: "Horas disponibles", aria: "Horas requeridas y disponibles por día" }) : vacio("No hay programación cargada en esos días."), { nota: "Horas de los turnos por cada línea activa." }) : ""}
        ${k ? panel("Ocupación por línea", k.lineas.length ? barras(k.lineas.map((l) => ({ nombre: l.nombre, v: l.ocupacion, nota: `${dec(l.horas)} h`, tip: `${l.nombre}: ${num(l.programado)} cajas programadas, máximo ${num(l.maximo)}` })).sort((a, b) => b.v - a.v), { formato: ent }) : vacio("Sin líneas programadas.")) : ""}
        ${!d.meses.error ? panel("Programado y realizado por mes", !d.meses.some((m) => m.programado || m.realizado) ? vacio("No hay producción en estos seis meses.") : columnas(d.meses.map((m) => ({ x: mesCorto(m.mes), v: m.realizado, ref: m.programado, tip: `${mes(m.mes)}: ${num(m.realizado)} cajas realizadas de ${num(m.programado)}. ${ent(m.cumplimiento)}` })), { compacta: true, nombreV: "Realizado", nombreRef: "Programado", aria: "Programado y realizado por mes" })) : ""}
        ${q ? panel("Vehículos contra la capacidad diaria", tablaPlanMq(q), { nota: q.soloHoy ? "Hoy va a medias." : `Promedio de ${num(q.dias)} ${q.dias === 1 ? "día cerrado" : "días cerrados"}. Verde: dentro; amarillo: por debajo; rojo: por encima.` }) : ""}
        ${panel("Inconvenientes", probl.length ? `<div class="lista">${probl.join("")}</div>` : vacio(errores.length ? "No hay información para mostrar." : "No se registraron inconvenientes en el periodo."), { nota: cuando(rango) })}
        ${k ? panel("Por turno", tabla([{ t: "Turno", v: (t) => `<b>${e(t.nombre)}</b>` }, { t: "Capacidad", c: "n", v: (t) => num(t.maximo) }, { t: "Programado", c: "n", v: (t) => num(t.programado) }, { t: "Realizado", c: "n", v: (t) => num(t.realizado) }, { t: "Cumplimiento", c: "n", v: (t) => ent(t.cumplimiento) }], k.turnos, "Sin turnos programados."), { nota: "Cajas. El realizado es lo aprobado por el OPA." }) : ""}
        ${c ? panel("Por tipo de armado", tabla([{ t: "Armado", v: (t) => `<b>${e(t.nombre)}</b>` }, { t: "Programado", c: "n", v: (t) => num(t.programadoCajas) }, { t: "Realizado", c: "n", v: (t) => num(t.fabricadoCajas) }, { t: "Cumplimiento", c: "n", v: (t) => ent(t.cumplimiento) }], c.porArmado, "Sin armados en el periodo.")) : ""}
        ${!d.meses.error ? panel("Comparativo por mes", comparativo(d.meses, [
          { nombre: "Programado (cajas)", v: (m) => plan(m.programado) }, { nombre: "Realizado (cajas)", v: (m) => `<b>${num(m.realizado)}</b>` }, { nombre: "Cumplimiento", v: (m) => ent(m.cumplimiento) },
          { nombre: "Cajas por día", v: (m) => num(m.porDia) }, { nombre: "Variación por día contra el mes anterior", v: (m) => variacion(m.variacion) }]), { clase: "ancho", nota: "Cajas por día y variación cuentan solo días cerrados con programación." }) : ""}
      </div></div>`;
  },

  dialogo(clave, d) {
    if (clave === "vehmq" && d.vm && !d.vm.error) {
      const q = vehiculosMqPorDia(d.vm);
      return { titulo: "Vehículos de Maquila por día", nota: `Capacidad por día: ${q.tipos.map((t) => `${t.nombre} ${t.min} a ${t.max} (${t.detalle.join("; ")})`).join(". ")}. Un vehículo de cargue y descargue cuenta en los dos.${q.soloHoy ? "" : ` Días dentro de la capacidad: ${q.tipos.map((t) => `${t.nombre.toLowerCase()} ${num(t.dentro)} de ${num(t.dias)}`).join(", ")}.`}`,
        cuerpo: tabla([{ t: "Día", v: (x) => `<b>${e(fecha(x.dia))}</b>${x.enCurso ? "<small>va a medias</small>" : ""}` },
          ...q.tipos.map((t) => ({ t: t.nombre, c: "n", v: (x) => (x.enCurso ? num(x[t.tipo]) : estado(x[t.tipo] > t.max ? "malo" : x[t.tipo] < t.min ? "medio" : "bueno", num(x[t.tipo]))) }))], [...q.porDia].reverse(), "No hay días en el periodo.") };
    }
    if (clave !== "lineas" || d.cap.error) return null;
    const k = capacidadMaquila(d.cap);
    return { titulo: "Capacidad por línea", nota: "Ocupación: horas programadas sobre las horas de los turnos. Capacidad máxima: cajas por hora del bloque por sus horas, antes de la eficiencia.", cuerpo: tabla([{ t: "Línea", v: (l) => `<b>${e(l.nombre)}</b>` }, { t: "Horas", c: "n", v: (l) => dec(l.horas) }, { t: "Ocupación", c: "n", v: (l) => ent(l.ocupacion) }, { t: "Capacidad", c: "n", v: (l) => num(l.maximo) }, { t: "Programado", c: "n", v: (l) => num(l.programado) }, { t: "Uso", c: "n", v: (l) => ent(l.maximo ? (l.programado / l.maximo) * 100 : null) }], k.lineas, "Sin líneas programadas.") };
  },
};

/* ---------- 3PD ---------- */
const unidadDe = (s) => (s.unidad === "CARTON" ? "cajas" : String(s.unidad || "").toLowerCase());
const enDias = (n) => `${dec(n)} ${Math.round(n * 10) === 10 ? "día" : "días"}`;
/* Frente a la meta: cuántos días sobran por encima de la meta, o que está dentro. */
const frenteMeta = (s, meta) => (s.cobertura === null ? estado("normal", "No salió en el periodo")
  : s.cobertura > meta ? estado("malo", `${enDias(s.cobertura - meta)} de más`) : estado("bueno", "Dentro de la meta"));
const tablaCobertura = (l, meta, corta = false) => tabla([
  { t: "SKU", v: (s) => `<b>${e(s.codigo)}</b><small>${e(s.nombre)}</small>` },
  ...(corta ? [] : [
    { t: "Hay hoy", c: "n", v: (s) => `${num(Math.round(s.saldo))} <small>${e(unidadDe(s))}</small>` },
    { t: "Sale por día", c: "n", v: (s) => `${dec(s.porDia)} <small>${e(unidadDe(s))}</small>` }]),
  { t: "Alcanza para", c: "n", v: (s) => (s.cobertura === null ? "Sin salidas" : enDias(s.cobertura)) },
  { t: `Meta: ${dec(meta)} días o menos`, v: (s) => frenteMeta(s, meta) }], l, "No hay inventario de J3 en el WMS.");
/* Lo mismo dicho en palabras, para quien no conoce el indicador. */
const explicaCobertura = (meta, dd) => `Cuántos días alcanza lo que hay hoy en J3 si se sigue despachando como en los últimos ${num(dd)} días. La meta es ${dec(meta)} días o menos por SKU: si un SKU pasa de ${dec(meta)} días, hay más producto del que sale y ocupa posiciones de más.`;
/* Los que entraron en los dos días de antes: pudieron amanecer en un muelle dentro del periodo. */
async function vispera(api, r, perfil) {
  const antes = { desde: sumarDias(r.desde, -2), hasta: sumarDias(r.desde, -1) };
  const l = await Promise.all(["3pd", ...(perfil.secciones.includes("mq.vehiculos") ? ["mq"] : [])].map((s) => api.vehiculos(s, antes)));
  return l.flatMap((x) => x.vehiculos);
}
const deMas = (d) => ({ extra: d.vm && !d.vm.error ? d.vm.vehiculos : [], previos: Array.isArray(d.previos) ? d.previos : [] });

const tpd = {
  cargar: (api, r, { perfil }, lectura = api.vehiculos("3pd", r)) => juntar({
    v: lectura,
    previos: vispera(api, r, perfil),
    alm: totalPosiciones(lectura).then((t) => api.almacenamiento(t)),
    cob: guardado("cobertura", () => api.cobertura()),
    ...(perfil.secciones.includes("mq.vehiculos") ? { vm: api.vehiculos("mq", r) } : {}),
    meses: guardado(`3pd${r.hasta}`, () => Promise.all(tramosDeMeses(r.hasta).map((t) => api.vehiculos("3pd", t))).then((l) => {
      const unicos = new Map(l.flatMap((x) => x.vehiculos).map((x) => [x.id, x])); // los activos vienen en todos los tramos
      return meses3pd([...unicos.values()], l[0].config, l[0].corte, r.hasta);
    })),
  }),

  pintar(d, { rango }) {
    if (d.v.error) return falla(d.v.error);
    const cob = d.cob && !d.cob.error ? resumenCobertura(d.cob) : null;
    const conMq = d.vm && !d.vm.error, k = capacidad3pd(d.v, deMas(d).extra, deMas(d).previos), dias = k.porDia.length, hoyDentro = rango.hasta === diaOperativo();
    return `<div class="hoja">${cabecera("Capacidad y despachos", "3PD, bodega J3", cuando(rango))}
      <div class="kpis">
        ${kpi("bodega", "Ocupación J3 ahora", ent(k.j3.pct), `${num(k.j3.ocupados)} de ${num(k.j3.total)} muelles`, "j3")}
        ${d.alm && !d.alm.error ? kpi("caja", "Posiciones ocupadas", ent(d.alm.pct), `${num(d.alm.ocupadas)} de ${num(d.alm.total)}, ${num(d.alm.libres)} libres`, "almacen") : kpi("caja", "Posiciones ocupadas", "Sin dato", `${num(totalDe(d.v))} en total, faltan las ocupadas`, "almacen")}
        ${kpi("reloj", "Ocupación del periodo", ent(k.muelles.general), conMq ? "muelles, 3PD y Maquila" : "muelles, solo 3PD", "ocupacion")}
        ${kpi("calendario", "Capacidad diaria usada", k.usoDiario === null ? "Sin configurar" : ent(k.usoDiario), k.capacidad ? `${dec(k.entradas / dias)} de ${num(k.capacidad)} vehículos` : "", "capacidad")}
        ${kpi("camion", "Vehículos despachados", num(k.despachados), `de ${num(k.entradas)} que entraron`, "despachados")}
        ${kpi("check", "Menos de 4 h en muelle", ent(k.meta.pct), k.meta.conMeta ? `${num(k.meta.enMeta)} de ${num(k.meta.conMeta)}` : "sin salidas", "muelle", "verde")}
        ${cob ? kpi("caja", "Días de inventario", cob.total === null ? "Sin dato" : enDias(cob.total), cob.total === null ? `meta ${dec(cob.meta)} días o menos` : cob.total > cob.meta ? `${enDias(cob.total - cob.meta)} sobre la meta de ${dec(cob.meta)}` : `meta ${dec(cob.meta)} días o menos`, "cobertura", cob.total !== null && cob.total <= cob.meta ? "verde" : "") : kpi("caja", "Días de inventario", "Sin dato", "sin conexión con el WMS")}
      </div>
      <div class="rejilla">
        ${panel("Despachados por día", dias > 1 ? columnas(k.porDia.map((x) => ({ x: fecha(x.dia), v: x.despachados, ref: k.capacidad || x.entradas, tip: `${fecha(x.dia)}: ${x.despachados} despachados de ${x.entradas} que entraron${k.capacidad ? `. Capacidad ${k.capacidad}` : ""}` })), { compacta: true, nombreV: "Despachados", nombreRef: k.capacidad ? "Capacidad diaria" : "Entraron", aria: "Vehículos despachados por día" }) : tabla([{ t: "Día", v: (x) => e(fecha(x.dia)) }, { t: "Entraron", c: "n", v: (x) => num(x.entradas) }, { t: "Despachados", c: "n", v: (x) => num(x.despachados) }, { t: "Adentro", c: "n", v: (x) => num(x.entradas - x.despachados) }], k.porDia, ""), { nota: hoyDentro ? "El día en curso va a medias." : "" })}
        ${panel("Ocupación por muelle", barras(k.muelles.lista.map((m) => ({ nombre: `Muelle ${m.n}`, v: m.ocupacion, nota: dur(m.minutos), tip: `Muelle ${m.n}: ocupado ${dur(m.minutos)}` })), { formato: ent }), { nota: `Tiempo ocupado sobre el transcurrido. ${conMq ? "Incluye Maquila." : "No incluye los vehículos de Maquila."}` })}
        ${!d.meses.error ? panel("Entradas y despachados por mes", !d.meses.some((m) => m.entradas) ? vacio("No hay vehículos en estos seis meses.") : columnas(d.meses.map((m) => ({ x: mesCorto(m.mes), v: m.despachados, ref: m.entradas, tip: `${mes(m.mes)}: ${num(m.despachados)} despachados de ${num(m.entradas)}` })), { compacta: true, nombreV: "Despachados", nombreRef: "Entraron", aria: "Entradas y despachados por mes" })) : panel("Entradas y despachados por mes", falla(d.meses.error))}
        ${cob ? panel("Días de inventario por SKU", `<p class="explica">${e(explicaCobertura(cob.meta, d.cob.dias))}</p>${cifras(
          cifra("Con días de más", `${num(cob.sobre)} SKU`, `más de ${dec(cob.meta)} días`),
          cifra("Dentro de la meta", `${num(cob.enMeta)} SKU`, `${dec(cob.meta)} días o menos`),
          ...(cob.sinSalidas ? [cifra("Sin salidas", `${num(cob.sinSalidas)} SKU`, `no salieron en ${num(d.cob.dias)} días`)] : []))}${tablaCobertura(cob.skus.slice(0, 8), cob.meta, true)}<button type="button" class="enlace" data-dialogo="cobertura">Ver los ${num(cob.skus.length)} SKU con lo que hay y lo que sale</button>`, { nota: `Primero los que tienen más días. Salidas del ${fecha(d.cob.desde)} al ${fecha(sumarDias(d.cob.hasta, -1))}.` }) : ""}
        ${panel("Inconvenientes", k.inconvenientes.length ? `<div class="lista">${k.inconvenientes.map((x) => problema(x.nombre, num(x.lista.length), "Ver los vehículos", `inc:${x.clave}`)).join("")}</div>` : vacio("No se registraron inconvenientes en el periodo."), { nota: cuando(rango) })}
        ${panel("Por tipo de operación", tabla([{ t: "Operación", v: (t) => `<b>${t.tipo === "Ambos" ? "Cargue y descargue" : t.tipo}</b>` }, { t: "Entraron", c: "n", v: (t) => num(t.entradas) }, { t: "Despachados", c: "n", v: (t) => num(t.despachados) }, { t: "Promedio en muelle", c: "n", v: (t) => dur(t.promedio) }], k.tipos, ""), { clase: "doble" })}
        ${!d.meses.error ? panel("Comparativo por mes", comparativo(d.meses, [
          { nombre: "Entraron", v: (m) => num(m.entradas) }, { nombre: "Despachados", v: (m) => `<b>${num(m.despachados)}</b>` }, { nombre: "Menos de 4 h en muelle", v: (m) => ent(m.meta) }, { nombre: "A la hora de su cita", v: (m) => ent(m.citas) },
          { nombre: "Despachados por día", v: (m) => dec(m.porDia) }, { nombre: "Variación por día contra el mes anterior", v: (m) => variacion(m.variacion) }]), { clase: "ancho", nota: "Despachados por día y variación cuentan solo días cerrados con movimiento." }) : ""}
      </div></div>`;
  },

  dialogo(clave, d) {
    if (d.v.error) return null;
    const k = capacidad3pd(d.v, deMas(d).extra, deMas(d).previos), conf = d.v.config;
    const lista = (l, vacia, motivo) => tabla([{ t: "Placa", v: (v) => `<b>${e(v.placa)}</b>` }, { t: "Tipo", v: (v) => `${e(v.tipo)}<small>${e(nombreTipologia(v, conf))}</small>` }, { t: "Cita", v: (v) => e(v.programado ? fechaHora(v.horaProgramacion) : "Sin cita") }, { t: "Entrada", v: (v) => e(v.cancelado && !v.llegoCancelado ? "No llegó" : fechaHora(v.horaEntrada)) },
      { t: "Patio", c: "n", v: (v) => dur(tiempos(v).patio) }, { t: "Muelle", c: "n", v: (v) => { const m = metaMuelle(v, conf); return `${dur(tiempos(v).muelle)}${tiempos(v).muelle >= m ? "<small>4 h o más</small>" : ""}`; } }, motivo ? { t: "Motivo", v: (v) => e(v.motivoCancelacion === undefined ? "No disponible" : v.motivoCancelacion || "Sin registrar") } : { t: "Estado", v: situacionTexto }], l, vacia);
    if (clave === "despachados") return { titulo: "Vehículos despachados", nota: `${num(k.despachados)} de ${num(k.entradas)} que entraron.`, cuerpo: lista(k.lista.filter((v) => v.horaSalida), "Todavía no se ha despachado ninguno.") };
    if (clave === "muelle") return { titulo: "Pasaron 4 horas en muelle", nota: "Del que más tardó al que menos. El máximo es 4 horas.", cuerpo: lista(k.lista.filter((v) => v.horaSalida && tiempos(v).muelle >= metaMuelle()).sort((a, b) => tiempos(b).muelle - tiempos(a).muelle), "Ninguno pasó 4 horas en muelle.") };
    if (clave === "j3") return dialogoJ3(conOtroCanal(d.v, d.vm));
    if (clave === "almacen") return dialogoAlmacen(d.alm);
    if (clave === "ocupacion") return { titulo: "Ocupación del periodo", nota: "Tiempo con vehículo sobre el tiempo transcurrido. Dos vehículos a la vez en el mismo muelle cuentan una sola vez.", cuerpo: tabla([{ t: "Muelle", v: (m) => `<b>${e(m.n)}</b>` }, { t: "Tiempo ocupado", c: "n", v: (m) => dur(m.minutos) }, { t: "Ocupación", c: "n", v: (m) => ent(m.ocupacion) }], k.muelles.lista, "") };
    if (clave === "cobertura" && d.cob && !d.cob.error) {
      const cob = resumenCobertura(d.cob);
      return { titulo: `Días de inventario por SKU (meta: ${dec(cob.meta)} días o menos)`, nota: `${explicaCobertura(cob.meta, d.cob.dias)} Cálculo: lo que hay hoy en Iztech dividido entre lo que salió por día del ${fecha(d.cob.desde)} al ${fecha(sumarDias(d.cob.hasta, -1))}. Toda la bodega junta alcanza para ${cob.total === null ? "sin dato" : enDias(cob.total)} (en cajas).${d.cob.truncado ? " El WMS devolvió demasiadas filas y se leyó solo una parte." : ""}`, cuerpo: tablaCobertura(cob.skus, cob.meta) };
    }
    if (clave === "capacidad") {
      const dato = (t, v) => `<div><dt>${e(t)}</dt><dd>${v}</dd></div>`, alm = d.alm && !d.alm.error ? d.alm : null, total = totalDe(d.v);
      return { titulo: "Capacidad de la bodega", nota: `Ubicaciones totales y vehículos por día se configuran en RECEPCION-INLO (Configuración de J3).${alm ? ` Ocupadas: estibas de almacenamiento del inventario de Iztech${alm.fecha ? `, corte del ${fecha(alm.fecha)}` : ""}.` : ""}`,
        cuerpo: `<dl class="ficha-vehiculo">${dato("Ubicaciones totales", total ? num(total) : "Sin configurar")}${dato("Ubicaciones ocupadas", alm ? `${num(alm.ocupadas)} (${ent(alm.pct)})` : "Sin dato")}${dato("Ubicaciones libres", alm ? num(alm.libres) : "Sin dato")}${dato("Muelles", num(k.muelles.lista.length))}
          ${dato("Vehículos por día", k.capacidad ? `${num(k.capacidad)} vehículos` : "Sin configurar")}${dato("Promedio por día", `${dec(k.entradas / k.porDia.length)} vehículos`)}${dato("Pico adentro a la vez", `${num(k.pico)} vehículos`)}</dl>` };
    }
    if (clave.startsWith("inc:")) { const x = k.inconvenientes.find((y) => y.clave === clave.slice(4)); return x ? { titulo: x.nombre, nota: "", cuerpo: lista(x.lista, "", ["cancelado", "nollego"].includes(x.clave)) } : null; }
    return null;
  },
};

export const vistasCapacidad = { "mq.capacidad": maquila, "3pd.capacidad": tpd };
