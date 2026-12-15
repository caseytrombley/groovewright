import { patternsForStyle } from './catalog';
import type { VoiceName } from './types';

export type Pattern = Partial<Record<VoiceName, string>>;
export type PatternKind = 'groove' | 'chorus' | 'sparse';

export type Style = {
  id: string;
  name: string;
  blurb: string;
  defaultBpm: number;
  beatsPerBar: number;
  stepsPerBar: number;
  swing: number;
  chorusRide: boolean;
  lockGroove?: boolean;
  preserveOpens?: boolean;
  spareGhosts?: boolean;
  shuffleCousin?: string;
  straightCousin?: string;
  patterns: Record<PatternKind, Pattern[]>;
};

export const STYLES: Style[] = [
  {
    id: 'classic-rock',
    name: '70s classic rock',
    blurb: 'Straight eights, a wide backbeat, and room for the vocal.',
    defaultBpm: 104,
    beatsPerBar: 4,
    stepsPerBar: 16,
    swing: 0.54,
    chorusRide: true,
    shuffleCousin: 'blues-shuffle',
    patterns: {
      groove: [
        { kick: 'x...x.......x...', snare: '....x.......x...', hat: 'x.x.x.x.x.x.x.x.' },
        { kick: 'x...x..x....x...', snare: '....x.......x...', hat: 'x.x.x.x.x.x.x.x.', hatOpen: '..............x.' },
      ],
      chorus: [
        { kick: 'x...x...x...x...', snare: '....x.......x...', hat: 'x.x.x.x.x.x.x.x.', crash: 'x...............' },
        { kick: 'x...x..x.x..x...', snare: '....x.......x...', ride: 'x.x.x.x.x.x.x.x.', crash: 'x...............' },
      ],
      sparse: [{ kick: 'x.......x.......', snare: '....x.......x...', hat: 'x...x...x...x...' }],
    },
  },
  {
    id: 'blues-shuffle',
    name: 'Blues shuffle',
    blurb: 'Triplet shuffle, ride on top, kick answering the snare.',
    defaultBpm: 100,
    beatsPerBar: 4,
    stepsPerBar: 12,
    swing: 0.5,
    chorusRide: true,
    straightCousin: 'classic-rock',
    patterns: {
      groove: [
        { kick: 'x.....x.....', snare: '...x.....x..', ride: 'x.x.x.x.x.x.' },
        { kick: 'x..x..x.....', snare: '...x.....x..', hat: 'x.x.x.x.x.x.' },
      ],
      chorus: [
        { kick: 'x.....x..x..', snare: '...x.....x..', ride: 'x.x.x.x.x.x.', crash: 'x...........' },
      ],
      sparse: [{ kick: 'x.....x.....', snare: '...x.....x..', ride: 'x.....x.....' }],
    },
  },
  {
    id: 'half-time-shuffle',
    name: 'Half-time shuffle',
    blurb: 'Snare on three, hats shuffling, kick talking underneath.',
    defaultBpm: 92,
    beatsPerBar: 4,
    stepsPerBar: 12,
    swing: 0.5,
    chorusRide: true,
    straightCousin: 'hiphop',
    patterns: {
      groove: [
        { kick: 'x........x..', snare: '......x.....', hat: 'x.x.x.x.x.x.' },
        { kick: 'x..x.....x..', snare: '......x.....', ride: 'x.x.x.x.x.x.' },
      ],
      chorus: [{ kick: 'x..x..x..x..', snare: '......x.....', ride: 'x.x.x.x.x.x.', crash: 'x...........' }],
      sparse: [{ kick: 'x...........', snare: '......x.....', hat: 'x...x...x...' }],
    },
  },
  {
    id: 'funk',
    name: 'Funk break',
    blurb: 'Syncopated kick, ghost snares, sixteenth hats.',
    defaultBpm: 100,
    beatsPerBar: 4,
    stepsPerBar: 16,
    swing: 0.52,
    chorusRide: false,
    lockGroove: true,
    spareGhosts: true,
    shuffleCousin: 'half-time-shuffle',
    patterns: patternsForStyle('funk'),
  },
  {
    id: 'soul',
    name: 'Soul break',
    blurb: 'Kick on the and of two, eighth-note hats, room between the backbeats.',
    defaultBpm: 96,
    beatsPerBar: 4,
    stepsPerBar: 16,
    swing: 0.54,
    chorusRide: false,
    lockGroove: true,
    spareGhosts: true,
    shuffleCousin: 'half-time-shuffle',
    patterns: patternsForStyle('soul'),
  },
  {
    id: 'motown',
    name: 'Bright soul',
    blurb: 'A brighter backbeat. The kick pushes the and of two and the hats stay on the eighths.',
    defaultBpm: 112,
    beatsPerBar: 4,
    stepsPerBar: 16,
    swing: 0.5,
    chorusRide: false,
    lockGroove: true,
    spareGhosts: true,
    patterns: patternsForStyle('motown'),
  },
  {
    id: 'disco',
    name: 'Disco',
    blurb: 'Four on the floor. Open hat on the offbeats. Straight time.',
    defaultBpm: 118,
    beatsPerBar: 4,
    stepsPerBar: 16,
    swing: 0.5,
    chorusRide: false,
    lockGroove: true,
    preserveOpens: true,
    spareGhosts: true,
    patterns: patternsForStyle('disco'),
  },
  {
    id: 'reggae',
    name: 'Reggae',
    blurb: 'The drop sits on beat three. Hats live on the offbeats.',
    defaultBpm: 78,
    beatsPerBar: 4,
    stepsPerBar: 16,
    swing: 0.52,
    chorusRide: false,
    patterns: {
      groove: [
        { kick: '........x.......', snare: '........x.......', hat: '..x...x...x...x.' },
        { kick: 'x...............', snare: '........x.......', hat: '..x...x...x...x.', sidestick: '........x.......' },
      ],
      chorus: [{ kick: '........x.......', snare: '........x.......', hat: '..x...x...x...x.', crash: 'x...............' }],
      sparse: [{ kick: '........x.......', hat: '..x.......x.....' }],
    },
  },
  {
    id: 'hiphop',
    name: 'Boom bap',
    blurb: 'Swung eighth hats, snare on two and four, a dry kick with space in it.',
    defaultBpm: 91,
    beatsPerBar: 4,
    stepsPerBar: 16,
    swing: 0.62,
    chorusRide: false,
    lockGroove: true,
    spareGhosts: true,
    shuffleCousin: 'half-time-shuffle',
    patterns: patternsForStyle('hiphop'),
  },
  {
    id: 'nineties',
    name: '90s rap',
    blurb: 'Dusty slow loops and heavier mid-tempo stomps. Hard backbeat, room in the kick.',
    defaultBpm: 92,
    beatsPerBar: 4,
    stepsPerBar: 16,
    swing: 0.5,
    chorusRide: false,
    lockGroove: true,
    spareGhosts: true,
    patterns: patternsForStyle('nineties'),
  },
  {
    id: 'pop',
    name: 'Pop',
    blurb: 'Clean backbeat, kick outlining the hook, hats out of the way.',
    defaultBpm: 110,
    beatsPerBar: 4,
    stepsPerBar: 16,
    swing: 0.5,
    chorusRide: false,
    shuffleCousin: 'blues-shuffle',
    patterns: {
      groove: [{ kick: 'x.....x.x...x...', snare: '....x.......x...', hat: 'x.x.x.x.x.x.x.x.' }],
      chorus: [{ kick: 'x...x...x.x.x...', snare: '....x.......x...', hat: 'x.x.x.x.x.x.x.x.', crash: 'x...............' }],
      sparse: [{ kick: 'x...........x...', sidestick: '....x.......x...', hat: 'x...x...x...x...' }],
    },
  },
  {
    id: 'ballad',
    name: 'Ballad',
    blurb: 'Cross-stick, long space, kick only where the lyric lands.',
    defaultBpm: 72,
    beatsPerBar: 4,
    stepsPerBar: 16,
    swing: 0.52,
    chorusRide: true,
    patterns: {
      groove: [{ kick: 'x...........x...', sidestick: '....x.......x...', hat: 'x...x...x...x...' }],
      chorus: [{ kick: 'x.....x.....x...', snare: '....x.......x...', ride: 'x...x...x...x...', crash: 'x...............' }],
      sparse: [{ kick: 'x...............', sidestick: '....x...........', hat: 'x.......x.......' }],
    },
  },
  {
    id: 'jazz',
    name: 'Jazz ride',
    blurb: 'Spang-lang ride, feathered kick, snare comping in the gaps.',
    defaultBpm: 132,
    beatsPerBar: 4,
    stepsPerBar: 12,
    swing: 0.5,
    chorusRide: true,
    straightCousin: 'pop',
    patterns: {
      groove: [
        { ride: 'x..x..x.xx..', kick: '3.....3.....', ghost: '..2..2...2..' },
        { ride: 'x..x..x.xx..', kick: '3..3..3.....', snare: '......4.....' },
      ],
      chorus: [{ ride: 'x.xx.xx.xx.x', kick: '4.....4..4..', snare: '...5.....5..', crash: 'x...........' }],
      sparse: [{ ride: 'x..x..x.....', kick: '2...........', ghost: '......2.....' }],
    },
  },
  {
    id: 'bossa',
    name: 'Bossa nova',
    blurb: 'Rim pattern against a quiet kick, hats barely there.',
    defaultBpm: 136,
    beatsPerBar: 4,
    stepsPerBar: 16,
    swing: 0.5,
    chorusRide: false,
    patterns: {
      groove: [{ kick: 'x.....x.....x...', sidestick: 'x..x..x...x.x...', hat: 'x.x.x.x.x.x.x.x.' }],
      chorus: [{ kick: 'x.....x.....x...', sidestick: 'x..x..x...x.x...', ride: 'x.x.x.x.x.x.x.x.' }],
      sparse: [{ kick: 'x...........x...', sidestick: 'x..x..x...x.x...' }],
    },
  },
  {
    id: 'country',
    name: 'Country train',
    blurb: 'The snare keeps the train moving. Kick marks the floor.',
    defaultBpm: 118,
    beatsPerBar: 4,
    stepsPerBar: 16,
    swing: 0.5,
    chorusRide: false,
    shuffleCousin: 'blues-shuffle',
    patterns: {
      groove: [{ kick: 'x...x...x...x...', snare: '6.6.9.6.6.6.9.6.', hat: 'xxxxxxxxxxxxxxxx' }],
      chorus: [{ kick: 'x...x...x...x...', snare: '8.8.9.8.8.8.9.8.', hat: 'xxxxxxxxxxxxxxxx', crash: 'x...............' }],
      sparse: [{ kick: 'x.......x.......', snare: '....x.......x...', hat: 'x.x.x.x.x.x.x.x.' }],
    },
  },
  {
    id: 'punk',
    name: 'Punk',
    blurb: 'Fast eights, snare wide open, no decoration.',
    defaultBpm: 168,
    beatsPerBar: 4,
    stepsPerBar: 16,
    swing: 0.5,
    chorusRide: false,
    patterns: {
      groove: [{ kick: 'x.....x.x.....x.', snare: '....x.......x...', hat: 'x.x.x.x.x.x.x.x.' }],
      chorus: [{ kick: 'x.x.x.x.x.x.x.x.', snare: '....x.......x...', hat: 'x.x.x.x.x.x.x.x.', crash: 'x...............' }],
      sparse: [{ kick: 'x.......x.......', snare: '....x.......x...', hat: 'x.x.x.x.x.x.x.x.' }],
    },
  },
  {
    id: 'metal',
    name: 'Metal',
    blurb: 'Double-time kick under a dry backbeat.',
    defaultBpm: 140,
    beatsPerBar: 4,
    stepsPerBar: 16,
    swing: 0.5,
    chorusRide: true,
    patterns: {
      groove: [
        { kick: 'x.x.x.x.x.x.x.x.', snare: '....x.......x...', ride: 'xxxxxxxxxxxxxxxx' },
        { kick: 'xxxx....xxxx....', snare: '....x.......x...', hat: 'xxxxxxxxxxxxxxxx' },
      ],
      chorus: [{ kick: 'xxxxxxxxxxxxxxxx', snare: '....x.......x...', ride: 'xxxxxxxxxxxxxxxx', crash: 'x...............' }],
      sparse: [{ kick: 'x...x...x...x...', snare: '....x.......x...', ride: 'x...x...x...x...' }],
    },
  },
  {
    id: 'afrobeat',
    name: 'Afrobeat',
    blurb: 'Bell, kick, and snare each keep their own timeline.',
    defaultBpm: 108,
    beatsPerBar: 4,
    stepsPerBar: 16,
    swing: 0.5,
    chorusRide: false,
    patterns: {
      groove: [
        { cowbell: 'x..x..x...x.x...', kick: 'x.....x...x.....', snare: '....x..x....x..x', hat: 'x.x.x.x.x.x.x.x.' },
      ],
      chorus: [
        { cowbell: 'x..x..x...x.x...', kick: 'x..x..x...x.x...', snare: '....x..x....x..x', hat: 'xxxxxxxxxxxxxxxx', crash: 'x...............' },
      ],
      sparse: [{ cowbell: 'x..x..x...x.x...', kick: 'x...........x...', hat: 'x...x...x...x...' }],
    },
  },
  {
    id: 'indie',
    name: 'Indie rock',
    blurb: 'A loose straight beat with a kick that leans back.',
    defaultBpm: 124,
    beatsPerBar: 4,
    stepsPerBar: 16,
    swing: 0.56,
    chorusRide: true,
    shuffleCousin: 'blues-shuffle',
    patterns: {
      groove: [{ kick: 'x.......x..x....', snare: '....x.......x...', hat: 'x.x.x.x.x.x.x.x.' }],
      chorus: [{ kick: 'x...x...x...x...', snare: '....x.......x...', ride: 'x.x.x.x.x.x.x.x.', crash: 'x...............' }],
      sparse: [{ kick: 'x...............', snare: '....x.......x...', hat: 'x...x...x...x...' }],
    },
  },
  {
    id: 'waltz',
    name: 'Waltz',
    blurb: 'Three, with the snare brushing beat two.',
    defaultBpm: 96,
    beatsPerBar: 3,
    stepsPerBar: 6,
    swing: 0.5,
    chorusRide: true,
    patterns: {
      groove: [{ kick: 'x.....', snare: '..x...', hat: 'x.x.x.' }],
      chorus: [{ kick: 'x..x..', snare: '..x.x.', ride: 'x.x.x.', crash: 'x.....' }],
      sparse: [{ kick: 'x.....', sidestick: '..x...', hat: 'x...x.' }],
    },
  },
];

