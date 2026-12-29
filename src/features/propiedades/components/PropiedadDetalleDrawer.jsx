import { useEffect, useState } from 'react'
import {
  Box, Typography, Drawer, IconButton, CircularProgress, Tooltip, Snackbar, useMediaQuery,
} from '@mui/material'
import { useTheme } from '@mui/material/styles'
import CloseIcon              from '@mui/icons-material/Close'
import EditIcon               from '@mui/icons-material/Edit'
import BlockIcon              from '@mui/icons-material/Block'
import CheckCircleOutlineIcon from '@mui/icons-material/CheckCircleOutline'
import ChevronLeftIcon        from '@mui/icons-material/ChevronLeft'
import ChevronRightIcon       from '@mui/icons-material/ChevronRight'
import ImageNotSupportedIcon  from '@mui/icons-material/ImageNotSupported'
import LinkIcon               from '@mui/icons-material/Link'
import InstagramIcon          from '@mui/icons-material/Instagram'
import PersonIcon             from '@mui/icons-material/Person'
import RoomIcon               from '@mui/icons-material/Room'
import SquareFootIcon         from '@mui/icons-material/SquareFoot'
import CropFreeIcon           from '@mui/icons-material/CropFree'
import MeetingRoomIcon        from '@mui/icons-material/MeetingRoomOutlined'
import BedIcon                from '@mui/icons-material/BedOutlined'
import BathtubIcon            from '@mui/icons-material/BathtubOutlined'
import DirectionsCarIcon      from '@mui/icons-material/DirectionsCarOutlined'
import { getPropiedadContactos } from '../../crm/services/crm'
import { getPropiedadImagenes, getPublicImageUrl } from '../services/propiedades'
import { tipoContactoMeta } from '../../crm/constants/contactos'
import CompraSanJuanPanel from '../../integraciones/components/CompraSanJuanPanel'
import ImagenRedesDialog from './ImagenRedesDialog'

const ACCENT       = '#065F46'
const ACCENT_LIGHT = '#ECFDF5'
const INK          = '#0F172A'
const MUTED        = '#6B7280'
const FAINT        = '#64748B'
const TEXT         = '#1F2937'
const LINE         = '#E3E8E5'
const EMPTY        = '—'

const ESTADO_STYLES = {
  Disponible: { bg: '#ECFDF5', color: '#065F46', border: '#A7F3D0' },
  Reservada:  { bg: '#FFFBEB', color: '#92400E', border: '#FDE68A' },
  Vendida:    { bg: '#EFF6FF', color: '#1D4ED8', border: '#BFDBFE' },
  Alquilada:  { bg: '#F5F3FF', color: '#6D28D9', border: '#DDD6FE' },
  Baja:       { bg: '#F1F5F9', color: '#94A3B8', border: '#E2E8F0' },
}


// Sección con título en minúscula y línea divisoria superior (salvo la primera)
function Section({ title, first = false, children }) {
  return (
    <Box component="section" sx={{ pt: first ? 2.5 : 3, mt: first ? 0 : 3, borderTop: first ? 'none' : `1px solid ${LINE}` }}>
      {title && (
        <Typography component="h3" sx={{ fontSize: '0.9rem', fontWeight: 700, color: INK, mb: 1.75 }}>
          {title}
        </Typography>
      )}
      {children}
    </Box>
  )
}

// Grilla de 2 columnas; `full` ocupa el ancho completo
function FieldGrid({ children }) {
  return (
    <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', columnGap: 2.5, rowGap: 1.75 }}>
      {children}
    </Box>
  )
}

function Field({ label, value, full = false, mono = false, children }) {
  const vacio = value === null || value === undefined || value === ''
  return (
    <Box sx={{ gridColumn: full ? '1 / -1' : 'auto', minWidth: 0 }}>
      <Typography sx={{ fontSize: '0.78rem', color: FAINT, mb: 0.25 }}>{label}</Typography>
      {children && !vacio ? children : <Typography sx={{
        fontSize: '0.85rem', fontWeight: vacio ? 400 : 500, color: vacio ? FAINT : TEXT,
        fontVariantNumeric: mono ? 'tabular-nums' : 'normal', overflowWrap: 'anywhere',
      }}>
        {vacio ? EMPTY : value}
      </Typography>}
    </Box>
  )
}

