import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  mergeWares,
  noteLabel,
  parseWares,
  wikiWaresDue,
  type Ware
} from '../src/backend/wikiWaresParse.ts'

const text = readFileSync(new URL('./fixtures/wiki/nightcap-offers.txt', import.meta.url), 'utf8')
const DAY = 24 * 60 * 60 * 1000

test('parses Nightcap offers, drops posters and Captura', () => {
  const w = parseWares(text, 'Fergolyte')
  const names = w.map((x) => x[0])
  assert.ok(!names.some((n) => /Poster|Scene/.test(n)))
  assert.deepEqual(
    w.find((x) => x[0] === 'Shooms'),
    ['Shooms', '', 25, 2, 'Shooms.png', 'Fergolyte']
  )
  assert.equal(w.find((x) => x[0] === 'Onemind')?.[2], 25)
  assert.equal(w.find((x) => x[0] === 'Arbucep Blueprint')?.[3], 3)
})

test('merge: parsed list wins per vendor and keeps the hand copy from; empty falls back', () => {
  const hand: Record<string, Ware[]> = {
    A: [['X', 'Y', 1, 1, 'x.png']],
    B: [['Z', '', 2, 2, 'z.png']]
  }
  const m = mergeWares({ A: [['X', '', 5, 1, 'x.png']], B: [] }, hand)
  assert.deepEqual(m.A, [['X', 'Y', 5, 1, 'x.png']])
  assert.deepEqual(m.B, hand.B)
})

test('merge: wiki spelling maps to the hand name; hand wares the page lacks are kept', () => {
  const hand: Record<string, Ware[]> = {
    A: [
      ['Astral Bond', 'Q', 1, 1, 'a.png'],
      ['Air Hockey Table', 'Decorations', 3, 2, 'h.png']
    ]
  }
  const m = mergeWares({ A: [['AstralBond', '', 7, 1, 'a.png']] }, hand)
  assert.deepEqual(m.A, [['Astral Bond', 'Q', 7, 1, 'a.png'], hand.A[1]])
})

test('parse: name without space before a bracket, scenes and inks dropped', () => {
  const w = [
    '{{SynOfferBox|B.png|Weapon|Bhisaj-Bal(Paris Prime)|20000|Rank 3: X}}',
    '{{SynOfferBox|S.png|Misc|Praghasa Throne Room Scene|5000|Rank 1: X}}',
    '{{SynOfferBox|I.png|Misc|Ligumi Ink|1000|Rank 1: X}}'
  ].join('\n')
  assert.deepEqual(
    parseWares(w).map((x) => x[0]),
    ['Bhisaj-Bal']
  )
})

test('refresh rule: weekly, daily for 5 days after a build label change', () => {
  const now = 100 * DAY
  assert.equal(wikiWaresDue(now, now - 6 * DAY, 0), false)
  assert.equal(wikiWaresDue(now, now - 7 * DAY, 0), true)
  assert.equal(wikiWaresDue(now, now - 2 * DAY, now - 3 * DAY), true)
  assert.equal(wikiWaresDue(now, now - 0.5 * DAY, now - 3 * DAY), false)
  assert.equal(wikiWaresDue(now, now - 2 * DAY, now - 6 * DAY), false) // weekly again
})

test('build label: first label is no change, a new one is', () => {
  const a = noteLabel({ label: '', changedAt: 0 }, 'L1', 50)
  assert.deepEqual(a, { label: 'L1', changedAt: 0 })
  assert.equal(noteLabel(a, 'L1', 60), a)
  assert.deepEqual(noteLabel(a, 'L2', 60), { label: 'L2', changedAt: 60 })
})
