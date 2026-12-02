import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFully } from '../src/backend/readFully.ts'

test('readFully keeps reading after short reads', () => {
  const src = Buffer.from('abcdefgh')
  const short = ((_fd: number, buf: Buffer, off: number, len: number, pos: number): number => {
    const n = Math.min(3, len)
    src.copy(buf, off, pos, pos + n)
    return n
  }) as unknown as typeof import('fs').readSync
  const buf = Buffer.alloc(8)
  assert.equal(readFully(0, buf, 0, short), 8)
  assert.equal(buf.toString(), 'abcdefgh')
})

test('readFully stops at end of file', () => {
  const eof = (() => 0) as unknown as typeof import('fs').readSync
  assert.equal(readFully(0, Buffer.alloc(4), 0, eof), 0)
})
