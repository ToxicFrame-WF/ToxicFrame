// The price to list at to undercut the lowest seller by pct percent (0 = match the lowest).
export function undercutTarget(lowest: number, pct: number, floor = 1): number {
  const t = pct > 0 ? Math.min(lowest - 1, Math.floor(lowest * (1 - pct / 100))) : lowest
  return Math.max(1, floor, t)
}

export const MIN_RAISE = 2

// The price to raise a sell order to (the undercut target), or null when that gains under MIN_RAISE.
export function raiseTarget(price: number, lowest: number, pct: number): number | null {
  const t = pct > 0 ? undercutTarget(lowest, pct) : Math.max(1, lowest - 1) // 0 %: 1p under
  return t - price >= MIN_RAISE ? t : null
}
