import { useEffect, useState, useMemo } from 'react'
import { Alert, Box, CircularProgress, Divider, Typography } from '@mui/material'
import { useAuth } from '../../auth/AuthContext.jsx'
import { getIndicesActualizacion, getPagosContratoCliente } from '../../contratos/services/contratos'
import { getCRMDashboardData } from '../../crm/services/crm'
import { getDashboardDeuda, getTotalDepartamentosActivos } from '../../expensas/services/expensas'
import { computeMontoActualizado, estaVencido } from '../../contratos/utils/actualizacionContrato.js'
import DashboardFiltros from '../components/DashboardFiltros.jsx'
import DashboardKPIs from '../components/DashboardKPIs.jsx'
import DeudaPorConsorcioTable from '../components/DeudaPorConsorcioTable.jsx'
import CRMSection from '../components/CRMSection.jsx'
import ConsorcioHome from '../components/ConsorcioHome.jsx'

export default function Dashboard() {
  const { clienteId, user } = useAuth()
  // Rol consorcio: home propio (expensas por cobrar por consorcio + períodos abiertos)
  const isConsorcio = user?.rol?.toLowerCase() === 'consorcio'

  const [allItems, setAllItems] = useState([])
  const [totalDeptosActivos, setTotalDeptosActivos] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)

  const [crmData, setCrmData] = useState({ prospectos: [], etapas: [], visitas: [] })
  const [pagosAlquileres, setPagosAlquileres] = useState([])
  const [indices, setIndices] = useState([])

  // Filtros
  const [filtroConsorcio, setFiltroConsorcio] = useState('')
  const [filtroPeriodo, setFiltroPeriodo] = useState('')
  const [filtroEstado, setFiltroEstado] = useState('')

  useEffect(() => {
    Promise.all([
      getDashboardDeuda(),
      getCRMDashboardData(clienteId),
      getTotalDepartamentosActivos(clienteId),
      getPagosContratoCliente(clienteId),
      getIndicesActualizacion(),
    ])
      .then(([{ items }, crm, totalDeptos, pagos, idx]) => {
        setAllItems(items)
        setCrmData(crm)
        setTotalDeptosActivos(totalDeptos)
        setPagosAlquileres(pagos)
        setIndices(idx)
      })
      .catch(err => setError(err.message))
      .finally(() => setLoading(false))
  }, [clienteId])

  // Opciones únicas de consorcio
  const consorcioOptions = useMemo(() => {
    const seen = new Map()
    allItems.forEach(item => {
      const id = item.periodo?.consorcio_id
      const nombre = item.periodo?.consorcios?.nombre
      if (id && !seen.has(id)) seen.set(id, nombre)
    })
    return Array.from(seen.entries()).map(([id, nombre]) => ({ id, nombre }))
  }, [allItems])

  // Opciones únicas de período (ordenadas desc)
  const periodoOptions = useMemo(() => {
    const seen = new Set()
    const result = []
    allItems.forEach(item => {
      const key = `${item.periodo?.mes}-${item.periodo?.anio}`
      if (!seen.has(key)) {
        seen.add(key)
        result.push({ key, mes: item.periodo?.mes, anio: item.periodo?.anio })
      }
    })
    return result.sort((a, b) => b.anio - a.anio || b.mes - a.mes)
  }, [allItems])

  // Últimos 3 períodos (default cuando no hay filtro de período activo)
  const last3PeriodKeys = useMemo(
    () => periodoOptions.slice(0, 3).map(p => p.key),
    [periodoOptions]
  )

  // Items filtrados
  const filteredItems = useMemo(() => {
    return allItems.filter(item => {
      const key = `${item.periodo?.mes}-${item.periodo?.anio}`
      const consorcioId = item.periodo?.consorcio_id
      const montoPagado = Number(item.monto_pagado ?? 0)
      const estado = montoPagado > 0 ? 'parcial' : 'pendiente'

      const matchPeriodo = filtroPeriodo ? key === filtroPeriodo : last3PeriodKeys.includes(key)
      const matchConsorcio = !filtroConsorcio || consorcioId === filtroConsorcio
      const matchEstado = !filtroEstado || estado === filtroEstado

      return matchPeriodo && matchConsorcio && matchEstado
    })
  }, [allItems, filtroPeriodo, filtroConsorcio, filtroEstado, last3PeriodKeys])

  // Resumen de deuda para el home — no depende de los filtros del dashboard
  // de cobranzas (oculto), considera todos los períodos cerrados impagos.
  const resumenDeuda = useMemo(() => {
    const activeItems = allItems.filter(i => i.departamentos?.activo !== false)
    const deudoresIds = new Set(activeItems.map(i => i.departamento_id))
    const montoTotal = activeItems.reduce((s, i) => s + i.saldo + (i.interes || 0), 0) // capital + interés de mora, igual que Liquidaciones
    const deptosConDeuda = deudoresIds.size
    return {
      montoTotal,
      deptosConDeuda,
      deptosSinDeuda: Math.max(0, totalDeptosActivos - deptosConDeuda),
      totalDeptos: totalDeptosActivos,
    }
  }, [allItems, totalDeptosActivos])

  // Deuda total por período (últimos 6, orden cronológico) — para el
  // gráfico de barras del home.
  const deudaPorPeriodo = useMemo(() => {
    const activeItems = allItems.filter(i => i.departamentos?.activo !== false)
    const map = new Map()
    activeItems.forEach(item => {
      const { mes, anio } = item.periodo ?? {}
      if (!mes || !anio) return
      const key = `${anio}-${mes}`
      if (!map.has(key)) map.set(key, { key, mes, anio, monto: 0 })
      map.get(key).monto += item.saldo + (item.interes || 0)
    })
    return Array.from(map.values())
      .sort((a, b) => a.anio - b.anio || a.mes - b.mes)
      .slice(-6)
  }, [allItems])

  // KPIs de alquileres (pagos_contrato pendientes, con el monto ya actualizado por IPC/ICL)
  const alquileresKpis = useMemo(() => {
    const hoy = new Date()
    const mesActual = hoy.getMonth() + 1
    const anioActual = hoy.getFullYear()

    const porContrato = new Map()
    pagosAlquileres.forEach(p => {
      if (!porContrato.has(p.contrato_id)) porContrato.set(p.contrato_id, [])
      porContrato.get(p.contrato_id).push(p)
    })

    let vencidoTotal = 0
    let corrienteTotal = 0
    let corrienteCount = 0

    porContrato.forEach(pagosContrato => {
      const { tipo_actualizacion, plazo_actualizacion, dia_vencimiento } = pagosContrato[0].contratos
      pagosContrato.forEach(pago => {
        if (pago.estado !== 'pendiente') return
        // Vencido: pasó el día de vencimiento de su mes. Corriente: del mes actual, todavía en término.
        const [anio, mes] = pago.periodo_inicio.split('-').map(Number)
        const vencido = estaVencido(pago, dia_vencimiento, hoy)
        const esCorriente = !vencido && anio === anioActual && mes === mesActual
        if (!vencido && !esCorriente) return

        const monto = computeMontoActualizado(pago, pagosContrato, indices, tipo_actualizacion, plazo_actualizacion)
        if (vencido) {
          vencidoTotal += monto
        } else {
          corrienteTotal += monto
          corrienteCount += 1
        }
      })
    })

    return { vencidoTotal, corrienteTotal, corrienteCount }
  }, [pagosAlquileres, indices])

  // KPIs calculados desde filteredItems
  const kpis = useMemo(() => {
    const totalAdeudado = filteredItems.reduce((s, i) => s + i.saldo, 0)
    const deptosMorosos = new Set(filteredItems.map(i => i.departamento_id)).size
    const consorciosMorosos = new Set(filteredItems.map(i => i.periodo?.consorcio_id)).size

    let periodoMasAtrasado = null
    filteredItems.forEach(item => {
      const { mes, anio } = item.periodo ?? {}
      if (
        !periodoMasAtrasado ||
        anio < periodoMasAtrasado.anio ||
        (anio === periodoMasAtrasado.anio && mes < periodoMasAtrasado.mes)
      ) {
        periodoMasAtrasado = { mes, anio }
      }
    })

    return { totalAdeudado, deptosMorosos, consorciosMorosos, periodoMasAtrasado }
  }, [filteredItems])

  // Tabla agrupada por consorcio + período
  const deudaPorConsorcio = useMemo(() => {
    const map = new Map()
    filteredItems.forEach(item => {
      const key = `${item.periodo?.consorcio_id}-${item.periodo_id}`
      if (!map.has(key)) {
        map.set(key, {
          key,
          periodo_id: item.periodo_id,
          consorcio_id: item.periodo?.consorcio_id,
          nombre: item.periodo?.consorcios?.nombre,
          mes: item.periodo?.mes,
          anio: item.periodo?.anio,
          totalAdeudado: 0,
          _deptos: new Set(),
        })
      }
      const entry = map.get(key)
      entry.totalAdeudado += item.saldo
      entry._deptos.add(item.departamento_id)
    })

    return Array.from(map.values())
      .map(e => ({ ...e, deptosMorosos: e._deptos.size }))
      .sort((a, b) => b.anio - a.anio || b.mes - a.mes || b.totalAdeudado - a.totalAdeudado)
  }, [filteredItems])

  if (loading) return <Box display="flex" justifyContent="center" mt={4}><CircularProgress /></Box>
  if (error) return <Alert severity="error">{error}</Alert>

  if (isConsorcio) {
    return <ConsorcioHome items={allItems} resumenDeuda={resumenDeuda} deudaPorPeriodo={deudaPorPeriodo} />
  }

  return (
    <Box sx={{ pb: 6 }}>
      {/* Dashboard de cobranzas — oculto temporalmente */}
      {/* <Box mb={4}>
        <Typography
          sx={{
            fontSize: '0.65rem',
            fontWeight: 700,
            letterSpacing: '0.15em',
            textTransform: 'uppercase',
            color: '#065F46',
            mb: 0.5,
          }}
        >
          Resumen ejecutivo
        </Typography>
        <Typography
          sx={{
            fontSize: '1.6rem',
            fontWeight: 800,
            color: '#0F172A',
            letterSpacing: '-0.02em',
            lineHeight: 1.2,
          }}
        >
          Dashboard de cobranzas
        </Typography>
      </Box>

      <DashboardFiltros
        consorcioOptions={consorcioOptions}
        periodoOptions={periodoOptions}
        filtroConsorcio={filtroConsorcio}
        filtroPeriodo={filtroPeriodo}
        filtroEstado={filtroEstado}
        onChangeConsorcio={setFiltroConsorcio}
        onChangePeriodo={setFiltroPeriodo}
        onChangeEstado={setFiltroEstado}
      />

      <DashboardKPIs kpis={kpis} />

      <DeudaPorConsorcioTable rows={deudaPorConsorcio} />

      <Divider sx={{ my: 6, borderColor: '#F3F4F6' }} /> */}

      <CRMSection
        prospectos={crmData.prospectos}
        etapas={crmData.etapas}
        visitas={crmData.visitas}
        consultasPendientes={crmData.consultasPendientes}
        propiedadesData={crmData.propiedadesData}
        sinAsignar={crmData.sinAsignar}
        resumenDeuda={resumenDeuda}
        deudaPorPeriodo={deudaPorPeriodo}
        alquileresKpis={alquileresKpis}
      />
    </Box>
  )
}
