import { platform } from './platform/platform.ts'
import { shortCache } from './shortCache.ts'

export const GAME_PROCESS_NAMES = ['Warframe.x64.exe']

// Answers are shared for a moment so callers asking together do not each scan the process list.
export const isWarframeRunning = shortCache(
  () => platform().isProcessRunning(GAME_PROCESS_NAMES),
  2000
)