export const STYLE_KEYWORDS: { id: string; re: RegExp }[] = [
  { id: 'half-time-shuffle', re: /half[-\s]?time shuffle|halftime shuffle/i },
  { id: 'blues-shuffle', re: /blues|shuffle|swung blues/i },
  { id: 'afrobeat', re: /afrobeat|afro-beat|fela/i },
  { id: 'bossa', re: /bossa|samba|latin jazz/i },
  { id: 'reggae', re: /reggae|one drop|ska|rocksteady|dub/i },
  { id: 'disco', re: /disco|four on the floor|4 on the floor/i },
  { id: 'motown', re: /motown|tamla/i },
  { id: 'funk', re: /funk/i },
  { id: 'soul', re: /soul|r\s*&\s*b|rnb|neo-soul|neosoul/i },
  { id: 'nineties', re: /90s rap|nineties|old[-\s]?school rap|dusty rap|wu-?tang|cypress/i },
  { id: 'hiphop', re: /hip[-\s]?hop|boom bap|boom-bap|rap beat/i },
  { id: 'jazz', re: /jazz|bebop|swing ride|ride cymbal/i },
  { id: 'metal', re: /metal|djent|thrash/i },
  { id: 'punk', re: /punk|hardcore/i },
  { id: 'country', re: /country|train beat|two step|two-step|outlaw/i },
  { id: 'waltz', re: /waltz|3\/4|in three/i },
  { id: 'ballad', re: /ballad/i },
  { id: 'indie', re: /indie|garage rock|post[-\s]?punk/i },
  { id: 'pop', re: /\bpop\b/i },
  { id: 'classic-rock', re: /classic rock|70'?s|seventies|60'?s|sixties|\brock\b/i },
];

export function getStyle(id: string): Style {
  return STYLES.find((style) => style.id === id) ?? STYLES[0];
}

export function validateStyles(): string[] {
  const errors: string[] = [];
  for (const style of STYLES) {
    for (const kind of ['groove', 'chorus', 'sparse'] as const) {
      style.patterns[kind].forEach((pattern, index) => {
        for (const [voice, raw] of Object.entries(pattern)) {
          if (!raw) continue;
          const length = raw.replace(/\s/g, '').length;
          if (length % style.stepsPerBar !== 0) {
            errors.push(`${style.id} ${kind}[${index}] ${voice} is ${length}, steps ${style.stepsPerBar}`);
          }
        }
      });
    }
  }
  return errors;
}
