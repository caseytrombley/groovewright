import type { VoiceName } from './types';

export type GroovePattern = Partial<Record<VoiceName, string>>;
export type LoopFamily = 'funk' | 'soul' | 'bap' | 'nineties' | 'disco' | 'rock';

export type CatalogLoop = {
  id: string;
  name: string;
  family: LoopFamily;
  blurb: string;
  styleId: string;
  drummerId: string;
  bpm: number;
  seed: number;
  patterns: GroovePattern[];
};

export const FAMILY_COPY: { id: LoopFamily; heading: string; note: string }[] = [
  {
    id: 'funk',
    heading: 'Funk breaks',
    note: 'Syncopated kicks, ghost snares, and sixteenth hats. Two bars, then an answer.',
  },
  {
    id: 'soul',
    heading: 'Soul breaks',
    note: 'More air than funk. The kick leans on the and of two. Hats are eighths.',
  },
  {
    id: 'bap',
    heading: 'Boom bap',
    note: 'Swung eighths, snare on two and four, a dry kick that is never four on the floor.',
  },
  {
    id: 'nineties',
    heading: '90s rap',
    note: 'Dusty slow loops and heavier mid-tempo stomps. Hard snare, space in the kick.',
  },
  {
    id: 'disco',
    heading: 'Disco',
    note: 'Straight time. Kick on every quarter. Open hat on the offbeats.',
  },
  {
    id: 'rock',
    heading: 'Classic rock',
    note: 'Straight beats you can loop. Eighth-note hats, snare on two and four.',
  },
];

function beats(parts: string[], label: string): string {
  if (parts.length !== 8) throw new Error(`${label} has ${parts.length} beats`);
  for (const part of parts) {
    if (part.length !== 4) throw new Error(`${label} beat "${part}" is ${part.length}`);
  }
  return parts.join('');
}

const x8 = (beat: string) => [beat, beat, beat, beat, beat, beat, beat, beat];
const snare24 = ['....', 'x...', '....', 'x...', '....', 'x...', '....', 'x...'];
const ghostPocket = ['.3.3', '.3.3', '.3.3', '.3.3', '.3.3', '.3.3', '.3.3', '.3.3'];
const ghostLight = ['.3..', '....', '.3..', '....', '.3..', '....', '.2..', '....'];

function loop(entry: {
  id: string;
  name: string;
  family: LoopFamily;
  blurb: string;
  styleId: string;
  drummerId: string;
  bpm: number;
  seed: number;
  kick: string[];
  altKick: string[];
  hat: string[];
  snare?: string[];
  ghost?: string[];
  hatOpen?: string[];
}): CatalogLoop {
  const main: GroovePattern = {
    kick: beats(entry.kick, entry.id),
    snare: beats(entry.snare ?? snare24, `${entry.id} snare`),
    hat: beats(entry.hat, `${entry.id} hat`),
  };
  if (entry.ghost) main.ghost = beats(entry.ghost, `${entry.id} ghost`);
  if (entry.hatOpen) main.hatOpen = beats(entry.hatOpen, `${entry.id} open`);
  return {
    id: entry.id,
    name: entry.name,
    family: entry.family,
    blurb: entry.blurb,
    styleId: entry.styleId,
    drummerId: entry.drummerId,
    bpm: entry.bpm,
    seed: entry.seed,
    patterns: [main, { ...main, kick: beats(entry.altKick, `${entry.id} alt`) }],
  };
}

