import type { Groove, Hit } from './types';

const PPQ = 480;

function varLen(value: number): number[] {
  let v = Math.max(0, Math.round(value));
  const bytes = [v & 0x7f];
  v >>= 7;
  while (v > 0) {
    bytes.unshift((v & 0x7f) | 0x80);
    v >>= 7;
  }
  return bytes;
}

function noteDuration(note: number): number {
  if (note === 49 || note === 57 || note === 52 || note === 55 || note === 59) return 960;
  if (note === 51 || note === 53) return 360;
  if (note === 46) return 240;
  if (note === 42 || note === 44 || note === 70) return 60;
  if (note === 37) return 40;
  return 120;
}

function hatPedal(hits: Hit[]): { tick: number; data: number[] }[] {
  const openness = new Map<number, number>();
  for (const hit of hits) {
    let value: number | null = null;
    if (hit.note === 42) value = hit.velocity > 96 ? 4 : hit.velocity > 70 ? 18 : 36;
    else if (hit.note === 44) value = 0;
    else if (hit.note === 46) value = 112;
    if (value === null) continue;
    const tick = Math.max(0, Math.round(hit.tick));
    openness.set(tick, Math.max(openness.get(tick) ?? 0, value));
  }
  return [...openness].map(([tick, value]) => ({ tick, data: [0xb9, 0x04, value] }));
}

function schedule(hits: Hit[]): { tick: number; data: number[] }[] {
  const byNote = new Map<number, Hit[]>();
  for (const hit of hits) {
    const list = byNote.get(hit.note) ?? [];
    list.push(hit);
    byNote.set(hit.note, list);
  }
  const events: { tick: number; data: number[] }[] = [];
  for (const [note, list] of byNote) {
    list.sort((a, b) => a.tick - b.tick);
    for (let i = 0; i < list.length; i++) {
      const on = Math.max(0, Math.round(list[i].tick));
      let off = on + noteDuration(note);
      if (i + 1 < list.length) off = Math.min(off, Math.round(list[i + 1].tick) - 1);
      if (off <= on) off = on + 1;
      const velocity = Math.max(1, Math.min(127, Math.round(list[i].velocity)));
      events.push({ tick: on, data: [0x99, note, velocity] });
      events.push({ tick: off, data: [0x89, note, 0] });
    }
  }
  return events;
}

function ascii(text: string): number[] {
  return Array.from(text)
    .slice(0, 80)
    .map((char) => char.charCodeAt(0) & 0x7f);
}

export function grooveToMidi(groove: Groove): Uint8Array {
  const events: { tick: number; data: number[] }[] = [];
  const mpq = Math.round(60_000_000 / groove.bpm);
  events.push({
    tick: 0,
    data: [0xff, 0x51, 0x03, (mpq >> 16) & 0xff, (mpq >> 8) & 0xff, mpq & 0xff],
  });
  events.push({
    tick: 0,
    data: [0xff, 0x58, 0x04, groove.beatsPerBar, 2, 24, 8],
  });
  const name = ascii(groove.name);
  events.push({ tick: 0, data: [0xff, 0x03, name.length, ...name] });
  events.push(...hatPedal(groove.hits));
  events.push(...schedule(groove.hits));
  const endTick = Math.max(groove.lengthTicks, ...events.map((event) => event.tick));
  events.push({ tick: endTick, data: [0xff, 0x2f, 0x00] });
  events.sort((a, b) => a.tick - b.tick);

  const track: number[] = [];
  let last = 0;
  for (const event of events) {
    track.push(...varLen(event.tick - last));
    track.push(...event.data);
    last = event.tick;
  }

  const header = [0x4d, 0x54, 0x68, 0x64, 0x00, 0x00, 0x00, 0x06, 0x00, 0x00, 0x00, 0x01, (PPQ >> 8) & 0xff, PPQ & 0xff];
  const length = track.length;
  const trackHead = [
    0x4d, 0x54, 0x72, 0x6b,
    (length >> 24) & 0xff,
    (length >> 16) & 0xff,
    (length >> 8) & 0xff,
    length & 0xff,
  ];
  return Uint8Array.from([...header, ...trackHead, ...track]);
}

export function libraryToMidi(grooves: Groove[], name: string): Uint8Array {
  if (grooves.length === 0) {
    return grooveToMidi({
      id: 'empty',
      name,
      section: 'verse',
      variation: 1,
      bars: 1,
      beatsPerBar: 4,
      bpm: 120,
      lengthTicks: 480,
      hits: [],
      blurb: '',
      role: 'loop',
    });
  }
  return grooveToMidi({
    ...grooves[0],
    name,
    hits: grooves.flatMap((groove, index) => {
      const offset = grooves.slice(0, index).reduce((sum, item) => sum + item.bars * item.beatsPerBar * PPQ, 0);
      return groove.hits
        .filter((hit) => hit.tick < groove.bars * groove.beatsPerBar * PPQ)
        .map((hit) => ({ ...hit, tick: hit.tick + offset }));
    }),
    bars: grooves.reduce((sum, groove) => sum + groove.bars, 0),
    lengthTicks: grooves.reduce((sum, groove) => sum + groove.bars * groove.beatsPerBar * PPQ, 0),
  });
}
