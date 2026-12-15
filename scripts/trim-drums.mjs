import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

const source = process.argv[2] ?? '/tmp/GeneralUser-GS.sf2';
const outPath = process.argv[3] ?? new URL('../assets/kit/general-user-room.sf2', import.meta.url).pathname;
const buf = readFileSync(source);
const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
const text = (offset, length) => buf.toString('latin1', offset, offset + length).replace(/\0+$/, '');
const u16 = (offset) => dv.getUint16(offset, true);
const i16 = (offset) => dv.getInt16(offset, true);
const u32 = (offset) => dv.getUint32(offset, true);

function find(id) {
  let offset = 12;
  while (offset + 8 <= buf.length) {
    const name = text(offset, 4);
    const size = u32(offset + 4);
    const data = offset + 8;
    if (name === 'LIST' && text(data, 4) === id) return { data: data + 4, end: data + size };
    offset = data + size + (size % 2);
  }
  throw new Error(`Missing LIST ${id}`);
}

function child(list, id) {
  let offset = list.data;
  while (offset + 8 <= list.end) {
    const name = text(offset, 4);
    const size = u32(offset + 4);
    if (name === id) return { data: offset + 8, size };
    offset += 8 + size + (size % 2);
  }
  throw new Error(`Missing ${id}`);
}

const pdta = find('pdta');
const sdta = find('sdta');
const smpl = child(sdta, 'smpl');
const phdr = child(pdta, 'phdr');
const pbag = child(pdta, 'pbag');
const pgen = child(pdta, 'pgen');
const inst = child(pdta, 'inst');
const ibag = child(pdta, 'ibag');
const igen = child(pdta, 'igen');
const shdr = child(pdta, 'shdr');

const presets = Array.from({ length: phdr.size / 38 }, (_, index) => {
  const offset = phdr.data + index * 38;
  return { name: text(offset, 20), preset: u16(offset + 20), bank: u16(offset + 22), bag: u16(offset + 24) };
});
const instruments = Array.from({ length: inst.size / 22 }, (_, index) => {
  const offset = inst.data + index * 22;
  return { name: text(offset, 20), bag: u16(offset + 20) };
});
const samples = Array.from({ length: shdr.size / 46 }, (_, index) => {
  const offset = shdr.data + index * 46;
  return {
    name: text(offset, 20),
    start: u32(offset + 20),
    end: u32(offset + 24),
    rate: u32(offset + 36),
    key: buf[offset + 40],
    correction: buf[offset + 41] > 127 ? buf[offset + 41] - 256 : buf[offset + 41],
    type: u16(offset + 44),
  };
});

function generators(table, from, to) {
  const values = {};
  for (let index = from; index < to; index++) {
    const offset = table.data + index * 4;
    values[u16(offset)] = { amount: i16(offset + 2), lo: buf[offset + 2], hi: buf[offset + 3] };
  }
  return values;
}

function bags(table, index) {
  const offset = table.data + index * 4;
  return [u16(offset), u16(table.data + (index + 1) * 4)];
}

const presetNumber = Number(process.argv[4] ?? 8);
const kitName = process.argv[5] ?? 'Room Kit';
const room = presets.findIndex((preset) => preset.bank === 128 && preset.preset === presetNumber);
if (room < 0) throw new Error(`Kit ${presetNumber} not found`);

const slices = new Map();
const zones = [];

function addSlice(sampleId, start, end) {
  const key = `${sampleId}:${start}:${end}`;
  const existing = slices.get(key);
  if (existing !== undefined) return existing;
  const id = slices.size;
  slices.set(key, id);
  return id;
}

