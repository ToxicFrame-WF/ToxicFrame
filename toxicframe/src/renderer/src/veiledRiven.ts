// warframe.market slug of a veiled riven, from the type string parseRivens returns.
const SLUG: Record<string, string> = {
  rifle: 'rifle',
  shotgun: 'shotgun',
  pistol: 'pistol',
  melee: 'melee',
  'modular melee': 'zaw',
  'modular pistol': 'kitgun',
  'arch-gun': 'archgun',
  // shortcut: companion raw name unseen in real data; both guesses mapped, check on a real inventory
  sentinel: 'companion_weapon',
  companion: 'companion_weapon'
}

export function veiledSlug(type: string): string | undefined {
  const s = SLUG[type.toLowerCase()]
  return s && `${s}_riven_mod_veiled`
}
