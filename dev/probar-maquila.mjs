/* Comprueba la conexión con Maquila paso a paso: npm run probar-maquila
   Lee .env y solo consulta. Nunca muestra claves ni tokens. */
import { fileURLToPath } from "node:url";

try { process.loadEnvFile(fileURLToPath(new URL("../.env", import.meta.url))); } catch { /* sin .env: se usan las variables del equipo */ }
const { MQ_DOCUMENTO, MQ_CLAVE, MQ_REM_DOCUMENTO, MQ_REM_CLAVE } = process.env;
const raiz = (process.env.MQ_API_URL || "https://proyecto-mq.netlify.app").trim().replace(/\/+$/, "");
const bien = (t) => console.log(`  BIEN   ${t}`);
let fallas = 0;
const mal = (t) => { fallas++; console.log(`  FALTA  ${t}`); };

async function pedir(ruta, opciones = {}) {
  try { return await fetch(`${raiz}/api${ruta}`, { ...opciones, signal: AbortSignal.timeout(60_000) }); }
  catch { return null; }
}

async function cuenta(nombre, documento, clave, rutas) {
  console.log(`\n${nombre}`);
  if (!documento || !clave) { mal("Escriba el documento y la clave en .env"); return; }
  const r = await pedir("/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ documento, contrasena: clave }) });
  const token = r?.ok ? (await r.json().catch(() => null))?.token : null;
  if (!token) { mal(r?.status === 429 ? "Demasiados intentos: espere 15 minutos" : r?.status === 401 ? "Documento o clave incorrectos" : `No se pudo iniciar sesión (${r?.status ?? "sin conexión"})`); return; }
  bien("Inició sesión");
  for (const [texto, ruta] of rutas) {
    const x = await pedir(ruta, { headers: { Authorization: `Bearer ${token}` } });
    if (x?.ok) bien(texto);
    else mal(x?.status === 403 ? `${texto}: la cuenta no tiene ese permiso` : `${texto}: respondió ${x?.status ?? "sin conexión"}`);
  }
}

console.log("Dirección");
if (!/^https?:\/\/[^/]+$/.test(raiz)) mal("MQ_API_URL debe ser solo la dirección, por ejemplo https://sitio.netlify.app");
else {
  const r = await pedir("");
  const datos = await r?.json().catch(() => null);
  if (datos?.servicio === "mq-backend") {
    bien("Responde el servidor de Maquila");
    const hoy = new Date(Date.now() - 11 * 3_600_000).toISOString().slice(0, 10), q = `desde=${hoy}&hasta=${hoy}`;
    await cuenta("Cuenta Pantalla (MQ_DOCUMENTO)", MQ_DOCUMENTO, MQ_CLAVE, [
      ["Cumplimiento", `/mfr/mensual?${q}`], ["Hora a hora", `/mfr/hora-a-hora?fecha=${hoy}`], ["Averías", `/averias/informe?${q}`],
      ["Inventario", "/inventario/existencias"], ["Alertas de inventario", `/inventario/alertas?fecha=${hoy}`]]);
    await cuenta("Cuenta Consulta (MQ_REM_DOCUMENTO)", MQ_REM_DOCUMENTO, MQ_REM_CLAVE, [
      ["Resumen de remisiones", `/remisiones/resumen?${q}`], ["Remisiones", `/remisiones?${q}&pagina=1&porPagina=1`], ["Turnos", "/catalogos/turnos"]]);
  } else mal(r ? `Esa dirección no es el servidor de Maquila (respondió ${r.status})` : "Esa dirección no responde");
}
console.log(fallas ? `\nQuedan ${fallas} por resolver.` : "\nTodo conectado.");
process.exitCode = fallas ? 1 : 0;