for (let bag = presets[room].bag; bag < presets[room + 1].bag; bag++) {
  const [from, to] = bags(pbag, bag);
  const presetGens = generators(pgen, from, to);
  if (!presetGens[41]) continue;
  const instrumentIndex = presetGens[41].amount;
  const instrument = instruments[instrumentIndex];
  let global = {};
  for (let ib = instrument.bag; ib < instruments[instrumentIndex + 1].bag; ib++) {
    const [g0, g1] = bags(ibag, ib);
    const local = generators(igen, g0, g1);
    if (!local[53]) {
      global = { ...global, ...local };
      continue;
    }
    const zone = { ...global, ...local };
    const sample = samples[zone[53].amount];
    if (!sample || sample.type !== 1) continue;
    const keyLo = Math.max(zone[43]?.lo ?? 0, presetGens[43]?.lo ?? 0);
    const keyHi = Math.min(zone[43]?.hi ?? 127, presetGens[43]?.hi ?? 127);
    const velLo = Math.max(zone[44]?.lo ?? 0, presetGens[44]?.lo ?? 0);
    const velHi = Math.min(zone[44]?.hi ?? 127, presetGens[44]?.hi ?? 127);
    if (keyLo > keyHi || velLo > velHi) continue;
    const start = sample.start + (zone[0]?.amount ?? 0) + (zone[4]?.amount ?? 0) * 32768;
    const end = sample.end + (zone[1]?.amount ?? 0) + (zone[12]?.amount ?? 0) * 32768;
    if (end - start < 16) continue;
    const filter = Math.max(1500, Math.min(13500, (zone[8]?.amount ?? 13500) + (presetGens[8]?.amount ?? 0)));
    zones.push({
      keyLo,
      keyHi,
      velLo,
      velHi,
      sample: addSlice(zone[53].amount, start, end),
      attenuation: (zone[48]?.amount ?? 0) + (presetGens[48]?.amount ?? 0) + 50,
      pan: (zone[17]?.amount ?? 0) + (presetGens[17]?.amount ?? 0),
      coarse: (zone[51]?.amount ?? 0) + (presetGens[51]?.amount ?? 0),
      fine: (zone[52]?.amount ?? 0) + (presetGens[52]?.amount ?? 0),
      scale: zone[56]?.amount ?? 100,
      exclusive: zone[57]?.amount ?? 0,
      root: zone[58]?.amount ?? sample.key,
      correction: sample.correction,
      filter,
      modes: zone[54]?.amount ?? 0,
      rate: sample.rate,
      pcmStart: start,
      pcmEnd: end,
    });
  }
}

const ordered = [...slices.keys()];
const pcmParts = [];
const headers = [];
let cursor = 0;
for (const key of ordered) {
  const [, startText, endText] = key.split(':');
  const start = Number(startText);
  const end = Number(endText);
  const length = end - start;
  const pcm = Buffer.alloc((length + 46) * 2);
  for (let index = 0; index < length; index++) {
    pcm.writeInt16LE(dv.getInt16(smpl.data + (start + index) * 2, true), index * 2);
  }
  headers.push({ start: cursor, end: cursor + length, rate: zones.find((zone) => slices.get(`${key}`) === zone.sample).rate });
  pcmParts.push(pcm);
  cursor += length + 46;
}

function word(op, amount) {
  const data = Buffer.alloc(4);
  data.writeUInt16LE(op, 0);
  data.writeInt16LE(amount, 2);
  return data;
}

function span(op, lo, hi) {
  const data = Buffer.alloc(4);
  data.writeUInt16LE(op, 0);
  data.writeUInt8(lo, 2);
  data.writeUInt8(hi, 3);
  return data;
}

function name38(name, preset, bank, bag) {
  const data = Buffer.alloc(38);
  data.write(name, 0, 20, 'latin1');
  data.writeUInt16LE(preset, 20);
  data.writeUInt16LE(bank, 22);
  data.writeUInt16LE(bag, 24);
  return data;
}

function name22(name, bag) {
  const data = Buffer.alloc(22);
  data.write(name, 0, 20, 'latin1');
  data.writeUInt16LE(bag, 20);
  return data;
}

const zoneGens = zones.map((zone) => {
  const parts = [span(43, zone.keyLo, zone.keyHi), span(44, zone.velLo, zone.velHi), word(48, zone.attenuation), word(56, zone.scale), word(58, zone.root)];
  if (zone.pan) parts.push(word(17, zone.pan));
  if (zone.coarse) parts.push(word(51, zone.coarse));
  if (zone.fine) parts.push(word(52, zone.fine));
  if (zone.exclusive) parts.push(word(57, zone.exclusive));
  if (zone.filter < 13000) parts.push(word(8, zone.filter));
  if (zone.modes) parts.push(word(54, zone.modes));
  parts.push(word(53, zone.sample));
  return Buffer.concat(parts);
});

