/* eslint-disable @typescript-eslint/no-explicit-any */
// Usage: node scripts/parity.ts [area...] [--json]
// Compares window.api results of the running Electron (9222) and Tauri (9223) apps over CDP.
type Json = unknown
interface Check {
  name: string
  args?: Json[] | ((electron: Record<string, Json>) => Promise<Json[]>)
  pick?: (v: any) => Json
  expectDiff?: 'account'
}
interface Result {
  area: string
  name: string
  status: 'SAME' | 'DIFF' | 'ERROR'
  detail: string
  account: boolean
  electron?: Json
  tauri?: Json
}

// READ-ONLY CHECKS ONLY. Never add anything that writes or changes state: create/update/close/
// delete orders or contracts, set presence, login/logout, imports, scans, force=true.
const SLUG = 'ash_prime_set'
const CHECKS: Record<string, Check[]> = {
  '5.1': [
    { name: 'getWorldState' },
    { name: 'getArbitrations' },
    {
      name: 'getArbitrationForecast',
      pick: (v) => v.slice(0, 6).map((x) => ({ start: x.start, id: x.id }))
    },
    { name: 'getAcrithisWares' }
  ],
  '5.2': [
    { name: 'getRelics', pick: (v) => v.length },
    { name: 'getItemMeta' },
    { name: 'getSyndicateShop' },
    { name: 'getPlanetIcons' },
    { name: 'getVoidTraceIcon' },
    { name: 'getMasteryIcons' },
    { name: 'getRelicDrops', args: async (api) => [(api.relics as any[])[0].id] },
    { name: 'getWikiAcquisition', args: ['Ash Prime'] }
  ],
  '5.3': [
    { name: 'getPrice', args: [SLUG] },
    { name: 'getTopOrders', args: [SLUG], expectDiff: 'account' },
    { name: 'getItemOrders', args: [SLUG], expectDiff: 'account' },
    { name: 'getCachedPrices', pick: (v) => Object.keys(v[0]).sort() },
    { name: 'getMarketStats', expectDiff: 'account' }
  ],
  '5.4': [
    { name: 'getWfmStatus', expectDiff: 'account' },
    { name: 'getWfmPresence', expectDiff: 'account' }
  ],
  // 'account' below also covers per-user data files: Tauri has its own data folder until step 7
  '5.5': [
    { name: 'getMasteryCatalog', pick: (v) => v.length },
    { name: 'getStarchartData' },
    { name: 'getInventoryMeta', pick: (v) => Object.keys(v).sort() },
    {
      name: 'getResourceCatalog',
      pick: (v) => (Array.isArray(v) ? v.length : Object.keys(v).length)
    },
    { name: 'getCraftables', pick: (v) => v.length },
    { name: 'getRecipeMap', pick: (v) => Object.keys(v).length },
    { name: 'getArchonShards' },
    { name: 'getModDetail', args: ['/Lotus/Upgrades/Mods/Warframe/AvatarShieldMaxMod'] },
    { name: 'getWarframeDetail', args: ['/Lotus/Powersuits/Ninja/Ninja'] },
    {
      name: 'getInventory',
      pick: (v) => ({ state: v.state, relics: Object.keys(v.data?.relics ?? {}).length }),
      expectDiff: 'account'
    }
  ],
  '5.6': [
    { name: 'getArbiState', pick: (v) => Object.keys(v ?? {}).sort(), expectDiff: 'account' },
    { name: 'getArbiRuns', pick: (v) => v.length, expectDiff: 'account' },
    { name: 'getStatsHistory', pick: (v) => v.length, expectDiff: 'account' }
  ],
  '5.7': [
    { name: 'getRivenGrades', pick: (v) => Object.keys(v ?? {}).length },
    { name: 'getRivenData', pick: (v) => Object.keys(v ?? {}).sort() },
    { name: 'getRivenCatalog', pick: (v) => (Array.isArray(v) ? v.length : Object.keys(v).length) },
    { name: 'getRivenHistory', args: ['soma'], expectDiff: 'account' },
    { name: 'sniperList', expectDiff: 'account' }
  ],
  '5.8': [
    { name: 'getOverlayHotkeys', expectDiff: 'account' },
    { name: 'getOverlayState', pick: (v) => Object.keys(v ?? {}).sort() }
  ],
  '5.9': [
    { name: 'getNotifyConfig', pick: (v) => Object.keys(v ?? {}).sort(), expectDiff: 'account' },
    { name: 'getHour12' }
  ]
}

const APPS = [
  { label: 'Electron', port: 9222, root: 'http://localhost:5173/' },
  { label: 'Tauri', port: 9223, root: 'http://localhost:1420/' }
]

