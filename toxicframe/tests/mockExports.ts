import type { mock } from 'node:test'

// Node 26 deprecates mock.module's `namedExports` for `exports`; CI still runs Node 24.
export const mockExports = (named: Record<string, unknown>): Parameters<typeof mock.module>[1] =>
  (Number(process.versions.node.split('.')[0]) >= 26
    ? { exports: named }
    : { namedExports: named }) as Parameters<typeof mock.module>[1]
