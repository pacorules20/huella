import { BrowserWindow, dialog, ipcMain } from 'electron'
import * as vault from './vault'
import { recentVaults, rememberVault } from './settings'
import { photos, stickers } from './stickers'
import * as exporter from './exporter'
import * as templates from './templates'

/** Registra los handlers IPC. Los nombres coinciden con los del preload. */
export function registerIpc(getWindow: () => BrowserWindow | null): void {
  const handle = <A extends unknown[], R>(channel: string, fn: (...args: A) => R | Promise<R>) =>
    ipcMain.handle(channel, (_e, ...args) => fn(...(args as A)))

  handle('vault:recent', recentVaults)
  handle('vault:pick', async () => {
    const win = getWindow()
    const opts: Electron.OpenDialogOptions = {
      title: 'Elegí o creá la carpeta del vault',
      buttonLabel: 'Usar como vault',
      properties: ['openDirectory', 'createDirectory']
    }
    const res = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts)
    return res.canceled ? null : res.filePaths[0]
  })
  handle('vault:open', async (root: string) => {
    const info = await vault.openVault(root, () => getWindow()?.webContents.send('vault:treeChanged'))
    await rememberVault(info.root)
    return info
  })
  handle('vault:close', vault.closeVault)
  handle('vault:tree', vault.readTree)

  handle('entries:createFolder', vault.createFolder)
  handle('entries:createNotebook', vault.createNotebook)
  handle('entries:rename', vault.renameEntry)
  handle('entries:move', vault.moveEntry)
  handle('entries:trash', vault.trashEntry)

  handle('notebook:load', vault.loadNotebook)
  handle('notebook:save', vault.saveNotebook)
  handle('notebook:loadPage', vault.loadPage)
  handle('notebook:savePage', vault.savePage)
  handle('notebook:deletePage', vault.deletePage)

  const pickImages = async (title: string, multi: boolean) => {
    const win = getWindow()
    const opts: Electron.OpenDialogOptions = {
      title,
      buttonLabel: 'Agregar',
      properties: multi ? ['openFile', 'multiSelections'] : ['openFile'],
      filters: [{ name: 'Imágenes', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif'] }]
    }
    const res = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts)
    return res.canceled ? [] : res.filePaths
  }

  handle('stickers:list', stickers.list)
  handle('stickers:read', stickers.read)
  handle('stickers:save', stickers.save)
  handle('stickers:importFiles', async () => stickers.importFiles(await pickImages('Agregar stickers', true)))

  handle('photos:read', photos.read)
  handle('photos:save', photos.save)
  handle('photos:importFile', async () => (await photos.importFiles(await pickImages('Insertar foto', false)))[0] ?? null)

  handle('templates:list', templates.listTemplates)
  handle('templates:save', templates.saveTemplate)
  handle('templates:remove', templates.removeTemplate)

  handle('export:saveFile', (bytes: Uint8Array, name: string) => exporter.saveFile(getWindow(), bytes, name))
  handle('export:savePdf', (html: string, name: string) => exporter.savePdf(getWindow(), html, name))
}
