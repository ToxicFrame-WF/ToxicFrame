import { useEffect, useRef } from 'react'
import { useWorldState } from './useWorldState'
import { CYCLES, shouldNotify } from '../cycleAlerts'
import { getSettings } from '../settings'

// Notifies a few minutes before a picked world-cycle state starts (once per start time).
export function useCycleAlerts(): void {
  const ws = useWorldState() // the shared poll: no fetch loop of its own
  const wsRef = useRef(ws)
  useEffect(() => {
    wsRef.current = ws
  }, [ws])
  useEffect(() => {
    const fired = new Set<string>()
    const bootAt = Date.now()

    const tick = (): void => {
      const { minutes, picks } = getSettings().cycleAlerts
      const ws = wsRef.current
      if (picks.length === 0 || !ws) return
      const now = Date.now()
      for (const c of CYCLES) {
        const cur = ws[c.key]
        if (!cur) continue
        for (const pick of picks) {
          const [key, state] = pick.split(':')
          if (key !== c.key || !shouldNotify(c.states, cur, state, minutes, now)) continue
          const id = `${pick}@${cur.expiry}`
          if (fired.has(id)) continue
          fired.add(id)
          const left = Date.parse(cur.expiry) - now
          if (now - bootAt < 30_000 && left < 30_000) continue // boot: skip about-to-start ones
          window.api.notify({
            kind: 'cycle',
            title: `${c.label} ${state} in ${Math.max(1, Math.round(left / 60_000))} min`,
            body: c.where,
            // Discord shows <t:…:R> as a live countdown in the reader's own time
            discord: `**${c.label} ${state}** <t:${Math.round(Date.parse(cur.expiry) / 1000)}:R>
${c.where}`
          })
        }
      }
    }

    tick()
    const t = setInterval(tick, 15_000)
    return () => clearInterval(t)
  }, [])
}
