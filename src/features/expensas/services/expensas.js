import { supabase } from '../../../shared/services/supabaseClient'
import { compareNumeracion } from '../../../shared/utils/compareNumeracion'

// ---- PERIODOS EXPENSAS ----

export async function getPeriodos(cliente_id) {
  const { data, error } = await supabase
    .from('periodos_expensas')
    .select('*, consorcios(nombre), gastos(monto)')
    .eq('cliente_id', cliente_id)
    .order('anio', { ascending: false })
    .order('mes', { ascending: false })
  if (error) throw error
  return data
}

export async function getPeriodosByConsorcio(consorcio_id) {
  const { data, error } = await supabase
    .from('periodos_expensas')
    .select('*, gastos(monto)')
    .eq('consorcio_id', consorcio_id)
    .order('anio', { ascending: false })
    .order('mes', { ascending: false })
  if (error) throw error
  return data
}

export async function getPeriodoById(id) {
  const { data, error } = await supabase
    .from('periodos_expensas')
    .select('*, consorcios(nombre)')
    .eq('id', id)
    .single()
  if (error) throw error
  return data
}

export async function createPeriodo({ consorcio_id, mes, anio, cliente_id, usuario_id, fecha_vencimiento }) {
  const { data, error } = await supabase
    .from('periodos_expensas')
    .insert([{ consorcio_id, mes, anio, estado: 'abierto', cliente_id, usuario_id, fecha_vencimiento: fecha_vencimiento || null }])
    .select()
    .single()
  if (error) throw error
  return data
}

export async function closePeriodo(id) {
  const { data, error } = await supabase
    .from('periodos_expensas')
    .update({ estado: 'cerrado' })
    .eq('id', id)
    .select()
    .single()
  if (error) throw error
  return data
}

// ---- GASTOS ----

export async function getGastosByPeriodo(periodo_id) {
  const { data, error } = await supabase
    .from('gastos')
    .select('*')
    .eq('periodo_id', periodo_id)
    .order('id', { ascending: true })
  if (error) throw error
  return data
}

export async function createGasto({ periodo_id, nombre, monto, categoria, tipo, proveedor, comprobante, departamentos_ids }) {
  const { data, error } = await supabase
    .from('gastos')
    .insert([{
      periodo_id, nombre, monto, categoria, tipo,
      proveedor: proveedor || null,
      comprobante: comprobante || null,
      departamentos_ids: departamentos_ids?.length ? departamentos_ids : null,
    }])
    .select()
    .single()
  if (error) throw error
  return data
}

export async function updateGasto(id, { nombre, monto, categoria, tipo, proveedor, comprobante, departamentos_ids }) {
  const { data, error } = await supabase
    .from('gastos')
    .update({
      nombre, monto, categoria, tipo,
      proveedor: proveedor || null,
      comprobante: comprobante || null,
      departamentos_ids: departamentos_ids?.length ? departamentos_ids : null,
    })
    .eq('id', id)
    .select()
    .single()
  if (error) throw error
  return data
}

export async function deleteGasto(id) {
  const { error } = await supabase.from('gastos').delete().eq('id', id)
  if (error) throw error
}

function gastoPayload({ nombre, monto, categoria, tipo, proveedor, comprobante, departamentos_ids }) {
  return {
    nombre, monto: Number(monto), categoria, tipo,
    proveedor: proveedor || null,
    comprobante: comprobante || null,
    departamentos_ids: departamentos_ids?.length ? departamentos_ids : null,
  }
}

// Alta en lote, con recurrencia opcional por gasto (RPC cargar_gastos_periodo, 0073).
// gastos: [{ ...gasto, recurrencia: null | [{ mes, anio }] }] — meses posteriores en los que
// también se carga. Devuelve { gastos (creados en este período), periodos_creados,
// periodos_salteados, gastos_otros_periodos }
export async function cargarGastosPeriodo(periodo_id, gastos) {
  const { data, error } = await supabase.rpc('cargar_gastos_periodo', {
    p_periodo_id: periodo_id,
    p_gastos: gastos.map(g => ({
      ...gastoPayload(g),
      recurrencia: g.recurrencia?.length ? { periodos: g.recurrencia.map(({ mes, anio }) => ({ mes, anio })) } : null,
    })),
  })
  if (error) throw error
  return data
}

