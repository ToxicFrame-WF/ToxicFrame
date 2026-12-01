import { getPrefs, setPrefs } from './appPrefs'
import { pickTauriRelease } from './movedRelease'
import { platform } from './platform/platform'

const DAY = 24 * 3600 * 1000

// Electron only. Asks GitHub at most once a day; a found release is remembered so the notice
// shows on every start until the old app is gone. TF_FAKE_MOVED=<url> forces it (dev testing).
export async function movedUrl(): Promise<string | null> {
  if (process.env.TF_FAKE_MOVED) return process.env.TF_FAKE_MOVED
  const p = getPrefs()
  if (p.movedUrl || Date.now() - p.movedCheckAt < DAY) return p.movedUrl || null
  setPrefs({ movedCheckAt: Date.now() })
  try {
    const res = await platform().fetch(
      'https://api.github.com/repos/ToxicFrame-WF/ToxicFrame/releases?per_page=20',
      { headers: { 'User-Agent': 'ToxicFrame/0.1', Accept: 'application/vnd.github+json' } }
    )
    if (!res.ok) return null
    const url = pickTauriRelease(await res.json())
    if (url) setPrefs({ movedUrl: url })
    return url
  } catch {
    return null // silent
  }
}

let timer: ReturnType<typeof setTimeout> | undefined
// Same JSON as localStorage['toxicframe.settings'], so the Tauri build can import it.
export function saveSettingsFile(json: unknown): void {
  if (typeof json !== 'string' || json.length > 5e6) return
  clearTimeout(timer)
  timer = setTimeout(() => {
    void platform()
      .writeTextAtomic(platform().dataPath('settings.json'), json)
      .catch(() => {})
  }, 500)
}
