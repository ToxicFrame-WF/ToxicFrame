// Usage: node scripts/record-eelog.ts <name> [path-to-EE.log]
// Keeps only lines the arbitration/game-event parsers react to, scrubs the player name and ids,
// and writes tests/fixtures/eelog/<name>.log for tests/eelogReplay.test.ts.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { arbiEventFromLine } from '../src/backend/arbiParse.ts'
import { gameEventFromLine } from '../src/backend/gameEvents.ts'

const [name, path = join(process.env.LOCALAPPDATA ?? '', 'Warframe', 'EE.log')] =
  process.argv.slice(2)
if (!name || !/^[\w-]+$/.test(name)) {
  console.error('usage: node scripts/record-eelog.ts <name> [path]')
  process.exit(1)
}
const lines = readFileSync(path, 'utf8').split(/\r?\n/)
// the logged-in account name, plus the name in "VoidProjections: <name> gets reward"
const names = new Set<string>()
for (const l of lines) {
  const m = /Logged in (\S+)/.exec(l) ?? /VoidProjections: (\S+) gets reward/.exec(l)
  if (m) names.add(m[1].replace(/\W+$/, ''))
}
const esc = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const nameRe = names.size ? new RegExp(`${[...names].map(esc).join('|')}`, 'g') : null
const kept = lines
  .filter((l) => arbiEventFromLine(l) || gameEventFromLine(l))
  .map((l) => {
    l = l.replace(/\b[0-9a-f]{24}\b/gi, '0'.repeat(24))
    return nameRe ? l.replace(nameRe, 'PLAYER') : l
  })
mkdirSync('tests/fixtures/eelog', { recursive: true })
writeFileSync(`tests/fixtures/eelog/${name}.log`, kept.join('\n') + '\n')
console.log(`${name}: kept ${kept.length} of ${lines.length} lines, scrubbed ${names.size} name(s)`)
