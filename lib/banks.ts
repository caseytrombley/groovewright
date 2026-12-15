import { CATALOG, type LoopFamily } from './catalog';
import type { SectionId } from './types';

export type Bank = {
  id: string;
  name: string;
  prompt: string;
  blurb?: string;
  family?: LoopFamily;
  styleId: string;
  drummerId: string;
  bpm: number;
  seed: number;
  loopBars: 2 | 4 | 8;
  variations: number;
  sections: SectionId[];
  group: 'loop' | 'song';
  catalogId?: string;
  folder: string;
};

const LOOPS: SectionId[] = ['verse', 'fill'];
const SONG: SectionId[] = ['intro', 'verse', 'prechorus', 'chorus', 'bridge', 'fill', 'outro'];

export const FOLDERS: { id: string; label: string; note: string }[] = [
  { id: 'sung', label: 'Your beats', note: 'Takes you name and save from Play.' },
  { id: 'recent', label: 'Described', note: 'Beats created from a description.' },
  { id: 'funk', label: 'Funk breaks', note: 'Syncopated kicks, ghost snares, sixteenth hats.' },
  { id: 'soul', label: 'Soul breaks', note: 'More air. Kick on the and of two. Eighth-note hats.' },
  { id: 'bap', label: 'Boom bap', note: 'Swung eighths, snare on two and four, kick off the floor.' },
  { id: 'nineties', label: '90s rap', note: 'Dusty slow loops and heavier mid-tempo stomps. Hard snare, space to rap over.' },
  { id: 'disco', label: 'Disco', note: 'Straight time. Kick on every quarter. Open hat on the offbeats.' },
  { id: 'rock', label: 'Classic rock', note: 'Straight beats you can loop. Eighth-note hats, snare on two and four, slow through driving.' },
  { id: 'seventies', label: '70s rock', note: 'Full songs: intro, verses, pre-chorus, chorus, bridge, fills, outro.' },
  { id: 'heavy', label: 'Heavy rock', note: 'Big backbeat arrangements with verse variations.' },
  { id: 'blues', label: 'Blues', note: 'Shuffle songs. Intro through outro, four verse variations.' },
  { id: 'halftime', label: 'Half-time', note: 'Snare on three. Full arrangements at a few tempos.' },
  { id: 'bright', label: 'Bright soul', note: 'Straight backbeat songs with a pushed and-of-two kick.' },
  { id: 'reggae', label: 'Reggae', note: 'One-drop songs. Intro, verses, chorus, and fills.' },
  { id: 'pop', label: 'Pop', note: 'Clean backbeat songs, several tempos, verse variations.' },
  { id: 'ballad', label: 'Ballad', note: 'Slow songs with space in every section.' },
  { id: 'jazz', label: 'Jazz', note: 'Ride-cymbal songs from ballad tempo up to medium-up.' },
  { id: 'country', label: 'Country', note: 'Train-beat songs and a slower two-step.' },
  { id: 'afrobeat', label: 'Afrobeat', note: 'Bell, kick, and snare on their own timeline. Full songs.' },
  { id: 'indie', label: 'Indie rock', note: 'Loose straight songs with verse and chorus variations.' },
  { id: 'punk', label: 'Punk', note: 'Fast straight songs. Short parts, several tempos.' },
  { id: 'metal', label: 'Metal', note: 'Double-time kick under a dry backbeat. Full arrangements.' },
  { id: 'bossa', label: 'Bossa nova', note: 'Rim and hat songs at two tempos.' },
  { id: 'waltz', label: 'Waltz', note: 'Songs in three, with the snare on beat two.' },
];

function song(entry: {
  id: string;
  name: string;
  prompt: string;
  folder: string;
  styleId: string;
  drummerId: string;
  bpm: number;
  seed: number;
}): Bank {
  return {
    ...entry,
    blurb: entry.prompt,
    loopBars: 4,
    variations: 4,
    sections: SONG,
    group: 'song',
  };
}

