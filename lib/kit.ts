export const SAMPLE_RATE = 44100;

type Biquad = {
  b0: number;
  b1: number;
  b2: number;
  a1: number;
  a2: number;
  z1: number;
  z2: number;
};

function biq(type: 'lowpass' | 'highpass' | 'bandpass', freq: number, q: number, sr: number): Biquad {
  const w0 = (2 * Math.PI * Math.min(freq, sr * 0.45)) / sr;
  const cos = Math.cos(w0);
  const sin = Math.sin(w0);
  const alpha = sin / (2 * Math.max(0.2, q));
  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  const a0 = 1 + alpha;
  const a1 = -2 * cos;
  const a2 = 1 - alpha;
  if (type === 'lowpass') {
    b0 = (1 - cos) / 2;
    b1 = 1 - cos;
    b2 = (1 - cos) / 2;
  } else if (type === 'highpass') {
    b0 = (1 + cos) / 2;
    b1 = -(1 + cos);
    b2 = (1 + cos) / 2;
  } else {
    b0 = alpha;
    b1 = 0;
    b2 = -alpha;
  }
  return { b0: b0 / a0, b1: b1 / a0, b2: b2 / a0, a1: a1 / a0, a2: a2 / a0, z1: 0, z2: 0 };
}

function run(filter: Biquad, x: number): number {
  const y = filter.b0 * x + filter.z1;
  filter.z1 = filter.b1 * x - filter.a1 * y + filter.z2;
  filter.z2 = filter.b2 * x - filter.a2 * y;
  return y;
}

function filterInto(buffer: Float32Array, filter: Biquad): void {
  for (let i = 0; i < buffer.length; i++) buffer[i] = run(filter, buffer[i]);
}

function rng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function noiseBurst(seconds: number, sr: number, seed: number, decay: number): Float32Array {
  const n = Math.max(1, Math.floor(sr * seconds));
  const out = new Float32Array(n);
  const random = rng(seed);
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    out[i] = (random() * 2 - 1) * Math.exp(-t * decay);
  }
  return out;
}

function add(into: Float32Array, from: Float32Array, gain: number): void {
  const n = Math.min(into.length, from.length);
  for (let i = 0; i < n; i++) into[i] += from[i] * gain;
}

function alloc(seconds: number, sr: number): Float32Array {
  return new Float32Array(Math.max(1, Math.floor(sr * seconds)));
}

function sweptTone(seconds: number, sr: number, startHz: number, endHz: number, sweep: number, decay: number, amp: number): Float32Array {
  const out = alloc(seconds, sr);
  let phase = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / sr;
    const freq = endHz + (startHz - endHz) * Math.exp(-t * sweep);
    phase += (2 * Math.PI * freq) / sr;
    out[i] = Math.sin(phase) * Math.exp(-t * decay) * amp;
  }
  return out;
}

function tone(seconds: number, sr: number, freq: number, decay: number, amp: number): Float32Array {
  const out = alloc(seconds, sr);
  let phase = 0;
  const inc = (2 * Math.PI * freq) / sr;
  for (let i = 0; i < out.length; i++) {
    phase += inc;
    out[i] = Math.sin(phase) * Math.exp(-(i / sr) * decay) * amp;
  }
  return out;
}

function metal(seconds: number, sr: number, freqs: number[], decayScale: number): Float32Array {
  const out = alloc(seconds, sr);
  for (let p = 0; p < freqs.length; p++) {
    const freq = freqs[p];
    let phase = p * 0.7;
    const inc = (2 * Math.PI * freq) / sr;
    const decay = decayScale * (0.55 + freq / 1800);
    const amp = 1 / (1 + p * 0.18);
    for (let i = 0; i < out.length; i++) {
      phase += inc;
      const rounded = Math.tanh(Math.sin(phase) * 4);
      out[i] += rounded * Math.exp(-(i / sr) * decay) * amp;
    }
  }
  return out;
}

function normalize(buffer: Float32Array, peak = 0.92): Float32Array {
  let max = 0;
  for (let i = 0; i < buffer.length; i++) max = Math.max(max, Math.abs(buffer[i]));
  if (max < 0.0001) return buffer;
  const gain = peak / max;
  for (let i = 0; i < buffer.length; i++) buffer[i] *= gain;
  return buffer;
}

