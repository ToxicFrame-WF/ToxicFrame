import { useEffect, useId, useState } from 'react'
import NcCard from './NcCard'
import { useNow } from '../hooks/useWorldState'
import { usePersisted } from '../hooks/usePersisted'
import type { ArbiRun, ArbiState } from '../../../preload/index.d'
import {
  modeLabel,
  mmss,
  spawnRate,
  usualFor,
  vsUsual,
  RATE_STEP,
  RATE_WINDOW,
  expectedVitus,
  BOOSTS,
  NO_BOOSTS,
  type Boosts
} from '../arbiFormat'

const ACCENT = '#2dd4bf' // teal-400, the app's live accent
const GRID = '#334155'
const CHART_H = 'h-80'
const USUAL = '#cbd5e1' // slate-300: your usual, quieter than this run
// no drone for this long: the spawns have stalled, probably time to move
const DRONE_WARN_SEC = 45
const DRONE_BAD_SEC = 90

// the box inside each NcCard: framed in the plain theme, Night City swaps it for the card's own frame
const BOX = 'relative h-full overflow-hidden rounded-xl border border-slate-700 bg-slate-800/50 p-4'

function Tile({
  label,
  value,
  sub,
  hero,
  tone,
  progress
}: {
  label: string
  value: string
  sub?: string
  hero?: boolean
  tone?: 'warn' | 'bad'
  progress?: number // 0..1, a thin bar along the bottom
}): React.JSX.Element {
  return (
    <NcCard title={label}>
      <div className={BOX}>
        <div className="text-sm text-slate-300">
          <span className="nc-name">{label}</span>
        </div>
        <div
          className={`text-4xl font-bold tabular-nums ${
            tone === 'bad'
              ? 'text-rose-400'
              : tone === 'warn'
                ? 'text-amber-300'
                : hero
                  ? 'text-teal-300'
                  : 'text-slate-100'
          }`}
        >
          {value}
        </div>
        {sub && <div className="mt-1 text-xs text-slate-400">{sub}</div>}
        {progress !== undefined && (
          <div className="absolute inset-x-0 bottom-0 h-1 bg-slate-700/60">
            <div
              className="h-full transition-[width] duration-1000"
              style={{ width: `${Math.min(1, progress) * 100}%`, background: ACCENT }}
            />
          </div>
        )}
      </div>
    </NcCard>
  )
}

function Panel({
  title,
  sub,
  children
}: {
  title: string
  sub: string
  children: React.ReactNode
}): React.JSX.Element {
  return (
    <NcCard title={title}>
      <div className={BOX}>
        <div className="text-base font-bold">
          <span className="nc-name">{title}</span>
        </div>
        <p className="mb-4 text-xs text-slate-400">{sub}</p>
        {children}
      </div>
    </NcCard>
  )
}

const Empty = ({ text }: { text: string }): React.JSX.Element => (
  <div className={`flex ${CHART_H} items-center justify-center text-sm text-slate-400`}>{text}</div>
)

// a line through the midpoints with each point as the control: smooth, and never overshoots below 0
function smooth(p: [number, number][]): string {
  let d = `M${p[0][0]},${p[0][1]}`
  for (let i = 1; i < p.length - 1; i++)
    d += `Q${p[i][0]},${p[i][1]} ${(p[i][0] + p[i + 1][0]) / 2},${(p[i][1] + p[i + 1][1]) / 2}`
  const last = p[p.length - 1]
  return `${d}L${last[0]},${last[1]}`
}

