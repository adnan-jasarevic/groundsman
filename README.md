# Groundsman

A squad planner for long-running Football Manager saves. Import your squad from FM, plan depth for every position in your formation, see how the squad looks over the next few seasons, and catch contract and ageing problems before they arrive.

Groundsman is an unofficial fan project. It is not affiliated with or endorsed by Sports Interactive or SEGA.

## What it does

- **Depth chart.** Pick a formation and line up first choice and cover for every position, with each player's familiarity there.
- **Squad.** The whole squad as one ledger: positions, age, contract, ability and potential as FM records them. Add, edit or remove players by hand.
- **Season timeline.** The current season and the three after it, position by position. Players drop off when their contracts end, and positions that thin out are flagged.
- **Import from FM27.** Save a squad view from FM as a web page, text file or CSV and drop it in. Any custom view works as long as it has Player, Position and Age. Re-import later to update the save; your own edits are kept. No export? Start an empty save and type your players in by hand.
- **Saves and backup.** Keep several saves side by side, switch between them, and back them up to a file.

Groundsman shows FM's numbers as recorded. It doesn't guess how players will develop.

## Your data

Everything stays in your browser. There are no accounts and nothing is uploaded. Saves live in the browser's local storage, so use the backup on the Saves screen to move to another browser or device.

## Importing a squad

1. In FM27, open the squad view you want to use.
2. Export it with a fan-made FM27 export plugin, such as FM27 Exporter or FM View Exporter, as a web page, text file or CSV. FM27 has no export of its own.
3. In Groundsman, open Import and drop the file in, or paste its contents.

FM24 and FM26 exports are planned.

## Status

Early development. Planned work is tracked in [issues](https://github.com/adnan-jasarevic/groundsman/issues).

## Development

Requires Node.js 22 or newer. Built with Angular.

```sh
npm install
npm start                  # dev server at http://localhost:4200
npm run build              # production build to dist/
npm test -- --watch=false  # unit tests (Vitest)
npm run lint               # ESLint with Angular rules
```

### Beta hosting

The beta is hosted on Cloudflare Pages, which builds and deploys it each time `main` is updated. The site is the static output in `dist/groundsman/browser`, with response headers from `public/_headers`.

### Versions

Versions follow [Semantic Versioning](https://semver.org), and [CHANGELOG.md](CHANGELOG.md) lists what changed. For this app:

- **Major:** saves or backups from the version before no longer open.
- **Minor:** new features.
- **Patch:** fixes and small improvements.

While the version starts with 0, the app is in beta. The number in `package.json` is the one the app shows at the end of the Guide.

### Development data

In development builds, the app opens on a sample squad based on Manchester United's 2026/27 first team when no save exists yet. The data is illustrative only. Names, ages, nationalities and main positions follow public squad listings, but contract years, secondary positions, familiarity and ability ratings are made-up estimates. They are not assessments of real players and do not come from Football Manager.

## Credits

The app uses the [Instrument Sans](https://github.com/Instrument/instrument-sans) typeface by the Instrument Sans Project Authors, self-hosted from `public/fonts` under the SIL Open Font License 1.1 (`instrument-sans-OFL.txt`).

The Tactics Board, Old School and Under the Lights themes use these typefaces, also self-hosted from `public/fonts`:

- [Permanent Marker](https://fonts.google.com/specimen/Permanent+Marker) by Font Diner, under the Apache License 2.0 (`permanent-marker-LICENSE.txt`)
- [Caveat Brush](https://fonts.google.com/specimen/Caveat+Brush) by Impallari Type, under the SIL Open Font License 1.1 (`caveat-brush-OFL.txt`)
- [Patrick Hand](https://fonts.google.com/specimen/Patrick+Hand) by Patrick Wagesreiter, under the SIL Open Font License 1.1 (`patrick-hand-OFL.txt`)
- [Hanken Grotesk](https://github.com/marcologous/hanken-grotesk) by the Hanken Grotesk Project Authors, under the SIL Open Font License 1.1 (`hanken-grotesk-OFL.txt`)
