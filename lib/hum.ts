import type { HumAnalysis, HumEvent, HumVoice, SungPhrase, TapVoice } from './types';

function rms(frame: Float32Array, start: number, end: number): number {
  let sum = 0;
  const length = Math.max(1, end - start);
  for (let i = start; i < end; i++) sum += frame[i] * frame[i];
  return Math.sqrt(sum / length);
}

function pitchHz(frame: Float32Array, sampleRate: number): number | null {
  const minLag = Math.floor(sampleRate / 900);
  const maxLag = Math.min(Math.floor(sampleRate / 70), frame.length - 2);
  let bestLag = -1;
  let best = 0;
  let energy = 0;
  for (let i = 0; i < frame.length; i += 2) energy += frame[i] * frame[i];
  if (energy < 0.004) return null;
  for (let lag = minLag; lag <= maxLag; lag++) {
    let sum = 0;
    for (let i = 0; i < frame.length - lag; i += 2) sum += frame[i] * frame[i + lag];
    if (sum > best) {
      best = sum;
      bestLag = lag;
    }
  }
  if (bestLag < 0 || best < energy * 0.35) return null;
  return sampleRate / bestLag;
}

function crossings(frame: Float32Array): number {
  let count = 0;
  for (let i = 1; i < frame.length; i++) if (frame[i - 1] >= 0 !== frame[i] >= 0) count += 1;
  return count / Math.max(1, frame.length);
}

function percentile(values: number[], p: number): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(sorted.length - 1, Math.max(0, Math.floor(p * (sorted.length - 1))));
  return sorted[index];
}

export function analyzeHum(samples: Float32Array, sampleRate: number): HumAnalysis {
  const hop = Math.max(1, Math.floor(sampleRate / 200));
  const envelope: number[] = [];
  for (let i = 0; i + hop < samples.length; i += hop) {
    envelope.push(rms(samples, i, i + hop));
  }
  const floor = percentile(envelope, 0.35);
  const peak = Math.max(floor + 0.01, percentile(envelope, 0.92));
  const gate = floor + (peak - floor) * 0.22;
  const onsets: number[] = [];
  for (let i = 2; i < envelope.length - 1; i++) {
    const local = envelope[i];
    const prev = Math.min(envelope[i - 1], envelope[i - 2]);
    if (local < gate || local < prev * 1.12 || local <= envelope[i + 1]) continue;
    const time = (i * hop) / sampleRate;
    if (onsets.length === 0 || time - onsets[onsets.length - 1] > 0.05) onsets.push(time);
  }

  const window = Math.floor(sampleRate * 0.04);
  const pitchHop = Math.floor(sampleRate * 0.02);
  const pitches: { time: number; hz: number }[] = [];
  for (let i = 0; i + window < samples.length; i += pitchHop) {
    const frame = samples.subarray(i, i + window);
    const hz = pitchHz(frame, sampleRate);
    if (hz) pitches.push({ time: i / sampleRate, hz });
  }

  const noteOnsets: number[] = [];
  let lastHz = 0;
  let lastTime = -1;
  for (const point of pitches) {
    const ratio = lastHz > 0 ? Math.max(point.hz / lastHz, lastHz / point.hz) : 2;
    if (lastTime < 0 || point.time - lastTime > 0.16 || ratio > 1.06) {
      noteOnsets.push(point.time);
      lastTime = point.time;
    }
    lastHz = point.hz;
  }

  const durationSec = samples.length / sampleRate;
  const slices = 16;
  const contour = Array.from({ length: slices }, () => 0);
  const counts = Array.from({ length: slices }, () => 0);
  const source = pitches.length > 4 ? pitches.map((point) => ({ t: point.time, v: point.hz })) : envelope.map((value, index) => ({ t: (index * hop) / sampleRate, v: value }));
  let min = Infinity;
  let max = -Infinity;
  for (const point of source) {
    min = Math.min(min, point.v);
    max = Math.max(max, point.v);
  }
  const span = Math.max(0.0001, max - min);
  for (const point of source) {
    const index = Math.min(slices - 1, Math.floor((point.t / Math.max(durationSec, 0.001)) * slices));
    contour[index] += (point.v - min) / span;
    counts[index] += 1;
  }
  for (let i = 0; i < slices; i++) contour[i] = counts[i] ? contour[i] / counts[i] : 0.4;

  const events = hearEvents(samples, sampleRate, onsets.length ? onsets : noteOnsets);
  return {
    durationSec,
    detectedBpm: estimateBpm(events.map((event) => event.time)),
    onsets: events.map((event) => event.time),
    noteOnsets: noteOnsets.length ? noteOnsets : events.map((event) => event.time),
    contour,
    pitchedNotes: noteOnsets.length,
    events,
  };
}

