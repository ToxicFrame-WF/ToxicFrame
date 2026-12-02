import { getRivenGrades } from '../rivenGrades'
import { getRivenData } from '../rivenData'
import { getRivenCatalog } from '../marketContracts'
import { searchAuctions } from '../rivenSearch'
import { getRivenHistory } from '../rivenHistory'
import { sniperList, sniperAdd, sniperUpdate, sniperDelete } from '../rivenSniper'
import { platform } from '../platform/platform'

// IPC handlers shared by the Electron main process and the Tauri backend webview. Electron-free.
export const rivenHandlers: Record<string, (...args: never[]) => unknown> = {
  'rivens:grades': () => getRivenGrades(),
  'rivens:data': () => getRivenData(),
  'rivens:catalog': () => getRivenCatalog(),
  'rivens:search': (slug: string) => searchAuctions(String(slug)),
  'rivens:history': (slug: string) => getRivenHistory(String(slug)),
  'sniper:list': () => sniperList(),
  'sniper:add': sniperAdd,
  'sniper:update': sniperUpdate,
  'sniper:delete': sniperDelete,
  // overlay's "Find similar" (a send channel): show the main window and open the Finder on this riven's stats
  'riven:find': (f: { slug: string; pos: string[]; neg?: string }) => {
    if (typeof f?.slug !== 'string' || !Array.isArray(f.pos)) return
    platform().focusMain()
    platform().emit('finder:prefill', {
      slug: f.slug,
      filter: {
        pos: f.pos.slice(0, 3).map((slug) => ({ slug: String(slug), required: false })),
        neg: f.neg ? { slug: String(f.neg), required: false } : undefined,
        minMatch: 0,
        mustNeg: false
      }
    })
  }
}
