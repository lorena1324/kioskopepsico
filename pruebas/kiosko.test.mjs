import test from "node:test";
import assert from "node:assert/strict";
import { cumpleMeta, delPeriodo, desfaseCita, fueraDeMuelles, diaOperativo, LIMITE_MIN, metaMuelle, muelles, nivel, operativos, promedioLugar, resumenCitas, situacion, tiempos } from "../public/js/calculo.js";
import { celdaCsv, e } from "../public/js/ui.js";
import maquila from "../netlify/functions/maquila.mjs";

test("el día operativo va de 6 a 6 en hora de Colombia", () => {
  assert.equal(diaOperativo(Date.parse("2026-11-30T05:59:00-05:00")), "2026-11-29");
  assert.equal(diaOperativo(Date.parse("2026-11-30T06:00:00-05:00")), "2026-11-30");
});

test("cita: cruce de medianoche, sin cita y cita cancelada que no llegó", () => {
  assert.equal(desfaseCita({ programado: true, horaProgramacion: "2026-11-30T23:50", horaEntrada: "2026-11-30T00:10" }), 20);
  assert.equal(desfaseCita({ programado: false, horaEntrada: "2026-11-30T08:00" }), null);
  const cancelada = { programado: true, cancelado: true, horaProgramacion: "2026-11-30T08:00", horaEntrada: "2026-11-30T08:00" };
  const r = resumenCitas(operativos([cancelada, { programado: true, horaProgramacion: "2026-11-30T08:00", horaEntrada: "2026-11-30T08:11" }]));
  assert.deepEqual([r.total, r.enHora], [1, 0]);
});

test("tiempos en patio y muelle salen del historial", () => {
  const v = { horaSalida: "2026-11-30T10:00", historial: [
    { fecha: "2026-11-30T08:00", tipo: "entrada", ubicacion: "Patio" },
    { fecha: "2026-11-30T08:30", tipo: "ubicacion", ubicacion: "Muelle 2 - A" },
    { fecha: "2026-11-30T10:00", tipo: "salida" }] };
  assert.deepEqual(tiempos(v), { patio: 30, muelle: 90 });
});

test("el promedio no cuenta a quien no pasó por el lugar, y lo cancelado no mide", () => {
  const v = (u, min, extra) => ({ horaSalida: "x", historial: [{ fecha: "2026-11-30T08:00", tipo: "entrada", ubicacion: u }, { fecha: `2026-11-30T08:${min}`, tipo: "salida" }], ...extra });
  const l = [v("Patio", 20), v("Muelle 1", 40), v("Patio", 30), v("Patio", 59, { cancelado: true }), { ...v("Patio", 50), horaSalida: null }];
  assert.deepEqual(promedioLugar(operativos(l), "patio"), { promedio: 25, n: 2 });
  assert.equal(promedioLugar([], "muelle").promedio, null);
  const sale = (h) => ({ horaSalida: "x", historial: [{ fecha: "2026-11-30T08:00", tipo: "entrada", ubicacion: "Muelle 1" }, { fecha: `2026-11-30T${h}`, tipo: "salida" }] });
  assert.deepEqual(cumpleMeta([sale("11:59"), sale("12:00")], {}), { conMeta: 2, enMeta: 1, pct: 50 });
});

test("máximo 4 horas, igual en muelle y en patio, sin importar el tipo de vehículo", () => {
  const config = { limitePatio: 30, tipologias: [{ id: "x", tiempos: { Cargue: { meta: 100, metaPaletizado: 40 } } }] };
  assert.equal(LIMITE_MIN, 240);
  assert.equal(metaMuelle({ tipologia: "x", tipo: "Cargue", modalidad: "Paletizado" }, config), 240);
  assert.deepEqual([nivel(239), nivel(240)], ["bueno", "malo"]);
  const ahora = Date.parse("2026-11-30T12:00:00-05:00");
  const patio = (h) => situacion({ horaEntrada: `2026-11-30T${h}:00-05:00`, ubicacion: "Patio", historial: [] }, config, ahora);
  assert.deepEqual([patio("08:01").nivel, patio("08:00").nivel, patio("08:00").meta], ["bueno", "malo", 240]);
});

