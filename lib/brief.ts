import { DRUMMER_KEYWORDS, getDrummer } from './drummers';
import type { Brief, Feel, SectionId } from './types';
import { getStyle, STYLE_KEYWORDS } from './styles';

const SONGS: { re: RegExp; styleId: string; drummerId?: string; bpm?: number; note: string }[] = [
  { re: /rosanna/i, styleId: 'half-time-shuffle', drummerId: 'porcaro', bpm: 86, note: 'Read as a half-time shuffle pocket. The part is original, not the record.' },
  { re: /fool in the rain/i, styleId: 'half-time-shuffle', drummerId: 'bonham', bpm: 100, note: 'Read as a half-time shuffle. The part is original, not the record.' },
  { re: /superstition/i, styleId: 'funk', bpm: 100, note: 'Read as straight funk sixteenths around 100. The part is original, not the record.' },
  { re: /billie jean/i, styleId: 'pop', bpm: 117, note: 'Read as a straight pop pocket at 117. The part is original, not the record.' },
  { re: /come together/i, styleId: 'classic-rock', drummerId: 'ringo', bpm: 80, note: 'Read as a slow, sparse rock feel. The part is original, not the record.' },
  { re: /back in black/i, styleId: 'classic-rock', bpm: 94, note: 'Read as mid-slow rock at 94. The part is original, not the record.' },
  { re: /teen spirit/i, styleId: 'punk', drummerId: 'grohl', bpm: 117, note: 'Read as a loud, simple rock beat at 117. The part is original, not the record.' },
  { re: /50 ways|fifty ways/i, styleId: 'pop', drummerId: 'gadd', bpm: 100, note: 'Read as a linear pop pocket with room for a rim click. The part is original, not the record.' },
  { re: /le freak|good times/i, styleId: 'disco', bpm: 114, note: 'Read as disco at a comfortable dance tempo. The part is original, not the record.' },
  { re: /stir it up|one drop/i, styleId: 'reggae', bpm: 76, note: 'Read as a one-drop reggae feel. The part is original, not the record.' },
  { re: /girl from ipanema|ipanema/i, styleId: 'bossa', bpm: 132, note: 'Read as bossa nova. The part is original, not the record.' },
  { re: /\bso what\b/i, styleId: 'jazz', drummerId: 'williams', bpm: 138, note: 'Read as a medium jazz ride. The part is original, not the record.' },
  { re: /when the levee/i, styleId: 'blues-shuffle', drummerId: 'bonham', bpm: 76, note: 'Read as a slow blues shuffle. The part is original, not the record.' },
];

const TEMPO_WORDS: { re: RegExp; bpm: number; label: string }[] = [
  { re: /ballad|dirge/i, bpm: 72, label: 'ballad' },
  { re: /mid[-\s]?tempo|medium tempo|\bmedium\b|\bmid\b/i, bpm: 104, label: 'mid tempo' },
  { re: /up[-\s]?tempo/i, bpm: 128, label: 'uptempo' },
  { re: /double[-\s]?time/i, bpm: 152, label: 'double time' },
  { re: /\bfast\b/i, bpm: 144, label: 'fast' },
  { re: /\bslow\b/i, bpm: 82, label: 'slow' },
];

export const ALL_SECTIONS: { id: SectionId; label: string }[] = [
  { id: 'countin', label: 'Count-in' },
  { id: 'intro', label: 'Intro' },
  { id: 'verse', label: 'Verse' },
  { id: 'prechorus', label: 'Pre-chorus' },
  { id: 'chorus', label: 'Chorus' },
  { id: 'bridge', label: 'Bridge' },
  { id: 'breakdown', label: 'Breakdown' },
  { id: 'fill', label: 'Fills' },
  { id: 'outro', label: 'Outro' },
];

export const DEFAULT_SECTIONS: SectionId[] = ['countin', 'intro', 'verse', 'prechorus', 'chorus', 'bridge', 'fill', 'outro'];

export function resolveBrief(input: {
  prompt: string;
  styleId: string | null;
  drummerId: string | null;
  bpm: number | null;
  feel: Feel;
  loopBars: 2 | 4 | 8;
  variations: number;
  sections: SectionId[];
  seed: number;
}): Brief {
  const notes: string[] = [];
  const prompt = input.prompt.trim();
  let styleId = 'classic-rock';
  let drummerId = 'session';
  let bpm: number | null = null;

  for (const song of SONGS) {
    if (song.re.test(prompt)) {
      styleId = song.styleId;
      if (song.drummerId) drummerId = song.drummerId;
      if (song.bpm) bpm = song.bpm;
      notes.push(song.note);
      break;
    }
  }

  for (const match of STYLE_KEYWORDS) {
    if (match.re.test(prompt)) {
      styleId = match.id;
      break;
    }
  }
  for (const match of DRUMMER_KEYWORDS) {
    if (match.re.test(prompt)) {
      drummerId = match.id;
      break;
    }
  }

  const bpmMatch = prompt.match(/(\d{2,3})\s*bpm/i);
  if (bpmMatch) bpm = Number(bpmMatch[1]);
  else {
    for (const tempo of TEMPO_WORDS) {
      if (tempo.re.test(prompt)) {
        bpm = tempo.bpm;
        notes.push(`Tempo word “${tempo.label}” set the click to ${tempo.bpm}.`);
        break;
      }
    }
  }

  if (input.styleId) styleId = input.styleId;
  if (input.drummerId) drummerId = input.drummerId;
  if (input.bpm) bpm = input.bpm;

  let style = getStyle(styleId);
  let feel = input.feel;
  if (feel === 'auto') {
    feel = /shuffle|swung|swing/i.test(prompt) && style.stepsPerBar / style.beatsPerBar === 4 ? 'shuffle' : 'auto';
    if (/straight/i.test(prompt)) feel = 'straight';
  }
  if (feel === 'shuffle' && style.shuffleCousin) {
    style = getStyle(style.shuffleCousin);
    styleId = style.id;
    notes.push(`Shuffle feel moved the kit into ${style.name}.`);
  } else if (feel === 'straight' && style.straightCousin) {
    style = getStyle(style.straightCousin);
    styleId = style.id;
    notes.push(`Straight feel moved the kit into ${style.name}.`);
  }

  const resolvedBpm = clampBpm(bpm ?? style.defaultBpm);
  const drummer = getDrummer(drummerId);
  notes.unshift(`${style.name} at ${resolvedBpm} bpm. ${drummer.name} feel. The parts are original.`);

  return {
    prompt,
    styleId,
    drummerId,
    bpm: resolvedBpm,
    feel,
    loopBars: input.loopBars,
    variations: Math.max(1, Math.min(6, input.variations)),
    sections: (input.sections.length ? input.sections : DEFAULT_SECTIONS)
      .slice()
      .sort((a, b) => ALL_SECTIONS.findIndex((section) => section.id === a) - ALL_SECTIONS.findIndex((section) => section.id === b)),
    seed: input.seed,
    notes,
  };
}

function clampBpm(bpm: number): number {
  if (!Number.isFinite(bpm)) return 104;
  return Math.max(50, Math.min(220, Math.round(bpm)));
}
