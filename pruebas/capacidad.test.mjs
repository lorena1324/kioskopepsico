import test from "node:test";
import assert from "node:assert/strict";
import { capacidad3pd, capacidadMaquila, inicioDeMes, meses3pd, mesesMaquila, ocupacionJ3, ocupacionMuelles, picoSimultaneo, ratosEnMuelle, tramosDeMeses } from "../public/js/capacidad.js";
import { ASIGNABLES, ROLES, SECCIONES } from "../public/js/config.js";

const dia = "2026-11-20", fin = Date.parse("2026-11-21T06:00:00-05:00");
const v = (id, n, a, b, extra) => ({ id, placa: id, canal: "3PD", tipo: "Cargue", tipologia: "x", horaEntrada: `${dia}T${a}`, horaSalida: b && `${dia}T${b}`, historial: [{ fecha: `${dia}T${a}`, tipo: "entrada", ubicacion: `Muelle ${n} - A` }, ...(b ? [{ fecha: `${dia}T${b}`, tipo: "salida" }] : [])], ...extra });
const datos = (vehiculos, config = {}) => ({ corte: 6, desde: dia, hasta: dia, muellesOtroCanal: [], config: { muelles: 2, primerMuelle: 1, limitePatio: 120, tipologias: [{ id: "x", tiempos: { Cargue: { meta: 60 } } }], ...config }, vehiculos });

test("seis meses en dos tramos de máximo 93 días, sin huecos", () => {
  assert.deepEqual(tramosDeMeses("2026-12-01"), [{ desde: "2026-07-01", hasta: "2026-09-30" }, { desde: "2026-10-01", hasta: "2026-12-01" }]);
  assert.deepEqual(tramosDeMeses("2027-02-28"), [{ desde: "2026-09-01", hasta: "2026-11-30" }, { desde: "2026-12-01", hasta: "2027-02-28" }]);
  for (let m = 1; m <= 12; m++) for (const t of tramosDeMeses(`2027-${String(m).padStart(2, "0")}-28`)) assert.ok((Date.parse(t.hasta) - Date.parse(t.desde)) / 864e5 + 1 <= 93);
  assert.equal(inicioDeMes("2027-01-15", 1), "2026-12-01");
});

test("el mes que empieza se compara por día cerrado, no por su total", () => {
  const p = [["2026-11-10", 100, 80], ["2026-11-11", 100, 120], ["2026-12-01", 100, 130], ["2026-12-02", 100, 5]].map(([fechaOperativa, programadoCajas, fabricadoCajas]) => ({ fechaOperativa, programadoCajas, fabricadoCajas }));
  const l = mesesMaquila(p, "2026-12-02", "2026-12-02");
  assert.deepEqual(l.slice(-2).map((m) => [m.mes, m.realizado, m.porDia, m.variacion]), [["2026-11", 200, 100, null], ["2026-12", 135, 130, 30]]);
});

test("meses 3PD: sin cancelados ni otros canales", () => {
  const l = meses3pd([v("a", 1, "08:00", "08:50"), v("b", 1, "09:00", "13:00"), v("c", 1, "09:00", "11:00", { canal: "Otro" }), v("d", 1, "09:00", "11:00", { cancelado: true })], datos([]).config, 6, "2026-11-30", "2026-12-01");
  assert.deepEqual([l.at(-1).entradas, l.at(-1).despachados, l.at(-1).meta, l.at(-1).porDia], [2, 2, 50, 2]);
});

test("ocupación: el mismo muelle no suma doble y se recorta al periodo", () => {
  const o = ocupacionMuelles(datos([v("a", 1, "08:00", "12:00"), v("b", 1, "10:00", "14:00"), v("c", 1, "04:00", "07:00")]), [], fin);
  assert.deepEqual(o.lista.map((m) => m.minutos), [420, 0, 0, 0, 0, 0, 0]); // 6-7 y 8-14; J3 tiene 7 muelles
  assert.equal(Math.round(o.general * 10) / 10, 4.2);
  const r = ratosEnMuelle({ horaSalida: `${dia}T12:00`, historial: [{ fecha: `${dia}T08:00`, tipo: "entrada", ubicacion: "Patio" }, { fecha: `${dia}T09:00`, tipo: "ubicacion", ubicacion: "Muelle 3" }, { fecha: `${dia}T10:00`, tipo: "ubicacion", ubicacion: "Muelle 4 - B" }, { fecha: `${dia}T12:00`, tipo: "salida" }] });
  assert.deepEqual(r.map((x) => [x.n, (x.fin - x.ini) / 6e4]), [["3", 60], ["4", 120]]);
});

test("nivel de J3: muelles ocupados por cualquier canal, una sola vez", () => {
  const en = (id, n) => v(id, n, "08:00", null, { ubicacion: "Muelle", numeroMuelle: n });
  const d = { ...datos([en("a", 1), en("b", 1), v("c", 2, "08:00", "09:00"), v("p", 3, "08:00", null, { ubicacion: "Patio" })], { muelles: 4 }), muellesOtroCanal: ["3", null] };
  const j = ocupacionJ3(d);
  assert.deepEqual([j.ocupados, j.libres, j.total, j.pct], [2, 5, 7, (2 / 7) * 100]);
  assert.equal(ocupacionJ3(datos([])).pct, 0);
});

test("pico: el que sale libera el puesto para el que entra", () => {
  assert.equal(picoSimultaneo([v("a", 1, "08:00", "10:00"), v("b", 2, "10:00", "11:00"), v("c", 2, "10:30", null)]), 2);
});

