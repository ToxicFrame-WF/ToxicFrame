import Dropdown from './Dropdown'
import { useEffect, useState } from 'react'
import WfmLogin from './WfmLogin'
import OverlayHotkeys from './overlay/OverlayHotkeys'
import CycleAlertPicker from './CycleAlertPicker'
import { KUVA_RESOURCE, NEW_ITEM_GROUPS } from '../newItems'
import * as cache from '../apiCache'
import { SearchBox } from './SearchBox'
import {
  Refinement,
  exportSettings,
  importSettings,
  resetSettings,
  TIMERS_CARDS,
  updateSettings,
  useSettings
} from '../settings'

export type Tab = 'general' | 'overlays' | 'notifications' | 'newItems' | 'other'
const TABS: { id: Tab; label: string }[] = [
  { id: 'general', label: 'General' },
  { id: 'overlays', label: 'Overlays' },
  { id: 'notifications', label: 'Notifications' },
  { id: 'newItems', label: 'New Items' },
  { id: 'other', label: 'Other' }
]

function Section({
  title,
  action,
  children
}: {
  title: string
  action?: React.ReactNode
  children: React.ReactNode
}): React.JSX.Element {
  return (
    <div className="mb-4 rounded-xl border border-slate-700 bg-slate-800 p-4">
      <div className="mb-2 flex items-center justify-between">
        <span className="text-sm font-semibold">{title}</span>
        {action}
      </div>
      {children}
    </div>
  )
}

