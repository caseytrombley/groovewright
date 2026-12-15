import { Platform } from 'react-native';
import { voiceSample } from './kit';
import { hitLayers, kitLoaded, loadDrumKit, unloadDrumKit, type HitLayer } from './soundfont';
import type { Groove } from './types';

type Scheduled = { source: AudioBufferSourceNode; gain: GainNode; when: number };
type PatternRun = {
  groove: Groove;
  bpm: number;
  loopTicks: number;
  ticksPerStep: number;
  totalSteps: number;
  stopped: boolean;
  loopStart: number;
  nextLoop: number;
  nextHit: number;
  timer: ReturnType<typeof setTimeout> | null;
  raf: number;
  onStep: (step: number) => void;
  lastStep: number;
  paused: boolean;
  pausedInto: number;
  quantize: number;
  swing: number;
  muted: Set<number>;
  solo: Set<number>;
};

export type KitShape = { tone: number; punch: number; room: number };

export const DEFAULT_KIT_SHAPE: KitShape = { tone: 78, punch: 52, room: 26 };

let context: AudioContext | null = null;
let master: GainNode | null = null;
let toneFilter: BiquadFilterNode | null = null;
let punchComp: DynamicsCompressorNode | null = null;
let roomSend: GainNode | null = null;
let kitShapeState: KitShape = { ...DEFAULT_KIT_SHAPE };
let nativeTimer: ReturnType<typeof setInterval> | null = null;
let nativePlayerStop: (() => void) | null = null;
let nativePlayer: { pause: () => void; play: () => void } | null = null;
let scheduled: Scheduled[] = [];
let buffers = new Map<number, AudioBuffer>();
let active: PatternRun | null = null;
let kitPromise: Promise<void> | null = null;
let loadedKit: KitId | null = null;

export const KITS = [
  { id: 'standard', label: 'Standard' },
  { id: 'room', label: 'Room' },
  { id: 'jazz', label: 'Jazz' },
  { id: 'pearl', label: 'Pearl' },
  { id: 'zeppelin', label: 'Zep' },
] as const;

export type KitId = (typeof KITS)[number]['id'];

const KIT_MODULES: Record<KitId, number> = {
  standard: require('../assets/kit/general-user-standard.sf2'),
  room: require('../assets/kit/general-user-room.sf2'),
  jazz: require('../assets/kit/general-user-jazz.sf2'),
  pearl: require('../assets/kit/avl-black-pearl.sf2'),
  zeppelin: require('../assets/kit/avl-red-zeppelin.sf2'),
};

let currentKit: KitId = 'standard';

export function currentKitId(): KitId {
  return currentKit;
}
let playEpoch = 0;
let feelState = { quantize: 100, swing: 0 };
let mixState = { muted: [] as number[], solo: [] as number[] };

type LiveVoice = { source: AudioBufferSourceNode; gain: GainNode; when: number; note: number; exclusive: number };
let liveVoices: LiveVoice[] = [];

const OPEN_HAT = 46;
const CLOSED_HATS = new Set([42, 44]);

function applyKitShape(): void {
  if (!toneFilter || !punchComp || !roomSend) return;
  const tone = Math.max(0, Math.min(100, kitShapeState.tone));
  const hz = tone >= 98 ? 20000 : 1400 * Math.pow(16000 / 1400, tone / 100);
  toneFilter.frequency.value = hz;
  toneFilter.Q.value = 0.5;
  const punch = Math.max(0, Math.min(100, kitShapeState.punch)) / 100;
  punchComp.threshold.value = -6 - 22 * punch;
  punchComp.knee.value = 16;
  punchComp.ratio.value = 1.4 + 4.2 * punch;
  punchComp.attack.value = 0.014 - 0.012 * punch;
  punchComp.release.value = 0.2;
  roomSend.gain.value = (Math.max(0, Math.min(100, kitShapeState.room)) / 100) * 0.42;
}

function roomImpulse(ctx: AudioContext): AudioBuffer {
  const length = Math.floor(ctx.sampleRate * 0.55);
  const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
  for (let channel = 0; channel < 2; channel++) {
    const data = buffer.getChannelData(channel);
    for (let index = 0; index < length; index++) {
      const decay = Math.pow(1 - index / length, 2.6);
      data[index] = (Math.random() * 2 - 1) * decay * (channel === 0 ? 0.55 : 0.42);
    }
  }
  return buffer;
}

