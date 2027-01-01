# Changelog

Versions follow [Semantic Versioning](https://semver.org). Versions before 0.7.0 were numbered afterwards from the project's history.

## 0.13.7 - 2027-01-01

- Long names on the pitch no longer break in the middle of a word. They get smaller, and a name that still does not fit ends in dots, with the whole name in the details.
- Players who have left are easier to read on the Squad screen: grey and struck through instead of faded.
- With a keyboard, you keep your place after removing, signing or undoing on Squad and Shortlist, and after choosing another file to import.

## 0.13.6 - 2027-01-01

- Move here, and dragging a player into a position, also use an open place above before anyone is pushed out.

## 0.13.5 - 2027-01-01

- A target from an FM shortlist is still recognised by the next import after you change their name.
- Also cover uses an open place above when there is no room at the one you pick, and no longer pushes anyone out to the bench.
- Switching from New save back to Update puts your save's own club back.
- Add to position finds players by their name on the pitch too.
- The edit sheet says correctly what an import does to players you added.

## 0.13.4 - 2027-01-01

- Deleting a save everywhere works after the connection was lost during an upload. Before, the save could come back.
- Signing out or deleting your account while your saves are syncing no longer warns that you've been signed out.
- A save you restore from a backup is no longer listed as "Not on this device".

## 0.13.3 - 2027-01-01

- If your last save is deleted in another tab or on another device, Groundsman goes to the import screen and says so. Before, players you added after that looked saved but were lost.

## 0.13.2 - 2027-01-01

- Send feedback is in the menu, and behind the Help button on phones. Write what went wrong or your idea, then copy the text to send it yourself, or open it on GitHub. You don't need a GitHub account to copy it.
- It adds the version, screen, browser, window size and theme, which you can leave out. Nothing from your saves is added.

## 0.13.1 - 2027-01-01

- Shortlists from FM27 that print a role after the position, such as "GK Goalkeeper", now import every player. Many were skipped before.

## 0.13.0 - 2027-01-01

Your B team, reserves and youth teams now have a place in Groundsman.

- Pick the team when you import a squad: the first team, B team, reserves, U23 to U18, or the whole club in one file. Groundsman suggests the team when it knows the players.
- Only the players of that team count as leaving when the file lacks them. Say who moved to another team instead, and they stay in your save.
- A player who is already in another team stays there unless you tick them, such as for a promotion to the first team.
- Import warns you when most of the team you picked would leave, as the file may be another team's.
- You can also set a player's team by hand when you add or edit them.
- The Squad screen can show one team at a time, and the bench and the lists for adding a player go by team, the first team on top.
- Only the first team is placed in lineups by itself and counts for registration. You can still put anyone in a lineup.
- On phones, dragging a player up from the bench no longer stalls.

## 0.12.0 - 2026-12-31

You can now import your transfer shortlist from FM.

- Import from FM reads a shortlist or a player search as well as a squad. Say which one the file is; Groundsman suggests the likely one. The Shortlist screen has its own import button.
- Targets come in with their club, contract, asking price or transfer value, and wage, when the view has those columns.
- A newer file updates the targets you have. Their places on the depth chart stay, and so do your priorities and notes. A gap in the file changes nothing.
- The preview shows every change first. Targets who aren't in the new file stay unless you tick them to take them off, and ones you added by hand always stay.
- Players already at your club aren't added. For a player on loan, the club is the one that owns them.
- You can undo a shortlist import.
- FM's own shortlist files can't be read, and Import now says what to export instead.
- The Coming soon list is gone, as nothing is left on it.

## 0.11.1 - 2026-12-31

- The lines of the pitch and the boards are drawn whole in every theme. They no longer stop around the players.
- On Groundsman the lines are a little softer, and on Groundsman and Old School the lettering has a thin edge, so names stay easy to read on a line.
- The small plus and minus beside the players no longer get lost on a line.

## 0.11.0 - 2026-12-30

You can now import squads from FM24 and FM26, not only FM27.

- Import from FM reads FM24's own web page and text files, and the files the FM26 Player Export plugin makes. The screen has the steps for each game.
- Pick the game when you import. Updating an FM24 or FM26 save no longer turns it into an FM27 one, and you can put right a save that already changed.
- Views with player attributes are read properly, and so are much wider ones. A date of birth with the age beside it does when there's no Age column.
- Values the game gives as Unknown or N/A are left blank, without a warning for each player.
- When a file has no contract dates, a new save starts in its game's first season.
- FM24 leaves the ability stars out of its files. Import says so, and you can set them when you edit a player.
- Players without a rating come last on the Squad and Shortlist screens, whichever way you sort.

## 0.10.1 - 2026-12-30

- With no saves in the browser, Saves & backup no longer suggests signing in when you already are.
- After you sign out, Saves & backup no longer says your saves are nowhere else, as your account may still have them.

## 0.10.0 - 2026-12-29

You can now use the same saves on all your devices.

- Sign in with Google on the Saves & backup screen, and your saves sync between your laptop, phone and other browsers. It's optional: everything still works without an account.
- The first time you sign in, every save in that browser is added to your account. After that, new saves and changes sync by themselves.
- You can carry on without a connection. Your changes sync when you're back online.
- If you change the same save on two devices before they sync, both versions are kept, and one gets the device in its name.
- Deleting a synced save asks whether to remove it from this device only or everywhere.
- A new Privacy page, linked from the Guide, says what an account stores. You can delete your account on the Saves & backup screen.

## 0.9.8 - 2026-12-26

- An import no longer mistakes a new signing for a player you had with the same name when their age or positions can't match.

## 0.9.7 - 2026-12-26

- On tablets and small laptops, a player's details open as a sheet at the foot of the screen, as they do on phones.
- With players who have left hidden, the flags say when a position has no starter.
- Also cover uses the tier you pick.
- A player you added without the accents in their name is matched when you import them, instead of being added twice.
- Rebuild leaves out players who are out on loan or whose contracts have ended.
- "3 deep" on a position no longer counts players who are out on loan.

## 0.9.6 - 2026-12-26

- Names are no longer cut off on the board themes' pitch, on the cards with a shirt per player, or on the season timeline.
- Edit and Remove on the Squad screen stay in view in narrower windows. On phones, marking a player as edited no longer squeezes the names.
- Letting go of a player over the phone's tab bar or a board's tray no longer drops them on the position behind it. On phones, below the bench counts as the bench.
- Move here keeps a player's other positions when you only change their tier in one. Also cover says so when they already play there.
- On phones, messages and Undo show above a player's open details.
- Adding to a position that is deeper than the depth you picked puts the player last, and Move here offers all its tiers.
- With players who have left hidden, the season timeline no longer counts someone out on loan as cover.
- A missing rating shows as a dash instead of 0.0.
- The player sheet closes with the browser's Back, and Add save always starts a new save.
- Backing up a single save says it worked, and counts as a full backup when it's your only save.
- Registration rules ask for a whole number when one is missing, and a file dropped beside the import box no longer opens in place of the app.

## 0.9.5 - 2026-12-26

- Changes made in one tab are no longer lost when another tab deletes the formation on screen, or changes the player or registration rules you have open.
- When the save an import is for gets deleted in another tab, the import starts a new save instead of replacing another one.
- When the browser's storage is full, renaming or switching saves no longer drops the changes it couldn't store.
- Saves can still be opened after the site data was cleared with Groundsman open.
- Phones and the board themes remind you too when you have no backup from the last two weeks. Groundsman also asks the browser not to clear your saves by itself, which Safari may do after a week away.
- A backup with odd values in it can no longer freeze the app. What can't be used is left out, and you're told. One unreadable depth chart no longer takes the others with it.
- Files far too big to be a squad view are turned away instead of freezing the import.
- The app can't load anything from, or send anything to, other sites.
- Long save names no longer run out of the sidebar or the delete window.
- The import screen warns you to be careful where you download the export plugins.

## 0.9.4 - 2026-12-26

- Updating a save never changes its season or how its seasons run. Only you move a save on, with Start next season or the season box on the import screen, so nobody gets older or leaves by mistake.
- After a new season, an update still knows a player who shares a name with someone you removed, even before their birthday.
- When a value can't be read for one of two players with the same name, the other one is still updated.
- A blank nation in an export keeps the one in your save.
- Players aged 10 to 13 or 51 to 60 can be edited, and so can players whose potential is below their ability after an import.

## 0.9.3 - 2026-12-25

- Start next season, on the Squad screen, moves a save on without a new export. Everyone gets a year older, last season's loans end and players marked as leaving go. It lists all of that before you confirm, and Undo takes it back. If you import later, nobody gets older twice.
- Settings can hide players who have left. Their place on the depth chart and season timeline is then empty instead of greyed out.

## 0.9.2 - 2026-12-25

- A tutorial shows you round on a made-up squad: the depth chart, formations and lineups, squad, season timeline, shortlist, saves and settings. It's offered the first time you open Groundsman, and you can play any part of it from the Guide or Help. Your own saves and settings aren't touched.
- A formation can have several lineups, such as a first choice and a cup team. Add, rename, delete and switch between them under Lineups on the depth chart. The one you have now becomes First choice.
- The depth chart's list shows ability and potential as stars, with the figure beside them. The uncertain part of a potential range is only outlined, and a missing rating says Unknown.
- On phones, the list shows potential too.
- Tabs keep up with each other. What you change in one shows in the others, so an older tab no longer writes over it.
- When an import moves your save on to a new season, players you added and shortlist targets get a year older, last season's loans end, and players you added and marked as leaving go. The preview lists it all first, and you can say you're only correcting the season.
- When a shortlist target turns up in an import, the preview asks if it's the same player. If so, they join the squad with their places on the depth chart and come off the shortlist.
- Editing a custom formation can be undone when it moves players to the bench.

## 0.9.1 - 2026-12-25

- On phones, cover players are shown by name when you use 1 shirt or magnet per player, and you can drag them on the pitch.
- Positions are written the same way everywhere, such as D (CR) and DM (L).
- The season timeline fits narrow windows in every theme, without cutting names off.
- The 4-4-2 pitch is no longer several screens tall.
- Updating from an export without Best Pos keeps everyone's Natural positions, and a blank rating keeps the one in your save.
- Exports that aren't saved as UTF-8 can be read, with a note to check the names when the letters had to be guessed.
- A quote mark in a CSV, such as in a height of 6'1", no longer makes players disappear.
- Players with the same name are told apart by age and positions when you update, and removing one no longer affects the other.
- When the browser's storage is full, the warning stays until everything is stored, and your changes are stored as soon as there is room.
- When the browser blocks storage, you can open, rename and back up every save while the tab is open.
- Typing a contract date no longer clears it halfway, and an unfinished date is pointed out before you save.
- Add save works from the import screen, and opening another save during an import keeps that save's club name.
- Undo no longer brings back a save's old name after you rename it.
- A damaged save no longer stops Groundsman from opening, and a damaged backup file is turned away before it can cause trouble.
- Move here and Also cover work after you change formation with a player's details open.
- Sheets and help no longer stay open, or open by themselves, after the browser's Back.
- Long names, long messages, the list on tablets and the settings on small phones no longer push the page sideways.
- Players you've sold show as Gone in later seasons, not with years left on their contract.
- The keyboard focus stays in place after Undo, taking a player off and closing their details.
- Search finds names such as Ødegaard and Łukasz when you type them with plain letters.
- "Data as of" shows the right day in every time zone, and an unknown address opens the app instead of a blank page.

## 0.9.0 - 2026-12-25

- Groundsman has a new look: a freshly mown and marked pitch, football shirts, and clearer type and colours on every screen. Shirts can be 1 per position, 1 per player, or left out for text only, and the grass can be mown in stripes or checks.
- Settings, behind the gear, has three more themes: Tactics Board, with marker pens on white, Old School, with chalk on slate, and Under the Lights, with bright markers on black. You try a theme on every screen before you choose it.
- Those three draw the depth chart with magnets: 1 per position, or 1 per player with the backups beside the starter or under them. Lettering can be Handwritten or Plain, on the pitch and in the rest of the app separately.
- Every position has a + that lists who could play there, best fit first. A − beside a player's name takes them off that position.
- Dragging a player to another position now adds them as cover by default. Switch it off, or hold Alt (Option on a Mac), to move them instead.
- A tier can be left open above others, such as no starter but a backup and a 3rd choice. A position without a starter is flagged, and lowering the depth closes open tiers before anyone goes to the bench.
- What just changed shows at the foot of the screen with Undo, which now covers moves and removals too.
- Players can be removed from the squad straight from their row, and targets can be added to the shortlist from the depth chart.
- Names, ability, age, potential and contract are always in the same order on the pitch. Names are never cut off, and positions no longer overlap in formations with rows close together, such as 3-5-2.
- On a phone, the depth chart is a whole pitch with the names on it: tap a position to see it in full underneath. The squad table fits the screen, and the save menu no longer runs off its edge.
- The formation editor is drawn as a pitch and shows the shape in numbers, such as 4-2-3-1.
- The depth chart explains dragging, adding and removing until you've read it once, and the import screen explains that FM27 needs an export plugin and how to use one.
- After an update, a window shows what's new since you were last here. Version history, at the end of the Guide, lists every version.

## 0.8.2 - 2026-12-24

- Squad exports whose column headers are in a different order from the players, such as reversed, can be imported. The preview says when the headers were lined up.

## 0.8.1 - 2026-12-23

- When part of the app can't load, usually because of an update, a message says so and offers to reload.
- Backups of the open save include changes that the browser wouldn't store.

## 0.8.0 - 2026-12-23

- Start without an export: create an empty save and type your players in by hand.
- Save and add another works for squad players too.
- Players added to a formation you haven't changed go straight to the positions they fit.
- Updating a save from FM keeps its custom formations.
- If an export has no column for something, such as ability, players already in the save keep the value they had.
- Dragging players is smooth in Safari, and drops land where the pointer is.
- While dragging, the card under the pointer shows how it will look after the drop, and every card says how well the player knows that position.
- Escape, or letting go outside the cards, puts the player back.
- Potential ranges stay on one line on pitch cards.

## 0.7.0 - 2026-12-23

First hosted beta.

- Planned features are listed as coming soon.
- The Guide shows the app's version, and says that this is an unofficial fan project.
- A tab left open during an update loads the new version when a screen's file is gone.

## 0.6.0 - 2026-12-23

- Shortlist targets can have a priority, asking price, wage and note.
- The shortlist can be sorted, and filtered by position, age, ability and potential.
- Several targets can be added in a row.
- Player names stay readable on narrow pitch cards.
- Screens load on demand, so the app opens faster.

## 0.5.0 - 2026-12-08

- Shortlist screen that shows where each target would fit.
- Squad registration rules and homegrown status.
- Transfer status for players.
- List view for the depth chart, more formations and custom formations.
- Drag to add a player as extra cover.
- Help panel and guide.

## 0.4.0 - 2026-11-27

- Season timeline screen.
- Squad table and depth chart cards that put the figures first.
- Tab bar and season flags on phones.

## 0.3.0 - 2026-11-26

- Several saves, with backup to a file and restore.
- Players can be added and edited by hand.

## 0.2.0 - 2026-11-24

- Squad import from Football Manager 27 exports.
- Contract dates, potential ranges and calendar-year seasons.

## 0.1.0 - 2026-11-23

- Depth chart on a pitch, with formations, tiers and a season picker.
