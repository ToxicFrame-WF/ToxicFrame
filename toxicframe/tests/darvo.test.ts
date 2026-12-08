import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseDarvo } from '../src/backend/worldMath.ts'

const L = { itemName: (p: string) => p.split('/').pop() ?? p, itemImage: () => undefined }
const at = (ms: number): object => ({ $date: { $numberLong: String(ms) } })

test('parseDarvo reads the live deal', () => {
  const ws = {
    DailyDeals: [
      {
        StoreItem: '/Lotus/StoreItems/Weapons/Soma',
        Activation: at(1000),
        Expiry: at(9000),
        Discount: 30,
        OriginalPrice: 100,
        SalePrice: 70,
        AmountTotal: 50,
        AmountSold: 12
      }
    ]
  }
  const d = parseDarvo(ws, L, 5000)
  assert.equal(d?.name, 'Soma')
  assert.equal(d?.salePrice, 70)
  assert.equal(d?.discount, 30)
  assert.equal(d?.total, 50)
  assert.equal(d?.sold, 12)
  assert.equal(d?.expiry, new Date(9000).toISOString())
  assert.equal(parseDarvo(ws, L, 10000), undefined)
})

test('parseDarvo accepts unset fields and a missing list', () => {
  assert.equal(parseDarvo({}, L), undefined)
  const d = parseDarvo({ DailyDeals: [{ StoreItem: '/a/B' }] }, L)
  assert.equal(d?.salePrice, 0)
  assert.equal(d?.expiry, '')
})
