// EE.log lines of an Archimedea run (Elite Temporal and Elite Deep runs as a client, Dec 2026).
// Pure, for tests. Temporal is "HexConquest", Deep is "LabConquest".

export type ArchimedeaKind = 'deep' | 'temporal'
export interface ArchimedeaRun {
  kind: ArchimedeaKind
  elite: boolean
}

// tier of the last Archimedea mission the log named (0 normal, 1 Elite), null before any
export type ArchimedeaScan = { tier: number | null }
export const NEW_ARCHIMEDEA_SCAN: ArchimedeaScan = { tier: null }

const KIND = { Hex: 'temporal', Lab: 'deep' } as const

export function archimedeaLine(
  scan: ArchimedeaScan,
  line: string
): { scan: ArchimedeaScan; done: ArchimedeaRun | null } {
  // the mission JSON ("Set squad mission", "Client loaded" ...) ends with "hexTier":N / "labTier":N
  const tier = /SolNode\d+_(?:Hex|Lab)Conquest.*"(?:hex|lab)Tier":(\d+)/.exec(line)
  if (tier) return { scan: { tier: Number(tier[1]) }, done: null }
  const end = /(Hex|Lab)Conquest\.lua: Last mission on the chain, get out/.exec(line)
  if (end)
    return {
      scan: NEW_ARCHIMEDEA_SCAN,
      done: { kind: KIND[end[1] as 'Hex' | 'Lab'], elite: (scan.tier ?? 0) >= 1 }
    }
  return { scan, done: null }
}
