import { platform } from '../platform/platform'
import { getWfmStatus, wfmLogin, wfmLogout } from '../wfmAccount'
import {
  getPresence,
  getPublicStatus,
  setAutoPresence,
  listenPresence,
  setPresence,
  setPresenceListener,
  stopPresence,
  type WfmPresence
} from '../wfmPresence'
import { clearUndercutTold } from '../marketLive'
import { getTrades } from '../tradeLog'

// warframe.market account, status and trade-log channels, shared by Electron and Tauri. Electron-free.
export const accountHandlers: Record<string, (...args: never[]) => unknown> = {
  'wfm:status': () => getWfmStatus(),
  'wfm:login': (email: string, password: string) => wfmLogin(email, password),
  'wfm:logout': () => {
    stopPresence()
    wfmLogout()
    clearUndercutTold()
  },
  'wfm:presence:get': () => getPresence(),
  'wfm:presence:public': () => getPublicStatus(),
  'wfm:presence:listen': () => listenPresence(),
  'wfm:presence:set': (s: WfmPresence) => setPresence(s),
  'wfm:presence:auto': (on: boolean, base: WfmPresence) => setAutoPresence(on, base),
  'trades:list': () => {
    try {
      return getTrades()
    } catch {
      return [] // only for showing; writes still refuse an unreadable log
    }
  }
}

export function startAccountEvents(): void {
  setPresenceListener((s) => platform().emit('wfm:presence', s))
}
