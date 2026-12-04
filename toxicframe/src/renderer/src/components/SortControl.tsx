import Dropdown, { type DropdownOption } from './Dropdown'

// The one sort control: a flip-the-order button joined to the shared Dropdown.
export default function SortControl({
  value,
  onChange,
  options,
  reverse,
  onReverse,
  className = ''
}: {
  value: string
  onChange: (value: string) => void
  options: DropdownOption[]
  reverse: boolean
  onReverse: (reverse: boolean) => void
  className?: string
}): React.JSX.Element {
  return (
    <div
      className={`flex shrink-0 items-center border border-cyan-400/60 bg-black/40 text-sm font-semibold ${className}`}
    >
      <button
        onClick={() => onReverse(!reverse)}
        title={
          reverse ? 'Reversed order (click for the normal order)' : 'Click to reverse the order'
        }
        aria-label="Reverse order"
        aria-pressed={reverse}
        className="nc-quiet self-stretch px-2.5 text-slate-300 hover:bg-white/5"
      >
        {/* three bars, longest at the top; flipped when reversed */}
        <svg
          viewBox="0 0 16 16"
          width={16}
          height={16}
          fill="none"
          stroke="currentColor"
          strokeWidth={1.8}
          strokeLinecap="round"
          className={reverse ? '-scale-y-100' : ''}
        >
          <path d="M2 4h12M4 8h8M6 12h4" />
        </svg>
      </button>
      <Dropdown
        ariaLabel="Sort by"
        value={value}
        onChange={onChange}
        options={options}
        className="border-0 border-l !bg-transparent"
      />
    </div>
  )
}
