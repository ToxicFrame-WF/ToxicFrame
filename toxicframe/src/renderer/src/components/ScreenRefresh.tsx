import { useState } from 'react'
import { createPortal } from 'react-dom'
import Icon from './Icon'

// A refresh button drawn in the page frame's header (top right), like the page-level status notes.
export default function ScreenRefresh({
  onClick,
  title = 'Reload'
}: {
  onClick: () => void
  title?: string
}): React.JSX.Element {
  const [head, setHead] = useState<Element | null>(null)
  return (
    <>
      <span
        ref={(el) => {
          const h = el?.closest('main')?.querySelector('.nc-screen-head') ?? null
          if (h !== head) setHead(h)
        }}
        className="hidden"
      />
      {head &&
        createPortal(
          <button
            onClick={onClick}
            title={title}
            // pushed right only when no header control already is (Analytics' period buttons)
            className="nc-quiet ml-auto self-center border border-white/15 px-2.5 py-2 text-slate-300 hover:text-white [.ml-auto~&]:ml-0"
          >
            <Icon name="refresh" />
          </button>,
          head
        )}
    </>
  )
}