export function bufferPeak(samples: Float32Array): number {
  let peak = 0;
  for (let i = 0; i < samples.length; i += 4) peak = Math.max(peak, Math.abs(samples[i]));
  return peak;
}

export function gridRhythm(samples: Float32Array, sampleRate: number, bpm: number, beatsPerBar: number, bars: number): HumEvent[] {
  const step = 60 / Math.max(40, bpm) / 4;
  const count = Math.max(1, Math.round(bars * beatsPerBar * 4));
  const energy: number[] = [];
  for (let index = 0; index < count; index += 1) {
    const start = Math.min(samples.length, Math.floor(index * step * sampleRate));
    const end = Math.min(samples.length, Math.floor((index + 1) * step * sampleRate));
    energy.push(start >= end ? 0 : rms(samples, start, end));
  }
  const peak = energy.reduce((max, value) => Math.max(max, value), 0);
  if (peak < 0.004) return [];
  const floor = percentile(energy, 0.25);
  const gate = floor + Math.max(0.0001, peak - floor) * 0.32;
  const times: number[] = [];
  for (let index = 0; index < count; index += 1) {
    const previous = energy[index - 1] ?? 0;
    const next = energy[index + 1] ?? 0;
    if (energy[index] >= gate && energy[index] >= previous && energy[index] >= next) times.push(index * step);
  }
  if (!times.length) {
    for (let index = 0; index < count; index += 4) times.push(index * step);
  }
  return hearEvents(samples, sampleRate, times);
}

function bands(frame: Float32Array, sampleRate: number): { low: number; high: number } {
  const aLow = 1 - Math.exp((-2 * Math.PI * 180) / sampleRate);
  const aHigh = 1 - Math.exp((-2 * Math.PI * 2400) / sampleRate);
  let lp = 0;
  let hp = 0;
  let lowE = 0;
  let highE = 0;
  let allE = 0;
  for (let i = 0; i < frame.length; i += 1) {
    const x = frame[i];
    lp += aLow * (x - lp);
    hp += aHigh * (x - hp);
    const high = x - hp;
    lowE += lp * lp;
    highE += high * high;
    allE += x * x;
  }
  const safe = allE + 1e-9;
  return { low: lowE / safe, high: highE / safe };
}

function hearEvents(samples: Float32Array, sampleRate: number, times: number[]): (HumEvent & { open?: boolean })[] {
  const window = Math.floor(sampleRate * 0.05);
  const heard = times.map((time) => {
    const start = Math.max(0, Math.floor(time * sampleRate));
    const frame = samples.subarray(start, Math.min(samples.length, start + window));
    const level = rms(frame, 0, frame.length);
    const color = bands(frame, sampleRate);
    const tailStart = start + window;
    const tail = rms(samples, tailStart, Math.min(samples.length, tailStart + Math.floor(sampleRate * 0.09)));
    return { time, level, low: color.low, high: color.high, hold: level > 0.0001 ? tail / level : 0, bright: crossings(frame) };
  });
  const loud = percentile(heard.map((item) => item.level), 0.58);
  return heard.map((item) => {
    let voice: HumVoice = 'hat';
    let open = false;
    const dark = item.low > 0.32 && item.high < 0.34;
    const noisy = item.high > 0.36 || item.bright > 0.18;
    if (dark && item.level >= loud * 0.55) voice = 'kick';
    else if (noisy && item.hold > 0.42 && item.level >= loud * 0.4) {
      voice = 'hat';
      open = true;
    } else if (noisy && item.level < loud) voice = 'hat';
    else if (item.level >= loud * 0.72 && !dark) voice = 'snare';
    else if (item.low > 0.4) voice = 'kick';
    else voice = 'hat';
    const velocity = Math.max(64, Math.min(124, Math.round(70 + (item.level / Math.max(0.02, loud)) * 40)));
    return { time: item.time, voice, velocity, open };
  });
}

export function voiceGroove(
  analysis: HumAnalysis,
  beatsPerBar: number,
  fallbackBpm: number,
  lock?: { bpm: number; bars: 2 | 4 | 8 },
): Pick<SungPhrase, 'bpm' | 'bars' | 'hits'> {
  const bpm = lock?.bpm ?? analysis.detectedBpm ?? Math.max(70, Math.min(168, Math.round(fallbackBpm)));
  const bars: 2 | 4 | 8 = lock?.bars ?? 4;
  const beats = Math.max(2, Math.min(7, Math.round(beatsPerBar) || 4));
  return { bpm, bars, hits: craftBeat(analysis.events ?? [], beats, bars, bpm) };
}

