import { getArbiRuns, getArbiState } from '../arbiTracker'
import { getStatsHistory } from '../statsHistory'
import { getArchimedeaRuns } from '../logWatcher'
import { importAlecaFrame, undoLastImport } from '../tradeLog'

// Arbitration tracker, stats history and AlecaFrame import channels, shared by Electron and Tauri. Electron-free.
export const logHandlers: Record<string, (...args: never[]) => unknown> = {
  'arbi:get': () => getArbiState(),
  'arbi:runs': () => getArbiRuns(),
  'stats:history': () => getStatsHistory(),
  'weekly:archimedea': () => getArchimedeaRuns(),
  'import:undo': () => undoLastImport(),
  'import:alecaframe': async (text: string) => {
    try {
      return { ok: true, ...(await importAlecaFrame(String(text))) }
    } catch (e) {
      return { ok: false, error: (e as Error).message }
    }
  }
}