export function currentKitShape(): KitShape {
  return { ...kitShapeState };
}

export function setKitShape(next: Partial<KitShape>): void {
  kitShapeState = {
    tone: next.tone ?? kitShapeState.tone,
    punch: next.punch ?? kitShapeState.punch,
    room: next.room ?? kitShapeState.room,
  };
  applyKitShape();
}

export function audioTime(): number | null {
  const ctx = audioContext();
  if (!ctx || ctx.state !== 'running') return null;
  return ctx.currentTime;
}

export function resumeAudio(): Promise<void> {
  const ctx = audioContext();
  if (!ctx || ctx.state !== 'suspended') return Promise.resolve();
  return ctx.resume().then(() => undefined);
}

function audioContext(): AudioContext | null {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return null;
  const Ctx = window.AudioContext ?? (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!context) {
    context = new Ctx();
    master = context.createGain();
    master.gain.value = 0.9;
    toneFilter = context.createBiquadFilter();
    toneFilter.type = 'lowpass';
    punchComp = context.createDynamicsCompressor();
    roomSend = context.createGain();
    const room = context.createConvolver();
    room.buffer = roomImpulse(context);
    master.connect(toneFilter);
    toneFilter.connect(punchComp);
    toneFilter.connect(roomSend);
    roomSend.connect(room);
    room.connect(punchComp);
    punchComp.connect(context.destination);
    applyKitShape();
  }
  return context;
}

export function ensureKit(): Promise<void> {
  return selectKit(currentKit);
}

