import { execFile } from 'child_process'
import { isWarframeActive } from './ocr'
import { shortCache } from './shortCache'

// The one place that answers "is Warframe in front" and "is Warframe running"; answers are shared
// for a moment so callers asking together do not each spawn a process.

// In front: asks the OCR helper's resident PowerShell (xdotool on Linux), so it costs milliseconds.
// Any failure counts as "not in the foreground" so a notification still shows.
export const isWarframeForeground = shortCache(isWarframeActive, 1000)

// Running: the process list (tasklist, or pgrep on Linux); macOS never sees the game as running.
export const isWarframeRunning = shortCache((): Promise<boolean> => {
  if (process.platform === 'linux')
    return new Promise(
      (resolve) => execFile('pgrep', ['-f', 'Warframe.x64.exe'], (err) => resolve(!err)) // exit 1 = no match
    )
  if (process.platform !== 'win32') return Promise.resolve(false)
  return new Promise((resolve) =>
    execFile(
      'tasklist',
      ['/FI', 'IMAGENAME eq Warframe.x64.exe', '/NH'],
      { windowsHide: true },
      (err, stdout) => resolve(!err && /Warframe\.x64\.exe/i.test(stdout))
    )
  )
}, 2000)
