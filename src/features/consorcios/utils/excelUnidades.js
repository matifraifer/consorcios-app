import * as XLSX from 'xlsx'

// Importación masiva Unidad / Propietario / DNI — compartida entre la pestaña
// "Unidades funcionales" de ConsorcioDetalle.jsx y la página global Propietarios.jsx.

export function descargarPlantillaUnidades(nombreHoja, nombreArchivo) {
  const ws = XLSX.utils.aoa_to_sheet([
    ['Unidad', 'Propietario', 'DNI'],
    ['1A', 'García Juan', '30123456'],
    ['2B', 'López, María', '28654321'],
    ['3C', 'Martínez Carlos', '25987654'],
  ])
  ws['!cols'] = [{ wch: 12 }, { wch: 28 }, { wch: 14 }]
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, nombreHoja)
  XLSX.writeFile(wb, nombreArchivo)
}

// Lee el archivo y devuelve [{ unidad, propietario, dni }], ignorando el encabezado
// y las filas vacías. Rechaza con un mensaje listo para mostrar.
export function leerExcelUnidades(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = (ev) => {
      let filas
      try {
        const wb = XLSX.read(ev.target.result, { type: 'array' })
        const ws = wb.Sheets[wb.SheetNames[0]]
        const rows = XLSX.utils.sheet_to_json(ws, { header: 1 })
        filas = rows
          .slice(1)
          .filter(r => r.some(Boolean))
          .map(r => ({
            unidad: String(r[0] ?? '').trim(),
            propietario: String(r[1] ?? '').trim(),
            dni: String(r[2] ?? '').trim(),
          }))
          .filter(f => f.unidad || f.propietario || f.dni)
      } catch {
        reject(new Error('No se pudo leer el archivo. Asegurate de que sea un .xlsx o .xls válido.'))
        return
      }
      if (filas.length === 0) reject(new Error('El archivo no contiene filas con datos.'))
      else resolve(filas)
    }
    reader.onerror = () => reject(new Error('No se pudo leer el archivo. Asegurate de que sea un .xlsx o .xls válido.'))
    reader.readAsArrayBuffer(file)
  })
}
