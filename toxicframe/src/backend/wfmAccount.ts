import { wfmFetch } from './wfm'
import { platform, readJson, writeJsonAtomic } from './platform/platform'

// Links a warframe.market account. The password is sent straight to warframe.market and is never
// saved or logged; only the login token that comes back is kept, encrypted with the operating
// system's secure storage (Windows DPAPI).
const V1 = 'https://api.warframe.market/v1'
const V2 = 'https://api.warframe.market/v2'

export interface WfmStatus {
  linked: boolean
  name?: string
}
export interface WfmLoginResult {
  ok: boolean
  name?: string
  error?: string
}

interface Saved {
  deviceId: string
}

const SECRET = 'wfm-token'

let session: { token: string; name: string; slug?: string } | null = null
let restoring: Promise<void> | null = null
const file = (): string => platform().dataPath('wfm-account.json')

// The token lives in the platform's secret store (Electron: the same file's token field).
async function deviceId(): Promise<string> {
  const saved = await readJson<Saved>(file()).catch(() => null)
  if (saved?.deviceId) return saved.deviceId
  const fresh = { deviceId: crypto.randomUUID() }
  await writeJsonAtomic(file(), fresh).catch(() => {}) // not critical
  return fresh.deviceId
}

// The account's in-game name + profile slug; 'rejected' when warframe.market refuses the token,
// null when it could not be asked (offline, server down): then the token is kept for later.
async function fetchMe(
  token: string
): Promise<{ name: string; slug?: string } | 'rejected' | null> {
  try {
    const res = await wfmFetch(`${V2}/me`, {
      headers: {
        Authorization: `Bearer ${token}`,
        Platform: 'pc',
        Language: 'en',
        Accept: 'application/json'
      }
    })
    if (res.status === 401 || res.status === 403) return 'rejected'
    if (!res.ok) return null
    const json = (await res.json()) as { data?: { ingameName?: string; slug?: string } }
    return {
      name: json.data?.ingameName ?? json.data?.slug ?? 'your account',
      slug: json.data?.slug
    }
  } catch {
    return null
  }
}

// Call once at startup (and await it before using the sync getters below).
export const loadWfmAccount = (): Promise<void> => restore()

// Every caller waits for the same restore, so none of them sees "not linked" while it is still running.
function restore(): Promise<void> {
  return (restoring ??= doRestore())
}

async function doRestore(): Promise<void> {
  try {
    const token = await platform().getSecret(SECRET)
    if (!token) return
    const me = await fetchMe(token)
    if (me === 'rejected')
      await platform().setSecret(SECRET, null) // token expired: forget it
    else if (me) session = { token, ...me }
    else restoring = null // not reachable: keep the token, the next status check tries again
  } catch {
    await platform()
      .setSecret(SECRET, null)
      .catch(() => {}) // unreadable: no use keeping it
  }
}

export async function getWfmStatus(): Promise<WfmStatus> {
  await restore()
  return session ? { linked: true, name: session.name } : { linked: false }
}

export async function wfmLogin(email: string, password: string): Promise<WfmLoginResult> {
  try {
    const device_id = await deviceId()
    const res = await wfmFetch(`${V1}/auth/signin`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: 'JWT',
        Platform: 'pc',
        Language: 'en'
      },
      body: JSON.stringify({ auth_type: 'header', email, password, device_id })
    })
    if (res.status === 400 || res.status === 401) {
      return {
        ok: false,
        error: 'Wrong email or password, or warframe.market refused the sign-in.'
      }
    }
    if (!res.ok) return { ok: false, error: `warframe.market answered with status ${res.status}.` }

    const token = (res.headers.get('authorization') ?? '').replace(/^JWT\s+/i, '')
    if (!token) return { ok: false, error: 'Signed in, but no login token came back.' }

    const found = await fetchMe(token)
    const me = found && found !== 'rejected' ? found : { name: 'your account' }
    const name = me.name
    session = { token, ...me }
    restoring = found && found !== 'rejected' ? Promise.resolve() : null // profile missing: next status check retries
    await platform()
      .setSecret(SECRET, token)
      .catch(() => {}) // not critical
    return { ok: true, name }
  } catch {
    return { ok: false, error: 'Could not reach warframe.market.' }
  }
}

export function wfmLogout(): void {
  session = null
  restoring = Promise.resolve()
  void platform()
    .setSecret(SECRET, null)
    .catch(() => {})
}

// For features that need the account later (own orders, trading).
export const getWfmToken = (): string | null => session?.token ?? null
export const getWfmSlug = (): string | null => session?.slug ?? null
