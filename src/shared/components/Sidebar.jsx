import { Box, Collapse, Tooltip, Typography } from '@mui/material'
import LogoutIcon from '@mui/icons-material/Logout'
import SettingsIcon from '@mui/icons-material/Settings'
import HelpOutlineIcon from '@mui/icons-material/HelpOutline'
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft'
import ChevronRightIcon from '@mui/icons-material/ChevronRight'
import ExpandMoreIcon from '@mui/icons-material/ExpandMore'
import { useNavigate, useLocation } from 'react-router-dom'
import { useAuth } from '../../features/auth/AuthContext'
import { useWhatsappNoLeidos } from '../../features/integraciones/hooks/useWhatsappNoLeidos'
import { useState } from 'react'
import {
  NAV_INICIO, NAV_MENSAJERIA, NAV_GROUPS, AYUDA_WHATSAPP_URL,
  getRol, getNavGroups, puedeVerMensajeria, puedeVerConfiguracion, isPathActive,
} from '../navigation'

const DRAWER_WIDTH    = 240
const DRAWER_COLLAPSED = 64

const BG          = '#ffffff'
const BG_HOVER    = '#142B21'
const BG_ACTIVE   = '#ff9575'
const TEXT_MUTED  = '#142B21'
const TEXT_DEFAULT = '#1A3D2C'
const TEXT_ACTIVE  = '#E2F0E8'
const ACCENT       = '#fb3c00'
const BORDER       = 'rgba(16,185,129,0.12)'

const ALL_PATHS = [NAV_INICIO, NAV_MENSAJERIA, ...NAV_GROUPS.flatMap(g => g.items)].map(i => i.path)

function toSidebarItem(item) {
  const { Icon } = item
  return { ...item, icon: <Icon sx={{ fontSize: 18 }} /> }
}

function SectionHeader({ label, cls, open, onToggle }) {
  return (
    <Box
      onClick={onToggle}
      sx={{
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        px: 2, pt: 1.75, pb: 0.75, cursor: 'pointer', userSelect: 'none',
        [`&:hover .${cls}-label`]: { color: TEXT_DEFAULT },
        [`&:hover .${cls}-icon`]: { color: TEXT_DEFAULT },
      }}
    >
      <Typography
        className={`${cls}-label`}
        sx={{ fontSize: '0.58rem', fontWeight: 700, letterSpacing: '0.12em', textTransform: 'uppercase', color: TEXT_MUTED, transition: 'color 0.15s' }}
      >
        {label}
      </Typography>
      <ExpandMoreIcon
        className={`${cls}-icon`}
        sx={{ fontSize: 14, color: TEXT_MUTED, transition: 'transform 0.2s ease, color 0.15s', transform: open ? 'rotate(180deg)' : 'rotate(0deg)' }}
      />
    </Box>
  )
}

// badge: número a mostrar (por ej. mensajes sin leer). Expandido va a la
// derecha del texto; colapsado, como punto sobre el ícono.
function NavItem({ item, active, collapsed, onClick, indented = false, badge = 0 }) {
  const button = (
    <Box
      onClick={onClick}
      sx={{
        display: 'flex',
        alignItems: 'center',
        gap: 1.5,
        px: collapsed ? 0 : indented ? 2 : 1.5,
        py: 0.875,
        mx: collapsed ? 'auto' : 1,
        mb: 0.25,
        width: collapsed ? 40 : 'auto',
        height: 38,
        justifyContent: collapsed ? 'center' : 'flex-start',
        borderRadius: '8px',
        cursor: 'pointer',
        position: 'relative',
        color: active ? TEXT_ACTIVE : TEXT_DEFAULT,
        bgcolor: active ? BG_ACTIVE : 'transparent',
        transition: 'all 0.15s ease',
        '&:hover': {
          bgcolor: active ? BG_ACTIVE : BG_HOVER,
          color: active ? TEXT_ACTIVE : '#BDD9C8',
        },
        ...(active && !collapsed && {
          '&::before': {
            content: '""',
            position: 'absolute',
            left: 0,
            top: '50%',
            transform: 'translateY(-50%)',
            width: 3,
            height: 18,
            borderRadius: '0 3px 3px 0',
            bgcolor: ACCENT,
            boxShadow: `0 0 10px ${ACCENT}70`,
          },
        }),
      }}
    >
      <Box sx={{ display: 'flex', flexShrink: 0, color: active ? ACCENT : 'inherit', position: 'relative' }}>
        {item.icon}
        {collapsed && badge > 0 && (
          <Box sx={{
            position: 'absolute', top: -3, right: -4, width: 9, height: 9, borderRadius: '50%',
            bgcolor: ACCENT, border: `2px solid ${BG}`,
          }} />
        )}
      </Box>
      {!collapsed && (
        <Typography
          sx={{
            fontSize: '0.8rem',
            fontWeight: active ? 600 : 400,
            color: 'inherit',
            letterSpacing: '0.01em',
            lineHeight: 1,
            whiteSpace: 'nowrap',
          }}
        >
          {item.label}
        </Typography>
      )}
      {!collapsed && badge > 0 && (
        <Box sx={{
          ml: 'auto', minWidth: 20, height: 20, px: 0.75, borderRadius: '10px',
          bgcolor: ACCENT, color: 'white', display: 'flex', alignItems: 'center', justifyContent: 'center',
        }}>
          <Typography sx={{ fontSize: '0.68rem', fontWeight: 700, lineHeight: 1, color: 'inherit' }}>
            {badge > 99 ? '99+' : badge}
          </Typography>
        </Box>
      )}
    </Box>
  )

  const tooltip = badge > 0 ? `${item.label} (${badge} sin leer)` : item.label

  return collapsed ? (
    <Tooltip title={tooltip} placement="right" arrow
      slotProps={{ tooltip: { sx: { bgcolor: BG_ACTIVE, color: TEXT_ACTIVE, fontSize: '0.75rem', border: `1px solid ${BORDER}` } }, arrow: { sx: { color: BG_ACTIVE } } }}>
      {button}
    </Tooltip>
  ) : button
}

