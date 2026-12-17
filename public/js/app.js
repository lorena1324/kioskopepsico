import { GRUPOS, ROLES, SECCIONES } from "./config.js";
import { diaOperativo, sumarDias } from "./calculo.js";
import { descargar, e, falla } from "./ui.js";
import { activarDetalle } from "./graficas.js";
import { icono, muelleSvg } from "./iconos.js";
import { olvidarCopias, panorama } from "./vistas/inicio.js";
import { vistasMaquila } from "./vistas/maquila.js";
import { vistasVehiculos } from "./vistas/vehiculos.js";
import { vistasBodegas } from "./vistas/bodegas.js";
import { olvidarMeses, vistasCapacidad } from "./vistas/capacidad.js";
import { usuarios } from "./vistas/usuarios.js";

const REFRESCO_MS = 60_000, ROTACION_MS = 20_000, DIAS_MAXIMO = 93;
const $ = (id) => document.getElementById(id);
const VISTAS = { panorama, usuarios, ...vistasMaquila, ...vistasVehiculos, ...vistasCapacidad, ...vistasBodegas };

/* Datos de ejemplo: solo existen en el servidor local (npm run dev), nunca en el sitio publicado. */
const ejemplo = location.hostname === "localhost" && new URLSearchParams(location.search).has("ejemplo");
const { api } = ejemplo ? await import("/ejemplo/api.js") : await import("./api.js");

let perfil = null, vista = "panorama", datos = null, filtros = {}, abierto = null;
let turno = 0, ultimaBuena = null, rotacion = null;

/* ---------- sesión ---------- */
function mostrarLogin(mensaje = "") {
  perfil = null; datos = null; filtros = {}; turno++;
  olvidarCopias(); olvidarMeses();
  $("dialogo").close(); $("menu").open = false;
  rotar(false);
  $("vista").innerHTML = "";
  $("kiosko").hidden = true; $("login").hidden = false;
  $("error-login").textContent = mensaje;
  $("clave").value = "";
  $("correo").focus();
}

function mostrarKiosko(p) {
  olvidarCopias(); olvidarMeses();
  perfil = p;
  $("login").hidden = true; $("kiosko").hidden = false;
  $("u-nombre").textContent = p.nombre || "Usuario";
  $("u-rol").textContent = ROLES[p.rol]?.nombre || p.rol;
  navegar();
}

$("form-login").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const correo = $("correo").value.trim(), clave = $("clave").value, boton = ev.target.querySelector(".principal");
  if (!correo || !clave) { $("error-login").textContent = "Escriba el correo y la contraseña."; return; }
  boton.disabled = true; boton.textContent = "Entrando…"; $("error-login").textContent = "";
  try { const p = await api.entrar(correo, clave, $("recordar").checked); $("clave").value = ""; location.hash = "#/panorama"; mostrarKiosko(p); }
  catch (err) { $("error-login").textContent = err.message; }
  finally { boton.disabled = false; boton.textContent = "Iniciar sesión"; }
});

$("ver-clave").addEventListener("click", (ev) => {
  const ver = $("clave").type === "password";
  $("clave").type = ver ? "text" : "password";
  ev.target.textContent = ver ? "Ocultar" : "Ver";
  ev.target.setAttribute("aria-pressed", ver);
});

$("salir").addEventListener("click", async () => { await api.salir(); mostrarLogin(); });

/* ---------- periodo ---------- */
let rangoPropio = null;
function rango() {
  return rangoDe($("preset").value);
}
/* Un día que no ha llegado saldría todo en cero: no se puede elegir. */
const limitar = () => { $("desde").max = $("hasta").max = diaOperativo(); };
function rangoDe(p) {
  const hoy = diaOperativo();
  if (p === "ayer") return { desde: sumarDias(hoy, -1), hasta: sumarDias(hoy, -1) };
  if (p === "30") return { desde: sumarDias(hoy, -29), hasta: hoy };
  if (p === "anterior") { const fin = sumarDias(hoy.slice(0, 8) + "01", -1); return { desde: fin.slice(0, 8) + "01", hasta: fin }; }
  if (p === "7") return { desde: sumarDias(hoy, -6), hasta: hoy };
  if (p === "mes") return { desde: hoy.slice(0, 8) + "01", hasta: hoy };
  if (p === "rango" && rangoPropio) return rangoPropio;
  return { desde: hoy, hasta: hoy };
}
const rangoDeVista = () => (VISTAS[vista].sinPeriodo ? { desde: diaOperativo(), hasta: diaOperativo() } : rango());

