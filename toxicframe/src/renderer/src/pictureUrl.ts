// Unpacks the "#fb=" fallback the backend packs into a picture URL (backend/pictureUrl.ts).
const FB = '#fb='

// the URL to load first, then its embedded fallback
export function pictureCandidates(url: string | undefined): string[] {
  if (!url) return []
  const i = url.indexOf(FB)
  if (i < 0) return [url]
  return [url.slice(0, i), decodeURIComponent(url.slice(i + FB.length))]
}
