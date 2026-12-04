import { Box, Button, FormControlLabel, Switch, Tooltip, Typography } from '@mui/material'
import LockOutlinedIcon from '@mui/icons-material/LockOutlined'
import { claveMes, mesCorto, mesesDisponibles } from '../utils/recurrencia'

const ACCENT = '#065F46'
const ACCENT_LIGHT = '#ECFDF5'

const atajoSx = {
  minWidth: 0, px: 1, py: 0.125, fontSize: '0.7rem', fontWeight: 600, textTransform: 'none',
  color: ACCENT, borderRadius: '6px', '&:hover': { bgcolor: ACCENT_LIGHT },
}

// Switch "Gasto recurrente" + selección de los períodos (uno por uno) en los que también
// se carga el gasto. value: null (no recurrente) | [{ mes, anio }]. cerrados: Set de
// claves 'AAAA-MM' de períodos ya cerrados (no se pueden marcar).
export default function RecurrenciaPicker({ periodo, value, onChange, cerrados, disabled, error }) {
  const activo = value !== null && value !== undefined
  const meses = mesesDisponibles(periodo)
  const elegidos = new Set((value ?? []).map(claveMes))
  const habilitados = meses.filter(m => !cerrados?.has(m.key))

  function toggle(m) {
    const next = elegidos.has(m.key)
      ? (value ?? []).filter(v => claveMes(v) !== m.key)
      : [...(value ?? []), { mes: m.mes, anio: m.anio }]
    next.sort((a, b) => a.anio - b.anio || a.mes - b.mes)
    onChange(next)
  }

  function proximos(n) {
    onChange(habilitados.slice(0, n).map(({ mes, anio }) => ({ mes, anio })))
  }

  // Agrupados por año
  const porAnio = []
  for (const m of meses) {
    const g = porAnio[porAnio.length - 1]
    if (g?.anio === m.anio) g.meses.push(m)
    else porAnio.push({ anio: m.anio, meses: [m] })
  }

  return (
    <Box>
      <FormControlLabel
        control={
          <Switch
            size="small"
            checked={activo}
            disabled={disabled}
            onChange={e => onChange(e.target.checked ? [] : null)}
            sx={{
              '& .MuiSwitch-switchBase.Mui-checked': { color: ACCENT },
              '& .MuiSwitch-switchBase.Mui-checked + .MuiSwitch-track': { bgcolor: ACCENT },
            }}
          />
        }
        label={<Typography sx={{ fontSize: '0.8rem', fontWeight: 600, color: '#374151' }}>Gasto recurrente</Typography>}
        sx={{ ml: 0, mr: 0 }}
      />

      {activo && (
        <Box
          sx={{
            mt: 1, p: 1.5, borderRadius: '10px', bgcolor: '#F9FAFB',
            border: `1px solid ${error ? '#FCA5A5' : '#E5E7EB'}`,
          }}
        >
          <Box display="flex" alignItems="center" justifyContent="space-between" flexWrap="wrap" gap={1} mb={1}>
            <Typography sx={{ fontSize: '0.74rem', color: '#6B7280' }}>
              Marcá en qué períodos también se carga este gasto
            </Typography>
            <Box display="flex" gap={0.25}>
              {[3, 6, 12].map(n => (
                <Button key={n} size="small" onClick={() => proximos(n)} disabled={disabled} sx={atajoSx}>
                  Próximos {n}
                </Button>
              ))}
              <Button size="small" onClick={() => onChange([])} disabled={disabled || elegidos.size === 0} sx={{ ...atajoSx, color: '#6B7280' }}>
                Limpiar
              </Button>
            </Box>
          </Box>

          {porAnio.map(g => (
            <Box key={g.anio} display="flex" alignItems="flex-start" gap={1} mb={0.75}>
              <Typography sx={{ fontSize: '0.72rem', fontWeight: 700, color: '#374151', width: 34, flexShrink: 0, pt: '5px' }}>
                {g.anio}
              </Typography>
              <Box display="flex" flexWrap="wrap" gap={0.5}>
                {g.meses.map(m => {
                  const cerrado = cerrados?.has(m.key)
                  const sel = elegidos.has(m.key)
                  const boton = (
                    <Box
                      component="button"
                      type="button"
                      disabled={disabled || cerrado}
                      onClick={() => toggle(m)}
                      sx={{
                        display: 'inline-flex', alignItems: 'center', gap: 0.25,
                        width: 50, height: 28, justifyContent: 'center',
                        fontSize: '0.74rem', fontWeight: sel ? 700 : 500, fontFamily: 'inherit',
                        borderRadius: '7px', cursor: disabled || cerrado ? 'default' : 'pointer',
                        border: `1px solid ${sel ? ACCENT : '#E5E7EB'}`,
                        bgcolor: sel ? ACCENT : cerrado ? '#F3F4F6' : 'white',
                        color: sel ? 'white' : cerrado ? '#C0C4CC' : '#374151',
                        transition: 'background-color 0.15s, border-color 0.15s',
                        '&:hover': disabled || cerrado ? {} : { borderColor: ACCENT, bgcolor: sel ? '#047857' : ACCENT_LIGHT },
                      }}
                    >
                      {cerrado && <LockOutlinedIcon sx={{ fontSize: 11 }} />}
                      {mesCorto(m.mes)}
                    </Box>
                  )
                  return cerrado
                    ? <Tooltip key={m.key} title="Período cerrado" disableInteractive><span>{boton}</span></Tooltip>
                    : <Box key={m.key} component="span">{boton}</Box>
                })}
              </Box>
            </Box>
          ))}

          <Typography sx={{ fontSize: '0.72rem', color: error ? '#DC2626' : '#9CA3AF', mt: 0.5 }}>
            {elegidos.size === 0
              ? 'Elegí al menos un período, o desactivá "Gasto recurrente".'
              : `Se carga en este período y en ${elegidos.size} más. Los períodos que no existan se crean.`}
          </Typography>
        </Box>
      )}
    </Box>
  )
}
