// Helpers de la pantalla de Mensajería (WhatsApp).

export const WA = {
  accent: '#065F46',
  accentHover: '#047857',
  accentLight: '#ECFDF5',
  accentBorder: '#A7F3D0',
  ink: '#111827',
  muted: '#6B7280',
  faint: '#9CA3AF',
  line: '#E5E7EB',
  canvas: '#F3F6F4',
}

export const fieldSx = {
  '& .MuiOutlinedInput-root': {
    borderRadius: '8px', fontSize: '0.875rem', bgcolor: 'white',
    '& fieldset': { borderColor: WA.line },
    '&:hover fieldset': { borderColor: WA.accent },
    '&.Mui-focused fieldset': { borderColor: WA.accent, borderWidth: 1 },
  },
}

export const primaryBtnSx = {
  bgcolor: WA.accent, borderRadius: '8px', textTransform: 'none', fontWeight: 600,
  fontSize: '0.82rem', boxShadow: 'none',
  '&:hover': { bgcolor: WA.accentHover, boxShadow: 'none' },
}

export function soloDigitos(telefono) {
  return (telefono || '').replace(/\D/g, '')
}

// Mismo criterio que whatsapp_tel_clave() en la base: últimos 8 dígitos.
export function telefonosCoinciden(a, b) {
  const da = soloDigitos(a)
  const db = soloDigitos(b)
  if (!da || !db) return false
  const len = Math.min(da.length, db.length, 8)
  return da.slice(-len) === db.slice(-len)
}

// 5492644159466 -> +54 9 2644 15-9466 (formato legible, sin pretender
// separar bien la característica, que en Argentina varía de 2 a 4 dígitos).
export function fmtTelefono(telefono) {
  const d = soloDigitos(telefono)
  if (d.length === 13 && d.startsWith('549')) {
    const resto = d.slice(3)
    return `+54 9 ${resto.slice(0, 4)} ${resto.slice(4, 6)}-${resto.slice(6)}`
  }
  return telefono || ''
}

export function nombreContacto(contacto) {
  if (!contacto) return ''
  return [contacto.nombre, contacto.apellido].filter(Boolean).join(' ').trim()
}

export function iniciales(contacto, telefono) {
  const nombre = nombreContacto(contacto)
  if (nombre) {
    return nombre.split(/\s+/).slice(0, 2).map(p => p[0]).join('').toUpperCase()
  }
  return soloDigitos(telefono).slice(-2) || '?'
}

export function fmtHora(date) {
  return new Date(date).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' })
}

export function fmtListaHora(date) {
  if (!date) return ''
  const d = new Date(date)
  const hoy = new Date()
  const ayer = new Date(); ayer.setDate(hoy.getDate() - 1)
  if (d.toDateString() === hoy.toDateString()) return fmtHora(d)
  if (d.toDateString() === ayer.toDateString()) return 'Ayer'
  return d.toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit' })
}

export function fmtDia(date) {
  const d = new Date(date)
  const hoy = new Date()
  const ayer = new Date(); ayer.setDate(hoy.getDate() - 1)
  if (d.toDateString() === hoy.toDateString()) return 'Hoy'
  if (d.toDateString() === ayer.toDateString()) return 'Ayer'
  const txt = d.toLocaleDateString('es-AR', {
    weekday: 'long', day: 'numeric', month: 'long',
    ...(d.getFullYear() !== hoy.getFullYear() ? { year: 'numeric' } : {}),
  })
  return txt.charAt(0).toUpperCase() + txt.slice(1)
}

// Une dos listas de mensajes sin repetir (por id) y las ordena por fecha.
export function mergeMensajes(a, b) {
  const porId = new Map()
  for (const m of [...a, ...b]) porId.set(m.id, m)
  return Array.from(porId.values()).sort((x, y) =>
    (new Date(x.created_at) - new Date(y.created_at)) || (x.id - y.id))
}
