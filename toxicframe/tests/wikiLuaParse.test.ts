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

test('weapon entries get Class as kind and one mode per attack with damage', async () => {
  const d = buildWikiData({
    'Weapons/primary': `return { Acc = { InternalName = "/Lotus/W/Acc", Class = "Rifle", Attacks = {
      { AttackName = "Rocket Impact", CritChance = 0.34, CritMultiplier = 3, StatusChance = 0.18, FireRate = 10, Damage = { Impact = 44 } },
      { AttackName = "Rocket Explosion", Damage = { Puncture = 42.4, Slash = 10.6 } },
      { AttackName = "Empty", Damage = {} } } } }`
  })
  const w = d.weapons['/Lotus/W/Acc']
  assert.equal(w.kind, 'Rifle')
  assert.deepEqual(w.attacks?.[0], {
    name: 'Rocket Impact',
    crit: 34,
    critMult: 3,
    status: 18,
    fireRate: 10,
    damage: { impact: 44 }
  })
  const { attackModes } = await import('../src/backend/weaponStats.ts')
  assert.equal(attackModes(w.attacks, {}).length, 2)
})

test('builds mods, frames and weapons from the fixtures', () => {
  const d = buildWikiData({
    Mods: fx('Mods.lua'),
    Warframes: fx('Warframes.lua'),
    'Weapons/primary': fx('Weapons-primary.lua'),
    Arcane: 'broken {{{'
  })
  const link = d.mods['/Lotus/Powersuits/Trinity/LinkAugmentCard']
  assert.equal(link.image, 'https://wiki.warframe.com/images/AbatingLinkMod.png')
  assert.equal(link.link, 'https://wiki.warframe.com/w/Abating_Link')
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
  const { attacks, kind, ...ax } = d.weapons['/Lotus/Weapons/Lasria/AK47/TC2024AK47Weapon']
  assert.equal(kind, 'Rifle')
  assert.ok(attacks?.length)
  assert.deepEqual(ax, {
    polarities: ['madurai', 'madurai'],
    exilus: 'madurai',
    link: 'https://wiki.warframe.com/w/AX-52',
    image: 'https://wiki.warframe.com/images/AX-52.png' // picture fallback when browse.wf has none
  })
})

test('mods keep the wiki fields the catalog fills gaps from', () => {
  const d = buildWikiData({
    Mods: `return { ["Cold Front"] = { BaseDrain = 6, Description = "Snow Globe", Image = "C.png", InternalName = "/Lotus/Powersuits/Frost/IceShieldAugment2Card", IsAbilityAugment = true, MaxRank = 3, Name = "Cold Front", Polarity = "Zenurik", Rarity = "Rare", Tradable = true, Type = "Frost" } }`
  })
  assert.deepEqual(d.mods['/Lotus/Powersuits/Frost/IceShieldAugment2Card'], {
    image: 'https://wiki.warframe.com/images/C.png',
    name: 'Cold Front',
    tradable: true,
    rarity: 'Rare',
    polarity: 'zenurik',
    baseDrain: 6,
    maxRank: 3,
    description: 'Snow Globe',
    type: 'Frost',
    augment: true
  })
})