// Edición; con aplicarSiguientes también actualiza los gastos del mismo grupo recurrente
// en los períodos abiertos posteriores. Devuelve { gasto, actualizados }.
export async function actualizarGasto(id, gasto, aplicarSiguientes = false) {
  const { data, error } = await supabase.rpc('actualizar_gasto', {
    p_gasto_id: id, p_datos: gastoPayload(gasto), p_aplicar_siguientes: aplicarSiguientes,
  })
  if (error) throw error
  return data
}

// Baja; con eliminarSiguientes también borra los del grupo en períodos abiertos posteriores.
export async function eliminarGasto(id, eliminarSiguientes = false) {
  const { data, error } = await supabase.rpc('eliminar_gasto', {
    p_gasto_id: id, p_eliminar_siguientes: eliminarSiguientes,
  })
  if (error) throw error
  return data
}

// Propuesta de gastos a partir de texto y/o comprobantes (Edge Function cargar-gastos-ia).
// No guarda nada: devuelve { gastos: [...], observacion } para revisar.
export async function proponerGastosIA(periodo_id, { texto, documentos }) {
  const { data, error } = await supabase.functions.invoke('cargar-gastos-ia', {
    body: { periodo_id, texto, documentos },
  })
  if (error) {
    // En respuestas 4xx/5xx el mensaje de la función viene en el body, no en error.message
    let message = error.message
    try {
      const body = await error.context?.json()
      if (body?.error) message = body.error
    } catch { /* body no JSON */ }
    throw new Error(message)
  }
  if (data?.error) throw new Error(data.error)
  return data.data
}

// ---- EXPENSAS DEPARTAMENTO ----

export async function getDepartamentosConCoeficiente(consorcio_id) {
  const { data, error } = await supabase
    .from('departamentos')
    .select('id, numeracion, coeficiente, propietario_nombre, propietario_apellido, activo, email')
    .eq('id_consorcio', consorcio_id)
  if (error) throw error
  return data.sort(compareNumeracion)
}

// "Eliminar" una unidad funcional no borra el registro (queda como dato
// histórico de expensas/reclamos) — solo la inactiva. false = inactiva
// (se oculta de la grilla y del selector de gastos), true = reactivarla.
export async function setDepartamentoActivo(id, activo) {
  const { data, error } = await supabase
    .from('departamentos')
    .update({ activo })
    .eq('id', id)
    .select()
    .single()
  if (error) throw error
  return data
}

// Expensas impagas (períodos cerrados) de todos los consorcios del cliente, con
// saldo e interés calculados en la base (RPC deuda_expensas_cliente, 0068).
// La RPC devuelve un único jsonb: no queda sujeta al límite de 1000 filas de la API.
export async function getDashboardDeuda() {
  const { data, error } = await supabase.rpc('deuda_expensas_cliente')
  if (error) throw error
  return {
    items: (data ?? []).map(i => ({
      ...i,
      saldo: Number(i.saldo),
      interes: Number(i.interes),
      monto_pagado: i.monto_pagado != null ? Number(i.monto_pagado) : null,
    })),
  }
}

// Total de unidades funcionales activas del cliente (todas las unidades de
// todos sus consorcios, sin importar si tienen o no deuda) — usada junto a
// getDashboardDeuda para armar el resumen "con deuda / sin deuda" del home.
export async function getTotalDepartamentosActivos(cliente_id) {
  const { data: consorcios, error: consError } = await supabase
    .from('consorcios')
    .select('id')
    .eq('cliente_id', cliente_id)
  if (consError) throw consError

  const ids = consorcios.map((c) => c.id)
  if (ids.length === 0) return 0

  const { data, error } = await supabase
    .from('departamentos')
    .select('id, activo')
    .in('id_consorcio', ids)
  if (error) throw error
  return data.filter(d => d.activo !== false).length
}

// Consorcios del cliente con su cantidad de unidades activas — para el home del
// rol consorcio (deuda desglosada por consorcio).
export async function getConsorciosConUnidadesActivas(cliente_id) {
  const { data, error } = await supabase
    .from('consorcios')
    .select('id, nombre, departamentos(activo)')
    .eq('cliente_id', cliente_id)
    .order('nombre')
  if (error) throw error
  return (data ?? []).map(c => ({
    id: c.id,
    nombre: c.nombre,
    unidadesActivas: (c.departamentos ?? []).filter(d => d.activo !== false).length,
  }))
}

