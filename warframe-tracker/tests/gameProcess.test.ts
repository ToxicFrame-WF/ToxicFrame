import { test } from 'node:test'
import assert from 'node:assert/strict'
import { setPlatform } from '../src/main/platform/platform.ts'
import type { Platform } from '../src/main/platform/platform.ts'
import { isWarframeRunning } from '../src/main/gameProcess.ts'

test('isWarframeRunning asks the platform once for concurrent callers', async () => {
  const asked: string[][] = []
  setPlatform({
    isProcessRunning: async (names: string[]) => {
      asked.push(names)
      return true
    }
  } as unknown as Platform)
  const [a, b] = await Promise.all([isWarframeRunning(), isWarframeRunning()])
  assert.equal(a, true)
  assert.equal(b, true)
  assert.deepEqual(asked, [['Warframe.x64.exe']])
})
