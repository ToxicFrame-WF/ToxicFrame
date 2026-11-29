/** Share one answer between callers that ask within `ms` of each other (and while one is in flight). */
export function shortCache<T>(ask: () => Promise<T>, ms: number, now = Date.now): () => Promise<T> {
  let at = -Infinity
  let p: Promise<T> | null = null
  return () => {
    if (!p || now() - at >= ms) {
      at = now()
      p = ask()
    }
    return p
  }
}
