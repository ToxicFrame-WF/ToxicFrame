import { getInventory, refreshInventory } from '../inventory'

// Owned-inventory channels, shared by Electron and Tauri. Electron-free.
export const inventoryHandlers: Record<string, (...args: never[]) => unknown> = {
  'inventory:get': () => getInventory(),
  'inventory:refresh': () => refreshInventory()
}
