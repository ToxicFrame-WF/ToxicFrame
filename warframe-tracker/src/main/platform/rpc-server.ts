import { emitTo, listen } from '@tauri-apps/api/event'

type Handler = (...args: never[]) => unknown
const handlers = new Map<string, Handler>()

// like ipcMain.handle, minus the event argument
export function handle(channel: string, fn: Handler): void {
  handlers.set(channel, fn)
}

interface Req {
  id: string
  channel: string
  args: unknown[]
  from: string
}

export async function startRpcServer(): Promise<void> {
  await listen<Req>('rpc:req', async ({ payload: { id, channel, args, from } }) => {
    const fn = handlers.get(channel)
    try {
      if (!fn) throw new Error(`no handler for ${channel}`)
      const value = await (fn as (...a: unknown[]) => unknown)(...args)
      await emitTo(from, 'rpc:res', { id, ok: true, value })
    } catch (e) {
      await emitTo(from, 'rpc:res', {
        id,
        ok: false,
        error: e instanceof Error ? e.message : String(e)
      })
    }
  })
  await listen<{ from: string }>(
    'rpc:hello',
    ({ payload }) => void emitTo(payload.from, 'backend:ready')
  )
}
