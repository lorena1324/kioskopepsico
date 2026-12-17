/* BODEGAS: muelles, patio y vehículos de hoy en J3, J4 y B9, todos los canales juntos. */
import { e, num, pct, dur, fechaHora, estado, cifra, cifras, panel, tabla, falla } from "../ui.js";
import { delPeriodo, enMuelle, enPatio, muelles, nombreTipologia, operativos, situacion, tiempos } from "../calculo.js";
import { SECCIONES } from "../config.js";
import { juntar } from "./maquila.js";
import { canalDe, detalleMuelle, situacionTexto, tableroMuelles } from "./vehiculos.js";

const canal = (v) => canalDe(v, "bodega");

const tablaPatio = (d, lista) => tabla([
  { t: "Placa", v: (v) => `<b>${e(v.placa)}</b>` }, { t: "Canal", v: (v) => e(canal(v)) }, { t: "Operación", v: (v) => e(v.tipo) },
  { t: "Vehículo", v: (v) => e(nombreTipologia(v, d.config) || "Sin tipología") },
  { t: "Cita", v: (v) => e(v.programado ? fechaHora(v.horaProgramacion) : "Sin cita") },
  { t: "Espera", v: (v) => { const s = situacion(v, d.config); return estado(s.nivel, dur(s.min)); } },
], [...lista].sort((a, b) => situacion(b, d.config).min - situacion(a, d.config).min), "No hay vehículos esperando en patio.");

const tablaHoy = (d, lista) => tabla([
  { t: "Placa", v: (v) => `<b>${e(v.placa)}</b>`, x: (v) => v.placa }, { t: "Canal", v: (v) => e(canal(v)), x: canal },
  { t: "Operación", v: (v) => e(v.tipo), x: (v) => v.tipo }, { t: "Entrada", v: (v) => e(fechaHora(v.horaEntrada)), x: (v) => v.horaEntrada },
  { t: "Salida", v: (v) => e(v.horaSalida ? fechaHora(v.horaSalida) : ""), x: (v) => v.horaSalida || "" },
  { t: "En patio", c: "n", v: (v) => dur(tiempos(v).patio), x: (v) => tiempos(v).patio }, { t: "En muelle", c: "n", v: (v) => dur(tiempos(v).muelle), x: (v) => tiempos(v).muelle },
  { t: "Estado", v: situacionTexto, x: (v) => (v.cancelado ? "Cancelado" : v.horaSalida ? "Salió" : enMuelle(v) ? "En muelle" : "En patio") },
], [...lista].sort((a, b) => (b.horaEntrada || "").localeCompare(a.horaEntrada || "")), "Hoy no ha entrado ningún vehículo.");

function vistaBodega(clave) {
  const bodega = SECCIONES[clave].bodega;
  return {
    sinPeriodo: true,
    dialogo: (c, { d }) => (d.error || !c.startsWith("muelle:") ? null : detalleMuelle(d, c.slice(7), "bodega")),
    cargar: (api, r) => juntar({ d: api.bodega(bodega, r) }),
    pintar({ d }) {
      if (d.error) return falla(d.error);
      const lista = muelles(d), ocupados = lista.filter((m) => m.vehiculo).length, activos = d.vehiculos.filter((v) => !v.horaSalida), patio = d.vehiculos.filter(enPatio);
      const alertas = activos.filter((v) => situacion(v, d.config).nivel === "malo").length, hoy = delPeriodo(d), salieron = operativos(hoy).filter((v) => v.horaSalida).length;
      return `<div class="rejilla"><section class="panel ancho">${cifras(
        cifra(`Ocupación de ${bodega}`, pct(lista.length ? Math.round((ocupados / lista.length) * 100) : 0), `${num(ocupados)} de ${num(lista.length)} ${lista.length === 1 ? "muelle" : "muelles"}`),
        cifra("En muelle", num(activos.filter(enMuelle).length)), cifra("En patio", num(patio.length)),
        cifra("Muelles libres", `${num(lista.length - ocupados)} de ${num(lista.length)}`), cifra("Llevan 4 h o más", num(alertas), "en muelle o en patio"),
        cifra("Entraron hoy", num(hoy.length)), cifra("Salieron hoy", num(salieron)))}</section>
        ${panel(`Muelles de ${bodega}`, tableroMuelles(d, "bodega"), { clase: "ancho", nota: "Máximo 4 horas en muelle." })}
        ${panel("En patio", tablaPatio(d, patio), { clase: "ancho", nota: "Máximo 4 horas en patio." })}
        ${panel("Vehículos de hoy", tablaHoy(d, hoy), { clase: "ancho", nota: "Día operativo de 6 a 6." })}</div>`;
    },
  };
}

export const vistasBodegas = Object.fromEntries(Object.keys(SECCIONES).filter((k) => SECCIONES[k].grupo === "bodegas").map((k) => [k, vistaBodega(k)]));
