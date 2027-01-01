/**
 * Every word of help in the app: the Help panel shows one screen's topic, the guide shows them all.
 * Update the topic here whenever its screen changes.
 */

/** A small sample of how something looks on screen, drawn by the help styles. */
export type HelpMark =
  | 'familiarity'
  | 'contract-warning'
  | 'contract-critical'
  | 'contract-left'
  | 'worn'
  | 'flag-critical'
  | 'flag-warning'
  | 'ageing'
  | 'target'
  | 'edited';

export interface HelpKeyItem {
  mark: HelpMark;
  /** What the mark shows on screen, e.g. "2027" or "No cover". */
  sample?: string;
  term: string;
  text: string;
}

export interface HelpSection {
  heading: string;
  /** Plain paragraphs. */
  text?: string[];
  /** Steps, shown as a numbered list. */
  steps?: string[];
  /** Points, shown as a bulleted list. */
  points?: string[];
  /** Marks and colours with what they mean. */
  key?: HelpKeyItem[];
}

export interface HelpTopic {
  /** Also the screen's route path and its anchor in the guide. */
  id: string;
  title: string;
  lead: string;
  sections: HelpSection[];
}

const CONTRACT_KEY: HelpKeyItem[] = [
  {
    mark: 'contract-warning',
    sample: '2028',
    term: '2 years left',
    text: 'The contract covers this season and the next one.',
  },
  {
    mark: 'contract-critical',
    sample: '2027',
    term: 'Last season',
    text: 'The contract runs out at the end of this season.',
  },
  {
    mark: 'contract-left',
    sample: '2026',
    term: 'Gone',
    text: 'The contract ended in an earlier season, so the player is no longer at the club.',
  },
];

const AGEING_KEY: HelpKeyItem = {
  mark: 'ageing',
  sample: '34',
  term: '33 or older',
  text: 'The age is marked from 33. Groundsman flags the player but does not guess how they will decline.',
};

