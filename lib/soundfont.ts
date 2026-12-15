export type HitLayer = {
  sample: number;
  pcm: Float32Array;
  rate: number;
  gain: number;
  pan: number;
  playback: number;
  exclusive: number;
  filter: number;
};

type Zone = {
  keyLo: number;
  keyHi: number;
  velLo: number;
  velHi: number;
  sample: number;
  attenuation: number;
  pan: number;
  coarse: number;
  fine: number;
  scale: number;
  exclusive: number;
  root: number;
  correction: number;
  filter: number;
};

type Sample = {
  pcm: Float32Array;
  rate: number;
};

type DrumKit = {
  zones: Zone[];
  samples: Sample[];
};

let kit: DrumKit | null = null;

const text = (data: Uint8Array, offset: number, length: number) =>
  String.fromCharCode(...data.subarray(offset, offset + length)).replace(/\0+$/, '');

function findList(data: Uint8Array, view: DataView, type: string): { data: number; end: number } {
  let offset = 12;
  while (offset + 8 <= data.length) {
    const name = text(data, offset, 4);
    const size = view.getUint32(offset + 4, true);
    const body = offset + 8;
    if (name === 'LIST' && text(data, body, 4) === type) return { data: body + 4, end: body + size };
    offset = body + size + (size % 2);
  }
  throw new Error(`Missing ${type}`);
}

function child(data: Uint8Array, view: DataView, list: { data: number; end: number }, id: string): { data: number; size: number } {
  let offset = list.data;
  while (offset + 8 <= list.end) {
    const name = text(data, offset, 4);
    const size = view.getUint32(offset + 4, true);
    if (name === id) return { data: offset + 8, size };
    offset += 8 + size + (size % 2);
  }
  throw new Error(`Missing ${id}`);
}

