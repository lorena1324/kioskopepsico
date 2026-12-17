/* DATOS INVENTADOS para probar la pantalla en el equipo. No se publica.
   El usuario es el rol (administrador, gerencia, pepsico, maquila, 3pd); la contraseña, cualquiera. */
import { ROLES } from "/js/config.js";
import { sumarDias } from "/js/calculo.js";

let rol = null;
const falla = (codigo, m) => Object.assign(new Error(m), { codigo });
const local = (min) => new Date(Date.now() - 5 * 3_600_000 - min * 60_000).toISOString().slice(0, 16);
const semilla = (n) => { const x = Math.sin(n * 99.7) * 10000; return x - Math.floor(x); };
const dias = ({ desde, hasta }) => { const l = []; for (let d = desde; d <= hasta; d = sumarDias(d, 1)) l.push(d); return l; };

const TIPOS = [["t1", "Mula 40"], ["t2", "Sencillo"], ["t3", "Turbo"]];
const META = { t1: 210, t2: 120, t3: 75 };
function vehiculo(i, canal, hace, { muelle, salio, cita = 5, cancelado, placa = `${["SVD", "WNW", "TKL", "GHJ"][i % 4]}${100 + i * 37}` }) {
  const entrada = local(hace), tip = TIPOS[i % 3], sube = local(Math.max(1, hace - 25));
  const patio = !muelle && !salio;
  return {
    id: `${canal}${i}`, placa, canal, horaEntrada: entrada, horaSalida: salio ? local(salio) : null, programado: cita !== null,
    horaProgramacion: cita === null ? "" : local(hace + cita), ubicacion: patio ? "Patio" : "Muelle", destino: patio ? "Patio" : `Muelle ${muelle || 3}`, numeroMuelle: patio ? "" : String(muelle || 3),
    tipo: ["Cargue", "Descargue", "Ambos"][i % 3], tipologia: tip[0], tipologiaNombre: tip[1], modalidad: i % 2 ? "Paletizado" : "Arrumado", avanceTipo: i % 3 === 2 ? "Descargue" : null, avance: salio ? 100 : muelle ? 35 + i * 9 : 0,
    cancelado: !!cancelado, llegoCancelado: false, motivoCancelacion: cancelado ? "El proveedor no envió el vehículo" : null,
    historial: [{ fecha: entrada, tipo: "entrada", ubicacion: "Patio" }, ...(patio ? [] : [{ fecha: sube, tipo: "ubicacion", ubicacion: `Muelle ${muelle || 3}` }]), ...(salio ? [{ fecha: local(salio), tipo: "salida" }] : [])],
  };
}

const V3 = [
  vehiculo(1, "3PD", 70, { muelle: 1 }), vehiculo(2, "3PD", 300, { muelle: 2, cita: -20 }), vehiculo(3, "3PD", 480, { muelle: 4, cita: -45 }), vehiculo(4, "3PD", 40, { muelle: 6, cita: 15 }),
  vehiculo(5, "3PD", 35, { cita: null }), vehiculo(6, "3PD", 155, { cita: -35 }), vehiculo(7, "Otro", 20, { cita: null, placa: "<b>X</b>" }),
  ...Array.from({ length: 9 }, (_, i) => vehiculo(i + 10, "3PD", 60 + i * 45, { salio: 5 + i * 20, cita: [-3, 8, -25, 40, 2, null, -5, 14, -60][i] })),
  vehiculo(25, "3PD", 100, { salio: 100, cita: 0, cancelado: true }),
];
const VM = [vehiculo(30, "MQ", 90, { muelle: 5 }), vehiculo(31, "MQ", 30, {}), ...Array.from({ length: 4 }, (_, i) => vehiculo(i + 40, "MQ", 120 + i * 60, { salio: 20 + i * 30, cita: -4 }))];