// A switch row. `soon` rows belong to features that are not built yet: they are shown but disabled.
export function Toggle({
  on,
  onChange,
  label,
  hint,
  soon
}: {
  on?: boolean
  onChange?: (v: boolean) => void
  label: string
  hint?: string
  soon?: boolean
}): React.JSX.Element {
  return (
    <div
      onClick={() => !soon && onChange?.(!on)}
      className={`flex items-center gap-3 border-t border-slate-700/70 py-2.5 first:border-t-0 ${soon ? 'cursor-default opacity-50' : 'cursor-pointer'}`}
    >
      <span
        role="switch"
        aria-checked={Boolean(on)}
        className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${on && !soon ? 'bg-cyan-600' : 'bg-slate-700'}`}
      >
        <span
          className={`absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white transition-transform ${on && !soon ? 'translate-x-5' : ''}`}
        />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm">{label}</span>
        {hint && <span className="block text-xs text-slate-400">{hint}</span>}
      </span>
      {soon && <span className="text-[10px] uppercase text-slate-500">soon</span>}
    </div>
  )
}

function Slider({
  label,
  value,
  min,
  max,
  onChange
}: {
  label: string
  value: number
  min: number
  max: number
  onChange: (v: number) => void
}): React.JSX.Element {
  return (
    <label className="flex items-center gap-3 py-1.5 text-sm">
      <span className="w-40">{label}</span>
      <input
        type="range"
        min={min}
        max={max}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="flex-1"
      />
      <span className="w-12 text-right tabular-nums">{value}</span>
    </label>
  )
}

type Preview = 'recommend' | 'rewards' | null

// shows the real panel on the desktop while on; leaving the tab or closing the dialog hides it
function PreviewButton({
  kind,
  preview,
  set
}: {
  kind: Exclude<Preview, null>
  preview: Preview
  set: (k: Preview) => void
}): React.JSX.Element {
  return (
    <button
      onClick={() => set(preview === kind ? null : kind)}
      className={`rounded-lg px-3 py-2 text-sm ring-1 ring-slate-600 ${preview === kind ? 'bg-cyan-600' : 'bg-slate-900'}`}
    >
      Preview
    </button>
  )
}

function OverlaysTab({ btn }: { btn: string }): React.JSX.Element {
  const settings = useSettings()
  const [preview, setPreview] = useState<Preview>(null)
  useEffect(() => {
    window.api.previewOverlay(preview)
  }, [preview])
  useEffect(() => () => window.api.previewOverlay(null), [])
  return (
    <>
      <Notice>
        Overlays only show when Warframe runs in borderless windowed mode. They open by themselves
        on the relic, reward and riven screens. The interact hotkey (Ctrl+Tab by default) makes an
        open overlay clickable: drag its top bar to move it, its corner to resize it.
      </Notice>
      <Section title="Setup">
        <label className="mb-3 flex items-center justify-between gap-3 text-sm">
          Warframe menu scale: match Menu Scale in Warframe (Options, Interface)
          <input
            type="number"
            min={50}
            max={100}
            value={settings.menuScale}
            onChange={(e) => updateSettings({ menuScale: Number(e.target.value) || 0 })}
            onBlur={() =>
              updateSettings({
                menuScale: Math.min(100, Math.max(50, Math.round(settings.menuScale) || 100))
              })
            }
            className="w-20 border border-white/15 bg-slate-900 px-2 py-1 text-right outline-none"
          />
        </label>
        <Toggle
          on={settings.overlayKeepTabbed}
          onChange={(v) => updateSettings({ overlayKeepTabbed: v })}
          label="Keep overlays when tabbed out"
          hint="Open panels stay on top of other apps after you alt-tab out of Warframe (they are not re-read until you return)"
        />
        <Toggle
          on={settings.overlayInCapture}
          onChange={(v) => updateSettings({ overlayInCapture: v })}
          label="Show overlays in screenshots and streams"
          hint="For sharing on Discord. While on, the app's own screen reads see the panels too and can misread a screen; applies from the next panel shown"
        />
        <Toggle
          on={settings.overlayTrace}
          onChange={(v) => updateSettings({ overlayTrace: v })}
          label="Overlay debug trace"
          hint="Writes what the screen watcher sees to overlay-trace.log in the app data folder, for bug reports"
        />
        <button onClick={() => void window.api.resetOverlayPositions()} className={btn}>
          Reset overlay positions
        </button>
      </Section>
      <Section title="Recommended relics">
        <Toggle
          on={settings.overlayRecommend}
          onChange={(v) => updateSettings({ overlayRecommend: v })}
          label="Recommended relics overlay"
          hint="Uses the filters saved with Apply filters to overlay on the Relic planner"
        />
        <Slider
          label="Size (%)"
          min={75}
          max={175}
          value={settings.recommendSize}
          onChange={(v) => updateSettings({ recommendSize: v })}
        />
        <Slider
          label="Opacity (%)"
          min={40}
          max={100}
          value={settings.recommendOpacity}
          onChange={(v) => updateSettings({ recommendOpacity: v })}
        />
        <Slider
          label="Rows shown"
          min={1}
          max={4}
          value={settings.recommendRows}
          onChange={(v) => updateSettings({ recommendRows: v })}
        />
        <PreviewButton kind="recommend" preview={preview} set={setPreview} />
      </Section>
      <Section title="Relic rewards">
        <Toggle
          on={settings.overlayRewards}
          onChange={(v) => updateSettings({ overlayRewards: v })}
          label="Relic rewards overlay"
          hint="Plat, ducats and how many you own for each reward card"
        />
        <Slider
          label="Size (%)"
          min={75}
          max={150}
          value={settings.rewardsSize}
          onChange={(v) => updateSettings({ rewardsSize: v })}
        />
        <Slider
          label="Opacity (%)"
          min={40}
          max={100}
          value={settings.rewardsOpacity}
          onChange={(v) => updateSettings({ rewardsOpacity: v })}
        />
        <PreviewButton kind="rewards" preview={preview} set={setPreview} />
      </Section>
      <Section title="Rivens">
        <Toggle
          on={settings.overlayRiven}
          onChange={(v) => updateSettings({ overlayRiven: v })}
          label="Riven overlay"
          hint="Grades, similar listings and suggested rolls beside the riven card on the riven cycle screen"
        />
        <Slider
          label="Size (%)"
          min={75}
          max={150}
          value={settings.rivenSize}
          onChange={(v) => updateSettings({ rivenSize: v })}
        />
      </Section>
      <Section title="Hotkeys">
        <OverlayHotkeys />
      </Section>
    </>
  )
}

function Notice({ children }: { children: React.ReactNode }): React.JSX.Element {
  return (
    // plain text: a rounded-xl box inside main turns into a framed NC panel
    <p className="mb-2 px-1 text-sm text-slate-300">{children}</p>
  )
}

const ROUTE_ROWS: [NotifyKind, string][] = [
  ['arbitration', 'Arbitrations'],
  ['marketDeal', 'Market deals'],
  ['undercut', 'Undercut orders'],
  ['trade', 'Trades'],
  ['reward', 'Rewards'],
  ['chat', 'In-game messages'],
  ['cycle', 'World cycles'],
  ['fissure', 'Fissures'],
  ['sniper', 'Riven sniper']
]
const ROUTE_COLS = ['windows', 'discord'] as const
const inputCls = 'w-full rounded-lg bg-slate-900 px-3 py-2 text-sm ring-1 ring-slate-600'

// chip colours where the game has them: Archon shards by colour, mods and arcanes by rarity
const SHARD_COLOR: Record<string, string> = {
  Crimson: '#f87171',
  Amber: '#facc15',
  Azure: '#60a5fa',
  Violet: '#c084fc',
  Topaz: '#fb923c',
  Emerald: '#34d399',
  Tauforged: '#fde68a'
}
const RARITY_COLOR: Record<string, string> = {
  Common: '#d09a6a', // bronze
  Uncommon: '#cfd6e0', // silver
  Rare: '#e8c25a', // gold
  Legendary: '#ece9ff' // platinum
}
const chipColor = (group: string, sub: string): string =>
  (group === 'shard' && SHARD_COLOR[sub]) ||
  ((group === 'mod' || group === 'arcane') && RARITY_COLOR[sub]) ||
  '#67e8f9'

const NEW_ITEM_SECTIONS: [string, string[]][] = [
  ['Relics & parts', ['relic', 'part']],
  ['Mods & arcanes', ['mod', 'arcane']],
  ['Rivens & Archon shards', ['riven', 'shard']],
  ['Resources & misc', ['resource', 'misc']]
]

function NewItemsTab(): React.JSX.Element {
  const hidden = useSettings().newItemsHidden
  const set = (id: string, on: boolean): void =>
    updateSettings({
      newItemsHidden: on ? hidden.filter((h) => h !== id) : [...hidden, id]
    })
  return (
    <>
      <Notice>Choose what the &apos;new items found&apos; pop-up reports after a mission.</Notice>
      {NEW_ITEM_SECTIONS.map(([title, ids]) => (
        <Section key={title} title={title}>
          {NEW_ITEM_GROUPS.filter((g) => ids.includes(g.id)).map((g) => {
            const off = hidden.includes(`${g.id}:*`)
            return (
              <div
                key={g.id}
                className="flex items-start gap-x-4 border-t border-slate-700/70 first:border-t-0"
              >
                <div className="w-40 shrink-0">
                  <Toggle on={!off} onChange={(v) => set(`${g.id}:*`, v)} label={g.label} />
                </div>
                {/* sub-types wrap in their own column, never under the type's switch */}
                <div
                  className={`flex flex-1 flex-wrap items-center gap-1.5 py-2.5 text-sm ${off ? 'pointer-events-none opacity-40' : ''}`}
                >
                  {g.subs.map((sub) => {
                    const id = `${g.id}:${sub}`
                    const on = !hidden.includes(id)
                    const c = chipColor(g.id, sub)
                    return (
                      <button
                        key={sub}
                        onClick={() => set(id, !on)}
                        aria-pressed={on}
                        style={on ? { borderColor: c, background: `${c}33`, color: c } : undefined}
                        className={`nc-quiet rounded-full border px-2.5 py-0.5 text-xs ${on ? '' : '!border-white/15 bg-slate-800 text-slate-400'}`}
                      >
                        {sub}
                      </button>
                    )
                  })}
                  {g.id === 'resource' && <ResourceOnly />}
                </div>
              </div>
            )
          })}
        </Section>
      ))}
    </>
  )
}

// "Track only": pick single resources; the list opens inline so the modal cannot clip it
function ResourceOnly(): React.JSX.Element {
  const only = useSettings().newItemsResourceOnly
  const [catalog, setCatalog] = useState<{ uniqueName: string; name: string }[]>([])
  const [adding, setAdding] = useState(false)
  const [q, setQ] = useState('')
  useEffect(() => {
    void cache
      .resourceCatalog()
      .then((c) =>
        setCatalog(
          c.some((r) => r.uniqueName === KUVA_RESOURCE.uniqueName) ? c : [...c, KUVA_RESOURCE]
        )
      )
  }, [])
  const nameOf = (k: string): string => catalog.find((r) => r.uniqueName === k)?.name ?? k
  const pick = (k: string): void => updateSettings({ newItemsResourceOnly: [...only, k] })
  const shown = catalog
    .filter((r) => !only.includes(r.uniqueName) && r.name.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => a.name.localeCompare(b.name))
  return (
    <div className="flex w-full flex-wrap items-center gap-2">
      <span className="text-slate-300">Track only:</span>
      {only.length === 0 && (
        <span className="text-slate-400">all resources of the ticked types</span>
      )}
      {only.map((k) => (
        <button
          key={k}
          onClick={() => updateSettings({ newItemsResourceOnly: only.filter((o) => o !== k) })}
          className="rounded-lg border border-violet-400/60 bg-violet-600/30 px-2 py-0.5 text-xs"
        >
          {nameOf(k)} ×
        </button>
      ))}
      <button
        onClick={() => setAdding(!adding)}
        className="rounded-lg border border-violet-400/60 px-2 py-0.5 text-xs text-violet-300"
      >
        + Add…
      </button>
      {adding && (
        <div className="w-full max-w-sm rounded-lg border border-slate-600 bg-slate-900 p-2">
          <SearchBox value={q} onChange={setQ} placeholder="Search resources" autoFocus />
          <div className="mt-2 max-h-48 overflow-y-auto">
            {shown.map((r) => (
              <button
                key={r.uniqueName}
                onClick={() => pick(r.uniqueName)}
                className="block w-full rounded px-2 py-1 text-left hover:bg-slate-800"
                style={{ textTransform: 'none', letterSpacing: 'normal' }}
              >
                {r.name}
              </button>
            ))}
            {shown.length === 0 && <div className="p-2 text-slate-400">No resources match.</div>}
          </div>
        </div>
      )}
    </div>
  )
}

function NotificationsTab({ btn }: { btn: string }): React.JSX.Element {
  const [cfg, setCfg] = useState<NotifyConfigView | null>(null)
  const [hook, setHook] = useState('')
  const [result, setResult] = useState('')
  const [tpl, setTpl] = useState({ chat: '' })

  const load = (): void => {
    window.api.getNotifyConfig().then((c) => {
      setCfg(c)
      setTpl(c.templates)
    })
  }
  useEffect(load, [])

  const save = async (patch: Parameters<typeof window.api.setNotifyConfig>[0]): Promise<void> => {
    await window.api.setNotifyConfig(patch)
    load()
  }
  if (!cfg) return <></>

  const templates: ['chat', string, string, string][] = [
    ['chat', 'Message text', '<PLAYER_NAME>', 'Zephyr']
  ]

  return (
    <>
      <Section title="Setup">
        <div className="mb-1 text-sm">Discord webhook</div>
        <div className="flex gap-2">
          <input
            type="password"
            value={hook}
            onChange={(e) => setHook(e.target.value)}
            placeholder={
              cfg.webhookSet
                ? `Webhook saved (ends in ${cfg.webhookTail})`
                : 'https://discord.com/api/webhooks/...'
            }
            className={inputCls}
          />
          <button
            disabled={!hook.trim()}
            onClick={() => {
              const h = hook.trim()
              void save({ webhook: h })
                .then(() => window.api.getNotifyConfig())
                .then((c) =>
                  setResult(
                    c.webhookSet && c.webhookTail === h.slice(-4)
                      ? 'Saved.'
                      : 'Not saved: that is not a Discord webhook link.'
                  )
                )
              setHook('')
            }}
            className={btn}
          >
            Save
          </button>
          <button
            disabled={!cfg.webhookSet}
            onClick={() => {
              void save({ webhook: '' })
              setResult('')
            }}
            className={btn}
          >
            Clear
          </button>
        </div>
        <div className="mt-2 flex items-center gap-3">
          <button
            disabled={!cfg.webhookSet}
            onClick={() => {
              setResult('Sending...')
              window.api
                .testNotify()
                .then((r) => setResult(r.ok ? 'Sent.' : `Failed: ${r.error}`))
                .catch(() => setResult('Failed.'))
            }}
            className={btn}
          >
            Send test
          </button>
          {result && <span className="text-sm text-sky-300">{result}</span>}
        </div>
        <p className="mt-2 text-xs text-slate-400">
          Treat the webhook like a password: anyone with it can post in your channel.
        </p>
      </Section>

      <Section title="Where notifications go">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-slate-400">
              <th className="py-1 font-normal" />
              {ROUTE_COLS.map((c) => (
                <th key={c} className="w-20 py-1 text-center font-normal capitalize">
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {ROUTE_ROWS.map(([kind, label]) => (
              <tr key={kind} className="border-t border-slate-700/70">
                <td className="py-2">{label}</td>
                {ROUTE_COLS.map((c) => (
                  <td key={c} className="text-center">
                    <input
                      type="checkbox"
                      checked={cfg.routes[kind][c]}
                      disabled={c === 'discord' && !cfg.webhookSet}
                      onChange={(e) => void save({ routes: { [kind]: { [c]: e.target.checked } } })}
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-2 text-xs text-slate-400">
          {!cfg.webhookSet && 'Save a Discord webhook above to send there. '}
          Arbitration alert rules are set under Arbitrations &gt; Alerts &amp; favorites.
        </p>
      </Section>

      <Section title="In-game messages">
        <Toggle
          on={cfg.chatOnlyBackground}
          onChange={(v) => void save({ chatOnlyBackground: v })}
          label="Only notify while Warframe is in the background"
          hint="Off: you also get them while you're playing"
        />
        {templates.map(([key, label, tag, sample]) => (
          <div key={key} className="mb-3 last:mb-0">
            <div className="mb-1 flex items-center justify-between text-sm">
              <span>
                {label} <span className="text-slate-400">({tag})</span>
              </span>
              <button onClick={() => void save({ templates: { [key]: '' } })} className={btn}>
                Reset
              </button>
            </div>
            <input
              value={tpl[key]}
              onChange={(e) => setTpl({ ...tpl, [key]: e.target.value })}
              onBlur={() => void save({ templates: { [key]: tpl[key] } })}
              className={inputCls}
            />
            <div className="mt-1 text-xs text-slate-400">
              Preview: {tpl[key].split(tag).join(sample)}
            </div>
          </div>
        ))}
      </Section>

      <Section title="World cycle reminders">
        <CycleAlertPicker />
        <p className="mt-2 text-xs text-slate-400">
          Notifies before the chosen state starts. Also set from the bell on Timers › World cycles.
        </p>
      </Section>
    </>
  )
}

export default function SettingsDialog({
  onClose,
  initialTab = 'general'
}: {
  onClose: () => void
  initialTab?: Tab
}): React.JSX.Element {
  const [tab, setTab] = useState<Tab>(initialTab)
  const [message, setMessage] = useState('')
  const [version, setVersion] = useState<string | null>(null)
  const [updateMsg, setUpdateMsg] = useState('')
  const [wfm, setWfm] = useState<WfmStatus>({ linked: false })
  const [loginOpen, setLoginOpen] = useState(false)
  const settings = useSettings()
  const [monitors, setMonitors] = useState<{ name: string; label: string }[]>([])

  useEffect(() => {
    window.api
      .listMonitors()
      .then(setMonitors)
      .catch(() => {})
    window.api
      .getAppVersion()
      .then(setVersion)
      .catch(() => {})
    window.api
      .getWfmStatus()
      .then(setWfm)
      .catch(() => {})
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const downloadSettings = async (): Promise<void> => {
    // notifications live in the main process; the webhook never reaches the page, so it isn't exported
    const { routes, templates, chatOnlyBackground } = await window.api.getNotifyConfig()
    const text = JSON.stringify(
      { ...JSON.parse(exportSettings()), notify: { routes, templates, chatOnlyBackground } },
      null,
      2
    )
    const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }))
    const a = document.createElement('a')
    a.href = url
    a.download = 'toxicframe-settings.json'
    a.click()
    URL.revokeObjectURL(url)
  }

  const onImport = async (e: React.ChangeEvent<HTMLInputElement>): Promise<void> => {
    const file = e.target.files?.[0]
    if (!file) return
    const text = await file.text()
    e.target.value = ''
    if (!importSettings(text)) return setMessage('That file is not a valid settings file.')
    const n = (JSON.parse(text) as { notify?: Record<string, unknown> }).notify
    if (n && typeof n === 'object') {
      const chat = (n.templates as { chat?: unknown } | undefined)?.chat
      // routes are filtered to known kinds by the main process
      await window.api.setNotifyConfig({
        routes: typeof n.routes === 'object' && n.routes ? n.routes : undefined,
        templates: typeof chat === 'string' ? { chat } : undefined,
        chatOnlyBackground:
          typeof n.chatOnlyBackground === 'boolean' ? n.chatOnlyBackground : undefined
      })
    }
    setMessage(
      n ? 'Settings imported. Re-enter the Discord webhook if you use one.' : 'Settings imported.'
    )
  }

  const check = async (): Promise<void> => {
    setUpdateMsg('')
    const r = await window.api.checkForUpdates({ manual: true })
    if (r === 'none') setUpdateMsg("You're up to date.")
    if (r === 'error') setUpdateMsg("Couldn't check for updates.")
  }

  const btn =
    'rounded-lg border border-slate-600 bg-slate-900 px-3 py-1.5 text-sm hover:bg-slate-700'

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-6"
      onClick={onClose}
    >
      <div
        className="flex h-[80vh] w-full max-w-3xl flex-col rounded-2xl border border-slate-600 bg-slate-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-6 py-4">
          <span className="text-xl font-bold">Settings</span>
          <button
            onClick={onClose}
            className="rounded-lg px-3 py-1 text-xl text-slate-400 hover:bg-slate-800"
          >
            ✕
          </button>
        </div>
        <div className="flex gap-5 border-b border-slate-700 px-6">
          {TABS.map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`border-b-2 pb-3 text-sm ${tab === t.id ? 'border-violet-400 font-semibold text-white' : 'border-transparent text-slate-400 hover:text-slate-200'}`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-6">
          {tab === 'general' && (
            <>
              <Section title="Window & startup">
                {version && (
                  <Toggle
                    on={settings.closeToTray}
                    onChange={(v) => updateSettings({ closeToTray: v })}
                    label="Keep running in the tray when the window is closed"
                    hint="Replaces the close warning: the window only hides. Quit from the tray icon"
                  />
                )}
                <Toggle
                  on={settings.closeWarning}
                  onChange={(v) => updateSettings({ closeWarning: v })}
                  label="Show a warning when closing the main window"
                />
                <div className="flex items-center justify-between gap-4 border-t border-slate-700/70 py-2.5">
                  <div>
                    <div className="text-sm">Open ToxicFrame on monitor</div>
                    <div className="text-xs text-slate-400">
                      Opens it there maximized at every start; Off keeps the place it was closed in
                    </div>
                  </div>
                  <Dropdown
                    value={settings.startMonitor}
                    onChange={(v) => updateSettings({ startMonitor: v })}
                    options={[
                      { value: '', label: 'Off' },
                      ...monitors.map((m) => ({ value: m.name, label: m.label })),
                      // picked earlier but not connected now
                      ...(settings.startMonitor &&
                      !monitors.some((m) => m.name === settings.startMonitor)
                        ? [{ value: settings.startMonitor, label: 'Not connected' }]
                        : [])
                    ]}
                  />
                </div>
                <Toggle
                  on={settings.showRightPanel}
                  onChange={(v) => updateSettings({ showRightPanel: v })}
                  label="Show the timers & events panel"
                />
                <Toggle
                  on={settings.enableStats}
                  onChange={(v) => updateSettings({ enableStats: v })}
                  label="Enable 'Stats' tab"
                  hint="Shows or hides the Stats entry in the sidebar"
                />
              </Section>

              <Section title="Timers cards">
                {TIMERS_CARDS.map((c) => {
                  const arb = c.id === 'arbitrations'
                  const on = arb
                    ? settings.arbPrefs.showInTimers
                    : !settings.timersHidden.includes(c.id)
                  return (
                    <Toggle
                      key={c.id}
                      on={on}
                      onChange={(v) =>
                        arb
                          ? updateSettings({ arbPrefs: { ...settings.arbPrefs, showInTimers: v } })
                          : updateSettings({
                              timersHidden: v
                                ? settings.timersHidden.filter((x) => x !== c.id)
                                : [...settings.timersHidden, c.id]
                            })
                      }
                      label={c.label}
                    />
                  )
                })}
              </Section>

              <Section
                title="Warframe.market & trading"
                action={
                  wfm.linked ? (
                    <button
                      onClick={() => {
                        window.api.wfmLogout()
                        setWfm({ linked: false })
                      }}
                      className={btn}
                    >
                      Log out
                    </button>
                  ) : (
                    <button onClick={() => setLoginOpen(true)} className={btn}>
                      Link account
                    </button>
                  )
                }
              >
                <p className="mb-2 text-xs text-slate-400">
                  {wfm.linked
                    ? `Linked as ${wfm.name}. Your own orders and trading tools will use this account.`
                    : 'Not linked. Prices already load without an account; linking will add your own orders and trading tools.'}
                </p>
                <Toggle
                  on={settings.autoTrackTrades}
                  onChange={(v) => updateSettings({ autoTrackTrades: v })}
                  label="Auto-track trades"
                  hint="Marks warframe.market orders as sold when an in-game trade finishes"
                />
                <Toggle
                  on={settings.rankAware}
                  onChange={(v) => updateSettings({ rankAware: v })}
                  label="Take mod and arcane rank into account"
                  hint="My orders and Compare: lowest sell prices and Compare use only orders of the same rank as yours"
                />
                <Toggle
                  on={settings.inGameOnly}
                  onChange={(v) => updateSettings({ inGameOnly: v })}
                  label="In-game traders only in Buy / Sell"
                  hint="Turn off to also show Online and Offline traders"
                />
                <Toggle
                  on={settings.rememberWfmAuto}
                  onChange={(v) => updateSettings({ rememberWfmAuto: v })}
                  label="Remember the 'Auto' status on restart"
                  hint="Off: Auto starts switched off each time, and your last picked status is used"
                />
              </Section>

              <Section title="Data & loading">
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <div className="text-sm">Mark inventory as old after</div>
                    <div className="text-xs text-slate-400">
                      Shows &ldquo;Using old data&rdquo; when it has not updated for this long
                    </div>
                  </div>
                  <Dropdown
                    value={String(settings.staleAfterMinutes ?? 60)}
                    onChange={(v) => updateSettings({ staleAfterMinutes: Number(v) })}
                    options={[
                      ['15', '15 minutes'],
                      ['30', '30 minutes'],
                      ['60', '1 hour'],
                      ['180', '3 hours'],
                      ['720', '12 hours'],
                      ['1440', '24 hours'],
                      ['0', 'Never']
                    ].map(([value, label]) => ({ value, label }))}
                  />
                </div>
                <Toggle
                  on={settings.manualInventory}
                  onChange={(v) => updateSettings({ manualInventory: v })}
                  label="Manual inventory updates"
                  hint="The inventory helper only runs when you press Refresh."
                />
                <Toggle
                  on={settings.preloadPrices}
                  onChange={(v) => updateSettings({ preloadPrices: v })}
                  label="Load all prices when the app starts"
                  hint="Needed to sort relics by platinum value from the start. Turn off to load prices only as you scroll."
                />
                <Toggle
                  on={settings.loadAllItems}
                  onChange={(v) => updateSettings({ loadAllItems: v })}
                  label="Load all items at once on the Foundry page"
                  hint="No 'Show more' button; can be slower on big lists"
                />
              </Section>

              <Section title="Pages">
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <div className="text-sm">Refinement shown on relic cards</div>
                    <div className="text-xs text-slate-400">
                      Relic planner; also used when sorting by value
                    </div>
                  </div>
                  <Dropdown
                    value={settings.cardRefinement}
                    onChange={(v) => updateSettings({ cardRefinement: v as Refinement })}
                    options={['Intact', 'Exceptional', 'Flawless', 'Radiant'].map((r) => ({
                      value: r,
                      label: r
                    }))}
                  />
                </div>
                <Toggle
                  on={settings.formaLevels}
                  onChange={(v) => updateSettings({ formaLevels: v })}
                  label="Include levels that need formas in the Mastery Helper"
                  hint="Off: rank 40 items count as done at 30, and the mastery progress bar drops to match"
                />
                <Toggle
                  on={settings.hideFounders}
                  onChange={(v) => updateSettings({ hideFounders: v })}
                  label="Hide Founders Program items"
                  hint="Excalibur Prime, Skana Prime and Lato Prime; items you own or have levelled still show"
                />
                <Toggle
                  on={settings.autoOpenArbi}
                  onChange={(v) => updateSettings({ autoOpenArbi: v })}
                  label="Switch to the Arbitrations Live tab when a run starts"
                />
              </Section>
            </>
          )}

          {tab === 'overlays' && <OverlaysTab btn={btn} />}

          {tab === 'notifications' && <NotificationsTab btn={btn} />}

          {tab === 'newItems' && <NewItemsTab />}

          {tab === 'other' && (
            <>
              {version && (
                <Section title="Updates">
                  <p className="mb-3 text-sm text-slate-300">ToxicFrame {version}</p>
                  <div className="mb-3 flex flex-wrap items-center gap-3">
                    <span className="text-sm text-slate-300">Update channel</span>
                    {(['stable', 'beta'] as const).map((c) => (
                      <button
                        key={c}
                        aria-pressed={settings.updateChannel === c}
                        onClick={() => {
                          updateSettings({ updateChannel: c })
                          if (c === 'beta') void check()
                        }}
                        className={
                          settings.updateChannel === c
                            ? 'rounded-lg border border-violet-400/60 bg-violet-500/20 px-3 py-1.5 text-sm text-violet-200'
                            : btn
                        }
                      >
                        {c === 'beta' ? 'Beta' : 'Stable'}
                      </button>
                    ))}
                  </div>
                  <button onClick={() => void check()} className={btn}>
                    Check for updates
                  </button>
                  {updateMsg && <p className="mt-3 text-sm text-sky-300">{updateMsg}</p>}
                </Section>
              )}
              <Section title="Your settings">
                <div className="flex flex-wrap items-center gap-3">
                  <button onClick={downloadSettings} className={btn}>
                    Export settings
                  </button>
                  <label className={`${btn} cursor-pointer`}>
                    Import settings
                    <input
                      type="file"
                      accept="application/json"
                      onChange={onImport}
                      className="hidden"
                    />
                  </label>
                  <button
                    onClick={() => {
                      resetSettings()
                      setMessage('Settings reset to the defaults.')
                    }}
                    className={btn}
                  >
                    Reset all settings
                  </button>
                </div>
                {message && <p className="mt-3 text-sm text-sky-300">{message}</p>}
              </Section>
              <Section title="Credits">
                <ul className="space-y-1 text-sm text-slate-300">
                  <li>Prices and item icons: warframe.market</li>
                  <li>Game data and images: browse.wf (browse.wf/about)</li>
                  <li>Arbitration schedule and Zariman faction: browse.wf</li>
                  <li>Arbitration tier list: the Arbitration Goons (via browse.wf)</li>
                  <li>World state: Digital Extremes&apos; public world-state feed</li>
                  <li>Item and relic data: WFCD (warframe-items), until it moves to browse.wf</li>
                  <li>Currency, shard and syndicate pictures: the Warframe Wiki</li>
                </ul>
              </Section>
            </>
          )}
        </div>
      </div>
      {loginOpen && (
        <WfmLogin
          onClose={() => setLoginOpen(false)}
          onLinked={(name) => {
            setWfm({ linked: true, name })
            setLoginOpen(false)
          }}
        />
      )}
    </div>
  )
}
