import { platform } from './platform/platform'
import { rulesFromCsv, type GradeRule } from './rivenSheet'
import { cachedLoad } from './cachedLoad'

// Riven grade rules from the community sheet AlecaFrame also uses ("good/god rolls for selling",
// by 44bananas). One tab per weapon class; each row: weapon, wanted stats, acceptable negatives.
// Fetched as CSV and cached for a week. All tabs or nothing: a partial sheet would grade whole
// weapon classes as unknown, so a failed tab keeps the old copy and backs off for 10 minutes.
const SHEET = 'https://docs.google.com/spreadsheets/d/1zbaeJBuBn44cbVKzJins_E3hTDpnmvOk8heYN-G8yy8'
const TABS = ['0', '1505239276', '1413904270', '289737427', '965095749'] // primary … robotic
const MAX_AGE = 7 * 24 * 60 * 60 * 1000
const BACKOFF = 10 * 60 * 1000
const file = (): string => platform().dataPath('riven-grades-3.json')

type Rules = Record<string, GradeRule>

async function download(): Promise<Rules> {
  const rules: Rules = {}
  for (const gid of TABS) {
    const res = await platform().fetch(`${SHEET}/export?format=csv&gid=${gid}`)
    if (!res.ok) throw new Error(`grades tab ${gid} returned ${res.status}`)
    Object.assign(rules, rulesFromCsv(await res.text()))
  }
  if (!Object.keys(rules).length) throw new Error('grades sheet had no rules')
  return rules
}

export const getRivenGrades = cachedLoad<Rules>({
  download,
  readSaved: async () => {
    try {
      const text = await platform().readText(file())
      if (text === null) return null // nothing saved yet
      const s = JSON.parse(text) as { at: number; rules: Rules }
      return { at: s.at, data: s.rules }
    } catch {
      return null
    }
  },
  save: (s) => platform().writeTextAtomic(file(), JSON.stringify({ at: s.at, rules: s.data })),
  empty: {},
  maxAge: MAX_AGE,
  backoff: BACKOFF
})
