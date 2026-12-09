// Backend copy (ADR 0003): your local calendar day as "YYYY-MM-DD"; decides which day row a stats
// snapshot goes to. The renderer keeps its own copy in localDay.ts.
export const localDay = (d = new Date()): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
