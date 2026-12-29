/**
 * puzzleBank.ts — Daily Blast positions, easiest first: ten for each weekday,
 * Monday to Sunday. Every one is from a real game, has exactly one winning first
 * move and cannot be won faster; puzzle.test.ts proves it with the solver.
 *
 * [board rows top to bottom (R red, Y yellow), red moves to win,
 *  unspent Blast Tokens ("r" red, "y" yellow), hint]
 */
export type BankEntry = readonly [rows: string, movesToWin: 1 | 2 | 3, tokens: string, hint: string];

export const PUZZLE_BANK: readonly BankEntry[] = [
  // Monday
  ["......./......./......./...Y.../..RYY../.RYRRRY", 1, "ry", "One Blast makes your four. Aim on the left."],
  ["...Y.../...R.../...R.../..YR.../..YY.../.YRRYR.", 1, "ry", "One Blast makes your four. Aim on the left."],
  ["...R.../...Y.../...Y.../..YY.../..YR.../..RYRRR", 1, "ry", "One Blast makes your four. Aim on the left."],
  ["...YY../...RR../...RY../...YR../...YRR./..YRRYY", 1, "ry", "One Blast makes your four. Aim in the middle."],
  ["...Y.../...R.../...Y.../...RY../..YRRRY/Y.YRYRR", 1, "ry", "One Blast makes your four. Aim in the middle."],
  ["...RR../...YY../...RR../..YRY../.RYYY../YRRRY..", 1, "ry", "One Blast makes your four. Aim on the right."],
  ["...Y.../...R.../...Y.../...RRYR/..RYYYR/R.RYYYR", 1, "ry", "One drop wins. Check every direction on the right."],
  ["..RYY../..YRY.R/..RRR.Y/..YYR.R/..YRR.Y/.YYRYRY", 2, "", "Build two threats at once. Start on the right."],
  ["...RR../...YY../.Y.RR../.R.RY../.Y.YY../.R.RYYY", 2, "", "Build two threats at once. Start on the left."],
  ["...RY../...YR../...RR../.Y.RR../.YYRYY./YRYYRY.", 2, "", "Build two threats at once. Start on the left."],
  // Tuesday
  ["...R.../...Y.../..YRR../..RRY../..YRYY./.RRYYR.", 2, "", "Build two threats at once. Start on the left."],
  ["..Y..../..R..../..RY.../R.RY.../RRYR.../YRRY.Y.", 2, "", "Build two threats at once. Start on the left."],
  ["...R.../...YY../...YYY./...RRR./Y..YRR./Y.RRYR.", 2, "", "Build two threats at once. Start on the left."],
  [".YR..../.RR..../.YYYR../.YRRR../.RRYY../YYYRYR.", 2, "", "Build two threats at once. Start on the right."],
  ["..R..../..YY.../..RRR../..RYR../..YRY../YYRYRYY", 2, "", "Build two threats at once. Start on the right."],
  ["......./......./...R.../...YR../..RRYY./RYYYRYR", 2, "", "Build two threats at once. Start on the left."],
  ["......./......./...Y.../...R.../..RY..R/..RR.YY", 2, "", "Build two threats at once. Start on the left."],
  ["......./......./....Y../RY.RR../YRRYYY./YRRRYR.", 2, "", "Build two threats at once. Start on the left."],
  ["...Y.../...RY../...RR../..RYR../..YRYR./.RYYYRY", 2, "", "Build two threats at once. Start on the right."],
  ["..Y..../..YR.../..RR.../..YYR../Y.RRYYR/YRYYRYR", 2, "", "Build two threats at once. Start on the right."],
  // Wednesday
  ["......./...Y.../...Y.../...R..R/...RYRY/.YRRRYY", 2, "", "Build two threats at once. Start on the right."],
  ["......./..YR.../..RY.../..YR..Y/.RYR..R/YRRYRYY", 2, "", "Build two threats at once. Start on the left."],
  ["......./....Y../....RY./....RR./..YRRR./.YYRYR.", 2, "", "Build two threats at once. Start in the middle."],
  ["...Y.../...R.../...Y.../...Y.../...R..R/.R.R.RY", 2, "r", "Build two threats at once. Start on the left."],
  ["......./......./..Y..../..RR.../.RYYY../.RRYY..", 2, "r", "Build two threats at once. Start on the left."],
  ["......./......./...RY../..RYY../..YYR../.RYRY.R", 2, "r", "Build two threats at once. Start on the left."],
  [".Y...../.R.Y.../.R.Y.../.RRR.../.YYY.../.YRR...", 2, "r", "Open with your Blast, on the left."],
  ["......./......./......./..Y..../..R..Y./YRY.RR.", 2, "r", "Drop in the middle first. Save the Blast for later."],
  ["..RRY../..YYY../..YYY../..YRR../.RRYYR./.RRYRR.", 2, "r", "Open with your Blast, on the left."],
  ["......./......./..R..../..Y..../.YR..../.RYRY.Y", 2, "r", "Drop on the left first. Save the Blast for later."],
  // Thursday
  ["......./...R.../..YR.../..YY.../..RR.../..RY...", 2, "r", "Drop in the middle first. Save the Blast for later."],
  ["...R.../...Y.../..YRY../.YRRR../RYYRR../RYRYY..", 2, "r", "Drop on the left first. Save the Blast for later."],
  ["......./......./......./YR..Y../YY.RR../RRYRY.R", 2, "r", "Drop on the left first. Save the Blast for later."],
  ["...Y.../...Y.../..RR.../..RR.../..YR..Y/.YRYY.R", 2, "r", "Drop on the left first. Save the Blast for later."],
  ["......./......./......./...RR../...RYY./.R.YYRY", 2, "r", "Drop on the left first. Save the Blast for later."],
  [".YYY.../.RRR.../.RYY.../.RRY.../.YYRY../.YYRYRR", 2, "r", "Drop on the left first. Save the Blast for later."],
  ["......./...R.../...Y.../..RYR../..YRY../Y.RYRY.", 2, "r", "Open with your Blast, on the right."],
  ["......./......./..YY.../.RRR.../.YRY.../RYYYRR.", 2, "r", "Drop on the right first. Save the Blast for later."],
  ["......./......./..Y..../..R.R.R/..RRY.Y/..RYYYR", 2, "r", "Open with your Blast, on the right."],
  ["...R.../...Y.../...Y.../.Y.R.../.RRY.../RYRYY.R", 2, "r", "Drop on the left first. Save the Blast for later."],
  // Friday
  ["......./...R.../...RY../.Y.YY../.R.YRR./.YRYRYR", 2, "r", "Open with your Blast, in the middle."],
  ["...R.../...YY../...RR../...YY../.Y.RRR./.R.YYR.", 2, "r", "Drop on the right first. Save the Blast for later."],
  ["......./......./......./.YY.R../.YR.Y../.RRYRR.", 2, "r", "Drop in the middle first. Save the Blast for later."],
  ["...Y.../...Y.../...Y.../...R.../.R.Y.R./RRYRYRY", 2, "r", "Drop on the left first. Save the Blast for later."],
  ["...R.../...R.../.Y.Y.../.R.RY../.RYYYR./RRYYRY.", 2, "r", "Drop on the left first. Save the Blast for later."],
  ["..R..../..Y..../..RY.../.YRY.R./.RRRYY./.RYRYYR", 2, "r", "Drop on the right first. Save the Blast for later."],
  ["......./....R../.Y..Y../.R..Y../.YR.R../RYRYR..", 2, "r", "Drop in the middle first. Save the Blast for later."],
  ["......./......./.R...../.Y.YY../.Y.YRR./RY.RYR.", 2, "r", "Drop on the left first. Save the Blast for later."],
  ["......./.....R./....YY./..Y.RY./.RR.YR./YRRRYY.", 2, "r", "Drop in the middle first. Save the Blast for later."],
  ["......./..Y..../..Y..../..R..../..Y..R./.YRRRY.", 2, "r", "Drop on the right first. Save the Blast for later."],
  // Saturday
  ["...R.../...Y.../...R.../..YR.../.RRRYY./.YRYRYY", 2, "r", "Drop on the right first. Save the Blast for later."],
  ["......./......./......./.YR.Y../YRRYR../RYYRR..", 2, "r", "Drop on the right first. Save the Blast for later."],
  ["......./..R..../..Y.Y../..R.R../..Y.R../Y.YRRRY", 2, "r", "Drop in the middle first. Save the Blast for later."],
  ["...Y.../..YR.../..RY.../..YRR../.RRYY../.YYRYR.", 2, "r", "Drop on the right first. Save the Blast for later."],
  ["......./......./....Y../.RR.Y../.RYYRY./RYYYRRY", 3, "r", "Open with your Blast, on the right."],
  ["...Y.../...Y.../...R.Y./...R.R./.YYY.RR/YRRRYYR", 3, "r", "Open with your Blast, on the left."],
  ["......./...Y.../...R.../Y..R.../R..R.../R.YYR.Y", 3, "r", "Drop on the left first. Save the Blast for later."],
  ["......./...Y.../...YR../...RY../...RY../R.YRY.Y", 3, "r", "Drop on the left first. Save the Blast for later."],
  ["......./...R.../.Y.Y.../.R.R.../.Y.RY../.Y.RY..", 3, "r", "Drop on the right first. Save the Blast for later."],
  ["....R../....Y../....R../...YY../...RYR./RYRYYR.", 3, "r", "Drop on the right first. Save the Blast for later."],
  // Sunday
  ["......./..Y..../..Y.Y../..R.R../.YR.YR./.RY.RY.", 3, "r", "Drop on the left first. Save the Blast for later."],
  ["...R.../...Y.../...R.Y./...Y.YR/...Y.RY/..RYYRR", 3, "r", "Drop on the right first. Save the Blast for later."],
  ["......./..Y..../..R..../..RYY../.YRRRY./.RYRYR.", 3, "r", "Drop in the middle first. Save the Blast for later."],
  ["..RY.../..RR.../..YY.../..RR.../..YY.../RYRR.YY", 3, "ry", "Drop on the left first. Save the Blast for later."],
  ["...RY../...YR../...YY../...RRY./.RYRRY./YRYRYR.", 3, "ry", "Drop on the left first. Save the Blast for later."],
  ["..R..../..Y.R../..RYY../..RYY../.YRRR../YRYYR..", 3, "ry", "Drop in the middle first. Save the Blast for later."],
  [".Y.R.../.Y.Y.../.R.R.../.YRR.../.YYR.R./YYRYYRR", 3, "ry", "Drop on the right first. Save the Blast for later."],
  ["....R../...YR../...YR../..YRY../..YYYRR/..YRRRY", 3, "ry", "Open with your Blast, on the left."],
  ["...Y.../...RY../...RR../..RYY../..YYR.R/Y.RYRYR", 3, "ry", "Drop on the left first. Save the Blast for later."],
  ["..R..../..Y..../..RR.R./..RY.R./YYRRYY./YYYRYR.", 3, "ry", "Drop on the right first. Save the Blast for later."],
];
