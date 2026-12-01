import { e, estado, falla, panel } from "../ui.js";
import { GRUPOS, ROLES, SECCIONES } from "../config.js";
import { juntar } from "./maquila.js";

const casillas = (u, rol) => Object.entries(GRUPOS).map(([g, { nombre }]) => `<fieldset data-grupo="${g}"><legend>${nombre}</legend>${Object.entries(SECCIONES).filter(([, s]) => s.grupo === g && !s.permiso).map(([k, s]) =>
  `<label class="marcar"><input type="checkbox" name="seccion" value="${k}" ${rol === "administrador" || (u.secciones || []).includes(k) ? "checked" : ""} ${rol === "administrador" ? "disabled" : ""}><span>${s.nombre}<small>${s.detalle}</small></span></label>`).join("")}</fieldset>`).join("");

function ficha(u, abierto) {
  const insignia = u.asignado ? (u.activo ? estado("bueno", ROLES[u.rol]?.nombre || u.rol) : estado("malo", "Inactivo")) : u.rolRecepcion === "administrador" ? estado("bueno", "Administrador por RECEPCION-INLO") : estado("normal", "Sin visión");
  const rol = u.rol || (u.rolRecepcion === "administrador" ? "administrador" : "3pd");
  const base = u.asignado ? u : { ...u, secciones: [] };
  return `<details class="ficha" data-id="${e(u.id)}" ${abierto === u.id ? "open" : ""}><summary><b>${e(u.nombre || u.correo)}</b><span>${e(u.correo)}</span>${insignia}</summary>
    <form data-usuario="${e(u.id)}"><div class="campos"><label>Nombre<input name="nombre" value="${e(u.nombre)}" required maxlength="80"></label>
      <label>Rol<select name="rol" ${u.yo ? "disabled" : ""}>${Object.entries(ROLES).map(([k, r]) => `<option value="${k}" ${k === rol ? "selected" : ""}>${r.nombre}</option>`).join("")}</select></label>
      <label class="marcar"><input type="checkbox" name="activo" ${u.activo === false ? "" : "checked"} ${u.yo ? "disabled" : ""}> Puede entrar</label></div>
      <p class="pie">Al cambiar el rol se marca su visión habitual. Puede ajustarla casilla por casilla.</p>
      <div class="vision">${casillas(base, rol)}</div><p class="error" role="alert"></p><button class="principal" type="submit">Guardar visión</button></form></details>`;
}

export const usuarios = {
  sinPeriodo: true,
  fija: true, // no se refresca sola: borraría lo que se está editando
  cargar: (api) => juntar({ lista: api.usuarios() }),
  pintar({ lista }, { abierto }) {
    if (lista.error) return falla(lista.error);
    return `<div class="rejilla">${panel("Usuarios y visión", lista.map((u) => ficha(u, abierto)).join(""), { clase: "ancho", nota: "Los usuarios se crean en Supabase (Authentication, Add user). Aparecen aquí y no ven nada hasta que les asigne un rol." })}</div>`;
  },
  alCambiar(ev) {
    const f = ev.target.closest("form[data-usuario]");
    if (!f || ev.target.name !== "rol") return;
    const rol = ev.target.value;
    f.querySelector(".vision").innerHTML = casillas({ secciones: ROLES[rol].secciones }, rol);
  },
  async alEnviar(ev, { api }) {
    const f = ev.target.closest("form[data-usuario]");
    if (!f) return null;
    ev.preventDefault();
    const boton = f.querySelector("button"), error = f.querySelector(".error");
    const rol = f.elements.rol.value;
    const u = {
      id: f.dataset.usuario, nombre: f.elements.nombre.value.trim(), rol, activo: f.elements.activo.checked,
      secciones: rol === "administrador" ? ROLES.administrador.secciones : [...f.querySelectorAll("[name=seccion]:checked")].map((c) => c.value),
    };
    error.textContent = !u.nombre ? "Escriba el nombre." : !u.secciones.length ? "Marque al menos una sección, o quite \"Puede entrar\"." : "";
    if (!u.nombre || (!u.secciones.length && u.activo)) return null;
    boton.disabled = true;
    try { await api.guardarUsuario(u); return { abierto: u.id, aviso: `Se guardó la visión de ${u.nombre}.` }; }
    catch (err) { if (err.codigo === "SESION") throw err; error.textContent = err.message; return null; }
    finally { boton.disabled = false; }
  },
};
