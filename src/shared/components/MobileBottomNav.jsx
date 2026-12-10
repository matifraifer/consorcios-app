import { useState } from 'react'
import {
  Badge, Box, Paper, BottomNavigation, BottomNavigationAction,
  Drawer, List, ListItemButton, ListItemIcon, ListItemText, Divider, Typography,
} from '@mui/material'
import MoreHorizIcon from '@mui/icons-material/MoreHoriz'
import SettingsIcon from '@mui/icons-material/Settings'
import LogoutIcon from '@mui/icons-material/Logout'
import WhatsAppIcon from '@mui/icons-material/WhatsApp'
import { useNavigate, useLocation } from 'react-router-dom'
import { useAuth } from '../../features/auth/AuthContext'
import { useWhatsappNoLeidos } from '../../features/integraciones/hooks/useWhatsappNoLeidos'
import {
  NAV_INICIO, NAV_MENSAJERIA, NAV_GROUPS, AYUDA_WHATSAPP_URL,
  getRol, getNavGroups, getMobilePrimaryItems, puedeVerMensajeria, puedeVerConfiguracion, isPathActive,
} from '../navigation'

// Mismos colores que el Sidebar (naranja de marca)
const ACCENT       = '#fb3c00'
const ACCENT_SOFT  = 'rgba(251,60,0,0.08)'
const TEXT_MUTED   = '#6B7C74'
const TEXT_DEFAULT = '#1A3D2C'
const BORDER       = 'rgba(20,43,33,0.10)'

const ALL_PATHS = [NAV_INICIO, NAV_MENSAJERIA, ...NAV_GROUPS.flatMap(g => g.items)].map(i => i.path)
const CONFIG_PATH = '/configuracion'

const badgeSx = { '& .MuiBadge-badge': { bgcolor: ACCENT, color: 'white', fontSize: '0.62rem', fontWeight: 700, minWidth: 17, height: 17 } }

function SheetItem({ label, Icon, active, onClick, iconColor, badge = 0 }) {
  return (
    <ListItemButton
      onClick={onClick}
      selected={active}
      sx={{ py: 1, '&.Mui-selected': { bgcolor: ACCENT_SOFT }, '&.Mui-selected:hover': { bgcolor: ACCENT_SOFT } }}
    >
      <ListItemIcon sx={{ minWidth: 40, color: iconColor ?? (active ? ACCENT : TEXT_DEFAULT) }}>
        <Badge badgeContent={badge} max={99} invisible={!badge} sx={badgeSx}>
          <Icon sx={{ fontSize: 21 }} />
        </Badge>
      </ListItemIcon>
      <ListItemText
        primary={label}
        slotProps={{ primary: { sx: { fontSize: '0.9rem', fontWeight: active ? 600 : 500, color: active ? ACCENT : TEXT_DEFAULT } } }}
      />
    </ListItemButton>
  )
}

function GroupTitle({ children }) {
  return (
    <Typography sx={{
      px: 2, pt: 1.5, pb: 0.5, fontSize: '0.62rem', fontWeight: 700,
      letterSpacing: '0.12em', textTransform: 'uppercase', color: TEXT_MUTED,
    }}>
      {children}
    </Typography>
  )
}