async function connect(app: (typeof APPS)[number]): Promise<WebSocket> {
  let list: { url: string; webSocketDebuggerUrl: string }[]
  try {
    list = await (await fetch(`http://localhost:${app.port}/json/list`)).json()
  } catch {
    throw new Error(`${app.label} not reachable on port ${app.port}`)
  }
  const page = list.find((p) => p.url === app.root || p.url === app.root.replace(/\/$/, ''))
  if (!page) throw new Error(`${app.label}: no main window (${app.root}) in /json/list`)
  const ws = new WebSocket(page.webSocketDebuggerUrl)
  await new Promise((res, rej) => {
    ws.onopen = res
    ws.onerror = () => rej(new Error(`${app.label}: CDP connect failed`))
  })
  return ws
}

let nextId = 1
function evaluate(ws: WebSocket, expression: string): Promise<Json> {
  const id = nextId++
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout')), 60000)
    ws.addEventListener('message', function on(ev) {
      const m = JSON.parse(String(ev.data))
      if (m.id !== id) return
      ws.removeEventListener('message', on)
      clearTimeout(timer)
      if (m.error) return reject(new Error(m.error.message))
      const r = m.result
      if (r.exceptionDetails)
        return reject(
          new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text)
        )
      resolve(r.result.value)
    })
    ws.send(
      JSON.stringify({
        id,
        method: 'Runtime.evaluate',
        params: { expression, awaitPromise: true, returnByValue: true }
      })
    )
  })
}

const call = (ws: WebSocket, name: string, args: Json[]): Promise<Json> =>
  evaluate(ws, `window.api.${name}(...${JSON.stringify(args)})`)

// Shape summary: type, array length + first item's keys, object keys + nested array counts.
export function summarise(v: any): Json {
  if (v === null || v === undefined) return String(v)
  if (Array.isArray(v))
    return {
      type: 'array',
      length: v.length,
      firstKeys: v[0] && typeof v[0] === 'object' ? Object.keys(v[0]).sort() : typeof v[0]
    }
  if (typeof v === 'object') {
    const keys = Object.keys(v).sort()
    const arrays: Record<string, number> = {}
    for (const k of keys) if (Array.isArray(v[k])) arrays[k] = v[k].length
    return { type: 'object', keys, arrays }
  }
  return typeof v
}

const args = process.argv.slice(2)
const asJson = args.includes('--json')
const wanted = args.filter((a) => !a.startsWith('--'))
const areas = wanted.length ? wanted : Object.keys(CHECKS)
const unknown = areas.filter((a) => !CHECKS[a])
if (unknown.length) {
  console.error(`unknown area: ${unknown.join(', ')} (have ${Object.keys(CHECKS).join(', ')})`)
  process.exit(2)
}

let sockets: WebSocket[]
try {
  sockets = await Promise.all(APPS.map(connect))
} catch (e) {
  console.error((e as Error).message)
  process.exit(2)
}
const [el, ta] = sockets

const results: Result[] = []
for (const area of areas) {
  for (const c of CHECKS[area]) {
    const account = c.expectDiff === 'account'
    const r: Result = { area, name: c.name, status: 'SAME', detail: '', account }
    try {
      const api = typeof c.args === 'function' ? { relics: await call(el, 'getRelics', []) } : {}
      const a = typeof c.args === 'function' ? await c.args(api) : (c.args ?? [])
      const [ve, vt] = await Promise.all([call(el, c.name, a), call(ta, c.name, a)])
      const f = c.pick ?? summarise
      r.electron = f(ve)
      r.tauri = f(vt)
      if (JSON.stringify(r.electron) !== JSON.stringify(r.tauri)) {
        r.status = 'DIFF'
        r.detail = `E=${JSON.stringify(r.electron)} T=${JSON.stringify(r.tauri)}`.slice(0, 300)
      }
    } catch (e) {
      r.status = 'ERROR'
      r.detail = (e as Error).message.slice(0, 300)
    }
    results.push(r)
  }
}
sockets.forEach((s) => s.close())

const bad = results.filter((r) => r.status !== 'SAME' && !(r.account && r.status === 'DIFF'))
if (asJson) console.log(JSON.stringify(results, null, 2))
else {
  for (const r of results) {
    const label = r.account && r.status === 'DIFF' ? 'DIFF' : r.status
    const detail = r.account && r.status === 'DIFF' ? `differs (account) ${r.detail}` : r.detail
    console.log(`${r.area}  ${r.name}  ${label}  ${detail}`.trimEnd())
  }
  console.log(`${results.length} checks, ${bad.length} unexpected`)
}
process.exit(bad.length ? 1 : 0)