let genCursor = 0;
const ibagData = Buffer.concat(
  zoneGens.map((gens) => {
    const bag = Buffer.alloc(4);
    bag.writeUInt16LE(genCursor, 0);
    genCursor += gens.length / 4;
    return bag;
  }),
);

const shdrData = Buffer.concat([
  ...headers.map((header, index) => {
    const data = Buffer.alloc(46);
    data.write(`s${index}`, 0, 20, 'latin1');
    data.writeUInt32LE(header.start, 20);
    data.writeUInt32LE(header.end, 24);
    data.writeUInt32LE(header.start, 28);
    data.writeUInt32LE(header.start + 1, 32);
    data.writeUInt32LE(header.rate, 36);
    data.writeUInt8(60, 40);
    data.writeUInt16LE(1, 44);
    return data;
  }),
  Buffer.alloc(46),
]);
shdrData.write('EOS', shdrData.length - 46, 'latin1');

function chunk(id, data) {
  const head = Buffer.alloc(8);
  head.write(id, 0, 4, 'latin1');
  head.writeUInt32LE(data.length, 4);
  const pad = data.length % 2 ? Buffer.from([0]) : Buffer.alloc(0);
  return Buffer.concat([head, data, pad]);
}

function list(type, data) {
  return chunk('LIST', Buffer.concat([Buffer.from(type, 'latin1'), data]));
}

const z = (value) => Buffer.from(`${value}\0`, 'latin1');
const ifil = Buffer.alloc(4);
ifil.writeUInt16LE(2, 0);
ifil.writeUInt16LE(1, 2);
const info = list(
  'INFO',
  Buffer.concat([
    chunk('ifil', ifil),
    chunk('isng', Buffer.from('EMU8000\0', 'latin1')),
    chunk('INAM', z(`Groovewright ${kitName}`)),
    chunk('IENG', z('S. Christian Collins')),
    chunk('ICMT', z(`${kitName} extracted from GeneralUser GS for in-app audition. The soundfont remains a GeneralUser GS derivative.`)),
  ]),
);
const sampleData = list('sdta', chunk('smpl', Buffer.concat(pcmParts)));
const tables = list(
  'pdta',
  Buffer.concat([
    chunk('phdr', Buffer.concat([name38(kitName, 0, 128, 0), name38('EOP', 0, 0, 1)])),
    chunk('pbag', Buffer.from([0, 0, 0, 0])),
    chunk('pmod', Buffer.alloc(10)),
    chunk('pgen', word(41, 0)),
    chunk('inst', Buffer.concat([name22(kitName, 0), name22('EOI', zones.length)])),
    chunk('ibag', ibagData),
    chunk('imod', Buffer.alloc(10)),
    chunk('igen', Buffer.concat(zoneGens)),
    chunk('shdr', shdrData),
  ]),
);
const body = Buffer.concat([Buffer.from('sfbk', 'latin1'), info, sampleData, tables]);
const riff = Buffer.alloc(8);
riff.write('RIFF', 0, 'latin1');
riff.writeUInt32LE(body.length, 4);
mkdirSync(dirname(outPath), { recursive: true });
writeFileSync(outPath, Buffer.concat([riff, body]));

let peak = 0;
const kick = zones.find((zone) => zone.keyLo <= 36 && zone.keyHi >= 36 && zone.velLo <= 120 && zone.velHi >= 120);
const kickPcm = pcmParts[kick.sample];
for (let index = 0; index < kickPcm.length; index += 2) peak = Math.max(peak, Math.abs(kickPcm.readInt16LE(index)));
console.log(`zones ${zones.length}, samples ${headers.length}, ${(body.length / 1024 / 1024).toFixed(2)} MB, kick peak ${peak}`);