function RateChart({
  pts,
  rotations,
  usual,
  usualLabel
}: {
  pts: [number, number][]
  rotations: number[] // seconds into the run
  usual: [number, number][] // your usual at the same points in a run
  usualLabel: string | null // null: no saved runs to compare with yet
}): React.JSX.Element {
  const [hover, setHover] = useState<number | null>(null)
  const fillId = useId()
  if (pts.length < 2) return <Empty text="Drawn once the run is a minute in" />
  const xMax = pts[pts.length - 1][0]
  const base = usual.filter((p) => p[0] <= xMax)
  const top = Math.max(...pts.map((p) => p[1]), ...base.map((p) => p[1]))
  const yMax = Math.max(4, Math.ceil(top / 2) * 2)
  const avg = pts.reduce((s, p) => s + p[1], 0) / pts.length
  const W = 600
  const H = 200
  const x = (s: number): number => (s / xMax) * W
  const y = (v: number): number => H - (v / yMax) * H
  const xy = pts.map((p): [number, number] => [x(p[0]), y(p[1])])
  const line = smooth(xy)
  const baseLine = base.length > 1 ? smooth(base.map((p) => [x(p[0]), y(p[1])])) : null
  const h = hover === null ? null : pts[hover]
  const hBase = hover === null ? undefined : base[hover]
  const pct = (s: number): string => `${(s / xMax) * 100}%`
  return (
    <>
      <div className="mb-2 flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-slate-300">
        <span className="flex items-center gap-1.5">
          <span className="h-0.5 w-5" style={{ background: ACCENT }} />
          This run · avg {avg.toFixed(1)}
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-5 border-t-2 border-dashed" style={{ borderColor: USUAL }} />
          {usualLabel ?? 'Your usual appears once you have a saved run here'}
        </span>
      </div>
      <div className="flex gap-2">
        <div
          className={`flex ${CHART_H} flex-col justify-between text-right text-xs text-slate-500 tabular-nums`}
        >
          <span>{yMax}</span>
          <span>{yMax / 2}</span>
          <span>0</span>
        </div>
        <div className="relative flex-1">
          <svg
            viewBox={`0 0 ${W} ${H}`}
            preserveAspectRatio="none"
            className={`${CHART_H} w-full`}
            role="img"
            aria-label={`Drone spawns per minute over the run, ${avg.toFixed(1)} on average`}
            onMouseMove={(e) => {
              const r = e.currentTarget.getBoundingClientRect()
              const s = ((e.clientX - r.left) / r.width) * xMax
              setHover(Math.max(0, Math.min(pts.length - 1, Math.round(s / RATE_STEP) - 1)))
            }}
            onMouseLeave={() => setHover(null)}
          >
            <defs>
              <linearGradient id={fillId} x1="0" x2="0" y1="0" y2="1">
                <stop offset="0" stopColor={ACCENT} stopOpacity={0.3} />
                <stop offset="1" stopColor={ACCENT} stopOpacity={0} />
              </linearGradient>
            </defs>
            {[0, 0.5, 1].map((f) => (
              <line
                key={f}
                x1={0}
                x2={W}
                y1={H * f}
                y2={H * f}
                stroke={GRID}
                vectorEffect="non-scaling-stroke"
              />
            ))}
            {rotations.map((s) => (
              <line
                key={s}
                x1={x(s)}
                x2={x(s)}
                y1={0}
                y2={H}
                stroke="#64748b"
                strokeDasharray="4 4"
                vectorEffect="non-scaling-stroke"
              />
            ))}
            <path d={`${line}L${W},${H}L${xy[0][0]},${H}Z`} fill={`url(#${fillId})`} />
            <path
              d={line}
              fill="none"
              stroke={ACCENT}
              strokeWidth={2}
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
            />
            {baseLine && (
              <path
                d={baseLine}
                fill="none"
                stroke={USUAL}
                strokeOpacity={0.7}
                strokeWidth={2}
                strokeDasharray="6 5"
                vectorEffect="non-scaling-stroke"
              />
            )}
            {h && (
              <line
                x1={x(h[0])}
                x2={x(h[0])}
                y1={0}
                y2={H}
                stroke="#94a3b8"
                vectorEffect="non-scaling-stroke"
              />
            )}
          </svg>
          {/* labels and the hover dot live in HTML so the stretched svg does not distort them */}
          {rotations.map((s, i) => (
            <span
              key={s}
              // near the right edge the label goes on the line's left so it stays inside the chart
              className={`pointer-events-none absolute top-0 px-1 text-[11px] text-slate-400 ${s / xMax > 0.95 ? '-translate-x-full' : ''}`}
              style={{ left: pct(s) }}
            >
              R{i + 1}
            </span>
          ))}
          {h && (
            <>
              <span
                className="pointer-events-none absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-slate-900"
                style={{ left: pct(h[0]), top: `${(y(h[1]) / H) * 100}%`, background: ACCENT }}
              />
              <div
                className="pointer-events-none absolute top-4 -translate-x-1/2 rounded-md border border-slate-600 bg-slate-900 px-2 py-1 text-xs whitespace-nowrap"
                style={{ left: pct(h[0]) }}
              >
                {mmss(h[0])} · <b>{h[1].toFixed(1)}</b> per min
                {hBase && ` · usual ${hBase[1].toFixed(1)}`}
              </div>
            </>
          )}
          <div className="mt-1 flex justify-between text-xs text-slate-500 tabular-nums">
            <span>0:00</span>
            <span>{mmss(xMax / 2)}</span>
            <span>{mmss(xMax)}</span>
          </div>
        </div>
      </div>
    </>
  )
}

