// Mastery rank badge icons from the official wiki (File:IconRank<N>.png). Fetched once as a
// rank -> thumbnail-url map and cached ~30 days, like planetIcons.

import { platform, readJson, writeJsonAtomic } from './platform/platform'
import { cachedLoad } from './cachedLoad'

const WIKI = 'https://wiki.warframe.com'
const MAX_RANK = 40 // covers MR30 plus the Legendary ranks
const THUMB = 96
const file = (): string => platform().dataPath('mastery-icons.json')

type Icons = Record<number, string>

async function fetchIcons(): Promise<Icons> {
  const titles = Array.from({ length: MAX_RANK }, (_, i) => `File:IconRank${i + 1}.png`).join('|')
  const url =
    `${WIKI}/api.php?action=query&format=json&prop=imageinfo&iiprop=url&iiurlwidth=${THUMB}` +
    `&titles=${encodeURIComponent(titles)}`
  const res = await platform().fetch(url, {
    headers: { 'User-Agent': 'ToxicFrame/0.1 (hobby tracker)' }
  })
  if (!res.ok) throw new Error(`mastery icons returned ${res.status}`)
  const json = (await res.json()) as {
    query?: { pages?: Record<string, { title?: string; imageinfo?: { thumburl?: string }[] }> }
  }
  const icons: Icons = {}
  for (const page of Object.values(json.query?.pages ?? {})) {
    const m = /IconRank(\d+)\.png/.exec(page.title ?? '')
    const thumb = page.imageinfo?.[0]?.thumburl
    if (m && thumb) icons[Number(m[1])] = thumb
  }
  if (!Object.keys(icons).length) throw new Error('no mastery icons in the answer')
  return icons
}

const cache = cachedLoad<Icons>({
  download: fetchIcons,
  readSaved: async () => {
    try {
      const s = await readJson<{ at: number; icons: Icons; v?: number }>(file())
      return s && Object.keys(s.icons).length > 0 ? { at: s.at, data: s.icons, v: s.v } : null
    } catch {
      return null // nothing saved yet
    }
  },
  save: (s) => writeJsonAtomic(file(), { v: s.v, at: s.at, icons: s.data }),
  empty: {},
  maxAge: 30 * 24 * 60 * 60 * 1000
})

export const getMasteryIcons = cache.load
