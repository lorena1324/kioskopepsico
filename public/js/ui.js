/* Piezas de pantalla. Todo lo que viene de datos pasa por e(). */
const ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export const e = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ESCAPES[c]);

const fmt = new Intl.NumberFormat("es-CO", { maximumFractionDigits: 0 });
const fmt1 = new Intl.NumberFormat("es-CO", { maximumFractionDigits: 1 });
const hay = (n) => n !== null && n !== undefined && !Number.isNaN(Number(n));
export const num = (n) => (hay(n) ? fmt.format(n) : "Sin dato");
export const dec = (n) => (hay(n) ? fmt1.format(n) : "Sin dato");
/* Cero cajas programadas no es una cifra: nadie ha cargado el plan. */
export const plan = (n) => (n ? num(n) : "Sin plan");
export const pct = (n) => (hay(n) ? `${fmt1.format(n)} %` : "Sin dato");

export function dur(min) {
  if (!hay(min)) return "Sin dato";
  const m = Math.round(min);
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")}`;
}

const MES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
export function fecha(t) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(t || "");
  return m ? `${+m[3]} ${MES[+m[2] - 1]}` : "Sin fecha";
}
export const fechaHora = (t) => (t ? `${fecha(t)} ${String(t).slice(11, 16)}` : "");

const ICONO = { bueno: "M4 12l5 5L20 6", medio: "M12 4v10M12 18.5v.5", malo: "M6 6l12 12M18 6L6 18", normal: "M5 12h14" };
export const estado = (clase, texto) =>
  `<span class="estado ${clase}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONO[clase] || ICONO.normal}"/></svg>${e(texto)}</span>`;

export const semaforo = (s) => ({ VERDE: "bueno", AMARILLO: "medio", ROJO: "malo" })[s] || "normal";
export const textoSemaforo = (s) => ({ VERDE: "En meta", AMARILLO: "Cerca de la meta", ROJO: "Bajo la meta" })[s] || "Sin programación";

/* Cifra que, al tocarla, filtra la lista de abajo. */
export const cifraFiltro = (nombre, valor, poner, activa) =>
  `<button type="button" class="cifra toca" data-poner="${e(poner)}" aria-pressed="${!!activa}"><span class="dt">${e(nombre)}</span><span class="dd">${e(valor)}</span></button>`;
export const cifra = (nombre, valor, nota = "", extra = "") =>
  `<div class="cifra"><dt>${e(nombre)}</dt><dd>${e(valor)}</dd>${nota || extra ? `<p>${e(nota)}${extra}</p>` : ""}</div>`;
export const cifras = (...lista) => `<dl class="cifras">${lista.join("")}</dl>`;

export const panel = (titulo, cuerpo, { nota = "", clase = "", accion = "" } = {}) =>
  `<section class="panel ${clase}"><header><h2>${e(titulo)}</h2>${accion}${nota ? `<p>${e(nota)}</p>` : ""}</header>${cuerpo}</section>`;

export const vacio = (texto) => `<p class="vacio">${e(texto)}</p>`;
export const falla = (error) => `<div class="falla" role="status">${estado("medio", "Sin información")}<p>${e(error.message)}</p></div>`;

/* columnas: [{ t: título, v: fila → HTML ya escapado, x: fila → texto para descargar, c: "n" si es número }] */
export function tabla(columnas, filas, siVacia) {
  if (!filas.length) return vacio(siVacia);
  const cabeza = columnas.map((c) => `<th scope="col" class="${c.c || ""}">${e(c.t)}</th>`).join("");
  const cuerpo = filas.map((f) => `<tr>${columnas.map((c) => `<td class="${c.c || ""}">${c.v(f)}</td>`).join("")}</tr>`).join("");
  return `<div class="tabla"><table><thead><tr>${cabeza}</tr></thead><tbody>${cuerpo}</tbody></table></div>`;
}

/* CSV que Excel abre bien en español. El apóstrofo evita que una celda se ejecute como fórmula. */
export function celdaCsv(x) {
  let t = String(x ?? "");
  if (/^[=+\-@\t\r]/.test(t) && !/^-?\d+([.,]\d+)?$/.test(t)) t = "'" + t;
  return `"${t.replace(/"/g, '""')}"`;
}

export function descargar(nombre, columnas, filas) {
  const lineas = [columnas.map((c) => celdaCsv(c.t)), ...filas.map((f) => columnas.map((c) => celdaCsv(c.x(f))))];
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob(["﻿" + lineas.map((l) => l.join(";")).join("\r\n")], { type: "text/csv;charset=utf-8" }));
  a.download = `${nombre}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
