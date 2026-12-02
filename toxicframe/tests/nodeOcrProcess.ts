// Node-only OcrProcess for tests: runs src-tauri/ocr.ps1 in a hidden PowerShell, as ocr.rs does.
import { spawn, type ChildProcessWithoutNullStreams } from 'child_process'
import { fileURLToPath } from 'url'

type OcrProcess = import('../src/backend/platform/platform.ts').OcrProcess

const SCRIPT = fileURLToPath(new URL('../src-tauri/ocr.ps1', import.meta.url))

let proc: ChildProcessWithoutNullStreams | null = null
let lineCb: (l: string) => void = () => undefined
let exitCb: () => void = () => undefined

export const nodeOcrProcess: OcrProcess = {
  start() {
    proc?.kill()
    const p = spawn(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', SCRIPT],
      { windowsHide: true }
    )
    proc = p
    let buf = ''
    return new Promise<void>((resolve, reject) => {
      let up = false
      p.stdout.setEncoding('utf8')
      p.stdout.on('data', (d: string) => {
        buf += d
        let i: number
        while ((i = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, i).trim()
          buf = buf.slice(i + 1)
          if (!line) continue
          if (!up) {
            up = true
            resolve()
          } else if (proc === p) lineCb(line)
        }
      })
      const dead = (): void => {
        if (!up) reject(new Error('OCR process failed to start'))
        if (proc === p) {
          proc = null
          exitCb()
        }
      }
      p.stdin.on('error', () => undefined) // EPIPE after the process died: 'exit' already fails the jobs
      p.on('exit', dead)
      p.on('error', dead)
    })
  },
  send: (line) => void proc?.stdin.write(line + '\n'),
  stop() {
    const p = proc
    proc = null
    p?.kill()
  },
  onLine: (cb) => (lineCb = cb),
  onExit: (cb) => (exitCb = cb)
}
