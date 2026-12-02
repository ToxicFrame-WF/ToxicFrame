# Changelog

What changed in each ToxicFrame release, newest first. Full notes and downloads: [Releases](https://github.com/ToxicFrame-WF/ToxicFrame/releases).

## [1.0.0] - 2026-12-01

Rebuilt on a new base (Tauri instead of Electron): the same app and features, a 6 MB installer instead of 123 MB, a faster start, and automatic updates.

### Added
- Automatic updates, with a choice of **Stable** or **Beta** updates in Settings › Other › Updates.
- Optional tray icon: Settings › General › "Keep running in the tray when the window is closed".
- Starting ToxicFrame a second time brings the open window to the front; the window opens where you left it.
- On the first start, your data (trades, stats, arbitration runs, riven history, notification settings, inventory) is copied from the old app. Settings come along if you ran 0.1.0-beta.4 once.

### Changed
- Data now lives in `%APPDATA%\ToxicFrame`. The old app's folder is only read, never changed.
- Riven overlay: "Better roll — keep this one" counts wanted stats before roll strength. With "keep overlays when alt-tabbed" on, overlays stay up until Warframe closes. The panel stays up while a cycle animates and disappears 1–2 s after you leave the rolling screen.

### Fixed
- Riven overlay reads more cards correctly (faction negative at the card edge, `%` read as a digit, stat names over two lines, two lines read as one, "Slash" next to its icon), and the game cursor over the card no longer swaps a good reading for a worse one.
- No grey frame around the overlay panels; no empty blue window while the app starts.
- The relic overlay no longer shows "Waiting for your inventory" while the app has it.

### Notes
- Install it next to the old version, then uninstall the old one in Windows Settings › Apps. Sign in to warframe.market again (the login is not copied).

## [0.1.0-beta.4] - 2026-12-01

The last release of the Electron app.

### Added
- "ToxicFrame has moved" notice with a download link once 1.0 is published; settings are saved for 1.0 to take over.
- Settings export/import includes notification settings (never the Discord webhook).

### Changed
- Item data comes from browse.wf, DE's exports and drop tables, and the Warframe wiki instead of the @wfcd/items package. A relic counts as vaulted once DE's drop tables no longer list where it drops.
- Weapon and Warframe windows show polarity icons instead of letters.
- "Link warframe.market" in the top bar opens the sign-in directly.

### Fixed
- Blank relic pictures and missing pictures for the newest Prime parts.
- The riven overlay fixes listed under 1.0.0.

## [0.1.0-beta.3] - 2026-11-29

### Added
- **Requiem** tab in the Relic planner; Requiem Eterna counts as an owned relic.
- Trading analytics: Markup with Paid and Farmed worth columns; hover a set to see the sale split across its parts.
- The riven weapon variant list marks the variants you own.

### Changed
- The Recommended relics overlay uses the Relic planner's ranking, filters and sort.
- Relics are valued at the refinement you own; "Best upgrade" starts from your current refinement.
- Set vs parts and Flip finder use prices from online players; unchecked rows show greyed weekly estimates. "Live" means checked in the last 30 minutes; troll orders are ignored.
- Every page uses the same search box and filter panel.
- Items are matched by game ID across sources (591 of 591 Prime parts recognised, up from 435).

### Fixed
- Relics still loading prices rank last instead of counting as 0p; a set sale is no longer counted twice; "Relics opened" no longer counts relics sold or traded away.
- Arbitrations: a run left open by a crash no longer shows as "recording"; faster start.
- Rivens: melee Range shown flat (+2.3); "MR15" no longer glued onto the last stat.
- OCR falls back to English; overlays from game events open on the right monitor; failed downloads retry later.

## [0.1.0-beta.2] - 2026-11-27

### Added
- My orders redesign: attention groups, undercut alerts, week median, status line.
- My contracts: working contract actions, hidden contracts, riven detail and relist.
- Weekly Endgame streak recorded app-wide.
- Bug report form and security contact.

### Fixed
- Fixes from two code audits (40 findings).

## [0.1.0-beta.1] - 2026-11-27

The first public beta: inventory with prices, relic planner and reward overlay, mastery helper, rivens (auction search, fair prices, alerts), trading (warframe.market orders and automatic trade log), arbitrations (schedule, tiers, alerts, live run tracking) and world timers.

[1.0.0]: https://github.com/ToxicFrame-WF/ToxicFrame/releases/tag/v1.0.0
[0.1.0-beta.4]: https://github.com/ToxicFrame-WF/ToxicFrame/releases/tag/v0.1.0-beta.4
[0.1.0-beta.3]: https://github.com/ToxicFrame-WF/ToxicFrame/releases/tag/v0.1.0-beta.3
[0.1.0-beta.2]: https://github.com/ToxicFrame-WF/ToxicFrame/releases/tag/v0.1.0-beta.2
[0.1.0-beta.1]: https://github.com/ToxicFrame-WF/ToxicFrame/releases/tag/v0.1.0-beta.1
