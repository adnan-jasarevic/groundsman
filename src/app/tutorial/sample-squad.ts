import { DepthPlan, Player, SaveFile } from '../domain/models';
import { StoredPlans } from '../state/save-storage';
import { GAP } from '../domain/tiers';

/*
 * The squad the tutorial plays on. The club and everyone in it are made up.
 * Every date is meant relative to SAMPLE_SAVE.dataAsOf, in the 2026/27 season,
 * so nothing here goes out of date. The steps in parts/ count on:
 *
 * - D (L): one player and no backup, with Amankrah on the bench to fill in
 * - D (C) right: a starter of 34 whose contract ends this season, and Pennick
 *   as 3rd choice there and nowhere else
 * - DM right: the backup left open above a 3rd choice
 * - AM (R): a striker out of position in front of a player out on loan
 * - AM (L): Valadar, who can also play AM (R)
 * - ST: three deep, with Stapley in no other position
 */
// prettier-ignore
const players: Player[] = [
  { id: 'vantoor', name: 'Milo Vantoor', age: 27, nationality: 'NED', positions: { GK: 4 }, ability: 3.5, potential: 3.5, contractExpires: '2029-06-30', squadStatus: 'Regular Starter' },
  { id: 'tarrock', name: 'Ewan Tarrock', age: 35, nationality: 'SCO', positions: { GK: 4 }, ability: 2.5, potential: 2.5, contractExpires: '2027-06-30', squadStatus: 'Backup', homegrown: 'nation' },
  { id: 'mellish', name: 'Jude Mellish', age: 18, nationality: 'ENG', positions: { GK: 4 }, ability: 1.5, potential: 3, potentialMax: 4, contractExpires: '2029-06-30', homegrown: 'club' },

  { id: 'overbeck', name: 'Nils Overbeck', age: 25, nationality: 'GER', positions: { DL: 4, WBL: 3 }, ability: 3, potential: 3.5, contractExpires: '2030-06-30', squadStatus: 'Regular Starter' },
  { id: 'amankrah', name: 'Kofi Amankrah', age: 20, nationality: 'GHA', positions: { DL: 3, WBL: 3 }, ability: 2, potential: 3.5, contractExpires: '2029-06-30', homegrown: 'club' },
  { id: 'cadmore', name: 'Rhys Cadmore', age: 28, nationality: 'WAL', positions: { DC: 4 }, ability: 3.5, potential: 3.5, contractExpires: '2029-06-30', squadStatus: 'Important Player', homegrown: 'nation' },
  { id: 'brzeg', name: 'Anton Brzeg', age: 23, nationality: 'POL', positions: { DC: 4 }, ability: 3, potential: 4, contractExpires: '2030-06-30' },
  { id: 'klisan', name: 'Davor Klisan', age: 34, nationality: 'CRO', positions: { DC: 4 }, ability: 3.5, potential: 3.5, contractExpires: '2027-06-30', squadStatus: 'Important Player' },
  { id: 'marchbank', name: 'Theo Marchbank', age: 21, nationality: 'ENG', positions: { DC: 4, DR: 3 }, ability: 2.5, potential: 4, contractExpires: '2028-06-30', homegrown: 'club' },
  { id: 'pennick', name: 'Gareth Pennick', age: 31, nationality: 'ENG', positions: { DC: 3 }, ability: 2, potential: 2, contractExpires: '2027-06-30', homegrown: 'nation' },
  { id: 'ferradas', name: 'Luis Ferradas', age: 26, nationality: 'ESP', positions: { DR: 4, WBR: 3 }, ability: 3.5, potential: 3.5, contractExpires: '2028-06-30', squadStatus: 'Regular Starter' },

  { id: 'sarrane', name: 'Ibou Sarrane', age: 24, nationality: 'SEN', positions: { DM: 4, MC: 4 }, ability: 3.5, potential: 4, contractExpires: '2030-06-30', squadStatus: 'Important Player' },
  { id: 'dorn', name: 'Aleks Dorn', age: 24, nationality: 'NOR', positions: { DM: 3, MC: 4 }, ability: 2.5, potential: 3, contractExpires: '2028-06-30' },
  { id: 'thornby', name: 'Callum Thornby', age: 29, nationality: 'ENG', positions: { DM: 4, MC: 3 }, ability: 3, potential: 3, contractExpires: '2028-06-30', squadStatus: 'Regular Starter', homegrown: 'nation' },
  { id: 'corvo', name: 'Mateus Corvo', age: 19, nationality: 'BRA', positions: { DM: 3, MC: 3 }, ability: 2, potential: 3.5, potentialMax: 4.5, contractExpires: '2031-06-30' },

  { id: 'valadar', name: 'João Valadar', age: 23, nationality: 'POR', positions: { AML: 4, AMR: 3 }, ability: 3.5, potential: 4.5, contractExpires: '2028-06-30', squadStatus: 'Star Player' },
  { id: 'rintala', name: 'Sami Rintala', age: 19, nationality: 'FIN', positions: { AML: 3, ST: 2 }, ability: 2, potential: 4, contractExpires: '2030-06-30', homegrown: 'club' },
  { id: 'tavarri', name: 'Enzo Tavarri', age: 30, nationality: 'ITA', positions: { AMC: 4, MC: 3 }, ability: 4, potential: 4, contractExpires: '2028-06-30', squadStatus: 'Star Player' },
  { id: 'ardley', name: 'Finn Ardley', age: 20, nationality: 'IRL', positions: { AMC: 3, MC: 3 }, ability: 2.5, potential: 4, contractExpires: '2031-06-30', homegrown: 'club' },
  { id: 'bensal', name: 'Tariq Bensal', age: 22, nationality: 'MAR', positions: { AMR: 4, AML: 3 }, ability: 2.5, potential: 3.5, contractExpires: '2029-06-30', transferStatus: 'loaned-out' },
  { id: 'tolland', name: 'Harvey Tolland', age: 28, nationality: 'ENG', positions: { AMR: 3, MR: 4 }, ability: 2, potential: 2, contractExpires: '2028-06-30', transferStatus: 'transfer-listed', homegrown: 'nation' },

  { id: 'quist', name: 'Marlon Quist', age: 26, nationality: 'DEN', positions: { ST: 4 }, ability: 4, potential: 4, contractExpires: '2029-06-30', squadStatus: 'Star Player' },
  { id: 'lindh', name: 'Viktor Lindh', age: 27, nationality: 'SWE', positions: { ST: 4, AMR: 2 }, ability: 3, potential: 3, contractExpires: '2029-06-30', squadStatus: 'Regular Starter' },
  { id: 'stapley', name: 'Owen Stapley', age: 17, nationality: 'ENG', positions: { ST: 3 }, ability: 1.5, potential: 3.5, potentialMax: 4.5, contractExpires: '2029-06-30', homegrown: 'club' },
];

