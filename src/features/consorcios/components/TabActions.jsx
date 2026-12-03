import { createPortal } from 'react-dom'

// Renderiza los botones de acción de una pestaña en el header de ConsorcioDetalle
// (a la derecha del nombre del consorcio), aunque los maneje la propia pestaña.
export default function TabActions({ container, children }) {
  return container ? createPortal(children, container) : null
}
