// Reads a warframe.market user object ({ data: { status } }, v2 /me or /user/<slug>) into a status.
export type WfmShownStatus = 'invisible' | 'online' | 'ingame' | 'offline'
export function parseUserStatus(json: unknown): WfmShownStatus | null {
  const st = (json as { data?: { status?: unknown } } | null)?.data?.status
  return st === 'online' || st === 'ingame' || st === 'invisible' || st === 'offline' ? st : null
}

// The socket pushes `{"route":"@wfm|event/status/set","payload":{"status":"invisible",...}}` after
// sign-in and on every change (also from the website); the set confirmation has the same form.
export function parseSocketStatus(msg: unknown): Exclude<WfmShownStatus, 'offline'> | null {
  const m = msg as { route?: string; payload?: { status?: unknown } } | null
  if (!/^@wfm\|(event|cmd)\/status\/set/.test(m?.route ?? '')) return null
  const st = m?.payload?.status
  return st === 'invisible' || st === 'online' || st === 'ingame' ? st : null
}
