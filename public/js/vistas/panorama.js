import { e, num, pct, dur, estado, semaforo, textoSemaforo } from "../ui.js";
import { avance } from "../graficas.js";
import { juntar, ESTADOS } from "./maquila.js";
import { delPeriodo, enMuelle, enPatio, muelles, noLlego, promedio, resumenCitas, situacion, tiempos } from "../calculo.js";

const fila = (seccion, titulo, cuerpo) => `<a class="fila" href="#/${seccion}"><h3>${e(titulo)}</h3>${cuerpo}</a>`;
const sin = (error) => `<p class="sin">${e(error.message)}</p>`;
const par = (nombre, valor) => `<span class="par"><b>${e(valor)}</b> ${e(nombre)}</span>`;

const FILAS_MQ = {
  "mq.cumplimiento": ({ c }) => (c.error ? sin(c.error) : `<div class="dato"><strong>${e(pct(c.mfr.cumplimiento))}</strong>${estado(semaforo(c.mfr.semaforo), textoSemaforo(c.mfr.semaforo))}</div>${avance(c.mfr.cumplimiento, c.meta)}
    <p>${num(c.mfr.fabricadoCajas)} de ${num(c.mfr.programadoCajas)} cajas programadas</p>`),
  "mq.averias": ({ a }) => (a.error ? sin(a.error) : `<div class="dato"><strong>${e(pct(a.total.porcentaje))}</strong>${a.total.porcentaje === null ? "" : estado(a.total.excede ? "malo" : "bueno", a.total.excede ? "Sobre el máximo" : "Dentro del máximo")}</div>
    <p>Máximo ${e(pct(a.maximoPorcentaje))}${a.porCausal[0] ? `. Causal principal: ${e(a.porCausal[0].nombre)}` : ""}</p>`),
  "mq.remisiones": ({ r }) => (r.error ? sin(r.error) : `<div class="pares">${Object.entries(ESTADOS).filter(([k]) => r.porEstado[k]).map(([k, [, n]]) => par(k === "EN_RECTIFICACION" ? "en rectificación" : (n[0].toLowerCase() + n.slice(1)).replace(/^(\S+)/, r.porEstado[k] === 1 ? "$1" : "$1s"), num(r.porEstado[k]))).join("") || "<p>No hay remisiones en el periodo.</p>"}</div>`),
  "mq.inventario": ({ i }) => (i.error ? sin(i.error) : `<div class="pares">${par("materiales agotados", num(i.existencias.filter((m) => m.agotado).length))}${par("alertas críticas", i.alertasError ? "Sin dato" : num(i.alertas.filter((x) => x.gravedad === "CRITICA").length))}</div>`),
  "mq.vehiculos": ({ vm }) => (vm.error ? sin(vm.error) : `<div class="pares">${par("en muelle", num(vm.vehiculos.filter(enMuelle).length))}${par("en patio", num(vm.vehiculos.filter(enPatio).length))}${par("llegaron", num(delPeriodo(vm).filter((v) => !noLlego(v)).length))}</div>`),
};

function tira(d) {
  return `<ol class="tira" aria-label="Muelles">${muelles(d).map(({ n, vehiculo: v, otro }) => {
    const s = v ? situacion(v, d.config) : null;
    const texto = v ? `Muelle ${n}: ${v.placa}, ${dur(s.min)}` : otro ? `Muelle ${n}: vehículo de Maquila` : `Muelle ${n}: libre`;
    return `<li class="${v ? `ocupado ${s.nivel}` : otro ? "otro" : "libre"}" data-tip="${e(texto)}"><b>${e(n)}</b></li>`;
  }).join("")}</ol>`;
}

const FILAS_3PD = {
  "3pd.muelles": ({ v }) => {
    if (v.error) return sin(v.error);
    const alertas = v.vehiculos.filter((x) => !x.horaSalida && ["medio", "malo"].includes(situacion(x, v.config).nivel)).length;
    return `<div class="dato"><strong>${num(v.vehiculos.filter(enMuelle).length)}</strong><span>en muelle</span><strong>${num(v.vehiculos.filter(enPatio).length)}</strong><span>en patio</span>${alertas ? estado("medio", `${alertas} sobre la meta`) : estado("bueno", "Todos en tiempo")}</div>${tira(v)}`;
  },
  "3pd.vehiculos": ({ v }) => {
    if (v.error) return sin(v.error);
    const l = delPeriodo(v).filter((x) => x.canal === "3PD");
    return `<div class="pares">${par("llegaron", num(l.filter((x) => !noLlego(x)).length))}${par("ya salieron", num(l.filter((x) => x.horaSalida && !x.cancelado).length))}${par("cancelados", num(l.filter((x) => x.cancelado).length))}</div>`;
  },
  "3pd.tiempos": ({ v }) => {
    if (v.error) return sin(v.error);
    const l = delPeriodo(v).filter((x) => x.canal === "3PD" && !noLlego(x)), c = resumenCitas(l), s = l.filter((x) => x.horaSalida && !x.cancelado);
    return `<div class="dato"><strong>${e(pct(c.enHora))}</strong><span>a la hora de su cita</span></div><p>Promedio en patio ${e(dur(promedio(s.map((x) => tiempos(x).patio))))}, en muelle ${e(dur(promedio(s.map((x) => tiempos(x).muelle))))}</p>`;
  },
};

const FUENTES = {
  c: ["mq.cumplimiento", (api, r) => api.maquila("cumplimiento", r)], a: ["mq.averias", (api, r) => api.maquila("averias", r)],
  r: ["mq.remisiones", (api, r) => api.maquila("remisiones", r)], i: ["mq.inventario", (api, r) => api.maquila("inventario", r)],
  vm: ["mq.vehiculos", (api, r) => api.vehiculos("mq", r)], v: ["3pd.", (api, r) => api.vehiculos("3pd", r)],
};

export const panorama = {
  cargar: (api, r, { perfil }) => juntar(Object.fromEntries(Object.entries(FUENTES)
    .filter(([, [s]]) => perfil.secciones.some((p) => p.startsWith(s))).map(([k, [, f]]) => [k, f(api, r)]))),
  pintar(d, { perfil, secciones }) {
    const lado = (g, nombre, sub, filas) => {
      const mias = Object.keys(filas).filter((s) => perfil.secciones.includes(s));
      return mias.length ? `<section class="lado" data-grupo="${g}"><header><h2>${nombre}</h2><p>${sub}</p></header>${mias.map((s) => fila(s, secciones[s].nombre, filas[s](d))).join("")}</section>` : "";
    };
    return `<div class="panorama">${lado("mq", "Maquila", "Producción y empaque, planta Santo Domingo", FILAS_MQ)}${lado("3pd", "3PD", "Recepción y despacho, bodega J3", FILAS_3PD)}</div>`;
  },
};