export function loadDrumKit(buffer: ArrayBuffer): void {
  const data = new Uint8Array(buffer);
  const view = new DataView(buffer);
  if (text(data, 0, 4) !== 'RIFF' || text(data, 8, 4) !== 'sfbk') throw new Error('Not a soundfont');
  const pdta = findList(data, view, 'pdta');
  const smpl = child(data, view, findList(data, view, 'sdta'), 'smpl');
  const phdr = child(data, view, pdta, 'phdr');
  const pbag = child(data, view, pdta, 'pbag');
  const pgen = child(data, view, pdta, 'pgen');
  const inst = child(data, view, pdta, 'inst');
  const ibag = child(data, view, pdta, 'ibag');
  const igen = child(data, view, pdta, 'igen');
  const shdr = child(data, view, pdta, 'shdr');
  const presets = Array.from({ length: phdr.size / 38 }, (_, index) => {
    const offset = phdr.data + index * 38;
    return { preset: view.getUint16(offset + 20, true), bank: view.getUint16(offset + 22, true), bag: view.getUint16(offset + 24, true) };
  });
  const instruments = Array.from({ length: inst.size / 22 }, (_, index) => view.getUint16(inst.data + index * 22 + 20, true));
  const samples: Sample[] = Array.from({ length: shdr.size / 46 - 1 }, (_, index) => {
    const offset = shdr.data + index * 46;
    const start = view.getUint32(offset + 20, true);
    const end = view.getUint32(offset + 24, true);
    const pcm = new Float32Array(Math.max(0, end - start));
    const rate = view.getUint32(offset + 36, true) || 44100;
    for (let i = 0; i < pcm.length; i++) pcm[i] = view.getInt16(smpl.data + (start + i) * 2, true) / 32768;
    const fade = Math.min(pcm.length, Math.floor(rate * 0.008));
    for (let i = 0; i < fade; i++) pcm[pcm.length - 1 - i] *= i / fade;
    return { pcm, rate };
  });
  let presetIndex = presets.findIndex((preset) => preset.bank === 128 && preset.preset === 0);
  if (presetIndex < 0) presetIndex = presets.findIndex((preset) => preset.bank === 0 && preset.preset === 0);
  if (presetIndex < 0) throw new Error('Drum kit missing');
  const gensOf = (table: { data: number }, from: number, to: number) => {
    const values = new Map<number, { amount: number; lo: number; hi: number }>();
    for (let index = from; index < to; index++) {
      const offset = table.data + index * 4;
      values.set(view.getUint16(offset, true), { amount: view.getInt16(offset + 2, true), lo: data[offset + 2], hi: data[offset + 3] });
    }
    return values;
  };
  const bagSpan = (table: { data: number; size: number }, index: number, finalEnd: number) => {
    const start = view.getUint16(table.data + index * 4, true);
    const next = index + 1;
    if (next >= table.size / 4) return [start, finalEnd];
    return [start, view.getUint16(table.data + next * 4, true)];
  };
  const zones: Zone[] = [];
  for (let bag = presets[presetIndex].bag; bag < presets[presetIndex + 1].bag; bag++) {
    const [from, to] = bagSpan(pbag, bag, pgen.size / 4);
    const presetGens = gensOf(pgen, from, to);
    const instrument = presetGens.get(41);
    if (!instrument) continue;
    let global = new Map<number, { amount: number; lo: number; hi: number }>();
    for (let ib = instruments[instrument.amount]; ib < instruments[instrument.amount + 1]; ib++) {
      const [g0, g1] = bagSpan(ibag, ib, igen.size / 4);
      const local = gensOf(igen, g0, g1);
      if (!local.has(53)) {
        global = new Map([...global, ...local]);
        continue;
      }
      const zone = new Map([...global, ...local]);
      const sample = zone.get(53)?.amount ?? -1;
      if (sample < 0 || sample >= samples.length) continue;
      const key = zone.get(43);
      const vel = zone.get(44);
      const keyLo = Math.max(key?.lo ?? 0, presetGens.get(43)?.lo ?? 0);
      const keyHi = Math.min(key?.hi ?? 127, presetGens.get(43)?.hi ?? 127);
      const velLo = Math.max(vel?.lo ?? 0, presetGens.get(44)?.lo ?? 0);
      const velHi = Math.min(vel?.hi ?? 127, presetGens.get(44)?.hi ?? 127);
      const pcm = samples[sample].pcm;
      let peak = 0;
      for (let i = 0; i < pcm.length; i += 8) peak = Math.max(peak, Math.abs(pcm[i]));
      if (keyLo > keyHi || velLo > velHi || pcm.length < 16 || peak < 0.002) continue;
      zones.push({
        keyLo,
        keyHi,
        velLo,
        velHi,
        sample,
        attenuation: (zone.get(48)?.amount ?? 0) + (presetGens.get(48)?.amount ?? 0),
        pan: (zone.get(17)?.amount ?? 0) + (presetGens.get(17)?.amount ?? 0),
        coarse: (zone.get(51)?.amount ?? 0) + (presetGens.get(51)?.amount ?? 0),
        fine: (zone.get(52)?.amount ?? 0) + (presetGens.get(52)?.amount ?? 0),
        scale: zone.get(56)?.amount ?? 100,
        exclusive: zone.get(57)?.amount ?? 0,
        root: zone.get(58)?.amount ?? 60,
        correction: 0,
        filter: Math.max(1500, Math.min(13500, (zone.get(8)?.amount ?? 13500) + (presetGens.get(8)?.amount ?? 0))),
      });
    }
  }
  kit = { zones, samples };
}

export function unloadDrumKit(): void {
  kit = null;
}

export function kitLoaded(): boolean {
  return kit !== null;
}

function strike(note: number, velocity: number): number {
  const amount = Math.max(1, Math.min(127, velocity)) / 127;
  const snare = note === 37 || note === 38 || note === 39 || note === 40;
  const kick = note === 35 || note === 36;
  const hat = note === 42 || note === 44 || note === 46;
  const curve = snare ? 1.9 : kick ? 1.35 : hat ? 1.45 : 1.2;
  const floor = snare ? 0.05 : hat ? 0.12 : 0.14;
  return floor + (1 - floor) * Math.pow(amount, curve);
}

