import { test } from 'node:test'
import assert from 'node:assert/strict'
import { csvField, tradesCsv, balanceCsv } from '../src/renderer/src/statsCsv.ts'

test('csvField quotes and guards formulas', () => {
  assert.equal(csvField('a,b'), '"a,b"')
  assert.equal(csvField('say "hi"'), '"say ""hi"""')
  assert.equal(csvField('=CMD()'), "'=CMD()")
  assert.equal(csvField(-5), '-5')
  assert.equal(csvField(undefined), '')
})

test('tradesCsv: BOM, one row per trade, imported trades keep their price', () => {
  const at = new Date(2026, 11, 8, 14, 30).getTime()
  const csv = tradesCsv(
    [
      { at, type: 'sell', itemId: 'x', platinum: 10, quantity: 2, user: '+Bob' },
      {
        at,
        type: 'sell',
        itemId: '',
        name: 'Ash Prime Set',
        platinum: 60,
        quantity: 1,
        user: 'Ann',
        gave: [{ name: 'Ash Prime Set', count: 1 }],
        platGot: 60
      }
    ],
    () => 'Item X'
  )
  const lines = csv.split('\r\n')
  assert.ok(lines[0].startsWith(String.fromCharCode(0xfeff) + 'Date,'))
  assert.equal(lines[1], "2026-12-08 14:30,sell,Item X,2,10,20,'+Bob")
  assert.equal(lines[2], '2026-12-08 14:30,sell,Ash Prime Set,1,60,60,Ann')
})

test('balanceCsv leaves missing currencies empty', () => {
  const lines = balanceCsv({
    '2026-12-02': { platinum: 5 },
    '2026-12-01': { platinum: 1, kuva: 9 }
  }).split('\r\n')
  assert.equal(lines[1], '2026-12-01,1,,,,,,,9')
  assert.equal(lines[2], '2026-12-02,5,,,,,,,')
})
