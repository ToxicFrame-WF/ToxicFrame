import { setPrefsFromRenderer } from '../appPrefs'
import { getMaskedConfig, notify, setNotifyConfig, testNotify } from '../notify'

// Notification and prefs channels, shared by Electron and Tauri. Electron-free.
// SEND_ONLY ones are fire-and-forget (ipcRenderer.send); the rest answer calls.
export const appHandlers: Record<string, (...args: never[]) => unknown> = {
  'notify:getConfig': () => getMaskedConfig(),
  'notify:setConfig': (patch: Record<string, unknown> | undefined) => setNotifyConfig(patch ?? {}),
  'notify:test': () => testNotify(),
  'notify:send': (n: { kind?: string; title: unknown; body: unknown; discord?: string }) => {
    // renderer may only raise its own kinds, and never pass a click handler
    if (['arbitration', 'reward', 'cycle'].includes(n?.kind ?? ''))
      notify({
        kind: n.kind as 'arbitration',
        title: String(n.title),
        body: String(n.body),
        discord: n.discord
      })
  },
  'prefs:set': (patch: unknown) => setPrefsFromRenderer(patch)
}
export const SEND_ONLY = new Set([
  'notify:send',
  'prefs:set',
  'riven:find',
  'overlay:close',
  'overlay:preview',
  'overlay:simulate'
])