$("preset").addEventListener("change", () => {
  const propio = $("preset").value === "rango";
  limitar();
  $("rango").hidden = !propio;
  if (propio) { rangoPropio ??= { desde: diaOperativo(), hasta: diaOperativo() }; $("desde").value = rangoPropio.desde; $("hasta").value = rangoPropio.hasta; }
  cargar(true);
});
$("rango").addEventListener("change", () => {
  const desde = $("desde").value, hasta = $("hasta").value;
  const dias = (Date.parse(hasta) - Date.parse(desde)) / 86_400_000 + 1;
  const malo = !(dias >= 1 && dias <= DIAS_MAXIMO) ? `Elija entre 1 y ${DIAS_MAXIMO} días, con la fecha inicial primero.` : hasta > diaOperativo() ? "Ese día todavía no llega." : "";
  if (malo) { $("actualizado").textContent = malo; $("actualizado").className = "viejo"; return; }
  rangoPropio = { desde, hasta };
  cargar(true);
});
$("periodo").addEventListener("submit", (ev) => ev.preventDefault());

/* ---------- navegación ---------- */
const grupoDe = (v) => SECCIONES[v]?.grupo || v;
const puede = (v) => v === "panorama" || (v === "usuarios" ? perfil.rol === "administrador" : perfil.secciones.includes(SECCIONES[v]?.permiso || v));
const permitidas = () => Object.keys(SECCIONES).filter(puede);