export default function MobileBottomNav() {
  const navigate = useNavigate()
  const location = useLocation()
  const { user, logout } = useAuth()
  const [moreOpen, setMoreOpen] = useState(false)

  const rol = getRol(user)
  const primaryItems = getMobilePrimaryItems(rol)
  const primaryPaths = primaryItems.map(i => i.path)
  const isActive = path => isPathActive(path, location.pathname, ALL_PATHS)

  // "Más": los grupos del sidebar sin lo que ya está en la barra
  const moreGroups = getNavGroups(rol)
    .map(g => ({ ...g, items: g.items.filter(i => !primaryPaths.includes(i.path)) }))
    .filter(g => g.items.length > 0)
  const mensajeriaEnMas = puedeVerMensajeria(rol) && !primaryPaths.includes(NAV_MENSAJERIA.path)
  const verConfiguracion = puedeVerConfiguracion(rol)
  const waNoLeidos = useWhatsappNoLeidos(puedeVerMensajeria(rol))

  const activePrimary = primaryItems.find(i => isActive(i.path))?.path
  const activeValue = moreOpen ? 'more' : (activePrimary ?? (location.pathname === NAV_INICIO.path ? false : 'more'))

  function goTo(path) {
    setMoreOpen(false)
    navigate(path)
  }

  function handleLogout() {
    setMoreOpen(false)
    logout()
    navigate('/login', { replace: true })
  }

  const actionSx = {
    minWidth: 0, px: 0.5, color: TEXT_MUTED,
    '& .MuiBottomNavigationAction-label': { fontSize: '0.68rem', mt: 0.25, whiteSpace: 'nowrap' },
    '& .MuiBottomNavigationAction-label.Mui-selected': { fontSize: '0.68rem', fontWeight: 600 },
    '&.Mui-selected': { color: ACCENT },
  }

  return (
    <>
      <Paper
        elevation={0}
        sx={{
          position: 'fixed', bottom: 0, left: 0, right: 0, zIndex: 1200,
          borderTop: `1px solid ${BORDER}`,
          pb: 'env(safe-area-inset-bottom)', // barra de gestos del iPhone
        }}
      >
        <BottomNavigation
          showLabels
          value={activeValue}
          onChange={(_e, newValue) => {
            if (newValue === 'more') setMoreOpen(true)
            else goTo(newValue)
          }}
          sx={{ height: 64 }}
        >
          {primaryItems.map(({ path, label, shortLabel, Icon }) => (
            <BottomNavigationAction
              key={path} value={path} label={shortLabel ?? label} sx={actionSx}
              icon={path === NAV_MENSAJERIA.path
                ? <Badge badgeContent={waNoLeidos} max={99} invisible={!waNoLeidos} sx={badgeSx}><Icon /></Badge>
                : <Icon />}
            />
          ))}
          <BottomNavigationAction
            label="Más" value="more" sx={actionSx}
            icon={<Badge variant="dot" invisible={!(mensajeriaEnMas && waNoLeidos)} sx={badgeSx}><MoreHorizIcon /></Badge>}
          />
        </BottomNavigation>
      </Paper>

      <Drawer
        anchor="bottom"
        open={moreOpen}
        onClose={() => setMoreOpen(false)}
        slotProps={{ paper: { sx: { borderTopLeftRadius: 16, borderTopRightRadius: 16, maxHeight: '85vh' } } }}
      >
        <Box sx={{ pt: 1.5, pb: 'calc(8px + env(safe-area-inset-bottom))', overflowY: 'auto' }}>
          <Box sx={{ width: 36, height: 4, borderRadius: 2, bgcolor: BORDER, mx: 'auto', mb: 0.5 }} />

          {moreGroups.map(group => (
            <Box key={group.key}>
              <GroupTitle>{group.label}</GroupTitle>
              <List disablePadding>
                {group.items.map(item => (
                  <SheetItem key={item.path} label={item.label} Icon={item.Icon} active={isActive(item.path)} onClick={() => goTo(item.path)} />
                ))}
              </List>
            </Box>
          ))}

          {mensajeriaEnMas && (
            <List disablePadding sx={{ mt: 1 }}>
              <SheetItem label={NAV_MENSAJERIA.label} Icon={NAV_MENSAJERIA.Icon} active={isActive(NAV_MENSAJERIA.path)} badge={waNoLeidos} onClick={() => goTo(NAV_MENSAJERIA.path)} />
            </List>
          )}

          <Divider sx={{ my: 1, borderColor: BORDER }} />

          <List disablePadding>
            {verConfiguracion && (
              <SheetItem label="Configuración" Icon={SettingsIcon} active={location.pathname === CONFIG_PATH} onClick={() => goTo(CONFIG_PATH)} />
            )}
            <SheetItem
              label="Necesito ayuda"
              Icon={WhatsAppIcon}
              iconColor="#25D366"
              onClick={() => window.open(AYUDA_WHATSAPP_URL, '_blank', 'noopener,noreferrer')}
            />
            <SheetItem label="Cerrar sesión" Icon={LogoutIcon} iconColor="#F87171" onClick={handleLogout} />
          </List>

          {user?.cliente_nombre && (
            <Typography sx={{ textAlign: 'center', fontSize: '0.7rem', color: TEXT_MUTED, mt: 1 }}>
              {user.cliente_nombre}
            </Typography>
          )}
        </Box>
      </Drawer>
    </>
  )
}
