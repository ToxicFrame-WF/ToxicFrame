// Result codes of the inventory helper (src-tauri inventory_fetch, helper crate in src-tauri/helper); 6 = not Windows.
const EXIT_MESSAGES: Record<number, string> = {
  1: 'Warframe is not running.',
  2: 'Could not open the game for reading.',
  3: 'Not logged in yet: reach the Orbiter, then refresh.',
  4: 'The game session was not accepted. Try again after a loading screen.',
  5: "Warframe's server or the network isn't answering. Try again in a few minutes.",
  6: 'Reading the inventory is only supported on Windows for now.'
}

// stderr is not shown: the helper keeps it free of secrets, the UI only needs the short message.
export function helperErrorMessage(code: number | null): string {
  if (code === null)
    return 'Inventory helper not found. Build it with "cargo build --release" in the helper folder.'
  return EXIT_MESSAGES[code] || 'The inventory helper failed.'
}
