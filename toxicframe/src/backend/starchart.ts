// Star-chart mastery data from DE's public export (ExportRegions), used to score the player's
// completed nodes toward mastery rank. Read from the shared export file.
//
// Each regular node (nodeType 0) grants its masteryExp on first completion, and the same again on
// Steel Path. Junctions (nodeType 7) grant a flat amount each (their masteryExp is 0 in the export,
// so we use the community-known 1000), on normal and again on Steel Path.

import { platform, readJson } from './platform/platform'
import { derived, readExport } from './browseExports'
import { memoFor } from './memoFor'

const JUNCTION_XP = 1000

export interface StarchartData {
  // node id (matches a Missions "Tag") -> its mastery value and whether it is a junction
  nodes: Record<string, { xp: number; junction: boolean }>
  normalCount: number // regular nodes that grant mastery
  normalXpTotal: number // their summed masteryExp
  junctionCount: number
  junctionXpEach: number
}

let cache: StarchartData | null = null

function build(raw: Record<string, { nodeType?: number; masteryExp?: number }>): StarchartData {
  const nodes: StarchartData['nodes'] = {}
  let normalCount = 0
  let normalXpTotal = 0
  let junctionCount = 0
  for (const [id, n] of Object.entries(raw)) {
    if (n.nodeType === 0 && (n.masteryExp ?? 0) > 0) {
      nodes[id] = { xp: n.masteryExp ?? 0, junction: false }
      normalCount += 1
      normalXpTotal += n.masteryExp ?? 0
    } else if (n.nodeType === 7) {
      nodes[id] = { xp: JUNCTION_XP, junction: true }
      junctionCount += 1
    }
  }
  return { nodes, normalCount, normalXpTotal, junctionCount, junctionXpEach: JUNCTION_XP }
}

// Sync: the loaded data (getStarchartData fills it), else null.
export function peekStarchart(): StarchartData | null {
  return cache
}

export const getStarchartData = memoFor(
  async (): Promise<StarchartData | null> => {
    try {
      // the copy derived() saved on disk, so the data is there even when a refresh fails
      const d = (await readJson<{ data: StarchartData }>(platform().dataPath('starchart-2.json')))
        ?.data
      if ((d?.normalCount ?? 0) > 0) cache = d ?? null
    } catch {
      // unreadable: rebuilt below
    }
    try {
      const data = await derived(
        'starchart-2.json',
        ['ExportRegions'],
        async () => build(await readExport('ExportRegions')),
        (d) => d.normalCount > 0
      )
      return data.normalCount > 0 ? (cache = data) : null
    } catch {
      return cache // offline with nothing saved: null, the page falls back to node counts
    }
  },
  60 * 60 * 1000
) // re-checked hourly: derived() downloads only when the export is a week old
