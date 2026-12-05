import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'

// Every `title` hover in the app, drawn in the house style instead of Windows' black-and-white box.
// While the pointer (or keyboard focus) is on an element, its title moves to data-tip so the
// native tooltip can't show; it goes back when the pointer leaves.
type Tip = { text: string; x: number; y: number }
const DELAY = 400

export default function Tooltip(): React.JSX.Element | null {
  const [tip, setTip] = useState<Tip | null>(null)
  useEffect(() => {
    let el: Element | null = null
    let timer = 0
    let pos = { x: 0, y: 0 }
    const release = (): void => {
      clearTimeout(timer)
      if (el) {
        const t = el.getAttribute('data-tip')
        el.removeAttribute('data-tip')
        // React may have set a new title meanwhile: keep that one
        if (t != null && !el.hasAttribute('title')) el.setAttribute('title', t)
      }
      el = null
      setTip(null)
    }
    const take = (target: Element, x: number, y: number): void => {
      const t = target.getAttribute('title')
      if (!t) return
      release()
      el = target
      el.setAttribute('data-tip', t)
      el.removeAttribute('title')
      pos = { x, y }
      timer = window.setTimeout(() => setTip({ text: t, ...pos }), DELAY)
    }
    const over = (e: MouseEvent): void => {
      const target = (e.target as Element).closest?.('[title], [data-tip]')
      if (target === el) return
      if (!target) return release()
      take(target, e.clientX, e.clientY)
    }
    const move = (e: MouseEvent): void => {
      pos = { x: e.clientX, y: e.clientY }
    }
    const focus = (e: FocusEvent): void => {
      const target = e.target as Element
      if (!target.matches?.(':focus-visible') || !target.hasAttribute('title')) return
      const r = target.getBoundingClientRect()
      take(target, r.left, r.bottom - 8)
    }
    const out = (e: MouseEvent): void => {
      if (!e.relatedTarget) release() // pointer left the window
    }
    document.addEventListener('mouseover', over, true)
    document.addEventListener('mousemove', move, true)
    document.addEventListener('mouseout', out, true)
    document.addEventListener('focusin', focus, true)
    document.addEventListener('focusout', release, true)
    document.addEventListener('mousedown', release, true)
    document.addEventListener('wheel', release, true)
    return () => {
      release()
      document.removeEventListener('mouseover', over, true)
      document.removeEventListener('mousemove', move, true)
      document.removeEventListener('mouseout', out, true)
      document.removeEventListener('focusin', focus, true)
      document.removeEventListener('focusout', release, true)
      document.removeEventListener('mousedown', release, true)
      document.removeEventListener('wheel', release, true)
    }
  }, [])
  if (!tip) return null
  // below-right of the pointer; flipped left / above near the window's edges
  const left = tip.x + 340 > window.innerWidth
  const up = tip.y + 80 > window.innerHeight
  return createPortal(
    <span
      role="tooltip"
      className="pointer-events-none fixed z-[1000] max-w-xs rounded border border-slate-600 bg-slate-900 px-2 py-1 text-xs whitespace-pre-line text-slate-100"
      style={{
        ...(left ? { right: window.innerWidth - tip.x + 4 } : { left: tip.x + 12 }),
        ...(up ? { bottom: window.innerHeight - tip.y + 8 } : { top: tip.y + 18 })
      }}
    >
      {tip.text}
    </span>,
    document.body
  )
}
