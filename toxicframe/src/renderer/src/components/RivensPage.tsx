import { SearchBox } from './SearchBox'
import SortControl from './SortControl'
import { useEffect, useMemo, useState } from 'react'
import * as cache from '../apiCache'
import { useInventory } from '../hooks/useInventory'
import { ownedWeapons, rivenView, weaponLookup } from '../rivenView'
import {
  formatStat,
  parseRivens,
  perfectness,
  rivenName,
  rivenStats,
  type Grade,
  type Riven
} from '../rivens'
import RivenDetail from './RivenDetail'
import { usePersisted } from '../hooks/usePersisted'
import Pic from './Pic'
import GradeBadge from './GradeBadge'
import NcCard from './NcCard'
import VeiledStash from './VeiledStash'
import DrainPolarity from './DrainPolarity'

// Trading > Rivens: your unveiled rivens (weapon, rank, MR, rerolls, stats) and veiled stacks.

type Sort = 'name' | 'grade' | 'mr' | 'rerolls' | 'perfect'
const GRADES: Grade[] = ['Perfect', 'Good', 'OK', 'Bad']

export default function RivensPage(): React.JSX.Element {
  const inv = useInventory()
  const [weapons, setWeapons] = useState<Map<string, MasteryItem>>(new Map())
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState<Riven | null>(null)
  // picked weapon variant per riven (id -> weapon unique name)
  const [picked, setPicked] = useState<Record<string, string>>({})
  const [data, setData] = useState<Awaited<ReturnType<typeof window.api.getRivenData>>>({
    values: {},
    affix: {}
  })
  const [rules, setRules] = useState<Record<string, { good: string[]; neg: string[] }>>({})
  const [gradeFilter, setGradeFilter] = usePersisted<Grade | null>('RivensPage.grade', null)
  const [sort, setSort] = usePersisted<Sort>('RivensPage.sort', 'grade')
  const [sortReverse, setSortReverse] = usePersisted('RivensPage.sortReverse', false)
  useEffect(() => {
    cache.masteryCatalog().then((c) =>
      // some rivens name the weapon's internal base class ("…/QuadShotgunBase" = Hek), so each
      // weapon is also found under its unique name + "Base"
      setWeapons(weaponLookup(c.items))
    )
    void cache.rivenGrades().then(setRules)
    void cache.rivenData().then(setData)
  }, [])
  const { unveiled, veiled } = useMemo(() => parseRivens(inv.data?.raw ?? {}), [inv.data])
  // Weapons you own (all gear sections), to show the variant you actually use.
  const owned = useMemo(() => ownedWeapons(inv.data?.raw ?? {}), [inv.data])
  const { nameOf, variantsOf, shownOf, shownName, ruleOf, gradeOf } = rivenView(
    weapons,
    owned,
    rules,
    picked
  )
  const q = query.trim().toLowerCase()
  const list = unveiled
    .filter((r) => !gradeFilter || gradeOf(r) === gradeFilter)
    .filter(
      (r) =>
        !q ||
        nameOf(r.weapon).toLowerCase().includes(q) ||
        r.type.toLowerCase().includes(q) ||
        [...r.buffs, ...r.curses].some((s) => s.toLowerCase().includes(q))
    )
    .sort((a, b) => {
      // MR ascending; rerolls and perfectness descending; no roll data sorts last
      const key =
        sort === 'grade'
          ? GRADES.indexOf(gradeOf(a) ?? 'Bad') - GRADES.indexOf(gradeOf(b) ?? 'Bad')
          : sort === 'mr'
            ? a.mr - b.mr
            : sort === 'rerolls'
              ? b.rerolls - a.rerolls
              : sort === 'perfect'
                ? (perfectness(b) ?? -1) - (perfectness(a) ?? -1)
                : 0
      return key || nameOf(a.weapon).localeCompare(nameOf(b.weapon))
    })
  if (sortReverse) list.reverse()

  return (
    <div className="p-4 text-slate-100">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">Stash</h1>
      </div>

      {!inv.data ? (
        <p className="text-sm text-slate-400">Load your inventory to see your rivens.</p>
      ) : (
        <>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <SearchBox
              value={query}
              onChange={setQuery}
              placeholder="Search weapon, type or stat"
              className="w-full max-w-sm"
            />
            <VeiledStash veiled={veiled} />
            <div className="flex gap-1 text-sm" role="group" aria-label="Grade">
              {GRADES.map((g) => (
                <button
                  key={g}
                  onClick={() => setGradeFilter(gradeFilter === g ? null : g)}
                  aria-pressed={gradeFilter === g}
                  className={`rounded-md border px-2.5 py-1 ${gradeFilter === g ? 'border-violet-400/70 bg-violet-500/20 font-semibold text-white' : 'border-slate-600 text-slate-300 hover:bg-slate-700/50'} ${gradeFilter && gradeFilter !== g ? 'opacity-40 hover:opacity-80' : ''} cursor-pointer`}
                  title={gradeFilter === g ? 'Show all grades' : `Only ${g} rivens`}
                >
                  <GradeBadge grade={g} />
                </button>
              ))}
            </div>
            <span className="ml-auto text-sm text-slate-400">{unveiled.length} rivens</span>
            <SortControl
              reverse={sortReverse}
              onReverse={setSortReverse}
              value={sort}
              onChange={(v) => setSort(v as Sort)}
              options={[
                { value: 'grade', label: 'Riven grade' },
                { value: 'name', label: 'Weapon name' },
                { value: 'mr', label: 'Required MR' },
                { value: 'rerolls', label: 'Rerolls' },
                { value: 'perfect', label: 'Stat perfectness' }
              ]}
            />
          </div>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(19rem,1fr))] gap-3">
            {list.map((r) => (
              <NcCard key={r.id} title={shownName(r)}>
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => setOpen(r)}
                  onKeyDown={(e) => e.key === 'Enter' && setOpen(r)}
                  className="cursor-pointer rounded-xl border border-slate-700 bg-slate-800/60 p-3 hover:border-slate-500"
                >
                  <div className="mb-2 flex items-center gap-3">
                    <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-lg [filter:brightness(1.3)]">
                      <Pic src={shownOf(r)?.imageName} size={60} letter={shownName(r)[0]} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="nc-name truncate font-semibold">{shownName(r)}</div>
                      <div className="truncate text-lg font-bold tracking-wide text-white">
                        {rivenName(r, data.affix) ?? `${r.type} riven`}
                      </div>
                      <div className="mt-1">
                        {gradeOf(r) ? (
                          <GradeBadge grade={gradeOf(r)!} />
                        ) : (
                          <span className="text-xs text-slate-400">No grade for this weapon</span>
                        )}
                      </div>
                    </div>
                  </div>
                  {(() => {
                    const v = rivenStats(r, data)
                    const line = (
                      tag: string,
                      name: string,
                      n: number | undefined,
                      neg: boolean
                    ): React.JSX.Element => (
                      <li key={tag} className={neg ? 'text-red-500' : 'text-amber-300'}>
                        <b className="tabular-nums">
                          {n !== undefined ? formatStat(tag, n) : neg ? '−' : '+'}
                        </b>{' '}
                        {name}
                      </li>
                    )
                    return (
                      <ul className="min-h-[5.5rem] space-y-0.5 text-sm">
                        {r.buffTags.map((t, i) => line(t, r.buffs[i], v.buffs[i], false))}
                        {r.curseTags.map((t, i) => line(t, r.curses[i], v.curses[i], true))}
                      </ul>
                    )
                  })()}
                  {/* MR, rerolls, rank, polarity, like the in-game riven footer */}
                  <div className="mt-2 grid grid-cols-[1fr_1fr_1fr_1fr_auto] items-center border-t border-slate-700 pt-2 text-xs text-slate-300">
                    <span title="Mastery rank required">MR {r.mr}</span>
                    <span title="Times rerolled">⟳ {r.rerolls}</span>
                    <span>Rank {r.rank}/8</span>
                    <span title="Average roll position of the stats">
                      {perfectness(r) !== undefined && `${Math.round(perfectness(r)!)}%`}
                    </span>
                    <DrainPolarity drain={10 + r.rank} polarity={r.polarity} size={18} />
                  </div>
                </div>
              </NcCard>
            ))}
          </div>
        </>
      )}
      {open && (
        <RivenDetail
          riven={open}
          weapon={shownName(open)}
          image={shownOf(open)?.imageName}
          name={rivenName(open, data.affix)}
          grade={gradeOf(open)}
          rule={ruleOf(open)}
          variants={variantsOf(open.weapon).map((w) => ({
            id: w.uniqueName,
            name: w.name,
            owned: owned.has(w.uniqueName)
          }))}
          variant={shownOf(open)?.uniqueName}
          onVariant={(id) => setPicked((p) => ({ ...p, [open.id]: id }))}
          data={data}
          onClose={() => setOpen(null)}
        />
      )}
    </div>
  )
}
