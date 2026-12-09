// Display text for plan odds; the odds rules live in src/backend/rivenPlan.ts
export const oddsText = (o?: { cycles: number; kuva: number }): string =>
  o
    ? `≈1 in ${o.cycles < 10 ? o.cycles.toFixed(1) : Math.round(o.cycles)} cycles · ~${(o.kuva / 1000).toFixed(o.kuva < 10000 ? 1 : 0)}k kuva`
    : ''
