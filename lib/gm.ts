export type DrumGroup = 'cymbal' | 'hat' | 'snare' | 'tom' | 'kick' | 'perc';

export type GmDrum = {
  note: number;
  label: string;
  group: DrumGroup;
};

/** General MIDI percussion. The drum kit sits first; hand percussion follows. */
export const GM_DRUMS: GmDrum[] = [
  { note: 59, label: 'Ride 2', group: 'cymbal' },
  { note: 58, label: 'Vibra', group: 'perc' },
  { note: 57, label: 'Crash 2', group: 'cymbal' },
  { note: 56, label: 'Cowbell', group: 'perc' },
  { note: 55, label: 'Splash', group: 'cymbal' },
  { note: 54, label: 'Tamb', group: 'perc' },
  { note: 53, label: 'Bell', group: 'cymbal' },
  { note: 52, label: 'China', group: 'cymbal' },
  { note: 51, label: 'Ride', group: 'cymbal' },
  { note: 50, label: 'Tom 1', group: 'tom' },
  { note: 49, label: 'Crash', group: 'cymbal' },
  { note: 48, label: 'Tom 2', group: 'tom' },
  { note: 47, label: 'Tom 3', group: 'tom' },
  { note: 46, label: 'Hat O', group: 'hat' },
  { note: 45, label: 'Tom 4', group: 'tom' },
  { note: 44, label: 'Hat P', group: 'hat' },
  { note: 43, label: 'Tom 5', group: 'tom' },
  { note: 42, label: 'Hat', group: 'hat' },
  { note: 41, label: 'Tom 6', group: 'tom' },
  { note: 40, label: 'Snare 2', group: 'snare' },
  { note: 39, label: 'Clap', group: 'snare' },
  { note: 38, label: 'Snare', group: 'snare' },
  { note: 37, label: 'Stick', group: 'snare' },
  { note: 36, label: 'Kick', group: 'kick' },
  { note: 35, label: 'Kick 2', group: 'kick' },
  { note: 81, label: 'Tri O', group: 'perc' },
  { note: 80, label: 'Tri', group: 'perc' },
  { note: 79, label: 'Cuica', group: 'perc' },
  { note: 78, label: 'Cuica M', group: 'perc' },
  { note: 77, label: 'Wood L', group: 'perc' },
  { note: 76, label: 'Wood', group: 'perc' },
  { note: 75, label: 'Clave', group: 'perc' },
  { note: 74, label: 'Guiro', group: 'perc' },
  { note: 73, label: 'Guiro S', group: 'perc' },
  { note: 72, label: 'Whistle', group: 'perc' },
  { note: 71, label: 'Whist S', group: 'perc' },
  { note: 70, label: 'Shaker', group: 'perc' },
  { note: 69, label: 'Cabasa', group: 'perc' },
  { note: 68, label: 'Agogo L', group: 'perc' },
  { note: 67, label: 'Agogo', group: 'perc' },
  { note: 66, label: 'Timb L', group: 'perc' },
  { note: 65, label: 'Timb', group: 'perc' },
  { note: 64, label: 'Conga L', group: 'perc' },
  { note: 63, label: 'Conga', group: 'perc' },
  { note: 62, label: 'Conga M', group: 'perc' },
  { note: 61, label: 'Bongo L', group: 'perc' },
  { note: 60, label: 'Bongo', group: 'perc' },
];