function room(buffer: Float32Array, sr: number): Float32Array {
  const out = new Float32Array(buffer.length + Math.floor(sr * 0.06));
  out.set(buffer);
  const taps = [
    [0.013, 0.16],
    [0.019, 0.1],
    [0.031, 0.06],
  ] as const;
  for (const [delay, gain] of taps) {
    const offset = Math.floor(sr * delay);
    for (let i = 0; i < buffer.length; i++) out[i + offset] += buffer[i] * gain;
  }
  return out;
}

function kick(sr: number): Float32Array {
  const out = alloc(0.55, sr);
  add(out, sweptTone(0.42, sr, 168, 52, 22, 10, 0.95), 1);
  add(out, tone(0.5, sr, 48, 7, 0.42), 1);
  const click = noiseBurst(0.012, sr, 11, 280);
  filterInto(click, biq('highpass', 1800, 0.7, sr));
  add(out, click, 0.55);
  for (let i = 0; i < out.length; i++) out[i] = Math.tanh(out[i] * 1.35);
  return normalize(room(out, sr), 0.95);
}

function snare(sr: number): Float32Array {
  const out = alloc(0.42, sr);
  add(out, tone(0.18, sr, 196, 26, 0.55), 1);
  add(out, tone(0.12, sr, 332, 34, 0.28), 1);
  const wires = noiseBurst(0.32, sr, 21, 14);
  filterInto(wires, biq('highpass', 900, 0.7, sr));
  filterInto(wires, biq('bandpass', 3200, 0.8, sr));
  add(out, wires, 0.85);
  const stick = noiseBurst(0.008, sr, 22, 400);
  filterInto(stick, biq('highpass', 2500, 0.7, sr));
  add(out, stick, 0.45);
  return normalize(room(out, sr), 0.9);
}

function sidestick(sr: number): Float32Array {
  const out = alloc(0.09, sr);
  const click = noiseBurst(0.018, sr, 31, 220);
  filterInto(click, biq('bandpass', 1800, 1.4, sr));
  add(out, click, 0.8);
  add(out, tone(0.05, sr, 980, 80, 0.35), 1);
  add(out, tone(0.04, sr, 2460, 120, 0.15), 1);
  return normalize(out, 0.8);
}

function hat(sr: number, open: boolean, pedal: boolean): Float32Array {
  const dur = open ? 0.55 : pedal ? 0.05 : 0.09;
  const freqs = [317, 421, 476, 587, 712, 890, 1040, 1288, 1540, 1890, 2340, 2980, 3720, 4680, 5920];
  const body = metal(dur, sr, freqs, open ? 7 : pedal ? 48 : 32);
  filterInto(body, biq('highpass', pedal ? 1400 : 900, 0.7, sr));
  const wash = noiseBurst(dur, sr, open ? 41 : 42, open ? 8 : 40);
  filterInto(wash, biq('highpass', 6000, 0.7, sr));
  const out = alloc(dur + 0.02, sr);
  add(out, body, open ? 0.55 : 0.7);
  add(out, wash, open ? 0.38 : 0.22);
  const stick = noiseBurst(0.006, sr, 43, 500);
  filterInto(stick, biq('highpass', 4000, 0.7, sr));
  add(out, stick, 0.35);
  return normalize(out, open ? 0.72 : 0.62);
}

function cymbal(sr: number, kind: 'ride' | 'bell' | 'crash'): Float32Array {
  const dur = kind === 'crash' ? 1.7 : kind === 'bell' ? 0.45 : 1.25;
  const base = kind === 'bell' ? 420 : kind === 'crash' ? 280 : 220;
  const freqs = Array.from({ length: kind === 'crash' ? 22 : 16 }, (_, i) => base * (1 + i * 0.47) * (1 + ((i % 3) - 1) * 0.03));
  const body = metal(dur, sr, freqs, kind === 'crash' ? 2.4 : kind === 'bell' ? 8 : 3.2);
  filterInto(body, biq('highpass', kind === 'bell' ? 500 : 280, 0.7, sr));
  const wash = noiseBurst(dur, sr, kind === 'crash' ? 51 : 52, kind === 'crash' ? 2.2 : 3.4);
  filterInto(wash, biq('highpass', kind === 'bell' ? 2500 : 3500, 0.6, sr));
  const out = alloc(dur, sr);
  add(out, body, kind === 'bell' ? 0.8 : 0.62);
  add(out, wash, kind === 'crash' ? 0.45 : 0.22);
  if (kind === 'bell') add(out, tone(0.3, sr, 680, 8, 0.4), 1);
  const stick = noiseBurst(0.01, sr, 53, 280);
  filterInto(stick, biq('highpass', 2000, 0.7, sr));
  add(out, stick, 0.4);
  return normalize(room(out, sr), kind === 'crash' ? 0.78 : 0.7);
}

