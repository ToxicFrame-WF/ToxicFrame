import { useEffect, useRef, useState } from 'react'
import { getCurrentWindow } from '@tauri-apps/api/window'
import RecommendPanel from './RecommendPanel'
import RewardsPanel, { type RewardsData } from './RewardsPanel'
import RivenPanel, { type RivenData } from './RivenPanel'
import { useInteractKey } from '../../hooks/useInteractKey'
import { getSettings, updateSettings, type Settings } from '../../settings'

type Name = 'recommend' | 'rewards' | 'riven' | 'rivenNew'

// the size setting the corner grip changes (the same as the Settings slider) and its range
const SIZE: Record<Name, [keyof Settings, number, number]> = {
  recommend: ['recommendSize', 75, 175],
  rewards: ['rewardsSize', 75, 150],
  riven: ['rivenSize', 75, 150],
  rivenNew: ['rivenSize', 75, 150]
}

// Corner grip: drag to scale the panel. Screen coordinates, as the window resizes under the mouse.
// `hold` keeps the window at least its starting size during the drag: a window shrinking under
// the mouse leaves it outside and the drag stops getting events; it shrinks on release.
function startResize(
  e: React.PointerEvent<HTMLDivElement>,
  name: Name,
  box: HTMLElement,
  hold: (size: { w: number; h: number } | null) => void
): void {
  const [key, lo, hi] = SIZE[name]
  const start = getSettings()[key] as number
  const r = box.getBoundingClientRect()
  const [x0, y0] = [e.screenX, e.screenY]
  const el = e.currentTarget
  el.setPointerCapture(e.pointerId)
  hold({ w: r.width, h: r.height })
  const move = (m: PointerEvent): void => {
    const f = ((r.width + m.screenX - x0) / r.width + (r.height + m.screenY - y0) / r.height) / 2
    const v = Math.round(Math.min(hi, Math.max(lo, start * f)))
    if (v !== getSettings()[key]) updateSettings({ [key]: v })
  }
  const end = (): void => {
    el.removeEventListener('pointermove', move)
    el.removeEventListener('pointerup', end)
    el.removeEventListener('pointercancel', end)
    hold(null)
  }
  el.addEventListener('pointermove', move)
  el.addEventListener('pointerup', end)
  el.addEventListener('pointercancel', end)
}

// One overlay panel in its own small window (index.html#panel=<name>). The window is
// click-through until the interact hotkey; the backend sizes it from the size reported here.
export default function PanelWindow({ name }: { name: Name }): React.JSX.Element {
  const [data, setData] = useState<unknown>(undefined)
  const [interactive, setInteractive] = useState(false)
  const [visible, setVisible] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const frame = useRef<HTMLDivElement>(null)
  const [held, setHeld] = useState<{ w: number; h: number } | null>(null)
  const key = useInteractKey(visible)

  useEffect(() => {
    void window.api.getPanelState(name).then((s) => {
      setData(s.data)
      setInteractive(s.interactive)
      setVisible(s.visible)
    })
    const offData = window.api.onPanelData((p) => {
      if (p.name !== name) return
      setData(p.data)
      setVisible(true)
    })
    const offInter = window.api.onPanelInteractive((p) => setInteractive(p.on))
    return () => {
      offData()
      offInter()
    }
  }, [name])

  // the window follows the frame (the panel, or the size held during a resize drag)
  useEffect(() => {
    const el = frame.current
    if (!el) return
    let last = ''
    const report = (): void => {
      // rounded up: a window a fraction of a pixel too small shows scrollbars
      const r = el.getBoundingClientRect()
      const w = Math.ceil(r.width)
      const h = Math.ceil(r.height)
      if (`${w}x${h}` === last) return
      last = `${w}x${h}`
      window.api.panelSize(name, w, h)
    }
    const ro = new ResizeObserver(report)
    ro.observe(el)
    report()
    return () => ro.disconnect()
  }, [name])

  const era = name === 'recommend' ? ((data as { era?: string | null })?.era ?? null) : null

  return (
    <div
      ref={frame}
      className="w-max select-none text-white"
      // held: a near-invisible fill, as Windows hands fully transparent pixels to the game
      style={
        held ? { minWidth: held.w, minHeight: held.h, background: 'rgb(0 0 0 / 0.02)' } : undefined
      }
    >
      <div
        ref={box}
        className={`relative w-max ${interactive ? 'outline outline-2 -outline-offset-2 outline-cyan-500' : ''}`}
      >
        {interactive && (
          <>
            <div
              onMouseDown={() => void getCurrentWindow().startDragging()}
              className="absolute inset-x-0 top-0 z-10 h-2 cursor-move bg-cyan-500"
            />
            <button
              onClick={() => window.api.closeOverlay()}
              aria-label="Close overlay"
              className="absolute right-2 top-3 z-10 text-slate-300 hover:text-white"
            >
              ✕
            </button>
            <div
              onPointerDown={(e) => box.current && startResize(e, name, box.current, setHeld)}
              title="Drag to resize"
              className="absolute bottom-0 right-0 z-10 h-4 w-4 cursor-nwse-resize bg-cyan-500 [clip-path:polygon(100%_0,100%_100%,0_100%)]"
            />
          </>
        )}
        {name === 'rewards' && <RewardsPanel data={(data ?? {}) as RewardsData} />}
        {/* riven: the first card (old roll on the confirm screen), rivenNew: the new roll */}
        {(name === 'riven' || name === 'rivenNew') && (
          <RivenPanel
            data={(data ?? {}) as RivenData}
            interactive={interactive}
            only={name === 'riven' ? 0 : 1}
          />
        )}
        {name === 'recommend' && (
          <>
            <RecommendPanel era={era} visible={visible} />
            <div className="mt-1 text-center text-[11px] text-slate-300 [text-shadow:0_1px_2px_#000]">
              {key && (interactive ? `${key} to return to the game` : `${key} to interact`)}
            </div>
          </>
        )}
      </div>
    </div>
  )
}
