import { Box, Typography } from '@mui/material'
import { WA, iniciales } from '../../utils/whatsapp'

// Contacto del CRM: iniciales en verde. Número suelto: últimos 2 dígitos en gris.
export default function ChatAvatar({ contacto, telefono, size = 40 }) {
  return (
    <Box
      aria-hidden
      sx={{
        width: size, height: size, borderRadius: '50%', flexShrink: 0,
        bgcolor: contacto ? WA.accentLight : '#F3F4F6',
        border: `1px solid ${contacto ? WA.accentBorder : WA.line}`,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
      }}
    >
      <Typography sx={{ fontSize: size * 0.36, fontWeight: 700, color: contacto ? WA.accent : WA.faint, lineHeight: 1 }}>
        {iniciales(contacto, telefono)}
      </Typography>
    </Box>
  )
}
