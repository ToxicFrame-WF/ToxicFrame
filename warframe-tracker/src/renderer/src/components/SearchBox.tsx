import Icon from './Icon'

export function SearchBox({
  value,
  onChange,
  placeholder = 'Search',
  className = 'min-w-0 flex-1',
  autoFocus,
  ariaLabel,
  title
}: {
  value: string
  onChange: (value: string) => void
  placeholder?: string
  className?: string
  autoFocus?: boolean
  ariaLabel?: string
  title?: string // hover hint on the input
}): React.JSX.Element {
  // rounded-lg, not -xl: Night City turns every rounded-xl outside a card into a cut-corner panel
  return (
    <div
      className={`flex items-center gap-2 rounded-lg border border-slate-600 bg-slate-900/60 px-3 py-2 text-sm ${className}`}
    >
      <Icon name="search" className="text-slate-300" />
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        autoFocus={autoFocus}
        aria-label={ariaLabel}
        title={title}
        className="min-w-0 flex-1 bg-transparent outline-none placeholder:text-slate-400"
      />
      {value && (
        <button
          onClick={() => onChange('')}
          title="Clear search"
          className="text-slate-400 hover:text-white"
        >
          <Icon name="trash" />
        </button>
      )}
    </div>
  )
}
