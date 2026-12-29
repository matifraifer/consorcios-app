// Fuente única de la navegación del panel: la usan Sidebar (desktop) y
// MobileBottomNav (mobile). Una sección nueva se agrega acá y aparece en los dos.
// Los íconos van como componentes (no elementos) para que cada uno elija el tamaño.
import HomeIcon from '@mui/icons-material/Home'
import ApartmentIcon from '@mui/icons-material/Apartment'
import OtherHousesIcon from '@mui/icons-material/OtherHouses'
import GroupIcon from '@mui/icons-material/Group'
import ReportProblemIcon from '@mui/icons-material/ReportProblem'
import CampaignIcon from '@mui/icons-material/Campaign'
import DescriptionIcon from '@mui/icons-material/Description'
import PermContactCalendarIcon from '@mui/icons-material/PermContactCalendar'
import LanguageIcon from '@mui/icons-material/Language'
import TravelExploreIcon from '@mui/icons-material/TravelExplore'
import WhatsAppIcon from '@mui/icons-material/WhatsApp'
import ConstructionIcon from '@mui/icons-material/Construction'
import TimelineIcon from '@mui/icons-material/Timeline'
import ShowChartIcon from '@mui/icons-material/ShowChart'
import PaidIcon from '@mui/icons-material/Paid'
import EventNoteIcon from '@mui/icons-material/EventNote'

// Gestión de proyectos: oculta para todos los roles (las rutas siguen
// existiendo). Poner en true para volver a mostrarla (no para inmo/operador).
const SHOW_PROYECTOS = false

export const AYUDA_WHATSAPP_URL = 'https://wa.me/+5492644159466'

export const NAV_INICIO = { label: 'Inicio', path: '/dashboard', Icon: HomeIcon }

export const NAV_MENSAJERIA = { label: 'Mensajería', path: '/whatsapp', Icon: WhatsAppIcon }

// visible(rol): rol en minúsculas ('admin' | 'inmo' | 'operador' | 'consorcio').
export const NAV_GROUPS = [
  {
    key: 'consorcios',
    label: 'Gestión de consorcios',
    visible: rol => rol !== 'inmo',
    items: [
      { label: 'Consorcios activos', shortLabel: 'Consorcios', path: '/consorcios', Icon: ApartmentIcon },
      { label: 'Avisos', path: '/avisos', Icon: CampaignIcon },
      { label: 'Reclamos', path: '/reclamos', Icon: ReportProblemIcon },
    ],
  },
  {
    key: 'comercial',
    label: 'Gestión comercial',
    visible: rol => rol !== 'consorcio',
    items: [
      { label: 'Consultas Web', shortLabel: 'Consultas', path: '/consultas-web', Icon: LanguageIcon },
      { label: 'Seguimiento de contactos', path: '/prospectos', Icon: GroupIcon },
    ],
  },
  {
    key: 'baseDatos',
    label: 'Base de datos',
    visible: rol => rol !== 'consorcio',
    items: [
      { label: 'Propiedades', path: '/propiedades', Icon: OtherHousesIcon },
      { label: 'Propiedades externas', path: '/propiedades-comunidad', Icon: TravelExploreIcon },
      { label: 'Contactos', path: '/contactos', Icon: PermContactCalendarIcon },
    ],
  },
  {
    key: 'alquileres',
    label: 'Gestión de alquileres',
    visible: rol => rol !== 'consorcio' && rol !== 'operador',
    items: [
      { label: 'Contratos', path: '/contratos', Icon: DescriptionIcon },
      { label: 'Pagos por período', shortLabel: 'Pagos', path: '/pagos-por-periodo', Icon: EventNoteIcon },
      { label: 'Índices', path: '/indices', Icon: ShowChartIcon },
    ],
  },
  {
    key: 'proyectos',
    label: 'Gestión de proyectos',
    visible: rol => SHOW_PROYECTOS && rol !== 'consorcio' && rol !== 'inmo' && rol !== 'operador',
    items: [
      { label: 'Proyectos', path: '/proyectos', Icon: ConstructionIcon },
      { label: 'Diagrama de Gantt', path: '/proyectos/gantt', Icon: TimelineIcon },
      { label: 'Costos del proyecto', path: '/proyectos/costos', Icon: PaidIcon },
    ],
  },
]

export function getRol(user) {
  return user?.rol?.toLowerCase() ?? ''
}

export function getNavGroups(rol) {
  return NAV_GROUPS.filter(g => g.visible(rol))
}

export function puedeVerMensajeria(rol) {
  return rol !== 'consorcio'
}

export function puedeVerConfiguracion(rol) {
  return rol === 'admin' || rol === 'inmo' || rol === 'consorcio'
}

// Accesos directos de la barra inferior mobile (4 + "Más"), por rol.
const MOBILE_PRIMARY_PATHS = {
  consorcio: ['/dashboard', '/consorcios', '/avisos', '/reclamos'],
  inmo: ['/dashboard', '/consultas-web', '/propiedades', '/whatsapp'],
  operador: ['/dashboard', '/consultas-web', '/contactos', '/whatsapp'],
  admin: ['/dashboard', '/consorcios', '/propiedades', '/whatsapp'],
}

export function getMobilePrimaryItems(rol) {
  const todos = [NAV_INICIO, NAV_MENSAJERIA, ...NAV_GROUPS.flatMap(g => g.items)]
  const paths = MOBILE_PRIMARY_PATHS[rol] ?? MOBILE_PRIMARY_PATHS.admin
  return paths.map(p => todos.find(i => i.path === p)).filter(Boolean)
}

// Un ítem está activo en su ruta y en las de detalle que cuelgan de ella
// (ej. /consorcios/123), salvo que otro ítem tenga una ruta más específica.
export function isPathActive(itemPath, pathname, todosLosPaths = []) {
  if (pathname === itemPath) return true
  if (!pathname.startsWith(itemPath + '/')) return false
  return !todosLosPaths.some(p => p !== itemPath && p.startsWith(itemPath + '/') && (pathname === p || pathname.startsWith(p + '/')))
}
