import { platform } from './platform/platform'

export type OcrResult = { text: string; lines: string[] }

// The OCR child process itself (PowerShell + script, or tesseract on Linux) lives in the
// platform; this file keeps the job queue, timeouts and the restart-on-death retry, so it
// behaves the same on every host. The child reads a PNG path per line and answers one JSON line.

type Job = { resolve: (r: OcrResult) => void; reject: (e: Error) => void; timer: NodeJS.Timeout }
let ready: Promise<void> | null = null
let alive = false
let wired = false
const pending: Job[] = []
let chain: Promise<unknown> = Promise.resolve()

function failAll(err: Error): void {
  for (const j of pending.splice(0)) {
    clearTimeout(j.timer)
    j.reject(err)
  }
}

function died(): void {
  alive = false
  ready = null
  failAll(new Error('OCR process exited'))
}

function onLine(line: string): void {
  const job = pending.shift()
  if (!job) return
  clearTimeout(job.timer)
  try {
    // OCR text can hold control characters the JSON writer lets through
    const o = JSON.parse([...line].map((c) => (c < ' ' ? ' ' : c)).join('')) as {
      lines?: string[] | string
      error?: string
    }
    if (o.error) job.reject(new Error(o.error))
    else {
      const lines = (Array.isArray(o.lines) ? o.lines : o.lines ? [o.lines] : []).filter(Boolean)
      job.resolve({ text: lines.join('\n'), lines })
    }
  } catch (e) {
    job.reject(e as Error)
  }
}

function start(): Promise<void> {
  const p = platform().ocrProcess
  if (!wired) {
    wired = true
    p.onLine(onLine)
    p.onExit(died)
  }
  const r = p.start().then(
    () => {
      alive = true
    },
    () => {
      died()
      throw new Error('OCR process failed to start')
    }
  )
  return r
}

async function direct(job: string, timeoutMs: number): Promise<OcrResult> {
  const lines = await platform().ocrDirect!(job, timeoutMs)
  return { text: lines.join('\n'), lines }
}

function once(pngPath: string, timeoutMs: number): Promise<OcrResult> {
  if (platform().ocrDirect) return direct(pngPath, timeoutMs)
  ready ??= start()
  return ready.then(
    () =>
      new Promise<OcrResult>((resolve, reject) => {
        // died after start: a job queued now would take the next process's first answer
        if (!alive) return reject(new Error('OCR process exited'))
        const timer = setTimeout(() => {
          platform().ocrProcess.stop() // no exit event after stop(), so clean up here
          died()
        }, timeoutMs)
        pending.push({ resolve, reject, timer })
        platform().ocrProcess.send(pngPath)
      })
  )
}

/** OCR one PNG (or a '::' check on Electron). Serialised; retries once with a fresh process if the old one died or timed out. */
export function ocrImage(pngPath: string, timeoutMs = 8000): Promise<OcrResult> {
  const run = async (): Promise<OcrResult> => {
    try {
      return await once(pngPath, timeoutMs)
    } catch (e) {
      if (!/exited|failed to start/.test(String(e))) throw e
      return once(pngPath, timeoutMs)
    }
  }
  // '::' checks skip the queue of reward jobs, so their short timeout only counts their own wait
  if (pngPath.startsWith('::')) return run()
  const r = chain.then(run, run)
  chain = r.catch(() => undefined)
  return r
}

/** Start the child early so the first overlay does not pay its start-up. */
export function warmOcr(): void {
  if (platform().ocrDirect) return
  ready ??= start()
  ready.catch(() => undefined)
}

export function shutdownOcr(): void {
  if (!wired) return
  platform().ocrProcess.stop()
  alive = false
  ready = null
}