// Dato con ícono; el tooltip del ícono dice qué representa
function IconStat({ icon: Icon, label, value }) {
  const vacio = value === null || value === undefined || value === ''
  return (
    <Box display="flex" alignItems="center" gap={1.25} minWidth={0}>
      <Tooltip title={label} arrow placement="top">
        <Box
          tabIndex={0}
          aria-label={label}
          sx={{
            width: 34, height: 34, borderRadius: '9px', bgcolor: ACCENT_LIGHT, flexShrink: 0,
            display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'help',
            outline: 'none', '&:focus-visible': { boxShadow: `0 0 0 2px ${ACCENT}` },
          }}
        >
          <Icon sx={{ fontSize: 18, color: ACCENT }} />
        </Box>
      </Tooltip>
      <Typography sx={{
        fontSize: '0.9rem', fontWeight: vacio ? 400 : 500, color: vacio ? FAINT : TEXT,
        fontVariantNumeric: 'tabular-nums',
      }}>
        {vacio ? EMPTY : value}
      </Typography>
    </Box>
  )
}

function EmptyNote({ icon: Icon, children }) {
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
      {Icon && <Icon sx={{ fontSize: 16, color: '#D1D5DB' }} />}
      <Typography sx={{ fontSize: '0.78rem', color: FAINT }}>{children}</Typography>
    </Box>
  )
}

function fmt(value, moneda) {
  if (!value) return null
  const n = Number(value).toLocaleString('es-AR', { minimumFractionDigits: 0, maximumFractionDigits: 0 })
  return moneda ? `${moneda} ${n}` : `$${n}`
}

function fmtDate(d) {
  if (!d) return null
  const s = d.includes('T') ? d.split('T')[0] : d
  const [y, m, day] = s.split('-')
  return `${day}/${m}/${y}`
}

function fmtNum(n, unidad) {
  if (n === null || n === undefined || n === '') return null
  return unidad ? `${n} ${unidad}` : String(n)
}

