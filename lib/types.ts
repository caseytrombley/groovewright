export const NOTE = {
  kick: 36,
  snare: 38,
  sidestick: 37,
  ghost: 38,
  hat: 42,
  hatOpen: 46,
  hatPedal: 44,
  ride: 51,
  bell: 53,
  crash: 49,
  tomH: 50,
  tomM: 47,
  tomL: 45,
  tamb: 54,
  shaker: 70,
  cowbell: 56,
  clap: 39,
} as const;

export type VoiceName = keyof typeof NOTE;

export type Hit = {
  tick: number;
  note: number;
  velocity: number;
};

export type SectionId =
  | 'countin'
  | 'intro'
  | 'verse'
  | 'prechorus'
  | 'chorus'
  | 'bridge'
  | 'breakdown'
  | 'outro'
  | 'fill';

export type Groove = {
  id: string;
  name: string;
  section: SectionId;
  variation: number;
  bars: number;
  beatsPerBar: number;
  bpm: number;
  lengthTicks: number;
  hits: Hit[];
  blurb: string;
  role: 'loop' | 'form';
};

export type Feel = 'auto' | 'straight' | 'shuffle';

export type Brief = {
  prompt: string;
  styleId: string;
  drummerId: string;
  bpm: number;
  feel: Feel;
  loopBars: 2 | 4 | 8;
  variations: number;
  sections: SectionId[];
  seed: number;
  notes: string[];
  catalogId?: string;
};

export type TapVoice = 'kick' | 'snare' | 'hat' | 'ride';

export type TapPerformance = {
  bpm: number;
  beatsPerBar: number;
  bars: number;
  hits: { voice: TapVoice; tick: number; velocity?: number; note?: number }[];
};

export type HumMode = 'tune' | 'beat';

export type Pocket = { kick: number; snare: number; hat: number; humanize: number; nudge: number };

export const EVEN_POCKET: Pocket = { kick: 50, snare: 50, hat: 50, humanize: 0, nudge: 0 };

export type HumVoice = 'kick' | 'snare' | 'hat';

export type HumEvent = {
  time: number;
  voice: HumVoice;
  velocity: number;
  open?: boolean;
};

export type HumAnalysis = {
  durationSec: number;
  detectedBpm: number | null;
  onsets: number[];
  noteOnsets: number[];
  contour: number[];
  pitchedNotes: number;
  events: HumEvent[];
};

export type SungPhrase = {
  id: string;
  name: string;
  mode: HumMode;
  bpm: number;
  beatsPerBar: number;
  bars: 2 | 4 | 8;
  hits: { voice: TapVoice; tick: number; velocity: number; note?: number }[];
  analysis: HumAnalysis;
};

export type Library = {
  id: string;
  createdAt: number;
  title: string;
  summary: string;
  brief: Brief;
  grooves: Groove[];
  form: Groove | null;
  source: string;
  folder?: string;
};
