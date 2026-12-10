import { Box, Chip, CircularProgress, Typography } from '@mui/material'
import PersonOutlineIcon from '@mui/icons-material/PersonOutline'
import HomeWorkOutlinedIcon from '@mui/icons-material/HomeWorkOutlined'
import ChatAvatar from './ChatAvatar'
import { tipoContactoMeta } from '../../../crm/constants/contactos'
import { WA, fmtTelefono, nombreContacto } from '../../utils/whatsapp'

function fmtPrecio(p) {
  if (!p.precio_publicacion) return null
  return `${p.moneda ?? ''} ${Number(p.precio_publicacion).toLocaleString('es-AR')}`.trim()
}

// Resumen de un contacto en Mensajería: datos, tipos, asignado, qué busca y
// propiedades relacionadas. Se usa en el panel lateral y en el drawer que
// se abre al tocar el nombre del chat.
export default function ContactoResumen({ contacto, telefono, asignadoNombre, propiedades, loadingPropiedades }) {
  if (!contacto) {
    return (
      <Box display="flex" flexDirection="column" alignItems="center" textAlign="center" gap={1} px={3} pt={5} pb={3}>
        <PersonOutlineIcon sx={{ fontSize: 30, color: '#D1D5DB' }} />
        <Typography sx={{ fontSize: '0.85rem', fontWeight: 600, color: WA.ink }}>Sin contacto vinculado</Typography>
        <Typography sx={{ fontSize: '0.76rem', color: WA.muted }}>
          Ningún contacto tiene cargado el número {fmtTelefono(telefono)}. Cargalo en Contactos para ver acá sus datos y propiedades.
        </Typography>
        <Typography sx={{ fontSize: '0.76rem', color: WA.muted, mt: 1 }}>
          Asignado a: <b>{asignadoNombre || 'nadie'}</b>
        </Typography>
      </Box>
    )
  }

  return (
    <>
      <Box display="flex" flexDirection="column" alignItems="center" textAlign="center" px={2.5} pt={3} pb={2.5} sx={{ borderBottom: `1px solid ${WA.line}` }}>
        <ChatAvatar contacto={contacto} telefono={telefono} size={60} />
        <Typography sx={{ fontSize: '1rem', fontWeight: 700, color: WA.ink, mt: 1.25 }}>
          {nombreContacto(contacto)}
        </Typography>
        <Typography sx={{ fontSize: '0.78rem', color: WA.muted }}>{fmtTelefono(contacto.telefono)}</Typography>
        {contacto.email && (
          <Typography sx={{ fontSize: '0.78rem', color: WA.muted, wordBreak: 'break-all' }}>{contacto.email}</Typography>
        )}
        {contacto.tipos?.length > 0 && (
          <Box display="flex" gap={0.5} flexWrap="wrap" justifyContent="center" mt={1.25}>
            {contacto.tipos.map(t => {
              const meta = tipoContactoMeta(t)
              return (
                <Chip key={t} label={t} size="small" variant="outlined" sx={{
                  fontSize: '0.68rem', fontWeight: 600, height: 22,
                  color: meta.color, bgcolor: meta.bg, borderColor: meta.border,
                }} />
              )
            })}
          </Box>
        )}
      </Box>

      <Seccion titulo="Datos">
        <Fila etiqueta="Asignado a" valor={asignadoNombre || contacto.asignado_nombre || 'Sin asignar'} />
        {contacto.dni && <Fila etiqueta="DNI" valor={contacto.dni} />}
        {contacto.embudo_contacto && <Fila etiqueta="Etapa" valor={contacto.embudo_contacto} />}
        {contacto.origen_contacto && <Fila etiqueta="Origen" valor={contacto.origen_contacto} />}
      </Seccion>

      {(contacto.tipo_operacion || contacto.presupuesto || contacto.zona_interes?.length > 0) && (
        <Seccion titulo="Qué busca">
          {contacto.tipo_operacion && <Fila etiqueta="Operación" valor={contacto.tipo_operacion} />}
          {contacto.presupuesto && (
            <Fila
              etiqueta="Presupuesto"
              valor={`${contacto.moneda_presupuesto ?? ''} ${Number(contacto.presupuesto).toLocaleString('es-AR')}`.trim()}
            />
          )}
          {contacto.zona_interes?.length > 0 && (
            <Box display="flex" gap={0.5} flexWrap="wrap" mt={0.75}>
              {contacto.zona_interes.map(z => (
                <Chip key={z} label={z} size="small" sx={{ fontSize: '0.68rem', height: 22, color: WA.muted, bgcolor: '#F9FAFB', border: `1px solid ${WA.line}` }} />
              ))}
            </Box>
          )}
        </Seccion>
      )}

      <Seccion titulo={`Propiedades relacionadas${propiedades?.length ? ` (${propiedades.length})` : ''}`}>
        {loadingPropiedades ? (
          <Box display="flex" justifyContent="center" py={1.5}>
            <CircularProgress size={16} sx={{ color: WA.accent }} />
          </Box>
        ) : !propiedades?.length ? (
          <Typography sx={{ fontSize: '0.78rem', color: WA.faint }}>No tiene propiedades relacionadas.</Typography>
        ) : (
          <Box display="flex" flexDirection="column" gap={0.75}>
            {propiedades.map(p => (
              <Box key={p.id} sx={{ display: 'flex', gap: 1, alignItems: 'flex-start', border: `1px solid ${WA.line}`, borderRadius: '8px', px: 1.25, py: 1 }}>
                <HomeWorkOutlinedIcon sx={{ fontSize: 16, color: WA.accent, mt: 0.25 }} />
                <Box minWidth={0} flex={1}>
                  <Typography noWrap sx={{ fontSize: '0.8rem', fontWeight: 600, color: WA.ink }}>{p.titulo}</Typography>
                  <Typography sx={{ fontSize: '0.7rem', color: WA.muted }}>
                    {[p.tipo, p.tipo_operacion, p.localidad].filter(Boolean).join(', ')}
                  </Typography>
                  {fmtPrecio(p) && (
                    <Typography sx={{ fontSize: '0.7rem', fontWeight: 600, color: WA.ink }}>{fmtPrecio(p)}</Typography>
                  )}
                </Box>
              </Box>
            ))}
          </Box>
        )}
      </Seccion>
    </>
  )
}

function Seccion({ titulo, children }) {
  return (
    <Box sx={{ px: 2.5, py: 2, borderBottom: `1px solid ${WA.line}` }}>
      <Typography component="h3" sx={{ fontSize: '0.8rem', fontWeight: 700, color: WA.ink, mb: 1 }}>{titulo}</Typography>
      {children}
    </Box>
  )
}

function Fila({ etiqueta, valor }) {
  return (
    <Box display="flex" justifyContent="space-between" gap={1} py={0.25}>
      <Typography sx={{ fontSize: '0.78rem', color: WA.muted }}>{etiqueta}</Typography>
      <Typography sx={{ fontSize: '0.78rem', fontWeight: 600, color: WA.ink, textAlign: 'right' }}>{valor}</Typography>
    </Box>
  )
}
