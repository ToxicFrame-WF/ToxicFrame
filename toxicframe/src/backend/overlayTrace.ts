import type { Rgb } from './screenDetect'

// Overlay debug trace: one line per screen-watch tick, written only while the pref is on.
// Pure text builders; overlayFlow does the file write. Lines carry no account data.

export type TraceInput = {
  at: Date
  colors?: Record<string, Rgb | undefined>
  screen?: string
  hint: string | null
  prev: string
  misses: number
  outcome: string
}

const rgb = (c: Rgb | undefined): string => (c ? c.map((n) => Math.round(n)).join(',') : '-')

export function traceLine(t: TraceInput): string {
  const cols = t.colors
    ? Object.keys(t.colors)
        .map((k) => `${k}=${rgb(t.colors?.[k])}`)
        .join(' ')
    : '-'
  return (
    `${t.at.toISOString()} colors[${cols}] screen=${t.screen ?? '-'} hint=${t.hint ?? '-'} ` +
    `prev=${t.prev} misses=${t.misses} -> ${t.outcome}`
  )
}

export const TRACE_CAP = 1_000_000

/** The file text after adding a line: cleared first when it is already past the cap. */
export const appendCapped = (old: string, line: string): string =>
  `${old.length > TRACE_CAP ? '' : old}${line}\n`
