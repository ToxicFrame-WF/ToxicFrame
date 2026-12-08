export interface FissureRule {
  kind: 'any' | 'normal' | 'hard' | 'storm'
  tier: string // '' = any
  mission: string // '' = any
}

export const FISSURE_TIERS = ['Lith', 'Meso', 'Neo', 'Axi', 'Requiem', 'Omnia']
// the game's own names (worldstate mission dictionary, checked 2026-12-08); Railjack types
// (Skirmish, Volatile, Orphix) only come as Void Storms
export const FISSURE_MISSIONS = [
  'Alchemy',
  'Assault',
  'Capture',
  'Defection',
  'Defense',
  'Disruption',
  'Excavation',
  'Exterminate',
  'Hijack',
  'Hive',
  'Infested Salvage',
  'Interception',
  'Mobile Defense',
  'Rescue',
  'Sabotage',
  'Spy',
  'Survival',
  'Void Armageddon',
  'Void Cascade',
  'Void Flood'
]

export function matches(rule: FissureRule, f: WorldFissure): boolean {
  const kind = f.isStorm ? 'storm' : f.isHard ? 'hard' : 'normal'
  return (
    (rule.kind === 'any' || rule.kind === kind) &&
    (!rule.tier || rule.tier.toLowerCase() === f.tier.toLowerCase()) &&
    (!rule.mission || rule.mission.toLowerCase() === f.missionType.toLowerCase())
  )
}

export function toNotify(
  rules: FissureRule[],
  fissures: WorldFissure[],
  fired: string[],
  now: number
): WorldFissure[] {
  return fissures.filter(
    (f) => !fired.includes(f.id) && Date.parse(f.expiry) > now && rules.some((r) => matches(r, f))
  )
}

const KIND_LABEL = { any: 'Any type', normal: 'Normal', hard: 'Steel Path', storm: 'Void Storm' }

export function ruleLabel(r: FissureRule): string {
  const mission = r.kind === 'storm' ? [] : [r.mission || 'any mission']
  return [KIND_LABEL[r.kind], r.tier || 'any relic', ...mission].join(' · ')
}
