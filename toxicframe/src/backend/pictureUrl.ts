// A picture URL can carry its own next try after "#fb=": browse.wf's files lag behind the game, DE's
// own picture (its URL needs a hash only the backend knows) is the safety net. Servers ignore
// the fragment, so the URL still loads as is. Platform-free; Pic reads it with pictureCandidates.
const FB = '#fb='

export const withFallback = (url: string, fallback?: string): string =>
  fallback && fallback !== url ? url + FB + encodeURIComponent(fallback) : url

// the URL to load first, then its embedded fallback
export function pictureCandidates(url: string | undefined): string[] {
  if (!url) return []
  const i = url.indexOf(FB)
  if (i < 0) return [url]
  return [url.slice(0, i), decodeURIComponent(url.slice(i + FB.length))]
}
