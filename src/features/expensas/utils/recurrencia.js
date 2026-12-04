// Helpers de gastos recurrentes (ver 0073: el gasto se copia en cada período que el
// usuario marca, creando los que falten).
// Recurrencia en el frontend: null = no es recurrente; [{ mes, anio }] = meses marcados
// (un array vacío = switch activado sin meses elegidos todavía).

export const MAX_MESES_RECURRENCIA = 24

const MESES_CORTOS = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic']

export function etiquetaMes(mes, anio) {
  return `${MESES_CORTOS[mes - 1]} ${anio}`
}

export function mesCorto(mes) {
  return MESES_CORTOS[mes - 1]
}

export function claveMes({ mes, anio }) {
  return `${anio}-${String(mes).padStart(2, '0')}`
}

// Meses posteriores al período que se pueden marcar: [{ key, mes, anio }]
export function mesesDisponibles(periodo) {
  if (!periodo) return []
  const base = periodo.anio * 12 + (periodo.mes - 1)
  return Array.from({ length: MAX_MESES_RECURRENCIA }, (_, i) => {
    const idx = base + i + 1
    const mes = (idx % 12) + 1
    const anio = Math.floor(idx / 12)
    return { key: claveMes({ mes, anio }), mes, anio }
  })
}

// Recurrencia del frontend → parámetro de cargar_gastos_periodo
export function recurrenciaPayload(meses) {
  return meses?.length ? { periodos: meses.map(({ mes, anio }) => ({ mes, anio })) } : null
}

// Texto del resultado de cargar_gastos_periodo para los otros meses, o null.
export function resumenRecurrencia({ gastos_otros_periodos, periodos_creados, periodos_salteados } = {}) {
  if (!gastos_otros_periodos && !periodos_salteados?.length) return null
  const partes = []
  if (gastos_otros_periodos) {
    partes.push(`Se cargaron ${gastos_otros_periodos} gasto${gastos_otros_periodos === 1 ? '' : 's'} en otros períodos.`)
  }
  if (periodos_creados?.length) {
    partes.push(`Se crearon los períodos ${periodos_creados.map(p => etiquetaMes(p.mes, p.anio)).join(', ')}.`)
  }
  if (periodos_salteados?.length) {
    partes.push(`Se saltearon los períodos cerrados ${periodos_salteados.map(p => etiquetaMes(p.mes, p.anio)).join(', ')}.`)
  }
  return partes.join(' ')
}