function craftBeat(events: (HumEvent & { open?: boolean })[], beatsPerBar: number, bars: number, bpm: number): SungPhrase['hits'] {
  const step = 120;
  const ticksPerSec = (bpm / 60) * 480;
  const barTicks = beatsPerBar * 480;
  const total = bars * barTicks;
  const played = new Map<number, { voice: HumVoice; velocity: number; open: boolean }>();
  for (const event of events) {
    const tick = Math.round((event.time * ticksPerSec) / step) * step;
    if (tick < 0 || tick >= total) continue;
    const existing = played.get(tick);
    if (existing && existing.velocity >= event.velocity) continue;
    played.set(tick, { voice: event.voice, velocity: event.velocity, open: Boolean(event.open) });
  }
  const hits = new Map<string, SungPhrase['hits'][number]>();
  const put = (voice: TapVoice, tick: number, velocity: number, note?: number) => {
    if (tick < 0 || tick >= total) return;
    const key = `${note ?? voice}:${tick}`;
    const existing = hits.get(key);
    if (!existing || velocity > existing.velocity) hits.set(key, { voice, tick, velocity, ...(note ? { note } : {}) });
  };
  for (const [tick, hit] of played) {
    if (hit.voice === 'hat' && hit.open) put('hat', tick, Math.max(84, hit.velocity), 46);
    else put(hit.voice, tick, hit.velocity);
  }
  for (let tick = 0; tick < total; tick += 240) {
    const covered = played.get(tick)?.voice === 'hat' || played.get(tick - step)?.voice === 'hat' || played.get(tick + step)?.voice === 'hat';
    if (covered) continue;
    const accent = played.has(tick) || played.has(tick - step) || played.has(tick + step);
    put('hat', tick, accent ? 74 : 58);
  }
  for (let bar = 1; bar < bars; bar += 1) {
    const start = bar * barTicks;
    const body = (from: number) => [...hits.values()].filter((hit) => hit.voice !== 'hat' && hit.tick >= from && hit.tick < from + barTicks);
    if (body(start).length) continue;
    for (const hit of body(start - barTicks)) put(hit.voice, hit.tick + barTicks, Math.max(70, hit.velocity - 8), hit.note);
  }
  return [...hits.values()].sort((a, b) => a.tick - b.tick || a.voice.localeCompare(b.voice));
}

type Biquad = { b0: number; b1: number; b2: number; a1: number; a2: number };

function lowpassCoeffs(freq: number, sampleRate: number): Biquad {
  const w0 = (2 * Math.PI * freq) / sampleRate;
  const cos = Math.cos(w0);
  const alpha = Math.sin(w0) / (2 * 0.707);
  const a0 = 1 + alpha;
  return { b0: (1 - cos) / 2 / a0, b1: (1 - cos) / a0, b2: (1 - cos) / 2 / a0, a1: (-2 * cos) / a0, a2: (1 - alpha) / a0 };
}

function highpassCoeffs(freq: number, sampleRate: number): Biquad {
  const w0 = (2 * Math.PI * freq) / sampleRate;
  const cos = Math.cos(w0);
  const alpha = Math.sin(w0) / (2 * 0.707);
  const a0 = 1 + alpha;
  return { b0: (1 + cos) / 2 / a0, b1: -(1 + cos) / a0, b2: (1 + cos) / 2 / a0, a1: (-2 * cos) / a0, a2: (1 - alpha) / a0 };
}

function bandpassCoeffs(freq: number, sampleRate: number, q: number): Biquad {
  const w0 = (2 * Math.PI * freq) / sampleRate;
  const cos = Math.cos(w0);
  const alpha = Math.sin(w0) / (2 * q);
  const a0 = 1 + alpha;
  return { b0: alpha / a0, b1: 0, b2: -alpha / a0, a1: (-2 * cos) / a0, a2: (1 - alpha) / a0 };
}

function applyBiquad(input: Float32Array, coeffs: Biquad): Float32Array {
  const out = new Float32Array(input.length);
  let x1 = 0;
  let x2 = 0;
  let y1 = 0;
  let y2 = 0;
  for (let i = 0; i < input.length; i += 1) {
    const x = input[i];
    const y = coeffs.b0 * x + coeffs.b1 * x1 + coeffs.b2 * x2 - coeffs.a1 * y1 - coeffs.a2 * y2;
    out[i] = y;
    x2 = x1;
    x1 = x;
    y2 = y1;
    y1 = y;
  }
  return out;
}

