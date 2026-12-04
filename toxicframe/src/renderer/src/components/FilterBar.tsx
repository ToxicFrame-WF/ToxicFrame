import Dropdown, { type DropdownOption } from './Dropdown'
import NcCard from './NcCard'

// The one filter UI (look taken from Arbitrations > Run history).

export function FiltersButton({
  open,
  active,
  onClick,
  count
}: {
  open: boolean
  active: boolean
  onClick: () => void
  count?: number
}): React.JSX.Element {
  return (
    <button
      onClick={onClick}
      aria-expanded={open}
      // same outline and fill as the Sort dropdown (Dropdown.tsx); open or filtering lights it up
      className={`nc-quiet flex items-center gap-2 border px-3 py-2 text-sm font-bold !normal-case !tracking-normal hover:border-cyan-300 ${
        open || active ? 'border-cyan-300 bg-cyan-400/10' : 'border-cyan-400/60 bg-black/40'
      }`}
    >
      ▼ Filters
      {count !== undefined && count > 0 && (
        <span className="bg-cyan-400/25 px-1.5 text-xs text-cyan-100">{count}</span>
      )}
    </button>
  )
}

export function FilterBar({
  children,
  onClear,
  active
}: {
  children: React.ReactNode
  onClear?: () => void
  active?: boolean
}): React.JSX.Element {
  return (
    <div className="mb-3">
      <NcCard title="Filters">
        {/* wide gap between groups, narrow inside one, so each group reads as a block */}
        <div className="flex flex-wrap items-center gap-x-7 gap-y-2.5 rounded-lg bg-slate-900/50 px-3 py-2.5 text-sm text-slate-300">
          {children}
          {active && onClear && (
            <button onClick={onClear} className="text-violet-300 hover:text-violet-200">
              Clear filters
            </button>
          )}
        </div>
      </NcCard>
    </div>
  )
}

export function FilterField({
  label,
  value,
  onChange,
  options,
  title,
  dropdown
}: {
  label: string
  value: string
  onChange: (v: string) => void
  options: DropdownOption[]
  title?: string // hover hint
  dropdown?: boolean // lists built from data (nodes, missions): always a dropdown
}): React.JSX.Element {
  // short lists are buttons (the first option is "Any": clicking the picked button again goes back
  // to it); long lists (nodes, missions, factions) stay a dropdown
  const [any, ...picks] = options
  if (!dropdown && any && picks.length <= BUTTONS_MAX)
    return (
      <div className="flex items-center gap-2" title={title}>
        <FilterChips
          label={label}
          options={picks}
          selected={[value]}
          onToggle={(v) => onChange(v === value ? any.value : v)}
        />
      </div>
    )
  return (
    <label className="flex items-center gap-2" title={title}>
      <span className={LABEL}>{label}</span>
      <Dropdown size="sm" value={value} onChange={onChange} options={options} />
    </label>
  )
}
const BUTTONS_MAX = 7
// group names: small and dim so the options carry the weight (like the "SORT" prefix)
const LABEL = 'text-[11px] font-semibold uppercase tracking-wider text-white/45'

// multi-pick filter: small toggle buttons inline in the strip
export function FilterChips({
  label,
  options,
  selected,
  onToggle
}: {
  label: string
  options: DropdownOption[]
  selected: string[]
  onToggle: (value: string) => void
}): React.JSX.Element {
  return (
    <div className="flex items-center gap-1.5">
      <span className={`${LABEL} mr-1`}>{label}</span>
      {options.map((o) => (
        <button
          key={o.value}
          onClick={() => onToggle(o.value)}
          aria-pressed={selected.includes(o.value)}
          className={`rounded-lg border px-2 py-1 text-xs font-semibold ${
            selected.includes(o.value)
              ? 'border-violet-400/60 bg-violet-500/20 text-violet-200'
              : // unpicked stays quiet; picked is the only thing that stands out
                'nc-quiet border-white/15 bg-transparent text-white/60 hover:border-white/40 hover:text-white'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}
