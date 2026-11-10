import { contextBridge, ipcRenderer } from 'electron'
import { CHANNELS, type BakeryApi, type Channel } from '../src/types'

const allowed = new Set<string>(CHANNELS)

const api: BakeryApi = {
  invoke(channel: Channel, payload?: unknown) {
    if (!allowed.has(channel)) return Promise.reject(new Error(`Blocked IPC channel: ${channel}`))
    return ipcRenderer.invoke(channel, payload)
  },
}

contextBridge.exposeInMainWorld('api', api)
