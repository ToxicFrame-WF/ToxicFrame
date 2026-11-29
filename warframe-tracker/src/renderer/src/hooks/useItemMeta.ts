import { useEffect, useState } from 'react'
import { itemMeta } from '../apiCache'

export function useItemMeta(): ItemMeta {
  const [meta, setMeta] = useState<ItemMeta>({})
  useEffect(() => {
    const request = itemMeta()
    request.then(setMeta)
  }, [])
  return meta
}
