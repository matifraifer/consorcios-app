// Estilos compartidos por las pantallas de consorcios (ConsorcioDetalle y sus pestañas).

export const ACCENT = '#065F46'
export const ACCENT_LIGHT = '#ECFDF5'
export const ACCENT_HOVER = '#047857'

export const MESES_LABEL = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre',
]

export function fmt(value) {
  return `$${Number(value).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

export const fieldSx = {
  '& .MuiOutlinedInput-root': {
    borderRadius: '8px', fontSize: '0.875rem',
    '& fieldset': { borderColor: '#E5E7EB' },
    '&:hover fieldset': { borderColor: ACCENT },
    '&.Mui-focused fieldset': { borderColor: ACCENT, borderWidth: 1 },
  },
}

export const searchFieldSx = {
  '& .MuiOutlinedInput-root': {
    borderRadius: '8px', fontSize: '0.82rem', bgcolor: 'white',
    '& fieldset': { borderColor: '#E5E7EB' },
    '&:hover fieldset': { borderColor: ACCENT },
    '&.Mui-focused fieldset': { borderColor: ACCENT, borderWidth: 1 },
  },
}

// Botón principal de un header de pestaña (con padding extra)
export const headerPrimaryBtnSx = {
  bgcolor: ACCENT, borderRadius: '8px', textTransform: 'none',
  fontWeight: 600, fontSize: '0.82rem', px: 2, py: 1,
  boxShadow: 'none', '&:hover': { bgcolor: ACCENT_HOVER, boxShadow: 'none' },
}

// Botón secundario de un header de pestaña
export const headerOutlinedBtnSx = {
  borderRadius: '8px', textTransform: 'none', fontWeight: 600,
  fontSize: '0.82rem', borderColor: '#E5E7EB', color: '#374151',
  '&:hover': { borderColor: ACCENT, color: ACCENT, bgcolor: ACCENT_LIGHT },
}

// Botón "Guardar/Crear" de un formulario en drawer
export const submitBtnSx = {
  bgcolor: ACCENT, borderRadius: '8px', textTransform: 'none',
  fontWeight: 600, fontSize: '0.82rem', boxShadow: 'none',
  '&:hover': { bgcolor: ACCENT_HOVER, boxShadow: 'none' },
}

export const dangerBtnSx = {
  bgcolor: '#DC2626', borderRadius: '8px', textTransform: 'none',
  fontWeight: 600, fontSize: '0.82rem', boxShadow: 'none',
  '&:hover': { bgcolor: '#B91C1C', boxShadow: 'none' },
}

export const cancelBtnSx = {
  borderRadius: '8px', textTransform: 'none', fontWeight: 500,
  fontSize: '0.82rem', borderColor: '#E5E7EB', color: '#6B7280',
  '&:hover': { borderColor: '#D1D5DB', bgcolor: '#F9FAFB' },
}

export const thSx = {
  fontWeight: 700, fontSize: '0.72rem', color: '#6B7280', letterSpacing: '0.05em',
  textTransform: 'uppercase', py: 1.5, borderBottom: '1px solid #E5E7EB',
}

export const tablePaperSx = { borderRadius: '12px', overflow: 'hidden', border: '1px solid #E5E7EB' }

export const unidadChipSx = { height: 22, fontSize: '0.7rem', fontWeight: 600, bgcolor: ACCENT_LIGHT, color: ACCENT, border: 'none' }

export const drawerPaper = (width) => ({ paper: { sx: { width, p: 3, bgcolor: 'white' } } })

export const labelSx = { fontSize: '0.75rem', fontWeight: 600, color: '#374151', mb: 0.75 }
