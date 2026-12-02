import { getWorldState } from '../worldState'
import { getArbitrations, getArbitrationForecast } from '../arbitrations'
import { getAcrithisWares } from '../acrithis'

// IPC handlers shared by the Electron main process and the Tauri backend webview. Electron-free.
export const worldHandlers: Record<string, (...args: never[]) => unknown> = {
  'worldstate:get': () => getWorldState(),
  'arbitrations:get': () => getArbitrations(),
  'arbitrations:forecast': () => getArbitrationForecast(),
  'weekly:acrithis': () => getAcrithisWares()
}
