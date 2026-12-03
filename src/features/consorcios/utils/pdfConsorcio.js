import jsPDF from 'jspdf'
import autoTable from 'jspdf-autotable'
import { MESES_LABEL, fmt } from '../styles'

const HEAD_STYLES = { fillColor: [6, 95, 70], textColor: 255, fontStyle: 'bold', fontSize: 9 }
const BODY_STYLES = { fontSize: 9, textColor: [55, 65, 81] }

function encabezado(doc, nombreConsorcio, titulo, fechaLabel) {
  doc.setFontSize(16)
  doc.setTextColor(6, 95, 70)
  doc.text(nombreConsorcio ?? '', 14, 18)
  doc.setFontSize(11)
  doc.setTextColor(55, 65, 81)
  doc.text(titulo, 14, 26)
  doc.setFontSize(9)
  doc.setTextColor(107, 114, 128)
  doc.text(`${fechaLabel}: ${new Date().toLocaleDateString('es-AR')}`, 14, 33)
}

function pie(doc) {
  const pageWidth = doc.internal.pageSize.width
  const pageHeight = doc.internal.pageSize.height
  const pageCount = doc.internal.getNumberOfPages()
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i)
    doc.setFontSize(8)
    doc.setTextColor(156, 163, 175)
    doc.text('Documento generado por el sistema de administración', 14, pageHeight - 10)
    doc.text(`Página ${i} de ${pageCount}`, pageWidth - 40, pageHeight - 10)
  }
}

function totalGastos(gastos) {
  return (gastos || []).reduce((s, g) => s + Number(g.monto), 0)
}

// liquidaciones: filas de getSaldosConsorcio (incluyen ultimoPago, calculado en la base)
export function generarPdfLiquidaciones({ nombreConsorcio, liquidaciones }) {
  const doc = new jsPDF({ orientation: 'landscape' })
  encabezado(doc, nombreConsorcio, 'Liquidación de expensas', 'Liquidación al')

  autoTable(doc, {
    startY: 40,
    head: [['Unidad', 'Propietario', 'Inquilino', 'Saldo último período', 'Último pago', 'Saldo en mora', 'Interés mora', 'Saldo total']],
    body: liquidaciones.map(l => [
      l.numeracion,
      l.propietario || '-',
      l.inquilino || '-',
      l.saldoUltimo > 0 ? fmt(l.saldoUltimo) : '-',
      l.ultimoPago != null ? fmt(l.ultimoPago) : '-',
      l.saldoMora > 0 ? fmt(l.saldoMora) : '-',
      l.interesMora > 0 ? fmt(l.interesMora) : '-',
      fmt(l.saldoTotal),
    ]),
    headStyles: HEAD_STYLES,
    bodyStyles: BODY_STYLES,
    alternateRowStyles: { fillColor: [236, 253, 245] },
    columnStyles: {
      3: { halign: 'right' }, 4: { halign: 'right' }, 5: { halign: 'right' },
      6: { halign: 'right' }, 7: { halign: 'right', fontStyle: 'bold' },
    },
  })

  pie(doc)
  doc.save(`liquidaciones-${nombreConsorcio ?? 'consorcio'}-${new Date().toISOString().slice(0, 10)}.pdf`)
}

export function generarPdfGastos({ nombreConsorcio, periodo, gastos }) {
  const ordinarios = gastos.filter(g => g.tipo === 'ordinario')
  const extraordinarios = gastos.filter(g => g.tipo !== 'ordinario')
  const totalOrd = totalGastos(ordinarios)
  const totalExt = totalGastos(extraordinarios)

  const doc = new jsPDF()
  encabezado(doc, nombreConsorcio, `Detalle de gastos — ${MESES_LABEL[periodo.mes - 1]} ${periodo.anio}`, 'Fecha de emisión')

  const tableCols = ['Descripción', 'Categoría', 'Proveedor', 'Comprobante', 'Monto']
  const toRow = g => [g.nombre, g.categoria || '-', g.proveedor || '-', g.comprobante || '-', fmt(g.monto)]
  const seccion = (titulo, y, filas, vacio, totalLabel, total) => {
    doc.setFontSize(11)
    doc.setTextColor(6, 95, 70)
    doc.text(titulo, 14, y)
    autoTable(doc, {
      startY: y + 4,
      head: [tableCols],
      body: filas.length ? filas.map(toRow) : [[vacio, '', '', '', '']],
      foot: [[totalLabel, '', '', '', fmt(total)]],
      headStyles: HEAD_STYLES,
      bodyStyles: BODY_STYLES,
      footStyles: { fillColor: [236, 253, 245], textColor: [6, 95, 70], fontStyle: 'bold', fontSize: 9 },
      alternateRowStyles: { fillColor: [249, 250, 251] },
      columnStyles: { 4: { halign: 'right' } },
    })
  }

  seccion('Gastos ordinarios', 42, ordinarios, 'Sin gastos ordinarios en este período', 'Total ordinario', totalOrd)
  seccion('Gastos extraordinarios', doc.lastAutoTable.finalY + 12, extraordinarios, 'Sin gastos extraordinarios en este período', 'Total extraordinario', totalExt)

  doc.setFontSize(11)
  doc.setTextColor(17, 24, 39)
  doc.text(`Total general: ${fmt(totalOrd + totalExt)}`, 14, doc.lastAutoTable.finalY + 10)

  pie(doc)
  doc.save(`gastos-${nombreConsorcio ?? 'consorcio'}-${periodo.mes}-${periodo.anio}.pdf`)
}
