import { test } from 'node:test'
import assert from 'node:assert/strict'
import { setPlatform } from '../src/backend/platform/platform.ts'
import type { Platform } from '../src/backend/platform/platform.ts'
import { hideOverlay, showOverlay, syncOverlayWindow } from '../src/backend/overlay.ts'

test('overlay window opens with the game and closes after it, but not under a panel', () => {
  const calls: string[] = []
  const win = {
    ensure: () => calls.push('open'),
    destroy: () => calls.push('close'),
    show: () => {},
    hide: () => {},
    setClickable: () => {},
    place: () => {}
  }
  setPlatform({
    overlayWindow: win,
    emit: () => {},
    hotkeys: { register: async () => true, unregister: async () => {} }
  } as unknown as Platform)

  syncOverlayWindow(false) // never opened: nothing to close
  syncOverlayWindow(true)
  syncOverlayWindow(true) // already open: no second open
  syncOverlayWindow(false)
  assert.deepEqual(calls, ['open', 'close'])

  calls.length = 0
  showOverlay('recommend') // e.g. the Settings preview without the game
  syncOverlayWindow(false) // a panel is showing: keep it
  hideOverlay()
  syncOverlayWindow(false)
  assert.deepEqual(calls, ['open', 'close'])
})