/* Historia inventada para la evolución: unos vehículos por día, ya terminados. */
function historia(canal, { desde, hasta }) {
  const l = [], hoy = new Date(Date.now() - 11 * 3_600_000).toISOString().slice(0, 10);
  for (const [k, d] of dias({ desde, hasta }).entries()) if (d < hoy) for (let i = 0; i < 6; i++) {
    const tip = TIPOS[i % 3], min = Math.round(META[tip[0]] * (0.5 + semilla(k * 7 + i + canal.length) * 0.65)), ini = Date.parse(`${d}T0${7 + (i % 3)}:15:00-05:00`) + i * 1_800_000, t = (m) => new Date(ini + m * 60_000 - 5 * 3_600_000).toISOString().slice(0, 16);
    l.push({ id: `h${canal}${d}${i}`, placa: `HIS${100 + i}`, canal, horaEntrada: t(0), horaSalida: t(20 + min), programado: true, horaProgramacion: t(i * 6 - 12), ubicacion: "Muelle", destino: "Muelle 1", numeroMuelle: "1", tipo: "Descargue", tipologia: tip[0], tipologiaNombre: tip[1], avance: 100, historial: [{ fecha: t(0), tipo: "entrada", ubicacion: "Patio" }, { fecha: t(20), tipo: "ubicacion", ubicacion: "Muelle 1" }, { fecha: t(20 + min), tipo: "salida" }] });
  }
  return l;
}

const PROD = [["300033679", "Surtido Lonchera 24x1", 1958], ["300041220", "Oferta Papas Limón x2", 1420], ["300029871", "Reempaque Maíz 12x1", 960], ["300050112", "Multipack Tocineta x6", 486]];

const MAQUILA = {
  cumplimiento(r) {
    const porDia = dias(r).map((d, i) => { const p = 4800 + Math.round(semilla(i + 3) * 900), f = Math.round(p * (0.86 + semilla(i + 7) * 0.14)); return { fechaOperativa: d, programadoCajas: p, fabricadoCajas: f, cumplimiento: (f / p) * 100 }; });
    const p = porDia.reduce((a, d) => a + d.programadoCajas, 0), f = porDia.reduce((a, d) => a + d.fabricadoCajas, 0), s = (x) => (x >= 95 ? "VERDE" : x >= 85 ? "AMARILLO" : "ROJO");
    const parte = (nombre, a, b) => ({ nombre, programadoCajas: Math.round(p * a), fabricadoCajas: Math.round(p * a * b), cumplimiento: b * 100, semaforo: s(b * 100) });
    return { meta: 95, kilos: r.desde === r.hasta ? Math.round(f * 2.4) : null, mfr: { programadoCajas: p, fabricadoCajas: f, faltanteCajas: p - f, cumplimiento: (f / p) * 100, semaforo: s((f / p) * 100), extraoficialesCajas: 120 }, porDia,
      porTurno: [parte("Turno 1", 0.4, 0.97), parte("Turno 2", 0.35, 0.93), parte("Turno 3", 0.25, 0.81)], porArmado: [parte("Surtido", 0.45, 0.96), parte("Oferta", 0.3, 0.91), parte("Reempaque", 0.25, 0.88)],
      motivos: [{ texto: "Falta de producto intermedio", veces: 3 }, { texto: "Ausentismo del grupo", veces: 2 }] };
  },
  capacidad: (r) => ({ lineasActivas: 6, dias: dias(r).slice(-7).map((d, i) => {
    const l = ["L1", "L2", "L3", "L4", "MANUAL 1", "REEMPAQUES"].map((nombre, j) => { const horas = Math.round((10 + semilla(i * 5 + j) * 12) * 2) / 2, maximo = Math.round(horas * 62); return { nombre, horas, maximo, programado: Math.round(maximo * 0.85) }; });
    const p = l.reduce((a, x) => a + x.programado, 0), m = l.reduce((a, x) => a + x.maximo, 0);
    return { dia: d, lineas: l, turnos: [["Turno 1", 0.4, 0.97], ["Turno 2", 0.35, 0.92], ["Turno 3", 0.25, 0.8]].map(([nombre, a, b]) => ({ nombre, horas: 7.5, maximo: Math.round(m * a), programado: Math.round(p * a), realizado: Math.round(p * a * b) })), personal: { requeridas: 120, cubiertas: 112 } };
  }) }),
  hora: (r) => ({ fecha: r.hasta, cierre: { objetivoCajas: 3100, realCajas: 2790, cumplimiento: 90, estado: "ATRASADA" }, filas: Array.from({ length: 22 }, (_, i) => ({ hora: `${String((i + 6) % 24).padStart(2, "0")}:00`, metaCajas: [7, 15].includes(i) ? 0 : 230, realCajas: i < 14 ? Math.round(150 + semilla(i) * 110) : 0 })), productos: PROD.map(([codigo, descripcion, meta], i) => ({ codigo, descripcion, meta, real: Math.round(meta * (0.95 - i * 0.12)) })) }),
  averias: (r) => ({ maximoPorcentaje: 1, total: { averiada: 63.5, registros: 14, porcentaje: 1.32, excede: true, unidadesMezcladas: true, porClase: { PI: { averiada: 48, porcentaje: 1 }, INSUMO: { averiada: 15.5, porcentaje: 0.32 } } },
    porDia: dias(r).map((d, i) => ({ fechaOperativa: d, averiada: 60 * semilla(i + 1), porcentaje: 0.4 + semilla(i + 2) * 1.2 })), porCausal: [["Estallado", 30], ["Bajo de aire", 18], ["Sello débil", 15.5]].map(([nombre, averiada]) => ({ nombre, averiada, participacion: (averiada / 63.5) * 100 })),
    topMateriales: [{ codigo: "PI-221", nombre: "Papas Limón 25 g", unidad: "UND", clase: "PI", averiada: 48 }, { codigo: "IN-090", nombre: "Caja corrugada 24x1", unidad: "KG", clase: "INSUMO", averiada: 15.5 }], conclusion: ["Las averías superan el máximo permitido.", "La causal con mayor participación es Estallado."] }),
  remisiones(r) {
    const E = ["VALIDADA", "APROBADA", "ENTREGADA", "BORRADOR", "RECHAZADA", "APROBADA", "EN_RECTIFICACION"];
    const items = Array.from({ length: 18 }, (_, i) => ({ consecutivo: `2026-${4210 - i}`, estado: E[i % 7], fechaOperativa: r.hasta, turno: `Turno ${(i % 3) + 1}`, codigo: PROD[i % 4][0], producto: PROD[i % 4][1], cajas: 120 + i * 8, estibas: "2 estibas + 21 cajas", extraoficial: i === 5, motivoRechazo: E[i % 7] === "RECHAZADA" ? "Estiba con caja golpeada" : null }));
    return { porEstado: items.reduce((a, x) => ((a[x.estado] = (a[x.estado] || 0) + 1), a), {}), total: 18, items };
  },
  inventario: () => ({ consultadoEn: new Date().toISOString(), avisos: [], alertasError: null,
    existencias: [["PI-221", "Papas Limón 25 g", "UND", "PI", 48200, false], ["IN-090", "Caja corrugada 24x1", "UND", "INSUMO", 0, true], ["300033679", "Surtido Lonchera 24x1", "CJ", "PT", 640, false]].map(([codigo, nombre, unidad, clase, cantidad, agotado]) => ({ codigo, nombre, unidad, clase, cantidad, disponible: cantidad, agotado, diasEnBodegaMax: agotado ? null : 12 })),
    alertas: [{ tipo: "NO_ALCANZA_DPP", gravedad: "CRITICA", codigo: "IN-090", descripcion: "Caja corrugada 24x1", falta: 1400, unidad: "UND" }, { tipo: "PT_SIN_RECETA", gravedad: "ADVERTENCIA", codigo: "300050112", descripcion: "Multipack Tocineta x6" }] }),
};

