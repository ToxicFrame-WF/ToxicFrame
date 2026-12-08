// Placing the main window on a monitor; platform-free so tests import it. Physical px.
export type Rect = { x: number; y: number; width: number; height: number }
// rect = the whole monitor (labels), area = its work area without the taskbar (placing)
export type Screen = { name: string; rect: Rect; area: Rect; primary: boolean }

// "Main (2560×1440)", "Left (1920×1080)", …: sides seen from the main monitor
export function monitorLabels(screens: Screen[]): { name: string; label: string }[] {
  const main = (screens.find((s) => s.primary) ?? screens[0])?.rect
  const out = screens.map(({ name, rect: r }) => {
    const side = !main
      ? 'Monitor'
      : r === main
        ? 'Main'
        : r.x >= main.x + main.width
          ? 'Right'
          : r.x + r.width <= main.x
            ? 'Left'
            : r.y < main.y
              ? 'Above'
              : 'Below'
    return { name, label: `${side} (${r.width}×${r.height})` }
  })
  // two alike on one side: add Windows' display name (\\.\DISPLAY2 -> DISPLAY2)
  return out.map((o) =>
    out.filter((p) => p.label === o.label).length > 1
      ? { ...o, label: `${o.label} ${o.name.replace(/^[\\.]+/, '')}` }
      : o
  )
}

// the window shrunk to fit `area` and centred on it
export function fitInto(size: { width: number; height: number }, area: Rect): Rect {
  const width = Math.min(size.width, area.width)
  const height = Math.min(size.height, area.height)
  return {
    x: Math.round(area.x + (area.width - width) / 2),
    y: Math.round(area.y + (area.height - height) / 2),
    width,
    height
  }
}

// whether the title bar (top `bar` px) can be grabbed on some monitor: fully inside it vertically
// (8 px slack: Windows puts maximized windows slightly past the edge) and 100 px of it across
export function titleBarOnScreen(win: Rect, areas: Rect[], bar = 32): boolean {
  return areas.some(
    (a) =>
      win.y >= a.y - 8 &&
      win.y + bar <= a.y + a.height &&
      Math.min(win.x + win.width, a.x + a.width) - Math.max(win.x, a.x) >= 100
  )
}
