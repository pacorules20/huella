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
  }
} as HuellaApi

contextBridge.exposeInMainWorld('huella', api)