let LISTA = [
  { id: "1", correo: "admin@ejemplo.test", nombre: "Administración", rol: "administrador", secciones: ROLES.administrador.secciones, activo: true, asignado: true, yo: true },
  { id: "2", correo: "cliente@ejemplo.test", nombre: "Cliente PepsiCo", rol: "pepsico", secciones: ROLES.pepsico.secciones, activo: true, asignado: true },
  { id: "3", correo: "nuevo@ejemplo.test", nombre: "", rol: null, secciones: null, activo: null, asignado: false, rolRecepcion: "operario" },
];

/* ?ejemplo=vacio: un día sin nada, para ver que no salgan ceros engañosos. */
const VACIO = new URLSearchParams(location.search).get("ejemplo")?.startsWith("vacio");
const sinNada = { cumplimiento: { meta: 95, kilos: null, mfr: { programadoCajas: 0, fabricadoCajas: 0, faltanteCajas: 0, cumplimiento: null, semaforo: null, extraoficialesCajas: 0 }, porDia: [], porTurno: [], porArmado: [], motivos: [] }, capacidad: { lineasActivas: 6, dias: [] }, hora: { filas: [], cierre: null, totalMeta: 0, totalReal: 0, productos: [] }, averias: { maximoPorcentaje: 1, total: { averiada: 0, registros: 0, porcentaje: null, excede: false, porClase: {} }, porDia: [], porCausal: [], topMateriales: [], conclusion: [] }, remisiones: { porEstado: {}, total: 0, items: [] }, inventario: { avisos: [], existencias: [], alertas: [], alertasError: null } };

