import {
  getHotkeys,
  getOverlayState,
  hideOverlay,
  placeOverlay,
  setHotkey,
  showOverlay
} from '../overlay'
import { rewardLayout, showRewards, onGameEvent, toggleRivenPanel } from '../overlayFlow'
import { platform } from '../platform/platform'
import type { GameEvent } from '../gameEvents'

// Overlay channels, shared by Electron and Tauri. Electron-free.
// overlay:close, overlay:preview and overlay:simulate are fire-and-forget (see SEND_ONLY in app.ts);
// overlay:simulate is dev only: the hosts register it only in a dev build.
export const overlayHandlers: Record<string, (...args: never[]) => unknown> = {
  'overlay:get': () => getOverlayState(),
  'overlay:getHotkeys': () => getHotkeys(),
  'overlay:setHotkey': (which: 'toggle' | 'interact' | 'riven', accel: string) =>
    setHotkey(which, accel),
  'overlay:close': () => {
    if (getOverlayState().panel === 'riven') return toggleRivenPanel() // stays closed on this screen
    hideOverlay()
  },
  // Settings > Overlays: show the real overlay on the desktop so the sliders can be judged live
  'overlay:preview': async (kind: 'recommend' | 'rewards' | null) => {
    if (!kind) return hideOverlay()
    placeOverlay((await platform().locate(null)).display)
    if (kind === 'recommend') return showOverlay('recommend', { era: null })
    showOverlay('rewards', {
      items: [
        { name: 'Burston Prime Stock', quantity: 1, slug: 'burston_prime_stock' },
        {
          name: 'Citrine Prime Systems Blueprint',
          quantity: 1,
          slug: 'citrine_prime_systems_blueprint',
          vaulted: false
        },
        { name: 'Forma Blueprint', quantity: 2 }
      ],
      layout: await rewardLayout(3)
    })
  },
  // dev only: feed a game event without running the game
  // (a 'rewards' event with a file path reads that screenshot instead of the screen; Electron only)
  'overlay:simulate': (ev: GameEvent & { file?: string }) => {
    const shot = ev.type === 'rewards' && ev.file ? platform().shotFromFile?.(ev.file) : undefined
    if (shot) void showRewards(shot)
    else onGameEvent(ev)
  }
}
