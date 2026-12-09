import { useEffect } from 'react'
import { useWorldState } from './useWorldState'
import { rewardsToNotify } from '../rewardAlerts'
import { getSettings } from '../settings'

const SEEN_KEY = 'toxicframe.rewardSeen'

function loadSeen(): string[] | null {
  try {
    const raw = localStorage.getItem(SEEN_KEY)
    return raw === null ? null : (JSON.parse(raw) as string[])
  } catch {
    return null
  }
}

// Desktop notification for each wanted reward (alerts, invasions, events) that is new; runs
// whenever the shared world state updates, whichever tab is open.
export function useRewardAlerts(): void {
  const ws = useWorldState() // the shared poll: no fetch loop of its own
  useEffect(() => {
    if (!ws?.rewardEntries) return
    const r = rewardsToNotify(ws.rewardEntries, getSettings().alerts, loadSeen())
    for (const m of r.notify) {
      window.api.notify({
        kind: 'reward',
        title: 'Warframe reward',
        body: `${m.hits.join(', ')} · ${m.entry.title}`
      })
    }
    try {
      localStorage.setItem(SEEN_KEY, JSON.stringify(r.seen))
    } catch {
      // not critical
    }
  }, [ws])
}
