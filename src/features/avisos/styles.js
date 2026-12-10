// Mismos colores que el resto del panel admin (ver consorcios/styles.js).
export const ACCENT = '#065F46'
export const ACCENT_HOVER = '#047857'
export const ACCENT_LIGHT = '#ECFDF5'
export const TEXT_PRIMARY = '#111827'
export const BORDER = '#E5E7EB'
export const TEXT_MUTED = '#6B7280'
export const SURFACE_SUNKEN = '#F9FAFB'

export const fieldSx = {
  '& .MuiOutlinedInput-root': {
    // 16px en mobile: Safari iOS hace zoom al enfocar inputs con fuente menor a 16px
    borderRadius: '8px', fontSize: { xs: '1rem', sm: '0.85rem' }, bgcolor: 'white',
    '& fieldset': { borderColor: BORDER },
    '&:hover fieldset': { borderColor: ACCENT },
    '&.Mui-focused fieldset': { borderColor: ACCENT, borderWidth: 1 },
  },
}

export const primaryButtonSx = {
  bgcolor: ACCENT, borderRadius: '8px', textTransform: 'none',
  fontWeight: 600, fontSize: '0.82rem', px: 2, boxShadow: 'none',
  '&:hover': { bgcolor: ACCENT_HOVER, boxShadow: 'none' },
}

export const secondaryButtonSx = {
  borderRadius: '8px', textTransform: 'none', fontWeight: 600, fontSize: '0.82rem',
  color: '#374151', border: `1px solid ${BORDER}`, px: 2,
  '&:hover': { borderColor: ACCENT, color: ACCENT, bgcolor: ACCENT_LIGHT },
}

// Chips de estado: outlined + color semántico + fondo claro.
export const CHIP_TONOS = {
  success: { color: '#047857', bgcolor: '#ECFDF5', borderColor: '#A7F3D0' },
  error:   { color: '#B91C1C', bgcolor: '#FEF2F2', borderColor: '#FECACA' },
  warning: { color: '#92400E', bgcolor: '#FFFBEB', borderColor: '#FDE68A' },
  neutral: { color: TEXT_MUTED, bgcolor: SURFACE_SUNKEN, borderColor: BORDER },
}

export function chipSx(tono) {
  return { ...CHIP_TONOS[tono], fontSize: '0.7rem', fontWeight: 600, height: 22 }
}
