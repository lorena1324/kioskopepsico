/* La función de Supabase está escrita sin tipos: se prueba copiándola como módulo. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, mkdtempSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { pathToFileURL } from "node:url";

const copia = join(mkdtempSync(join(tmpdir(), "ocupacion-")), "f.mjs");
writeFileSync(copia, readFileSync(new URL("../supabase/functions/kiosko-ocupacion/index.ts", import.meta.url)));
const { columnasDe, contar, leerOcupacion } = await import(pathToFileURL(copia).href);

test("ocupación: una ubicación cuenta una vez, sin saldo no cuenta y solo J3", () => {
  const col = columnasDe({ WarehouseCode: "J3", LocationCode: "A-01", PrimaryQty: 3, Sku: "x" });
  assert.deepEqual(col, { bodega: "WarehouseCode", ubicacion: "LocationCode", cantidad: "PrimaryQty" });
  const filas = [
    { WarehouseCode: "J3", LocationCode: "A-01", PrimaryQty: 3 }, { WarehouseCode: "J3", LocationCode: "a-01 ", PrimaryQty: 5 },
    { WarehouseCode: "J3", LocationCode: "A-02", PrimaryQty: 0 }, { WarehouseCode: "J4", LocationCode: "A-03", PrimaryQty: 9 },
    { WarehouseCode: "j3", LocationCode: "B-07", PrimaryQty: "12" }, { WarehouseCode: "J3", LocationCode: "", PrimaryQty: 1 },
  ];
  assert.deepEqual([...contar(filas, col)], ["A-01", "B-07"]);
});

test("ocupación: lee por páginas con filtro fijo y avisa si no halla la columna", async () => {
  const pedidos = [];
  globalThis.fetch = async (url) => {
    const q = new URL(url).searchParams; pedidos.push(q);
    const take = Number(q.get("take")), skip = Number(q.get("skip"));
    const todas = Array.from({ length: 10005 }, (_, i) => ({ WarehouseCode: "J3", LocationCode: `P${i % 1200}`, PrimaryQty: i % 7 }));
    return new Response(JSON.stringify({ code: 200, message: todas.slice(skip, skip + take) }));
  };
  const d = await leerOcupacion("t");
  assert.equal(d.ocupadas, 1200);
  assert.equal(pedidos[1].get("where"), `"WarehouseCode"='J3'`);
  assert.equal(pedidos.length, 3);
  globalThis.fetch = async () => new Response(JSON.stringify({ code: 200, message: [{ Algo: 1 }] }));
  assert.deepEqual(await leerOcupacion("t"), { error: "SIN_COLUMNA", columnas: { "User.BI.InventoryBalance.List.View1": ["Algo"], "User.BI.InventoryDaily.List.View1": ["Algo"] } });
  globalThis.fetch = async () => new Response(JSON.stringify({ code: 406, message: "token" }));
  await assert.rejects(leerOcupacion("t"), /code 406/);
});