function tom(sr: number, fundamental: number): Float32Array {
  const out = alloc(0.48, sr);
  const modes = [1, 1.59, 2.14, 2.3, 2.92];
  const amps = [1, 0.45, 0.22, 0.12, 0.06];
  modes.forEach((ratio, index) => {
    add(out, sweptTone(0.4, sr, fundamental * ratio * 1.08, fundamental * ratio, 18, 8 + index * 4, amps[index]), 1);
  });
  const stick = noiseBurst(0.01, sr, 60 + fundamental, 240);
  filterInto(stick, biq('bandpass', 1200, 0.8, sr));
  add(out, stick, 0.35);
  return normalize(room(out, sr), 0.88);
}

function tambourine(sr: number): Float32Array {
  const out = alloc(0.28, sr);
  const jingles = metal(0.26, sr, [2400, 3100, 4200, 5600, 6900], 14);
  filterInto(jingles, biq('highpass', 2000, 0.7, sr));
  const shake = noiseBurst(0.22, sr, 71, 16);
  filterInto(shake, biq('bandpass', 5000, 0.7, sr));
  add(out, jingles, 0.45);
  add(out, shake, 0.4);
  return normalize(out, 0.55);
}

function shaker(sr: number): Float32Array {
  const out = noiseBurst(0.14, sr, 81, 22);
  filterInto(out, biq('bandpass', 6200, 1.1, sr));
  return normalize(out, 0.45);
}

function cowbell(sr: number): Float32Array {
  const out = alloc(0.22, sr);
  add(out, tone(0.2, sr, 587, 16, 0.45), 1);
  add(out, tone(0.18, sr, 845, 18, 0.3), 1);
  const click = noiseBurst(0.008, sr, 91, 300);
  add(out, click, 0.2);
  return normalize(out, 0.7);
}

function clap(sr: number): Float32Array {
  const out = alloc(0.22, sr);
  for (const at of [0, 0.012, 0.024]) {
    const burst = noiseBurst(0.04, sr, 100 + at * 1000, 40);
    filterInto(burst, biq('bandpass', 1400, 0.8, sr));
    const offset = Math.floor(sr * at);
    for (let i = 0; i < burst.length && offset + i < out.length; i++) out[offset + i] += burst[i];
  }
  return normalize(out, 0.8);
}

const cache = new Map<number, Float32Array>();

export function voiceSample(note: number): Float32Array {
  const key = note === 40 ? 38 : note;
  const cached = cache.get(key);
  if (cached) return cached;
  const sr = SAMPLE_RATE;
  let sample: Float32Array;
  switch (key) {
    case 36:
      sample = kick(sr);
      break;
    case 38:
      sample = snare(sr);
      break;
    case 37:
      sample = sidestick(sr);
      break;
    case 42:
      sample = hat(sr, false, false);
      break;
    case 44:
      sample = hat(sr, false, true);
      break;
    case 46:
      sample = hat(sr, true, false);
      break;
    case 51:
      sample = cymbal(sr, 'ride');
      break;
    case 53:
      sample = cymbal(sr, 'bell');
      break;
    case 49:
    case 57:
    case 52:
    case 55:
      sample = cymbal(sr, 'crash');
      break;
    case 50:
    case 48:
      sample = tom(sr, 196);
      break;
    case 47:
      sample = tom(sr, 148);
      break;
    case 45:
    case 43:
      sample = tom(sr, 98);
      break;
    case 54:
      sample = tambourine(sr);
      break;
    case 70:
      sample = shaker(sr);
      break;
    case 56:
      sample = cowbell(sr);
      break;
    case 39:
      sample = clap(sr);
      break;
    default:
      sample = tom(sr, 160);
  }
  cache.set(key, sample);
  return sample;
}
