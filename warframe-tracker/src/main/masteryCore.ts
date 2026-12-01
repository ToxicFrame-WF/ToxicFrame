// A Prime item is vaulted when every relic that drops one of its parts is vaulted.
// Part names are "<item> <part>" ("Saryn Prime Chassis Blueprint"); the item itself may be a reward.
export function vaultedItems(
  primeNames: string[],
  relics: { vaulted: boolean; rewards: { item: string }[] }[]
): Set<string> {
  const out = new Set<string>()
  for (const name of primeNames) {
    // no relic at all also counts (Excalibur, Lato, Skana Prime …: not obtainable), as @wfcd had it
    let allVaulted = true
    for (const r of relics)
      for (const rw of r.rewards) {
        const it = rw.item.replace(/^\d+X /i, '')
        if ((it === name || it.startsWith(name + ' ')) && !r.vaulted) allVaulted = false
      }
    if (allVaulted) out.add(name)
  }
  return out
}

// Not separate mastery items: Conclave copies of the zaw strikes, and the whole Moa/Hound (their
// heads are the items that give mastery).
export const countsForMastery = (uniqueName: string): boolean =>
  !/\/PvPVariant|\/(MoaPetPowerSuit|ZanukaPet[A-C]PowerSuit)$/.test(uniqueName)

// the catalog keeps the "<ARCHWING> " tag the game puts in front of some names
export const cleanName = (name: string): string => name.replace(/^<ARCHWING>\s*/, '')
