import { useEffect, useMemo, useState } from 'react'
import { Box, Typography, ButtonBase, CircularProgress, Button } from '@mui/material'
import { useNavigate } from 'react-router-dom'
import ReceiptLongIcon from '@mui/icons-material/ReceiptLong'
import EventNoteOutlinedIcon from '@mui/icons-material/EventNoteOutlined'
import ChevronRightIcon from '@mui/icons-material/ChevronRight'
import { useAuth } from '../../auth/AuthContext'
import { getConsorciosConUnidadesActivas, getPeriodos } from '../../expensas/services/expensas'
import { MESES_LABEL } from '../../consorcios/styles'
import GraficoDeudaPorPeriodo from './GraficoDeudaPorPeriodo.jsx'

// Home del rol consorcio: solo expensas por cobrar (total + desglose por
// consorcio) y períodos abiertos. La deuda viene calculada en la base
// (deuda_expensas_cliente → items), acá solo se agrupa.

const ACCENT = '#065F46'
const INK = '#111827'
const MUTED = '#6B7280'
const LINE = '#E5E7EB'

function fmtMoney(value) {
  return `$${Number(value ?? 0).toLocaleString('es-AR', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`
}

// 'YYYY-MM-DD' → 'dd/mm' sin pasar por Date (zona horaria)
function fmtDiaMes(fecha) {
  if (!fecha) return null
  const [, m, d] = fecha.split('-')
  return `${d}/${m}`
}

function SectionHeader({ icon, title, right }) {
  return (
    <Box sx={{
      display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1, flexWrap: 'wrap',
      mb: { xs: 1.25, sm: 2 }, pb: { xs: 1, sm: 1.5 },
      borderBottom: { xs: '1px solid #F3F4F6', sm: '2px solid #F3F4F6' },
    }}>
      <Box display="flex" alignItems="center" gap={1}>
        {icon}
        <Typography sx={{ fontSize: '0.85rem', fontWeight: 700, color: INK }}>{title}</Typography>
      </Box>
      {right}
    </Box>
  )
}

function Fila({ onClick, children, first, borderColor }) {
  return (
    <ButtonBase
      onClick={onClick}
      sx={{
        width: '100%', display: 'flex', alignItems: 'center', gap: 1.5, textAlign: 'left',
        px: { xs: 1.75, sm: 2.5 }, py: 1.5,
        borderTop: first ? 'none' : '1px solid #F3F4F6',
        ...(borderColor && { boxShadow: `inset 4px 0 0 ${borderColor}` }),
        '&:hover': { bgcolor: '#F9FAFB' },
        '&:hover .fila-chevron': { color: ACCENT },
        '&.Mui-focusVisible': { outline: `2px solid ${ACCENT}`, outlineOffset: -2 },
      }}
    >
      {children}
      <ChevronRightIcon className="fila-chevron" sx={{ fontSize: 18, color: '#D1D5DB', flexShrink: 0 }} />
    </ButtonBase>
  )
}

