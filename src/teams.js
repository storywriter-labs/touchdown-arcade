// Every team in the game. To add one, add an entry here.
// Cities and colors only: no real team names, logos or player names.
const WHITE = 0xf2f2f2;

export const TEAMS = [
  {
    id: 'philadelphia',
    city: 'Philadelphia',
    numbers: { wr: '6', rb: '26', qb: '1', cb: '24', fs: '31', lb0: '53', lb1: '44' },
    main: '#004c54', // scoreboard, end zone
    trim: '#a5acaf',
    accent: '#6fd0d8', // highlights on dark menus
    endzoneOutline: '#101820',
    wall: 0x00353b,
    crowd: [0x004c54, 0x004c54, 0x00666f, 0xa5acaf, 0xffffff, 0x101820, 0x7fb3b8, 0xc9a27e],
    confetti: [0x00707b, 0xffffff, 0xa5acaf, 0x6fd0d8],
    home: { jersey: 0x005a63, pants: 0xe9edee, helmet: 0x00424a, stripe: 0xa5acaf, text: '#ffffff', outline: '#101820', sock: 0x101820, shoe: 0x16191c, gloves: 0x101820 },
    away: { jersey: WHITE, pants: 0x005a63, helmet: 0x00424a, stripe: 0xa5acaf, text: '#004c54', outline: '#a5acaf', sock: 0x101820, shoe: 0x16191c, gloves: 0x101820 },
  },
  {
    id: 'buffalo',
    city: 'Buffalo',
    numbers: { wr: '10', rb: '4', qb: '17', cb: '47', fs: '21', lb0: '43', lb1: '58' },
    main: '#00338d',
    trim: '#c60c30',
    accent: '#8db8ff',
    endzoneOutline: '#c60c30',
    wall: 0x002466,
    crowd: [0x00338d, 0x00338d, 0x1f56b5, 0xc60c30, 0xffffff, 0x0c1a3a, 0x8db8ff, 0xc9a27e],
    confetti: [0x1f56b5, 0xffffff, 0xc60c30, 0x8db8ff],
    home: { jersey: 0x0a3fa3, pants: 0xf0f2f5, helmet: 0xf5f6f8, stripe: 0xc60c30, text: '#ffffff', outline: '#c60c30', sock: 0x0a3fa3, shoe: 0xf5f5f5, gloves: 0xc60c30 },
    away: { jersey: WHITE, pants: 0x0a3fa3, helmet: 0xf5f6f8, stripe: 0xc60c30, text: '#00338d', outline: '#c60c30', sock: 0xc60c30, shoe: 0xf5f5f5, gloves: 0xc60c30 },
  },
];

export const findTeam = (id) => TEAMS.find((t) => t.id === id) || TEAMS[0];

export function pickOpponent(team, rng = Math.random) {
  const others = TEAMS.filter((t) => t !== team);
  return others[Math.floor(rng() * others.length)];
}
