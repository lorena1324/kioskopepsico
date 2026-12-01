/* Íconos propios, en el color del texto que los rodea. */
const TRAZOS = {
  camion: '<path d="M2 5h12v11H2zM14 9h4l4 4v3h-8z"/><circle cx="6.5" cy="17.5" r="2.2" class="hueco"/><circle cx="17.5" cy="17.5" r="2.2" class="hueco"/>',
  bodega: '<path d="M2 9 12 3l10 6v12h-3V11H5v10H2z"/><path d="M7 13h10v2H7zM7 16h10v2H7zM7 19h10v2H7z"/>',
  fabrica: '<path d="M2 21V10l6 4v-4l6 4v-4l1-7h4l1 11v7z"/>',
  alerta: '<path d="M12 2 1 21h22z"/><path d="M11 9h2v6h-2zM11 16.5h2v2h-2z" class="claro"/>',
  check: '<circle cx="12" cy="12" r="10" class="linea"/><path d="M7.5 12.2l3 3 6-6.4" class="linea"/>',
  reloj: '<circle cx="12" cy="12" r="10" class="linea"/><path d="M12 6.5V12l3.8 2.4" class="linea"/>',
  caja: '<path d="M12 2 3 6.5v11L12 22l9-4.5v-11z"/><path d="M3.8 7 12 11l8.2-4M12 11v10" class="linea clara"/>',
  remision: '<path d="M5 2h10l4 4v16H5z"/><path d="M8 10h8M8 14h8M8 18h5" class="linea clara"/>',
  campana: '<path d="M12 2a6.5 6.5 0 0 0-6.5 6.5V14L3 18h18l-2.500-4V8.500A6.500 6.500 0 0 0 12 2zM9.500 19.500h5a2.500 2.500 0 0 1-5 0z"/>',
  info: '<circle cx="12" cy="12" r="10"/><path d="M11 10.500h2V17h-2zM11 7h2v2h-2z" class="claro"/>',
  calendario: '<path d="M3 5h18v16H3zM7 2h2v4H7zM15 2h2v4h-2z"/><path d="M6 10h12M6 14h12M6 18h7" class="linea clara"/>',
  barras: '<path d="M3 13h4v8H3zM10 8h4v13h-4zM17 3h4v18h-4z"/>',
};
export const icono = (n) => `<svg class="ic ic-${n}" viewBox="0 0 24 24" aria-hidden="true">${TRAZOS[n] || ""}</svg>`;