test("muelles: J3 tiene 7, J4 3 y B9 1, y los del otro canal no salen libres", () => {
  const m = muelles({ config: { muelles: 0 }, muellesOtroCanal: ["5", null], vehiculos: [{ ubicacion: "Muelle", numeroMuelle: 2, horaSalida: null }] });
  assert.equal(m.length, 7);
  assert.equal(muelles({ config: { muelles: 8 }, vehiculos: [] }).length, 7);
  assert.equal(muelles({ bodega: "J4", config: {}, vehiculos: [] }).length, 3);
  assert.equal(muelles({ bodega: "B9", config: {}, vehiculos: [] }).length, 1);
  // Un vehículo anotado en un muelle que no es de la bodega no abre un muelle de más: se avisa aparte.
  const raro = { bodega: "B9", config: {}, vehiculos: [{ placa: "S86056", ubicacion: "Muelle", numeroMuelle: 4, horaSalida: null }, { placa: "OK1", ubicacion: "Muelle", numeroMuelle: 1, horaSalida: null }] };
  assert.deepEqual(muelles(raro).map((x) => x.n), ["1"]);
  assert.deepEqual(fueraDeMuelles(raro).map((v) => v.placa), ["S86056"]);
  assert.ok(m[1].vehiculo && m[4].otro && !m[0].vehiculo && !m[0].otro);
});

test("del periodo: un activo que entró antes no cuenta como llegada", () => {
  const d = { corte: 6, desde: "2026-11-30", hasta: "2026-11-30", vehiculos: [{ horaEntrada: "2026-11-30T05:59" }, { horaEntrada: "2026-11-30T06:00" }, { horaEntrada: "2026-12-01T05:59" }, { horaEntrada: "2026-12-01T06:00" }] };
  assert.equal(delPeriodo(d).length, 2);
});

test("lo que viene de datos no se ejecuta", () => {
  assert.equal(e('<img onerror="x">'), "&lt;img onerror=&quot;x&quot;&gt;");
  assert.equal(celdaCsv("=HYPERLINK(1)"), '"\'=HYPERLINK(1)"');
  assert.equal(celdaCsv(-5), '"-5"');
});

/* ---------- puente ---------- */
const llamadas = [];
let perfil = null, estadoLogin = 200, caducado = false;
globalThis.fetch = async (url, op = {}) => {
  url = String(url);
  llamadas.push(url);
  const r = (c, s = 200) => new Response(JSON.stringify(c), { status: s });
  if (url.includes("rpc/kiosko_perfil")) return op.headers.Authorization === "Bearer malo" ? r({}, 401) : r(perfil);
  if (url.endsWith("/auth/login")) return estadoLogin === 200 ? r({ token: "T" }) : r({}, estadoLogin);
  if (caducado) { caducado = false; return r({}, 401); }
  if (url.includes("/averias/informe")) return r({ maximoPorcentaje: 1, total: {}, porDia: [], porCausal: [], topMateriales: [], secreto: "no debe salir" });
  if (url.includes("/mfr/mensual")) return r({}, 403);
  return r({}, 404);
};
const ir = (recurso, { q = "desde=2026-11-30&hasta=2026-11-30", token = "bueno", metodo = "GET" } = {}) =>
  maquila(new Request(`http://x/api/maquila/${recurso}?${q}`, { method: metodo, headers: token ? { authorization: `Bearer ${token}` } : {} }));
const todo = { rol: "gerencia", secciones: ["mq.averias", "mq.cumplimiento"] };

test("puente: sin configurar lo dice y no llama a Maquila", async () => {
  perfil = todo;
  const r = await ir("averias");
  assert.equal(r.status, 503);
  assert.equal((await r.json()).codigo, "MQ_SIN_CONFIGURAR");
});

