import { useEffect, useState } from 'react'
import { planetIcons } from '../apiCache'

// Planet icon addresses (shared by every card, fetched once).
export function usePlanetIcons(): Record<string, string> {
  const [icons, setIcons] = useState<Record<string, string>>({})
  useEffect(() => {
    const request = planetIcons()
    request.then(setIcons).catch(() => {})
  }, [])
  return icons
}
