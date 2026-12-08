import { test } from 'node:test'
import assert from 'node:assert/strict'
import { setPlatform } from '../src/backend/platform/platform.ts'
import type { Platform } from '../src/backend/platform/platform.ts'
import { setPrefs } from '../src/backend/appPrefs.ts'
import { holdInteract, pauseHotkeys, setHotkey, startHotkeys } from '../src/backend/hotkeys.ts'

const live = new Map<string, () => void>()
let failVerify = 0
let regCalls = 0
setPlatform({
  dataPath: (...p: string[]) => p.join('/'),
  readText: async () => null,
  writeTextAtomic: async () => {},
  hotkeys: {
    register: async (k: string, cb: () => void) => {
      regCalls++
      live.set(k, cb)
      return true
    },
    unregister: async (k: string) => void live.delete(k),
    unregisterAll: async () => live.clear(),
    isRegistered: async (k: string) => (failVerify > 0 ? (failVerify--, false) : live.has(k))
  }
} as unknown as Platform)

test('hotkeys: register at start, skip empty, retry, duplicates, pause and resume', async () => {
  setPrefs({
    overlayInteractKey: 'Control+Tab',
    overlayToggleKey: '',
    overlayRivenKey: '',
    overlayRewardsKey: ''
  })
  let fired = ''
  const mk = (n: string) => () => void (fired = n)
  await startHotkeys({
    interact: mk('interact'),
    toggle: mk('toggle'),
    riven: mk('riven'),
    rewards: mk('rewards')
  })
  assert.equal(live.size, 0) // '' keys skipped; interact only while a panel shows
  assert.deepEqual(await setHotkey('interact', 'Control+F9'), { ok: true }) // test-registered
  assert.equal(live.size, 0)
  assert.deepEqual(await setHotkey('interact', 'Control+Tab'), { ok: true })
  await holdInteract(true)
  assert.deepEqual([...live.keys()], ['Control+Tab'])
  live.get('Control+Tab')!()
  assert.equal(fired, 'interact')

  failVerify = 1 // first verify fails: one retry
  regCalls = 0
  assert.deepEqual(await setHotkey('rewards', 'Control+F7'), { ok: true })
  assert.equal(regCalls, 2)
  assert.ok(live.has('Control+F7'))

  const dup = await setHotkey('riven', 'Control+F7')
  assert.equal(dup.ok, false)
  assert.match(dup.error ?? '', /another/)

  await pauseHotkeys(true)
  assert.equal(live.size, 0)
  assert.deepEqual(await setHotkey('toggle', 'Control+F8'), { ok: true }) // applies on resume
  assert.equal(live.size, 0)
  await pauseHotkeys(false)
  assert.deepEqual([...live.keys()].sort(), ['Control+F7', 'Control+F8', 'Control+Tab'])
  live.get('Control+F8')!()
  assert.equal(fired, 'toggle')
  await holdInteract(false)
  assert.deepEqual([...live.keys()].sort(), ['Control+F7', 'Control+F8'])
})
