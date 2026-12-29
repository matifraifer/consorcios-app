# Estructura de archivos

```
src/
  theme.js                        # Fuente Poppins, colores MUI
  main.jsx
  App.jsx                         # Rutas con React Router v6
  contexts/
    AuthContext.jsx                # Login/logout via Supabase Auth (signInWithPassword), perfil (rol/cliente_id) desde tabla usuarios
  services/
    supabase.js                   # CRUD principal (consorcios, departamentos, propietarios, expensas, reclamos, CRM, MercadoLibre) + auth
  components/
    Layout.jsx                    # Sidebar (desktop) o MobileBottomNav (< 600px) + Outlet
    Sidebar.jsx                   # Colapsable, naranja #fb3c00; grupos y visibilidad por rol desde src/shared/navigation.js
    MobileBottomNav.jsx           # Barra inferior mobile: 4 accesos por rol + "Más" (hoja inferior con los grupos del sidebar, Configuración, Ayuda, Cerrar sesión)
  navigation.js                   # Fuente única de la navegación: grupos/ítems, rol que ve cada grupo, accesos mobile por rol (MOBILE_PRIMARY_PATHS). Sección nueva → agregarla acá
    ProtectedRoute.jsx
    PropiedadFormDrawer.jsx       # Alta/edición de propiedad + carga de fotos (Supabase Storage)
    PropiedadDetalleDrawer.jsx    # Detalle de propiedad
    contactos/ContactoFormDrawer.jsx
    contratos/ContratoFormDrawer.jsx
    contratos/RegistrarPagoDialog.jsx  # Diálogo "Registrar pago" de un período (lo usan ContratoDetalleDrawer y PagosPorPeriodo)
    contratos/EstadoPagoBadge.jsx      # Badge Pagado/Pendiente/Vencido de un período
    contratos/RecibosPagoMenu.jsx      # Botón + menú de descarga de recibos (inquilino/propietario, con medio de rendición) de un período pagado
    contratos/RevertirPagoDialog.jsx   # Confirmación de "Revertir pago" (muestra los recibos que se anulan)
    consultas/ConsultaDetalleDrawer.jsx
    prospectos/                   # ProspectoFormDrawer, ContactoDrawer (detalle seguimiento), VisitaDrawer, NegociacionDrawer, CierreDrawer
    dashboard/                    # DashboardFiltros, DashboardKPIs, DeudaPorConsorcioTable, CRMSection
  pages/
    Login.jsx
    CambiarPassword.jsx           # ruta /cambiar-password — fuera de ProtectedRoute pero requiere sesión; forzada cuando mustChangePassword es true
    Registro.jsx                  # (src/features/auth/pages) ruta /registro — formulario inicial de cuentas Google sin perfil: crea cliente nuevo o acepta una invitación. Configuración → Usuarios en src/features/auth/components/UsuariosSection.jsx
    Dashboard.jsx                 # CRMSection (hero + consultas web + propiedades + seguimiento + visitas); tabla cobros oculta temporalmente
    Configuracion.jsx             # Config. general (pendiente) + Integraciones (MercadoLibre, ZonaProp) — ruta /configuracion
    Consorcios.jsx                # Drawer detalle + Drawer nuevo consorcio
    NuevoConsorcio.jsx            # (ruta legacy, la creación ahora es por drawer)
    ConsorcioDetalle.jsx            # (src/features/consorcios/pages) Solo carga datos y arma las tabs, en este orden: Expensas / Liquidaciones / Unidades funcionales. Cada tab vive en src/features/consorcios/components/{expensas,liquidaciones,unidades}/ con sus drawers/diálogos y pone sus botones en el header vía TabActions (portal). Estilos compartidos en consorcios/styles.js, PDFs en consorcios/utils/pdfConsorcio.js, Excel de unidades en consorcios/utils/excelUnidades.js. Grilla de Expensas agrupada por año (colapsable + chips de filtro)
    NuevoDepartamento.jsx
    NuevoDepartamentoGlobal.jsx
    Departamentos.jsx
    Propietarios.jsx              # Drawer nuevo + Drawer importación Excel masiva
    NuevoPropietario.jsx          # (ruta legacy)
    Reclamos.jsx
    Avisos.jsx                    # (src/features/avisos/pages) ruta /avisos — grilla de avisos a los vecinos + NuevoAvisoDrawer / AvisoDetalleDrawer (src/features/avisos/components), ver "Avisos a los vecinos" en expensas.md
    NuevoReclamo.jsx
    ReclamoDetalle.jsx
    Expensas.jsx                  # Lista de períodos
    NuevoPeriodo.jsx
    ExpensasDetalle.jsx           # Gastos + Liquidación + Pagos por depto
    Propiedades.jsx               # CRUD de propiedades + integración MercadoLibre (conectar/probar/desconectar)
    Prospectos.jsx                # "Seguimiento de contactos" — Kanban drag&drop por etapas (dnd-kit)
    Contactos.jsx                 # Base de datos de contactos
    ConsultasWeb.jsx               # Consultas entrantes desde la web pública (PropiedadPublica)
    PropiedadPublica.jsx          # Página PÚBLICA (sin auth) de UNA propiedad — ruta /p/:id, con modal de contacto
    InmobiliariaPublica.jsx       # Página PÚBLICA (sin auth) catálogo de TODAS las propiedades de un cliente — ruta /inmobiliaria/:clienteId, con filtros (operación/tipo/provincia/búsqueda); cada card navega a /p/:id
    MlCallback.jsx                # Callback OAuth de MercadoLibre — ruta /ml-callback (fuera de ProtectedRoute)
    MpCallback.jsx                 # Callback OAuth de Mercado Pago — ruta /mp-callback (fuera de ProtectedRoute)
    Contratos.jsx
    PagosPorPeriodo.jsx            # ruta /pagos-por-periodo — períodos de alquiler por mes/año con filtros y botón de pago
    WhatsApp.jsx                   # ruta /whatsapp — lista de mensajes + envío (MVP de la integración WhatsApp)
supabase/
  migrations/                    # SQL manuales, se corren a mano en el SQL Editor de Supabase
  functions/                      # Edge Functions (Deno) — deployadas con --no-verify-jwt
    ml-auth/                      # Intercambia code de OAuth por access_token/refresh_token (usa ML_CLIENT_SECRET)
    ml-test/                      # Valida el token guardado llamando a /users/me de MercadoLibre
    mp-auth/                       # Intercambia code de OAuth de Mercado Pago por tokens (usa MP_CLIENT_SECRET), upsert en mp_tokens
    mp-test/                       # Valida el token guardado llamando a /users/me de Mercado Pago
    mp-crear-preferencia/          # Pública (anon) — valida identidad por token_consulta+email+numeración, calcula el monto por período (con mora) server-side y crea la preferencia de Checkout Pro
    mp-webhook/                    # Pública — valida la firma de MP (MP_WEBHOOK_SECRET), confirma el estado real contra la API de MP y marca expensas_departamento como pagado
    enviar-link-consulta/          # Reenvía por email (Resend) el link de consulta de deuda de un departamento — usada desde ConsorcioDetalle.jsx (botón reenviar / al cargar email por primera vez)
    firma-recibo/                  # Pública (anon) — devuelve signed URL de la firma del recibo para el Portal del Vecino, validando token/cliente + DNI
    extraer-propiedad-ia/          # Autocompletar el alta de propiedad desde documentos (Claude Haiku 4.5), ver "Autocompletar propiedad con IA"
    sync-indice-icl/               # Sincroniza el ICL diario desde la API del BCRA (v4.0, variable 40) a `indices_diarios`; la llama un cron diario (pg_cron + pg_net), protegida con header `x-sync-secret` (secret SYNC_INDICES_SECRET)
    enviar-liquidacion-whatsapp/   # Envío manual, a pedido del admin, del saldo total adeudado por WhatsApp a todas las unidades con teléfono y deuda — botón en ConsorcioDetalle.jsx (tab Liquidaciones). Saldos vía RPC saldos_consorcio
    enviar-liquidacion-email/      # Envío por email (Resend) del saldo total a las unidades activas con email, al cerrar un período — exige usuario logueado del cliente dueño del consorcio. Saldos vía RPC saldos_consorcio
    cargar-gastos-ia/              # Propone gastos de un período a partir de texto/dictado y comprobantes (Claude Haiku 5.5), ver "Carga de gastos con IA y gastos recurrentes"
    publicar-aviso/                # Crea un aviso a los vecinos (RPC crear_aviso con el JWT del usuario) y lo envía por WhatsApp/email en segundo plano; también reintenta envíos fallidos. Ver "Avisos a los vecinos" en expensas.md
    aviso-adjunto/                 # Pública (anon) — signed URL de un adjunto de aviso para el Portal del Vecino, validando token/cliente + DNI con portal_avisos
whatsapp-service/                 # Proceso Node persistente (Baileys) — deployado aparte en Railway, ver sección "Integración WhatsApp"
  src/
    index.js, sessions.js, authState.js, routes.js, supabaseAdmin.js, middleware/auth.js
```

