// Profile pop-up craft counts. Built items sit in MiscItems, blueprints in Recipes (names
// checked against browse.wf's export; DE's StoreItems prefix is stripped).
const M = '/Lotus/Types/Items/MiscItems/'
const R = '/Lotus/Types/Recipes/Components/'

export type CraftCount = { built: number; blueprints: number }
export type CraftCounts = Record<
  'forma' | 'reactor' | 'catalyst' | 'exilusFrame' | 'exilusWeapon',
  CraftCount
>

const NAMES: Record<keyof CraftCounts, string> = {
  forma: 'Forma',
  reactor: 'OrokinReactor',
  catalyst: 'OrokinCatalyst',
  exilusFrame: 'UtilityUnlocker',
  exilusWeapon: 'WeaponUtilityUnlocker'
}

export const CRAFT_KEYS = Object.keys(NAMES) as (keyof CraftCounts)[]
export const craftUniqueName = (k: keyof CraftCounts): string => M + NAMES[k]

export function craftCounts(raw: Record<string, unknown> | undefined): CraftCounts {
  const count = (key: string, id: string): number => {
    const list = raw?.[key]
    if (!Array.isArray(list)) return 0
    let n = 0
    for (const e of list as { ItemType?: string; ItemCount?: number }[])
      if (e?.ItemType?.replace('/Lotus/StoreItems/', '/Lotus/') === id)
        n += typeof e.ItemCount === 'number' ? e.ItemCount : 0
    return n
  }
  const out = {} as CraftCounts
  for (const k of Object.keys(NAMES) as (keyof CraftCounts)[])
    out[k] = {
      built: count('MiscItems', M + NAMES[k]),
      blueprints: count('Recipes', R + NAMES[k] + 'Blueprint')
    }
  return out
}
