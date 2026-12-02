/* La función de Supabase está escrita sin tipos: se prueba copiándola como módulo. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, mkdtempSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { pathToFileURL } from "node:url";

const copia = join(mkdtempSync(join(tmpdir(), "ocupacion-")), "f.mjs");
writeFileSync(copia, readFileSync(new URL("../supabase/functions/kiosko-ocupacion/index.ts", import.meta.url)));
const { contar, cuentaComoPosicion, leerOcupacion } = await import(pathToFileURL(copia).href);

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