export function transcribeBeat(
  samples: Float32Array,
  sampleRate: number,
  bpm: number,
  beatsPerBar: number,
  bars: number,
): { bpm: number; bars: 2 | 4 | 8; hits: SungPhrase['hits']; events: HumEvent[] } {
  const safeBpm = Math.max(50, Math.min(220, bpm || 96));
  const beats = Math.max(2, Math.min(7, Math.round(beatsPerBar) || 4));
  const lockedBars: 2 | 4 | 8 = bars === 8 ? 8 : bars === 4 ? 4 : 2;
  const step = 120;
  const barTicks = beats * 480;
  const total = lockedBars * barTicks;
  const sixteenth = 60 / safeBpm / 4;
  const count = lockedBars * beats * 4;
  const thumpBand = applyBiquad(applyBiquad(samples, lowpassCoeffs(620, sampleRate)), lowpassCoeffs(620, sampleRate));
  const crackBand = applyBiquad(samples, bandpassCoeffs(1900, sampleRate, 0.7));
  const airBand = applyBiquad(applyBiquad(samples, highpassCoeffs(4200, sampleRate)), highpassCoeffs(4200, sampleRate));
  const cells = Array.from({ length: count }, (_, index) => {
    const start = Math.min(samples.length, Math.floor(index * sixteenth * sampleRate));
    const end = Math.min(samples.length, Math.floor((index + 1) * sixteenth * sampleRate));
    const attack = Math.min(end, start + Math.max(1, Math.floor(Math.max(0, end - start) * 0.65)));
    return {
      tick: index * step,
      thump: rms(thumpBand, start, attack),
      crack: rms(crackBand, start, attack),
      air: rms(airBand, start, attack),
    };
  });
  const scaleOf = (read: (cell: (typeof cells)[number]) => number) => percentile(cells.map(read).filter((value) => value > 0), 0.82) || 1;
  const thumpScale = scaleOf((cell) => cell.thump);
  const crackScale = scaleOf((cell) => cell.crack);
  const airScale = scaleOf((cell) => cell.air);
  const scored = cells.map((cell) => {
    const thump = cell.thump / thumpScale;
    const crack = cell.crack / crackScale;
    const air = cell.air / airScale;
    return { tick: cell.tick, thump, crack, air, level: thump * 1.2 + crack + air * 0.65 };
  });
  const floor = percentile(scored.map((cell) => cell.level), 0.35);
  const loud = percentile(scored.map((cell) => cell.level), 0.86);
  const bodyGate = Math.max(loud, floor * 1.8);
  const candidates = scored.filter((cell) => cell.level >= bodyGate).sort((a, b) => a.tick - b.tick);
  const spaced: typeof candidates = [];
  for (const cell of candidates) {
    const previous = spaced[spaced.length - 1];
    if (previous && cell.tick - previous.tick < 240) {
      if (cell.level > previous.level) spaced[spaced.length - 1] = cell;
      continue;
    }
    spaced.push(cell);
  }
  const voiceOf = (cell: (typeof scored)[number]): HumVoice => (cell.thump >= cell.crack * 1.08 && cell.thump >= cell.air * 0.85 ? 'kick' : 'snare');
  const heard = spaced.map((cell) => ({
    tick: cell.tick,
    voice: voiceOf(cell),
    velocity: Math.max(104, Math.min(122, Math.round(100 + cell.level * 12))),
  }));
  const entrance = heard[0]?.tick ?? 0;
  const rotated = heard.map((hit) => ({ ...hit, tick: ((hit.tick - entrance) % total + total) % total }));
  const pattern = rotated.filter((hit) => hit.tick < barTicks);
  const chosen = pattern.flatMap((hit) =>
    Array.from({ length: lockedBars }, (_, bar) => ({
      ...hit,
      tick: bar * barTicks + hit.tick,
    })),
  );
  const hits = new Map<string, SungPhrase['hits'][number]>();
  const put = (voice: TapVoice, tick: number, velocity: number) => {
    if (tick < 0 || tick >= total || tick % step !== 0) return;
    const key = `${voice}:${tick}`;
    const existing = hits.get(key);
    if (!existing || velocity > existing.velocity) hits.set(key, { voice, tick, velocity });
  };
  for (const hit of chosen) put(hit.voice, hit.tick, hit.velocity);
  for (let tick = 0; tick < total; tick += 240) {
    put('hat', tick, tick % 480 === 0 ? 86 : 74);
  }
  const list = [...hits.values()].sort((a, b) => a.tick - b.tick || a.voice.localeCompare(b.voice));
  return {
    bpm: safeBpm,
    bars: lockedBars,
    hits: list,
    events: list.map((hit) => ({ time: hit.tick / ((safeBpm / 60) * 480), voice: hit.voice === 'ride' ? 'hat' : hit.voice, velocity: hit.velocity })),
  };
}

function estimateBpm(onsets: number[]): number | null {
  if (onsets.length < 3) return null;
  const origin = onsets[0];
  let bestScore = 0;
  let bestBpm = 0;
  for (let bpm = 72; bpm <= 168; bpm += 1) {
    const beat = 60 / bpm;
    let score = 0;
    for (const time of onsets) {
      const place = (time - origin) / beat;
      const distance = Math.abs(place - Math.round(place));
      if (distance < 0.14) score += 1 - distance;
    }
    if (score > bestScore) {
      bestScore = score;
      bestBpm = bpm;
    }
  }
  if (bestScore < onsets.length * 0.55) return null;
  return bestBpm;
}
