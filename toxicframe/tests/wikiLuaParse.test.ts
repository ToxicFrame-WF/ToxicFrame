import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { buildWikiData, parseLuaTable } from '../src/backend/wikiLuaParse.ts'

const fx = (n: string): string =>
  readFileSync(new URL(`./fixtures/wiki/${n}`, import.meta.url), 'utf8')

test('parses nested tables, keys, escapes, comments and skips unreadable values', () => {
  const t = parseLuaTable(
    `-- c\nlocal x = {\n a = 1, ["b c"] = { "x", 'y\n' }, --[[ { ]] d = true, e = nil, f = f(1, {2}), g = -2.5, h = "a" .. b, [[long]]\n}`
  )
  assert.deepEqual(t, { a: 1, 'b c': ['x', 'y\n'], d: true, e: null, g: -2.5 })
})

test('garbage input does not throw', () => {
  assert.equal(parseLuaTable('no table here'), null)
  assert.doesNotThrow(() => parseLuaTable('return { a = { b = '))
})

test('builds mods, frames and weapons from the fixtures', () => {
  const d = buildWikiData({
    Mods: fx('Mods.lua'),
    Warframes: fx('Warframes.lua'),
    'Weapons/primary': fx('Weapons-primary.lua'),
    Arcane: 'broken {{{'
  })
  assert.deepEqual(d.mods['/Lotus/Powersuits/Trinity/LinkAugmentCard'], {
    image: 'https://wiki.warframe.com/images/AbatingLinkMod.png',
    link: 'https://wiki.warframe.com/w/Abating_Link'
  })
  // StoreItems prefix dropped; the apostrophe survives; the unparseable field is skipped
  assert.equal(
    d.mods['/Lotus/Upgrades/Mods/Amars'].link,
    "https://wiki.warframe.com/w/Amar's_Anguish"
  )
  assert.equal(d.mods['/Lotus/NoLink'], undefined)
  assert.deepEqual(d.frames['/Lotus/Powersuits/Ninja/Ninja'].polarities, ['madurai', 'madurai'])
  assert.equal(d.frames['/Lotus/Powersuits/Ninja/Ninja'].aura, 'madurai')
  // "none" means no exilus slot
  assert.deepEqual(d.frames['/Lotus/Powersuits/Ninja/AshPrime'], {
    polarities: ['madurai', 'vazarin'],
    aura: 'madurai',
    link: 'https://wiki.warframe.com/w/Ash_Prime'
  })
  assert.deepEqual(d.weapons['/Lotus/Weapons/Lasria/AK47/TC2024AK47Weapon'], {
    polarities: ['madurai', 'madurai'],
    exilus: 'madurai',
    link: 'https://wiki.warframe.com/w/AX-52',
    image: 'https://wiki.warframe.com/images/AX-52.png' // picture fallback when browse.wf has none
  })
})
