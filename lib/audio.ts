import { SAMPLE_RATE, voiceSample } from './kit';
import { hitLayers, kitLoaded, mixHit } from './soundfont';
import type { Groove } from './types';

function mixSample(mix: Float32Array, start: number, note: number, amp: number) {
  if (kitLoaded()) {
    mixHit(mix, start, note, Math.round(amp * 127), SAMPLE_RATE);
    return;
  }
  const sample = voiceSample(note);
  const gain = Math.pow(Math.max(0, amp), 1.15);
  for (let i = 0; i < sample.length && start + i < mix.length; i++) mix[start + i] += sample[i] * gain;
}

export function renderGrooves(grooves: Groove[]): Float32Array {
  let total = 0;
  const spans = grooves.map((groove) => {
    const start = total;
    const seconds = (groove.lengthTicks / 480) * (60 / groove.bpm);
    const len = Math.max(1, Math.ceil(seconds * SAMPLE_RATE));
    total += len;
    return { groove, start };
  });
  const mix = new Float32Array(total + Math.floor(SAMPLE_RATE * 2));
  for (const span of spans) {
    const samplesPerTick = (SAMPLE_RATE * 60) / span.groove.bpm / 480;
    for (const hit of span.groove.hits) {
      const at = span.start + Math.max(0, Math.round(hit.tick * samplesPerTick));
      mixSample(mix, at, hit.note, hit.velocity / 127);
    }
  }
  for (let i = 0; i < mix.length; i++) mix[i] = Math.tanh(mix[i] * (kitLoaded() ? 0.9 : 1.05));
  return mix;
}

export function encodeWav(samples: Float32Array, sampleRate = SAMPLE_RATE): Uint8Array {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);
  const write = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i));
  };
  write(0, 'RIFF');
  view.setUint32(4, 36 + samples.length * 2, true);
  write(8, 'WAVE');
  write(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  write(36, 'data');
  view.setUint32(40, samples.length * 2, true);
  let offset = 44;
  for (let i = 0; i < samples.length; i++) {
    const sample = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
    offset += 2;
  }
  return new Uint8Array(buffer);
}

export const PREVIEW_RATE = SAMPLE_RATE;
