// Which world-state rewards the player asked to hear about, and which of them are new.
// Free of React and `window` so it can move to the backend with its area.
interface RewardCfg {
  notify: boolean
  catalysts: boolean
  reactors: boolean
  exilus: boolean
  parts: string[]
}

export const SEEN_CAP = 300

const escapeRegex = (t: string): string => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

export function patternsFor(cfg: RewardCfg): RegExp[] {
  const out: RegExp[] = []
  if (cfg.catalysts) out.push(/orokin catalyst/i)
  if (cfg.reactors) out.push(/orokin reactor/i)
  if (cfg.exilus) out.push(/exilus (\w+ )?adapter/i) // Exilus Adapter, Exilus Warframe/Weapon Adapter
  for (const p of cfg.parts) out.push(new RegExp(escapeRegex(p), 'i'))
  return out
}

export interface RewardMatch {
  entry: RewardEntry
  hits: string[]
}

export function rewardMatches(entries: RewardEntry[], cfg: RewardCfg): RewardMatch[] {
  const patterns = patternsFor(cfg)
  if (!patterns.length) return []
  return entries
    .map((e) => ({ entry: e, hits: e.rewards.filter((r) => patterns.some((p) => p.test(r))) }))
    .filter((m) => m.hits.length > 0)
}

// seen = null on the very first run: what is already up is recorded without an alert.
// With notify off it is still recorded, so turning it on later announces nothing already up.
export function rewardsToNotify(
  entries: RewardEntry[],
  cfg: RewardCfg,
  seen: string[] | null
): { notify: RewardMatch[]; seen: string[] } {
  const present = new Set(entries.map((e) => e.id))
  const kept = (seen ?? []).filter((id) => present.has(id)) // prune: a reused id can alert again
  const fresh = rewardMatches(entries, cfg).filter((m) => !kept.includes(m.entry.id))
  return {
    notify: seen && cfg.notify ? fresh : [],
    seen: [...kept, ...fresh.map((m) => m.entry.id)].slice(-SEEN_CAP)
  }
}
