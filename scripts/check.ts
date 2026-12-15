import { resolveBrief } from '../lib/brief';
import { CATALOG, validateCatalog } from '../lib/catalog';
import { encodeWav, renderGrooves } from '../lib/audio';
import { generateLibrary, retimeLibrary } from '../lib/generate';
import { analyzeHum } from '../lib/hum';
import { grooveToMidi } from '../lib/midi';
import { validateStyles } from '../lib/styles';
import { libraryArchive } from '../lib/export';
import { DEFAULT_SECTIONS } from '../lib/brief';

const styleErrors = validateStyles();
if (styleErrors.length) {
  console.error(styleErrors.join('\n'));
  throw new Error(`Style grids failed: ${styleErrors.length}`);
}

const gadd = resolveBrief({
  prompt: "70s classic rock, mid tempo, played by Steve Gadd",
  styleId: null,
  drummerId: null,
  bpm: null,
  feel: 'auto',
  loopBars: 4,
  variations: 4,
  sections: DEFAULT_SECTIONS,
  seed: 7,
});

if (gadd.styleId !== 'classic-rock') throw new Error(`style ${gadd.styleId}`);
if (gadd.drummerId !== 'gadd') throw new Error(`drummer ${gadd.drummerId}`);
if (gadd.bpm !== 104) throw new Error(`bpm ${gadd.bpm}`);

const bonham = { ...gadd, drummerId: 'bonham', seed: 7 };
const gaddLib = generateLibrary(gadd);
const bonhamLib = generateLibrary(bonham);
const ghosts = (id: string) =>
  gaddLib.grooves
    .filter((groove) => groove.section === 'verse')
    .flatMap((groove) => groove.hits)
    .filter((hit) => hit.note === 38 && hit.velocity < 80).length;
const bonhamGhosts = bonhamLib.grooves
  .filter((groove) => groove.section === 'verse')
  .flatMap((groove) => groove.hits)
  .filter((hit) => hit.note === 38 && hit.velocity < 80).length;
if (ghosts('gadd') <= bonhamGhosts) {
  throw new Error(`Expected the ghosted pocket to ghost more than the heavy backbeat (${ghosts('gadd')} vs ${bonhamGhosts})`);
}

const blues = resolveBrief({
  prompt: 'Blues shuffle at 100 bpm',
  styleId: null,
  drummerId: null,
  bpm: null,
  feel: 'auto',
  loopBars: 4,
  variations: 2,
  sections: ['verse', 'chorus', 'fill'],
  seed: 3,
});
if (blues.styleId !== 'blues-shuffle' || blues.bpm !== 100) throw new Error(`blues parse ${blues.styleId} ${blues.bpm}`);

for (const library of [gaddLib, generateLibrary(blues)]) {
  if (!library.grooves.length) throw new Error('empty library');
  if (!library.form) throw new Error('missing form');
  for (const groove of library.grooves) {
    if (!groove.hits.length) throw new Error(`silent ${groove.name}`);
    for (const hit of groove.hits) {
      if (hit.tick < 0 || hit.velocity < 1 || hit.velocity > 127) throw new Error(`bad hit in ${groove.name}`);
    }
    const midi = grooveToMidi(groove);
    if (midi[0] !== 0x4d || midi[1] !== 0x54 || midi[2] !== 0x68 || midi[3] !== 0x64) throw new Error('bad midi header');
    const noteOns = countNoteOns(midi);
    if (noteOns < 1) throw new Error(`midi has no notes for ${groove.name}`);
  }
  const zip = libraryArchive(library);
  if (zip[0] !== 0x50 || zip[1] !== 0x4b) throw new Error('bad zip');
  const wav = encodeWav(renderGrooves([library.grooves[0]]));
  if (wav[0] !== 0x52 || wav[1] !== 0x49 || wav[2] !== 0x46 || wav[3] !== 0x46) throw new Error('bad wav');
}

const rate = 16000;
const samples = new Float32Array(rate * 2);
for (const at of [0.4, 0.9, 1.4]) {
  const start = Math.floor(at * rate);
  for (let i = 0; i < 800; i++) samples[start + i] = Math.sin(i * 0.4) * (1 - i / 800);
}
const hum = analyzeHum(samples, rate);
if (hum.onsets.length < 3) throw new Error(`expected onsets, got ${hum.onsets.length}`);

const tapped = generateLibrary(gadd, {
  tap: {
    bpm: 104,
    beatsPerBar: 4,
    bars: 1,
    hits: [
      { voice: 'kick', tick: 0 },
      { voice: 'snare', tick: 480 },
      { voice: 'kick', tick: 960 },
      { voice: 'snare', tick: 1440 },
      { voice: 'hat', tick: 240 },
    ],
  },
});
const verse = tapped.grooves.find((groove) => groove.section === 'verse' && groove.variation === 1);
if (!verse || !verse.hits.some((hit) => hit.note === 36)) throw new Error('tap did not become a kick');

const catalogErrors = validateCatalog();
if (catalogErrors.length) {
  console.error(catalogErrors.join('\n'));
  throw new Error(`Catalog failed: ${catalogErrors.length}`);
}
if (CATALOG.length < 40) throw new Error(`expected a real catalog, got ${CATALOG.length}`);

