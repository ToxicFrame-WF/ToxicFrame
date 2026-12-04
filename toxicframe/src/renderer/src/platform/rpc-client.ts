import { emitTo, listen } from '@tauri-apps/api/event'
import { getCurrentWebviewWindow } from '@tauri-apps/api/webviewWindow'

interface Res {
  id: string
  ok: boolean
  value?: unknown
  error?: string
}

const pending = new Map<string, { ok: (v: unknown) => void; fail: (e: Error) => void }>()
let ready: Promise<void> | null = null
let seq = 0
const label = (): string => getCurrentWebviewWindow().label

// resolves once the backend window answers; it may load after this page, so keep asking
function whenReady(): Promise<void> {
  ready ??= new Promise<void>((resolve) => {
    let timer: ReturnType<typeof setInterval> | undefined
    const hello = (): void => void emitTo('backend', 'rpc:hello', { from: label() })
    void Promise.all([
      listen('backend:ready', () => {
        clearInterval(timer)
        resolve()
      }),
      listen<Res>('rpc:res', ({ payload }) => {
        const p = pending.get(payload.id)
        if (!p) return
        pending.delete(payload.id)
        if (payload.ok) p.ok(payload.value)
        else p.fail(new Error(payload.error))
      })
    ]).then(() => {
      hello()
      timer = setInterval(hello, 500)
    })
  })
  return ready
}

// prices wait in the backend's warframe.market queue (~0.4 s each, hundreds at once); each
// fetch there has its own 20 s timeout, so the call always ends
const SLOW: Record<string, number> = { 'prices:get': 30 * 60_000 }

export async function rpc(channel: string, ...args: unknown[]): Promise<unknown> {
  await whenReady()
  const id = `${label()}-${++seq}-${Date.now()}`
  return new Promise((ok, fail) => {
    const t = setTimeout(() => {
      pending.delete(id)
      fail(new Error(`rpc ${channel}: timed out`))
    }, SLOW[channel] ?? 30_000)
    pending.set(id, {
      ok: (v) => (clearTimeout(t), ok(v)),
      fail: (e) => (clearTimeout(t), fail(e))
    })
    emitTo('backend', 'rpc:req', { id, channel, args, from: label() }).catch((e) => {
      pending.delete(id)
      clearTimeout(t)
      fail(e)
    })
  })
}

// events the backend sends with platform().emit
export function onBackend<T = unknown>(channel: string, cb: (payload: T) => void): () => void {
  const un = listen<T>(channel, (e) => cb(e.payload))
  return () => void un.then((f) => f())
}
