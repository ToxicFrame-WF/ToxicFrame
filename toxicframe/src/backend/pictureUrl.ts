// A picture URL can carry its own next try after "#fb=": browse.wf's files lag behind the game, DE's
// own picture (its URL needs a hash only the backend knows) is the safety net. Servers ignore
// the fragment, so the URL still loads as is. Platform-free; the renderer unpacks it with
// pictureCandidates (renderer/src/pictureUrl.ts); tests/fixtures/pictureUrl.json keeps both in step.
export const withFallback = (url: string, fallback?: string): string =>
  fallback && fallback !== url ? url + '#fb=' + encodeURIComponent(fallback) : url
