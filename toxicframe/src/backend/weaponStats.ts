// Per attack-mode stats for the item detail window (attacks come from the wiki weapon data).
export interface AttackMode {
  name: string
  crit?: number // percent
  critMult?: number
  status?: number // percent
  fireRate?: number
  damage: Record<string, number>
}

/** One mode per listed attack; a weapon without any gets a single mode from its top-level numbers. */
export function attackModes(
  attacks: AttackMode[] | undefined,
  top: {
    crit?: number
    critMult?: number
    status?: number
    fireRate?: number
    damage?: Record<string, number>
  }
): AttackMode[] {
  const modes = (attacks ?? []).filter((a) => Object.keys(a.damage).length)
  return modes.length ? modes : [{ name: 'Attack', ...top, damage: top.damage ?? {} }]
}
