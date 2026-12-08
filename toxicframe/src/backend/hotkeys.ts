// The four overlay hotkeys: registered at app start, each registration verified, and released
// while the Settings recorder is listening for a key. The interact key (Ctrl+Tab by default) is
// held only while a panel shows, so it never steals the key from other apps.
import { platform } from './platform/platform.ts'
import { getPrefs, setPrefs, type AppPrefs } from './appPrefs.ts'
import { validateAccelerator } from '../renderer/src/hotkeys.ts'

export type HotkeyName = 'interact' | 'toggle' | 'riven' | 'rewards'
const PREF: Record<HotkeyName, keyof AppPrefs> = {
  interact: 'overlayInteractKey',
  toggle: 'overlayToggleKey',
  riven: 'overlayRivenKey',
  rewards: 'overlayRewardsKey'
}
const NAMES = Object.keys(PREF) as HotkeyName[]

let actions: Record<HotkeyName, () => void> | null = null
let paused = false
let interactOn = false
const held = new Map<HotkeyName, string>() // what is registered right now

// Registering is async on some hosts, so changes run one after another.
let ops: Promise<unknown> = Promise.resolve()
const run = <T>(f: () => Promise<T>): Promise<T> => {
  const r = ops.then(f)
  ops = r.then(
    () => undefined,
    () => undefined
  )
  return r
}

export const getHotkeys = (): Record<HotkeyName, string> => {
  const p = getPrefs()
  return Object.fromEntries(
    NAMES.map((n) => [n, (p[PREF[n]] as string | undefined) ?? ''])
  ) as Record<HotkeyName, string>
}

async function tryRegister(name: HotkeyName, key: string): Promise<boolean> {
  const h = platform().hotkeys
  for (let i = 0; i < 2; i++) {
    try {
      if ((await h.register(key, () => actions?.[name]())) && (await h.isRegistered(key)))
        return true
    } catch {
      return false // invalid key: a retry can't help
    }
  }
  return false
}

// brings the registered keys in line with the prefs (nothing while paused)
function sync(): Promise<void> {
  return run(async () => {
    const want: Partial<Record<HotkeyName, string>> = paused ? {} : getHotkeys()
    if (!interactOn) delete want.interact
    for (const n of NAMES) {
      const have = held.get(n)
      if (have === want[n]) continue
      if (have) {
        await platform()
          .hotkeys.unregister(have)
          .catch(() => {})
        held.delete(n)
      }
      if (want[n] && (await tryRegister(n, want[n]!))) held.set(n, want[n]!)
    }
  })
}

export function startHotkeys(a: Record<HotkeyName, () => void>): Promise<void> {
  actions = a
  return sync()
}

/** Called when a panel shows (true) or the last one hides (false). */
export function holdInteract(on: boolean): Promise<void> {
  if (interactOn === on) return ops.then(() => undefined)
  interactOn = on
  return sync()
}

export function pauseHotkeys(on: boolean): Promise<void> {
  paused = !!on
  return sync()
}

export async function setHotkey(
  which: HotkeyName,
  accel: string
): Promise<{ ok: boolean; error?: string }> {
  if (!NAMES.includes(which)) return { ok: false, error: 'Unknown hotkey' }
  if (typeof accel !== 'string') return { ok: false, error: 'Invalid key' }
  const bad = validateAccelerator(accel)
  if (bad) return { ok: false, error: bad }
  const cur = getHotkeys()
  if (accel === cur[which]) return { ok: true }
  if (accel && NAMES.some((n) => n !== which && cur[n] === accel))
    return { ok: false, error: 'Already used by another overlay hotkey' }
  // a key that is not held right now (interact without a panel) is test-registered instead
  const testOnly = which === 'interact' && !interactOn
  if (accel && !paused && testOnly) {
    const ok = await run(async () => {
      const got = await tryRegister(which, accel)
      if (got) await platform().hotkeys.unregister(accel)
      return got
    })
    if (!ok) return { ok: false, error: 'Already used by another app' }
  }
  setPrefs({ [PREF[which]]: accel })
  await sync()
  if (accel && !paused && !testOnly && held.get(which) !== accel) {
    setPrefs({ [PREF[which]]: cur[which] })
    await sync()
    return { ok: false, error: 'Already used by another app' }
  }
  return { ok: true }
}
