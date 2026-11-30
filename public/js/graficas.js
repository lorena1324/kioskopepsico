/* Gráficas SVG. Un solo eje, marcas delgadas, detalle al pasar o tocar (data-tip). */
import { e, num } from "./ui.js";

function techo(m) {
  if (m <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(m));
  return [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].map((x) => x * p).find((x) => x >= m);
}

function barra(x, y, w, h, base) {
  if (h <= 0) return "";
  const r = Math.min(4, w / 2, h);
  return `M${x} ${base}V${y + r}Q${x} ${y} ${x + r} ${y}H${x + w - r}Q${x + w} ${y} ${x + w} ${y + r}V${base}Z`;
}

/* puntos: [{ x, v, ref?, tip, apagada? }]. `ref` pinta la meta de cada columna; `meta`, una sola para todas. */
export function columnas(puntos, { alto = 250, formato = num, meta = null, nombreV = "", nombreRef = "", aria = "" } = {}) {
  const W = 900, izq = 62, der = 10, arr = 14, aba = 32, n = puntos.length || 1;
  const max = techo(Math.max(0, meta ?? 0, ...puntos.map((p) => Math.max(p.v ?? 0, p.ref ?? 0))));
  const paso = (W - izq - der) / n, ancho = Math.min(34, Math.max(3, paso * 0.6)), base = alto - aba;
  const y = (v) => base - ((v || 0) / max) * (base - arr);
  const salto = Math.ceil(n / 14);
  const guias = [0, 0.5, 1].map((f) =>
    `<line class="guia" x1="${izq}" x2="${W - der}" y1="${y(max * f)}" y2="${y(max * f)}"/><text class="eje" x="${izq - 8}" y="${y(max * f) + 5}" text-anchor="end">${e(formato(max * f))}</text>`).join("");
  const marcas = puntos.map((p, i) => {
    const cx = izq + paso * (i + 0.5);
    const ref = p.ref ? `<line class="ref" x1="${cx - paso * 0.42}" x2="${cx + paso * 0.42}" y1="${y(p.ref)}" y2="${y(p.ref)}"/>` : "";
    const rotulo = i % salto === 0 ? `<text class="eje" x="${cx}" y="${alto - 10}" text-anchor="middle">${e(p.x)}</text>` : "";
    return `<g tabindex="0" data-tip="${e(p.tip)}"><rect x="${cx - paso / 2}" y="${arr}" width="${paso}" height="${base - arr}" fill="transparent"/><path class="barra ${p.apagada ? "apagada" : ""}" d="${barra(cx - ancho / 2, y(p.v), ancho, base - y(p.v), base)}"/>${ref}${rotulo}</g>`;
  }).join("");
  const lineaMeta = meta !== null ? `<line class="ref" x1="${izq}" x2="${W - der}" y1="${y(meta)}" y2="${y(meta)}"/>` : "";
  const leyenda = nombreRef ? `<ul class="leyenda"><li><i class="m-barra"></i>${e(nombreV)}</li><li><i class="m-ref"></i>${e(nombreRef)}</li></ul>` : "";
  return `${leyenda}<svg class="grafica" viewBox="0 0 ${W} ${alto}" role="img" aria-label="${e(aria)}">${guias}${marcas}${lineaMeta}</svg>`;
}

/* filas: [{ nombre, v, nota, tip }] */
export function barras(filas, { formato = num } = {}) {
  const max = Math.max(1, ...filas.map((f) => f.v || 0));
  return `<ol class="barras">${filas.map((f) =>
    `<li tabindex="0" data-tip="${e(f.tip || "")}"><span>${e(f.nombre)}</span><b>${e(formato(f.v))}${f.nota ? ` <small>${e(f.nota)}</small>` : ""}</b><i style="--p:${((f.v || 0) / max) * 100}%"></i></li>`).join("")}</ol>`;
}

/* Avance contra la meta. */
export const avance = (valor, meta) =>
  `<div class="avance" style="--p:${Math.max(0, Math.min(100, valor ?? 0))}%;--m:${meta || 0}%"><i></i>${meta ? "<s></s>" : ""}</div>`;

/* Reparto de un total en tramos, con su número escrito. */
export function reparto(tramos) {
  const total = tramos.reduce((a, t) => a + t.n, 0) || 1;
  const trozos = tramos.filter((t) => t.n).map((t) =>
    `<i class="${t.estado}" tabindex="0" style="flex:${t.n}" data-tip="${e(`${t.nombre}: ${t.n} (${Math.round((t.n / total) * 100)} %)`)}"></i>`).join("");
  const lista = tramos.map((t) => `<li><i class="${t.estado}"></i><span>${e(t.nombre)}</span><b>${num(t.n)}</b></li>`).join("");
  return `<div class="reparto">${trozos}</div><ul class="tramos">${lista}</ul>`;
}

export function activarDetalle() {
  const caja = document.createElement("div");
  caja.className = "detalle";
  caja.hidden = true;
  document.body.append(caja);
  const mostrar = (ev) => {
    const el = ev.target.closest?.("[data-tip]");
    if (!el || !el.dataset.tip) { caja.hidden = true; return; }
    caja.textContent = el.dataset.tip;
    caja.hidden = false;
    const r = el.getBoundingClientRect();
    const x = ev.clientX || r.left + r.width / 2, y = ev.clientY || r.top;
    caja.style.left = `${Math.min(window.innerWidth - caja.offsetWidth - 8, Math.max(8, x + 14))}px`;
    caja.style.top = `${Math.max(8, y - caja.offsetHeight - 12)}px`;
  };
  document.addEventListener("pointermove", mostrar);
  document.addEventListener("pointerdown", mostrar);
  document.addEventListener("focusin", mostrar);
  document.addEventListener("scroll", () => { caja.hidden = true; }, true);
}
