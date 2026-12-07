import { useState } from 'react'
import {
  Box, Typography, Button, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Paper,
  CircularProgress, TextField, IconButton, Snackbar, Chip, InputAdornment, Tooltip,
  Dialog, DialogTitle, DialogContent, DialogActions, FormControlLabel, Checkbox,
  Menu, MenuItem, ListItemIcon, ListItemText, useMediaQuery,
} from '@mui/material'
import { useTheme } from '@mui/material/styles'
import MoreVertIcon from '@mui/icons-material/MoreVert'
import AddIcon from '@mui/icons-material/Add'
import UploadFileIcon from '@mui/icons-material/UploadFile'
import SearchIcon from '@mui/icons-material/Search'
import ApartmentIcon from '@mui/icons-material/Apartment'
import EditIcon from '@mui/icons-material/Edit'
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline'
import RestoreIcon from '@mui/icons-material/Restore'
import ContentCopyIcon from '@mui/icons-material/ContentCopy'
import ForwardToInboxIcon from '@mui/icons-material/ForwardToInbox'
import { setDepartamentoActivo } from '../../../expensas/services/expensas'
import { enviarLinkConsultaDeuda } from '../../../portal/services/portal'
import TabActions from '../TabActions.jsx'
import DepartamentoFormDrawer from './DepartamentoFormDrawer.jsx'
import ImportarUnidadesDrawer from './ImportarUnidadesDrawer.jsx'
import {
  ACCENT, dangerBtnSx, headerOutlinedBtnSx, headerPrimaryBtnSx, searchFieldSx, tablePaperSx, thSx, unidadChipSx,
} from '../../styles'

// Columnas Inquilino y Coeficiente: ocultas en mobile (< 600px)
const soloDesktopSx = { display: { xs: 'none', sm: 'table-cell' } }
const iconBtnSx = { color: '#9CA3AF', '&:hover': { color: ACCENT } }

