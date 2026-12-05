import { useEffect, useState } from 'react'
import { useSettings } from '../settings'

// In-app toast for a trade auto-track just logged (top right, left of the right panel).
export default function TradeToast(): React.JSX.Element | null {
  const panel = useSettings().showRightPanel
  const [toast, setToast] = useState<{ title: string; body: string } | null>(null)
  useEffect(() => window.api.onTradeTracked(setToast), [])
  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), 8000)
    return () => clearTimeout(t)
  }, [toast])
  if (!toast) return null
  return (
    <div
      className={`nc-pop fixed top-24 z-[55] flex max-w-sm items-start gap-3 rounded-lg border border-emerald-400/80 bg-slate-900 px-4 py-3 shadow-[0_0_12px_rgba(52,211,153,0.45)] ${panel ? 'right-4 min-[1250px]:right-[27.75rem]' : 'right-4'}`}
    >
      <div className="min-w-0">
        <div className="font-semibold">{toast.title}</div>
        <div className="whitespace-pre-line text-sm text-slate-300">{toast.body}</div>
      </div>
      <button
        onClick={() => setToast(null)}
        aria-label="Close"
        className="text-slate-400 hover:text-white"
      >
        ✕
      </button>
    </div>
  )
}