function navegar() {
  if (!perfil) return;
  const pedida = decodeURIComponent(location.hash.replace(/^#\//, "")) || "panorama";
  const nueva = Object.hasOwn(VISTAS, pedida) && puede(pedida) ? pedida : "panorama";
  if (nueva !== vista) { filtros = {}; abierto = null; datos = null; }
  vista = nueva;
  $("dialogo").close(); $("menu").open = false;
  const grupo = grupoDe(vista);
  document.body.dataset.grupo = grupo;
  const enlace = (href, texto, g, ic) => `<a class="nav-grupo" href="#/${href}" data-grupo="${g}" ${grupo === g ? 'aria-current="true"' : ""}>${icono(ic)}${e(texto)}</a>`;
  const ICONO = { mq: "fabrica", "3pd": "bodega", bodegas: "camion" };
  const bloque = (g, x) => {
    const suyas = permitidas().filter((k) => SECCIONES[k].grupo === g);
    return suyas.length ? `<div class="nav-bloque ${grupo === g ? "abierto" : ""}" data-grupo="${g}">${enlace(suyas[0], x.nombre, g, ICONO[g])}<div class="nav-secciones">${suyas.map((k) => `<a href="#/${k}" ${k === vista ? 'aria-current="page"' : ""}>${e(SECCIONES[k].nombre)}</a>`).join("")}</div></div>` : "";
  };
  $("grupos").innerHTML = enlace("panorama", "Panorama", "panorama", "tablero") +
    Object.entries(GRUPOS).map(([g, x]) => bloque(g, x)).join("") +
    (puede("usuarios") ? enlace("usuarios", "Usuarios", "usuarios", "persona") : "");
  $("titulo-grupo").textContent = GRUPOS[grupo]?.nombre || "";
  $("titulo-grupo").hidden = !GRUPOS[grupo];
  $("titulo-vista").textContent = SECCIONES[vista]?.nombre || (vista === "usuarios" ? "Usuarios" : "Panorama");
  const sinPeriodo = !!VISTAS[vista].sinPeriodo;
  $("preset").hidden = sinPeriodo; $("rango").hidden = sinPeriodo || $("preset").value !== "rango";
  window.scrollTo(0, 0);
  cargar(true);
}
window.addEventListener("hashchange", navegar);

/* ---------- carga y pintado ---------- */
const contexto = () => ({ rango: rangoDeVista(), filtros, perfil, secciones: SECCIONES, abierto, api });

async function cargar(nueva) {
  if (!perfil) return;
  const mio = ++turno;
  if (nueva) { $("vista").setAttribute("aria-busy", "true"); if (!datos) $("vista").innerHTML = '<p class="cargando">Leyendo la información…</p>'; }
  try {
    const d = await VISTAS[vista].cargar(api, rangoDeVista(), contexto());
    if (mio !== turno) return;
    datos = d; ultimaBuena = new Date();
    pintar();
    $("actualizado").textContent = `Actualizado a las ${ultimaBuena.toLocaleTimeString("es-CO", { hour: "2-digit", minute: "2-digit" })}`;
    $("actualizado").className = "";
  } catch (err) {
    if (mio !== turno) return;
    if (err.codigo === "SESION") return mostrarLogin(err.message);
    console.error(err);
    // Un corte al refrescar deja lo último que se leyó, dicho claramente. Al cambiar de vista o de periodo no hay qué dejar.
    if (datos && !nueva) { $("actualizado").textContent = `Sin actualizar desde las ${ultimaBuena.toLocaleTimeString("es-CO", { hour: "2-digit", minute: "2-digit" })}. ${err.codigo ? err.message : ""}`; $("actualizado").className = "viejo"; }
    else { datos = null; $("vista").innerHTML = falla(err.codigo ? err : { message: "No fue posible mostrar esta información." }); $("actualizado").textContent = ""; }
  } finally { if (mio === turno) $("vista").removeAttribute("aria-busy"); }
}

function pintar() {
  const activo = document.activeElement, campo = activo?.dataset?.filtro, sel = campo && activo.selectionStart;
  $("vista").innerHTML = VISTAS[vista].pintar(datos, contexto());
  if (campo) {
    const otra = $("vista").querySelector(`[data-filtro="${campo}"]`);
    otra?.focus();
    if (otra?.type === "search") otra.setSelectionRange(sel, sel);
  }
}

$("vista").addEventListener("input", (ev) => { const k = ev.target.dataset.filtro; if (k && datos) { filtros[k] = ev.target.value; pintar(); } });
$("vista").addEventListener("change", (ev) => VISTAS[vista].alCambiar?.(ev));
$("vista").addEventListener("submit", async (ev) => {
  try {
    const r = await VISTAS[vista].alEnviar?.(ev, contexto());
    if (r) { abierto = r.abierto; await cargar(false); $("actualizado").textContent = r.aviso; }
  } catch (err) { mostrarLogin(err.message); }
});
/* Tocar una tarjeta: data-dialogo abre su detalle, data-poner filtra y data-dia lleva a ese día. */
function tocar(ev) {
  if (!datos) return;
  const el = ev.target.closest("[data-dialogo],[data-poner],[data-dia]");
  if (!el) return;
  const { dialogo, poner, dia } = el.dataset;
  if (dialogo) {
    const x = VISTAS[vista].dialogo?.(dialogo, datos, contexto());
    if (!x) return;
    $("dialogo-titulo").textContent = x.titulo;
    $("dialogo-nota").textContent = x.nota;
    $("dialogo-cuerpo").innerHTML = x.cuerpo;
    if (!$("dialogo").open) $("dialogo").showModal();
  } else if (poner) {
    const [k, v] = poner.split("=");
    filtros[k] = filtros[k] === v && !VISTAS[vista].recargaCon?.includes(k) ? "" : v;
    if (VISTAS[vista].recargaCon?.includes(k)) cargar(false); else pintar();
  } else if (dia) {
    rangoPropio = { desde: dia, hasta: dia };
    limitar();
    $("preset").value = "rango"; $("rango").hidden = false; $("desde").value = dia; $("hasta").value = dia;
    cargar(true);
  }
}
$("vista").addEventListener("click", tocar);
$("vista").addEventListener("keydown", (ev) => {
  if ((ev.key === "Enter" || ev.key === " ") && ev.target.matches('[role="button"]')) { ev.preventDefault(); tocar(ev); }
});
$("dialogo-cerrar").addEventListener("click", () => $("dialogo").close());
$("dialogo").addEventListener("click", (ev) => { if (ev.target === $("dialogo") || ev.target.closest("a")) $("dialogo").close(); });
document.addEventListener("click", (ev) => { if (!ev.target.closest("#menu")) $("menu").open = false; });

$("vista").addEventListener("click", (ev) => {
  if (!ev.target.closest("[data-descargar]") || !datos) return;
  const d = VISTAS[vista].descarga?.(datos, contexto()), r = rangoDeVista();
  if (d) descargar(`${d.nombre}-${r.desde}${r.hasta !== r.desde ? `-a-${r.hasta}` : ""}`, d.columnas, d.filas);
});

/* ---------- kiosko ---------- */
function rotar(si) {
  clearInterval(rotacion);
  rotacion = si ? setInterval(() => {
    const orden = ["panorama", ...permitidas()];
    location.hash = `#/${orden[(orden.indexOf(vista) + 1) % orden.length]}`;
  }, ROTACION_MS) : null;
  $("rotar").setAttribute("aria-pressed", si);
  $("rotar").textContent = si ? "Detener rotación" : "Rotar pantallas";
}
$("rotar").addEventListener("click", () => rotar(!rotacion));
$("completa").addEventListener("click", () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.()));
document.addEventListener("fullscreenchange", () => { $("completa").textContent = document.fullscreenElement ? "Salir de pantalla completa" : "Pantalla completa"; });

const reloj = () => { $("reloj").textContent = new Date().toLocaleString("es-CO", { timeZone: "America/Bogota", weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }); };
reloj();
setInterval(reloj, 10_000);
setInterval(() => { if (perfil && !document.hidden && !VISTAS[vista].fija) cargar(false); }, REFRESCO_MS);
document.addEventListener("visibilitychange", () => { if (!document.hidden && perfil && !VISTAS[vista].fija) cargar(false); });

activarDetalle();
$("fachada").innerHTML = [0, 1, 0, 0].map((x) => `<span data-grupo="3pd">${muelleSvg(x)}</span>`).join("");
if (ejemplo) document.body.classList.add("ejemplo");
async function arrancar() {
  if (!api.haySesion()) return mostrarLogin();
  try { mostrarKiosko(await api.perfil()); }
  catch (err) {
    if (err.codigo !== "SIN_RED") return mostrarLogin(err.message);
    // Un televisor que arranca antes que la red no debe quedarse en el login.
    mostrarLogin("Sin conexión. Reintentando…");
    setTimeout(() => { if (!perfil) arrancar(); }, 10_000);
  }
}
arrancar();