export default function UnidadesTab({ consorcioId, nombreConsorcio, departamentos, onRecargarDepartamentos, notify, actionsContainer }) {
  const [busqueda, setBusqueda] = useState('')
  // Mobile: acciones de la fila en un menú (⋮)
  const [menuAcciones, setMenuAcciones] = useState(null) // { anchorEl, depto }
  const theme = useTheme()
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'))
  function accion(fn) {
    const d = menuAcciones?.depto
    setMenuAcciones(null)
    if (d) fn(d)
  }
  const [mostrarInactivas, setMostrarInactivas] = useState(false)

  const [formOpen, setFormOpen] = useState(false)
  const [editingDepto, setEditingDepto] = useState(null)
  const [successMsg, setSuccessMsg] = useState('')

  const [importOpen, setImportOpen] = useState(false)

  const [reenviandoId, setReenviandoId] = useState(null)
  const [confirmEliminar, setConfirmEliminar] = useState(null)
  const [eliminando, setEliminando] = useState(false)

  function openNuevo() {
    setEditingDepto(null)
    setFormOpen(true)
  }

  function openEdit(depto) {
    setEditingDepto(depto)
    setFormOpen(true)
  }

  async function handleSaved(saved, prevEmail) {
    setSuccessMsg(editingDepto ? 'Departamento actualizado exitosamente' : 'Departamento creado exitosamente')
    setFormOpen(false)
    await onRecargarDepartamentos()

    // Al cargar o cambiar el email se le envía el link de consulta de deuda
    const emailCambio = (saved.email || '') !== (prevEmail || '')
    if (saved.email && emailCambio) {
      enviarLinkConsultaDeuda(saved.id)
        .then(() => notify('Le enviamos el link de consulta de deuda por email'))
        .catch(() => notify('El departamento se guardó, pero no se pudo enviar el email con el link'))
    }
  }

  function handleCopiarLink(depto) {
    navigator.clipboard.writeText(`https://app.granito.com.ar/consulta/${depto.token_consulta}`)
    notify('Link copiado al portapapeles')
  }

  async function handleReenviarEmail(depto) {
    setReenviandoId(depto.id)
    try {
      await enviarLinkConsultaDeuda(depto.id)
      notify('Le enviamos el link de consulta de deuda por email')
    } catch {
      notify('No se pudo enviar el email')
    } finally {
      setReenviandoId(null)
    }
  }

  async function handleConfirmEliminar() {
    if (!confirmEliminar) return
    setEliminando(true)
    try {
      await setDepartamentoActivo(confirmEliminar.id, false)
      await onRecargarDepartamentos()
      notify('Unidad funcional eliminada')
    } catch (err) {
      notify(err.message)
    } finally {
      setEliminando(false)
      setConfirmEliminar(null)
    }
  }

  async function handleReactivar(depto) {
    try {
      await setDepartamentoActivo(depto.id, true)
      await onRecargarDepartamentos()
      notify('Unidad funcional reactivada')
    } catch (err) {
      notify(err.message)
    }
  }

  const visibles = departamentos.filter(d => mostrarInactivas || d.activo !== false)
  const q = busqueda.toLowerCase()
  const filtrados = visibles.filter(d =>
    d.numeracion?.toLowerCase().includes(q) ||
    `${d.propietario_apellido ?? ''} ${d.propietario_nombre ?? ''}`.toLowerCase().includes(q) ||
    d.inquilino?.toLowerCase().includes(q)
  )

  return (
    <>
      <TabActions container={actionsContainer}>
        <Button
          variant="outlined"
          startIcon={<UploadFileIcon sx={{ fontSize: 16 }} />}
          onClick={() => setImportOpen(true)}
          sx={headerOutlinedBtnSx}
        >
          Importar desde Excel
        </Button>
        <Button variant="contained" startIcon={<AddIcon />} onClick={openNuevo} sx={headerPrimaryBtnSx}>
          Nuevo departamento
        </Button>
      </TabActions>

      {/* Toolbar: buscador + contador */}
      <Box display="flex" alignItems="center" justifyContent="space-between" mb={2}>
        <TextField
          size="small"
          placeholder="Buscar por unidad, propietario o inquilino..."
          value={busqueda}
          onChange={e => setBusqueda(e.target.value)}
          slotProps={{
            input: {
              startAdornment: (
                <InputAdornment position="start">
                  <SearchIcon sx={{ fontSize: 17, color: '#9CA3AF' }} />
                </InputAdornment>
              ),
            },
          }}
          sx={{ width: 280, ...searchFieldSx }}
        />
        <Box display="flex" alignItems="center" gap={2}>
          <FormControlLabel
            control={
              <Checkbox
                size="small"
                checked={mostrarInactivas}
                onChange={e => setMostrarInactivas(e.target.checked)}
                sx={{ color: '#D1D5DB', '&.Mui-checked': { color: ACCENT }, p: 0.5 }}
              />
            }
            label="Mostrar inactivas"
            sx={{ m: 0, '& .MuiFormControlLabel-label': { fontSize: '0.78rem', color: '#6B7280' } }}
          />
          <Typography sx={{ fontSize: '0.75rem', color: '#9CA3AF' }}>
            {filtrados.length} de {visibles.length} departamento{departamentos.length !== 1 ? 's' : ''}
          </Typography>
        </Box>
      </Box>

      {/* Tabla departamentos */}
      <Paper variant="outlined" sx={tablePaperSx}>
        <TableContainer>
          <Table>
            <TableHead>
              <TableRow sx={{ bgcolor: '#F9FAFB' }}>
                {['Unidad', 'Propietario', 'Inquilino', 'Coeficiente', ''].map(h => (
                  <TableCell key={h} sx={{ ...thSx, ...(['Inquilino', 'Coeficiente'].includes(h) && soloDesktopSx) }}>{h}</TableCell>
                ))}
              </TableRow>
            </TableHead>
            <TableBody>
              {filtrados.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={5} sx={{ py: 8, textAlign: 'center', border: 0 }}>
                    <ApartmentIcon sx={{ fontSize: 32, color: '#E5E7EB', mb: 1, display: 'block', mx: 'auto' }} />
                    <Typography sx={{ fontSize: '0.82rem', color: '#9CA3AF' }}>
                      {busqueda ? 'No se encontraron departamentos.' : 'No hay departamentos registrados.'}
                    </Typography>
                  </TableCell>
                </TableRow>
              ) : (
                filtrados.map(d => (
                  <TableRow
                    key={d.id}
                    sx={{
                      opacity: d.activo === false ? 0.55 : 1,
                      '&:last-child td': { border: 0 },
                      '& td': { borderBottom: '1px solid #F3F4F6' },
                    }}
                  >
                    <TableCell sx={{ py: 1.5 }}>
                      <Box display="flex" alignItems="center" gap={0.75}>
                        <Chip label={d.numeracion} size="small" sx={unidadChipSx} />
                        {d.activo === false && (
                          <Chip
                            label="Inactiva"
                            size="small"
                            sx={{ height: 20, fontSize: '0.65rem', fontWeight: 600, bgcolor: '#F3F4F6', color: '#6B7280', border: 'none' }}
                          />
                        )}
                      </Box>
                    </TableCell>
                    <TableCell sx={{ py: 1.5 }}>
                      <Typography sx={{ fontSize: '0.875rem', fontWeight: 600, color: '#111827' }}>
                        {d.propietario_apellido ? `${d.propietario_apellido}, ${d.propietario_nombre}` : <span style={{ color: '#D1D5DB', fontWeight: 400 }}>—</span>}
                      </Typography>
                    </TableCell>
                    <TableCell sx={{ py: 1.5, ...soloDesktopSx }}>
                      <Typography sx={{ fontSize: '0.82rem', color: '#6B7280' }}>
                        {d.inquilino || <span style={{ color: '#D1D5DB' }}>—</span>}
                      </Typography>
                    </TableCell>
                    <TableCell sx={{ py: 1.5, ...soloDesktopSx }}>
                      <Typography sx={{ fontSize: '0.82rem', color: '#6B7280' }}>
                        {d.coeficiente != null ? `${d.coeficiente}%` : <span style={{ color: '#D1D5DB' }}>—</span>}
                      </Typography>
                    </TableCell>
                    <TableCell sx={{ py: 1.5 }} align="right">
                      {isMobile ? (
                        <IconButton
                          size="small"
                          aria-label={`Acciones de la unidad ${d.numeracion}`}
                          onClick={e => setMenuAcciones({ anchorEl: e.currentTarget, depto: d })}
                          sx={iconBtnSx}
                        >
                          {reenviandoId === d.id ? <CircularProgress size={16} /> : <MoreVertIcon sx={{ fontSize: 19 }} />}
                        </IconButton>
                      ) : (<>
                      <Tooltip title="Copiar link de consulta de deuda">
                        <IconButton size="small" onClick={() => handleCopiarLink(d)} sx={iconBtnSx}>
                          <ContentCopyIcon sx={{ fontSize: 15 }} />
                        </IconButton>
                      </Tooltip>
                      <Tooltip title={d.email ? 'Reenviar link por email' : 'Cargá un email para poder enviar el link'}>
                        <span>
                          <IconButton
                            size="small"
                            onClick={() => handleReenviarEmail(d)}
                            disabled={!d.email || reenviandoId === d.id}
                            sx={iconBtnSx}
                          >
                            {reenviandoId === d.id ? <CircularProgress size={15} /> : <ForwardToInboxIcon sx={{ fontSize: 15 }} />}
                          </IconButton>
                        </span>
                      </Tooltip>
                      <Tooltip title="Editar">
                        <IconButton size="small" onClick={() => openEdit(d)} sx={iconBtnSx}>
                          <EditIcon sx={{ fontSize: 15 }} />
                        </IconButton>
                      </Tooltip>
                      {d.activo === false ? (
                        <Tooltip title="Reactivar">
                          <IconButton size="small" onClick={() => handleReactivar(d)} sx={iconBtnSx}>
                            <RestoreIcon sx={{ fontSize: 15 }} />
                          </IconButton>
                        </Tooltip>
                      ) : (
                        <Tooltip title="Eliminar">
                          <IconButton size="small" onClick={() => setConfirmEliminar(d)} sx={{ color: '#9CA3AF', '&:hover': { color: '#DC2626' } }}>
                            <DeleteOutlineIcon sx={{ fontSize: 15 }} />
                          </IconButton>
                        </Tooltip>
                      )}
                      </>)}
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </TableContainer>
      </Paper>

      <ImportarUnidadesDrawer
        open={importOpen}
        consorcioId={consorcioId}
        nombreConsorcio={nombreConsorcio}
        onClose={() => setImportOpen(false)}
        onImported={onRecargarDepartamentos}
      />

      <Menu
        anchorEl={menuAcciones?.anchorEl}
        open={Boolean(menuAcciones)}
        onClose={() => setMenuAcciones(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
        slotProps={{ paper: { sx: { borderRadius: '8px', minWidth: 220 } } }}
      >
        <MenuItem onClick={() => accion(handleCopiarLink)}>
          <ListItemIcon><ContentCopyIcon sx={{ fontSize: 18 }} /></ListItemIcon>
          <ListItemText slotProps={{ primary: { sx: { fontSize: '0.85rem' } } }}>Copiar link de consulta</ListItemText>
        </MenuItem>
        <MenuItem onClick={() => accion(handleReenviarEmail)} disabled={!menuAcciones?.depto?.email}>
          <ListItemIcon><ForwardToInboxIcon sx={{ fontSize: 18 }} /></ListItemIcon>
          <ListItemText
            slotProps={{ primary: { sx: { fontSize: '0.85rem' } }, secondary: { sx: { fontSize: '0.72rem' } } }}
            secondary={menuAcciones?.depto?.email ? null : 'La unidad no tiene email'}
          >
            Reenviar link por email
          </ListItemText>
        </MenuItem>
        <MenuItem onClick={() => accion(openEdit)}>
          <ListItemIcon><EditIcon sx={{ fontSize: 18 }} /></ListItemIcon>
          <ListItemText slotProps={{ primary: { sx: { fontSize: '0.85rem' } } }}>Editar</ListItemText>
        </MenuItem>
        {menuAcciones?.depto?.activo === false ? (
          <MenuItem onClick={() => accion(handleReactivar)}>
            <ListItemIcon><RestoreIcon sx={{ fontSize: 18 }} /></ListItemIcon>
            <ListItemText slotProps={{ primary: { sx: { fontSize: '0.85rem' } } }}>Reactivar</ListItemText>
          </MenuItem>
        ) : (
          <MenuItem onClick={() => accion(setConfirmEliminar)} sx={{ color: '#DC2626' }}>
            <ListItemIcon><DeleteOutlineIcon sx={{ fontSize: 18, color: '#DC2626' }} /></ListItemIcon>
            <ListItemText slotProps={{ primary: { sx: { fontSize: '0.85rem' } } }}>Eliminar</ListItemText>
          </MenuItem>
        )}
      </Menu>

      <DepartamentoFormDrawer
        open={formOpen}
        depto={editingDepto}
        consorcioId={consorcioId}
        nombreConsorcio={nombreConsorcio}
        onClose={() => setFormOpen(false)}
        onSaved={handleSaved}
      />

      <Dialog open={!!confirmEliminar} onClose={() => setConfirmEliminar(null)} maxWidth="xs" fullWidth>
        <DialogTitle sx={{ fontWeight: 700, fontSize: '1rem' }}>Eliminar unidad funcional</DialogTitle>
        <DialogContent>
          <Typography sx={{ fontSize: '0.85rem', color: '#374151' }}>
            La unidad <strong>{confirmEliminar?.numeracion}</strong> va a dejar de aparecer en la grilla y no se le van a poder asignar gastos nuevos. No se borra ningún dato — podés reactivarla cuando quieras desde "Mostrar inactivas".
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setConfirmEliminar(null)} disabled={eliminando} sx={{ textTransform: 'none', color: '#6B7280' }}>
            Cancelar
          </Button>
          <Button
            variant="contained"
            onClick={handleConfirmEliminar}
            disabled={eliminando}
            startIcon={eliminando ? <CircularProgress size={14} color="inherit" /> : null}
            sx={dangerBtnSx}
          >
            {eliminando ? 'Eliminando...' : 'Eliminar'}
          </Button>
        </DialogActions>
      </Dialog>

      <Snackbar
        open={!!successMsg}
        autoHideDuration={3000}
        onClose={() => setSuccessMsg('')}
        message={successMsg}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
      />
    </>
  )
}
