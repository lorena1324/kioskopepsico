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
export function columnas(puntos, { alto = 205, formato = num, meta = null, nombreV = "", nombreRef = "", aria = "", compacta = false } = {}) {
  const W = compacta ? 560 : 900, izq = compacta ? 76 : 62, der = 10, arr = 14, aba = 32, n = puntos.length || 1;
  const max = techo(Math.max(0, meta ?? 0, ...puntos.map((p) => Math.max(p.v ?? 0, p.ref ?? 0))));
  const paso = (W - izq - der) / n, ancho = Math.min(34, Math.max(3, paso * 0.6)), base = alto - aba;
  const y = (v) => base - ((v || 0) / max) * (base - arr);
  const salto = Math.ceil(n / (compacta ? 7 : 14));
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

/* Anillo de porcentaje. Sin dato queda vacío y lo dice. */
export function anillo(valor, nombre, chico = false) {
  const v = valor === null || valor === undefined ? null : Math.max(0, Math.min(100, valor)), largo = 2 * Math.PI * 52;
  const texto = valor === null || valor === undefined ? "Sin dato" : `${num(Math.round(valor))} %`;
  return `<svg class="anillo ${chico ? "chico" : ""}" viewBox="0 0 120 120" role="img" aria-label="${e(`${nombre} ${texto}`)}"><circle cx="60" cy="60" r="52" class="pista"/>${v ? `<circle cx="60" cy="60" r="52" class="parte" stroke-dasharray="${(v / 100) * largo} ${largo}" transform="rotate(-90 60 60)"/>` : ""}${chico ? "" : `<text x="60" y="62" class="${valor === null || valor === undefined ? "sin" : ""}">${e(texto)}</text><text x="60" y="80" class="pie-anillo">${e(nombre)}</text>`}</svg>`;
}

/* Líneas por día, en porcentaje y un solo eje. Los días sin dato cortan la línea: no se rellenan. */
export function lineas(puntos, series) {
  const W = 620, alto = 152, izq = 46, der = 14, arr = 12, aba = 28, n = puntos.length;
  const valores = puntos.flatMap((p) => series.map((s) => p[s.k])).filter((v) => v !== null && v !== undefined);
  if (!valores.length) return '<p class="vacio">No hay datos en estos días.</p>';
  const max = Math.max(100, Math.ceil(Math.max(...valores) / 25) * 25), min = Math.max(0, Math.min(50, Math.floor(Math.min(...valores) / 25) * 25));
  const x = (i) => izq + (n === 1 ? 0.5 : i / (n - 1)) * (W - izq - der), y = (v) => alto - aba - ((v - min) / (max - min)) * (alto - aba - arr);
  const guias = [min, (min + max) / 2, max].map((v) => `<line class="guia" x1="${izq}" x2="${W - der}" y1="${y(v)}" y2="${y(v)}"/><text class="eje" x="${izq - 8}" y="${y(v) + 5}" text-anchor="end">${num(v)} %</text>`).join("");
  const DIA = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"], salto = Math.ceil(n / 7);
  const corto = (d) => { const f = new Date(`${d}T12:00:00Z`); return n <= 7 ? DIA[f.getUTCDay()] : `${f.getUTCDate()}/${f.getUTCMonth() + 1}`; };
  const trazos = series.map((s) => {
    let ruta = "", abierta = false;
    puntos.forEach((p, i) => { const v = p[s.k]; if (v === null || v === undefined) { abierta = false; return; } ruta += `${abierta ? "L" : "M"}${x(i)} ${y(v)}`; abierta = true; });
    const bolas = puntos.map((p, i) => (p[s.k] === null || p[s.k] === undefined ? "" : `<circle cx="${x(i)}" cy="${y(p[s.k])}" r="${n > 31 ? 2.5 : 4}"/>`)).join("");
    return `<g class="serie ${s.k}"><path d="${ruta}"/>${bolas}</g>`;
  }).join("");
  const ancho = (W - izq - der) / Math.max(1, n - 1);
  const zonas = puntos.map((p, i) => {
    const tip = `${DIA[new Date(`${p.dia}T12:00:00Z`).getUTCDay()]} ${p.dia.slice(8)}/${p.dia.slice(5, 7)}. ${series.map((s) => `${s.nombre} ${p[s.k] === null || p[s.k] === undefined ? "sin dato" : `${num(Math.round(p[s.k]))} %`}`).join(". ")}`;
    return `<rect tabindex="0" role="button" data-dia="${p.dia}" data-tip="${e(tip)}" aria-label="${e(`${tip}. Ver ese día`)}" x="${x(i) - ancho / 2}" y="${arr}" width="${ancho}" height="${alto - arr - aba}"/>${i % salto === 0 ? `<text class="eje" x="${x(i)}" y="${alto - 8}" text-anchor="middle">${corto(p.dia)}</text>` : ""}`;
  }).join("");
  return `<ul class="leyenda">${series.map((s) => `<li><i class="${s.k}"></i>${e(s.nombre)}</li>`).join("")}</ul><svg class="grafica lineas" viewBox="0 0 ${W} ${alto}" role="img" aria-label="Evolución por día">${guias}${trazos}${zonas}</svg>`;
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