// Saldos de cada unidad del consorcio (activas e inactivas), calculados en la base
// con la misma fórmula que el Portal del Vecino (RPC saldos_consorcio, 0068).
// Una fila por unidad: no hay riesgo de cortar datos por el límite de filas.
export async function getSaldosConsorcio(consorcio_id) {
  const { data, error } = await supabase.rpc('saldos_consorcio', { p_consorcio_id: consorcio_id })
  if (error) throw error
  return (data ?? [])
    .map(r => ({
      departamento_id: r.departamento_id,
      numeracion: r.numeracion,
      propietario: r.propietario,
      inquilino: r.inquilino,
      activo: r.activo,
      token_consulta: r.token_consulta,
      email: r.email,
      telefono: r.telefono,
      saldoUltimo: Number(r.saldo_ultimo),
      saldoMora: Number(r.saldo_mora),
      interesMora: Number(r.interes_mora),
      saldoTotal: Number(r.saldo_total),
      ultimoPago: r.ultimo_pago != null ? Number(r.ultimo_pago) : null,
    }))
    .sort(compareNumeracion)
}

// Liquidaciones guardadas de UNA unidad en períodos cerrados (más reciente primero),
// para el diálogo de pagos.
export async function getExpensasCerradasDepartamento(departamento_id) {
  const { data, error } = await supabase
    .from('expensas_departamento')
    .select('id, periodo_id, monto_total, monto_pagado, pagado, periodos_expensas!inner(id, mes, anio, estado), pagos_expensas(id, fecha, monto, interes, medio, observaciones, anulado_at, motivo_anulacion, created_at)')
    .eq('departamento_id', departamento_id)
    .eq('periodos_expensas.estado', 'cerrado')
  if (error) throw error
  return (data ?? [])
    .map(e => ({
      ...e,
      pagos_expensas: (e.pagos_expensas ?? []).sort((a, b) => (b.fecha || '').localeCompare(a.fecha || '') || b.id - a.id),
    }))
    .sort((a, b) =>
      b.periodos_expensas.anio - a.periodos_expensas.anio || b.periodos_expensas.mes - a.periodos_expensas.mes
    )
}

export async function getExpensasDepartamento(periodo_id) {
  const { data, error } = await supabase
    .from('expensas_departamento')
    .select('id, departamento_id, pagado, monto_pagado')
    .eq('periodo_id', Number(periodo_id))
  if (error) throw error
  return data
}

// ---- PAGOS DE EXPENSAS (0072) ----
// pagado / monto_pagado de expensas_departamento los calcula la base a partir de
// pagos_expensas; no se pueden editar directo.

// monto = capital que baja la deuda de la expensa; interes = mora cobrada (aparte).
export async function registrarPagoExpensa(expensaId, { monto, interes = 0, medio = 'efectivo', fecha = null, observaciones = null }) {
  const { data, error } = await supabase.rpc('registrar_pago_expensa', {
    p_expensa_id: expensaId,
    p_monto: Number(monto),
    p_interes: Number(interes || 0),
    p_medio: medio,
    p_fecha: fecha || null,
    p_observaciones: observaciones || null,
  })
  if (error) throw error
  return data
}

export async function anularPagoExpensa(pagoId, motivo = null) {
  const { error } = await supabase.rpc('anular_pago_expensa', { p_pago_id: pagoId, p_motivo: motivo })
  if (error) throw error
}

// Saldo e interés a hoy de cada período impago de una unidad (misma fórmula que Liquidaciones).
export async function getDeudaDepartamento(departamentoId) {
  const { data, error } = await supabase.rpc('deuda_departamento', { p_departamento_id: departamentoId })
  if (error) throw error
  return Object.fromEntries((data ?? []).map(d => [Number(d.periodo_id), {
    saldo: Number(d.saldo), interes: Number(d.interes), meses: d.meses_atraso,
  }]))
}

// Calcula y guarda la liquidación del período en la base, en una sola transacción
// (RPC guardar_liquidacion_periodo, 0070): reparte los gastos con la misma regla que
// calcLiquidacion.js, redondea a centavos sin perder plata, actualiza las filas
// existentes sin tocar pagado/monto_pagado y, con cerrar = true, cierra el período.
// calcLiquidacion.js queda solo para la vista previa en pantalla.
export async function guardarLiquidacionPeriodo(periodo_id, { cerrar = false } = {}) {
  const { error } = await supabase.rpc('guardar_liquidacion_periodo', {
    p_periodo_id: Number(periodo_id),
    p_cerrar: cerrar,
  })
  if (error) throw error
}