test("puente: revisa sesión, visión, fechas y recurso", async () => {
  Object.assign(process.env, { MQ_API_URL: "https://mq.test/", MQ_DOCUMENTO: "1", MQ_CLAVE: "prueba" });
  assert.equal((await ir("averias", { token: null })).status, 401);
  assert.equal((await ir("averias", { token: "malo" })).status, 401);
  assert.equal((await ir("toString")).status, 404);
  assert.equal((await ir("averias", { metodo: "POST" })).status, 405);
  perfil = null;
  assert.equal((await ir("averias")).status, 403);
  perfil = { rol: "3pd", secciones: ["3pd.muelles"] };
  llamadas.length = 0;
  assert.equal((await ir("averias")).status, 403);
  assert.ok(!llamadas.some((u) => u.includes("mq.test")), "sin visión no se toca Maquila");
  perfil = todo;
  for (const q of ["desde=2026-02-30&hasta=2026-03-01", "desde=2026-11-30&hasta=2026-11-01", "desde=2026-01-01&hasta=2026-11-30", ""]) assert.equal((await ir("averias", { q })).status, 400);
});

test("puente: entrega solo los campos del kiosko y renueva el token vencido", async () => {
  const r = await ir("averias");
  assert.equal(r.status, 200);
  assert.ok(!("secreto" in (await r.json())));
  caducado = true;
  assert.equal((await ir("averias", { q: "desde=2026-11-29&hasta=2026-11-29" })).status, 200);
});

test("puente: la copia no se salta el permiso", async () => {
  perfil = { rol: "3pd", secciones: ["3pd.muelles"] };
  assert.equal((await ir("averias")).status, 403);
  perfil = todo;
});

test("puente: sin permiso en Maquila lo explica; clave mala no se reintenta enseguida", async () => {
  assert.equal((await (await ir("cumplimiento")).json()).codigo, "MQ_PERMISO");
  Object.assign(process.env, { MQ_REM_DOCUMENTO: "2", MQ_REM_CLAVE: "mala" });
  perfil = { rol: "maquila", secciones: ["mq.remisiones"] };
  estadoLogin = 401;
  llamadas.length = 0;
  await ir("remisiones");
  await ir("remisiones");
  assert.equal(llamadas.filter((u) => u.endsWith("/auth/login")).length, 1);
});

test("puente: un lote inicia sesión una sola vez y un error no tumba lo demás", async () => {
  Object.assign(process.env, { MQ_DOCUMENTO: "9", MQ_CLAVE: "nueva" });
  estadoLogin = 200; perfil = todo; caducado = true; llamadas.length = 0;
  const p = ["averias~2026-10-01~2026-10-01", "averias~2026-10-02~2026-10-02", "cumplimiento~2026-10-01~2026-10-01", "remisiones~2026-10-01~2026-10-01", "averias~2026-10-09~2026-10-01"];
  const d = await (await ir("lote", { q: new URLSearchParams(p.map((x) => ["p", x])).toString() })).json();
  assert.deepEqual(d.map((x) => x.estado), [200, 200, 502, 403, 400]);
  assert.ok(llamadas.filter((u) => u.endsWith("/auth/login")).length <= 1);
  assert.ok(!("secreto" in d[0].cuerpo));
  assert.equal((await ir("lote", { q: "" })).status, 400);
  assert.equal((await ir("lote", { q: "p=averias~2026-10-01~2026-10-01", token: "malo" })).status, 401);
});

test("cliente: lo pedido a la vez viaja junto y lo largo va después", async () => {
  const guardado = globalThis.fetch, urls = [];
  globalThis.sessionStorage = globalThis.localStorage = { getItem: () => JSON.stringify({ token: "t", vence: Date.now() + 9e6 }), setItem() {}, removeItem() {} };
  const { api } = await import("../public/js/api.js");
  globalThis.fetch = async (u) => { urls.push(String(u)); const ps = new URL(String(u), "http://x").searchParams.getAll("p"); return new Response(JSON.stringify(ps.map((p) => (p.startsWith("hora") ? { estado: 502, cuerpo: { codigo: "MQ_ERROR", mensaje: "no" } } : { estado: 200, cuerpo: { p } })))); };
  const dia = { desde: "2026-12-01", hasta: "2026-12-01" }, r = await Promise.allSettled([api.maquila("averias", dia), api.maquila("hora", dia), api.maquila("averias", dia), api.maquila("cumplimiento", { desde: "2026-09-03", hasta: "2026-12-01" })]);
  globalThis.fetch = guardado;
  assert.deepEqual(r.map((x) => x.status), ["fulfilled", "rejected", "fulfilled", "fulfilled"]);
  assert.equal(r[1].reason.codigo, "MQ_ERROR");
  assert.equal(urls.length, 2);
});