export const api = {
  haySesion: () => false,
  async entrar(correo) { rol = correo.split("@")[0]; if (!ROLES[rol]) throw falla("SIN_ACCESO", "Su usuario todavía no tiene visión en el kiosko. Pida acceso al administrador."); return this.perfil(); },
  perfil: async () => ({ nombre: `Ejemplo ${ROLES[rol].nombre}`, rol, secciones: ROLES[rol].secciones }),
  salir: async () => { rol = null; },
  async vehiculos(s, r) {
    return { corte: 6, ...r, config: { muelles: 8, primerMuelle: 1, posicionesTotales: 1852, limitePatio: 120, capacidadDiaria: 12, tipologias: TIPOS.map(([id, nombre]) => ({ id, nombre, tiempos: { Cargue: { meta: META[id], metaPaletizado: 45 }, Descargue: { meta: META[id] } } })) }, muellesOtroCanal: s === "mq" ? ["1", "2", "4", "6"] : ["5"], vehiculos: VACIO ? [] : [...(s === "mq" ? VM : V3), ...historia(s === "mq" ? "MQ" : "3PD", r)] };
  },
  async bodega(b, r) {
    const base = await this.vehiculos("3pd", r), ct = (l, texto) => l.map((v) => ({ ...v, canalTexto: texto ?? v.canal }));
    const OTRAS = {
      J4: [vehiculo(50, "Otro", 60, { muelle: 1, placa: "JKL204" }), vehiculo(51, "Otro", 262, { muelle: 3, placa: "MNO318" }), vehiculo(52, "Otro", 30, { placa: "PQR451" }), vehiculo(53, "Otro", 200, { salio: 40, placa: "STU562" })],
      B9: [vehiculo(60, "Otro", 45, { muelle: 1, placa: "VWX673" }), vehiculo(61, "Otro", 25, { placa: "YZA784" }), vehiculo(62, "Otro", 300, { salio: 90, placa: "BCD895" })],
    };
    const vehiculos = VACIO ? [] : b === "J3" ? [...ct(V3), ...ct(VM, "MQ"), ...ct([vehiculo(32, "MQ", 50, { muelle: 10, placa: "S86056" })], "MQ")] : ct(OTRAS[b], b === "J4" ? "Alkosto" : "");
    return { ...base, bodega: b, config: { ...base.config, muelles: 0 }, muellesOtroCanal: [], vehiculos };
  },
  async maquila(recurso, r) { if (new URLSearchParams(location.search).get("ejemplo") === "sinmq") throw falla("MQ_SIN_CONFIGURAR", "Maquila todavía no está conectada al kiosko."); return VACIO ? sinNada[recurso] : MAQUILA[recurso](r); },
  almacenamiento: async (total = 1852) => {
    const porSeccion = VACIO ? {} : { Almacenamiento: 1303, Picking: 339, BQUILLA: 120, "Almacenamiento 1,60": 108, Recibo: 82, Averias: 20 };
    const cuentan = Object.keys(porSeccion).filter((s) => s.startsWith("Almacenamiento")), ocupadas = cuentan.reduce((x, s) => x + porSeccion[s], 0);
    return { total, ocupadas, libres: Math.max(0, total - ocupadas), pct: (ocupadas / total) * 100, porSeccion, cuentan, fecha: new Date().toISOString().slice(0, 10), consultadoEn: new Date().toISOString() };
  },
  cobertura: async () => {
    const sku = (codigo, nombre, saldo, porDia) => ({ codigo, nombre, unidad: "CARTON", saldo, salidas: porDia * 30, porDia, cobertura: porDia ? saldo / porDia : null });
    const hoy = new Date().toISOString().slice(0, 10), desde = new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10);
    return { bodega: "J3", dias: 30, desde, hasta: hoy, consultadoEn: new Date().toISOString(), truncado: false,
      skus: VACIO ? [] : [sku("300066508", "DETODITO MIX 165G", 351, 0.77), sku("300050536", "MANI SALADO 40G", 40, 0.8), sku("300011111", "PAPAS MARGARITA 25G", 2400, 420),
        sku("300022222", "CHEETOS 32G", 900, 95), sku("300033333", "DORITOS MEGA QUESO 45G", 1560, 200), sku("300044444", "TOSTITOS 200G", 120, 0)] };
  },
  usuarios: async () => structuredClone(LISTA),
  guardarUsuario: async (u) => { LISTA = LISTA.map((x) => (x.id === u.id ? { ...x, ...u, asignado: true } : x)); },
};