function verseOf(id: string) {
  const loop = CATALOG.find((item) => item.id === id);
  if (!loop) throw new Error(`missing ${id}`);
  const library = generateLibrary({
    ...resolveBrief({
      prompt: loop.blurb,
      styleId: loop.styleId,
      drummerId: loop.drummerId,
      bpm: loop.bpm,
      feel: 'auto',
      loopBars: 2,
      variations: 1,
      sections: ['verse'],
      seed: loop.seed,
    }),
    catalogId: loop.id,
  });
  const groove = library.grooves.find((item) => item.section === 'verse');
  if (!groove) throw new Error(`no verse for ${id}`);
  return groove.hits;
}

function near(hits: { note: number; tick: number }[], note: number, tick: number) {
  return hits.some((hit) => (hit.note === note || (note === 36 && hit.note === 35)) && Math.abs(hit.tick - tick) < 36);
}

const discoHits = verseOf('disco-offbeat');
for (const tick of [0, 480, 960, 1440, 1920, 2400, 2880, 3360]) {
  if (!near(discoHits, 36, tick)) throw new Error(`disco lost the quarter kick at ${tick}`);
}
const discoOpens = discoHits.filter((hit) => hit.note === 46).length;
if (discoOpens < 6) throw new Error(`disco open hats collapsed to ${discoOpens}`);
if (discoHits.some((hit) => hit.note === 38 && hit.velocity < 80)) throw new Error('disco grew ghost snares');

const bapHits = verseOf('bap-boom');
if (bapHits.some((hit) => hit.note === 46)) throw new Error('boom bap grew an open hat');
if (bapHits.some((hit) => hit.note === 38 && hit.velocity < 80)) throw new Error('boom bap grew ghost snares');
const bapQuarters = [0, 480, 960, 1440].filter((tick) => near(bapHits, 36, tick)).length;
if (bapQuarters >= 4) throw new Error('boom bap came out four on the floor');

const funkHits = verseOf('funk-ghost-bed');
const funkGhosts = funkHits.filter((hit) => hit.note === 38 && hit.velocity < 80).length;
if (funkGhosts < 4) throw new Error(`funk ghosts collapsed to ${funkGhosts}`);

const discoKick = discoHits
  .filter((hit) => hit.note === 35 || hit.note === 36)
  .map((hit) => Math.round(hit.tick / 80))
  .join(',');
const bapKick = bapHits
  .filter((hit) => hit.note === 35 || hit.note === 36)
  .map((hit) => Math.round(hit.tick / 80))
  .join(',');
if (discoKick === bapKick) throw new Error('disco and boom bap still share a kick');

const same = retimeLibrary(gaddLib, 4);
if (same !== gaddLib) throw new Error('4/4 should keep the written groove');
const five = retimeLibrary(gaddLib, 5);
const verse5 = five.grooves.find((groove) => groove.section === 'verse');
if (!verse5 || verse5.beatsPerBar !== 5) throw new Error('5/4 did not take');
const fiveBar = 5 * 480;
if (!verse5.hits.some((hit) => hit.note === 38 && hit.velocity >= 70 && hit.tick % fiveBar >= 4 * 480 && hit.tick % fiveBar < fiveBar)) {
  throw new Error('5/4 has no snare on beat 5');
}
const three = retimeLibrary(gaddLib, 3);
const verse3 = three.grooves.find((groove) => groove.section === 'verse');
if (!verse3 || verse3.beatsPerBar !== 3) throw new Error('3/4 did not take');
if (verse3.lengthTicks !== verse3.bars * 3 * 480) throw new Error(`3/4 bar is ${verse3.lengthTicks} ticks`);
if (!verse3.hits.some((hit) => hit.note === 38 && hit.velocity >= 70 && hit.tick % (3 * 480) >= 2 * 480)) {
  throw new Error('3/4 has no snare on beat 3');
}
const seven = retimeLibrary(gaddLib, 7);
if (!seven.grooves.every((groove) => groove.beatsPerBar === 7)) throw new Error('7/4 did not take');
const count = seven.grooves.find((groove) => groove.section === 'countin');
if (!count || count.hits.length !== 7) throw new Error(`7/4 count-in has ${count?.hits.length ?? 0} clicks`);

console.log(`ok ${gaddLib.grooves.length} gadd loops, ${ghosts('gadd')} verse ghosts, ${bonhamGhosts} bonham ghosts, hum onsets ${hum.onsets.length}, catalog ${CATALOG.length}`);

function countNoteOns(midi: Uint8Array): number {
  let count = 0;
  let index = 14;
  const trackLength = (midi[18] << 24) | (midi[19] << 16) | (midi[20] << 8) | midi[21];
  const end = Math.min(midi.length, 22 + trackLength);
  index = 22;
  while (index < end) {
    const delta = readVar(midi, index);
    index = delta.next;
    if (index >= end) break;
    const status = midi[index];
    if (status === 0xff) {
      const type = midi[index + 1];
      const len = readVar(midi, index + 2);
      index = len.next + len.value;
      if (type === 0x2f) break;
      continue;
    }
    if ((status & 0xf0) === 0x90 && midi[index + 2] > 0) count += 1;
    const size = (status & 0xf0) === 0xc0 || (status & 0xf0) === 0xd0 ? 2 : 3;
    index += size;
  }
  return count;
}

function readVar(data: Uint8Array, start: number): { value: number; next: number } {
  let value = 0;
  let index = start;
  while (index < data.length) {
    const byte = data[index];
    index += 1;
    value = (value << 7) | (byte & 0x7f);
    if ((byte & 0x80) === 0) break;
  }
  return { value, next: index };
}
