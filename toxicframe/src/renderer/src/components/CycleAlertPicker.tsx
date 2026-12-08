import { CYCLES, STATE_CHIP, cap } from '../cycleAlerts'
import { updateSettings, useSettings } from '../settings'

// World cycle reminders: how early, and which states. Used in Settings and the World cycles bell.
export default function CycleAlertPicker(): React.JSX.Element {
  const cyc = useSettings().cycleAlerts
  return (
    <>
      <label className="mb-2 flex items-center gap-2 text-sm">
        Notify
        <input
          type="number"
          min={1}
          max={30}
          value={cyc.minutes}
          onChange={(e) =>
            updateSettings({
              cycleAlerts: {
                ...cyc,
                minutes: Math.min(30, Math.max(1, Math.round(Number(e.target.value)) || 1))
              }
            })
          }
          className="w-16 rounded-lg bg-slate-900 px-2 py-1 text-sm ring-1 ring-white/15"
        />
        minutes before
      </label>
      {CYCLES.map((c) => (
        <div key={c.key} className="flex flex-wrap items-center gap-1.5 py-1 text-sm">
          <span className="w-24 shrink-0 text-slate-300">{c.label}</span>
          {c.states.map((st) => {
            const pick = `${c.key}:${st}`
            const on = cyc.picks.includes(pick)
            return (
              <button
                key={pick}
                onClick={() =>
                  updateSettings({
                    cycleAlerts: {
                      ...cyc,
                      picks: on ? cyc.picks.filter((p) => p !== pick) : [...cyc.picks, pick]
                    }
                  })
                }
                className={`rounded-full border px-2.5 py-0.5 text-xs nc-quiet ${on ? STATE_CHIP[st] : '!border-white/15 bg-slate-800 text-slate-300'}`}
              >
                {cap(st)}
              </button>
            )
          })}
        </div>
      ))}
    </>
  )
}