export const CATALOG: CatalogLoop[] = [
  loop({
    id: 'funk-on-the-one',
    name: 'On the one',
    family: 'funk',
    blurb: 'Kick only on beat one. Ghosts on the e and the a. The second bar picks up into the loop.',
    styleId: 'funk',
    drummerId: 'clyde',
    bpm: 100,
    seed: 5101,
    kick: ['x...', '....', '....', '....', 'x...', '....', '....', '...x'],
    altKick: ['x...', '....', '....', '..x.', 'x...', '.x..', '....', '....'],
    hat: x8('XxXx'),
    ghost: ghostPocket,
    hatOpen: ['....', '..x.', '....', '....', '....', '....', '....', '....'],
  }),
  loop({
    id: 'funk-after-snare',
    name: 'After the snare',
    family: 'funk',
    blurb: 'The kick answers on the e of two, right after the backbeat.',
    styleId: 'funk',
    drummerId: 'clyde',
    bpm: 102,
    seed: 5102,
    kick: ['x...', '.x..', '....', '....', 'x...', '.x..', '....', '.x..'],
    altKick: ['x...', '.x..', '..x.', '....', 'x..x', '.x..', '....', '....'],
    hat: x8('XxXx'),
    ghost: ghostPocket,
  }),
  loop({
    id: 'funk-into-three',
    name: 'Into three',
    family: 'funk',
    blurb: 'The kick lands on the a of two and leans into beat three.',
    styleId: 'funk',
    drummerId: 'clyde',
    bpm: 98,
    seed: 5103,
    kick: ['x...', '...x', '....', '....', 'x...', '...x', '..x.', '....'],
    altKick: ['x...', '...x', '....', '.x..', 'x..x', '...x', '....', '...x'],
    hat: x8('XxXx'),
    ghost: ['.3.3', '.3..', '.3.3', '..3.', '.3.3', '.3..', '.3.3', '...3'],
    hatOpen: ['....', '....', '....', '..x.', '....', '....', '....', '....'],
  }),
  loop({
    id: 'funk-syncopated',
    name: 'Syncopated kick',
    family: 'funk',
    blurb: 'Kick on the a of one and the and of three. The snare stays on two and four.',
    styleId: 'funk',
    drummerId: 'gadd',
    bpm: 104,
    seed: 5104,
    kick: ['x..x', '....', '..x.', '....', 'x..x', '....', '..x.', '.x..'],
    altKick: ['x..x', '..x.', '....', '..x.', 'x...', '....', 'x..x', '....'],
    hat: x8('XxXx'),
    ghost: ghostPocket,
  }),
  loop({
    id: 'funk-linear',
    name: 'Linear sixteenths',
    family: 'funk',
    blurb: 'Kick on the e of every beat so it never stacks with the backbeat.',
    styleId: 'funk',
    drummerId: 'gadd',
    bpm: 106,
    seed: 5105,
    kick: ['.x..', '.x..', '.x..', '.x..', 'x...', '.x..', '.x..', '...x'],
    altKick: ['.x..', '..x.', '.x..', '..x.', '.x..', '.x.x', '....', '.x..'],
    hat: x8('XxXx'),
    ghost: ['.3..', '3...', '.3..', '3...', '.3..', '3..3', '.3..', '3...'],
  }),
  loop({
    id: 'funk-ghost-bed',
    name: 'Ghost bed',
    family: 'funk',
    blurb: 'A quiet snare on the e, the and, and the a. The kick only marks one and the a of three.',
    styleId: 'funk',
    drummerId: 'clyde',
    bpm: 96,
    seed: 5106,
    kick: ['x...', '....', '...x', '....', 'x...', '....', '...x', '...x'],
    altKick: ['x...', '.x..', '...x', '....', 'x..x', '....', '...x', '.x..'],
    hat: x8('XxXx'),
    ghost: ['.333', '.3.3', '.333', '.33.', '.333', '.3.3', '.333', '.3.3'],
  }),
  loop({
    id: 'funk-pickup',
    name: 'The pickup',
    family: 'funk',
    blurb: 'Kick on the and of two, then a pickup on the last sixteenth of each bar.',
    styleId: 'funk',
    drummerId: 'clyde',
    bpm: 108,
    seed: 5107,
    kick: ['x...', '..x.', '....', '...x', 'x...', '..x.', '....', '...x'],
    altKick: ['x...', '..x.', 'x...', '...x', 'x..x', '..x.', '....', '..x.'],
    hat: x8('XxXx'),
    ghost: ghostPocket,
    hatOpen: ['....', '....', '....', '....', '....', '..x.', '....', '....'],
  }),
  loop({
    id: 'funk-conversation',
    name: 'Conversation',
    family: 'funk',
    blurb: 'Kick and snare trade sixteenths. Bar two moves the phrase onto the and of three.',
    styleId: 'funk',
    drummerId: 'clyde',
    bpm: 100,
    seed: 5108,
    kick: ['x.x.', '..x.', 'x...', '.x..', 'x..x', '....', 'x..x', '....'],
    altKick: ['x.x.', '.x..', '..x.', 'x...', 'x...', '..xx', 'x...', '.x..'],
    hat: ['XxXx', 'Xx.x', 'XxXx', 'XxXx', 'XxXx', 'XxXx', 'Xx.x', 'XxXx'],
    ghost: ghostLight,
    hatOpen: ['....', '..x.', '....', '....', '....', '....', '..x.', '....'],
  }),
  loop({
    id: 'funk-off-the-one',
    name: 'Off the one',
    family: 'funk',
    blurb: 'Bar one starts on the e, not on beat one. Bar two lands back on the one.',
    styleId: 'funk',
    drummerId: 'gadd',
    bpm: 99,
    seed: 5109,
    kick: ['.x..', '....', 'x...', '..x.', 'x...', '.x..', '....', 'x...'],
    altKick: ['.x..', '..x.', '.x..', '....', '..x.', '....', 'x..x', '...x'],
    hat: x8('XxXx'),
    ghost: ghostPocket,
  }),
  loop({
    id: 'funk-and-of-one',
    name: 'And of one',
    family: 'funk',
    blurb: 'Kick on one and the and of one, then the and of three.',
    styleId: 'funk',
    drummerId: 'clyde',
    bpm: 103,
    seed: 5110,
    kick: ['x.x.', '....', '..x.', '....', 'x.x.', '.x..', '....', '..x.'],
    altKick: ['x.x.', '..x.', '....', '.x..', 'x.x.', '....', 'x...', '..x.'],
    hat: x8('XxXx'),
    ghost: ['.3.3', '..3.', '.3.3', '.3..', '.3.3', '..3.', '.3.3', '.3.3'],
  }),
  loop({
    id: 'funk-slow',
    name: 'Slow funk',
    family: 'funk',
    blurb: 'Eighth-note hats and a late kick. Built for a slower track.',
    styleId: 'funk',
    drummerId: 'clyde',
    bpm: 92,
    seed: 5111,
    kick: ['x...', '...x', '....', '.x..', 'x..x', '....', '..x.', '....'],
    altKick: ['x...', '....', '..x.', '.x..', 'x...', '...x', '....', '...x'],
    hat: x8('X.x.'),
    ghost: ghostLight,
    hatOpen: ['....', '....', '....', '..x.', '....', '....', '....', '....'],
  }),
  loop({
    id: 'funk-fast',
    name: 'Fast funk',
    family: 'funk',
    blurb: 'Sixteenth hats at a brighter tempo. The kick clusters around the and of two.',
    styleId: 'funk',
    drummerId: 'clyde',
    bpm: 114,
    seed: 5112,
    kick: ['x..x', '.x..', '..x.', '....', 'x...', '..xx', '....', '...x'],
    altKick: ['x..x', '.x.x', '....', '.x..', 'x.x.', '..x.', 'x...', '....'],
    hat: x8('XxXx'),
    ghost: ghostPocket,
  }),
  loop({
    id: 'funk-open-four',
    name: 'Open into four',
    family: 'funk',
    blurb: 'One open hat leads into beat four. The rest of the hats stay closed.',
    styleId: 'funk',
    drummerId: 'gadd',
    bpm: 101,
    seed: 5113,
    kick: ['x...', '.x..', '....', '....', 'x...', '....', 'x...', '....'],
    altKick: ['x...', '.x..', '..x.', '.x..', 'x..x', '.x..', '....', '...x'],
    hat: ['XxXx', 'XxXx', 'XxXx', 'Xx.x', 'XxXx', 'XxXx', 'XxXx', 'Xx.x'],
    ghost: ghostPocket,
    hatOpen: ['....', '....', '....', '..x.', '....', '....', '....', '..x.'],
  }),
  loop({
    id: 'funk-snare-phrase',
    name: 'Snare phrase',
    family: 'funk',
    blurb: 'The snare adds an extra note on the a of two. The kick stays out of the way.',
    styleId: 'funk',
    drummerId: 'clyde',
    bpm: 105,
    seed: 5114,
    kick: ['x...', '....', '..x.', '....', 'x..x', '....', '....', '.x..'],
    altKick: ['x...', '.x..', '..x.', '....', 'x...', '....', 'x..x', '...x'],
    hat: x8('XxXx'),
    snare: ['....', 'x..x', '....', 'x...', '....', 'x.x.', '....', 'x..x'],
    ghost: ['.3..', '....', '.3.3', '.3..', '.3..', '....', '.3..', '....'],
  }),
  loop({
    id: 'funk-answer',
    name: 'Answer bar',
    family: 'funk',
    blurb: 'Bar one is almost empty. Bar two is the whole phrase.',
    styleId: 'funk',
    drummerId: 'clyde',
    bpm: 97,
    seed: 5115,
    kick: ['x...', '....', '....', '....', 'x..x', '..x.', 'x...', '.x.x'],
    altKick: ['x...', '.x..', '....', '....', 'x.x.', '..x.', 'x..x', '...x'],
    hat: x8('XxXx'),
    ghost: ['.3..', '....', '.3..', '....', '.3.3', '.3.3', '.3.3', '.33.'],
  }),
  loop({
    id: 'funk-extra-snare',
    name: 'Extra snare',
    family: 'funk',
    blurb: 'Snare on two and the a of two, then the same on four. Kick on one and the and of two.',
    styleId: 'funk',
    drummerId: 'zigaboo',
    bpm: 102,
    seed: 5116,
    kick: ['x...', '..x.', 'x...', '....', 'x...', '..x.', '....', '..x.'],
    altKick: ['x...', '..x.', '.x..', '...x', 'x..x', '..x.', 'x...', '....'],
    hat: x8('XxXx'),
    snare: ['....', 'x..x', '....', 'x..x', '....', 'x..x', '....', 'x..x'],
    ghost: ['.3.3', '....', '.3.3', '....', '.3.3', '....', '.3.3', '....'],
  }),
  loop({
    id: 'soul-and-of-two',
    name: 'And of two',
    family: 'soul',
    blurb: 'Kick on one, the and of two, and four. Eighth hats. A few ghosts between the backbeats.',
    styleId: 'soul',
    drummerId: 'gadd',
    bpm: 96,
    seed: 5201,
    kick: ['x...', '..x.', '....', 'x...', 'x...', '..x.', '....', 'x...'],
    altKick: ['x...', '..x.', '....', '....', 'x...', '..x.', '..x.', '....'],
    hat: x8('X.x.'),
    ghost: ghostLight,
  }),
  loop({
    id: 'soul-open-and',
    name: 'Open and',
    family: 'soul',
    blurb: 'The and-of-two kick, with beat four left empty so the snare can sit alone.',
    styleId: 'soul',
    drummerId: 'gadd',
    bpm: 94,
    seed: 5202,
    kick: ['x...', '..x.', '....', '....', 'x...', '..x.', '..x.', '....'],
    altKick: ['x...', '..x.', '....', '.x..', 'x...', '....', '..x.', '....'],
    hat: x8('X.x.'),
    ghost: ghostLight,
  }),
  loop({
    id: 'soul-long-space',
    name: 'Long space',
    family: 'soul',
    blurb: 'Kick on one and three. Hats on the eighths. Almost no fill inside the bar.',
    styleId: 'soul',
    drummerId: 'session',
    bpm: 86,
    seed: 5203,
    kick: ['x...', '....', 'x...', '....', 'x...', '..x.', 'x...', '....'],
    altKick: ['x...', '....', '....', '....', 'x...', '....', 'x...', '..x.'],
    hat: x8('X.x.'),
    ghost: ['.2..', '....', '....', '....', '.2..', '....', '.2..', '....'],
  }),
  loop({
    id: 'soul-ghosts-between',
    name: 'Ghosts between',
    family: 'soul',
    blurb: 'Kick stays on one. The snare ghosts carry the time between two and four.',
    styleId: 'soul',
    drummerId: 'gadd',
    bpm: 98,
    seed: 5204,
    kick: ['x...', '....', '....', '....', 'x...', '....', '..x.', '....'],
    altKick: ['x...', '..x.', '....', '....', 'x...', '....', '....', '.x..'],
    hat: x8('X.x.'),
    ghost: ['.3.3', '....', '.3.3', '....', '.3.3', '.2..', '.3.3', '....'],
  }),
  loop({
    id: 'soul-slow',
    name: 'Slow soul',
    family: 'soul',
    blurb: 'A slow backbeat. Kick on one, a pickup at the end of bar one, hats barely moving.',
    styleId: 'soul',
    drummerId: 'gadd',
    bpm: 78,
    seed: 5205,
    kick: ['x...', '....', '....', '..x.', 'x...', '..x.', '....', '....'],
    altKick: ['x...', '....', '..x.', '....', 'x...', '....', '....', '..x.'],
    hat: x8('X...'),
    ghost: ['.3..', '....', '.2..', '....', '.3..', '....', '....', '....'],
  }),
  loop({
    id: 'soul-walking',
    name: 'Walking kick',
    family: 'soul',
    blurb: 'The kick steps to a new sixteenth each beat, then settles in bar two.',
    styleId: 'soul',
    drummerId: 'gadd',
    bpm: 100,
    seed: 5206,
    kick: ['x...', '.x..', '..x.', '....', 'x...', '..x.', '.x..', '....'],
    altKick: ['x...', '.x..', '....', '..x.', 'x...', '....', '..x.', '.x..'],
    hat: x8('X.x.'),
    ghost: ghostLight,
  }),
  loop({
    id: 'soul-offbeat-hats',
    name: 'Offbeat hats',
    family: 'soul',
    blurb: 'Closed hats only on the ands. Kick still on one and the and of two.',
    styleId: 'soul',
    drummerId: 'session',
    bpm: 104,
    seed: 5207,
    kick: ['x...', '..x.', '....', 'x...', 'x...', '..x.', '....', '....'],
    altKick: ['x...', '..x.', 'x...', '....', 'x...', '....', '..x.', 'x...'],
    hat: x8('..X.'),
    ghost: ghostLight,
  }),
  loop({
    id: 'soul-second-bar',
    name: 'Second bar',
    family: 'soul',
    blurb: 'Bar one is the and of two. Bar two answers with a kick under beat three.',
    styleId: 'soul',
    drummerId: 'gadd',
    bpm: 92,
    seed: 5208,
    kick: ['x...', '..x.', '....', '....', 'x...', '....', 'x..x', '....'],
    altKick: ['x...', '..x.', '....', '.x..', 'x..x', '..x.', '....', '....'],
    hat: x8('X.x.'),
    ghost: ghostLight,
  }),
  loop({
    id: 'soul-and-of-three',
    name: 'And of three',
    family: 'soul',
    blurb: 'Kick on one and the and of three. Softer than the and-of-two pocket.',
    styleId: 'soul',
    drummerId: 'gadd',
    bpm: 90,
    seed: 5209,
    kick: ['x...', '....', '..x.', '....', 'x...', '..x.', '....', '.x..'],
    altKick: ['x...', '....', '..x.', '..x.', 'x...', '....', '..x.', '....'],
    hat: x8('X.x.'),
    ghost: ['.3..', '....', '.3..', '.2..', '.3..', '....', '.3..', '....'],
  }),
  loop({
    id: 'soul-even',
    name: 'Even eights',
    family: 'soul',
    blurb: 'Kick on one and the and of two, then three and the and of four. No ghosts.',
    styleId: 'soul',
    drummerId: 'session',
    bpm: 102,
    seed: 5210,
    kick: ['x...', '..x.', 'x...', '..x.', 'x...', '..x.', '....', 'x...'],
    altKick: ['x...', '..x.', '....', 'x...', 'x...', '..x.', 'x...', '....'],
    hat: x8('X.x.'),
  }),
  loop({
    id: 'soul-bright',
    name: 'Bright backbeat',
    family: 'soul',
    blurb: 'A brighter tempo. Kick pushes the and of two and taps the e of four.',
    styleId: 'motown',
    drummerId: 'session',
    bpm: 112,
    seed: 5211,
    kick: ['x...', '..x.', 'x...', '.x..', 'x...', '..x.', '.x..', 'x...'],
    altKick: ['x...', '..x.', '.x..', '....', 'x.x.', '..x.', '....', 'x...'],
    hat: x8('X.x.'),
  }),
  loop({
    id: 'soul-bright-push',
    name: 'Bright push',
    family: 'soul',
    blurb: 'Straighter and faster. The and of two is still the kick you hear first.',
    styleId: 'motown',
    drummerId: 'session',
    bpm: 118,
    seed: 5212,
    kick: ['x...', '..x.', '..x.', '....', 'x.x.', '..x.', '....', 'x...'],
    altKick: ['x...', '..x.', 'x.x.', '....', 'x...', '..x.', '..x.', 'x...'],
    hat: x8('x.x.'),
  }),
  loop({
    id: 'bap-under-three',
    name: 'Under three',
    family: 'bap',
    blurb: 'Kick on one, then under beat three. Swung hats. Snare only on two and four.',
    styleId: 'hiphop',
    drummerId: 'questlove',
    bpm: 93,
    seed: 5301,
    kick: ['x...', '....', 'x..x', '....', 'x...', '..x.', 'x...', '....'],
    altKick: ['x...', '....', 'x..x', '....', 'x..x', '....', '..x.', '....'],
    hat: x8('X.x.'),
  }),
  loop({
    id: 'bap-late-start',
    name: 'Late start',
    family: 'bap',
    blurb: 'The first kick misses beat one and lands on the e. Bar two finds the one again.',
    styleId: 'hiphop',
    drummerId: 'questlove',
    bpm: 91,
    seed: 5302,
    kick: ['.x..', '..x.', '....', 'x...', 'x..x', '....', '..x.', '....'],
    altKick: ['.x..', '....', '..x.', '....', 'x...', '.x..', '....', '..x.'],
    hat: x8('X.x.'),
  }),
  loop({
    id: 'bap-and-of-three',
    name: 'And of three',
    family: 'bap',
    blurb: 'One kick on the one, one on the and of three, one on the e of four.',
    styleId: 'hiphop',
    drummerId: 'questlove',
    bpm: 88,
    seed: 5303,
    kick: ['x...', '....', '..x.', '.x..', 'x...', '.x..', '....', 'x...'],
    altKick: ['x...', '....', '..x.', '....', 'x...', '....', '..x.', '.x..'],
    hat: ['X.x.', 'X.x.', 'X.x.', 'X...', 'X.x.', 'X.x.', 'X.x.', 'X...'],
  }),
  loop({
    id: 'bap-before-three',
    name: 'Before three',
    family: 'bap',
    blurb: 'Kick on one and the last sixteenth of beat two, ahead of the next snare.',
    styleId: 'hiphop',
    drummerId: 'questlove',
    bpm: 95,
    seed: 5304,
    kick: ['x...', '...x', '....', '....', 'x...', '....', 'x...', '.x..'],
    altKick: ['x...', '...x', '....', '..x.', 'x..x', '...x', '....', '....'],
    hat: x8('X.x.'),
  }),
  loop({
    id: 'bap-off-one',
    name: 'Off the one',
    family: 'bap',
    blurb: 'No kick on beat one. It hits the and of one, then three, then the and of four.',
    styleId: 'hiphop',
    drummerId: 'questlove',
    bpm: 90,
    seed: 5305,
    kick: ['..x.', '....', 'x...', '..x.', 'x...', '....', '.x..', '....'],
    altKick: ['..x.', '..x.', '....', '....', 'x...', '....', 'x...', '..x.'],
    hat: x8('X.x.'),
  }),
  loop({
    id: 'bap-short',
    name: 'Short phrase',
    family: 'bap',
    blurb: 'Two kicks up front, then nothing until the and of four. Bar two is a different three-note shape.',
    styleId: 'hiphop',
    drummerId: 'questlove',
    bpm: 86,
    seed: 5306,
    kick: ['x..x', '....', '....', '..x.', 'x...', '..x.', '....', '.x..'],
    altKick: ['x..x', '....', '..x.', '....', 'x...', '....', '....', '..x.'],
    hat: x8('X.x.'),
  }),
  loop({
    id: 'bap-boom',
    name: 'Boom',
    family: 'bap',
    blurb: 'The smallest loop: kick on one and the and of three. Hats swing. Snare is just the backbeat.',
    styleId: 'hiphop',
    drummerId: 'questlove',
    bpm: 84,
    seed: 5307,
    kick: ['x...', '....', '..x.', '....', 'x...', '.x..', '..x.', '....'],
    altKick: ['x...', '....', '..x.', '....', 'x...', '....', '....', '..x.'],
    hat: x8('X.x.'),
  }),
  loop({
    id: 'bap-second-bar',
    name: 'Second bar kick',
    family: 'bap',
    blurb: 'Bar one is one and the and of two. Bar two skips the one and clusters under three.',
    styleId: 'hiphop',
    drummerId: 'questlove',
    bpm: 92,
    seed: 5308,
    kick: ['x...', '..x.', '....', '....', '..x.', '....', 'x..x', '....'],
    altKick: ['x...', '..x.', '....', '..x.', 'x..x', '....', '..x.', '....'],
    hat: ['X.x.', 'X.x.', 'X.x.', 'X...', 'X.x.', 'X.x.', 'X.x.', 'X.x.'],
  }),
  loop({
    id: 'bap-hat-rest',
    name: 'Hat rest',
    family: 'bap',
    blurb: 'The hat drops the and of four. The kick talks through the hole.',
    styleId: 'hiphop',
    drummerId: 'questlove',
    bpm: 94,
    seed: 5309,
    kick: ['x..x', '..x.', '....', '....', 'x...', '....', 'x...', '..x.'],
    altKick: ['x..x', '....', '..x.', '....', 'x...', '..x.', '....', '....'],
    hat: ['X.x.', 'X.x.', 'X.x.', 'X...', 'X.x.', 'X.x.', 'X.x.', 'X...'],
  }),
  loop({
    id: 'bap-turnaround',
    name: 'Turnaround',
    family: 'bap',
    blurb: 'Plain one and three, then bar two adds a snare and a kick on the last sixteenth.',
    styleId: 'hiphop',
    drummerId: 'questlove',
    bpm: 89,
    seed: 5310,
    kick: ['x...', '....', 'x...', '....', 'x...', '..x.', '....', '...x'],
    altKick: ['x...', '....', 'x...', '..x.', 'x..x', '....', '....', '...x'],
    hat: x8('X.x.'),
    snare: ['....', 'x...', '....', 'x...', '....', 'x...', '....', 'x..x'],
  }),
  loop({
    id: 'bap-kick-talk',
    name: 'Kick talk',
    family: 'bap',
    blurb: 'A busier kick, still on swung eighth hats, still no open hat and no ghost snare.',
    styleId: 'hiphop',
    drummerId: 'questlove',
    bpm: 96,
    seed: 5311,
    kick: ['x..x', '....', 'x..x', '....', 'x...', '.x.x', '....', '..x.'],
    altKick: ['x..x', '..x.', '....', '.x..', 'x...', '....', 'x..x', '....'],
    hat: x8('X.x.'),
  }),
  loop({
    id: 'bap-space',
    name: 'Space',
    family: 'bap',
    blurb: 'Kick on one and the and of four, then a two-kick answer. Long rests in between.',
    styleId: 'hiphop',
    drummerId: 'questlove',
    bpm: 82,
    seed: 5312,
    kick: ['x...', '....', '....', '..x.', 'x..x', '....', '....', '....'],
    altKick: ['x...', '....', '....', '....', 'x...', '....', '..x.', '....'],
    hat: x8('X.x.'),
  }),
  loop({
    id: 'disco-offbeat',
    name: 'Offbeat opens',
    family: 'disco',
    blurb: 'Kick on every quarter. Closed hat on the beat, open hat on every and.',
    styleId: 'disco',
    drummerId: 'session',
    bpm: 118,
    seed: 5401,
    kick: x8('x...'),
    altKick: ['x...', 'x...', 'x...', 'x...', 'x...', 'x...', 'x...', 'x..x'],
    hat: x8('x...'),
    hatOpen: x8('..x.'),
  }),
  loop({
    id: 'disco-sixteenths',
    name: 'Sixteenth disco',
    family: 'disco',
    blurb: 'Same four on the floor, with sixteenth hats filling around the open offbeats.',
    styleId: 'disco',
    drummerId: 'session',
    bpm: 122,
    seed: 5402,
    kick: x8('x...'),
    altKick: ['x...', 'x.x.', 'x...', 'x...', 'x...', 'x.x.', 'x...', 'x...'],
    hat: x8('xx.x'),
    hatOpen: x8('..x.'),
  }),
  loop({
    id: 'disco-two-opens',
    name: 'Two opens',
    family: 'disco',
    blurb: 'Four on the floor. Open hat only on the and of two and the and of four.',
    styleId: 'disco',
    drummerId: 'session',
    bpm: 112,
    seed: 5403,
    kick: x8('x...'),
    altKick: ['x...', 'x...', 'x...', 'x..x', 'x...', 'x...', 'x...', 'x..x'],
    hat: ['x.x.', 'x...', 'x.x.', 'x...', 'x.x.', 'x...', 'x.x.', 'x...'],
    hatOpen: ['....', '..x.', '....', '..x.', '....', '..x.', '....', '..x.'],
  }),
  loop({
    id: 'disco-gallop',
    name: 'Gallop',
    family: 'disco',
    blurb: 'Four on the floor and an extra snare on the last sixteenth of two and four.',
    styleId: 'disco',
    drummerId: 'session',
    bpm: 120,
    seed: 5404,
    kick: x8('x...'),
    altKick: ['x...', 'x...', 'x...', 'x..x', 'x...', 'x...', 'x...', 'x..x'],
    hat: x8('x...'),
    hatOpen: x8('..x.'),
    snare: ['....', 'x..x', '....', 'x..x', '....', 'x..x', '....', 'x..x'],
  }),
  loop({
    id: 'disco-pickup',
    name: 'Pickup kick',
    family: 'disco',
    blurb: 'Four on the floor, plus a kick on the last sixteenth of bar two.',
    styleId: 'disco',
    drummerId: 'session',
    bpm: 124,
    seed: 5405,
    kick: ['x...', 'x...', 'x...', 'x...', 'x...', 'x...', 'x...', 'x..x'],
    altKick: ['x...', 'x...', 'x...', 'x..x', 'x...', 'x...', 'x...', 'x..x'],
    hat: x8('x...'),
    hatOpen: x8('..x.'),
  }),
  loop({
    id: 'disco-open-only',
    name: 'Open hats only',
    family: 'disco',
    blurb: 'No closed hat at all. Kick on the quarters, open hat on the ands.',
    styleId: 'disco',
    drummerId: 'session',
    bpm: 116,
    seed: 5406,
    kick: x8('x...'),
    altKick: ['x...', 'x..x', 'x...', 'x...', 'x...', 'x..x', 'x...', 'x...'],
    hat: x8('....'),
    hatOpen: x8('..x.'),
  }),
  loop({
    id: 'disco-break',
    name: 'Disco break',
    family: 'disco',
    blurb: 'Bar one is the dance groove. Bar two keeps the kick and opens the snare into eighths.',
    styleId: 'disco',
    drummerId: 'session',
    bpm: 126,
    seed: 5407,
    kick: x8('x...'),
    altKick: ['x...', 'x.x.', 'x...', 'x.x.', 'x...', 'x.x.', 'x...', 'x.x.'],
    hat: x8('x...'),
    hatOpen: x8('..x.'),
    snare: ['....', 'x...', '....', 'x...', 'x.x.', 'x.x.', 'x.x.', 'x.x.'],
  }),
  loop({
    id: 'disco-slow',
    name: 'Slow disco',
    family: 'disco',
    blurb: 'Slower. Sixteenth hats, with the open hat only on the and of two and the and of four.',
    styleId: 'disco',
    drummerId: 'session',
    bpm: 108,
    seed: 5408,
    kick: x8('x...'),
    altKick: ['x...', 'x...', 'x...', 'x...', 'x...', 'x...', 'x..x', 'x...'],
    hat: x8('xx.x'),
    hatOpen: ['....', '..x.', '....', '..x.', '....', '..x.', '....', '..x.'],
  }),
  loop({
    id: 'nine-kick-kick',
    name: 'Kick kick snare',
    family: 'nineties',
    blurb: 'Kick kick snare',
    styleId: 'nineties',
    drummerId: 'session',
    bpm: 96,
    seed: 5501,
    kick: ['x.x.', '....', 'x.x.', '....', 'x.x.', '....', 'x.x.', '....'],
    altKick: ['x.x.', '....', 'x...', '....', 'x.x.', '....', 'x.x.', '....'],
    hat: x8('x.x.'),
  }),
  loop({
    id: 'nine-kick-snare',
    name: 'Kick snare',
    family: 'nineties',
    blurb: 'Kick snare',
    styleId: 'nineties',
    drummerId: 'session',
    bpm: 98,
    seed: 5502,
    kick: x8('x...'),
    altKick: ['x...', 'x...', 'x...', 'x...', 'x...', 'x...', 'x...', 'x..x'],
    hat: x8('x.x.'),
  }),
  loop({
    id: 'nine-one-three',
    name: 'One and three',
    family: 'nineties',
    blurb: 'One and three',
    styleId: 'nineties',
    drummerId: 'session',
    bpm: 100,
    seed: 5503,
    kick: ['x...', '....', 'x...', '....', 'x...', '....', 'x...', '....'],
    altKick: ['x...', '....', 'x...', '....', 'x...', '....', 'x...', '.x..'],
    hat: x8('x.x.'),
  }),
  loop({
    id: 'nine-on-one',
    name: 'On the one',
    family: 'nineties',
    blurb: 'On the one',
    styleId: 'nineties',
    drummerId: 'session',
    bpm: 90,
    seed: 5504,
    kick: ['x...', '....', '....', '....', 'x...', '....', '....', '....'],
    altKick: ['x...', '....', '....', '....', 'x...', '....', '....', '..x.'],
    hat: x8('x.x.'),
  }),
  loop({
    id: 'nine-and-two',
    name: 'And of two',
    family: 'nineties',
    blurb: 'And of two',
    styleId: 'nineties',
    drummerId: 'session',
    bpm: 93,
    seed: 5505,
    kick: ['x...', '..x.', '....', '....', 'x...', '..x.', '....', '....'],
    altKick: ['x...', '..x.', '....', '....', 'x...', '..x.', '....', '..x.'],
    hat: x8('x.x.'),
  }),
  loop({
    id: 'nine-and-three',
    name: 'And of three',
    family: 'nineties',
    blurb: 'And of three',
    styleId: 'nineties',
    drummerId: 'session',
    bpm: 94,
    seed: 5506,
    kick: ['x...', '....', '..x.', '....', 'x...', '....', '..x.', '....'],
    altKick: ['x...', '....', '..x.', '....', 'x...', '....', '..x.', '.x..'],
    hat: x8('x.x.'),
  }),
  loop({
    id: 'nine-slow',
    name: 'Slow',
    family: 'nineties',
    blurb: 'Slow',
    styleId: 'nineties',
    drummerId: 'session',
    bpm: 84,
    seed: 5507,
    kick: ['x...', '....', '....', '....', 'x...', '....', '....', '....'],
    altKick: ['x...', '....', '....', '....', 'x...', '....', '....', '..x.'],
    hat: x8('x...'),
  }),
  loop({
    id: 'nine-stomp',
    name: 'Stomp',
    family: 'nineties',
    blurb: 'Stomp',
    styleId: 'nineties',
    drummerId: 'session',
    bpm: 88,
    seed: 5508,
    kick: ['x...', '....', 'x...', '....', 'x...', '....', 'x...', '....'],
    altKick: ['x...', '....', 'x...', '....', 'x...', '....', 'x...', '.x..'],
    hat: x8('x...'),
  }),
  loop({
    id: 'nine-half',
    name: 'Half-time',
    family: 'nineties',
    blurb: 'Half-time',
    styleId: 'nineties',
    drummerId: 'session',
    bpm: 80,
    seed: 5509,
    kick: ['x...', '....', '....', '....', 'x...', '....', '....', '....'],
    altKick: ['x...', '....', '....', '..x.', 'x...', '....', '....', '....'],
    hat: x8('x.x.'),
    snare: ['....', '....', 'x...', '....', '....', '....', 'x...', '....'],
  }),
  loop({
    id: 'nine-push',
    name: 'Push',
    family: 'nineties',
    blurb: 'Push',
    styleId: 'nineties',
    drummerId: 'session',
    bpm: 102,
    seed: 5510,
    kick: ['x.x.', '....', 'x.x.', '...x', 'x.x.', '....', 'x.x.', '....'],
    altKick: ['x.x.', '....', 'x.x.', '....', 'x.x.', '....', 'x.x.', '...x'],
    hat: x8('x.x.'),
  }),
  loop({
    id: 'rock-one-three',
    name: 'One and three',
    family: 'rock',
    blurb: 'The straight rock beat. Kick on one and three, eighth-note hats, snare on two and four.',
    styleId: 'classic-rock',
    drummerId: 'session',
    bpm: 108,
    seed: 5601,
    kick: ['x...', '....', 'x...', '....', 'x...', '....', 'x...', '.x..'],
    altKick: ['x...', '....', 'x...', '....', 'x...', '..x.', 'x...', '....'],
    hat: x8('X.x.'),
  }),
  loop({
    id: 'rock-and-three',
    name: 'And of three',
    family: 'rock',
    blurb: 'Kick on one and the and of three. Hats on the eighths. Sits under a verse.',
    styleId: 'classic-rock',
    drummerId: 'ringo',
    bpm: 104,
    seed: 5602,
    kick: ['x...', '....', '..x.', '....', 'x...', '....', '..x.', '.x..'],
    altKick: ['x...', '....', '..x.', '....', 'x...', '....', '..x.', '...x'],
    hat: x8('X.x.'),
  }),
  loop({
    id: 'rock-wide',
    name: 'Wide',
    family: 'rock',
    blurb: 'Kick on one, the and of two, and three. The wide backbeat.',
    styleId: 'classic-rock',
    drummerId: 'bonham',
    bpm: 100,
    seed: 5603,
    kick: ['x...', '..x.', 'x...', '....', 'x...', '..x.', 'x...', '..x.'],
    altKick: ['x...', '..x.', 'x...', '....', 'x...', '..x.', 'x...', '...x'],
    hat: x8('X.x.'),
  }),
  loop({
    id: 'rock-pickup',
    name: 'Pickup',
    family: 'rock',
    blurb: 'One and three, with a kick on the last sixteenth into the next bar.',
    styleId: 'classic-rock',
    drummerId: 'bonham',
    bpm: 96,
    seed: 5604,
    kick: ['x...', '....', 'x...', '...x', 'x...', '....', 'x...', '...x'],
    altKick: ['x...', '....', 'x...', '...x', 'x...', '..x.', 'x...', '...x'],
    hat: x8('X.x.'),
  }),
  loop({
    id: 'rock-slow',
    name: 'Slow quarters',
    family: 'rock',
    blurb: 'Slower. Hats on the quarters so the vocal has the eighths. Kick on one and three.',
    styleId: 'classic-rock',
    drummerId: 'keltner',
    bpm: 82,
    seed: 5605,
    kick: ['x...', '....', 'x...', '....', 'x...', '....', 'x...', '.x..'],
    altKick: ['x...', '....', 'x...', '....', 'x...', '....', '..x.', '....'],
    hat: x8('X...'),
  }),
  loop({
    id: 'rock-drive',
    name: 'Drive',
    family: 'rock',
    blurb: 'Faster eighths. Bar one is one and three. Bar two adds the and of two.',
    styleId: 'classic-rock',
    drummerId: 'session',
    bpm: 128,
    seed: 5606,
    kick: ['x...', '....', 'x...', '....', 'x...', '..x.', 'x...', '...x'],
    altKick: ['x...', '....', 'x...', '..x.', 'x...', '..x.', 'x...', '...x'],
    hat: x8('X.x.'),
  }),
  loop({
    id: 'rock-offbeat',
    name: 'Offbeat kick',
    family: 'rock',
    blurb: 'Kick on one and the ands of two and four. Straight, not a shuffle.',
    styleId: 'classic-rock',
    drummerId: 'ringo',
    bpm: 116,
    seed: 5607,
    kick: ['x...', '..x.', '....', '..x.', 'x...', '..x.', '....', '..x.'],
    altKick: ['x...', '..x.', '....', '..x.', 'x...', '..x.', 'x...', '..x.'],
    hat: x8('X.x.'),
  }),
  loop({
    id: 'rock-verse',
    name: 'Verse space',
    family: 'rock',
    blurb: 'Kick only on beat one. Quarter hats. The snare keeps two and four.',
    styleId: 'classic-rock',
    drummerId: 'keltner',
    bpm: 86,
    seed: 5608,
    kick: ['x...', '....', '....', '....', 'x...', '....', '....', '..x.'],
    altKick: ['x...', '....', '....', '....', 'x...', '....', 'x...', '....'],
    hat: x8('X...'),
  }),
  loop({
    id: 'rock-walk',
    name: 'Walk',
    family: 'rock',
    blurb: 'Bar one is one and three. Bar two walks the kick through the ands.',
    styleId: 'classic-rock',
    drummerId: 'session',
    bpm: 112,
    seed: 5609,
    kick: ['x...', '....', 'x...', '....', 'x...', '..x.', 'x...', '..x.'],
    altKick: ['x...', '....', 'x...', '..x.', 'x...', '..x.', 'x...', '...x'],
    hat: x8('X.x.'),
  }),
  loop({
    id: 'rock-push',
    name: 'Pushing four',
    family: 'rock',
    blurb: 'One and three, and a kick on the last sixteenth of the bar to push the next downbeat.',
    styleId: 'classic-rock',
    drummerId: 'bonham',
    bpm: 120,
    seed: 5610,
    kick: ['x...', '....', 'x...', '...x', 'x...', '....', 'x...', '....'],
    altKick: ['x...', '..x.', 'x...', '...x', 'x...', '....', 'x...', '...x'],
    hat: x8('X.x.'),
  }),
  loop({
    id: 'rock-half',
    name: 'Half-time',
    family: 'rock',
    blurb: 'Snare on beat three. Eighth hats. Kick on one, then a push in bar two. The quiet rock verse.',
    styleId: 'classic-rock',
    drummerId: 'bonham',
    bpm: 74,
    seed: 5611,
    kick: ['x...', '....', '....', '....', 'x...', '..x.', '....', '....'],
    altKick: ['x...', '....', '....', '..x.', 'x...', '....', '....', '..x.'],
    hat: x8('X.x.'),
    snare: ['....', '....', 'x...', '....', '....', '....', 'x...', '....'],
  }),
  loop({
    id: 'rock-train',
    name: 'Train',
    family: 'rock',
    blurb: 'Kick plays eighths on beats one and three. Snare stays on two and four.',
    styleId: 'classic-rock',
    drummerId: 'session',
    bpm: 136,
    seed: 5612,
    kick: ['x.x.', '....', 'x.x.', '....', 'x.x.', '....', 'x.x.', '..x.'],
    altKick: ['x.x.', '....', 'x.x.', '....', 'x.x.', '..x.', 'x.x.', '....'],
    hat: x8('X.x.'),
  }),
  loop({
    id: 'rock-open',
    name: 'Open and',
    family: 'rock',
    blurb: 'Eighth hats, with the and of four opened once each bar.',
    styleId: 'classic-rock',
    drummerId: 'ringo',
    bpm: 110,
    seed: 5613,
    kick: ['x...', '..x.', 'x...', '....', 'x...', '..x.', 'x...', '.x..'],
    altKick: ['x...', '....', 'x...', '..x.', 'x...', '....', 'x...', '...x'],
    hat: ['X.x.', 'X.x.', 'X.x.', 'X...', 'X.x.', 'X.x.', 'X.x.', 'X...'],
    hatOpen: ['....', '....', '....', '..x.', '....', '....', '....', '..x.'],
  }),
  loop({
    id: 'rock-mid',
    name: 'Mid straight',
    family: 'rock',
    blurb: 'Kick on one, the e of two, and three. Straight eighth hats.',
    styleId: 'classic-rock',
    drummerId: 'session',
    bpm: 102,
    seed: 5614,
    kick: ['x...', '.x..', 'x...', '....', 'x...', '.x..', 'x...', '....'],
    altKick: ['x...', '.x..', 'x...', '....', 'x...', '.x..', 'x...', '..x.'],
    hat: x8('X.x.'),
  }),
  loop({
    id: 'rock-slow-wide',
    name: 'Slow wide',
    family: 'rock',
    blurb: 'The wide kick at a slower tempo, with hats on the quarters.',
    styleId: 'classic-rock',
    drummerId: 'bonham',
    bpm: 90,
    seed: 5615,
    kick: ['x...', '..x.', 'x...', '....', 'x...', '....', 'x...', '....'],
    altKick: ['x...', '..x.', 'x...', '....', 'x...', '..x.', '....', '...x'],
    hat: x8('X...'),
  }),
];

