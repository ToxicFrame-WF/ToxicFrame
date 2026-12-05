# ToxicFrame

A desktop companion app for Warframe: inventory, relics, mastery, rivens, syndicates, world timers, Arbitrations, warframe.market trading with an automatic trade log, and stats.

Built with [Tauri 2](https://tauri.app), React and TypeScript, with Rust for the parts a web view can't do.

## Download

Get the latest installer from the [Releases](../../releases) page.

- **Windows:** download `ToxicFrame_<version>_x64-setup.exe` and run it. The app is not code-signed yet, so Windows SmartScreen may warn you: click **More info → Run anyway**.
- **Linux:** coming later.

## Is this safe? Will I get banned?

As with any third-party tool, **use it at your own risk**. ToxicFrame is not affiliated with or endorsed by Digital Extremes.

What the app touches, so you can judge for yourself (all code is in this repo):

- **The inventory helper** (`toxicframe/src-tauri/helper/`, Rust) opens the Warframe process **read-only**, finds your session string in memory and uses it for one thing: requesting your own inventory from Warframe's official API. It never writes to game memory, never injects anything, and the session string is never saved, logged or sent anywhere else.
- **Manual inventory updates**: if you want the helper to never run on its own, turn this on (you choose it on first start, or later in Settings). It then only runs when you press Refresh.
- **EE.log**: the app reads Warframe's log file from disk to notice trades and mission events.
- **warframe.market**: if you sign in, the login token is stored encrypted on your PC (Windows Credential Manager). Your password is never saved.
- **Overlays** read the screen (OCR) to show relic reward prices. They do not click or send input to the game.

## Build from source

Needs Node.js, npm and Rust (Windows).

```bash
cd toxicframe
npm install
npm run dev          # run the app
npm run build        # Windows installer (builds the helper too)
npm test             # logic tests
```

## Privacy

ToxicFrame has no account, no telemetry and no server of its own. Everything it knows about
you stays on your PC, in `%APPDATA%\ToxicFrame`.

What it connects to, and why:

- **Digital Extremes:** your inventory, using the session of your running game. That session
  is never saved and never sent anywhere else. Also the world state and drop tables.
- **warframe.market:** prices, and your orders and contracts once you sign in. Your sign-in is
  kept in Windows Credential Manager, not in a file.
- **Discord:** only if you add a webhook in Settings; then only the alerts you turn on.
- **Data sources** (browse.wf, the Warframe Wiki, the riven grade sheet) and **GitHub** for
  updates: downloads only, nothing about you is sent.

On your PC it reads the game's log file and, for the overlay, takes screenshots of the game
window. They're read on your PC by Windows' own text recognition and never saved or uploaded.

## AI use

ToxicFrame is made by one person, with AI coding assistants as a tool. I decide what gets built, try the changes myself and fix what breaks. Bug reports go to me, not a bot.

## Credits

- Game data and images: [browse.wf](https://browse.wf/about)
- Icons, texts and syndicate wares: the [Warframe Wiki](https://wiki.warframe.com) (CC BY-SA)
- Prices and trading: [warframe.market](https://warframe.market)
- World state: Digital Extremes' public feed
- Arbitration tiers: the [Arbitration Goons](https://arbi.guide/)
- Riven grades: [44bananas' sheet](https://docs.google.com/spreadsheets/d/1zbaeJBuBn44cbVKzJins_E3hTDpnmvOk8heYN-G8yy8)

## Feedback and bug reports

Feedback and bug reports are much appreciated! Open an [issue](../../issues) with what you did, what
you expected and what happened instead. A screenshot helps.

## Contributing

Pull requests are welcome. The code is maintained in a separate development repository and published here on each release, so accepted changes are carried over by the maintainer.

## License

[GPL-3.0-or-later](LICENSE). Warframe and all related names, assets and imagery are trademarks and copyright of Digital Extremes Ltd.
