// Runs `run` once and hands the same promise to every caller for `ttl` ms (or while it is in
// flight), then runs it again on the next call. A rejection is not remembered.
export function memoFor<T>(
  run: () => Promise<T>,
  ttl: number,
  now: () => number = Date.now
): () => Promise<T> {
  let cur: Promise<T> | null = null
  let at = 0
  return () => {
    if (cur && now() - at < ttl) return cur
    const p = run()
    cur = p
    at = now()
    p.catch(() => {
      if (cur === p) cur = null
    })
    return p
  }
}