test("listado: un periodo cerrado no muestra a los que entraron después", async () => {
  const { vistasVehiculos } = await import("../public/js/vistas/vehiculos.js");
  const d = { corte: 6, desde: "2026-11-01", hasta: "2026-11-01", config: {}, vehiculos: [{ id: 1, placa: "DEL01", canal: "3PD", horaEntrada: "2026-11-01T08:00", horaSalida: "2026-11-01T09:00" }, { id: 2, placa: "HOY01", canal: "3PD", horaEntrada: "2026-11-30T08:00", horaSalida: null }] };
  const filas = (filtros) => vistasVehiculos["3pd.vehiculos"].descarga({ d }, { filtros }).filas.map((v) => v.placa);
  assert.deepEqual(filas({}), ["DEL01"]);
  assert.deepEqual(filas({ estado: "dentro" }), ["HOY01"]);
});

test("posiciones: si la función de Supabase falla, no tumba la pantalla ni cierra la sesión", async () => {
  const guardado = globalThis.fetch;
  const { api } = await import("../public/js/api.js");
  const { juntar } = await import("../public/js/vistas/maquila.js");
  globalThis.fetch = async () => { throw new TypeError("Failed to fetch"); };
  const d = await juntar({ alm: api.almacenamiento(), otro: Promise.resolve(1) });
  assert.equal(d.alm.error.codigo, "WMS");
  assert.equal(d.otro, 1);
  globalThis.fetch = async () => new Response("{}", { status: 404 });
  await assert.rejects(api.almacenamiento(), (e) => e.codigo === "WMS");
  assert.ok(api.haySesion());
  globalThis.fetch = guardado;
});

test("posiciones: el total sale de RECEPCION-INLO y si no está, del valor por defecto", async () => {
  const { totalDe, totalPosiciones } = await import("../public/js/vistas/inicio.js");
  assert.equal(totalDe({ config: { posicionesTotales: 2000 } }), 2000);
  assert.equal(totalDe({ config: {} }), 1852);
  assert.equal(totalDe({ error: new Error("x") }), 1852);
  assert.equal(await totalPosiciones(Promise.resolve({ config: { posicionesTotales: 1700 } })), 1700);
  assert.equal(await totalPosiciones(Promise.reject(new Error("x"))), undefined);
});

test("muelles: del otro canal se ve la placa solo si llegan sus vehículos", async () => {
  const { conOtroCanal } = await import("../public/js/calculo.js");
  const d = { config: { muelles: 4 }, muellesOtroCanal: ["2", "3"], vehiculos: [{ placa: "AAA111", ubicacion: "Muelle", numeroMuelle: 1, horaSalida: null }] };
  const mq = { vehiculos: [{ placa: "MQ0002", canal: "MQ", ubicacion: "Muelle", numeroMuelle: 2, horaSalida: null }, { placa: "MQ0009", canal: "MQ", ubicacion: "Muelle", numeroMuelle: 4, horaSalida: "2026-12-02T08:00" }] };
  assert.deepEqual(muelles(d).slice(0, 4).map((m) => [m.n, m.vehiculo?.placa ?? null, m.otro, m.ajeno?.placa ?? null]), [["1", "AAA111", false, null], ["2", null, true, null], ["3", null, true, null], ["4", null, false, null]]);
  assert.deepEqual(muelles(conOtroCanal(d, mq)).slice(0, 4).map((m) => [m.n, m.otro, m.ajeno?.placa ?? null]), [["1", false, null], ["2", true, "MQ0002"], ["3", true, null], ["4", false, null]]);
  assert.equal(conOtroCanal(d, { error: {} }), d);
});
