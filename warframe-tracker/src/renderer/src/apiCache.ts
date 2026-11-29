// Big, fixed game-data lists from the main process, requested once per session and shared by
// every page. (Each page kept its own copy before, so the first visit to every page paid for
// the same transfer again, and the Relic planner fetched all relics on every visit.)
// `bad` marks a result that means "failed" (empty/null), which is also tried again next time.
export const once = <T>(load: () => Promise<T>, bad?: (v: T) => boolean): (() => Promise<T>) => {
  let p: Promise<T> | null = null
  return () => {
    const mine: Promise<T> = (p ??= load()
      .then((v) => {
        if (bad?.(v) && p === mine) p = null
        return v
      })
      .catch((e) => {
        if (p === mine) p = null // a failed load is tried again next time
        throw e
      }))
    return mine
  }
}

export const relics = once(() => window.api.getRelics())
export const masteryCatalog = once(() => window.api.getMasteryCatalog())
export const craftables = once(() => window.api.getCraftables())
export const recipeMap = once(() => window.api.getRecipeMap())
export const inventoryMeta = once(() => window.api.getInventoryMeta())
export const archonShards = once(() => window.api.getArchonShards())
export const masteryIcons = once(() => window.api.getMasteryIcons())
export const resourceCatalog = once(() => window.api.getResourceCatalog())
export const rivenData = once(() => window.api.getRivenData())
export const rivenGrades = once(() => window.api.getRivenGrades())
export const rivenCatalog = once(() => window.api.getRivenCatalog())

const empty = (v: object): boolean => Object.keys(v).length === 0
export const itemMeta = once(() => window.api.getItemMeta(), empty)
export const planetIcons = once(() => window.api.getPlanetIcons(), empty)
export const starchartData = once(
  () => window.api.getStarchartData(),
  (v) => !v
)
export const voidTraceIcon = once(
  () => window.api.getVoidTraceIcon().catch(() => null),
  (v) => !v
)
export const syndicateShop = once(() => window.api.getSyndicateShop(), empty)