function oneStrike(pcm: Float32Array, rate: number): Float32Array {
  const out = new Float32Array(pcm);
  const hop = Math.max(1, Math.floor(rate * 0.003));
  const limit = Math.min(out.length, Math.floor(rate * 0.1));
  let peak = 0;
  let peakAt = 0;
  const levelAt = (index: number) => {
    let max = 0;
    for (let j = index; j < index + hop && j < out.length; j += 1) max = Math.max(max, Math.abs(out[j]));
    return max;
  };
  for (let i = 0; i < limit; i += hop) {
    const level = levelAt(i);
    if (level > peak) {
      peak = level;
      peakAt = i;
    }
  }
  if (peak < 0.02) return out;
  let dip = peak;
  let dipAt = peakAt;
  const searchEnd = Math.min(limit, peakAt + Math.floor(rate * 0.055));
  for (let i = peakAt + hop; i < searchEnd; i += hop) {
    const level = levelAt(i);
    if (level < dip) {
      dip = level;
      dipAt = i;
    }
  }
  if (dip > peak * 0.55) return out;
  let second = 0;
  let secondAt = dipAt;
  const riseEnd = Math.min(limit, dipAt + Math.floor(rate * 0.035));
  for (let i = dipAt; i < riseEnd; i += hop) {
    const level = levelAt(i);
    if (level > second) {
      second = level;
      secondAt = i;
    }
  }
  if (second < peak * 0.7) return out;
  const cap = dip * 1.05;
  const start = dipAt;
  const end = Math.min(out.length, secondAt + Math.floor(rate * 0.03));
  const fade = Math.max(1, Math.floor(rate * 0.004));
  for (let i = start; i < end; i += 1) {
    const edge = Math.min(1, (i - start) / fade, (end - i) / fade);
    const mag = Math.abs(out[i]);
    if (mag > cap) out[i] = Math.sign(out[i]) * (cap + (mag - cap) * (1 - edge));
  }
  return out;
}

function buildLayer(note: number, velocity: number, zone: Zone): HitLayer {
  const sample = kit!.samples[zone.sample];
  const cents = (note - zone.root) * zone.scale + zone.coarse * 100 + zone.fine + zone.correction;
  const noisy = note === 39 || note === 53 || note === 54 || note === 55 || note === 56 || note === 70;
  let filter = zone.filter >= 13000 ? 0 : 8.176 * Math.pow(2, zone.filter / 1200);
  let gain = Math.pow(10, -zone.attenuation / 200) * strike(note, velocity);
  if (noisy) gain *= 0.18;
  const pcm = note === 46 ? oneStrike(sample.pcm, sample.rate) : sample.pcm;
  const seconds = pcm.length / sample.rate;
  if (note === 46 && seconds > 1.2) {
    gain *= 0.4;
    filter = filter > 0 ? Math.min(filter, 5600) : 5600;
  }
  if (note === 51 || note === 49 || note === 57) gain *= 0.65;
  return {
    sample: zone.sample,
    pcm,
    rate: sample.rate,
    gain,
    pan: Math.max(-1, Math.min(1, zone.pan / 500)),
    playback: Math.pow(2, cents / 1200),
    exclusive: zone.exclusive,
    filter,
  };
}

export function hitLayers(note: number, velocity: number): HitLayer[] {
  if (!kit) return [];
  if (note === 35) {
    return hitLayers(36, Math.max(64, velocity - 6)).map((layer) => ({
      ...layer,
      playback: layer.playback * 0.9,
      gain: layer.gain * 0.8,
    }));
  }
  const vel = Math.max(1, Math.min(127, Math.round(velocity)));
  const layers = kit.zones
    .filter((zone) => note >= zone.keyLo && note <= zone.keyHi && vel >= zone.velLo && vel <= zone.velHi)
    .map((zone) => buildLayer(note, vel, zone));
  const seconds = (layer: HitLayer) => layer.pcm.length / layer.rate;
  const tightHat = note === 42 || note === 44 ? layers.filter((layer) => seconds(layer) >= 0.06 && seconds(layer) <= 0.19) : [];
  const body = tightHat.length ? tightHat : layers.filter((layer) => seconds(layer) >= 0.2);
  const pool = body.length ? body : layers;
  pool.sort((a, b) => b.gain - a.gain);
  return pool.slice(0, 1);
}

export function mixHit(mix: Float32Array, start: number, note: number, velocity: number, destRate: number): void {
  for (const layer of hitLayers(note, velocity)) {
    const step = (layer.rate * layer.playback) / destRate;
    for (let i = 0; i < layer.pcm.length / step && start + i < mix.length; i++) {
      const position = i * step;
      const index = Math.floor(position);
      const next = Math.min(layer.pcm.length - 1, index + 1);
      const sample = layer.pcm[index] + (layer.pcm[next] - layer.pcm[index]) * (position - index);
      mix[start + i] += sample * layer.gain;
    }
  }
}
