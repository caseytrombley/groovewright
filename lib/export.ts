import { grooveToMidi } from './midi';
import { getStyle } from './styles';
import type { Groove, Library, SectionId } from './types';
import { zipStore } from './zip';

const ORDER: SectionId[] = ['countin', 'intro', 'verse', 'prechorus', 'chorus', 'bridge', 'breakdown', 'fill', 'outro'];

const NAMES: Record<number, string> = {
  36: 'Kick',
  38: 'Snare',
  37: 'Side stick',
  42: 'Closed hat',
  44: 'Pedal hat',
  46: 'Open hat',
  51: 'Ride',
  53: 'Ride bell',
  49: 'Crash',
  50: 'High tom',
  47: 'Mid tom',
  45: 'Low tom',
  54: 'Tambourine',
  70: 'Shaker',
  56: 'Cowbell',
  39: 'Clap',
};

function safeName(value: string): string {
  return value.replace(/[^\w.\- ]+/g, '').replace(/\s+/g, ' ').trim() || 'groove';
}

function folder(section: SectionId): string {
  const index = ORDER.indexOf(section) + 1;
  const label = section === 'prechorus' ? 'Pre-Chorus' : section === 'countin' ? 'Count-in' : section[0].toUpperCase() + section.slice(1);
  return `${String(Math.max(index, 1)).padStart(2, '0')} ${label}`;
}

function grooveFileName(groove: Groove, used: Set<string>): string {
  const section = folder(groove.section);
  const variation = groove.variation > 1 ? ` ${groove.variation}` : '';
  let name = `${safeName(groove.name)}${variation}`;
  let path = `${section}/${name}.mid`;
  let extra = 2;
  while (used.has(path)) {
    path = `${section}/${name} ${extra}.mid`;
    extra += 1;
  }
  used.add(path);
  return path;
}

export function libraryArchive(library: Library): Uint8Array {
  const root = safeName(library.title);
  const used = new Set<string>();
  const files = library.grooves.map((groove) => ({
    path: `${root}/${grooveFileName({ ...groove, bpm: library.brief.bpm }, used)}`,
    data: grooveToMidi({ ...groove, bpm: library.brief.bpm }),
  }));
  if (library.form) {
    files.push({ path: `${root}/${safeName(library.form.name)}.mid`, data: grooveToMidi({ ...library.form, bpm: library.brief.bpm }) });
  }
  const style = getStyle(library.brief.styleId);
  const readme = [
    library.title,
    library.summary,
    '',
    library.brief.notes.join('\n'),
    '',
    'Drop any .mid file on a drum instrument track.',
    'The notes use the General MIDI drum map, channel 10, so EZ Drummer, Superior Drummer, Addictive Drums, Logic, and Ableton can play them.',
    '',
    ...Object.entries(NAMES).map(([note, name]) => `${note}  ${name}`),
    '',
    `Grid: ${style.stepsPerBar} steps per bar, ${library.brief.bpm} bpm.`,
    'These grooves are original. A drummer name or a song title only describes touch, tempo, and feel.',
  ].join('\n');
  files.push({ path: `${root}/Read me.txt`, data: new TextEncoder().encode(readme) });
  return zipStore(files);
}

export function grooveFile(groove: Groove): Uint8Array {
  return grooveToMidi(groove);
}

export function collectionArchive(groups: { folder: string; library: Library }[]): Uint8Array {
  const files: { path: string; data: Uint8Array }[] = [];
  for (const group of groups) {
    const folderName = safeName(group.folder);
    const song = safeName(group.library.title);
    const used = new Set<string>();
    const grooves = group.library.form ? [...group.library.grooves, group.library.form] : group.library.grooves;
    for (const groove of grooves) {
      const relative = grooveFileName({ ...groove, bpm: group.library.brief.bpm }, used);
      files.push({
        path: `${folderName}/${song}/${relative}`,
        data: grooveToMidi({ ...groove, bpm: group.library.brief.bpm }),
      });
    }
  }
  const readme = [
    'Groovewright grooves',
    '',
    'Each .mid file is one groove. The folder is the style, then the song, then the section.',
    'Drop a file on a drum instrument track. Notes use the General MIDI drum map on channel 10.',
    '',
    ...Object.entries(NAMES).map(([note, name]) => `${note}  ${name}`),
  ].join('\n');
  files.push({ path: 'Read me.txt', data: new TextEncoder().encode(readme) });
  return zipStore(files);
}
