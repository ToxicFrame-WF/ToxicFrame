// Concurrent callers share one running call; a failure clears it so the next call retries.
export function shared<A extends unknown[], T>(
  fn: (...args: A) => Promise<T>
): (...args: A) => Promise<T> {
  let running: Promise<T> | null = null
  return (...args) =>
    (running ??= fn(...args).finally(() => {
      running = null
    }))
}
