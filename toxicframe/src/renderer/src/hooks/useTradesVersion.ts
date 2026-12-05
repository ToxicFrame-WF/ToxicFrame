import { useEffect, useState } from 'react'

// A counter that goes up whenever the trade log changes (or refresh() is called); use it as an
// effect dependency to reload trade data.
export function useTradesVersion(): [number, () => void] {
  const [v, setV] = useState(0)
  useEffect(() => window.api.onTradesChanged(() => setV((n) => n + 1)), [])
  return [v, () => setV((n) => n + 1)]
}
