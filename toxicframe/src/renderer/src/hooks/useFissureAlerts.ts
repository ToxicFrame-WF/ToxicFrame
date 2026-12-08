import { useEffect, useRef } from 'react'
import { useWorldState } from './useWorldState'
import { toNotify } from '../fissureAlerts'
import { getSettings, updateSettings } from '../settings'

// Notifies once per open fissure that matches a saved rule.
export function useFissureAlerts(): void {
  const ws = useWorldState() // the shared poll: no fetch loop of its own
  const wsRef = useRef(ws)
  useEffect(() => {
    wsRef.current = ws
  }, [ws])
  useEffect(() => {
    const tick = (): void => {
      const { rules, fired } = getSettings().fissureAlerts
      const list = wsRef.current?.fissures
      if (rules.length === 0 || !list) return
      const now = Date.now()
      const fresh = toNotify(rules, list, fired, now)
      if (fresh.length === 0) return
      for (const f of fresh) {
        // a storm's mission type is 'Void Storm' itself
        const what = f.isStorm
          ? `Void Storm ${f.tier}`
          : `${f.isHard ? 'Steel Path ' : ''}${f.tier} ${f.missionType}`
        window.api.notify({
          kind: 'fissure',
          title: `${what} fissure open`,
          body: `${f.node} · ${Math.max(1, Math.round((Date.parse(f.expiry) - now) / 60_000))} min left`,
          // Discord shows <t:…:R> as a live countdown in the reader's own time
          discord: `**${what} fissure open**
${f.node} · ends <t:${Math.round(Date.parse(f.expiry) / 1000)}:R>`
        })
      }
      const open = new Set(list.map((f) => f.id))
      updateSettings({
        fissureAlerts: {
          rules,
          fired: [...fired.filter((id) => open.has(id)), ...fresh.map((f) => f.id)]
        }
      })
    }
    tick()
    const t = setInterval(tick, 15_000)
    return () => clearInterval(t)
  }, [])
}
