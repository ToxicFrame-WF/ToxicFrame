import { loadDeExport, onDeExportUpdated, peekDeExport } from './deExport'
import type { ModStats } from './modStatsParse'

// Mod and arcane stats per rank: the part of DE's Public Export (deExport.ts) that browse.wf lacks.
export const onModStatsUpdated = onDeExportUpdated
export const loadModStats = async (): Promise<ModStats> => (await loadDeExport()).stats
export const peekModStats = (): ModStats | null => peekDeExport()?.stats ?? null