// ── Lightbox ───────────────────────────────────────────────────────────────
function Lightbox({ images, index, onClose, onPrev, onNext }) {
  useEffect(() => {
    function onKey(e) {
      if (e.key === 'Escape') onClose()
      if (e.key === 'ArrowLeft') onPrev()
      if (e.key === 'ArrowRight') onNext()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, onPrev, onNext])

  return (
    <Box
      onClick={onClose}
      sx={{
        position: 'fixed', inset: 0, zIndex: 2000,
        bgcolor: 'rgba(0,0,0,0.88)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
      }}
    >
      <IconButton
        onClick={onClose}
        sx={{ position: 'absolute', top: 16, right: 16, color: 'white', bgcolor: 'rgba(255,255,255,0.1)', '&:hover': { bgcolor: 'rgba(255,255,255,0.2)' } }}
      >
        <CloseIcon />
      </IconButton>

      <Typography sx={{ position: 'absolute', top: 20, left: '50%', transform: 'translateX(-50%)', color: 'rgba(255,255,255,0.6)', fontSize: '0.78rem' }}>
        {index + 1} / {images.length}
      </Typography>

      {images.length > 1 && (
        <IconButton
          onClick={e => { e.stopPropagation(); onPrev() }}
          sx={{ position: 'absolute', left: 16, color: 'white', bgcolor: 'rgba(255,255,255,0.1)', '&:hover': { bgcolor: 'rgba(255,255,255,0.2)' } }}
        >
          <ChevronLeftIcon />
        </IconButton>
      )}

      <Box
        component="img"
        src={images[index]}
        alt=""
        onClick={e => e.stopPropagation()}
        sx={{
          maxWidth: 'calc(100vw - 120px)',
          maxHeight: 'calc(100vh - 80px)',
          objectFit: 'contain',
          borderRadius: '8px',
          boxShadow: '0 25px 60px rgba(0,0,0,0.5)',
        }}
      />

      {images.length > 1 && (
        <IconButton
          onClick={e => { e.stopPropagation(); onNext() }}
          sx={{ position: 'absolute', right: 16, color: 'white', bgcolor: 'rgba(255,255,255,0.1)', '&:hover': { bgcolor: 'rgba(255,255,255,0.2)' } }}
        >
          <ChevronRightIcon />
        </IconButton>
      )}

      {images.length > 1 && (
        <Box
          onClick={e => e.stopPropagation()}
          sx={{
            position: 'absolute', bottom: 16,
            display: 'flex', gap: 1,
            maxWidth: 'calc(100vw - 40px)',
            overflowX: 'auto', px: 2,
          }}
        >
          {images.map((url, i) => (
            <Box
              key={i}
              component="img"
              src={url}
              alt=""
              onClick={() => onNext(i)}
              sx={{
                width: 56, height: 42, objectFit: 'cover', borderRadius: '6px',
                cursor: 'pointer', flexShrink: 0,
                border: i === index ? '2px solid white' : '2px solid transparent',
                opacity: i === index ? 1 : 0.55,
                transition: 'all 0.15s',
                '&:hover': { opacity: 1 },
              }}
            />
          ))}
        </Box>
      )}
    </Box>
  )
}

// ── Galería ────────────────────────────────────────────────────────────────
function ImageGallery({ propiedadId }) {
  const [images, setImages]     = useState([])
  const [loading, setLoading]   = useState(true)
  const [lightboxIndex, setLightboxIndex] = useState(null)

  useEffect(() => {
    async function load() {
      setLoading(true)
      try {
        const rows = await getPropiedadImagenes(propiedadId)
        setImages(rows.map(r => getPublicImageUrl(r.storage_path)))
      } catch {
        setImages([])
      } finally {
        setLoading(false)
      }
    }
    load()
  }, [propiedadId])

  if (loading) {
    return (
      <Box display="flex" alignItems="center" gap={1} mb={2}>
        <CircularProgress size={14} sx={{ color: FAINT }} />
        <Typography sx={{ fontSize: '0.75rem', color: FAINT }}>Cargando fotos...</Typography>
      </Box>
    )
  }

  if (images.length === 0) {
    return (
      <Box mb={2} sx={{
        display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
        height: 90, bgcolor: 'white', border: '1px dashed #E5E7EB', borderRadius: '10px', gap: 0.75,
      }}>
        <ImageNotSupportedIcon sx={{ fontSize: 22, color: '#D1D5DB' }} />
        <Typography sx={{ fontSize: '0.75rem', color: FAINT }}>Sin fotos cargadas</Typography>
      </Box>
    )
  }

  const goPrev = (target) => setLightboxIndex(target !== undefined ? target : i => (i - 1 + images.length) % images.length)
  const goNext = (target) => setLightboxIndex(target !== undefined ? target : i => (i + 1) % images.length)

  return (
    <>
      <Box
        mb={1}
        onClick={() => setLightboxIndex(0)}
        sx={{
          width: '100%', height: 220, borderRadius: '10px', overflow: 'hidden',
          cursor: 'pointer', position: 'relative',
          '&:hover .img-overlay': { opacity: 1 },
        }}
      >
        <Box component="img" src={images[0]} alt=""
          sx={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
        <Box className="img-overlay" sx={{
          position: 'absolute', inset: 0, bgcolor: 'rgba(0,0,0,0.25)',
          opacity: 0, transition: 'opacity 0.2s',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
        }}>
          <Typography sx={{ color: 'white', fontSize: '0.75rem', fontWeight: 600, bgcolor: 'rgba(0,0,0,0.4)', px: 1.5, py: 0.5, borderRadius: '20px' }}>
            Ver foto
          </Typography>
        </Box>
      </Box>

      {images.length > 1 && (
        <Box display="flex" gap={1} mb={2} sx={{ overflowX: 'auto', pb: 0.5 }}>
          {images.slice(1).map((url, i) => (
            <Box
              key={i}
              onClick={() => setLightboxIndex(i + 1)}
              sx={{
                width: 72, height: 54, borderRadius: '8px', overflow: 'hidden',
                flexShrink: 0, cursor: 'pointer', position: 'relative',
                border: '1px solid #E5E7EB',
                '&:hover .thumb-overlay': { opacity: 1 },
              }}
            >
              <Box component="img" src={url} alt="" sx={{ width: '100%', height: '100%', objectFit: 'cover' }} />
              <Box className="thumb-overlay" sx={{ position: 'absolute', inset: 0, bgcolor: 'rgba(0,0,0,0.3)', opacity: 0, transition: 'opacity 0.15s' }} />
            </Box>
          ))}
          <Box sx={{ display: 'flex', alignItems: 'center', pl: 0.5, flexShrink: 0 }}>
            <Typography sx={{ fontSize: '0.7rem', color: FAINT, whiteSpace: 'nowrap' }}>
              {images.length} foto{images.length !== 1 ? 's' : ''}
            </Typography>
          </Box>
        </Box>
      )}

      {lightboxIndex !== null && (
        <Lightbox
          images={images}
          index={lightboxIndex}
          onClose={() => setLightboxIndex(null)}
          onPrev={goPrev}
          onNext={goNext}
        />
      )}
    </>
  )
}

// Botón redondo de ícono con tooltip (pie del drawer)
function AccionRedonda({ label, onClick, primaria = false, peligro = false, children }) {
  const color = peligro ? '#DC2626' : primaria ? 'white' : ACCENT
  return (
    <Tooltip title={label} arrow>
      <IconButton
        aria-label={label}
        onClick={onClick}
        sx={{
          width: 38, height: 38, borderRadius: '50%', color,
          bgcolor: primaria ? ACCENT : 'white',
          border: `1px solid ${primaria ? ACCENT : '#E5E7EB'}`,
          '&:hover': peligro
            ? { bgcolor: '#FEF2F2', borderColor: '#FECACA' }
            : primaria
              ? { bgcolor: '#047857', borderColor: '#047857' }
              : { bgcolor: ACCENT_LIGHT, borderColor: '#A7F3D0' },
          '&:focus-visible': { boxShadow: `0 0 0 2px ${peligro ? '#DC2626' : ACCENT}` },
        }}
      >
        {children}
      </IconButton>
    </Tooltip>
  )
}

// ── Componente principal ───────────────────────────────────────────────────
export default function PropiedadDetalleDrawer({ open, onClose, propiedad, onEdit, onBaja, onReactivar, userRole, clienteId, onCesjActualizada }) {
  const theme = useTheme()
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'))
  const [copied, setCopied]           = useState(false)
  const [redesOpen, setRedesOpen]     = useState(false)
  const [contactos, setContactos]     = useState([])
  const [loadingContactos, setLoadingContactos] = useState(false)

  useEffect(() => {
    if (!open || !propiedad?.id) { setContactos([]); return }
    setLoadingContactos(true)
    getPropiedadContactos(propiedad.id)
      .then(setContactos)
      .catch(() => setContactos([]))
      .finally(() => setLoadingContactos(false))
  }, [open, propiedad?.id])

  if (!propiedad) return null
  const isAdmin = userRole?.toLowerCase() === 'admin'
  const isBaja  = propiedad.estado === 'Baja'
  const p = propiedad

  const hasMap = p.latitud != null && p.longitud != null

  function copyPublicLink() {
    const url = `${window.location.origin}/p/${p.id}`
    navigator.clipboard.writeText(url).then(() => setCopied(true))
  }

  const precioNum = p.precio_publicacion
    ? Number(p.precio_publicacion).toLocaleString('es-AR', { maximumFractionDigits: 0 })
    : null

  return (
    <Drawer
      anchor="right"
      open={open}
      onClose={onClose}
      slotProps={{ paper: { sx: { width: { xs: '100vw', sm: 520 }, bgcolor: '#F7F9F8', display: 'flex', flexDirection: 'column' } } }}
    >
      {/* Header */}
      <Box sx={{
        px: 3, py: 1.5, borderBottom: '1px solid #E5E7EB', flexShrink: 0, bgcolor: 'white',
        display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 2,
      }}>
        <Typography sx={{ fontSize: '0.95rem', fontWeight: 700, color: INK }}>
          Detalle de propiedad
        </Typography>
        <IconButton
          size="small"
          onClick={onClose}
          aria-label="Cerrar"
          sx={{ bgcolor: '#FEE2E2', color: '#DC2626', '&:hover': { bgcolor: '#FECACA' } }}
        >
          <CloseIcon fontSize="small" />
        </IconButton>
      </Box>

      {/* Contenido */}
      <Box sx={{ flex: 1, overflowY: 'auto', px: 3, pb: 4 }}>

        {/* 1. Fotos */}
        <Section first>
          <ImageGallery propiedadId={p.id} />
        </Section>

        {/* 2. Características de la operación */}
        <Section title="Características de la operación">
          <FieldGrid>
            <Field label="Título" value={p.titulo} full />
            <Field label="Estado" value={p.estado}>
              <Box display="flex" alignItems="center" gap={0.75}>
                <Box sx={{ width: 7, height: 7, borderRadius: '50%', bgcolor: (ESTADO_STYLES[p.estado] ?? ESTADO_STYLES.Disponible).color }} />
                <Typography sx={{ fontSize: '0.85rem', fontWeight: 500, color: TEXT }}>{p.estado}</Typography>
              </Box>
            </Field>
            <Field label="Precio" value={precioNum ? `${p.moneda || '$'} ${precioNum}` : null} mono />
            <Field label="Tipo de propiedad" value={p.tipo_propiedad} />
            <Field label="Tipo de operación" value={p.tipo_operacion} />
          </FieldGrid>
        </Section>

        {/* 3. Características de la propiedad */}
        <Section title="Características de la propiedad">
          {p.descripcion ? (
            <Typography sx={{ fontSize: '0.85rem', color: TEXT, lineHeight: 1.7, whiteSpace: 'pre-wrap', mb: 2.25 }}>
              {p.descripcion}
            </Typography>
          ) : (
            <Box mb={2.25}><EmptyNote>Sin descripción</EmptyNote></Box>
          )}
          <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', columnGap: 2.5, rowGap: 1.5 }}>
            <IconStat icon={SquareFootIcon}    label="Metros cubiertos" value={fmtNum(p.metros_cubiertos, 'm²')} />
            <IconStat icon={CropFreeIcon}      label="Metros totales"   value={fmtNum(p.metros_totales, 'm²')} />
            <IconStat icon={MeetingRoomIcon}   label="Ambientes"        value={fmtNum(p.ambientes)} />
            <IconStat icon={BedIcon}           label="Dormitorios"      value={fmtNum(p.dormitorios)} />
            <IconStat icon={BathtubIcon}       label="Baños"            value={fmtNum(p.banios)} />
            <IconStat icon={DirectionsCarIcon} label="Cochera"          value={p.cochera ? 'Sí' : 'No'} />
          </Box>
        </Section>

        {/* 4. Ubicación */}
        <Section title="Ubicación">
          <FieldGrid>
            <Field label="Localidad" value={p.localidad} />
            <Field label="Provincia" value={p.provincia} />
            <Field label="Dirección" value={p.direccion} full />
            <Field label="Coordenadas" value={hasMap ? `${p.latitud}, ${p.longitud}` : null} full mono />
          </FieldGrid>
          {hasMap ? (
            <Box mt={2} sx={{ borderRadius: '10px', overflow: 'hidden', border: '1px solid #E5E7EB', height: 200 }}>
              <Box
                component="iframe"
                title="Mapa"
                src={`https://www.google.com/maps?q=${p.latitud},${p.longitud}&output=embed`}
                sx={{ width: '100%', height: '100%', border: 'none', display: 'block' }}
                loading="lazy"
                referrerPolicy="no-referrer-when-downgrade"
              />
            </Box>
          ) : (
            <Box mt={1.5}><EmptyNote icon={RoomIcon}>Cargá las coordenadas para ver el mapa</EmptyNote></Box>
          )}
        </Section>

        {/* 5. Servicios */}
        <Section title="Servicios">
          <FieldGrid>
            <Field label="Nomenclatura catastral" value={p.nomenclatura_catastral} full mono />
            <Field label="Agua"             value={p.servicio_agua} mono />
            <Field label="Gas"              value={p.servicio_gas} mono />
            <Field label="Energía"          value={p.servicio_energia} mono />
            <Field label="Cuenta municipal" value={p.servicio_municipalidad} mono />
          </FieldGrid>
        </Section>

        {/* 6. Contactos vinculados */}
        <Section title="Contactos vinculados">
          {loadingContactos ? (
            <Box display="flex" alignItems="center" gap={1}>
              <CircularProgress size={13} sx={{ color: FAINT }} />
              <Typography sx={{ fontSize: '0.78rem', color: FAINT }}>Cargando contactos...</Typography>
            </Box>
          ) : contactos.length > 0 ? (
            <Box sx={{ border: '1px solid #E5E7EB', borderRadius: '10px', overflow: 'hidden', bgcolor: 'white' }}>
              {contactos.map((c, i) => (
                <Box key={c.id} sx={{
                  display: 'flex', alignItems: 'center', gap: 1.5, px: 1.5, py: 1.25,
                  borderBottom: i < contactos.length - 1 ? '1px solid #F3F4F6' : 'none',
                }}>
                  <Box sx={{ width: 30, height: 30, borderRadius: '50%', bgcolor: '#F3F4F6', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                    <PersonIcon sx={{ fontSize: 16, color: MUTED }} />
                  </Box>
                  <Box flex={1} minWidth={0}>
                    <Typography sx={{ fontSize: '0.84rem', fontWeight: 600, color: TEXT }}>
                      {c.apellido}, {c.nombre}
                    </Typography>
                    <Typography sx={{ fontSize: '0.76rem', color: MUTED, mt: 0.1 }}>
                      {[c.dni && `DNI ${c.dni}`, c.telefono, c.email].filter(Boolean).join(', ')}
                    </Typography>
                  </Box>
                  {(c.tipos?.length > 0 || c.tipo) && (
                    <Box display="flex" gap={0.5} flexShrink={0} flexWrap="wrap" justifyContent="flex-end">
                      {(c.tipos?.length ? c.tipos : [c.tipo]).map(t => {
                        const m = tipoContactoMeta(t)
                        return (
                          <Box key={t} sx={{ px: 0.75, py: 0.25, borderRadius: '5px', bgcolor: m.bg, border: `1px solid ${m.border}` }}>
                            <Typography sx={{ fontSize: '0.68rem', fontWeight: 700, color: m.color }}>{t}</Typography>
                          </Box>
                        )
                      })}
                    </Box>
                  )}
                </Box>
              ))}
            </Box>
          ) : (
            <EmptyNote icon={PersonIcon}>Sin contactos vinculados</EmptyNote>
          )}
        </Section>

        {/* 7. Comprador (solo si está vendida) */}
        {p.estado === 'Vendida' && (
          <Section title="Comprador">
            <FieldGrid>
              <Field label="Nombre"         value={p.comprador_nombre} full />
              <Field label="DNI"            value={p.comprador_dni} mono />
              <Field label="Teléfono"       value={p.comprador_telefono} mono />
              <Field label="Fecha de venta" value={fmtDate(p.fecha_venta)} mono />
              <Field label="Precio final"   value={fmt(p.precio_final_venta, p.moneda)} mono />
            </FieldGrid>
          </Section>
        )}

        {/* 8. Integraciones externas */}
        <Section title="Integraciones externas">
          <CompraSanJuanPanel propiedad={p} onActualizada={onCesjActualizada} />
        </Section>

        {/* 9. Observaciones internas */}
        <Section title="Observaciones internas">
          {p.observaciones_internas ? (
            <Box sx={{ bgcolor: '#FFFBEB', border: '1px solid #FDE68A', borderRadius: '8px', p: 1.5 }}>
              <Typography sx={{ fontSize: '0.82rem', color: '#92400E', lineHeight: 1.7, whiteSpace: 'pre-wrap' }}>
                {p.observaciones_internas}
              </Typography>
            </Box>
          ) : (
            <EmptyNote>Sin observaciones</EmptyNote>
          )}
        </Section>

        {/* 10. Registro */}
        <Section title="Registro">
          <FieldGrid>
            <Field label="Fecha de alta"        value={fmtDate(p.created_at)} mono />
            <Field label="Última actualización" value={fmtDate(p.updated_at)} mono />
          </FieldGrid>
        </Section>
      </Box>

      {/* Footer: acciones en botones redondos con tooltip */}
      <Box sx={{ px: 3, py: 1.75, borderTop: '1px solid #E5E7EB', bgcolor: 'white', display: 'flex', alignItems: 'center', gap: 1, flexShrink: 0 }}>
        {!isBaja && !isMobile && (
          <AccionRedonda label="Editar" onClick={onEdit} primaria>
            <EditIcon sx={{ fontSize: 18 }} />
          </AccionRedonda>
        )}
        <AccionRedonda label={copied ? 'Enlace copiado' : 'Copiar enlace público'} onClick={copyPublicLink}>
          <LinkIcon sx={{ fontSize: 18 }} />
        </AccionRedonda>
        {!isBaja && (
          <AccionRedonda label="Imagen para redes" onClick={() => setRedesOpen(true)}>
            <InstagramIcon sx={{ fontSize: 18 }} />
          </AccionRedonda>
        )}
        <Box flex={1} />
        {isAdmin && !isBaja && !isMobile && (
          <AccionRedonda label="Dar de baja" onClick={onBaja} peligro>
            <BlockIcon sx={{ fontSize: 18 }} />
          </AccionRedonda>
        )}
        {isAdmin && isBaja && (
          <AccionRedonda label="Reactivar" onClick={onReactivar}>
            <CheckCircleOutlineIcon sx={{ fontSize: 18 }} />
          </AccionRedonda>
        )}
      </Box>

      <ImagenRedesDialog open={redesOpen} onClose={() => setRedesOpen(false)} propiedad={p} clienteId={clienteId} />

      <Snackbar
        open={copied}
        autoHideDuration={2500}
        onClose={() => setCopied(false)}
        message="Enlace copiado al portapapeles"
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
      />
    </Drawer>
  )
}
