/* Proyecto de Supabase de RECEPCION-INLO (login del kiosko y datos de 3PD).
   La clave publicable puede ir en el navegador: lo que protege los datos son
   las funciones de supabase/kiosko.sql. NUNCA poner aquí la secret/service_role. */
export const SUPABASE_URL = "https://kihpfbxgdjnwkhsobpez.supabase.co";
export const SUPABASE_CLAVE = "sb_publishable_zSUQYGfgS74jbb1JfcBbkg_Q2BkgsIH";

/* Posiciones de almacenamiento de J3 mientras supabase/kiosko.sql no traiga las de RECEPCION-INLO
   (Configuración → Ocupación de bodega → Ubicaciones totales). Las ocupadas salen del WMS (supabase/functions/kiosko-ocupacion). */
export const POSICIONES_J3 = 1852;
/* Nombre con el que quedó publicada la función en Supabase. */
export const FUNCION_OCUPACION = "kiosko-ocupacion";

/* `permiso`: la vista usa la visión de otra sección; no se asigna aparte. */
export const SECCIONES = {
  "mq.capacidad": { grupo: "mq", nombre: "Capacidad", detalle: "Capacidad, programado y realizado", permiso: "mq.cumplimiento" },
  "mq.cumplimiento": { grupo: "mq", nombre: "Cumplimiento", detalle: "Producción contra lo programado" },
  "mq.averias": { grupo: "mq", nombre: "Averías", detalle: "Porcentaje, causales y materiales" },
  "mq.remisiones": { grupo: "mq", nombre: "Remisiones", detalle: "Estado de cada remisión" },
  "mq.inventario": { grupo: "mq", nombre: "Inventario", detalle: "Existencias y alertas" },
  "mq.vehiculos": { grupo: "mq", nombre: "Vehículos MQ", detalle: "Vehículos del canal Maquila" },
  "3pd.capacidad": { grupo: "3pd", nombre: "Capacidad", detalle: "Capacidad, despachos e inconvenientes", permiso: "3pd.vehiculos" },
  "3pd.muelles": { grupo: "3pd", nombre: "Muelles y patio", detalle: "Qué está pasando ahora" },
  "3pd.vehiculos": { grupo: "3pd", nombre: "Vehículos", detalle: "Listado del periodo" },
  "3pd.tiempos": { grupo: "3pd", nombre: "Citas y tiempos", detalle: "Puntualidad y permanencia" },
  "bodegas.j3": { grupo: "bodegas", nombre: "J3", detalle: "Vehículos y muelles de J3", bodega: "J3" },
  "bodegas.j4": { grupo: "bodegas", nombre: "J4", detalle: "Vehículos y muelles de J4", bodega: "J4" },
  "bodegas.b9": { grupo: "bodegas", nombre: "B9", detalle: "Vehículos y muelles de B9", bodega: "B9" },
};

/* Muelles de cada bodega. Mandan sobre la configuración de RECEPCION-INLO. */
export const MUELLES = { J3: 7, J4: 3, B9: 1 };

export const GRUPOS = { mq: { nombre: "Maquila" }, "3pd": { nombre: "3PD" }, bodegas: { nombre: "Bodegas" } };

/* Las que se asignan a cada persona (las mismas de supabase/kiosko.sql). */
export const ASIGNABLES = Object.keys(SECCIONES).filter((s) => !SECCIONES[s].permiso);
const delGrupo = (g) => ASIGNABLES.filter((s) => SECCIONES[s].grupo === g);

/* Lo que trae cada rol de entrada; el administrador lo ajusta por persona. */
export const ROLES = {
  administrador: { nombre: "Administrador", secciones: ASIGNABLES },
  gerencia: { nombre: "Gerencia", secciones: ASIGNABLES },
  pepsico: { nombre: "PepsiCo", secciones: ASIGNABLES.filter((s) => s !== "mq.inventario") },
  maquila: { nombre: "Maquila", secciones: delGrupo("mq") },
  "3pd": { nombre: "3PD", secciones: delGrupo("3pd") },
};
