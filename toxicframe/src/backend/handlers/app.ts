import { setPrefsFromRenderer } from '../appPrefs'
import { platform } from '../platform/platform'
import { RENDERER_KINDS, getMaskedConfig, notify, setNotifyConfig, testNotify } from '../notify'

// Notification and prefs channels, shared by Electron and Tauri. Electron-free.
// SEND_ONLY ones are fire-and-forget (ipcRenderer.send); the rest answer calls.
export const appHandlers: Record<string, (...args: never[]) => unknown> = {
  'notify:getConfig': () => getMaskedConfig(),
  'notify:setConfig': (patch: Record<string, unknown> | undefined) => setNotifyConfig(patch ?? {}),
  'notify:test': () => testNotify(),
  'notify:send': (n: { kind?: string; title: unknown; body: unknown; discord?: string }) => {
    // renderer may only raise its own kinds, and never pass a click handler
    if (RENDERER_KINDS.includes(n?.kind ?? ''))
      notify({
        kind: n.kind as 'arbitration',
        title: String(n.title),
        body: String(n.body),
        discord: n.discord
      })
  },
  // Electron's bridge release leaves its settings here; the Tauri build reads them once
  'settings:legacy': async () => {
    const p = platform().dataPath('settings.json')
    const text = await platform().readText(p)
    if (text === null) return null
    await platform().writeTextAtomic(platform().dataPath('settings.imported.json'), text)
    await platform().remove(p)
    return text
  },
  'prefs:set': (patch: unknown) => setPrefsFromRenderer(patch)
}
export const SEND_ONLY = new Set([
  'notify:send',
  'prefs:set',
  'riven:find',
  'overlay:close',
  'overlay:preview',
  'overlay:panelSize',
  'overlay:simulate'
])
