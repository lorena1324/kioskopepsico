/* Servidor local: npm run dev → http://localhost:3200
   Con ?ejemplo usa datos inventados (dev/ejemplo), sin Supabase ni Maquila. */
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";
import maquila from "../netlify/functions/maquila.mjs";

const raiz = fileURLToPath(new URL("..", import.meta.url));
try { process.loadEnvFile(join(raiz, ".env")); } catch { /* sin .env: Maquila queda sin conectar */ }
const TIPOS = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".webp": "image/webp", ".png": "image/png" };
const puerto = Number(process.env.PORT) || 3200;

createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${puerto}`);
  if (url.pathname.startsWith("/api/maquila/")) {
    const r = await maquila(new Request(url, { method: req.method, headers: req.headers }));
    res.writeHead(r.status, Object.fromEntries(r.headers)).end(await r.text());
    return;
  }
  const base = join(raiz, url.pathname.startsWith("/ejemplo/") ? "dev" : "public");
  const ruta = normalize(join(base, url.pathname === "/" ? "index.html" : decodeURIComponent(url.pathname)));
  try {
    if (!ruta.startsWith(base + sep)) throw new Error("fuera");
    const cuerpo = await readFile(ruta);
    res.writeHead(200, { "Content-Type": TIPOS[extname(ruta)] || "application/octet-stream", "Cache-Control": "no-store" }).end(cuerpo);
  } catch { res.writeHead(404).end("No existe"); }
}).listen(puerto, "127.0.0.1", () => console.log(`Kiosko en http://localhost:${puerto}  (ejemplo: http://localhost:${puerto}/?ejemplo)`));
