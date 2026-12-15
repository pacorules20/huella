import { app, BrowserWindow, dialog } from 'electron'
import { rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { writeAtomicBytes } from './fsutil'

/** Exportar: el renderer arma el contenido; acá se elige dónde guardarlo y se escribe. */

function filtersFor(name: string): Electron.FileFilter[] {
  return name.toLowerCase().endsWith('.pdf') ? [{ name: 'PDF', extensions: ['pdf'] }] : [{ name: 'Imagen PNG', extensions: ['png'] }]
}

async function askPath(win: BrowserWindow | null, suggestedName: string): Promise<string | null> {
  // Para pruebas automáticas: exportar directo a una carpeta, sin el diálogo nativo.
  const testDir = process.env['HUELLA_EXPORT_TO']
  if (testDir) return join(testDir, suggestedName.replace(/[/\\:*?"<>|]/g, '-'))
  const opts: Electron.SaveDialogOptions = {
    title: 'Exportar',
    defaultPath: join(app.getPath('documents'), suggestedName.replace(/[/\\:*?"<>|]/g, '-')),
    filters: filtersFor(suggestedName)
  }
  const res = win ? await dialog.showSaveDialog(win, opts) : await dialog.showSaveDialog(opts)
  return res.canceled || !res.filePath ? null : res.filePath
}

export async function saveFile(win: BrowserWindow | null, bytes: Uint8Array, suggestedName: string): Promise<string | null> {
  if (!(bytes instanceof Uint8Array)) throw new Error('Contenido no válido')
  const file = await askPath(win, suggestedName)
  if (file) {
    await writeAtomicBytes(file, bytes)
  }
  return file
}

/**
 * El HTML se carga en una ventana oculta sin JavaScript ni preload y se imprime con
 * el motor de PDF de Chromium: el papel, las plantillas y la tinta quedan vectoriales.
 */
export async function savePdf(win: BrowserWindow | null, html: string, suggestedName: string): Promise<string | null> {
  if (typeof html !== 'string') throw new Error('Contenido no válido')
  const file = await askPath(win, suggestedName)
  if (!file) return null
  const tmp = join(app.getPath('temp'), `huella-export-${randomUUID()}.html`)
  const printer = new BrowserWindow({
    show: false,
    webPreferences: { javascript: false, sandbox: true, contextIsolation: true, nodeIntegration: false }
  })
  try {
    await writeFile(tmp, html, 'utf8')
    await printer.loadFile(tmp)
    const pdf = await printer.webContents.printToPDF({
      preferCSSPageSize: true,
      printBackground: true,
      margins: { top: 0, bottom: 0, left: 0, right: 0 }
    })
    await writeAtomicBytes(file, pdf)
    return file
  } finally {
    printer.destroy()
    await rm(tmp, { force: true })
  }
}