export function getCatalog(id: string): CatalogLoop | undefined {
  return CATALOG.find((loop) => loop.id === id);
}

export function patternsForStyle(styleId: string): { groove: GroovePattern[]; chorus: GroovePattern[]; sparse: GroovePattern[] } {
  const groove = CATALOG.filter((loop) => loop.styleId === styleId).map((loop) => loop.patterns[0]);
  const sparse: GroovePattern =
    styleId === 'disco'
      ? { kick: 'x...x...x...x...', snare: '....x.......x...', hat: 'x...x...x...x...', hatOpen: '..x...x...x...x.' }
      : styleId === 'hiphop' || styleId === 'nineties'
        ? { kick: 'x...............', snare: '....x.......x...', hat: 'X.x.X.x.X.x.X.x.' }
        : { kick: 'x...............', snare: '....x.......x...', hat: 'x.x.x.x.x.x.x.x.', ghost: '.3.....3.3.....3' };
  return {
    groove: groove.length ? groove : [sparse],
    chorus: groove.length ? groove : [sparse],
    sparse: [sparse],
  };
}

function hitsOn(pattern: string, index: number): boolean {
  const ch = pattern[index];
  return Boolean(ch && ch !== '.');
}

export function validateCatalog(): string[] {
  const errors: string[] = [];
  const seen = new Map<string, string>();
  const kicks = new Map<string, string>();
  for (const loop of CATALOG) {
    const main = loop.patterns[0];
    const kick = main.kick ?? '';
    const hat = main.hat ?? '';
    const open = main.hatOpen ?? '';
    const snare = main.snare ?? '';
    const ghost = main.ghost ?? '';
    for (const [name, raw] of Object.entries(main)) {
      if (raw && raw.length !== 32) errors.push(`${loop.id} ${name} is ${raw.length}`);
    }
    const fingerprint = [kick, hat, open, snare, ghost].join('|');
    const twin = seen.get(fingerprint);
    if (twin) errors.push(`${loop.id} is the same pattern as ${twin}`);
    seen.set(fingerprint, loop.id);
    const previous = kicks.get(kick);
    const share =
      previous &&
      previous !== loop.family &&
      !((previous === 'disco' && loop.family === 'nineties') || (previous === 'nineties' && loop.family === 'disco'));
    if (share) errors.push(`${loop.id} shares a kick with another family (${previous})`);
    kicks.set(kick, loop.family);

    if (loop.family === 'disco') {
      for (let bar = 0; bar < 2; bar++) {
        for (let beat = 0; beat < 4; beat++) {
          const index = bar * 16 + beat * 4;
          if (!hitsOn(kick, index)) errors.push(`${loop.id} missing kick on beat ${beat + 1} of bar ${bar + 1}`);
        }
        let opens = 0;
        for (let i = 0; i < 16; i++) if (hitsOn(open, bar * 16 + i)) opens += 1;
        if (opens < 2) errors.push(`${loop.id} has ${opens} open hats in bar ${bar + 1}`);
      }
      if (ghost) errors.push(`${loop.id} has ghosts`);
    }

    if (loop.family === 'bap' || loop.family === 'nineties') {
      if (loop.family === 'bap') {
        for (let bar = 0; bar < 2; bar++) {
          const quarters = [0, 1, 2, 3].filter((beat) => hitsOn(kick, bar * 16 + beat * 4)).length;
          if (quarters === 4) errors.push(`${loop.id} bar ${bar + 1} is four on the floor`);
        }
      }
      for (let i = 0; i < hat.length; i++) {
        if (hitsOn(hat, i) && i % 2 === 1) errors.push(`${loop.id} hat on a sixteenth at ${i}`);
      }
      let opens = 0;
      for (let i = 0; i < open.length; i++) if (hitsOn(open, i)) opens += 1;
      if (opens > 1) errors.push(`${loop.id} has ${opens} open hats`);
      if ([...ghost].some((ch) => ch !== '.')) errors.push(`${loop.id} has ghosts`);
    }

    if (loop.family === 'funk') {
      const ghostCount = [...ghost].filter((ch) => ch !== '.').length;
      if (ghostCount < 4) errors.push(`${loop.id} has ${ghostCount} ghosts`);
      const quarters = [0, 1, 2, 3].every((beat) => hitsOn(kick, beat * 4));
      if (quarters) errors.push(`${loop.id} bar 1 is four on the floor`);
      if (!hitsOn(snare, 4) || !hitsOn(snare, 12)) errors.push(`${loop.id} lost the backbeat`);
    }

    if (loop.family === 'rock') {
      const backbeat = hitsOn(snare, 4) && hitsOn(snare, 12) && hitsOn(snare, 20) && hitsOn(snare, 28);
      const half = hitsOn(snare, 8) && hitsOn(snare, 24) && !hitsOn(snare, 4) && !hitsOn(snare, 12);
      if (!backbeat && !half) errors.push(`${loop.id} has no rock backbeat`);
      for (let bar = 0; bar < 2; bar++) {
        const quarters = [0, 1, 2, 3].filter((beat) => hitsOn(kick, bar * 16 + beat * 4)).length;
        if (quarters === 4) errors.push(`${loop.id} bar ${bar + 1} is four on the floor`);
      }
      if ([...ghost].some((ch) => ch !== '.')) errors.push(`${loop.id} has a ghost bed`);
    }

    if (loop.family === 'soul') {
      let sixteenths = 0;
      for (let i = 0; i < hat.length; i++) if (hitsOn(hat, i) && i % 2 === 1) sixteenths += 1;
      if (sixteenths > 0) errors.push(`${loop.id} uses sixteenth hats`);
      const quarters = [0, 1, 2, 3].every((beat) => hitsOn(kick, beat * 4));
      if (quarters) errors.push(`${loop.id} bar 1 is four on the floor`);
    }
  }
  return errors;
}