function RotationChart({
  secs,
  current
}: {
  secs: number[]
  current: number | null // the rotation in progress, in seconds so far
}): React.JSX.Element {
  if (!secs.length && current === null) return <Empty text="Fills in as rotations finish" />
  const avg = secs.length ? secs.reduce((a, b) => a + b, 0) / secs.length : null
  const max = Math.max(...secs, current ?? 0, 1)
  const bars = [
    ...secs.map((s) => ({ s, live: false })),
    ...(current === null ? [] : [{ s: current, live: true }])
  ]
  const hPct = (s: number): string => `${(s / max) * 100}%`
  return (
    <div className={`flex ${CHART_H} flex-col`}>
      <div className="relative flex flex-1 items-end gap-3 border-b border-slate-600 pt-5">
        {avg !== null && (
          <div
            className="pointer-events-none absolute inset-x-0 border-t border-dashed border-slate-300/50"
            style={{ bottom: hPct(avg) }}
          />
        )}
        {bars.map(({ s, live }, i) => (
          <div key={i} className="flex h-full flex-1 flex-col items-center justify-end">
            <span
              className={`mb-1 text-xs tabular-nums ${live ? 'font-bold text-teal-300' : 'text-slate-400'}`}
            >
              {mmss(s)}
            </span>
            {/* finished rotations stay quiet; only the one in progress is lit */}
            <div
              className="w-full max-w-6 rounded-t"
              style={{ height: hPct(s), background: ACCENT, opacity: live ? 1 : 0.3 }}
              title={`Rotation ${i + 1}${live ? ' (in progress)' : ''}: ${mmss(s)}`}
            />
          </div>
        ))}
      </div>
      <div className="mt-1 flex gap-3">
        {bars.map(({ live }, i) => (
          <span key={i} className="flex-1 text-center text-xs text-slate-500">
            {live ? 'now' : `R${i + 1}`}
          </span>
        ))}
      </div>
    </div>
  )
}

// Arbitrations > Live: live figures while a run is on, then that run's summary until the next.
export default function ArbiLive(): React.JSX.Element {
  const [st, setSt] = useState<ArbiState>({ phase: 'idle', run: null })
  const [saved, setSaved] = useState<ArbiRun[]>([])
  useEffect(() => {
    void window.api.getArbiState().then(setSt)
    return window.api.onArbiState(setSt)
  }, [])
  useEffect(() => {
    const load = (): void => void window.api.getArbiRuns().then(setSaved)
    load()
    return window.api.onArbiRuns(load)
  }, [])

  const run = st.run
  if (!run)
    return (
      <div className="p-5 text-slate-100">
        <div className="rounded-xl border border-slate-700 bg-slate-800/50 p-10 text-center">
          <div className="text-xl font-bold">Waiting for an Arbitration</div>
          <p className="mt-2 text-sm text-slate-300">
            This page fills in when you load into one. It reads the game log, nothing else.
          </p>
        </div>
      </div>
    )
  return <ArbiRunView run={run} done={st.phase === 'done'} saved={saved} />
}

