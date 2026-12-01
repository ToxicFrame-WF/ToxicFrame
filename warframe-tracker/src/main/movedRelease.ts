// Electron-free: finds the Tauri release in GitHub's releases JSON (for the "ToxicFrame has moved" notice).
export function pickTauriRelease(releases: unknown): string | null {
  if (!Array.isArray(releases)) return null
  for (const r of releases) {
    if (!r || r.draft || r.prerelease || typeof r.html_url !== 'string') continue
    const assets: unknown[] = Array.isArray(r.assets) ? r.assets : []
    if (
      assets.some((a) =>
        /^ToxicFrame_.+_x64-setup\.exe$/.test((a as { name?: string })?.name ?? '')
      )
    )
      return r.html_url
  }
  return null
}
