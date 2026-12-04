// Selección de período por mes y año en "Nuevo gasto" (GastosPeriodoDrawer).
// Si el mes elegido no tiene período, se usa un período "virtual" (id null, nuevo: true)
// que se crea recién al guardar el primer gasto.

export function buscarPeriodo(periodos, consorcio_id, mes, anio) {
  return periodos.find(p => p.consorcio_id === consorcio_id && p.mes === mes && p.anio === anio) ?? null
}

export function periodoOVirtual(periodos, consorcio_id, mes, anio) {
  return buscarPeriodo(periodos, consorcio_id, mes, anio)
    ?? { id: null, nuevo: true, consorcio_id, mes, anio, estado: 'abierto', fecha_vencimiento: null, gastos: [] }
}

// Vencimiento sugerido para un período nuevo: el del último período del consorcio con
// vencimiento, corrido la misma cantidad de meses (si vencía el 10, vence el 10).
// 'AAAA-MM-DD' o '' si no hay referencia.
export function vencimientoSugerido(periodos, consorcio_id, mes, anio) {
  const ref = periodos
    .filter(p => p.consorcio_id === consorcio_id && p.fecha_vencimiento)
    .sort((a, b) => b.anio - a.anio || b.mes - a.mes)[0]
  if (!ref) return ''
  const [y, m, d] = String(ref.fecha_vencimiento).slice(0, 10).split('-').map(Number)
  const delta = (anio * 12 + mes) - (ref.anio * 12 + ref.mes)
  const idx = y * 12 + (m - 1) + delta
  const ny = Math.floor(idx / 12)
  const nm = (idx % 12) + 1
  const ultimoDia = new Date(ny, nm, 0).getDate()
  const nd = Math.min(d, ultimoDia)
  return `${ny}-${String(nm).padStart(2, '0')}-${String(nd).padStart(2, '0')}`
}
