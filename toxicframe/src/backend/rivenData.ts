import { derived, readExport } from './browseExports'

// Numbers needed to turn a riven's raw rolls into percentages, from the game files as published by
// browse.wf: each riven type's base value per stat. Cut down to those numbers, rebuilt when
// the files change. (Dispositions were retired: every weapon is 1.2 now, see rivens.ts.)
const BACKOFF = 10 * 60 * 1000 // after a failed load
const MEMORY_AGE = 60 * 60 * 1000 // then ask the shared files again

export interface RivenData {
  values: Record<string, Record<string, number>> // riven unique name -> stat tag -> base value
  affix: Record<string, [string, string]> // stat tag -> [name prefix, name suffix], e.g. ['acri', 'tis']
}

async function build(): Promise<RivenData> {
  const data: RivenData = { values: {}, affix: {} }
  const upgrades = await readExport<
    Record<
      string,
      {
        upgradeEntries?: {
          tag?: string
          prefixTag?: string
          suffixTag?: string
          upgradeValues?: { value?: number }[]
        }[]
      }
    >
  >('ExportUpgrades')
  for (const [id, u] of Object.entries(upgrades)) {
    if (!/\/Randomized\/.*RandomModRare$/.test(id) || !u.upgradeEntries) continue
    data.values[id] = Object.fromEntries(
      u.upgradeEntries
        .filter((e) => e.tag && typeof e.upgradeValues?.[0]?.value === 'number')
        .map((e) => [e.tag!, e.upgradeValues![0].value!])
    )
  }
  const dict = await readExport<Record<string, string>>('dict.en')
  for (const u of Object.values(upgrades))
    for (const e of u.upgradeEntries ?? [])
      if (e.tag && e.prefixTag && e.suffixTag && dict[e.prefixTag] && dict[e.suffixTag])
        data.affix[e.tag] = [dict[e.prefixTag], dict[e.suffixTag]]
  return data
}

const EMPTY: RivenData = { values: {}, affix: {} }
let mem: { at: number; data: RivenData } | null = null

// Rebuilt only when ExportUpgrades or dict.en changed; a failure is remembered for ten minutes.
export async function getRivenData(): Promise<RivenData> {
  if (mem && Date.now() - mem.at < (mem.data === EMPTY ? BACKOFF : MEMORY_AGE)) return mem.data
  try {
    const data = await derived('riven-values-3.json', ['ExportUpgrades', 'dict.en'], build)
    mem = { at: Date.now(), data }
    return data
  } catch (e) {
    console.error('Riven data unavailable:', e)
    mem = { at: Date.now(), data: EMPTY }
    return EMPTY
  }
}