test("3PD: capacidad sin configurar queda vacía y los inconvenientes traen sus vehículos", () => {
  const l = [v("a", 1, "08:00", "11:59"), v("b", 1, "09:00", "13:00", { programado: true, horaProgramacion: `${dia}T08:00` }), v("x", 1, "09:00", "09:00", { cancelado: true, motivoCancelacion: "M" })];
  const k = capacidad3pd(datos(l));
  assert.deepEqual([k.entradas, k.despachados, k.usoDiario, k.meta.pct], [2, 2, null, 50]);
  assert.deepEqual(k.inconvenientes.map((x) => [x.clave, x.lista.length]), [["muelle", 1], ["tarde", 1], ["cancelado", 1], ["nollego", 1]]);
  assert.equal(capacidad3pd(datos(l, { capacidadDiaria: 8 })).usoDiario, 25);
});

test("Maquila: ocupación sobre las líneas activas; un día sin plan no la diluye", () => {
  const t = (nombre, programado, realizado) => ({ nombre, horas: 7.5, maximo: programado * 2, programado, realizado });
  const k = capacidadMaquila({ lineasActivas: 2, dias: [
    { dia, turnos: [t("T1", 100, 90), t("T2", 100, 50)], lineas: [{ nombre: "L1", horas: 15, maximo: 300, programado: 150 }, { nombre: "L2", horas: 7.5, maximo: 100, programado: 50 }], personal: { requeridas: 10, cubiertas: 8 } },
    { dia: "2026-11-21", turnos: [t("T1", 0, 0), t("T2", 0, 0)], lineas: [], personal: { requeridas: 0, cubiertas: 0 } }] });
  assert.equal(k.ocupacion, 75);
  assert.deepEqual(k.lineas.map((l) => [l.nombre, l.ocupacion]), [["L1", 100], ["L2", 50]]);
  assert.deepEqual([k.programado, k.realizado, k.personal.cobertura, k.turnos[1].cumplimiento], [200, 140, 80, 50]);
  assert.equal(capacidadMaquila({ lineasActivas: 2, dias: [] }).ocupacion, null);
});

test("las vistas de capacidad no son permisos nuevos; cada bodega sí", () => {
  assert.equal(ASIGNABLES.length, 11);
  assert.deepEqual(ASIGNABLES.filter((s) => s.startsWith("bodegas.")), ["bodegas.j3", "bodegas.j4", "bodegas.b9"]);
  for (const r of Object.values(ROLES)) assert.ok(r.secciones.every((s) => !SECCIONES[s].permiso));
});

test("Maquila: cargues y descargues por día contra la capacidad; Ambos cuenta en los dos y hoy no promedia", async () => {
  const { vehiculosMqPorDia } = await import("../public/js/capacidad.js");
  const mq = (id, d, h, tipo, extra) => ({ id, placa: id, canal: "MQ", tipo, horaEntrada: `${d}T${h}`, horaSalida: null, historial: [], ...extra });
  const l = [
    ...Array.from({ length: 11 }, (_, i) => mq(`c${i}`, "2026-11-20", "08:00", "Cargue")), mq("a", "2026-11-20", "09:00", "Ambos"),
    ...Array.from({ length: 9 }, (_, i) => mq(`d${i}`, "2026-11-21", "08:00", "Descargue")), mq("x", "2026-11-21", "08:00", "Cargue", { cancelado: true }),
    mq("o", "2026-11-21", "08:00", "Cargue", { canal: "3PD" }), mq("h", "2026-11-22", "08:00", "Cargue"),
  ];
  const q = vehiculosMqPorDia({ corte: 6, desde: "2026-11-20", hasta: "2026-11-22", vehiculos: l }, "2026-11-22");
  assert.deepEqual(q.porDia.map((x) => [x.dia, x.Cargue, x.Descargue, x.enCurso]), [["2026-11-20", 12, 1, false], ["2026-11-21", 0, 9, false], ["2026-11-22", 1, 0, true]]);
  assert.deepEqual(q.tipos.map((t) => [t.tipo, t.promedio, t.dentro, t.debajo, t.nivel]), [["Cargue", 6, 1, 1, "medio"], ["Descargue", 5, 0, 2, "medio"]]);
  assert.equal(vehiculosMqPorDia({ corte: 6, desde: "2026-11-22", hasta: "2026-11-22", vehiculos: l }, "2026-11-22").soloHoy, true);
});

test("días de inventario: meta 7,8 por SKU; el total en cajas y los sin salidas aparte", async () => {
  const { resumenCobertura } = await import("../public/js/capacidad.js");
  const s = (codigo, saldo, porDia, unidad = "CARTON") => ({ codigo, unidad, saldo, porDia, cobertura: porDia ? saldo / porDia : null });
  const r = resumenCobertura({ skus: [s("a", 78, 10), s("b", 79, 10), s("c", 50, 0), s("d", 5, 1, "UND")] });
  assert.deepEqual(r.skus.map((x) => [x.codigo, x.nivel]), [["c", "normal"], ["b", "malo"], ["a", "bueno"], ["d", "bueno"]]);
  assert.deepEqual([r.enMeta, r.sobre, r.sinSalidas, r.total], [2, 1, 1, (78 + 79 + 50) / 20]);
  assert.equal(resumenCobertura({ skus: [] }).total, null);
});
