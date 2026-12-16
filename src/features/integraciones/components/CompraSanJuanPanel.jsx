import { useEffect, useState } from 'react'
import {
  Alert, Box, Button, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, Typography,
} from '@mui/material'
import StorefrontIcon from '@mui/icons-material/Storefront'
import { accionCesj, getCesjConexion } from '../services/compraSanJuan'

const ACCENT = '#065F46'
const ACCENT_LIGHT = '#ECFDF5'

const ESTADOS = {
  borrador:   { label: 'Publicación incompleta', bg: '#FFFBEB', color: '#92400E', border: '#FDE68A' },
  activo:     { label: 'Publicada',              bg: ACCENT_LIGHT, color: ACCENT,  border: '#A7F3D0' },
  suspendido: { label: 'Pausada',                bg: '#F3F4F6', color: '#374151', border: '#E5E7EB' },
  eliminado:  { label: 'Dada de baja',           bg: '#FEF2F2', color: '#991B1B', border: '#FECACA' },
}

const MENSAJES_OK = {
  publicar:   'Propiedad publicada en Compra en San Juan.',
  actualizar: 'Datos y fotos actualizados en Compra en San Juan.',
  subir:      'El aviso subió al comienzo de los listados.',
  pausar:     'Aviso pausado: ya no aparece en las búsquedas.',
  reactivar:  'Aviso reactivado.',
  baja:       'Aviso dado de baja en Compra en San Juan.',
}

const btnSx = {
  textTransform: 'none', fontWeight: 600, fontSize: '0.78rem', borderRadius: '8px',
  borderColor: '#E5E7EB', color: '#374151',
  '&:hover': { borderColor: ACCENT, color: ACCENT, bgcolor: ACCENT_LIGHT },
}