// One run's figures and charts: the live run on Live, or a saved one opened from Run history.
export function ArbiRunView({
  run,
  done,
  saved,
  onBack
}: {
  run: ArbiRun
  done: boolean
  saved: ArbiRun[] // for "your usual"
  onBack?: () => void // shown as a back button (Run history)
}): React.JSX.Element {
  const now = useNow(1000)
  // boosters per run, so a saved run keeps what you set; a new run starts from your last choice
  const [runBoosts, setRunBoosts] = usePersisted<Record<string, Boosts>>('Arbi.runBoosts', {})
  const [lastBoosts, setLastBoosts] = usePersisted<Boosts>('Arbi.boosts', NO_BOOSTS)
  const boosts = runBoosts[run.id] ?? (done ? NO_BOOSTS : lastBoosts)
  useEffect(() => {
    // a live run takes your last choice now, so it is still there after the run is saved
    if (!done && !runBoosts[run.id]) setRunBoosts((m) => ({ ...m, [run.id]: lastBoosts }))
  }, [done, run.id, runBoosts, lastBoosts, setRunBoosts])
  const toggleBoost = (k: keyof Boosts): void => {
    const next = { ...boosts, [k]: !boosts[k] }
    setRunBoosts((m) => ({ ...m, [run.id]: next }))
    if (!done) setLastBoosts(next)
  }
  const end = done ? run.startedAt + run.durationSec * 1000 : now
  const sec = Math.max(0, (end - run.startedAt) / 1000)
  const droneTimes = run.droneTimes ?? []
  const rotTimes = run.rotationTimes ?? []
  const lastDrone = droneTimes[droneTimes.length - 1]
  const lastMinute = droneTimes.filter((d) => d > end - 60_000).length
  const rotStart = run.lastRotationAt ?? run.startedAt
  const rotNow = (now - rotStart) / 1000
  const rotSecs = rotTimes.map((t, i) => (t - (rotTimes[i - 1] ?? run.startedAt)) / 1000)
  const rotAvg = rotSecs.length ? rotSecs.reduce((a, b) => a + b, 0) / rotSecs.length : null
  const { mean, lo, hi } = expectedVitus(run, boosts)
  const perHour = sec > 60 ? (mean / sec) * 3600 : null
  // your usual is unboosted, so the comparison is too
  const basePerHour = sec > 60 ? (expectedVitus(run, NO_BOOSTS).mean / sec) * 3600 : null
  const dronesPerMin = sec > 60 ? (run.drones / sec) * 60 : null
  const goalSec = Math.ceil((sec + 1) / 3600) * 3600 // the next full hour: 60:00, then 120:00
  const usual = usualFor(saved, run)
  const sinceDrone = (now - (lastDrone ?? run.startedAt)) / 1000
  const droneTone =
    done || sinceDrone < DRONE_WARN_SEC ? undefined : sinceDrone < DRONE_BAD_SEC ? 'warn' : 'bad'
  const joinParts = (...p: (string | null)[]): string => p.filter(Boolean).join(' · ')
  const status = done ? (run.completed ? 'Completed' : 'Left early') : 'Recording'

  return (
    <div className="space-y-4 p-5 text-slate-100">
      {/* not a <header>: Night City paints every header like the app bar */}
      <div className="flex items-end justify-between gap-3">
        <div>
          <p className="text-sm text-teal-300">
            Arbitration · {modeLabel(run.mode)} · {run.role === 'host' ? 'Host' : 'Client'}
          </p>
          {/* not an h1: Night City hides page titles */}
          <div className="text-3xl font-bold">{run.name}</div>
          {onBack && (
            <p className="mt-1 text-xs text-slate-400">
              {new Date(run.startedAt).toLocaleString()}
            </p>
          )}
        </div>
        <div className="flex items-center gap-2">
          {onBack && (
            <button
              onClick={onBack}
              className="rounded-lg border border-slate-600 bg-slate-900/60 px-4 py-2 text-sm font-semibold hover:bg-slate-800"
            >
              ← Back to history
            </button>
          )}
          <span
            className={`flex items-center gap-2 rounded-full border px-3 py-1 text-sm font-bold ${
              done
                ? run.completed
                  ? 'border-emerald-500/50 text-emerald-300'
                  : 'border-amber-500/50 text-amber-300'
                : 'border-rose-500/50 text-rose-300'
            }`}
          >
            {!done && <span className="size-2 animate-pulse rounded-full bg-rose-400" />}
            {status}
          </span>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {run.rotations === null ? (
          <Tile hero label="Rotations" value="Unknown" sub="This mode does not log its rotations" />
        ) : done ? (
          <Tile
            hero
            label="Rotations"
            value={String(run.rotations)}
            sub={rotAvg === null ? 'Completed this run' : `Averaged ${mmss(rotAvg)} each`}
          />
        ) : (
          <Tile
            hero
            label={`Rotation ${run.rotations + 1}`}
            value={mmss(rotNow)}
            sub={
              rotAvg === null
                ? 'Time since the mission loaded'
                : `${run.rotations} done · ${mmss(rotAvg)} on average`
            }
            progress={rotAvg === null ? undefined : rotNow / rotAvg}
          />
        )}
        <Tile
          label={done ? 'Run length' : 'Mission time'}
          value={mmss(sec)}
          sub={
            done
              ? 'From load-in to the end'
              : sec < 120
                ? 'Since the mission loaded'
                : // at this pace, by the next full hour of the run
                  `≈${Math.round((mean / sec) * goalSec)} Vitus by ${mmss(goalSec)} at this pace`
          }
        />
        <Tile
          label={done ? 'Drones' : 'Since last drone'}
          value={done ? String(run.drones) : mmss(sinceDrone)}
          tone={droneTone}
          sub={joinParts(
            droneTone === 'bad'
              ? 'Drones have stalled: try another spot'
              : done
                ? `${dronesPerMin?.toFixed(1) ?? '-'} per minute`
                : `${run.drones} total · ${lastMinute} in the last minute`,
            dronesPerMin === null ? null : vsUsual(dronesPerMin, usual?.dronesPerMin)
          )}
        />
        <Tile
          label={run.role === 'client' ? 'Vitus Essence (partial)' : 'Expected Vitus Essence'}
          value={`≈${mean.toFixed(1)}`}
          sub={joinParts(
            hi - lo >= 0.1 ? `${lo.toFixed(1)}–${hi.toFixed(1)} likely` : null,
            perHour === null ? null : `≈${Math.round(perHour)} per hour`,
            basePerHour === null ? null : vsUsual(basePerHour, usual?.vitusPerHour)
          )}
        />
      </div>

      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="mr-1 text-slate-300">Your boosters this run:</span>
        {BOOSTS.map((b) => (
          <button
            key={b.key}
            onClick={() => toggleBoost(b.key)}
            aria-pressed={boosts[b.key]}
            title={b.tip}
            className={`rounded-lg border px-3 py-1 font-semibold ${
              boosts[b.key]
                ? 'border-violet-400/60 bg-violet-500/20 text-violet-200'
                : 'border-slate-600 bg-slate-900/60 text-slate-300 hover:bg-slate-800'
            }`}
          >
            {boosts[b.key] ? '✓ ' : ''}
            {b.label}
          </button>
        ))}
      </div>

      {run.role === 'client' && (
        <p className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-200">
          You joined as a client: only a few drones show up in a client log, so drone figures are
          partial. Host or play solo for full counts.
        </p>
      )}

      <div className="grid gap-4 xl:grid-cols-[2fr_1fr]">
        <Panel
          title="Drone spawn rate"
          sub={`Spawns per minute, averaged over ${RATE_WINDOW} s · grey lines mark rotations`}
        >
          <RateChart
            pts={spawnRate(droneTimes, run.startedAt, end)}
            rotations={rotTimes.map((t) => (t - run.startedAt) / 1000)}
            usual={usual?.curve ?? []}
            usualLabel={
              usual
                ? `Your usual · ${usual.runs} run${usual.runs === 1 ? '' : 's'} on ${usual.where}`
                : null
            }
          />
        </Panel>
        <Panel
          title="Rotation timing"
          sub={`How long each rotation took${rotAvg === null ? '' : ` · dashed line: average ${mmss(rotAvg)}`}`}
        >
          <RotationChart secs={rotSecs} current={done || run.rotations === null ? null : rotNow} />
        </Panel>
      </div>

      <p className="text-xs text-slate-400">
        Expected Vitus Essence: 1 per rotation (plus a 7–10% roll for 3 more) and a 6% drop per
        drone, which your boosters raise. The game does not log boosters, so set them above. The
        likely range covers ordinary luck either way. Your usual comes from your saved runs here, in
        the same role.
      </p>
    </div>
  )
}
