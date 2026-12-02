import test from "node:test";
import assert from "node:assert/strict";
import { cambio, cumplimientoGeneral, estadoMaquila, evolucion, hastaLaMismaHora, novedades, rangoPrevio, vehiculosDe } from "../public/js/resumen.js";
import { diaOperativo } from "../public/js/calculo.js";

const config = { limitePatio: 120, tipologias: [{ id: "x", tiempos: { Cargue: { meta: 60 } } }] };
const veh = (dia, min, extra) => ({ placa: "AAA111", canal: "3PD", tipo: "Cargue", tipologia: "x", horaEntrada: `${dia}T08:00`, horaSalida: `${dia}T10:00`, historial: [{ fecha: `${dia}T08:00`, tipo: "entrada", ubicacion: "Muelle 1" }, { fecha: `${dia}T08:${min}`, tipo: "salida" }], ...extra });
const datos = (dia, vehiculos) => ({ corte: 6, desde: dia, hasta: dia, config, vehiculos });
const dia = "2026-11-20", r = { desde: dia, hasta: dia };

test("periodo anterior de igual duración", () => {
  assert.deepEqual(rangoPrevio({ desde: "2026-11-24", hasta: "2026-11-30" }), { desde: "2026-11-17", hasta: "2026-11-23" });
  assert.equal(cambio(12, 10), 20);
  assert.equal(cambio(5, 0), null);
  assert.equal(cambio(null, 5), null);
});

test("hoy se compara con ayer hasta la misma hora", () => {
  const ahora = Date.parse("2026-12-01T10:00:00-05:00"), hoy = { desde: "2026-12-01", hasta: "2026-12-01" };
  const l = hastaLaMismaHora([veh("2026-11-30", 30, { horaSalida: "2026-11-30T09:00" }), veh("2026-11-30", 30, { horaSalida: "2026-11-30T15:00" }), veh("2026-11-30", 30, { horaEntrada: "2026-11-30T14:00" })], hoy, ahora);
  assert.deepEqual(l.map((v) => v.horaSalida), ["2026-11-30T09:00", null]);
});

test("vehículos: solo su canal, sin cancelados en las cifras", () => {
  const x = vehiculosDe(datos(dia, [veh(dia, 50), veh(dia, 59, { historial: [{ fecha: `${dia}T08:00`, tipo: "entrada", ubicacion: "Muelle 1" }, { fecha: `${dia}T12:00`, tipo: "salida" }] }), veh(dia, 10, { canal: "Otro" }), veh(dia, 10, { cancelado: true })]), null, "3PD", r);
  assert.deepEqual([x.entradas, x.salidas, x.cancelados, x.meta.pct, x.cambioEntradas], [2, 2, 1, 50, null]);
});

test("cumplimiento general: promedia lo que hay y nunca inventa", () => {
  const c = { mfr: { cumplimiento: 90, programadoCajas: 10 } }, v3 = { meta: { pct: 50 } };
  assert.equal(cumplimientoGeneral({ c }, v3).valor, 70);
  assert.equal(cumplimientoGeneral({ c: { error: {} } }, v3).valor, 50);
  assert.equal(cumplimientoGeneral({}, { meta: { pct: null } }).valor, null);
});

test("Maquila: el día en curso se juzga a la última hora, no contra el día entero", () => {
  const hoy = { desde: diaOperativo(), hasta: diaOperativo() }, c = { mfr: { programadoCajas: 100, fabricadoCajas: 10, cumplimiento: 10, semaforo: "ROJO" } };
  assert.equal(estadoMaquila(c, { cierre: { estado: "CUMPLE", realCajas: 10, objetivoCajas: 10 } }, hoy).nivel, "bueno");
  assert.equal(estadoMaquila(c, { cierre: null }, hoy), null);
  assert.equal(estadoMaquila(c, null, r).nivel, "malo");
  assert.equal(estadoMaquila({ mfr: { programadoCajas: 0 } }, null, r), null);
});

test("novedades: ordenadas por gravedad; un error de conexión no es novedad", () => {
  const l = novedades({ c: { error: {} }, a: { total: { excede: true, porcentaje: 2 }, maximoPorcentaje: 1 }, r: { porEstado: { EN_RECTIFICACION: 1, RECHAZADA: 2 } } }, r);
  assert.deepEqual(l.map((x) => x.gravedad), ["alta", "media", "baja"]);
  assert.deepEqual(novedades({ c: { error: {} }, v: { error: {} } }, r), []);
});

test("evolución: un punto por día y los días sin dato quedan vacíos", () => {
  const p = evolucion({ porDia: [{ fechaOperativa: `${dia}T00:00:00.000Z`, programadoCajas: 10, cumplimiento: 90 }, { fechaOperativa: "2026-11-21", programadoCajas: 0, cumplimiento: null }] }, datos(dia, [veh(dia, 50)]), { desde: dia, hasta: "2026-11-21" });
  assert.deepEqual(p, [{ dia, mq: 90, tpd: 100 }, { dia: "2026-11-21", mq: null, tpd: null }]);
});
