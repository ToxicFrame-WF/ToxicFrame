import { useState } from 'react'
import Dropdown from './Dropdown'
import { useSettings, updateSettings } from '../settings'
import { FISSURE_MISSIONS, FISSURE_TIERS, ruleLabel, type FissureRule } from '../fissureAlerts'

const KINDS = [
  { value: 'any', label: 'Any type' },
  { value: 'normal', label: 'Normal' },
  { value: 'hard', label: 'Steel Path' },
  { value: 'storm', label: 'Void Storm' }
]
const TIERS = [
  { value: '', label: 'Any relic' },
  ...FISSURE_TIERS.map((v) => ({ value: v, label: v }))
]
const MISSIONS = [
  { value: '', label: 'Any mission' },
  ...FISSURE_MISSIONS.map((v) => ({ value: v, label: v }))
]

export default function FissureAlertsEditor(): React.JSX.Element {
  const { fissureAlerts } = useSettings()
  const [kind, setKind] = useState('any')
  const [tier, setTier] = useState('')
  const [mission, setMission] = useState('')
  const set = (rules: FissureRule[]): void =>
    updateSettings({ fissureAlerts: { ...fissureAlerts, rules } })
  const add = (): void => {
    // a Void Storm's mission type is always 'Void Storm': the mission pick doesn't apply
    const r = { kind, tier, mission: kind === 'storm' ? '' : mission } as FissureRule
    if (fissureAlerts.rules.some((x) => ruleLabel(x) === ruleLabel(r))) return
    set([...fissureAlerts.rules, r])
  }
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <Dropdown size="sm" value={kind} onChange={setKind} options={KINDS} />
        <Dropdown size="sm" value={tier} onChange={setTier} options={TIERS} />
        {kind !== 'storm' && (
          <Dropdown size="sm" value={mission} onChange={setMission} options={MISSIONS} />
        )}
        <button
          onClick={add}
          className="rounded-lg border px-2.5 py-1.5 text-xs border-cyan-400 text-cyan-300"
        >
          Add
        </button>
      </div>
      {fissureAlerts.rules.length === 0 ? (
        <p className="text-sm text-slate-400">No fissure alerts yet.</p>
      ) : (
        <ul className="flex flex-col gap-1">
          {fissureAlerts.rules.map((r, i) => (
            <li key={ruleLabel(r)} className="flex items-center justify-between text-sm">
              {ruleLabel(r)}
              <button
                aria-label="Remove"
                className="px-1 text-slate-400 hover:text-white"
                onClick={() => set(fissureAlerts.rules.filter((_, j) => j !== i))}
              >
                ✕
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="text-xs text-slate-400">
        One notification per fissure. Where it goes: Settings › Notifications.
      </p>
    </div>
  )
}
