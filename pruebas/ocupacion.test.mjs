/* La función de Supabase está escrita sin tipos: se prueba copiándola como módulo. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, mkdtempSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { pathToFileURL } from "node:url";

const copia = join(mkdtempSync(join(tmpdir(), "ocupacion-")), "f.mjs");
writeFileSync(copia, readFileSync(new URL("../supabase/functions/kiosko-ocupacion/index.ts", import.meta.url)));
const { cobertura, contar, cuentaComoPosicion, leerCobertura, leerOcupacion } = await import(pathToFileURL(copia).href);

test("ocupación: solo las estibas de almacenamiento ocupan posición", () => {
  assert.deepEqual(["Almacenamiento", "Almacenamiento 1,60", " almacenamiento ", "Picking", "Recibo", "Averias", "BQUILLA", ""].map(cuentaComoPosicion), [true, true, true, false, false, false, false, false]);
  const c = contar([
    { StorageSectionName: "Almacenamiento", InventoryItemCount: 1000 }, { StorageSectionName: "Almacenamiento", InventoryItemCount: "303" },
    { StorageSectionName: "Almacenamiento 1,60", InventoryItemCount: 108 }, { StorageSectionName: "Picking", InventoryItemCount: 339 },
    { StorageSectionName: "Recibo", InventoryItemCount: 82 }, { StorageSectionName: null, InventoryItemCount: 4 },
  ]);
  assert.equal(c.ocupadas, 1411);
  assert.deepEqual(c.porSeccion, { Almacenamiento: 1303, "Almacenamiento 1,60": 108, Picking: 339, Recibo: 82, "Sin sección": 4 });
  assert.deepEqual(c.cuentan, ["Almacenamiento", "Almacenamiento 1,60"]);
});

test("ocupación: último corte de J3, por páginas, con filtro fijo", async () => {
  const pedidos = [];
  globalThis.fetch = async (url) => {
    const q = new URL(url).searchParams; pedidos.push(q);
    if (q.get("take") === "1") return new Response(JSON.stringify({ code: 200, message: [{ SnapshotDate: "2026-12-02T00:00:00" }] }));
    const take = Number(q.get("take")), skip = Number(q.get("skip"));
    const todas = Array.from({ length: 10005 }, (_, i) => ({ SnapshotDate: i === 0 ? "2026-12-01" : "2026-12-02", StorageSectionName: i % 2 ? "Almacenamiento" : "Picking", InventoryItemCount: 1 }));
    return new Response(JSON.stringify({ code: 200, message: todas.slice(skip, skip + take) }));
  };
  const d = await leerOcupacion("t");
  assert.equal(d.fecha, "2026-12-02");
  assert.equal(d.ocupadas, 5002);
  assert.equal(pedidos[0].get("orderby"), "SnapshotDate desc");
  assert.equal(pedidos[1].get("where"), `"WarehouseCode"='J3' and "SnapshotDate"='2026-12-02'`);
  assert.equal(pedidos.length, 3);
  globalThis.fetch = async () => new Response(JSON.stringify({ code: 200, message: [] }));
  assert.deepEqual(await leerOcupacion("t"), { error: "SIN_CORTE" });
  globalThis.fetch = async () => new Response(JSON.stringify({ code: 406, message: "token" }));
  await assert.rejects(leerOcupacion("t"), /code 406/);
});

test("cobertura: saldo sobre salidas por día, por SKU y unidad", () => {
  const saldo = [
    { ItemCode1: "A", ItemName1: "Papas", PrimaryQty: 300, PrimaryUomCode: "CARTON" }, { ItemCode1: "A", ItemName1: "Papas", PrimaryQty: 90, PrimaryUomCode: "CARTON" },
    { ItemCode1: "B", ItemName1: "Mani", PrimaryQty: 50, PrimaryUomCode: "CARTON" }, { ItemCode1: "C", PrimaryQty: 0, PrimaryUomCode: "CARTON" },
    { ItemCode1: "A", ItemName1: "Papas", PrimaryQty: 7, PrimaryUomCode: "UND" },
  ];
  const salidas = [{ ItemCode1: "A", PrimaryQty: 900, PrimaryUomCode: "CARTON" }, { ItemCode1: "A", PrimaryQty: 600, PrimaryUomCode: "CARTON" }, { ItemCode1: "A", PrimaryQty: 99, PrimaryUomCode: "UND" }, { ItemCode1: "Z", PrimaryQty: 5, PrimaryUomCode: "CARTON" }];
  const l = cobertura(saldo, salidas, 30);
  assert.deepEqual(l.map((s) => [s.codigo, s.unidad, s.saldo, s.salidas, s.porDia, s.cobertura]), [["A", "CARTON", 390, 1500, 50, 7.8], ["B", "CARTON", 50, 0, 0, null], ["A", "UND", 7, 99, 3.3, 7 / 3.3]]);
});

test("cobertura: 30 días cerrados de J3 y avisa si faltan columnas", async () => {
  const pedidos = [];
  globalThis.fetch = async (url) => {
    const u = new URL(url), q = u.searchParams; pedidos.push(u);
    const fila = u.pathname.includes("Outbound") ? { ItemCode1: "A", PrimaryQty: 30, PrimaryUomCode: "CARTON", TransactionDate: "2026-12-01" } : { ItemCode1: "A", ItemName1: "Papas", PrimaryQty: 7.8, PrimaryUomCode: "CARTON" };
    return new Response(JSON.stringify({ code: 200, message: [fila] }));
  };
  const d = await leerCobertura("t", new Date("2026-12-02T15:00:00Z"));
  assert.deepEqual([d.desde, d.hasta, d.skus[0].cobertura], ["2026-11-02", "2026-12-02", 7.8]);
  const salidas = pedidos.find((u) => u.pathname.includes("Outbound") && u.searchParams.get("select"));
  assert.equal(salidas.searchParams.get("where"), `"WarehouseCode"='J3' AND "TransactionDate">='2026-11-02' AND "TransactionDate"<'2026-12-02'`);
  globalThis.fetch = async () => new Response(JSON.stringify({ code: 200, message: [{ Otra: 1 }] }));
  assert.deepEqual(await leerCobertura("t"), { error: "SIN_COLUMNA", columnas: ["Otra"] });
});