const LOOP_BANKS: Bank[] = CATALOG.map((loop) => ({
  id: loop.id,
  name: loop.name,
  prompt: loop.blurb,
  blurb: loop.blurb,
  family: loop.family,
  folder: loop.family,
  styleId: loop.styleId,
  drummerId: loop.drummerId,
  bpm: loop.bpm,
  seed: loop.seed,
  loopBars: 2,
  variations: loop.patterns.length,
  sections: LOOPS,
  group: 'loop',
  catalogId: loop.id,
}));

export const BANKS: Bank[] = [
  ...LOOP_BANKS,
  song({ id: 'seventies', name: 'Mid tempo', prompt: 'Wide backbeat, room for a vocal', folder: 'seventies', styleId: 'classic-rock', drummerId: 'session', bpm: 104, seed: 704104 }),
  song({ id: 'seventies-gadd', name: 'Ghosted pocket', prompt: 'Late backbeat, ghosts between the snares', folder: 'seventies', styleId: 'classic-rock', drummerId: 'gadd', bpm: 100, seed: 704200 }),
  song({ id: 'seventies-ringo', name: 'Song first', prompt: 'Straight eights, the vocal stays in front', folder: 'seventies', styleId: 'classic-rock', drummerId: 'ringo', bpm: 112, seed: 704312 }),
  song({ id: 'seventies-slow', name: 'Slow burn', prompt: 'Slower 70s rock, long space in the verse', folder: 'seventies', styleId: 'classic-rock', drummerId: 'keltner', bpm: 88, seed: 704088 }),
  song({ id: 'heavy', name: 'Heavy', prompt: 'Space between the kicks, snare wide open', folder: 'heavy', styleId: 'classic-rock', drummerId: 'bonham', bpm: 98, seed: 709898 }),
  song({ id: 'heavy-live', name: 'Live room', prompt: 'Louder chorus, same wide backbeat', folder: 'heavy', styleId: 'classic-rock', drummerId: 'bonham', bpm: 112, seed: 709112 }),
  song({ id: 'heavy-grohl', name: 'Loud and simple', prompt: 'Dry snare, kick only where it counts', folder: 'heavy', styleId: 'classic-rock', drummerId: 'grohl', bpm: 126, seed: 709126 }),
  song({ id: 'blues', name: 'Medium shuffle', prompt: 'Triplet shuffle, ride on top', folder: 'blues', styleId: 'blues-shuffle', drummerId: 'watts', bpm: 100, seed: 100100 }),
  song({ id: 'blues-slow', name: 'Slow shuffle', prompt: 'Slow blues, plenty of air around the snare', folder: 'blues', styleId: 'blues-shuffle', drummerId: 'bonham', bpm: 76, seed: 100076 }),
  song({ id: 'blues-up', name: 'Uptempo shuffle', prompt: 'Faster shuffle, kick answering the snare', folder: 'blues', styleId: 'blues-shuffle', drummerId: 'watts', bpm: 128, seed: 100128 }),
  song({ id: 'blues-purdie', name: 'Shuffle pocket', prompt: 'A deeper shuffle with ghosted snares', folder: 'blues', styleId: 'blues-shuffle', drummerId: 'purdie', bpm: 108, seed: 100108 }),
  song({ id: 'halftime-purdie', name: 'Half-time shuffle', prompt: 'Snare on three, hats shuffling', folder: 'halftime', styleId: 'half-time-shuffle', drummerId: 'purdie', bpm: 86, seed: 860086 }),
  song({ id: 'halftime-porcaro', name: 'Half-time pocket', prompt: 'Snare on three, a little more kick', folder: 'halftime', styleId: 'half-time-shuffle', drummerId: 'porcaro', bpm: 96, seed: 860096 }),
  song({ id: 'halftime-slow', name: 'Slow half-time', prompt: 'Wide snare, kick barely moving', folder: 'halftime', styleId: 'half-time-shuffle', drummerId: 'bonham', bpm: 78, seed: 860078 }),
  song({ id: 'bright-song', name: 'Bright', prompt: 'Kick pushes the and of two', folder: 'bright', styleId: 'motown', drummerId: 'session', bpm: 112, seed: 112112 }),
  song({ id: 'bright-fast', name: 'Brighter', prompt: 'Faster straight backbeat', folder: 'bright', styleId: 'motown', drummerId: 'session', bpm: 124, seed: 112124 }),
  song({ id: 'bright-laid', name: 'Laid back', prompt: 'Same backbeat, more room in the verse', folder: 'bright', styleId: 'motown', drummerId: 'gadd', bpm: 98, seed: 112098 }),
  song({ id: 'reggae', name: 'One drop', prompt: 'The drop sits on beat three', folder: 'reggae', styleId: 'reggae', drummerId: 'session', bpm: 78, seed: 787878 }),
  song({ id: 'reggae-skank', name: 'Skank', prompt: 'A little faster, hats on the offbeats', folder: 'reggae', styleId: 'reggae', drummerId: 'session', bpm: 92, seed: 780092 }),
  song({ id: 'reggae-dub', name: 'Dub space', prompt: 'Slower one drop, long gaps', folder: 'reggae', styleId: 'reggae', drummerId: 'session', bpm: 68, seed: 780068 }),
  song({ id: 'pop-straight', name: 'Straight pop', prompt: 'Clean backbeat, hats out of the way', folder: 'pop', styleId: 'pop', drummerId: 'session', bpm: 110, seed: 110110 }),
  song({ id: 'pop-gadd', name: 'Linear pop', prompt: 'Ghosts carry the verse, chorus opens up', folder: 'pop', styleId: 'pop', drummerId: 'gadd', bpm: 100, seed: 110100 }),
  song({ id: 'pop-busy', name: 'Busy pop', prompt: 'More kick under the chorus', folder: 'pop', styleId: 'pop', drummerId: 'beauford', bpm: 118, seed: 110118 }),
  song({ id: 'pop-push', name: 'Offbeat push', prompt: 'Hats and kick lean ahead of the snare', folder: 'pop', styleId: 'pop', drummerId: 'copeland', bpm: 128, seed: 110128 }),
  song({ id: 'ballad', name: 'Slow ballad', prompt: 'Cross-stick space, kick only on the lyric', folder: 'ballad', styleId: 'ballad', drummerId: 'keltner', bpm: 72, seed: 727272 }),
  song({ id: 'ballad-mid', name: 'Mid ballad', prompt: 'A little more motion, still quiet', folder: 'ballad', styleId: 'ballad', drummerId: 'session', bpm: 84, seed: 720084 }),
  song({ id: 'ballad-ghost', name: 'Ghost ballad', prompt: 'Soft ghosts under a slow backbeat', folder: 'ballad', styleId: 'ballad', drummerId: 'gadd', bpm: 68, seed: 720068 }),
  song({ id: 'jazz', name: 'Medium ride', prompt: 'Spang-lang ride, light kick', folder: 'jazz', styleId: 'jazz', drummerId: 'williams', bpm: 132, seed: 132132 }),
  song({ id: 'jazz-easy', name: 'Easy ride', prompt: 'Slower ride, more room to comp', folder: 'jazz', styleId: 'jazz', drummerId: 'williams', bpm: 108, seed: 132108 }),
  song({ id: 'jazz-up', name: 'Up ride', prompt: 'Brighter ride, busier snare comping', folder: 'jazz', styleId: 'jazz', drummerId: 'williams', bpm: 156, seed: 132156 }),
  song({ id: 'country-train', name: 'Train', prompt: 'The snare keeps the train moving', folder: 'country', styleId: 'country', drummerId: 'session', bpm: 118, seed: 118118 }),
  song({ id: 'country-easy', name: 'Easy train', prompt: 'Slower train beat, kick on the floor', folder: 'country', styleId: 'country', drummerId: 'session', bpm: 96, seed: 118096 }),
  song({ id: 'country-fast', name: 'Fast train', prompt: 'Uptempo train, snare on the sixteenths', folder: 'country', styleId: 'country', drummerId: 'session', bpm: 138, seed: 118138 }),
  song({ id: 'afro-medium', name: 'Medium afro', prompt: 'Bell pattern against a syncopated kick', folder: 'afrobeat', styleId: 'afrobeat', drummerId: 'session', bpm: 108, seed: 108108 }),
  song({ id: 'afro-slow', name: 'Slow afro', prompt: 'Same timelines, more space', folder: 'afrobeat', styleId: 'afrobeat', drummerId: 'session', bpm: 96, seed: 108096 }),
  song({ id: 'afro-fast', name: 'Fast afro', prompt: 'The bell stays, the kick talks more', folder: 'afrobeat', styleId: 'afrobeat', drummerId: 'zigaboo', bpm: 120, seed: 108120 }),
  song({ id: 'indie-loose', name: 'Loose', prompt: 'Straight beat, kick leans back', folder: 'indie', styleId: 'indie', drummerId: 'session', bpm: 124, seed: 124124 }),
  song({ id: 'indie-slow', name: 'Slow indie', prompt: 'More room, same loose backbeat', folder: 'indie', styleId: 'indie', drummerId: 'session', bpm: 104, seed: 124104 }),
  song({ id: 'indie-drive', name: 'Driving', prompt: 'Straighter and a little faster', folder: 'indie', styleId: 'indie', drummerId: 'grohl', bpm: 138, seed: 124138 }),
  song({ id: 'punk-fast', name: 'Fast', prompt: 'Eights wide open, no decoration', folder: 'punk', styleId: 'punk', drummerId: 'grohl', bpm: 168, seed: 168168 }),
  song({ id: 'punk-mid', name: 'Mid punk', prompt: 'Still straight, a notch slower', folder: 'punk', styleId: 'punk', drummerId: 'smith', bpm: 148, seed: 168148 }),
  song({ id: 'punk-live', name: 'Live', prompt: 'Faster chorus, same snare', folder: 'punk', styleId: 'punk', drummerId: 'grohl', bpm: 184, seed: 168184 }),
  song({ id: 'metal-dry', name: 'Dry', prompt: 'Double-time kick, snare on two and four', folder: 'metal', styleId: 'metal', drummerId: 'peart', bpm: 140, seed: 140140 }),
  song({ id: 'metal-mid', name: 'Mid metal', prompt: 'A little more air in the verse', folder: 'metal', styleId: 'metal', drummerId: 'peart', bpm: 120, seed: 140120 }),
  song({ id: 'metal-fast', name: 'Fast metal', prompt: 'The kick stays on the sixteenths', folder: 'metal', styleId: 'metal', drummerId: 'grohl', bpm: 168, seed: 140168 }),
  song({ id: 'bossa-nova', name: 'Bossa', prompt: 'Rim pattern, quiet kick', folder: 'bossa', styleId: 'bossa', drummerId: 'session', bpm: 136, seed: 136136 }),
  song({ id: 'bossa-slow', name: 'Slow bossa', prompt: 'Same rim, slower hats', folder: 'bossa', styleId: 'bossa', drummerId: 'session', bpm: 112, seed: 136112 }),
  song({ id: 'waltz-three', name: 'In three', prompt: 'Snare on beat two', folder: 'waltz', styleId: 'waltz', drummerId: 'baker', bpm: 96, seed: 960096 }),
  song({ id: 'waltz-slow', name: 'Slow three', prompt: 'A slower waltz, more space on beat three', folder: 'waltz', styleId: 'waltz', drummerId: 'baker', bpm: 80, seed: 960080 }),
  song({ id: 'seventies-drive', name: 'Driving', prompt: 'Straighter kick, the chorus opens the hats', folder: 'seventies', styleId: 'classic-rock', drummerId: 'copeland', bpm: 126, seed: 704126 }),
  song({ id: 'seventies-half', name: 'Half-time rock', prompt: 'Snare on three, the verse stays wide', folder: 'seventies', styleId: 'classic-rock', drummerId: 'bonham', bpm: 92, seed: 704092 }),
  song({ id: 'heavy-slow', name: 'Slow heavy', prompt: 'A slower wide backbeat, crash on the chorus', folder: 'heavy', styleId: 'classic-rock', drummerId: 'bonham', bpm: 84, seed: 709084 }),
  song({ id: 'heavy-push', name: 'Pushed heavy', prompt: 'The kick leans ahead of the snare', folder: 'heavy', styleId: 'classic-rock', drummerId: 'copeland', bpm: 118, seed: 709118 }),
  song({ id: 'blues-mid', name: 'Mid shuffle', prompt: 'A medium shuffle with room in the verse', folder: 'blues', styleId: 'blues-shuffle', drummerId: 'keltner', bpm: 92, seed: 100092 }),
  song({ id: 'halftime-up', name: 'Brighter half-time', prompt: 'Snare still on three, a little more motion', folder: 'halftime', styleId: 'half-time-shuffle', drummerId: 'gadd', bpm: 108, seed: 860108 }),
  song({ id: 'bright-push', name: 'Pushed soul', prompt: 'The and of two stays, the chorus fills in', folder: 'bright', styleId: 'motown', drummerId: 'purdie', bpm: 118, seed: 112118 }),
  song({ id: 'reggae-fast', name: 'Faster one drop', prompt: 'The drop stays on three at a brighter tempo', folder: 'reggae', styleId: 'reggae', drummerId: 'session', bpm: 108, seed: 780108 }),
  song({ id: 'pop-slow', name: 'Slow pop', prompt: 'A quieter verse, the chorus keeps the backbeat', folder: 'pop', styleId: 'pop', drummerId: 'keltner', bpm: 88, seed: 110088 }),
  song({ id: 'ballad-wide', name: 'Wide ballad', prompt: 'Long space, cross-stick until the chorus', folder: 'ballad', styleId: 'ballad', drummerId: 'keltner', bpm: 64, seed: 720064 }),
  song({ id: 'jazz-bright', name: 'Bright ride', prompt: 'Medium-up ride, light comping on the snare', folder: 'jazz', styleId: 'jazz', drummerId: 'williams', bpm: 144, seed: 132144 }),
  song({ id: 'country-two', name: 'Two-step', prompt: 'Kick and snare trade, a slower two-step', folder: 'country', styleId: 'country', drummerId: 'session', bpm: 108, seed: 118108 }),
  song({ id: 'afro-laid', name: 'Laid afro', prompt: 'The bell pattern stays, the kick sits back', folder: 'afrobeat', styleId: 'afrobeat', drummerId: 'session', bpm: 100, seed: 108100 }),
  song({ id: 'indie-half', name: 'Half-time indie', prompt: 'Snare on three, the kick stays loose', folder: 'indie', styleId: 'indie', drummerId: 'session', bpm: 96, seed: 124096 }),
  song({ id: 'punk-steady', name: 'Steady', prompt: 'Straight eights at a singable tempo', folder: 'punk', styleId: 'punk', drummerId: 'smith', bpm: 132, seed: 168132 }),
  song({ id: 'metal-half', name: 'Half-time metal', prompt: 'Wide snare, the kick still doubles', folder: 'metal', styleId: 'metal', drummerId: 'peart', bpm: 96, seed: 140096 }),
  song({ id: 'bossa-bright', name: 'Bright bossa', prompt: 'The rim pattern a little faster', folder: 'bossa', styleId: 'bossa', drummerId: 'session', bpm: 148, seed: 136148 }),
  song({ id: 'waltz-bright', name: 'Bright three', prompt: 'A faster waltz, snare still on two', folder: 'waltz', styleId: 'waltz', drummerId: 'baker', bpm: 120, seed: 960120 }),
];
