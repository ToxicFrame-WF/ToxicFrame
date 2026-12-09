# Changelog

What changed in each ToxicFrame release, newest first. Full notes and downloads: [Releases](https://github.com/ToxicFrame-WF/ToxicFrame/releases).

## [1.0.6] - 2026-12-09

Hotfix for the Tau update: inventory refresh works again.

### Fixed

- **Inventory:** refreshing failed with "Warframe's server or the network isn't answering" since the Tau update. The game now keeps an older session in memory that Warframe's server turns down; ToxicFrame now skips it and uses the current one.

### Changed

- **Game data:** item names, pictures and other data from browse.wf are checked for updates every hour instead of once a week, so new content shows up sooner after a game update.

## [1.0.5] - 2026-12-09

Fixes for undercut checks, reward alerts and missing pictures, plus an overlay debug trace: if an overlay panel doesn't work right for you, turn it on and send us the log.

### Added

- **Overlay:** Settings › Overlays › Setup › "Overlay debug trace". If a panel doesn't show, shows at the wrong time or closes by itself, please:
  1. Turn the trace on.
  2. Play until it happens again, and note roughly when.
  3. Send `overlay-trace.log` from `%APPDATA%\ToxicFrame` in a [GitHub issue](https://github.com/ToxicFrame-WF/ToxicFrame/issues), with your resolution and Menu Scale.
  4. Turn the trace off again.

  It's off by default, and the file stays under 1 MB.

### Changed

- **Timers:** bounties, Zariman and Archimedea texts are re-checked every 5 minutes instead of every hour. If they can't be fetched, the right panel says they may be out of date.

### Fixed

- **My orders:**
  - The undercut alert and the My orders row now use the same rule, so they no longer disagree: only in-game sellers of the same rank count, and troll prices are ignored.
  - With an undercut % set, an order already at or below the lowest price is no longer flagged.
- **Alerts:** reward alerts (Catalysts, Reactors, Exilus adapters, chosen parts) now work whichever tab is open, not only on Timers. After a restart, only new rewards are announced.
- **Overlay:** the relic recommendation panel no longer flashes open for a second during missions. Without the game log's confirmation it now waits for a second matching frame (half a second).
- **Pictures:** on a first start, relic, shop, mastery, crafting and inventory pictures appear as soon as the picture list has downloaded, without a restart.
- **My contracts:** the riven count only counts real rivens.

### Known issues

- **Overlay:**
  - On the relic picker it can close and reopen a few times.
  - The rewards panel can take about 10 seconds to appear, while Warframe writes the reward screen to its log.
  - A reward can now and then be shown under the wrong name and price (seen once: Cedo Prime Stock as "Cedo Stock").
  - From 1.0.4, still open: reward names over a bright item picture, and the riven cycle cost with the High Contrast theme, can be misread.
  - Screen detection was measured at 2560×1440 with Menu Scale 85; other resolutions or menu scales may misbehave. If panels act up, please send a debug trace (see Added).
- **Auto-track:** a trade shows up once Warframe writes it to its log, which can take up to about a minute.

## [1.0.4] - 2026-12-08

The overlay now works with every UI theme, including Vitruvian, the game's default. Plus Darvo's daily deal on Timers, bulk actions for your orders, mods and arcanes split by rank, and a Flip finder that only shows flips you can actually make.

### Added

- **Timers:**
  - Darvo's daily deal, with the original price, stock left and the warframe.market price in its hover card.
  - Settings › General › Timers cards: hide any Timers card you don't use.
- **My orders:** Bulk actions: make all visible, make all invisible, or delete all of the orders your filters show.
- **Profile:** Forma, Reactor, Catalyst and Exilus tiles in the header, with blueprints in the hover card.
- **Rivens › Stash:** sort by Required MR, Rerolls or Stat perfectness (how good each stat's roll is within its range, also shown on the card).
- **Data export:** Stats CSV with your trades and balance history, ready for a spreadsheet.
- **Weekly:** Deep and Temporal Archimedea tick themselves when the game log shows a finished run.
- **New items:** veiled rivens show their picture and how many you have.

### Changed

- **Market activity › Flip finder:** your buy order is now priced from this week's real low-end sales, not from lowball buy orders that never fill. Items whose buyers all bid far below the market are skipped. Columns are now "Your buy order" and "Your listing". Live deal alerts use the same prices.
- **Inventory:** mods and arcanes get one card per rank, each with its own count, slotted copies and price.
- **Foundry:** Noise has its own cell in weapon stats.
- **My orders / My contracts:** the Bulk actions button matches the Filters button.

### Fixed

- **Overlay:**
  - Works with every UI theme. Before, the relic, Void Relics and riven panels only opened with the Stalker theme. Checked with Stalker, Vitruvian and High Contrast.
  - Rivens opened from chat are recognised again on HDR monitors.
- **Auto-track:** selling or buying a ranked mod now closes your matching order. Ranked mods tracked by older versions show under their plain name in Stats.
- **Weekly:** Netracell runs no longer tick Deep Archimedea by themselves.
- **Window:** ToxicFrame opens maximized on the monitor you last used it on, not always on the main monitor.

### Known issues

- **Flip finder:** after updating, the list fills in again over about 15 minutes while the app rescans the market.
- **Overlay:**
  - Screen detection was measured at 2560×1440 with the game's Menu Scale at 85. At other resolutions or menu scales, panels may not show or may show at the wrong time. If that happens to you, please report your resolution and menu scale.
  - A reward name whose first line sits over a bright item picture can lose that line, and that card then shows no price.
  - With the High Contrast theme, the riven cycle cost can be misread, so the riven planner may show the wrong Kuva cost.
- **Auto-track:** a trade shows up once Warframe writes it to its log, which can take up to about a minute.

## [1.0.3] - 2026-12-08

The in-game overlay is rebuilt: you can click, drag and resize its panels, and it shows within about a second. Plus alerts for fissures and world cycles, with live countdowns on Discord.

### Added

- **Overlay:**
  - Panels are clickable: hold Ctrl+Tab (changeable) while a panel shows to click it, drag it, or resize it with its cyan corner grip. **Reset overlay positions** in Settings puts them back.
  - The rewards panel marks the best pick in green with a BEST chip.
  - The Recommended relics panel also shows on the orbiter's Void Relics screen and follows the Relic planner's new "Requiem relics" filter.
  - A hotkey to read the reward screen on demand, next to the riven and show/hide hotkeys.
  - Setting to show or hide the panels in screenshots, F6 / Print Screen and Discord streams (hidden by default).
  - "Riven cards size" setting.
- **Alerts:**
  - Fissures: the bell on the Fissures tab sets rules (type, relic, mission). You get one alert per matching fissure, in Windows and/or Discord.
  - World cycles: a bell on Timers › World cycles picks which cycle changes to be reminded of.
  - Discord alerts for fissures, world cycles and arbitrations show a live countdown ("in 9 minutes").
- **Market activity › Set vs parts:** with "Show owned" on, each set shows how many complete sets you could build from your parts.
- **Settings › General:** "Open ToxicFrame on monitor" picks the monitor ToxicFrame opens on, maximized, at every start. It replaces "Move to a secondary monitor".

### Changed

- **Overlay:** rebuilt with one window per panel; panels show within about a second. The relics panel counts the Requiem tab.
- **Settings:** General, Overlays, Notifications and New Items tabs regrouped into clearer sections. New Items uses switches and coloured chips (shard colours, mod and arcane rarities).

### Fixed

- **Overlay:**
  - The mouse reaches the panels (known issue in 1.0.2).
  - Panels no longer close on their own or freeze after the app sits idle.
  - No reward panel in the middle of a mission; steadier riven panel.
  - Any key combination can be recorded as a hotkey, including Ctrl+Tab.
- **Window:** "Move to a secondary monitor" could put the window off-screen with its title bar out of reach. A window left off-screen (e.g. on an unplugged monitor) now comes back to the main monitor at start.
- **Foundry:** the Archon shard list on a Warframe card opened in the wrong place, cut off and without a background.

### Known issues

- Overlay screen detection was measured at 2560×1440 with the game's Menu Scale at 85. At other resolutions or menu scales, panels may not show or may show at the wrong time. If that happens to you, please report your resolution and menu scale.
- If you used "Move to a secondary monitor", pick your monitor again in Settings › General.

## [1.0.2] - 2026-12-05

Trades are tracked from the game by themselves again, prices only count players who can trade right now, and the relic overlay is steadier.

### Added

- **My orders:** pressing **Sold** for a trade that was already tracked counts it once, not twice.
- **Market activity:** a refresh button for the top 10 rows. Items you search in Buy / Sell refresh first, along with their whole set. "Show owned" shows how many of each part you own in Set vs parts.
- **Analytics:** Net over time by calendar day, with a hover card for each day. New "Latest trade" sort in Trade breakdown.
- **Stats / Analytics:** a refresh button. Both pages, My orders and My contracts update by themselves after a trade.
- **Inventory Sets:** clicking a part opens it in Buy / Sell.

### Changed

- **Prices:** "lowest" and live prices only count sellers who are in game, so they match what you can actually buy. A lone order far below (or above) both the next order and the week's median is ignored as a troll price.
- **warframe.market status:** the app shows your real status from the website, and sets you invisible when you quit.
- **Buy / Sell:** the button turns green and says "Order posted" when an order goes up.
- **Whisper alerts** only for chats someone else starts.
- **Look:** hover tips use the app's style everywhere, the Arbitration history uses the same sort control as other lists, and "Trade rankings" is now "Trade breakdown".
- **Clock:** 12/24-hour time follows your Windows setting.
- **Installer:** "Create desktop shortcut" is unticked by default.

### Fixed

- **Trade tracking:** trades made in game are logged again from the game log, with platinum and clean item names. They close the matching warframe.market order. A green "Trade tracked" note appears top right, and Discord gets the same message.
- Missing pictures for some Prime sets and arcanes.
- Doubled Archwing part names ("Kaszas Kaszas Blade").
- **Relic overlay:** the Recommended relics panel no longer disappears on its own, or when you press Ctrl+Tab. It follows the **All** era tab.
- Arbitration schedule could stay out of date for up to a week.

### Known issues

- The overlay can't be scrolled or clicked yet (Ctrl+Tab shows the frame, but the mouse still goes to the game). A rework of the overlay is planned.

## [1.0.1] - 2026-12-04

Faster pages, less memory, and a round of trading improvements.

### Added

- **My orders:** undercut by a percentage (0 % = match the lowest seller), and **Raise** for orders priced well under the lowest seller, per row or in bulk. Each order is re-checked live before it changes.
- **My orders:** when you're offline or invisible on warframe.market, the page says so, with **Go online** and **In game** buttons.
- **New Items:** choose what the toast reports in Settings › New Items (relics by era, mods and arcanes by rarity, Prime and other parts, misc, resources, rivens, Archon shards). Rivens, shards and resource gains now show in the toast.
- **Stats:** Steel Essence and Kuva balances.
- **Syndicate shop:** Nightcap's wares (priced in Fergolyte), and sorting by platinum per 1,000 standing. Shop lists now come from the wiki and update soon after game updates.
- **Weekly tracker:** this week's Archon shard colour.
- **Rivens:** "Find similar" works for weapon variants (Prime, Kuva, Tenet …).
- **Inventory:** "Not tradable" tag, and "No orders at rank N" with the price at the nearest traded rank.
- **Weapons:** one tab per attack mode, from the wiki. Mods missing from DE's data (e.g. Cold Front) are filled in from the wiki.

### Changed

- **Speed:** Inventory, Relics, Resources, Arbitration schedule and the Stats trade list draw as you scroll instead of all at once (Inventory Mods tab 6.7 s → 0.1 s, Relics 10.7 s → 0.4 s). Prices arriving no longer redraw whole pages.
- **Memory:** the overlay window only exists while Warframe is running (saves about 70 MB the rest of the time).
- **Rivens:** one **Stash** tab; your veiled rivens are under the "Veiled (N)" button, with their market prices.
- **My orders:** calmer rows (only orders that need you stand out), one wording in the Market column ("lowest 15p · you +2"), and "Net worth of listings" in the summary.
- **My orders / My contracts:** your saved list shows instantly, also right after start and while offline, with an "Updating…" note top right until the live list arrives. My contracts' Bulk actions and List a Riven sit next to the search box.
- **Inventory:** the total value sits top right; Ducats only show where items have ducats.
- Every sortable list has the same sort control with a reverse button; filter and sort buttons look the same everywhere. Item data refreshes without restarting the app.

### Fixed

- **My contracts:** loading your contracts failed with an authorisation error.
- **Prices:** large price loads (Relics, Sets) could show "!" instead of a price.
- **Inventory:** Misc listed weapons you'd already levelled or forma'd (they can't be traded); Warframe sets listed some parts twice; the list no longer jumps to the top while you search.
- Links on Market activity didn't open; scrollbars no longer touch content or frames.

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
