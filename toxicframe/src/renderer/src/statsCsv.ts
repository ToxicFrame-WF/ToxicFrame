// Stats CSV export: trades and balance history as Excel-friendly CSV (UTF-8 with BOM).
import type { Trade } from './tradeStats'

const BOM = String.fromCharCode(0xfeff) // byte order mark, so Excel reads UTF-8

export function csvField(v: string | number | undefined): string {
  let s = v === undefined ? '' : String(v)
  if (typeof v === 'string' && /^[=+\-@]/.test(s)) s = `'${s}` // spreadsheet formula injection
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

type Cell = string | number | undefined

const toCsv = (rows: Cell[][]): string =>
  BOM + rows.map((r) => r.map(csvField).join(',')).join('\r\n') + '\r\n'

const p2 = (n: number): string => String(n).padStart(2, '0')
export const csvDate = (ms: number): string => {
  const d = new Date(ms)
  return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}`
}

// One row per trade, from its summary fields (imported and auto-tracked trades also carry
// gave/got lists, but name/quantity/platinum already describe the trade).
export function tradesCsv(trades: Trade[], nameOf: (id: string) => string | undefined): string {
  const rows: Cell[][] = [['Date', 'Type', 'Item', 'Quantity', 'Price each', 'Total', 'Trader']]
  for (const t of [...trades].sort((a, b) => a.at - b.at))
    rows.push([
      csvDate(t.at),
      t.type,
      t.name ?? nameOf(t.itemId) ?? t.itemId,
      t.quantity,
      t.platinum,
      Math.round(t.platinum * t.quantity),
      t.user
    ])
  return toCsv(rows)
}

const CURRENCIES = ['platinum', 'credits', 'ducats', 'endo', 'aya', 'vitus', 'steelEssence', 'kuva']

// Date + one column per currency; a currency missing on a day is an empty cell.
export function balanceCsv<D extends object>(days: Record<string, D>): string {
  const rows: Cell[][] = [['Date', ...CURRENCIES]]
  for (const day of Object.keys(days).sort()) {
    rows.push([day, ...CURRENCIES.map((c) => (days[day] as Record<string, number | undefined>)[c])])
  }
  return toCsv(rows)
}
