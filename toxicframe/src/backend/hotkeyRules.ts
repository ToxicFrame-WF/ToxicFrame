// Backend copy of the hotkey check (ADR 0003): the authority. The renderer keeps its own in hotkeys.ts.
const MODS = ['Control', 'Alt', 'Shift', 'Super']
const isFunctionKey = (key: string): boolean => /^F([1-9]|1[0-9]|2[0-4])$/.test(key)

// error text, or null when fine ('' = off)
export function validateAccelerator(accel: string): string | null {
  if (!accel) return null
  const parts = accel.split('+')
  const key = parts[parts.length - 1]
  if (!key || MODS.includes(key)) return 'Press a key as well as the modifier'
  if (!parts.slice(0, -1).some((p) => MODS.includes(p)) && !isFunctionKey(key))
    return 'Needs Ctrl, Alt, Shift or Win (or be a function key), or it would be taken from the game'
  return null
}
