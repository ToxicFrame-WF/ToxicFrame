// Pure parsing of DE's Public Export (mod and arcane level stats). Electron-free for tests.
import { plainLotusPath } from './lotusPath.ts'
export type ModStats = Record<string, string[][]>

// Index lines look like `ExportUpgrades_en.json!00_<hash>` (the picture list has no `_en`):
// key by the file's base name.
export function parseIndex(text: string): Record<string, string> {
  const out: Record<string, string> = {}
  for (const line of text.split(/\r?\n/)) {
    const m = /^(\w+?)(?:_en)?\.json!/.exec(line.trim())
    if (m) out[m[1]] = line.trim()
  }
  return out
}

interface Entry {
  uniqueName?: string
  levelStats?: { stats?: string[] }[]
}

// DE's JSON can hold raw control characters inside strings, which JSON.parse rejects.
// eslint-disable-next-line no-control-regex
export const clean = (s: string): string => s.replace(/[\u0000-\u001f]/g, ' ')

function addAll(out: ModStats, json: string | undefined): void {
  if (!json) return
  const data = JSON.parse(clean(json)) as Record<string, Entry[] | undefined>
  for (const list of Object.values(data)) {
    for (const e of Array.isArray(list) ? list : []) {
      if (!e.uniqueName || !Array.isArray(e.levelStats)) continue
      out[plainLotusPath(e.uniqueName)] = e.levelStats.map((l) =>
        Array.isArray(l.stats) ? l.stats : []
      )
    }
  }
}

export function buildModStats(upgradesJson: string, arcanesJson?: string): ModStats {
  const out: ModStats = {}
  addAll(out, upgradesJson)
  addAll(out, arcanesJson)
  return out
}
