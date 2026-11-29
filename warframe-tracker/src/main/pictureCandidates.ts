// Ordered picture URLs for one item: browse.wf first, then the old @wfcd picture host. Pure, so it is testable.
// `imageNames`: @wfcd picture names in order of preference; the one with the same file name as the
// browse.wf icon goes first (a "Styanax Prime Blueprint" reward uses the frame's icon on browse.wf,
// while its @wfcd component picture is a generic blueprint).
export const pictureCandidates = (
  browse?: string,
  ...imageNames: (string | undefined)[]
): string[] => {
  const file = browse?.split('/').pop()?.toLowerCase()
  const names = [...new Set(imageNames.filter((n): n is string => Boolean(n)))].sort(
    (a, b) => Number(b.toLowerCase() === file) - Number(a.toLowerCase() === file)
  )
  return [browse, ...names.map((n) => `https://cdn.warframestat.us/img/${n}`)].filter(
    (u): u is string => Boolean(u)
  )
}