export function selectKit(id: KitId): Promise<void> {
  currentKit = id;
  const run = (kitPromise ?? Promise.resolve()).then(async () => {
    if (loadedKit === id && kitLoaded()) return;
    stopPattern();
    unloadDrumKit();
    buffers.clear();
    loadedKit = null;
    await loadBundledKit(id);
    if (currentKit === id) loadedKit = id;
  });
  kitPromise = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

async function loadBundledKit(id: KitId): Promise<void> {
  const { Asset } = await import('expo-asset');
  const asset = Asset.fromModule(KIT_MODULES[id]);
  await asset.downloadAsync();
  const response = await fetch(asset.localUri || asset.uri);
  if (!response.ok) throw new Error('The drum kit could not be loaded.');
  loadDrumKit(await response.arrayBuffer());
}

function sampleBuffer(layer: HitLayer): AudioBuffer | null {
  const ctx = audioContext();
  if (!ctx) return null;
  const cached = buffers.get(layer.sample);
  if (cached) return cached;
  const buffer = ctx.createBuffer(1, layer.pcm.length, layer.rate);
  buffer.getChannelData(0).set(layer.pcm);
  buffers.set(layer.sample, buffer);
  return buffer;
}

function choke(note: number, exclusive: number, time: number): void {
  for (const voice of liveVoices) {
    const sameGroup = exclusive > 0 && voice.exclusive === exclusive;
    const hat = CLOSED_HATS.has(note) && voice.note === OPEN_HAT;
    if (!(sameGroup || hat) || voice.when > time + 0.001) continue;
    voice.gain.gain.cancelScheduledValues(time);
    voice.gain.gain.setTargetAtTime(0, time, 0.01);
    try {
      voice.source.stop(time + 0.05);
    } catch {
      // already stopped
    }
  }
}

export function playNote(note: number, velocity = 108, when?: number): void {
  const ctx = audioContext();
  if (!ctx || !master) {
    void playNoteNative(note, velocity);
    return;
  }
  if (!kitLoaded()) {
    const epoch = playEpoch;
    void ensureKit().then(() => {
      if (epoch !== playEpoch) return;
      playNote(note, velocity, when);
    });
    return;
  }
  void ctx.resume();
  const layers = hitLayers(note, velocity);
  if (!layers.length) {
    playSynth(note, velocity, when);
    return;
  }
  const time = when ?? ctx.currentTime;
  for (const layer of layers) choke(note, layer.exclusive, time);
  for (const layer of layers) {
    const buffer = sampleBuffer(layer);
    if (!buffer) continue;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.setValueAtTime(layer.playback, time);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(layer.gain, time);
    let node: AudioNode = source;
    if (layer.filter > 0) {
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(Math.max(200, Math.min(18000, layer.filter)), time);
      filter.Q.value = 0.7;
      source.connect(filter);
      node = filter;
    }
    if (ctx.createStereoPanner) {
      const panner = ctx.createStereoPanner();
      panner.pan.setValueAtTime(layer.pan, time);
      node.connect(panner);
      panner.connect(gain);
    } else {
      node.connect(gain);
    }
    gain.connect(master);
    source.start(time);
    if (time > ctx.currentTime + 0.015) scheduled.push({ source, gain, when: time });
    const voice = { source, gain, when: time, note, exclusive: layer.exclusive };
    liveVoices.push(voice);
    source.onended = () => {
      liveVoices = liveVoices.filter((item) => item.source !== source);
      scheduled = scheduled.filter((item) => item.source !== source);
    };
  }
}

function playSynth(note: number, velocity: number, when?: number): void {
  const ctx = audioContext();
  if (!ctx || !master) return;
  const sample = voiceSample(note);
  let buffer = buffers.get(-note);
  if (!buffer) {
    buffer = ctx.createBuffer(1, sample.length, 44100);
    buffer.getChannelData(0).set(sample);
    buffers.set(-note, buffer);
  }
  const time = when ?? ctx.currentTime;
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(Math.pow(Math.max(0.05, velocity / 127), 1.2) * 0.4, time);
  source.connect(gain);
  gain.connect(master);
  source.start(time);
}

async function playNoteNative(note: number, velocity: number): Promise<void> {
  if (Platform.OS === 'web') return;
  await ensureKit();
  const { encodeWav } = await import('./audio');
  const { mixHit } = await import('./soundfont');
  const { createAudioPlayer, setAudioModeAsync } = await import('expo-audio');
  const { File, Paths } = await import('expo-file-system');
  const mix = new Float32Array(44100 * 2);
  mixHit(mix, 0, note, velocity, 44100);
  const file = new File(Paths.cache, `kit-${note}-${velocity}.wav`);
  file.create({ overwrite: true });
  file.write(encodeWav(mix));
  await setAudioModeAsync({ playsInSilentMode: true });
  const player = createAudioPlayer(file.uri);
  player.play();
}

function loopSeconds(bpm: number, loopTicks: number): number {
  return (loopTicks / 480) * (60 / bpm);
}

function orderedHits(run: PatternRun) {
  const sorted = run.groove.hits
    .filter((hit) => hit.tick >= 0 && hit.tick < run.loopTicks)
    .filter((hit) => (run.solo.size === 0 || run.solo.has(hit.note)) && !run.muted.has(hit.note))
    .sort((a, b) => a.tick - b.tick || a.note - b.note);
  const kept: Groove['hits'] = [];
  for (const hit of sorted) {
    const prev = kept[kept.length - 1];
    if (prev && prev.note === hit.note && hit.tick - prev.tick < 40) {
      if (hit.velocity > prev.velocity) kept[kept.length - 1] = hit;
      continue;
    }
    kept.push(hit);
  }
  return kept;
}

export function feltTick(tick: number, ticksPerStep: number, quantize: number, swing: number): number {
  const step = ticksPerStep > 0 ? ticksPerStep : 120;
  const nearest = Math.round(tick / step) * step;
  const amount = Math.max(0, Math.min(100, quantize)) / 100;
  let next = tick * (1 - amount) + nearest * amount;
  if (Math.round(next / step) % 2 === 1) next += step * 0.5 * (Math.max(0, Math.min(100, swing)) / 100);
  return Math.max(0, next);
}

function reschedule(run: PatternRun): void {
  const ctx = audioContext();
  if (!ctx || run.stopped || run.paused) return;
  const now = ctx.currentTime;
  for (const item of scheduled) {
    if (item.when > now + 0.02) silence(item.source, item.gain);
  }
  scheduled = scheduled.filter((item) => item.when <= now + 0.02);
  const loopSec = loopSeconds(run.bpm, run.loopTicks);
  const into = loopSec > 0 ? ((now - run.loopStart) % loopSec + loopSec) % loopSec : 0;
  const tick = loopSec > 0 ? (into / loopSec) * run.loopTicks : 0;
  run.nextLoop = now - into;
  const events = orderedHits(run);
  const index = events.findIndex((hit) => feltTick(hit.tick, run.ticksPerStep, run.quantize, run.swing) >= tick - 1);
  if (index < 0) {
    run.nextHit = 0;
    run.nextLoop += loopSec;
  } else {
    run.nextHit = index;
  }
}

export function setPatternFeel(quantize: number, swing: number): void {
  feelState = {
    quantize: Math.max(0, Math.min(100, quantize)),
    swing: Math.max(0, Math.min(100, swing)),
  };
  if (!active || active.stopped) return;
  active.quantize = feelState.quantize;
  active.swing = feelState.swing;
  reschedule(active);
}

export function setPatternMix(muted: number[], solo: number[]): void {
  mixState = { muted: [...muted], solo: [...solo] };
  if (!active || active.stopped) return;
  active.muted = new Set(muted);
  active.solo = new Set(solo);
  for (const voice of [...liveVoices]) {
    const hidden = (active.solo.size > 0 && !active.solo.has(voice.note)) || active.muted.has(voice.note);
    if (hidden) silence(voice.source, voice.gain);
  }
  reschedule(active);
}

function silence(source: AudioBufferSourceNode, gain: GainNode): void {
  const now = audioContext()?.currentTime ?? 0;
  try {
    gain.gain.cancelScheduledValues(now);
    gain.gain.setValueAtTime(0, now);
  } catch {
    // already disconnected
  }
  try {
    source.stop(now);
  } catch {
    try {
      source.stop();
    } catch {
      // already stopped
    }
  }
  try {
    source.disconnect();
  } catch {
    // already disconnected
  }
}

function scheduleAhead(run: PatternRun): void {
  const ctx = audioContext();
  if (!ctx || run.stopped || run.paused) return;
  const horizon = ctx.currentTime + 0.16;
  const events = orderedHits(run);
  if (!events.length) return;
  const loopSec = loopSeconds(run.bpm, run.loopTicks);
  let guard = 0;
  while (guard++ < 64 && !run.stopped) {
    const hit = events[run.nextHit];
    if (!hit) {
      run.nextHit = 0;
      run.nextLoop += loopSec;
      continue;
    }
    const felt = Math.min(run.loopTicks - 1, feltTick(hit.tick, run.ticksPerStep, run.quantize, run.swing));
    const when = run.nextLoop + (felt / run.loopTicks) * loopSec;
    if (when >= horizon) break;
    if (when >= ctx.currentTime - 0.03) playNote(hit.note, hit.velocity, when);
    run.nextHit += 1;
    if (run.nextHit >= events.length) {
      run.nextHit = 0;
      run.nextLoop += loopSec;
    }
  }
}

function watch(run: PatternRun): void {
  const ctx = audioContext();
  if (!ctx || run.stopped || run.paused) return;
  const loopSec = loopSeconds(run.bpm, run.loopTicks);
  const elapsed = ctx.currentTime - run.loopStart;
  if (elapsed < 0 || loopSec <= 0) {
    run.raf = requestAnimationFrame(() => watch(run));
    return;
  }
  const into = elapsed % loopSec;
  const step = Math.min(run.totalSteps - 1, Math.floor((into / loopSec) * run.totalSteps));
  if (step !== run.lastStep) {
    run.lastStep = step;
    run.onStep(step);
  }
  run.raf = requestAnimationFrame(() => watch(run));
}

export function updatePatternHits(hits: Groove['hits']): void {
  if (!active || active.stopped || active.paused) return;
  active.groove = { ...active.groove, hits };
  const ctx = audioContext();
  if (!ctx) return;
  const loopSec = loopSeconds(active.bpm, active.loopTicks);
  if (loopSec <= 0) return;
  const into = ((ctx.currentTime - active.loopStart) % loopSec + loopSec) % loopSec;
  const tick = (into / loopSec) * active.loopTicks;
  const events = orderedHits(active);
  const index = events.findIndex((hit) => hit.tick >= tick - 1);
  if (index < 0) {
    active.nextHit = 0;
    const loops = Math.floor((ctx.currentTime - active.loopStart) / loopSec) + 1;
    active.nextLoop = active.loopStart + loops * loopSec;
    return;
  }
  active.nextHit = index;
}

export function stopPattern(): void {
  playEpoch += 1;
  if (active) {
    active.stopped = true;
    if (active.timer) clearTimeout(active.timer);
    cancelAnimationFrame(active.raf);
    active = null;
  }
  if (nativeTimer) {
    clearInterval(nativeTimer);
    nativeTimer = null;
  }
  nativePlayerStop?.();
  nativePlayerStop = null;
  nativePlayer = null;
  for (const item of scheduled) silence(item.source, item.gain);
  for (const voice of liveVoices) silence(voice.source, voice.gain);
  scheduled = [];
  liveVoices = [];
}

function quietScheduled(): void {
  for (const item of scheduled) silence(item.source, item.gain);
  for (const voice of liveVoices) silence(voice.source, voice.gain);
  scheduled = [];
  liveVoices = [];
}

function arm(run: PatternRun): void {
  const pump = () => {
    if (run.stopped || run.paused || active !== run) return;
    scheduleAhead(run);
    run.timer = setTimeout(pump, 25);
  };
  pump();
  watch(run);
}

function pauseRun(run: PatternRun): void {
  const ctx = audioContext();
  if (!ctx || run.paused || run.stopped) return;
  const loopSec = loopSeconds(run.bpm, run.loopTicks);
  const elapsed = ctx.currentTime - run.loopStart;
  run.pausedInto = loopSec > 0 ? ((elapsed % loopSec) + loopSec) % loopSec : 0;
  run.paused = true;
  if (run.timer) clearTimeout(run.timer);
  run.timer = null;
  cancelAnimationFrame(run.raf);
  quietScheduled();
}

function resumeRun(run: PatternRun): void {
  const ctx = audioContext();
  if (!ctx || !run.paused || run.stopped) return;
  run.paused = false;
  const loopSec = loopSeconds(run.bpm, run.loopTicks);
  const into = run.pausedInto;
  const now = ctx.currentTime + 0.04;
  run.loopStart = now - into;
  const events = orderedHits(run);
  const tick = loopSec > 0 ? (into / loopSec) * run.loopTicks : 0;
  const index = events.findIndex((hit) => hit.tick >= tick - 1);
  if (index < 0) {
    run.nextHit = 0;
    run.nextLoop = run.loopStart + loopSec;
  } else {
    run.nextHit = index;
    run.nextLoop = run.loopStart;
  }
  arm(run);
}

export type PatternPlayer = {
  setTempo: (bpm: number) => void;
  pause: () => void;
  resume: () => void;
  stop: () => void;
};

export function heardGroove<T extends Groove>(groove: T, stepsPerBar: number): T {
  const { ticksPerStep, loopTicks } = patternSteps(groove, stepsPerBar);
  return {
    ...groove,
    hits: groove.hits.map((hit) => ({
      ...hit,
      tick: Math.max(0, Math.min(loopTicks - 1, Math.round(feltTick(hit.tick, ticksPerStep, feelState.quantize, feelState.swing)))),
    })),
  };
}

export function patternSteps(groove: Groove, stepsPerBar: number): { totalSteps: number; ticksPerStep: number; loopTicks: number } {
  const ticksPerStep = (groove.beatsPerBar * 480) / stepsPerBar;
  const base = Math.max(1, groove.bars) * stepsPerBar;
  const extra = groove.hits.some((hit) => hit.tick >= base * ticksPerStep - 1) ? Math.max(1, Math.round(480 / ticksPerStep)) : 0;
  const totalSteps = base + extra;
  return { totalSteps, ticksPerStep, loopTicks: totalSteps * ticksPerStep };
}

export function playPattern(groove: Groove, bpm: number, stepsPerBar: number, onStep: (step: number) => void): PatternPlayer {
  stopPattern();
  const { totalSteps, ticksPerStep, loopTicks } = patternSteps(groove, stepsPerBar);
  const ctx = audioContext();
  if (!ctx) {
    void playPatternNative(groove, bpm, totalSteps, onStep);
    return {
      setTempo: (next) => {
        void playPatternNative(groove, next, totalSteps, onStep);
      },
      pause: () => nativePlayer?.pause(),
      resume: () => nativePlayer?.play(),
      stop: () => stopPattern(),
    };
  }
  void ctx.resume();
  const run: PatternRun = {
    groove,
    bpm,
    loopTicks,
    ticksPerStep,
    totalSteps,
    stopped: false,
    loopStart: ctx.currentTime + 0.05,
    nextLoop: ctx.currentTime + 0.05,
    nextHit: 0,
    timer: null,
    raf: 0,
    onStep,
    lastStep: -1,
    paused: false,
    pausedInto: 0,
    quantize: feelState.quantize,
    swing: feelState.swing,
    muted: new Set(mixState.muted),
    solo: new Set(mixState.solo),
  };
  active = run;
  void ensureKit()
    .catch(() => undefined)
    .then(() => {
      if (run.stopped || run.paused || active !== run) return;
      run.loopStart = ctx.currentTime + 0.05;
      run.nextLoop = run.loopStart;
      arm(run);
    });
  return {
    setTempo: (next) => {
      if (run.stopped || !ctx) return;
      const bpm = Math.max(50, Math.min(220, next));
      if (run.paused) {
        run.bpm = bpm;
        return;
      }
      const now = ctx.currentTime;
      for (const item of scheduled) {
        if (item.when > now + 0.02) silence(item.source, item.gain);
      }
      scheduled = scheduled.filter((item) => item.when <= now + 0.02);
      const oldLoop = loopSeconds(run.bpm, run.loopTicks);
      const into = ((now - run.loopStart) % oldLoop + oldLoop) % oldLoop;
      const fraction = oldLoop > 0 ? into / oldLoop : 0;
      run.bpm = bpm;
      const newLoop = loopSeconds(run.bpm, run.loopTicks);
      run.loopStart = now - fraction * newLoop;
      run.nextLoop = run.loopStart;
      const events = orderedHits(run);
      const tick = fraction * run.loopTicks;
      const index = events.findIndex((hit) => hit.tick >= tick - 1);
      if (index < 0) {
        run.nextHit = 0;
        run.nextLoop += newLoop;
      } else {
        run.nextHit = index;
      }
    },
    pause: () => {
      if (active === run) pauseRun(run);
    },
    resume: () => {
      if (active === run) resumeRun(run);
    },
    stop: () => {
      if (active === run) stopPattern();
      else run.stopped = true;
    },
  };
}

async function playPatternNative(groove: Groove, bpm: number, totalSteps: number, onStep: (step: number) => void): Promise<void> {
  if (nativeTimer) clearInterval(nativeTimer);
  nativePlayerStop?.();
  await ensureKit().catch(() => undefined);
  const { renderGrooves, encodeWav } = await import('./audio');
  const { createAudioPlayer, setAudioModeAsync } = await import('expo-audio');
  const { File, Paths } = await import('expo-file-system');
  const timed = { ...groove, bpm };
  const file = new File(Paths.cache, `pattern-${groove.id}-${bpm}.wav`);
  file.create({ overwrite: true });
  file.write(encodeWav(renderGrooves([timed])));
  await setAudioModeAsync({ playsInSilentMode: true });
  const player = createAudioPlayer(file.uri);
  nativePlayer = player;
  player.loop = true;
  player.play();
  nativePlayerStop = () => {
    try {
      player.pause();
      player.release();
    } catch {
      // already released
    }
  };
  const started = performance.now();
  const loopMs = (timed.lengthTicks / 480) * (60 / bpm) * 1000;
  nativeTimer = setInterval(() => {
    const into = (performance.now() - started) % loopMs;
    onStep(Math.min(totalSteps - 1, Math.floor((into / loopMs) * totalSteps)));
  }, 30);
  active = {
    groove,
    bpm,
    loopTicks: timed.lengthTicks,
    ticksPerStep: 1,
    totalSteps,
    stopped: false,
    loopStart: 0,
    nextLoop: 0,
    nextHit: 0,
    timer: null,
    raf: 0,
    onStep,
    lastStep: -1,
    paused: false,
    pausedInto: 0,
    quantize: feelState.quantize,
    swing: feelState.swing,
    muted: new Set(mixState.muted),
    solo: new Set(mixState.solo),
  };
}
