import { test } from 'node:test'
import assert from 'node:assert/strict'
import { veiledSlug } from '../src/renderer/src/veiledRiven.ts'

test('veiledSlug maps riven types to warframe.market slugs', () => {
  assert.equal(veiledSlug('Rifle'), 'rifle_riven_mod_veiled')
  assert.equal(veiledSlug('Modular Melee'), 'zaw_riven_mod_veiled')
  assert.equal(veiledSlug('Modular Pistol'), 'kitgun_riven_mod_veiled')
  assert.equal(veiledSlug('Arch-gun'), 'archgun_riven_mod_veiled')
  assert.equal(veiledSlug('Sentinel'), 'companion_weapon_riven_mod_veiled')
  assert.equal(veiledSlug('Riven'), undefined)
})
