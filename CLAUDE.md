# Consorcio App — Contexto para Claude

## Stack
- React + Vite
- Material UI (MUI v5)
- React Router v6
- Supabase (base de datos principal — CRUD completo, y autenticación via Supabase Auth)

## Preferencias
- **Idioma**: español en la UI, inglés en el código
- **Comunicación**: responder siempre en español
- **UI**: Material UI en todos los componentes nuevos
- No usar emojis
- Respuestas concisas


## Documentación por tema (leer el archivo del tema ANTES de trabajar en él)
El detalle (tablas, RPC, reglas de negocio, Edge Functions) vive en `docs/claude/`:
- [estructura.md](docs/claude/estructura.md): árbol de carpetas, páginas y Edge Functions
- [expensas.md](docs/claude/expensas.md): consorcios, departamentos, períodos, gastos, liquidación, pagos (`pagos_expensas`), saldos y mora, gastos con IA/recurrentes, importación Excel de unidades, envío de liquidación por WhatsApp (Twilio)
- [contratos.md](docs/claude/contratos.md): contratos de alquiler, pagos, cargos extra, recibos, actualizaciones por índice (ICL/IPC), mora, depósito, autocompletar contrato con IA
- [crm-propiedades.md](docs/claude/crm-propiedades.md): propiedades, contactos, actividad/recordatorios, seguimientos (Kanban), consultas web, autocompletar propiedad con IA, MercadoLibre
- [integraciones.md](docs/claude/integraciones.md): Mercado Pago (Checkout Pro, webhook, tarifa de servicio), WhatsApp Baileys, tablas de tokens
- [otras-y-auth.md](docs/claude/otras-y-auth.md): `clientes_servicio`, autenticación (Supabase Auth, login por usuario, RLS, buckets de Storage)
- [migraciones.md](docs/claude/migraciones.md): estado (aplicada/pendiente) de cada migración en `supabase/migrations/`

Al cambiar algo documentado, actualizar el archivo del tema (no este). Una migración nueva → agregarla en `migraciones.md`.

## Reglas generales
- Stack de carpetas: `src/features/<dominio>/{pages,components,services,utils}`, compartido en `src/shared/`
- Migraciones SQL manuales en `supabase/migrations/` (las corre el usuario en el SQL Editor). Edge Functions (Deno) en `supabase/functions/`, deployadas con `--no-verify-jwt`
- RLS por `cliente_id` con `current_cliente_id()` en todas las tablas. Las RPC SECURITY DEFINER validan el cliente explícitamente
- Saldos y mora de expensas se calculan SOLO en la base (`_expensas_deuda_periodos`); no duplicar la cuenta en el frontend ni en Edge Functions
- Pagos de expensas solo vía RPC (`registrar_pago_expensa`/`anular_pago_expensa`/`registrar_pago_mp`); `pagado`/`monto_pagado` son derivados
- Secrets (Anthropic, Mercado Pago, Twilio, Resend) solo como secrets de Edge Functions, nunca en el frontend

## Páginas públicas (sin autenticación)
- `/p/:id` → `PropiedadPublica.jsx`: ficha pública de una propiedad individual, con modal de contacto que crea registros en `consultas_web`
- `/inmobiliaria/:clienteId` → `InmobiliariaPublica.jsx`: catálogo público con todas las propiedades disponibles de un cliente (excluye Baja/Vendida), filtros por operación/tipo/provincia/búsqueda, cards clickeables que navegan a `/p/:id`
- `/consulta/:token` → `PortalVecino.jsx` (Portal del Vecino): consulta de deuda por unidad (valida DNI del propietario/inquilino contra el `token_consulta` no adivinable, RPC `portal_expensas_token`; la RPC vieja `consultar_deuda_departamento` ya no existe), con selección de períodos adeudados y pago vía Mercado Pago (ver `docs/claude/integraciones.md`). La deuda (saldos y mora por período) viene calculada en la base en el campo `deuda` de cada unidad (ver `docs/claude/expensas.md`)
- `/ml-callback` → `MlCallback.jsx`: recibe el `code` de OAuth de MercadoLibre y llama a la Edge Function `ml-auth`
- `/mp-callback` → `MpCallback.jsx`: recibe el `code` de OAuth de Mercado Pago y llama a la Edge Function `mp-auth`


## Variables de entorno (.env) — NO commitear
```
VITE_SUPABASE_URL=
VITE_SUPABASE_ANON_KEY=
VITE_WHATSAPP_SERVICE_URL=   # URL pública del servicio Railway de whatsapp-service
VITE_GOOGLE_CLIENT_ID=       # Client ID OAuth de Google (público) para el botón "Continuar con Google"
```

## Patrones de diseño establecidos
- **Drawers laterales** (anchor="right") en lugar de navegación a páginas nuevas para: nuevo consorcio, detalle consorcio, nuevo propietario, importar propietarios
- **Color activo sidebar**: #065F46 con borde izquierdo + fondo suave
- **Chips de estado**: variant="outlined" con color semántico + fondo claro mediante sx
- **Modales (Dialog)**: para formularios de gastos, registro de pagos, confirmación de cierre de período
- Todos los formularios validan en cliente antes de llamar a Supabase
- **Carga por página (code splitting)**: todas las páginas de `App.jsx` se importan con `React.lazy` (página nueva → `const X = lazy(() => import(...))`, nunca import estático, o vuelve a entrar al bundle principal). `Suspense` con `PageLoader` en `App.jsx` (pantalla completa) y alrededor del `Outlet` de `Layout.jsx` (el sidebar queda visible). `main.jsx` escucha `vite:preloadError` y recarga una vez si una pestaña vieja pide un chunk que ya no existe después de un deploy

