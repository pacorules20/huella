import { contextBridge, ipcRenderer } from 'electron'
import type { HuellaApi } from '@shared/types'

const call =
  (channel: string) =>
  (...args: unknown[]) =>
    ipcRenderer.invoke(channel, ...args)

const api: HuellaApi = {
  vault: {
    recent: call('vault:recent'),
    pick: call('vault:pick'),
    open: call('vault:open'),
    close: call('vault:close'),
    tree: call('vault:tree'),
    onTreeChanged: (cb) => {
      const listener = () => cb()
      ipcRenderer.on('vault:treeChanged', listener)
      return () => ipcRenderer.removeListener('vault:treeChanged', listener)
    }
  },
  entries: {
    createFolder: call('entries:createFolder'),
    createNotebook: call('entries:createNotebook'),
    rename: call('entries:rename'),
    move: call('entries:move'),
    trash: call('entries:trash')
  },
  notebook: {
    load: call('notebook:load'),
    save: call('notebook:save'),
    loadPage: call('notebook:loadPage'),
    savePage: call('notebook:savePage'),
    deletePage: call('notebook:deletePage')
  },
  stickers: {
    list: call('stickers:list'),
    read: call('stickers:read'),
    save: call('stickers:save'),
    importFiles: call('stickers:importFiles')
  },
  photos: {
    read: call('photos:read'),
    save: call('photos:save'),
    importFile: call('photos:importFile')
  },
  templates: {
    list: call('templates:list'),
    save: call('templates:save'),
    remove: call('templates:remove')
  },
  exporter: {
    saveFile: call('export:saveFile'),
    savePdf: call('export:savePdf')
  }
} as HuellaApi

contextBridge.exposeInMainWorld('huella', api)
