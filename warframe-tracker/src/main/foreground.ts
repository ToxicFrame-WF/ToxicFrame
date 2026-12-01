import { platform } from './platform/platform'
import { shortCache } from './shortCache'

export { isWarframeRunning } from './gameProcess.ts'

// The one place that answers "is Warframe in front"; answers are shared for a moment so callers
// asking together do not each spawn a process. "Running" lives in gameProcess.ts.

// In front: asks the host (Electron: the OCR child's resident PowerShell, xdotool on Linux; Tauri:
// a native call), so it costs milliseconds. Any failure counts as "not in the foreground" so a
// notification still shows.
export async function isWarframeActive(): Promise<boolean> {
  try {
    return /^Warframe/i.test((await platform().foregroundWindow(false))?.process ?? '')
  } catch {
    return false
  }
}
export const isWarframeForeground = shortCache(isWarframeActive, 1000)