/** Topics for the screens that have a Help button, keyed by route path. */
export const SCREEN_HELP: Record<string, HelpTopic> = {
  'depth-chart': {
    id: 'depth-chart',
    title: 'Depth chart',
    lead: 'Line up first choice and cover for every position in your formation, and see how it holds up in later seasons.',
    sections: [
      {
        heading: 'How to use it',
        points: [
          'Pick a formation and how many tiers deep each position goes. Each formation keeps its own lineups.',
          'New builds your own formation, starting from the one you have open: pick ten outfield places on FM’s tactics grid, in any shape. The goalkeeper is always there. Your formations are listed under Yours, and Edit changes or deletes them.',
          'Press + on a position to add a player. The ones who know the position are listed first, and your first team before other teams. It shows where each of them is now.',
          'Press − at the end of a player’s row to take them off that position.',
          'You can also drag players between positions and the bench. The top row is the starter, the next is the backup.',
          'Taking a player off moves everyone below up one tier. To leave a tier open on purpose, such as no starter but a backup, drop the player on a lower open tier. Nobody else moves, and the next player you add with + fills the open tier.',
          'Dragging a player to another position adds them as cover, and they keep their current place too. To move them instead, turn off Drag adds cover, or hold Alt (Option on a Mac) as you drop.',
          'Without a mouse, select a player and use Move here or Also cover in their details. Also cover takes the tier you pick, or an open one above when there is no room there, and never pushes anyone out of a full position.',
          'On a phone the pitch shows the names. Hold one for a moment to drag that player, or tap a position to see it in full under the pitch.',
          'Switch between Pitch and List at the top. The list shows each position in depth order with more detail, and its arrow buttons move a player up or down, or to the bench. It suits phones best.',
          'Pick a season along the top to see the plan as it stands then. Players whose contracts have ended no longer count, and neither do transfer-listed players and those agreed to leave once this season is over. They are greyed out, or hidden if you choose that in Settings.',
          'A hidden player’s place looks empty, but your lineup still has them there for the seasons before. If you put someone in it, the hidden player moves down a tier or drops out, and the message names them.',
          'Players out on loan stay on their cards but don’t count as cover this season. They are back the season after.',
          'A small mark beside a name shows the transfer status this season: an arrow out for transfer listed or leaving, two arrows for loan listed or out on loan, a plus for a new signing. Select the player for the full status.',
          'Until you change a formation’s lineup yourself, it follows the squad: first-team players you add take the places they fit. After that, new players start on the bench.',
          'Rebuild starts the open lineup again from the squad: the most familiar players first, then the best. It leaves out players who are out on loan, whose contracts have ended or who are in another team than the first.',
          'Drag a shortlist target onto a position to see where they would fit. A placed target counts as cover, so the flags show what signing them would fix.',
          'There is no save button: every change is saved in this browser as you make it, for every lineup of every formation. If you’re signed in, it goes to your account a few seconds later.',
          'Undo appears at the foot of the screen after each change, including Rebuild. It takes back the last one.',
        ],
      },
      {
        heading: 'Several lineups',
        points: [
          'Lineups keeps more than one lineup for a formation, such as a first choice and a cup team. What you already have is First choice.',
          'New lineup starts with a copy of the one you have open, or with empty positions. You can rename or delete the open one there too, and Undo brings a deleted one back. A formation’s last lineup can’t be deleted.',
          'With more than one, the button shows which is open, and each formation remembers it. The flags, cover, bench, season timeline and shortlist all go by the open lineup.',
          'Dragging, + and −, and Rebuild only change the open lineup. All lineups share one squad, so a player who leaves or is removed goes from every one, and a signed target keeps their places.',
          'Depth is shared. Lowering it cuts the open lineup to fit, while a deeper one keeps everyone and shows its extra tiers.',
        ],
      },
      {
        heading: 'Reading the pitch',
        points: [
          'After each name come ability, age, potential and the year the contract ends. With a shirt or magnet for each player, their ability is on it. List names every column.',
          'On Groundsman, starters are yellow, cover is blue and shortlist targets are pink. A red shirt means the position has no starter. The keeper’s has long sleeves and gloves.',
          'Ability and potential are FM’s stars as figures, out of 5. Potential is a range when FM only gives an estimate, such as 3.5–4.0.',
          'List draws them as stars, with the figure beside them. In a range, the stars that aren’t certain are only outlined. Unknown means the import had no rating.',
          'Acc, Com, Unc or Awk after a name means the player is only Accomplished, Competent, Unconvincing or Awkward there. Naturals have no mark.',
          'Where positions are close together, potential is left out first, then age and Acc, Com, Unc or Awk. Select the player to see everything.',
        ],
      },
      {
        heading: 'Flags',
        text: [
          'Flags list the problems in the season you have picked. Critical ones are red: a position with nobody left, a position with no backup, a position with players but no starter, and contracts that end this season. Ones to watch are amber: contracts with 2 years left, starters aged 33 or older, a position that relies on a transfer-listed or leaving player, and loan-listed players who may be away.',
        ],
      },
      {
        heading: 'Marks and colours',
        key: [
          {
            mark: 'familiarity',
            term: 'Familiarity',
            text: 'Four bars for Natural, then Accomplished, Competent and Unconvincing.',
          },
          {
            mark: 'worn',
            sample: 'No cover',
            term: 'One or none',
            text: 'The position has only one player, or nobody, in this season.',
          },
          ...CONTRACT_KEY,
          AGEING_KEY,
          {
            mark: 'target',
            term: 'Target',
            text: 'A player on your shortlist, not yet at the club.',
          },
        ],
      },
      {
        heading: 'Side panels',
        points: [
          '“3 deep · 2 in 28/29” on a position counts its players now and two seasons later.',
          'Cover by season counts the players under contract in each position, season by season. One is marked amber, nobody red.',
          'The bench lists everyone not in the open lineup. Add player adds someone who isn’t in the squad yet.',
          'Players in your B team, reserves or youth teams start on the bench, listed by team under the first team. Put them in the lineup like anyone else.',
        ],
      },
    ],
  },
  squad: {
    id: 'squad',
    title: 'Squad',
    lead: 'The whole squad in one table, as FM records it, with where each player sits in your plan.',
    sections: [
      {
        heading: 'How to use it',
        points: [
          'Pick a season along the top. Ages, contracts and the summary follow it.',
          'Press Start next season when your game moves on and you don’t have a new export. Everyone gets a year older, shortlist targets too, last season’s loans end, and players marked as leaving go. It lists all of that before you confirm, and Undo takes it back. You can still import later: nobody gets older twice.',
          'Players whose contract is over stay in the squad, shown as gone, until you give them a new contract or remove them.',
          'Find a player by name, or show one group of positions at a time.',
          'If you have players in more than one team, Team shows one of them at a time. The counts and the summary follow it, and players outside the first team have their team beside their name.',
          'Sort by player, age, ability, potential or contract with the column headings.',
          'Edit a player with the pencil, or add one with Add player. Save and add another keeps the sheet open, so you can type in a whole squad in a row. Your edits are marked Edited and stay when you import again.',
          'Team in the edit sheet says which of your teams a player is in. It’s your own label, not FM’s. In a lineup you’ve arranged, a player keeps their place when you change it.',
          'Remove a player from the squad with the − at the end of their row, or on a phone with Remove player in the edit sheet. Undo brings them back, and later imports leave them out unless you choose otherwise.',
        ],
      },
      {
        heading: 'What the columns show',
        points: [
          'Position shows the best position first, then the others the player can play.',
          'Ability and potential are FM’s star ratings as figures. Potential can be a range when FM only gives an estimate. The bar shows ability against potential.',
          'Contract is the year it ends. The small blocks beside it show each season the contract still covers.',
          'Status shows the transfer status (transfer listed, loan listed, loaned out, leaving or new signing) and FM’s squad status, such as Star Player. Set the transfer status when you edit a player, or import FM’s Transfer Status column.',
          'In the plan names the player’s place in your current depth chart, or Bench.',
        ],
      },
      {
        heading: 'Marks and colours',
        key: [
          ...CONTRACT_KEY,
          AGEING_KEY,
          {
            mark: 'edited',
            sample: 'Edited',
            term: 'Edited',
            text: 'You changed this player by hand. An import will not overwrite it without asking.',
          },
        ],
      },
    ],
  },
  'season-timeline': {
    id: 'season-timeline',
    title: 'Season timeline',
    lead: 'Your depth chart over the current season and the three after it, position by position.',
    sections: [
      {
        heading: 'How to read it',
        points: [
          'Positions run down the side and seasons across the top. Each cell lists who is left to play there, in the order of your depth chart, with any tier you left open above them.',
          'Players drop off once their contracts end, and Out names them. If Settings hides players who have left, their tier is open instead, without a name. Ages go up each season.',
          'Not in the plan lists players who have no place in the formation, team by team if you have more than the first.',
          'Under each season is how many positions are thin and how many contracts are in their final year. Contracts count the first team only.',
          'The plan comes from your depth chart. Change the formation, the lineup or the order there.',
          'On a phone each season shows a count. Tap a row for the names.',
        ],
      },
      {
        heading: 'Registration',
        points: [
          'Set up rules turns on the checks your competitions need: the Premier League and UEFA presets, with numbers you can change, or rule sets of your own.',
          'Each rule set gets a row at the top, with a cell per season. A season that breaks a rule is tinted and flagged, with how many players too many.',
          'Only the first team counts, not your B team, reserves or youth teams.',
          'Select a cell for that season’s detail: each rule, the gap, and who counts as homegrown or free.',
          'Mark players homegrown when you edit them, or import the Home-Grown Status column from FM.',
        ],
      },
      {
        heading: 'Marks and colours',
        key: [
          CONTRACT_KEY[0],
          CONTRACT_KEY[1],
          AGEING_KEY,
          {
            mark: 'worn',
            sample: '1',
            term: 'One or none',
            text: 'Only one player is left in the position that season, or nobody.',
          },
        ],
      },
    ],
  },
  shortlist: {
    id: 'shortlist',
    title: 'Shortlist',
    lead: 'The players you want to sign, and where each would fit in your depth chart.',
    sections: [
      {
        heading: 'How to use it',
        points: [
          'Add target opens the edit sheet for a player you are watching: name, age, club, positions, ability and potential, and when their contract with their club ends. Priority, asking price, wage and a note are optional.',
          'Save and add another keeps the sheet open, so you can enter several targets in a row.',
          'Import from FM brings in the shortlist you have in the game, or a player search. Import it again later to update it.',
          'Asking price and wage are kept as you type them or as FM prints them, so any currency or a range works.',
          'Select a column heading to sort, and again to reverse it. The filters narrow the list by position, age, ability and potential.',
          'Select a target to see every position in your formation they play at Accomplished or better, and where they would rank there.',
          'Pick a season to check a signing for later on. Players whose contracts have run out by then are left out, and everyone is a year older each season.',
          'When you sign a target, press Signed and enter their new contract. They join the squad, keep any places you gave them on the depth chart, and stay when you import again. Their priority, asking price, wage and note are dropped.',
        ],
      },
      {
        heading: 'How they are placed',
        points: [
          'Targets go in by ability: players as good as them or better stay ahead, in your depth chart’s order, and weaker players move down one.',
          'A tier you left open stays open above better players, unless there is no other room. One below the target is used before anyone drops out.',
          'A player pushed past your number of tiers drops out of that position. ↓ 3rd means a player moves down to third choice.',
          'Positions your formation doesn’t use, or that the target plays below Accomplished, are listed but not counted.',
          'To try a target in the plan itself, drag them from the shortlist on the depth chart.',
        ],
      },
    ],
  },
  import: {
    id: 'import',
    title: 'Import from FM',
    lead: 'Bring your squad, your other teams or your shortlist in from Football Manager 27, 26 or 24, update a save with a newer export, or start without one. The game must be in English when you export.',
    sections: [
      {
        heading: 'Export the squad from FM27',
        steps: [
          'Install a free export plugin made by fans, since FM27 can’t save a squad to a file by itself. FM27 Exporter and FM View Exporter are for Windows, FM27 Player Export is for a Mac. Follow the plugin’s own instructions: they are unofficial and not part of Groundsman.',
          'Be careful where you get it: a plugin is a program that runs on your computer, and we haven’t checked them. Only download one from its maker’s own page, and see what other players say about it first.',
          'In FM27, open the squad view you want to use. Any view works, with its columns in any order, as long as it has Player, Position and Age. Add Ability, Potential, Expires, Nation, Home-Grown Status and Transfer Status for more detail.',
          'Press the plugin’s export key: F8 in FM27 Exporter, F9 in the other two. It saves the view as a web page, text file or CSV and its instructions say where.',
          'In Groundsman, drop the file on this screen, choose it, or paste its contents.',
        ],
      },
      {
        heading: 'Export the squad from FM26',
        steps: [
          'FM26 can’t be relied on to save a squad to a file by itself, so install FM26 Player Export by vinteset, a free plugin for Windows made by a fan. It is unofficial, not part of Groundsman and not checked by it, so take the same care as with one for FM27.',
          'Open a squad view with Player (or Name), Position and Age, and press Ctrl+A to select everyone. The plugin exports only the selected rows.',
          'Press F9. The CSV and web page files are saved in Documents\\Sports Interactive\\Football Manager 26, in the folder “FM26PlayerExport by vinteset”. Bring either one in here.',
        ],
      },
      {
        heading: 'Export the squad from FM24',
        steps: [
          'FM24 needs no plugin. Open a squad view with Player (or Name), Position and Age, click a player, then press Ctrl+A (Cmd+A on a Mac) to select everyone.',
          'Press Ctrl+P (Cmd+P on a Mac), choose Web Page and where to save it. Text File works too. Then bring the file in here.',
          'FM24 leaves Ability and Potential empty in the file, so set them by hand when you edit a player.',
        ],
      },
      {
        heading: 'Bring in your other teams',
        points: [
          'The B team, reserves, U23, U21, U20, U19 and U18 come in the same way as the first team, one file for each. In FM24, open the team’s own page, then Squad. In FM27 and FM26, switch to that team’s squad, then export it with the same plugin.',
          'Files don’t say which team they hold, so check Team before you import. Groundsman suggests the team most of the players are in already, and warns you when most of the team you picked would leave.',
          'New players join the team you pick. Only that team’s players count as leaving when the file lacks them, and your other teams stay as they are.',
          'A list with everyone in it works too: pick Whole club. Players you have keep their team, you pick one for each new player, and anyone the file lacks counts as leaving, whichever team they’re in.',
          'A player in the file who is in another team stays there, with FM’s new values. Tick them in the preview if they have moved, such as a promotion to the first team.',
          'Only first-team players are placed on the depth chart by themselves and count for registration. The others start on the bench.',
        ],
      },
      {
        heading: 'Bring in your shortlist',
        points: [
          'In FM24, open Scouting > Shortlist, or a player search, and save it as you would the squad. In FM27, open Recruitment > Shortlists and press the plugin’s export key. FM27 Player Export saves only the rows you selected, so select them all first.',
          'In FM26, export a player search with the plugin. It reads lists of players, but its maker doesn’t say whether that includes the shortlist screen.',
          'Add Club, Asking Price or Transfer Value, Wage and Expires to the view to get them too. FM’s own .fmf and .slf shortlist files can’t be read here.',
          'Files don’t say what they hold, so check This file is: Squad or Shortlist. Groundsman suggests Shortlist when you come from that screen, or when the players look like they are from many clubs.',
          'A shortlist updates the save you have open, so import your squad or start a save first.',
          'Targets are matched by name, age and position. FM’s values replace the ones you have, but a gap in the file changes nothing, and your priorities, notes and places on the depth chart stay.',
          'Targets you imported before who aren’t in the new file stay too, unless you tick them to take them off. Ones you added by hand always stay, and players already at your club aren’t added.',
          'For a player on loan, the club is the one that owns them, if the view has On Loan From.',
        ],
      },
      {
        heading: 'Check before you import',
        points: [
          'Give the save a name and check the club, the game, how seasons run and the current season. For a new save, the season is taken from the earliest contract end, or is the game’s first season when the file has no contract dates.',
          'Pick the game your file came from, as the file doesn’t say. An update starts from the game your save has.',
          'Updating a save never changes its season by itself. If your game has moved on, change the season here, or press Start next season on the Squad screen first.',
          'The preview splits players into Arriving, Staying and Leaving, with what changed for each.',
          'A player who isn’t in the file counts as having left the club. If they only changed teams, pick Moved to and the team: they stay in your save, with their places in the lineups you arranged.',
          'Rows that could not be read are listed with the problem. Nothing is saved until you import.',
        ],
      },
      {
        heading: 'Start without an export',
        points: [
          'Start without an export makes a new, empty save: give it your club, the game, how seasons run and the current season.',
          'Then add your players one at a time. Save and add another keeps the sheet open for the next one.',
          'When your game reaches a new season, press Start next season on the Squad screen.',
          'If you get an export later, open the save, choose Update and import it. Players with the same name are matched, even if you typed it without the accents, and take the values the export has. The others you added stay.',
        ],
      },
      {
        heading: 'Updating a save',
        points: [
          'Choose Update to refresh the save you have open, or New save to keep both.',
          'Players are matched by name. If the age or positions can’t belong to the player you have, it’s someone new with the same name: they join, and yours leaves.',
          'Your edits stay. Where FM now says something different, pick whether to keep yours or take FM’s.',
          'Players you added stay even if the export leaves them out. Players you removed stay removed unless you bring them back.',
          'When the save moves on to a new season, players you added and shortlist targets get a year older, last season’s loans end, and players you added and marked as leaving go. The preview lists it all. If you’re only correcting the season, say so there and nobody changes.',
          'When someone in the export has the name of a shortlist target, the preview asks whether it’s the same player. If it is, they join the squad, keep their places on the depth chart and come off the shortlist.',
        ],
      },
    ],
  },
  saves: {
    id: 'saves',
    title: 'Saves & backup',
    lead: 'Keep several saves side by side, use them on all your devices, and back them up to a file.',
    sections: [
      {
        heading: 'Where your data lives',
        text: [
          'Everything is stored in this browser. Nothing is uploaded unless you sign in. Clearing the browser’s site data deletes it, so keep a backup or use an account.',
          'Browsers can delete it too. Safari may do so when you haven’t opened Groundsman for a week, and a private window forgets everything when you close it.',
          'You can have Groundsman open in several tabs. Each one picks up what you change in the others.',
        ],
      },
      {
        heading: 'How to use it',
        points: [
          'Switch between saves with the switcher at the top of the side rail.',
          'Back up everything writes one file with every save, its depth charts and all their lineups. Restore it in another browser to carry on there.',
          'Restoring adds the saves from the file. Nothing is replaced: a save that is already here comes in as a copy marked “(restored)”.',
          'Deleting a save asks you to type its name first. It cannot be undone, so download that save before you delete it if you might want it again.',
        ],
      },
      {
        heading: 'On several devices',
        text: [
          'Sign in with Google to have the same saves on your laptop, phone and other browsers. It’s optional, and nothing in Groundsman needs it.',
        ],
        points: [
          'The first time you sign in, every save in this browser is added to your account. From then on, new saves and changes sync by themselves.',
          'You can carry on without a connection. Your changes sync when you’re back online.',
          'If you change the same save on two devices before they sync, both versions are kept. One gets the device in its name, such as “Harju Athletic (from iPhone)”. Keep working in the one you want and delete the other.',
          'When you delete a synced save, you choose between only this device, where you can get it back later, and everywhere.',
          'Signing out leaves the saves in this browser. Anyone else who signs in here adds them to their own account, so delete them first on a computer you share.',
          'Syncing is not a backup: a mistake reaches your other devices too. Still keep a backup file now and then.',
          'The formation on screen, the theme and the other settings stay each device’s own.',
        ],
      },
    ],
  },

  settings: {
    id: 'settings',
    title: 'Settings',
    lead: 'Pick how Groundsman looks.',
    sections: [
      {
        heading: 'Themes',
        points: [
          'Pick a theme to try it on every screen. It is only kept when you press Use this theme; Go back returns to the one you had.',
          'Groundsman has Shirts and Mow under it. Shirts can be 1 per position, with the names below, 1 per player, with their ability on it, or Text only. Mow cuts the grass in stripes or checks.',
          'Tactics Board, Old School and Under the Lights draw the depth chart with magnets. Under the theme, choose 1 per position, with the names below the magnet, or 1 per player, with their ability on it. With 1 per player, Cover puts the backups beside the starter or under them; beside needs a wide enough window.',
          'On those boards, Pitch lettering and Other lettering can each be Handwritten or Plain, which is easier to read. You can keep the pitch handwritten and everything else plain.',
          'Groundsman and the boards each keep their own choices when you switch between them.',
          'A theme changes how things look, never your squad or your lineups.',
        ],
      },
      {
        heading: 'Players who have left',
        points: [
          'Greyed out keeps players on the depth chart in the seasons after they leave, marked Left. The season timeline names them after Out.',
          'Hidden shows their place as empty on both screens, and leaves them off the bench. Everyone below stays on their own tier.',
          'This changes only what you see, in the seasons after a player leaves. The players keep their places in your lineups. Players out on loan are always shown.',
        ],
      },
      {
        heading: 'Where it is kept',
        text: [
          'Settings are kept in this browser and are the same for all your saves. Backups do not include them.',
        ],
      },
    ],
  },
};

