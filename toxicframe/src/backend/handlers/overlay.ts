import { getHotkeys, pauseHotkeys, setHotkey } from '../hotkeys'
import {
  getOverlayState,
  hideOverlay,
  panelWindows,
  resetPositions,
  setGameArea,
  setPanelSize,
  showOverlay
} from '../overlay'
import { rewardLayout, onGameEvent, toggleRivenPanel } from '../overlayFlow'
import { platform } from '../platform/platform'
import type { PanelName } from '../panelPlace'
import type { GameEvent } from '../gameEvents'

// Overlay channels, shared by Electron and Tauri. Electron-free.
// overlay:close, overlay:preview, overlay:panelSize and overlay:simulate are fire-and-forget (see
// SEND_ONLY in app.ts); overlay:simulate is dev only: the hosts register it only in a dev build.
let previewing: 'recommend' | 'rewards' | null = null

export const overlayHandlers: Record<string, (...args: never[]) => unknown> = {
  'overlay:get': () => getOverlayState(),
  // a panel page asks for what it should show when it mounts
  'overlay:panelState': (name: PanelName) => {
    const s = getOverlayState()
    const visible = panelWindows(s.panel, s.data).includes(name)
    return { data: visible ? s.data : null, interactive: visible && s.interactive, visible }
  },
  'overlay:panelSize': (name: PanelName, w: number, h: number) => setPanelSize(name, w, h),
  'overlay:resetPositions': () => resetPositions(),
  'overlay:getHotkeys': () => getHotkeys(),
  'overlay:setHotkey': (which: Parameters<typeof setHotkey>[0], accel: string) =>
    setHotkey(which, accel),
  'overlay:pauseHotkeys': (on: boolean) => pauseHotkeys(on),
  'overlay:close': () => {
    if (getOverlayState().panel === 'riven') return toggleRivenPanel() // stays closed on this screen
    hideOverlay()
  },
  // Settings > Overlays: show the real overlay on the desktop so the sliders can be judged live
  'overlay:preview': async (kind: 'recommend' | 'rewards' | null) => {
    // "no preview" (Settings opened or closed) hides only the preview, not a real panel the
    // player kept up while tabbed out
    if (!kind) {
      if (previewing) hideOverlay(previewing)
      previewing = null
      return
    }
    previewing = kind
    const area = await platform().locate(null)
    setGameArea(area)
    if (kind === 'recommend') return showOverlay('recommend', { era: null })
    const lay = await rewardLayout(3, area)
    showOverlay(
      'rewards',
      {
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
        layout: lay.layout
      },
      lay.at
    )
  },
  // dev only: feed a game event without running the game
  'overlay:simulate': (ev: GameEvent) => onGameEvent(ev)
}
