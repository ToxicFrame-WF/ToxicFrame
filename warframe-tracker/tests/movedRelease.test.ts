import { test } from 'node:test'
import assert from 'node:assert/strict'
import { pickTauriRelease } from '../src/main/movedRelease.ts'

const asset = { name: 'ToxicFrame_0.2.0_x64-setup.exe' }
const rel = (o: object): object => ({ html_url: 'https://github.com/x/r', assets: [asset], ...o })

test('pickTauriRelease', () => {
  assert.equal(pickTauriRelease([]), null)
  assert.equal(pickTauriRelease(null), null)
  assert.equal(pickTauriRelease([rel({ draft: true })]), null)
  assert.equal(pickTauriRelease([rel({ prerelease: true })]), null)
  assert.equal(pickTauriRelease([rel({ assets: [{ name: 'ToxicFrame-0.1.0-setup.exe' }] })]), null)
  assert.equal(pickTauriRelease([rel({ prerelease: true }), rel({})]), 'https://github.com/x/r')
})