/** Guide sections that belong to no single screen. */
export const GUIDE_RULES: HelpTopic = {
  id: 'planning-rules',
  title: 'Planning rules',
  lead: 'How Groundsman counts seasons, contracts, registration and cover on every screen.',
  sections: [
    {
      heading: 'Seasons',
      points: [
        'Plans run over the current season and the three after it.',
        'A save moves on to a new season only when you say so: press Start next season on the Squad screen, or change the season when you import.',
        'Split seasons (2026/27) turn over at the end of July, so a contract ending 30 June 2027 lasts until the end of 2026/27. Seasons in one year turn over at the new year.',
      ],
    },
    {
      heading: 'Contracts',
      text: [
        'A player counts as part of the squad until the season their contract ends. After that they drop off the depth chart, the timeline and the cover counts. Players with no contract date never drop off.',
      ],
      key: CONTRACT_KEY,
    },
    {
      heading: 'Age and ability',
      points: [
        'Ages go up by one each season.',
        'Starters aged 33 or older are flagged to watch.',
        'Ability and potential are shown as FM records them. Groundsman does not predict how players develop or decline.',
      ],
    },
    {
      heading: 'Registration',
      points: [
        'A rule set has a squad size and a number of homegrown places. Only homegrown players fill those places, and places nobody fills are lost, so the squad shrinks.',
        'Some homegrown places can be for club-trained players only, as in UEFA competitions. Club-trained players count as trained in the nation too.',
        'Young players are free if they are at or under the age limit at the start of the season. In UEFA competitions only club-trained young players are free.',
        'Groundsman uses age at the start of each season, since FM’s export has no birth dates, so a player near the limit can be a season out. Shortlist targets and players outside the first team are not counted.',
        'FM’s Inf column shows homegrown status only when nothing else is flagged. For every player’s status, add the Home-Grown Status column to the view you export.',
      ],
    },
    {
      heading: 'Cover',
      points: [
        'A position with one player left has no backup, and one with nobody left is empty. Both are critical flags.',
        'A player can cover more than one position. A shortlist target you place on the depth chart counts as cover too, and is never flagged for age.',
      ],
    },
  ],
};

/** The guide, in reading order. */
export const GUIDE: HelpTopic[] = [
  SCREEN_HELP['import'],
  SCREEN_HELP['depth-chart'],
  SCREEN_HELP['squad'],
  SCREEN_HELP['season-timeline'],
  SCREEN_HELP['shortlist'],
  GUIDE_RULES,
  SCREEN_HELP['saves'],
  SCREEN_HELP['settings'],
];