// Foto de Google si la hay; si no (o si no carga), las iniciales.
function UserAvatar({ src, initials }) {
  const [failed, setFailed] = useState(false)
  const showImage = src && !failed
  return (
    <Box
      sx={{
        width: 32,
        height: 32,
        borderRadius: '8px',
        bgcolor: BG_ACTIVE,
        border: `1px solid ${BORDER}`,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0,
        overflow: 'hidden',
      }}
    >
      {showImage ? (
        <Box
          component="img"
          src={src}
          alt=""
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          sx={{ width: '100%', height: '100%', objectFit: 'cover' }}
        />
      ) : (
        <Typography sx={{ fontSize: '0.7rem', fontWeight: 700, color: ACCENT }}>
          {initials}
        </Typography>
      )}
    </Box>
  )
}

export default function Sidebar() {
  const navigate  = useNavigate()
  const location  = useLocation()
  const { user, logout } = useAuth()
  const rol = getRol(user)
  const waNoLeidos = useWhatsappNoLeidos(puedeVerMensajeria(rol))
  const groups = getNavGroups(rol)
  const isActive = path => isPathActive(path, location.pathname, ALL_PATHS)
  const [collapsed, setCollapsed] = useState(false)

  // Grupos cerrados (por defecto todos abiertos)
  const [closedGroups, setClosedGroups] = useState({})
  const toggleGroup = key => setClosedGroups(prev => ({ ...prev, [key]: !prev[key] }))

  function handleLogout() {
    logout()
    navigate('/login', { replace: true })
  }

  const width = collapsed ? DRAWER_COLLAPSED : DRAWER_WIDTH
  const initials = (user?.nombre_usuario ?? 'U')
    .split(' ')
    .map(w => w[0])
    .join('')
    .toUpperCase()
    .slice(0, 2)

  return (
    <Box
      sx={{
        width,
        flexShrink: 0,
        height: '100vh',
        bgcolor: BG,
        display: 'flex',
        flexDirection: 'column',
        position: 'sticky',
        top: 0,
        borderRight: `1px solid ${BORDER}`,
        transition: 'width 0.2s ease',
        overflow: 'hidden',
        boxShadow: '4px 0 24px rgba(0,0,0,0.25)',
      }}
    >
      {/* Header */}
      <Box sx={{ borderBottom: `1px solid ${BORDER}`, flexShrink: 0 }}>
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: collapsed ? 'center' : 'space-between',
            px: collapsed ? 0 : 2,
            height: 60,
          }}
        >
          {!collapsed && (
            <Box display="flex" alignItems="center" gap={1}>
              <Box
                component="img"
                src="/logo.svg"
                alt="Granito"
                sx={{ height: 32, width: 32, objectFit: 'contain' }}
              />
              <Typography
                sx={{
                  fontSize: '1.25rem',
                  fontWeight: 700,
                  color: 'black',
                  letterSpacing: '-0.01em',
                  whiteSpace: 'nowrap',
                }}
              >
                granito
              </Typography>
            </Box>
          )}

          <Tooltip title={collapsed ? 'Expandir' : 'Colapsar'} placement="right">
            <Box
              onClick={() => setCollapsed(prev => !prev)}
              sx={{
                width: 28,
                height: 28,
                borderRadius: '6px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: TEXT_MUTED,
                cursor: 'pointer',
                transition: 'all 0.15s',
                '&:hover': { bgcolor: BG_HOVER, color: TEXT_DEFAULT },
              }}
            >
              {collapsed
                ? <ChevronRightIcon sx={{ fontSize: 17 }} />
                : <ChevronLeftIcon sx={{ fontSize: 17 }} />
              }
            </Box>
          </Tooltip>
        </Box>

        {user && (
          collapsed ? (
            <Tooltip title={user.nombre_usuario ?? ''} placement="right">
              <Box sx={{ mx: 'auto', mb: 1.25, cursor: 'default', width: 32 }}>
                <UserAvatar src={user.avatar_url} initials={initials} />
              </Box>
            </Tooltip>
          ) : (
            <Box display="flex" alignItems="center" gap={1.25} px={2} pb={1.5}>
              <UserAvatar src={user.avatar_url} initials={initials} />
              <Box overflow="hidden">
                <Typography noWrap sx={{ fontSize: '0.8rem', fontWeight: 600, color: TEXT_DEFAULT, lineHeight: 1.2 }}>
                  {user?.nombre_usuario}
                </Typography>
                {user?.cliente_nombre && (
                  <Typography noWrap sx={{ fontSize: '0.65rem', color: TEXT_MUTED }}>
                    {user.cliente_nombre}
                  </Typography>
                )}
              </Box>
            </Box>
          )
        )}
      </Box>

      {/* Nav */}
      <Box
        sx={{
          flex: 1,
          pt: 1.5,
          overflowY: 'auto',
          overflowX: 'hidden',
          '&::-webkit-scrollbar': { width: 3 },
          '&::-webkit-scrollbar-track': { bgcolor: 'transparent' },
          '&::-webkit-scrollbar-thumb': { bgcolor: BORDER, borderRadius: 4 },
        }}
      >
        {/* Inicio */}
        <NavItem
          item={toSidebarItem(NAV_INICIO)}
          active={isActive(NAV_INICIO.path)}
          collapsed={collapsed}
          onClick={() => navigate(NAV_INICIO.path)}
        />

        {/* Grupos según el rol (ver src/shared/navigation.js) */}
        {groups.map((group, idx) => (
          <Box key={group.key}>
            {idx > 0 && <Box sx={{ mx: collapsed ? 1.25 : 2, my: 1.5, height: '1px', bgcolor: BORDER }} />}
            {collapsed ? (
              group.items.map(item => (
                <NavItem key={item.path} item={toSidebarItem(item)} active={isActive(item.path)} collapsed={true} onClick={() => navigate(item.path)} />
              ))
            ) : (
              <>
                <SectionHeader label={group.label} cls={`g-${group.key}`} open={!closedGroups[group.key]} onToggle={() => toggleGroup(group.key)} />
                <Collapse in={!closedGroups[group.key]}>
                  {group.items.map(item => (
                    <NavItem key={item.path} item={toSidebarItem(item)} active={isActive(item.path)} collapsed={false} indented onClick={() => navigate(item.path)} />
                  ))}
                </Collapse>
              </>
            )}
          </Box>
        ))}
      </Box>

      {/* Mensajería (fija, arriba del footer) */}
      {puedeVerMensajeria(rol) && (
        <Box sx={{ borderTop: `1px solid ${BORDER}`, pt: 0.75, flexShrink: 0 }}>
          <NavItem
            item={toSidebarItem(NAV_MENSAJERIA)}
            active={isActive(NAV_MENSAJERIA.path)}
            collapsed={collapsed}
            badge={waNoLeidos}
            onClick={() => navigate(NAV_MENSAJERIA.path)}
          />
        </Box>
      )}

      {/* Footer */}
      <Box
        sx={{
          borderTop: `1px solid ${BORDER}`,
          p: collapsed ? 1 : 1.5,
          flexShrink: 0,
        }}
      >
        {/* Acciones */}
        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 0.75 }}>
          {puedeVerConfiguracion(rol) && (
            <Tooltip title="Configuración" placement="top">
              <Box
                onClick={() => navigate('/configuracion')}
                sx={{
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  width: 34, height: 34,
                  borderRadius: '8px', cursor: 'pointer',
                  color: location.pathname === '/configuracion' ? ACCENT : '#6B7C74',
                  bgcolor: location.pathname === '/configuracion' ? 'rgba(16,185,129,0.08)' : 'transparent',
                  transition: 'all 0.15s',
                  '&:hover': { bgcolor: 'rgba(16,185,129,0.08)', color: ACCENT },
                }}
              >
                <SettingsIcon sx={{ fontSize: 18 }} />
              </Box>
            </Tooltip>
          )}

          <Tooltip title="Cerrar sesión" placement="top">
            <Box
              onClick={handleLogout}
              sx={{
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                width: 34, height: 34,
                borderRadius: '8px', cursor: 'pointer',
                color: '#6B7C74',
                transition: 'all 0.15s',
                '&:hover': { bgcolor: 'rgba(239,68,68,0.08)', color: '#F87171' },
              }}
            >
              <LogoutIcon sx={{ fontSize: 18 }} />
            </Box>
          </Tooltip>

          <Tooltip title="Necesito ayuda!" placement="top">
            <Box
              onClick={() => window.open(AYUDA_WHATSAPP_URL, '_blank', 'noopener,noreferrer')}
              sx={{
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                width: 34, height: 34,
                borderRadius: '8px', cursor: 'pointer',
                color: '#6B7C74',
                transition: 'all 0.15s',
                '&:hover': { bgcolor: 'rgba(16,185,129,0.08)', color: ACCENT },
              }}
            >
              <HelpOutlineIcon sx={{ fontSize: 18 }} />
            </Box>
          </Tooltip>
        </Box>
      </Box>
    </Box>
  )
}