export default function ConsorcioHome({ items, resumenDeuda, deudaPorPeriodo }) {
  const { clienteId } = useAuth()
  const navigate = useNavigate()
  const [consorcios, setConsorcios] = useState([])
  const [periodos, setPeriodos] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)

  useEffect(() => {
    if (!clienteId) return
    Promise.all([getConsorciosConUnidadesActivas(clienteId), getPeriodos(clienteId)])
      .then(([c, p]) => { setConsorcios(c); setPeriodos(p ?? []) })
      .catch(() => setError(true))
      .finally(() => setLoading(false))
  }, [clienteId])

  // Deuda por consorcio (solo unidades activas, igual que el resumen)
  const porConsorcio = useMemo(() => {
    const map = new Map()
    items.filter(i => i.departamentos?.activo !== false).forEach(i => {
      const id = i.periodo?.consorcio_id
      if (!id) return
      if (!map.has(id)) map.set(id, { monto: 0, deptos: new Set() })
      const e = map.get(id)
      e.monto += i.saldo + (i.interes || 0) // capital + interés de mora
      e.deptos.add(i.departamento_id)
    })
    return consorcios
      .map(c => ({ ...c, monto: map.get(c.id)?.monto ?? 0, conDeuda: map.get(c.id)?.deptos.size ?? 0 }))
      .sort((a, b) => b.monto - a.monto || a.nombre.localeCompare(b.nombre))
  }, [items, consorcios])

  const abiertos = useMemo(() => periodos
    .filter(p => p.estado === 'abierto')
    .sort((a, b) => b.anio - a.anio || b.mes - a.mes || (a.consorcios?.nombre ?? '').localeCompare(b.consorcios?.nombre ?? '')),
  [periodos])

  return (
    <Box sx={{ pb: 6 }}>
      {/* Expensas por cobrar */}
      <Box sx={{ mb: { xs: 3, sm: 4 } }}>
        <SectionHeader icon={<ReceiptLongIcon sx={{ fontSize: 16, color: '#F97316' }} />} title="Expensas por cobrar" />

        <Box display="flex" gap={{ xs: 1.25, sm: 2 }} flexWrap="wrap">
          <Box sx={{
            flex: { xs: '1 1 100%', sm: '1 1 220px' }, bgcolor: 'white', minWidth: 0,
            border: `1px solid ${LINE}`, borderTop: '3px solid #F97316', borderRadius: '12px', p: { xs: 1.75, sm: 3 },
          }}>
            <Typography sx={{ fontSize: '0.75rem', fontWeight: 600, color: '#9CA3AF', mb: 1 }}>Monto pendiente de cobro</Typography>
            <Typography sx={{ fontSize: { xs: '1.4rem', sm: '2.1rem' }, fontWeight: 800, color: '#0F172A', lineHeight: 1, letterSpacing: '-0.03em', fontVariantNumeric: 'tabular-nums' }}>
              {fmtMoney(resumenDeuda.montoTotal)}
            </Typography>
          </Box>
          <Box sx={{ flex: { xs: '1 1 0', sm: '1 1 160px' }, bgcolor: '#FFFBEB', border: '1px solid #FDE68A', borderRadius: '12px', p: { xs: 1.5, sm: 3 } }}>
            <Typography sx={{ fontSize: '0.75rem', fontWeight: 600, color: '#B45309', mb: 1 }}>Unidades con deuda</Typography>
            <Typography sx={{ fontSize: { xs: '1.15rem', sm: '2.1rem' }, fontWeight: 800, color: '#B45309', lineHeight: 1, fontVariantNumeric: 'tabular-nums' }}>
              {resumenDeuda.deptosConDeuda}
            </Typography>
          </Box>
          <Box sx={{ flex: { xs: '1 1 0', sm: '1 1 160px' }, bgcolor: '#ECFDF5', border: '1px solid #A7F3D0', borderRadius: '12px', p: { xs: 1.5, sm: 3 } }}>
            <Typography sx={{ fontSize: '0.75rem', fontWeight: 600, color: ACCENT, mb: 1 }}>Unidades al día</Typography>
            <Typography sx={{ fontSize: { xs: '1.15rem', sm: '2.1rem' }, fontWeight: 800, color: ACCENT, lineHeight: 1, fontVariantNumeric: 'tabular-nums' }}>
              {resumenDeuda.deptosSinDeuda}
            </Typography>
          </Box>
        </Box>

        {/* Desglose por consorcio */}
        <Box sx={{ mt: 1.5, bgcolor: 'white', border: `1px solid ${LINE}`, borderRadius: '12px', overflow: 'hidden' }}>
          {loading ? (
            <Box display="flex" justifyContent="center" py={3}><CircularProgress size={20} sx={{ color: ACCENT }} /></Box>
          ) : error ? (
            <Typography sx={{ fontSize: '0.8rem', color: MUTED, px: 2.5, py: 2 }}>No se pudo cargar el detalle por consorcio. Recargá la página.</Typography>
          ) : porConsorcio.length === 0 ? (
            <Typography sx={{ fontSize: '0.8rem', color: MUTED, px: 2.5, py: 2 }}>Todavía no hay consorcios cargados.</Typography>
          ) : porConsorcio.map((c, i) => (
            <Fila key={c.id} first={i === 0} onClick={() => navigate(`/consorcios/${c.id}`)}>
              <Box flex={1} minWidth={0}>
                <Typography noWrap sx={{ fontSize: '0.85rem', fontWeight: 600, color: INK }}>{c.nombre}</Typography>
                <Typography sx={{ fontSize: '0.75rem', color: c.conDeuda ? '#B45309' : MUTED, mt: 0.25 }}>
                  {c.conDeuda
                    ? `${c.conDeuda} de ${c.unidadesActivas} unidad${c.unidadesActivas !== 1 ? 'es' : ''} con deuda`
                    : 'Todas las unidades al día'}
                </Typography>
              </Box>
              <Typography sx={{ fontSize: '0.95rem', fontWeight: 800, color: c.monto > 0 ? '#0F172A' : '#D1D5DB', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
                {c.monto > 0 ? fmtMoney(c.monto) : '$0'}
              </Typography>
            </Fila>
          ))}
        </Box>

        {deudaPorPeriodo.length > 0 && (
          <Box sx={{ mt: 1.5 }}>
            <GraficoDeudaPorPeriodo data={deudaPorPeriodo} />
          </Box>
        )}
      </Box>

      {/* Períodos abiertos */}
      <Box>
        <SectionHeader
          icon={<EventNoteOutlinedIcon sx={{ fontSize: 16, color: ACCENT }} />}
          title="Períodos abiertos"
          right={!loading && abiertos.length > 0 ? (
            <Typography sx={{ fontSize: '0.75rem', color: MUTED }}>{abiertos.length} abierto{abiertos.length !== 1 ? 's' : ''}</Typography>
          ) : null}
        />
        <Box sx={{ bgcolor: 'white', border: `1px solid ${LINE}`, borderRadius: '12px', overflow: 'hidden' }}>
          {loading ? (
            <Box display="flex" justifyContent="center" py={3}><CircularProgress size={20} sx={{ color: ACCENT }} /></Box>
          ) : abiertos.length === 0 ? (
            <Box display="flex" alignItems="center" justifyContent="space-between" gap={1.5} flexWrap="wrap" px={2.5} py={2}>
              <Typography sx={{ fontSize: '0.8rem', color: MUTED }}>No hay períodos abiertos.</Typography>
              <Button size="small" onClick={() => navigate('/consorcios')}
                sx={{ textTransform: 'none', fontWeight: 600, fontSize: '0.76rem', color: ACCENT, borderRadius: '8px', '&:hover': { bgcolor: '#ECFDF5' } }}>
                Ir a consorcios
              </Button>
            </Box>
          ) : abiertos.map((p, i) => {
            const gastos = (p.gastos ?? []).reduce((s, g) => s + Number(g.monto), 0)
            const vence = fmtDiaMes(p.fecha_vencimiento)
            return (
              <Fila key={p.id} first={i === 0} borderColor={ACCENT} onClick={() => navigate(`/consorcios/${p.consorcio_id}`)}>
                <Box flex={1} minWidth={0}>
                  <Typography noWrap sx={{ fontSize: '0.85rem', fontWeight: 600, color: INK }}>
                    {MESES_LABEL[p.mes - 1]} {p.anio}
                  </Typography>
                  <Typography noWrap sx={{ fontSize: '0.75rem', color: MUTED, mt: 0.25 }}>
                    {p.consorcios?.nombre}{vence ? `, vence el ${vence}` : ''}
                  </Typography>
                </Box>
                <Box textAlign="right" flexShrink={0}>
                  <Typography sx={{ fontSize: '0.9rem', fontWeight: 700, color: gastos > 0 ? INK : '#D1D5DB', fontVariantNumeric: 'tabular-nums' }}>
                    {gastos > 0 ? fmtMoney(gastos) : 'Sin gastos'}
                  </Typography>
                  {gastos > 0 && <Typography sx={{ fontSize: '0.7rem', color: '#9CA3AF' }}>en gastos</Typography>}
                </Box>
              </Fila>
            )
          })}
        </Box>
      </Box>
    </Box>
  )
}
