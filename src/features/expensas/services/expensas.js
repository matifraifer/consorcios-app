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
    .select('id, periodo_id, monto_total, monto_pagado, pagado, periodos_expensas!inner(id, mes, anio, estado)')
    .eq('departamento_id', departamento_id)
    .eq('periodos_expensas.estado', 'cerrado')
  if (error) throw error
  return (data ?? []).sort((a, b) =>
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

export async function registrarPago(id, { pagado, monto_pagado }) {
  const { data, error } = await supabase
    .from('expensas_departamento')
    .update({ pagado, monto_pagado: monto_pagado ?? null })
    .eq('id', id)
    .select()
    .single()
  if (error) throw error
  return data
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
