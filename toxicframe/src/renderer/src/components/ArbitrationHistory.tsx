import { SearchBox } from './SearchBox'
import SortControl from './SortControl'
import NcCard from './NcCard'
import { FilterBar, FilterField, FiltersButton } from './FilterBar'
import { useEffect, useState } from 'react'
import type { ArbiRun } from '../api.d'
import {
  mmss,
  modeLabel,
  pickRuns,
  NO_FILTER,
  RUN_SORTS,
  expectedVitus,
  NO_BOOSTS,
  type Boosts,
  type RunFilter,
  type RunSort
} from '../arbiFormat'
import { ArbiRunView } from './ArbiLive'
import { useNow } from '../hooks/useWorldState'
import { usePersisted } from '../hooks/usePersisted'

const ANY = { value: '', label: 'Any' }

// Overview > Arbitrations > Run history: runs saved by the live tracker (backend/arbiTracker.ts).
export default function ArbitrationHistory(): React.JSX.Element {
  const [query, setQuery] = useState('')
  const [runs, setRuns] = useState<ArbiRun[]>([])
  const [showFilters, setShowFilters] = useState(false)
  const [filter, setFilter] = useState<RunFilter>(NO_FILTER)
  const [sort, setSort] = useState<RunSort>('new')
  const [sortReverse, setSortReverse] = useState(false)
  const [openId, setOpenId] = useState<string | null>(null)
  const now = useNow(60_000) // for "last 7 days"
  const [runBoosts] = usePersisted<Record<string, Boosts>>('Arbi.runBoosts', {}) // set on the run page
  const vitusOf = (r: ArbiRun): number => expectedVitus(r, runBoosts[r.id] ?? NO_BOOSTS).mean
  useEffect(() => {
    const load = (): void => void window.api.getArbiRuns().then(setRuns)
    load()
    return window.api.onArbiRuns(load)
  }, [])
  const open = runs.find((r) => r.id === openId)
  if (open) return <ArbiRunView run={open} done saved={runs} onBack={() => setOpenId(null)} />

  const filtersActive = Object.values(filter).some(Boolean)
  const shown = pickRuns(runs, query, filter, sort, now, vitusOf)
  if (sortReverse) shown.reverse()
  const set = (k: keyof RunFilter) => (v: string) => setFilter((f) => ({ ...f, [k]: v }))
  const nodes = [...new Set(runs.map((r) => r.name))].sort()
  const modes = [...new Set(runs.map((r) => r.mode).filter(Boolean))].sort()

  return (
    <div className="p-5 text-slate-100">
      <div className="mb-4 flex items-center gap-3">
        <h1 className="text-2xl font-bold">Arbitrations</h1>
      </div>

      <NcCard title={`Saved runs · ${runs.length}`}>
        <div className="p-4">
          <div className="mb-3 flex items-center gap-2">
            <SearchBox value={query} onChange={setQuery} placeholder="Search node, mode or role" />
            <FiltersButton
              open={showFilters}
              active={filtersActive}
              count={Object.values(filter).filter(Boolean).length}
              onClick={() => setShowFilters((s) => !s)}
            />
            <SortControl
              reverse={sortReverse}
              onReverse={setSortReverse}
              value={sort}
              onChange={(v) => setSort(v as RunSort)}
              options={RUN_SORTS}
            />
          </div>

          {showFilters && (
            <FilterBar active={filtersActive} onClear={() => setFilter(NO_FILTER)}>
              <FilterField
                label="Node"
                dropdown
                value={filter.node}
                onChange={set('node')}
                options={[ANY, ...nodes.map((n) => ({ value: n, label: n }))]}
              />
              <FilterField
                label="Mission"
                dropdown
                value={filter.mode}
                onChange={set('mode')}
                options={[ANY, ...modes.map((m) => ({ value: m, label: modeLabel(m) }))]}
              />
              <FilterField
                label="Outcome"
                value={filter.outcome}
                onChange={set('outcome')}
                options={[
                  ANY,
                  { value: 'completed', label: 'Completed' },
                  { value: 'left', label: 'Left early' }
                ]}
              />
              <FilterField
                label="Role"
                value={filter.role}
                onChange={set('role')}
                options={[
                  ANY,
                  { value: 'host', label: 'Host' },
                  { value: 'client', label: 'Client' }
                ]}
              />
              <FilterField
                label="Saved"
                value={filter.days}
                onChange={set('days')}
                options={[
                  { value: '', label: 'Any time' },
                  { value: '7', label: 'Last 7 days' },
                  { value: '30', label: 'Last 30 days' },
                  { value: '90', label: 'Last 90 days' }
                ]}
              />
            </FilterBar>
          )}

          {runs.length === 0 ? (
            <div className="mx-auto mt-5 max-w-md text-center">
              <h3 className="text-lg font-bold">Your first run starts here</h3>
              <p className="mt-3 text-sm text-slate-300">
                Runs are saved when you finish an Arbitration with the game open and ToxicFrame
                running.
              </p>
            </div>
          ) : shown.length === 0 ? (
            <p className="mt-5 text-center text-sm text-slate-300">
              No runs match.{' '}
              <button
                onClick={() => {
                  setQuery('')
                  setFilter(NO_FILTER)
                }}
                className="text-violet-300 hover:text-violet-200"
              >
                Clear search and filters
              </button>
            </p>
          ) : (
            <div className="mt-5 space-y-2">
              {shown.map((r) => (
                <button
                  key={r.id}
                  onClick={() => setOpenId(r.id)}
                  title="Open this run"
                  className="nc-quiet grid w-full grid-cols-[1fr_auto] items-center gap-3 rounded-xl border border-slate-700 bg-slate-800/50 p-3 text-left text-sm hover:border-teal-400/60 hover:bg-slate-700/50"
                >
                  <div>
                    <div className="font-bold">
                      {r.name}{' '}
                      <span className="font-normal text-slate-300">· {modeLabel(r.mode)}</span>
                    </div>
                    <div className="text-xs text-slate-400">
                      {new Date(r.startedAt).toLocaleString()} · {mmss(r.durationSec)} ·{' '}
                      {r.completed ? 'Completed' : 'Left early'} ·{' '}
                      {r.role === 'client' ? 'Client (partial drone count)' : 'Host'}
                    </div>
                  </div>
                  <div className="text-right text-xs tabular-nums text-slate-200">
                    <div>
                      {r.rotations === null ? 'Rotations unknown' : `${r.rotations} rotations`}
                    </div>
                    <div>
                      {r.drones} drones · ~{vitusOf(r).toFixed(1)} Vitus
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </NcCard>
    </div>
  )
}
