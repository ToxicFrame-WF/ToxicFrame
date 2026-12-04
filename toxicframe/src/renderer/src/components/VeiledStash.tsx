import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import Icon from './Icon'
import PlatIcon from './PlatIcon'
import { priceKey, requestPrices, usePriceStore } from '../hooks/priceStore'
import { veiledSlug } from '../veiledRiven'

// "Veiled (N)" button on the Stash page: a pop-up with the veiled rivens you own and their value.
export default function VeiledStash({
  veiled
}: {
  veiled: { type: string; count: number }[]
}): React.JSX.Element | null {
  const [open, setOpen] = useState(false)
  const [pos, setPos] = useState<{ left: number; top: number }>()
  const btn = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLElement>(null)
  const { get } = usePriceStore()
  const slugs = veiled.map((v) => veiledSlug(v.type))
  const key = slugs.join()

  useEffect(() => {
    if (open)
      requestPrices(
        key
          .split(',')
          .filter(Boolean)
          .map((s) => priceKey(s))
      )
  }, [open, key])

  useLayoutEffect(() => {
    if (!open || !btn.current) return
    const r = btn.current.getBoundingClientRect()
    setPos({ left: r.left, top: r.bottom + 2 })
  }, [open])

  useEffect(() => {
    if (!open) return
    const down = (e: MouseEvent): void => {
      const t = e.target as Node
      if (!panel.current?.contains(t) && !btn.current?.contains(t)) setOpen(false)
    }
    const esc = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') setOpen(false)
    }
    const away = (e: Event): void => {
      if (!panel.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', down)
    document.addEventListener('keydown', esc)
    window.addEventListener('resize', away)
    window.addEventListener('scroll', away, true)
    return () => {
      document.removeEventListener('mousedown', down)
      document.removeEventListener('keydown', esc)
      window.removeEventListener('resize', away)
      window.removeEventListener('scroll', away, true)
    }
  }, [open])

  const total = veiled.reduce((n, v) => n + v.count, 0)
  if (total === 0) return null
  const lowestOf = (type: string): number | null | undefined => {
    const s = veiledSlug(type)
    const p = s ? get(priceKey(s)) : undefined
    return p && p !== 'error' ? (p.lowest ?? p.price) : undefined
  }
  const lines = veiled
    .map((v) => ({ ...v, slug: veiledSlug(v.type), low: lowestOf(v.type) }))
    .sort((a, b) => b.count * (b.low ?? 0) - a.count * (a.low ?? 0))
  const sum = lines.reduce((n, l) => n + (l.low ? l.count * l.low : 0), 0)
  const main = document.querySelector('main')

  return (
    <>
      <button
        ref={btn}
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        // same classes as FiltersButton
        className={`nc-quiet flex items-center gap-2 border px-3 py-2 text-sm font-bold !normal-case !tracking-normal hover:border-cyan-300 ${
          open ? 'border-cyan-300 bg-cyan-400/10' : 'border-cyan-400/60 bg-black/40'
        }`}
      >
        Veiled ({total}) ▾
      </button>
      {open &&
        pos &&
        main &&
        createPortal(
          <section
            ref={panel}
            style={{ position: 'fixed', left: pos.left, top: pos.top, zIndex: 10000 }}
            className="min-w-72 border border-cyan-400/60 bg-[#170710] py-1 text-sm !normal-case !tracking-normal"
          >
            {lines.map((l) => (
              <div key={l.type} className="flex items-center gap-3 px-3 py-1.5 text-white/90">
                {l.slug ? (
                  // the right panel's Buy / Sell tab opens on this (App listens)
                  <button
                    onClick={() => {
                      setOpen(false)
                      window.dispatchEvent(
                        new CustomEvent('toxicframe:compare', { detail: { slug: l.slug } })
                      )
                    }}
                    title="Open in Buy / Sell"
                    className="nc-quiet flex-1 whitespace-nowrap border-0 bg-transparent p-0 text-left !normal-case !tracking-normal hover:text-[#6fd0d6]"
                  >
                    {l.type} riven
                  </button>
                ) : (
                  <span className="flex-1 whitespace-nowrap">{l.type} riven</span>
                )}
                <b className="text-violet-300">×{l.count}</b>
                <span className="flex w-16 items-center justify-end gap-1">
                  {l.low ? (
                    <>
                      {l.low}
                      <PlatIcon size={14} />
                    </>
                  ) : l.low === undefined && l.slug ? (
                    '…'
                  ) : (
                    '—'
                  )}
                </span>
                {l.slug && (
                  <a
                    href={`https://warframe.market/items/${l.slug}`}
                    target="_blank"
                    rel="noreferrer"
                    title="Open on warframe.market"
                    className="text-cyan-300 hover:text-cyan-100"
                  >
                    <Icon name="external" />
                  </a>
                )}
              </div>
            ))}
            <div className="mt-1 flex items-center justify-between border-t border-cyan-400/30 px-3 pt-1.5 font-bold">
              <span>Total ≈</span>
              <span className="flex items-center gap-1">
                {sum}
                <PlatIcon size={14} />
              </span>
            </div>
          </section>,
          main
        )}
    </>
  )
}