// prettier-ignore
const shortlist: Player[] = [
  { id: 'montalvo', name: 'Rafa Montalvo', age: 22, nationality: 'ESP', positions: { DL: 4, WBL: 3 }, ability: 3, potential: 4, target: true, club: 'Real Avenaza', clubContract: '2028-06-30', priority: 'high', askingPrice: '€6M', wage: '€18K p/w', note: 'Would settle left-back for years.' },
  { id: 'dembrou', name: 'Yann Dembrou', age: 21, nationality: 'CIV', positions: { AMR: 4, ST: 3 }, ability: 3, potential: 4.5, target: true, club: 'Olympique Vaubelle', clubContract: '2027-06-30', priority: 'medium', askingPrice: '€9M - €12M', wage: '€22K p/w' },
  { id: 'edhult', name: 'Jonas Edhult', age: 25, nationality: 'SWE', positions: { DC: 4 }, ability: 3.5, potential: 3.5, target: true, club: 'Norrvikens IF', clubContract: '2029-12-31', priority: 'low' },
];

export const SAMPLE_SAVE: SaveFile = {
  id: 'tutorial-sample',
  name: 'Tutorial squad',
  club: 'Brackenford United',
  shortCode: 'BU',
  game: 'FM27',
  seasonStyle: 'split',
  currentSeason: 2026,
  dataAsOf: '2026-11-27',
  dataNote: 'Made up for the tutorial',
  players,
  shortlist,
  sample: true,
};

const lineup: DepthPlan = {
  formationId: '4231w',
  tiers: 3,
  slots: {
    st: ['quist', 'lindh', 'stapley'],
    aml: ['valadar', 'rintala'],
    amc: ['tavarri', 'ardley'],
    amr: ['lindh', 'bensal'],
    dml: ['sarrane', 'dorn'],
    dmr: ['thornby', GAP, 'corvo'],
    dl: ['overbeck'],
    dcl: ['cadmore', 'brzeg'],
    dcr: ['klisan', 'marchbank', 'pennick'],
    dr: ['ferradas', 'marchbank'],
    gk: ['vantoor', 'tarrock', 'mellish'],
  },
};

export const SAMPLE_PLANS: StoredPlans = {
  formationId: lineup.formationId,
  tiers: lineup.tiers,
  plans: { [lineup.formationId]: lineup },
};

/** Another save, to show that there can be several. Nobody opens it, so it needs no lineup. */
export const SECOND_SAVE: SaveFile = {
  id: 'tutorial-second',
  name: 'Norrbeck, second season',
  club: 'Norrbeck Rovers',
  shortCode: 'NR',
  game: 'FM27',
  seasonStyle: 'split',
  currentSeason: 2027,
  dataAsOf: '2026-10-04',
  dataNote: 'Made up for the tutorial',
  players: players.slice(0, 18),
  shortlist: [],
  sample: true,
};
