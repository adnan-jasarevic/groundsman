# Groundsman

A squad planner for long-running Football Manager saves. Bring your squad in from FM, line up first choice and cover for every position, and see which positions run short as contracts end over the next few seasons.

**Try the beta: [groundsman.pages.dev](https://groundsman.pages.dev).** It's free and runs in the browser. You don't need an account.

![The depth chart on a green pitch: a 4-2-3-1 with a shirt for each position and the starter, backup and third choice listed below it. Beside the pitch are the cover for each season, this season's flags, the shortlist and the bench.](docs/depth-chart-groundsman.webp)

Groundsman is an unofficial fan project. It is not affiliated with or endorsed by Sports Interactive or SEGA.

## What it does

- **Depth chart.** Pick a formation or build your own, and plan each position several players deep. Drag players around, or add and remove them with + and −. You can leave a tier open on purpose, such as a backup but no starter yet.
- **Flags.** Each season lists its problems: positions with no starter or no backup, contracts running out, and starters aged 33 or older.
- **Season timeline.** This season and the three after it, position by position. Players drop off when their contracts end.
- **Registration.** Check each season's squad against Premier League or UEFA squad rules, including homegrown places, or set up your own.
- **Squad.** Everyone in one table, with positions, age, contract, ability and potential. Add, edit or remove players by hand.
- **Other teams.** Keep your B team, reserves and youth teams in the same save, and put their players in a lineup when you need them.
- **Shortlist.** Type in the players you want to sign, or import FM's shortlist, and see where each would rank in your depth chart.
- **Sync.** Sign in with Google, if you like, to use the same saves on all your devices.
- **Themes.** Shirts on a mown pitch, or one of three tactics boards with magnets.

Ability and potential are shown as FM records them. Groundsman doesn't predict how players will develop or decline.

![The same depth chart in the Tactics Board theme: red magnets and handwritten names in marker pen on a white board.](docs/depth-chart-tactics-board.webp)

The players in these pictures are made up.

## Getting your squad in

| Version       | Import from a file | Type players in by hand |
| ------------- | ------------------ | ----------------------- |
| FM27          | Yes                | Yes                     |
| FM26 and FM24 | Yes                | Yes                     |

**From FM27.** The game can't save a squad to a file by itself, so you need a free export plugin made by fans. The Import screen names some for Windows and Mac. They are unofficial, not part of Groundsman and not checked by it, so only download one from its maker's own page.

1. In FM27, open a squad view that has at least Player, Position and Age. Ability, Potential and Expires are worth adding.
2. Export it with the plugin as a web page, text file or CSV.
3. In Groundsman, open Import from FM and drop the file in, or paste its contents. You see what was read before anything is saved.

**From FM26.** The game can't be relied on to save a squad to a file by itself, so use FM26 Player Export by vinteset, a free plugin made by a fan, for Windows. Like the FM27 ones, it is unofficial, not part of Groundsman and not checked by it. Open a squad view, press Ctrl+A to select everyone, then F9. The files are saved in the "FM26PlayerExport by vinteset" folder inside `Documents\Sports Interactive\Football Manager 26`.

**From FM24.** No plugin needed. Open a squad view, click a player, press Ctrl+A to select everyone, then Ctrl+P (Cmd+A and Cmd+P on a Mac). Choose Web Page or Text File. FM24 leaves Ability and Potential empty in the file, so set them by hand.

For every version, the game must be in English and the view needs Player (or Name), Position and Age.

Import a newer export later to update the save. Changes you made by hand are kept unless you choose FM's value.

**Your other teams.** The B team, reserves and youth teams (U23 to U18) come in the same way, one file for each team. In FM24, open the team's own page, then Squad. In FM27 and FM26, switch to that team's squad and use the same plugin. Pick the team on the Import screen: only its players count as leaving when the file lacks them, and you can say who moved to another team instead. A list with everyone in it works too, with Whole club: you then pick a team for each new player.

**Your shortlist.** The same screen reads a shortlist too, into the save you have open. In FM24, open Scouting > Shortlist, or a player search, and export it like the squad. In FM27, open Recruitment > Shortlists and use the plugin. The FM26 plugin reads player searches; its maker doesn't say whether it reads the shortlist screen. Club, Asking Price or Transfer Value, Wage and Expires are worth adding to the view. FM's own `.fmf` and `.slf` shortlist files can't be read.

**By hand.** On the same screen, choose Start without an export and add your players one at a time.

The Guide in the app explains every screen.

## Your data

Everything is stored in your browser's local storage, and nothing is uploaded unless you sign in. You can keep several saves side by side.

With an account, your saves are also stored online and kept the same on every device you sign in on. You can still work offline. If a save was changed on two devices at once, both versions are kept. The [privacy page](https://groundsman.pages.dev/guide/privacy) says what is stored and how to delete it.

Clearing the browser's site data deletes your saves, and Safari may do that by itself when you haven't opened Groundsman for a week. So make a backup file on the Saves & backup screen now and then. You can restore that file in any browser.

## Status

Groundsman is in beta. [CHANGELOG.md](CHANGELOG.md) lists what changed in each version. Bugs and ideas are tracked in the [issues](https://github.com/adnan-jasarevic/groundsman/issues). Send feedback in the app writes the message for you, and works without a GitHub account.

## Development

Built with Angular 22 and TypeScript. A small API on Cloudflare Pages Functions and D1 handles the optional accounts; without it, as on the dev server, the app runs without them. You need Node.js 22.22.3 or newer in the 22 line, 24.15 or newer in the 24 line, or 26 and up. CI uses Node 22.

```sh
git clone https://github.com/adnan-jasarevic/groundsman.git
cd groundsman
npm ci
npm start                  # dev server at http://localhost:4200
npm test -- --watch=false  # unit tests (Vitest)
npm run test:server        # types and tests for the API
npm run lint               # ESLint with Angular rules
npm run build              # production build in dist/groundsman/browser
```

CI runs lint, tests and the build on every pull request. Cloudflare Pages builds and deploys the beta each time `main` is updated, with response headers from `public/_headers`.

### Where things are

| Path               | What's there                                                                               |
| ------------------ | ------------------------------------------------------------------------------------------ |
| `src/app/domain/`  | Planning rules: formations, tiers, seasons and contracts, registration, shortlist          |
| `src/app/state/`   | The open save and its plans, local storage, backups, the theme                             |
| `src/app/sync/`    | Signing in, and keeping saves the same on several devices                                  |
| `src/app/import/`  | Reading FM exports, and the import screen                                                  |
| `src/app/help/`    | All help texts, shown in the Help panel and the Guide                                      |
| `src/app/ui/`      | Small shared pieces, such as icons                                                         |
| Rest of `src/app/` | A folder for each other screen or editor, such as `depth-chart`, `timeline` and `settings` |
| `src/*.css`        | Shared styles, the Groundsman look and the board themes                                    |
| `src/testing/`     | A fictional squad and fictional FM exports for the tests and development builds            |
| `server/`          | The API for accounts and synced saves, reached through `functions/`                        |
| `migrations/`      | The API's database tables                                                                  |

### Sample squad

When no save exists yet, development builds open on the fictional squad in `src/testing/`. The club and every player in it are made up. Production builds start empty, on the import screen.

### Versions

Versions follow [Semantic Versioning](https://semver.org). For this app:

- **Major:** saves or backups from the version before no longer open.
- **Minor:** a big update, at most once a day. Everything finished that day goes into it.
- **Patch:** anything smaller, such as fixes, improvements and small features.

While the version starts with 0, the app is in beta. The app shows the number from `package.json` at the end of the Guide.

## Credits

The app uses the [Instrument Sans](https://github.com/Instrument/instrument-sans) typeface by the Instrument Sans Project Authors, self-hosted from `public/fonts` under the SIL Open Font License 1.1 (`instrument-sans-OFL.txt`).

The Tactics Board, Old School and Under the Lights themes use these typefaces, also self-hosted from `public/fonts`:

- [Permanent Marker](https://fonts.google.com/specimen/Permanent+Marker) by Font Diner, under the Apache License 2.0 (`permanent-marker-LICENSE.txt`)
- [Caveat Brush](https://fonts.google.com/specimen/Caveat+Brush) by Impallari Type, under the SIL Open Font License 1.1 (`caveat-brush-OFL.txt`)
- [Patrick Hand](https://fonts.google.com/specimen/Patrick+Hand) by Patrick Wagesreiter, under the SIL Open Font License 1.1 (`patrick-hand-OFL.txt`)
- [Hanken Grotesk](https://github.com/marcologous/hanken-grotesk) by the Hanken Grotesk Project Authors, under the SIL Open Font License 1.1 (`hanken-grotesk-OFL.txt`)

## License

Copyright (c) 2026 Adnan Jasarevic. All rights reserved. You can read the code and use the hosted app, but please ask before copying, changing or hosting it. See [LICENSE](LICENSE).

The typefaces above and the open source packages the app is built with keep their own licenses. The packages' notices are served with the app in [3rdpartylicenses.txt](https://groundsman.pages.dev/3rdpartylicenses.txt).