function fmtFecha(iso) {
  if (!iso) return null
  return new Date(iso).toLocaleString('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })
}

// Estado y acciones del aviso de una propiedad en Compra en San Juan.
// No se muestra si el cliente no conectó la integración.
export default function CompraSanJuanPanel({ propiedad, onActualizada }) {
  const [conectado, setConectado] = useState(false)
  const [cesj, setCesj] = useState(null)
  const [enCurso, setEnCurso] = useState(null) // acción en curso
  const [resultado, setResultado] = useState(null) // { severity, text }
  const [confirmarBaja, setConfirmarBaja] = useState(false)

  useEffect(() => {
    getCesjConexion().then(c => setConectado(!!c)).catch(() => setConectado(false))
  }, [])

  useEffect(() => {
    setCesj({
      cesj_id: propiedad?.cesj_id ?? null,
      cesj_estado: propiedad?.cesj_estado ?? null,
      cesj_sincronizado_at: propiedad?.cesj_sincronizado_at ?? null,
      cesj_error: propiedad?.cesj_error ?? null,
    })
    setResultado(null)
  }, [propiedad?.id])

  if (!conectado || !propiedad || !cesj) return null

  async function ejecutar(action) {
    setConfirmarBaja(false)
    setEnCurso(action)
    setResultado(null)
    try {
      const r = await accionCesj(action, propiedad.id)
      setCesj(r.propiedad)
      onActualizada?.(r.propiedad)
      const extra = r.fotos?.salteadas ? ` ${r.fotos.salteadas} foto(s) no se enviaron porque el portal solo acepta JPG y PNG.` : ''
      setResultado(r.aviso
        ? { severity: 'warning', text: r.aviso }
        : { severity: 'success', text: MENSAJES_OK[action] + extra })
    } catch (err) {
      setCesj(c => ({ ...c, cesj_error: err.message }))
      setResultado({ severity: 'error', text: err.message })
    } finally {
      setEnCurso(null)
    }
  }

  const estado = cesj.cesj_id ? cesj.cesj_estado : null
  const meta = ESTADOS[estado]
  const bloqueado = !!enCurso
  const noPublicable = ['Baja', 'Vendida'].includes(propiedad.estado)

  const Accion = ({ action, children, primary, danger }) => (
    <Button
      size="small"
      variant={primary ? 'contained' : 'outlined'}
      disableElevation
      disabled={bloqueado || (action === 'publicar' && noPublicable)}
      onClick={() => (action === 'baja' ? setConfirmarBaja(true) : ejecutar(action))}
      startIcon={enCurso === action ? <CircularProgress size={12} sx={{ color: primary ? 'white' : ACCENT }} /> : null}
      sx={primary
        ? { ...btnSx, color: 'white', bgcolor: ACCENT, borderColor: ACCENT, '&:hover': { bgcolor: '#047857' } }
        : danger
          ? { ...btnSx, '&:hover': { borderColor: '#DC2626', color: '#DC2626', bgcolor: '#FEF2F2' } }
          : btnSx}
    >
      {children}
    </Button>
  )

  return (
    <Box sx={{ border: '1px solid #E5E7EB', borderRadius: '10px', p: 2, mt: 1.25 }}>
      <Box display="flex" alignItems="center" gap={1} flexWrap="wrap">
        <StorefrontIcon sx={{ fontSize: 17, color: ACCENT }} />
        <Typography sx={{ fontSize: '0.82rem', fontWeight: 700, color: '#111827' }}>Compra en San Juan</Typography>
        {meta && (
          <Box sx={{ px: 1, py: 0.2, bgcolor: meta.bg, border: `1px solid ${meta.border}`, borderRadius: '20px' }}>
            <Typography sx={{ fontSize: '0.62rem', fontWeight: 700, color: meta.color }}>{meta.label}</Typography>
          </Box>
        )}
      </Box>
      {estado && (
        <Typography sx={{ fontSize: '0.7rem', color: '#9CA3AF', mt: 0.5 }}>
          Aviso N° {cesj.cesj_id}{cesj.cesj_sincronizado_at ? ` · última sincronización ${fmtFecha(cesj.cesj_sincronizado_at)}` : ''}
        </Typography>
      )}

      {(resultado || cesj.cesj_error) && (
        <Alert
          severity={resultado?.severity ?? 'error'}
          onClose={() => setResultado(null)}
          sx={{ mt: 1.25, borderRadius: '8px', fontSize: '0.76rem', py: 0 }}
        >
          {resultado?.text ?? cesj.cesj_error}
        </Alert>
      )}

      <Box display="flex" gap={1} flexWrap="wrap" mt={1.5}>
        {(!estado || estado === 'eliminado') && (
          <Accion action="publicar" primary>
            {estado === 'eliminado' ? 'Publicar de nuevo' : 'Publicar en Compra en San Juan'}
          </Accion>
        )}
        {estado === 'borrador' && <Accion action="publicar" primary>Terminar publicación</Accion>}
        {estado === 'activo' && (
          <>
            <Accion action="actualizar">Actualizar datos y fotos</Accion>
            <Accion action="subir">Subir en listados</Accion>
            <Accion action="pausar">Pausar</Accion>
            <Accion action="baja" danger>Dar de baja</Accion>
          </>
        )}
        {estado === 'suspendido' && (
          <>
            <Accion action="reactivar" primary>Reactivar</Accion>
            <Accion action="baja" danger>Dar de baja</Accion>
          </>
        )}
      </Box>

      {(!estado || estado === 'eliminado') && noPublicable && (
        <Typography sx={{ fontSize: '0.7rem', color: '#9CA3AF', mt: 1 }}>
          Una propiedad en estado {propiedad.estado} no se puede publicar.
        </Typography>
      )}
      {estado === 'activo' && (
        <Typography sx={{ fontSize: '0.7rem', color: '#9CA3AF', mt: 1 }}>
          Después de editar la propiedad, usá "Actualizar datos y fotos". El tipo, la operación y la localidad no se pueden cambiar en un aviso ya publicado.
        </Typography>
      )}

      <Dialog open={confirmarBaja} onClose={() => setConfirmarBaja(false)} maxWidth="xs" fullWidth
        slotProps={{ paper: { sx: { borderRadius: '12px' } } }}>
        <DialogTitle sx={{ fontSize: '1rem', fontWeight: 700 }}>Dar de baja el aviso</DialogTitle>
        <DialogContent>
          <Typography sx={{ fontSize: '0.85rem', color: '#374151' }}>
            El aviso N° {cesj.cesj_id} se elimina de Compra en San Juan y libera cupo. No se puede reactivar: para volver a mostrar la propiedad hay que publicarla de nuevo.
          </Typography>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2.5 }}>
          <Button onClick={() => setConfirmarBaja(false)} sx={{ textTransform: 'none', color: '#6B7280' }}>Cancelar</Button>
          <Button onClick={() => ejecutar('baja')} variant="contained" disableElevation
            sx={{ textTransform: 'none', borderRadius: '8px', fontWeight: 600, bgcolor: '#DC2626', '&:hover': { bgcolor: '#B91C1C' } }}>
            Dar de baja
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  )
}
