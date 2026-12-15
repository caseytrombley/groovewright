import { ALL_SECTIONS } from './brief';
import { getCatalog } from './catalog';
import { getDrummer, type Drummer } from './drummers';
import { clamp, mulberry32 } from './rng';
import { getStyle, type Pattern, type PatternKind, type Style } from './styles';
import {
  NOTE,
  type Brief,
  type Groove,
  type Hit,
  type HumAnalysis,
  type HumMode,
  type Library,
  type Pocket,
  type SectionId,
  type TapPerformance,
  type VoiceName,
} from './types';

const VEL: Record<VoiceName, number> = {
  kick: 104,
  snare: 114,
  sidestick: 82,
  ghost: 32,
  hat: 74,
  hatOpen: 88,
  hatPedal: 46,
  ride: 86,
  bell: 98,
  crash: 112,
  tomH: 104,
  tomM: 106,
  tomL: 110,
  tamb: 62,
  shaker: 56,
  cowbell: 92,
  clap: 102,
};

const VARIATION_BLURB = ['Main pocket', 'Kick phrase', 'Busier conversation', 'More air'];
const FILL_BLURB = [
  'Snare eights into the crash',
  'Sixteenth-note handoff',
  'Tom run',
  'Triplet toms',
  'Linear kick and snare',
  'Floor tom call',
  'Short buzz',
  'One tom, then room',
];

function sectionLabel(id: SectionId): string {
  return ALL_SECTIONS.find((section) => section.id === id)?.label ?? id;
}

function patternToHits(pattern: Pattern, bars: number, style: Style): Hit[] {
  const ticksPerBar = style.beatsPerBar * 480;
  const ticksPerStep = ticksPerBar / style.stepsPerBar;
  const hits: Hit[] = [];
  for (const [voice, raw] of Object.entries(pattern) as [VoiceName, string | undefined][]) {
    if (!raw) continue;
    const cell = raw.replace(/\s/g, '');
    const total = style.stepsPerBar * bars;
    for (let i = 0; i < total; i++) {
      const ch = cell[i % cell.length];
      if (!ch || ch === '.') continue;
      let velocity = VEL[voice];
      let note: number = NOTE[voice];
      if (ch >= '1' && ch <= '9') velocity = Number(ch) * 14;
      else if (ch === 'X') velocity = Math.min(127, velocity + 18);
      else if (ch === 'o' && (voice === 'hat' || voice === 'hatOpen')) note = NOTE.hatOpen;
      else if (ch !== 'x' && ch !== 'o') continue;
      hits.push({ tick: Math.round(i * ticksPerStep), note, velocity });
    }
  }
  return hits;
}

function dedupe(hits: Hit[]): Hit[] {
  const map = new Map<string, Hit>();
  for (const hit of hits) {
    const key = `${hit.note}:${Math.round(hit.tick / 12)}`;
    const prev = map.get(key);
    if (!prev || hit.velocity > prev.velocity) map.set(key, { ...hit });
  }
  return [...map.values()].sort((a, b) => a.tick - b.tick || a.note - b.note);
}

function vary(hits: Hit[], variation: number, style: Style): Hit[] {
  if (style.lockGroove) return hits;
  const kind = (variation - 1) % 4;
  if (kind === 0) return hits;
  const step = (style.beatsPerBar * 480) / style.stepsPerBar;
  if (kind === 1) {
    let kick = 0;
    return hits.map((hit) => {
      if (hit.note !== NOTE.kick) return hit;
      kick += 1;
      return kick % 2 === 0 ? { ...hit, tick: hit.tick + step } : hit;
    });
  }
  if (kind === 2) {
    const added: Hit[] = [];
    hits.forEach((hit, index) => {
      if (hit.note === NOTE.kick && index % 2 === 1) {
        added.push({ ...hit, tick: hit.tick + step, velocity: Math.round(hit.velocity * 0.86) });
      }
    });
    return [...hits, ...added];
  }
  return hits.filter((hit) => {
    const pos = hit.tick % 480;
    const onGrid = pos < 40 || Math.abs(pos - 240) < 40;
    if (hit.note === NOTE.hat || hit.note === NOTE.ride || hit.note === NOTE.tamb || hit.note === NOTE.kick) return onGrid;
    return hit.velocity > 48;
  });
}

function countIn(style: Style): Hit[] {
  return Array.from({ length: style.beatsPerBar }, (_, beat) => ({
    tick: beat * 480,
    note: NOTE.sidestick,
    velocity: beat === style.beatsPerBar - 1 ? 112 : 84,
  }));
}

function hitsFromTap(tap: TapPerformance, bars: number): Hit[] {
  const ticksPerBar = tap.beatsPerBar * 480;
  const maxTick = tap.hits.reduce((max, hit) => Math.max(max, hit.tick), 0);
  const recorded = Math.max(1, Math.ceil((maxTick + 1) / ticksPerBar));
  const hits: Hit[] = [];
  for (let bar = 0; bar < bars; bar++) {
    const sourceBar = bar % recorded;
    for (const hit of tap.hits) {
      if (Math.floor(hit.tick / ticksPerBar) !== sourceBar) continue;
      hits.push({
        tick: bar * ticksPerBar + (hit.tick % ticksPerBar),
        note: hit.note ?? NOTE[hit.voice],
        velocity: hit.velocity ?? VEL[hit.voice],
      });
    }
  }
  return hits;
}

function applyDrummer(
  hits: Hit[],
  style: Style,
  drummer: Drummer,
  bars: number,
  section: SectionId,
  rng: () => number,
): Hit[] {
  if (section === 'countin' || section === 'fill') return hits;
  let next = hits.map((hit) => ({ ...hit }));
  const ticksPerBar = style.beatsPerBar * 480;
  const step = ticksPerBar / style.stepsPerBar;
  const existingGhosts = next.filter((hit) => hit.note === NOTE.snare && hit.velocity < 70).length;
  const ghostProb = drummer.ghostAmount * 0.5 * drummer.density * (existingGhosts > bars * 3 ? 0.22 : 1);
  const stepsPerBeat = style.stepsPerBar / style.beatsPerBar;
  if (!style.spareGhosts && ghostProb > 0.04) {
    for (let i = 0; i < style.stepsPerBar * bars; i++) {
      if (i % stepsPerBeat === 0) continue;
      if (rng() > ghostProb) continue;
      const tick = Math.round(i * step);
      const busy = next.some((hit) => hit.note === NOTE.snare && Math.abs(hit.tick - tick) < step * 0.45);
      if (busy) continue;
      next.push({ tick, note: NOTE.snare, velocity: 22 + rng() * 24 });
    }
  }
  if (drummer.linear > 0 && !style.lockGroove) {
    const snares = next.filter((hit) => hit.note === NOTE.snare && hit.velocity > 85).map((hit) => hit.tick);
    next = next.map((hit) => {
      if (hit.note !== NOTE.kick) return hit;
      const clash = snares.some((tick) => Math.abs(tick - hit.tick) < 28);
      return clash && rng() < drummer.linear ? { ...hit, tick: hit.tick + step } : hit;
    });
  }
  if (!style.spareGhosts && !style.preserveOpens && drummer.hatOpenChance > 0 && section !== 'bridge' && section !== 'breakdown') {
    for (const snare of next.filter((hit) => hit.note === NOTE.snare && hit.velocity > 92)) {
      if (rng() < drummer.hatOpenChance * 0.45) {
        next.push({ tick: Math.max(0, snare.tick - step), note: NOTE.hatOpen, velocity: 74 });
      }
    }
  }
  if (drummer.flamChance > 0) {
    for (const snare of next.filter((hit) => hit.note === NOTE.snare && hit.velocity > 96)) {
      if (rng() < drummer.flamChance) {
        next.push({ tick: Math.max(0, snare.tick - 16), note: NOTE.snare, velocity: 68 });
      }
    }
  }
  return next;
}

function voiceTheKit(
  hits: Hit[],
  style: Style,
  drummer: Drummer,
  bars: number,
  section: SectionId,
  rng: () => number,
): Hit[] {
  if (section === 'countin' || section === 'fill') return hits;
  const ticksPerBar = style.beatsPerBar * 480;
  const step = ticksPerBar / style.stepsPerBar;
  const stepsPerBeat = style.stepsPerBar / style.beatsPerBar;
  let next = hits.map((hit) => ({ ...hit }));

  next = next.map((hit) => {
    if (hit.note !== NOTE.hat && hit.note !== NOTE.ride && hit.note !== NOTE.bell) return hit;
    const place = Math.round(((hit.tick % 480) + 480) % 480 / step) % stepsPerBeat;
    if (place === 0) return { ...hit, velocity: clamp(Math.min(Math.max(hit.velocity, hit.note === NOTE.hat ? 78 : hit.velocity), 90), 1, 127) };
    if (place === Math.floor(stepsPerBeat / 2)) return { ...hit, velocity: clamp(Math.round(hit.velocity * 0.62), 32, 70) };
    return { ...hit, velocity: clamp(Math.round(hit.velocity * 0.52), 28, 58) };
  });

  next = next.map((hit) => {
    if (hit.note === NOTE.snare && hit.velocity < 36) return { ...hit, velocity: 42 };
    if (hit.note !== NOTE.kick) return hit;
    const onDownbeat = ((hit.tick % 480) + 480) % 480 < 30;
    if (!onDownbeat) return { ...hit, note: 35, velocity: clamp(Math.min(hit.velocity, 98), 74, 98) };
    return hit;
  });

  if (section === 'chorus' || section === 'prechorus') {
    next = next.map((hit) => {
      const onBeat = ((hit.tick % 480) + 480) % 480 < 36;
      if (hit.note === NOTE.snare && hit.velocity > 100 && onBeat) return { ...hit, note: 40 };
      return hit;
    });
  }

  const riding = next.some((hit) => hit.note === NOTE.ride) && !next.some((hit) => hit.note === NOTE.hat);
  if (!style.spareGhosts && !style.preserveOpens && !riding && stepsPerBeat >= 4 && section !== 'bridge' && section !== 'breakdown' && section !== 'prechorus') {
    for (let bar = 0; bar < bars; bar++) {
      const beat = Math.min(3, style.beatsPerBar - 1);
      if (beat < 1) continue;
      const tick = Math.round(bar * ticksPerBar + beat * 480 - step);
      if (tick < 0) continue;
      const existing = next.find((hit) => (hit.note === NOTE.hat || hit.note === NOTE.hatOpen) && Math.abs(hit.tick - tick) < 12);
      if (existing) {
        existing.note = NOTE.hatOpen;
        existing.velocity = 76;
      } else next.push({ tick, note: NOTE.hatOpen, velocity: 74 });
    }
  }

  if (stepsPerBeat === 4) {
    next = next.flatMap((hit) => {
      if (hit.note !== NOTE.ride) return [hit];
      const pos = ((hit.tick % 480) + 480) % 480;
      if (pos < 40) return [{ ...hit, velocity: Math.min(hit.velocity, 82) }];
      if (Math.abs(pos - 240) < 40) return [{ ...hit, velocity: 56 }];
      return [];
    });
  }

  const opens = next.filter((hit) => hit.note === NOTE.hatOpen);
  if (!style.preserveOpens && opens.length > bars) {
    const drop = new Set<Hit>();
    for (let bar = 0; bar < bars; bar++) {
      const inBar = opens
        .filter((hit) => hit.tick >= bar * ticksPerBar && hit.tick < (bar + 1) * ticksPerBar)
        .sort((a, b) => a.tick - b.tick);
      inBar.slice(0, -1).forEach((hit) => drop.add(hit));
    }
    next = next.filter((hit) => !drop.has(hit));
  }

  if (!style.spareGhosts && drummer.ghostAmount > 0.2 && stepsPerBeat >= 4) {
    for (let bar = 0; bar < bars; bar++) {
      for (let beat = 0; beat < style.beatsPerBar; beat++) {
        if (beat % 2 === 1) continue;
        for (const place of [1, 3]) {
          if (rng() > drummer.ghostAmount * 0.9) continue;
          const tick = Math.round(bar * ticksPerBar + beat * 480 + place * step);
          const accent = next.some(
            (hit) => (hit.note === NOTE.snare || hit.note === 40) && Math.abs(hit.tick - tick) < step * 0.4 && hit.velocity > 70,
          );
          if (accent) continue;
          const ghost = next.find((hit) => hit.note === NOTE.snare && Math.abs(hit.tick - tick) < 10);
          const velocity = 44 + Math.round(rng() * 10);
          if (ghost) {
            if (ghost.velocity < 70) ghost.velocity = velocity;
          } else next.push({ tick, note: NOTE.snare, velocity });
        }
      }
    }
  }

  next = next.filter((hit) => hit.note !== NOTE.hatPedal);

  if ((section === 'chorus' || section === 'prechorus') && style.beatsPerBar === 4) {
    if (!next.some((hit) => hit.note === NOTE.crash && hit.tick < 40)) next.push({ tick: 0, note: NOTE.crash, velocity: 90 });
  }
  if (bars >= 4 && style.beatsPerBar === 4 && (section === 'verse' || section === 'chorus' || section === 'prechorus')) {
    const last = (bars - 1) * ticksPerBar;
    const beat4 = last + 3 * 480;
    next.push({ tick: beat4 + Math.round(step), note: 50, velocity: 90 });
    next.push({ tick: beat4 + Math.round(step * 2), note: 47, velocity: 96 });
    next.push({ tick: beat4 + Math.round(step * 3), note: 43, velocity: 102 });
    next.push({ tick: last + 480, note: 40, velocity: 108 });
  }

  return next;
}

function orchestrate(
  hits: Hit[],
  section: SectionId,
  style: Style,
  drummer: Drummer,
  variation: number,
  bars: number,
): Hit[] {
  if (section === 'countin' || section === 'fill') return hits;
  let next = hits.map((hit) => ({ ...hit }));
  const ticksPerBar = style.beatsPerBar * 480;
  const span = bars * ticksPerBar;

  if (section === 'chorus') {
    if (drummer.preferRideChorus || style.chorusRide) {
      next = next.map((hit) => (hit.note === NOTE.hat ? { ...hit, note: NOTE.ride, velocity: hit.velocity + 4 } : hit));
    }
    next = next.map((hit) => ({ ...hit, velocity: Math.min(127, hit.velocity * 1.06) }));
    if (variation === 1 || drummer.crashHappy > 0.5) {
      next.push({ tick: 0, note: NOTE.crash, velocity: 112 });
    }
  }

  if (section === 'intro') {
    next = next.filter((hit) => hit.note !== NOTE.crash).map((hit) => ({ ...hit, velocity: hit.velocity * 0.88 }));
    if (variation === 1) next.push({ tick: 0, note: NOTE.crash, velocity: 96 });
  }

  if (section === 'bridge' || section === 'breakdown') {
    next = next
      .filter((hit) => {
        if (hit.note !== NOTE.kick) return true;
        const pos = (hit.tick % 480);
        return pos < 40;
      })
      .map((hit) => {
        if (hit.note === NOTE.snare && hit.velocity > 80) return { ...hit, note: NOTE.sidestick, velocity: 78 };
        if (hit.note === NOTE.hat) return { ...hit, velocity: hit.velocity * 0.8 };
        return hit;
      });
  }

  if (section === 'prechorus') {
    for (let bar = 0; bar < bars; bar++) {
      for (let beat = 0; beat < style.beatsPerBar; beat++) {
        next.push({ tick: bar * ticksPerBar + beat * 480 + 240, note: NOTE.hatOpen, velocity: 68 + bar * 6 });
      }
    }
    const last = (bars - 1) * ticksPerBar;
    for (let i = 0; i < style.beatsPerBar * 2; i++) {
      next.push({ tick: last + i * 240, note: NOTE.snare, velocity: 64 + i * 7 });
    }
  }

  if (section === 'outro') {
    next = next.map((hit) => ({ ...hit, velocity: hit.velocity * (1 - (hit.tick / span) * 0.28) }));
    next.push({ tick: span, note: NOTE.kick, velocity: 120 });
    next.push({ tick: span, note: NOTE.crash, velocity: 116 });
  }

  return next;
}

function shapeWithHum(
  hits: Hit[],
  hum: HumAnalysis,
  bars: number,
  style: Style,
  bpm: number,
  mode: HumMode,
  contourOnly: boolean,
): Hit[] {
  const span = bars * style.beatsPerBar * 480;
  let next = hits.map((hit) => ({ ...hit }));
  const onsets = mode === 'beat' ? hum.onsets : hum.noteOnsets;
  if (!contourOnly && onsets.length && mode === 'beat') {
    next = next.filter((hit) => hit.note !== NOTE.kick && !(hit.note === NOTE.snare && hit.velocity > 75));
  }
  if (!contourOnly && onsets.length) {
    const phrase = Math.max(hum.durationSec, onsets[onsets.length - 1] + 0.05, 0.2);
    const grooveSeconds = (bars * style.beatsPerBar * 60) / bpm;
    const ticksPerSec = (bpm / 60) * 480;
    const step = (style.beatsPerBar * 480) / style.stepsPerBar;
    for (const onset of onsets) {
      const looped = ((onset % phrase) / phrase) * grooveSeconds;
      let tick = Math.round(Math.round((looped * ticksPerSec) / step) * step);
      tick = clamp(tick, 0, Math.max(0, span - 1));
      const beat = (tick / 480) % style.beatsPerBar;
      const frac = beat - Math.floor(beat);
      const nearBack = style.beatsPerBar === 4 && (Math.abs(beat - 1) < 0.22 || Math.abs(beat - 3) < 0.22);
      if (mode === 'beat') {
        if (frac < 0.18 && Math.floor(beat) % 2 === 0) next.push({ tick, note: NOTE.kick, velocity: 106 });
        else if (nearBack) next.push({ tick, note: NOTE.snare, velocity: 114 });
        else next.push({ tick, note: NOTE.hat, velocity: 76 });
      } else if (nearBack) {
        const snare = next.find((hit) => hit.note === NOTE.snare && Math.abs(hit.tick - tick) < step);
        if (snare) snare.velocity = Math.min(127, snare.velocity + 14);
        else next.push({ tick, note: NOTE.snare, velocity: 104 });
      } else if (frac < 0.18) {
        const kick = next.find((hit) => hit.note === NOTE.kick && Math.abs(hit.tick - tick) < step);
        if (kick) kick.velocity = Math.min(127, kick.velocity + 10);
        else next.push({ tick, note: NOTE.kick, velocity: 98 });
      } else {
        next.push({ tick, note: NOTE.hat, velocity: 82 });
      }
    }
  }
  if (hum.contour.length) {
    next = next.map((hit) => {
      const index = Math.min(hum.contour.length - 1, Math.max(0, Math.floor((hit.tick / span) * hum.contour.length)));
      return { ...hit, velocity: clamp(hit.velocity * (0.8 + hum.contour[index] * 0.38), 1, 127) };
    });
  }
  return next;
}

function musicalSlots(key: keyof Pocket, beats: number, bars: number): { tick: number; note: number; velocity: number }[] {
  const slots: { tick: number; note: number; velocity: number }[] = [];
  const place = (bar: number, beat: number, subdiv: number, velocity: number, note: number) => {
    if (beat < 0 || beat >= beats) return;
    slots.push({ tick: (bar * beats + beat) * 480 + subdiv, note, velocity });
  };
  for (let bar = 0; bar < bars; bar++) {
    if (key === 'kick' && beats === 4) {
      place(bar, 0, 0, 116, NOTE.kick);
      place(bar, 2, 0, 108, NOTE.kick);
      place(bar, 0, 360, 96, NOTE.kick);
      place(bar, 2, 360, 96, NOTE.kick);
      place(bar, 1, 0, 104, NOTE.kick);
      place(bar, 3, 0, 104, NOTE.kick);
      place(bar, 1, 240, 90, NOTE.kick);
      place(bar, 3, 240, 90, NOTE.kick);
      place(bar, 0, 120, 82, NOTE.kick);
      place(bar, 2, 120, 82, NOTE.kick);
    } else if (key === 'snare' && beats === 4) {
      place(bar, 1, 0, 114, NOTE.snare);
      place(bar, 3, 0, 114, NOTE.snare);
      place(bar, 0, 360, 52, NOTE.snare);
      place(bar, 2, 360, 48, NOTE.snare);
      place(bar, 1, 120, 46, NOTE.snare);
      place(bar, 3, 120, 44, NOTE.snare);
      place(bar, 1, 240, 50, NOTE.snare);
      place(bar, 3, 240, 50, NOTE.snare);
      place(bar, 0, 120, 42, NOTE.snare);
      place(bar, 2, 120, 42, NOTE.snare);
    } else if (key === 'hat' && beats === 4) {
      for (let beat = 0; beat < 4; beat++) place(bar, beat, 0, 78, NOTE.hat);
      for (let beat = 0; beat < 4; beat++) place(bar, beat, 240, 70, NOTE.hat);
      for (let beat = 0; beat < 4; beat++) place(bar, beat, 120, 62, NOTE.hat);
      for (let beat = 0; beat < 4; beat++) place(bar, beat, 360, 58, NOTE.hat);
    } else if (key === 'kick' && beats === 3) {
      place(bar, 0, 0, 116, NOTE.kick);
      place(bar, 2, 0, 100, NOTE.kick);
      place(bar, 0, 240, 90, NOTE.kick);
      place(bar, 1, 0, 96, NOTE.kick);
      place(bar, 0, 120, 82, NOTE.kick);
      place(bar, 0, 360, 80, NOTE.kick);
    } else if (key === 'snare' && beats === 3) {
      place(bar, 1, 0, 110, NOTE.snare);
      place(bar, 2, 0, 108, NOTE.snare);
      place(bar, 0, 360, 48, NOTE.snare);
      place(bar, 1, 120, 44, NOTE.snare);
    } else if (key === 'hat' && beats === 3) {
      for (let beat = 0; beat < 3; beat++) place(bar, beat, 0, 78, NOTE.hat);
      for (let beat = 0; beat < 3; beat++) place(bar, beat, 240, 68, NOTE.hat);
      for (let beat = 0; beat < 3; beat++) place(bar, beat, 120, 60, NOTE.hat);
    } else {
      for (let beat = 0; beat < beats; beat++) place(bar, beat, 0, key === 'hat' ? 76 : 104, key === 'hat' ? NOTE.hat : key === 'snare' ? NOTE.snare : NOTE.kick);
      for (let beat = 0; beat < beats; beat++) place(bar, beat, 240, key === 'hat' ? 64 : 88, key === 'hat' ? NOTE.hat : key === 'snare' ? NOTE.snare : NOTE.kick);
    }
  }
  return slots;
}

function alignEntrance(hits: Hit[], beatsPerBar: number, bars: number, nudge = 0): Hit[] {
  const isBody = (note: number) => note === NOTE.kick || note === 35 || note === NOTE.snare || note === 40;
  const total = bars * beatsPerBar * 480;
  const body = hits.filter((hit) => isBody(hit.note));
  if (!body.length || total <= 0) return hits;
  const entrance = body.reduce((earliest, hit) => Math.min(earliest, hit.tick), total);
  const shift = entrance - nudge * 120;
  const turn = (tick: number) => ((tick - shift) % total + total) % total;
  return hits.filter((hit) => !isBody(hit.note)).concat(body.map((hit) => ({ ...hit, tick: turn(hit.tick) })));
}

function holdThePattern(hits: Hit[], beatsPerBar: number, bars: number): Hit[] {
  const isBody = (note: number) => note === NOTE.kick || note === 35 || note === NOTE.snare || note === 40;
  const barTicks = beatsPerBar * 480;
  const body = hits.filter((hit) => isBody(hit.note));
  const rest = hits.filter((hit) => !isBody(hit.note));
  const source = body.some((hit) => hit.tick < barTicks) ? 0 : Math.max(0, Math.floor((body[0]?.tick ?? 0) / barTicks));
  const pattern = body.filter((hit) => hit.tick >= source * barTicks && hit.tick < source * barTicks + barTicks);
  const stamped = pattern.flatMap((hit) =>
    Array.from({ length: bars }, (_, bar) => ({ ...hit, tick: bar * barTicks + (hit.tick - source * barTicks) })),
  );
  return rest.concat(stamped);
}

function steadyHats(hits: Hit[], beatsPerBar: number, bars: number): Hit[] {
  const body = hits.filter((hit) => hit.note !== NOTE.hat && hit.note !== NOTE.hatOpen && hit.note !== NOTE.hatPedal);
  const total = bars * beatsPerBar * 480;
  const hats: Hit[] = [];
  for (let tick = 0; tick < total; tick += 240) hats.push({ tick, note: NOTE.hat, velocity: tick % 480 === 0 ? 86 : 74 });
  return body.concat(hats);
}

function applyHatFeel(hits: Hit[], amount: number, beatsPerBar: number): Hit[] {
  const feel = Math.max(0, Math.min(100, amount || 0));
  if (feel <= 0) return hits;
  const hatTicks = hits.filter((hit) => hit.note === NOTE.hat || hit.note === NOTE.hatOpen).map((hit) => hit.tick);
  const ticks = new Set(hatTicks);
  const lastHat = hatTicks.reduce((max, tick) => Math.max(max, tick), 0);
  const openAt = (beat: number) => (beat === beatsPerBar - 1 ? 25 : beat % 2 === 1 ? 55 : 80);
  return hits.map((hit) => {
    if (hit.note !== NOTE.hat && hit.note !== NOTE.hatOpen) return hit;
    const pos = ((hit.tick % 480) + 480) % 480;
    const beat = Math.floor((hit.tick % (beatsPerBar * 480)) / 480);
    const choked = ticks.has(hit.tick + 240) || (hit.tick === lastHat && ticks.has(0));
    if (pos === 240 && choked && feel >= openAt(beat)) {
      return { ...hit, note: NOTE.hatOpen, velocity: Math.min(108, hit.velocity + 10) };
    }
    if (pos === 0) return { ...hit, note: NOTE.hat, velocity: Math.min(102, hit.velocity + Math.round(feel / 12)) };
    return { ...hit, note: NOTE.hat };
  });
}

function applyDensity(hits: Hit[], pocket: Pocket, style: Style, bars: number): Hit[] {
  let next = hits.map((hit) => ({ ...hit }));
  const ticksPerBar = style.beatsPerBar * 480;
  const step = Math.max(1, ticksPerBar / style.stepsPerBar);
  const span = bars * ticksPerBar;
  const voices: { key: keyof Pocket; match: (note: number) => boolean; note: number; velocity: number; grid: number }[] = [
    { key: 'kick', match: (note) => note === NOTE.kick || note === 35, note: NOTE.kick, velocity: 108, grid: 480 },
    { key: 'snare', match: (note) => note === NOTE.snare || note === 40, note: NOTE.snare, velocity: 112, grid: 480 },
    { key: 'hat', match: (note) => note === NOTE.hat || note === NOTE.hatOpen || note === NOTE.hatPedal, note: NOTE.hat, velocity: 84, grid: step },
  ];
  for (const voice of voices) {
    const amount = Math.max(0, Math.min(100, pocket[voice.key]));
    if (amount === 50) continue;
    if (amount < 50) {
      const mine = next.filter((hit) => voice.match(hit.note));
      const keepCount = Math.round(mine.length * (amount / 50));
      const kept = new Set([...mine].sort((a, b) => b.velocity - a.velocity || a.tick - b.tick).slice(0, keepCount));
      next = next.filter((hit) => !voice.match(hit.note) || kept.has(hit));
      continue;
    }
    const slots = musicalSlots(voice.key, style.beatsPerBar, bars);
    const extra = Math.max(1, Math.round(((amount - 50) / 50) * slots.length));
    let added = 0;
    for (const slot of slots) {
      if (added >= extra) break;
      if (slot.tick >= span) continue;
      if (next.some((hit) => voice.match(hit.note) && Math.abs(hit.tick - slot.tick) < 80)) continue;
      next.push({ tick: slot.tick, note: slot.note, velocity: slot.velocity });
      added += 1;
    }
  }
  return next;
}

function humanize(hits: Hit[], style: Style, drummer: Drummer, lengthTicks: number, rng: () => number): Hit[] {
  const straightEights = style.stepsPerBar / style.beatsPerBar === 4;
  return hits.map((hit) => {
    let tick = hit.tick + drummer.behindTicks;
    if (straightEights && style.swing > 0.505) {
      const pos = ((hit.tick % 480) + 480) % 480;
      if (Math.abs(pos - 240) <= 28) {
        const beatStart = hit.tick - pos;
        tick = beatStart + Math.round(480 * style.swing) + drummer.behindTicks;
      }
    }
    tick += (rng() - 0.5) * drummer.jitterTicks * 2;
    let velocity = hit.velocity + (rng() - 0.5) * drummer.velocityJitter;
    if (hit.note === NOTE.kick && hit.velocity > 80) velocity = Math.max(velocity, drummer.kickFloor);
    if ((hit.note === NOTE.snare || hit.note === 40) && hit.velocity > 85) velocity = Math.max(velocity, drummer.snareFloor);
    if (hit.note === NOTE.snare && hit.velocity < 70) velocity = Math.min(velocity, 58);
    return {
      tick: clamp(Math.round(tick), 0, lengthTicks),
      note: hit.note,
      velocity: clamp(Math.round(velocity), 1, 127),
    };
  });
}

function discoFill(index: number): Hit[] {
  const bar = 1920;
  const hits: Hit[] = [];
  for (let beat = 0; beat < 4; beat++) {
    hits.push({ tick: beat * 480, note: NOTE.kick, velocity: 112 });
    hits.push({ tick: beat * 480 + 240, note: NOTE.hatOpen, velocity: 86 });
    if (beat % 2 === 1) hits.push({ tick: beat * 480, note: NOTE.snare, velocity: 114 });
  }
  const start = index % 2 === 0 ? bar - 480 : bar - 960;
  const step = index % 3 === 0 ? 120 : 240;
  for (let tick = start; tick < bar; tick += step) {
    hits.push({ tick, note: NOTE.snare, velocity: 72 + Math.round(((tick - start) / Math.max(1, bar - start)) * 44) });
  }
  hits.push({ tick: bar, note: NOTE.crash, velocity: 104 });
  hits.push({ tick: bar, note: NOTE.kick, velocity: 118 });
  return hits;
}

function bapFill(index: number): Hit[] {
  const bar = 1920;
  const hits: Hit[] = [];
  hits.push({ tick: 0, note: NOTE.kick, velocity: 108 });
  for (let beat = 0; beat < 4; beat++) {
    hits.push({ tick: beat * 480, note: NOTE.hat, velocity: 72 });
    hits.push({ tick: beat * 480 + 240, note: NOTE.hat, velocity: 48 });
    if (beat % 2 === 1) hits.push({ tick: beat * 480, note: NOTE.snare, velocity: 116 });
  }
  const kind = index % 4;
  if (kind === 0) {
    for (let i = 0; i < 4; i++) hits.push({ tick: 1440 + i * 120, note: NOTE.snare, velocity: 78 + i * 10 });
  } else if (kind === 1) {
    hits.push({ tick: 1440, note: NOTE.kick, velocity: 102 });
    hits.push({ tick: 1680, note: NOTE.snare, velocity: 114 });
    hits.push({ tick: 1800, note: NOTE.kick, velocity: 96 });
  } else if (kind === 2) {
    for (let i = 0; i < 8; i++) hits.push({ tick: 1440 + i * 60, note: NOTE.snare, velocity: 64 + i * 7 });
  } else {
    hits.push({ tick: 960, note: NOTE.kick, velocity: 96 });
    hits.push({ tick: 1440, note: NOTE.snare, velocity: 104 });
    hits.push({ tick: 1680, note: NOTE.snare, velocity: 118 });
  }
  hits.push({ tick: bar, note: NOTE.kick, velocity: 114 });
  hits.push({ tick: bar, note: NOTE.snare, velocity: 120 });
  return hits;
}

function funkFill(index: number): Hit[] {
  const bar = 1920;
  const hits: Hit[] = [];
  const kind = index % 4;
  if (kind === 0) {
    for (let i = 0; i < 8; i++) {
      const note = i % 2 === 0 ? NOTE.kick : NOTE.snare;
      hits.push({ tick: bar - 960 + i * 120, note, velocity: note === NOTE.kick ? 100 : 90 + i * 3 });
    }
  } else if (kind === 1) {
    for (let i = 0; i < 8; i++) hits.push({ tick: bar - 480 + i * 60, note: NOTE.snare, velocity: i % 2 === 0 ? 48 : 70 + i * 6 });
  } else if (kind === 2) {
    const notes = [NOTE.kick, NOTE.snare, NOTE.kick, NOTE.tomH, NOTE.snare, NOTE.tomM, NOTE.snare, NOTE.tomL];
    notes.forEach((note, i) => hits.push({ tick: bar - 960 + i * 120, note, velocity: 88 + i * 4 }));
  } else {
    hits.push({ tick: bar - 960, note: NOTE.kick, velocity: 104 });
    hits.push({ tick: bar - 720, note: NOTE.snare, velocity: 70 });
    hits.push({ tick: bar - 480, note: NOTE.snare, velocity: 110 });
    hits.push({ tick: bar - 240, note: NOTE.kick, velocity: 98 });
    hits.push({ tick: bar - 120, note: NOTE.snare, velocity: 116 });
  }
  hits.push({ tick: bar, note: NOTE.kick, velocity: 116 });
  hits.push({ tick: bar, note: NOTE.crash, velocity: 102 });
  return hits;
}

function makeFill(index: number, style: Style, drummer: Drummer, rng: () => number): Hit[] {
  if (style.id === 'disco') return discoFill(index);
  if (style.id === 'hiphop' || style.id === 'nineties') return bapFill(index);
  if (style.id === 'funk' || style.id === 'soul' || style.id === 'motown') return funkFill(index);
  const bar = style.beatsPerBar * 480;
  const hits: Hit[] = [];
  const triplet = drummer.tripletFills || style.stepsPerBar / style.beatsPerBar === 3;
  const kind = index % 8;
  if (kind === 0) {
    const start = bar - 480 * Math.min(2, style.beatsPerBar);
    const count = Math.max(2, Math.floor((bar - start) / 240));
    for (let i = 0; i < count; i++) hits.push({ tick: start + i * 240, note: NOTE.snare, velocity: 72 + i * 8 });
  } else if (kind === 1) {
    const start = Math.max(0, bar - 480);
    for (let i = 0; i < 8; i++) hits.push({ tick: start + i * 60, note: NOTE.snare, velocity: 58 + i * 8 });
  } else if (kind === 2 || kind === 3) {
    const notes = [50, 48, 47, 45, 43, 41];
    const step = triplet || kind === 3 ? 160 : 240;
    let tick = Math.max(0, bar - step * notes.length);
    for (const note of notes) {
      if (tick < bar) hits.push({ tick, note, velocity: 98 + Math.round(rng() * 14) });
      tick += step;
    }
  } else if (kind === 4) {
    const start = bar - 480 * Math.min(2, style.beatsPerBar);
    for (let i = 0; i < 8; i++) {
      const note = i % 2 === 0 ? NOTE.kick : NOTE.snare;
      hits.push({ tick: start + i * 120, note, velocity: note === NOTE.kick ? 104 : 96 });
    }
  } else if (kind === 5) {
    hits.push({ tick: Math.max(0, bar - 960), note: 43, velocity: 110 });
    hits.push({ tick: Math.max(0, bar - 480), note: NOTE.snare, velocity: 114 });
    hits.push({ tick: Math.max(0, bar - 240), note: 41, velocity: 104 });
  } else if (kind === 6) {
    const start = Math.max(0, bar - 360);
    for (let i = 0; i < 6; i++) hits.push({ tick: start + i * 60, note: NOTE.snare, velocity: 78 + i * 7 });
    hits.push({ tick: Math.max(0, bar - 720), note: NOTE.kick, velocity: 108 });
  } else {
    hits.push({ tick: Math.max(0, bar - 480), note: NOTE.tomM, velocity: 102 });
    hits.push({ tick: Math.max(0, bar - 200), note: NOTE.sidestick, velocity: 72 });
  }
  hits.push({ tick: 0, note: style.chorusRide ? NOTE.ride : NOTE.hat, velocity: 64 });
  hits.push({ tick: bar, note: NOTE.crash, velocity: 114 });
  hits.push({ tick: bar, note: NOTE.kick, velocity: 116 });
  return hits;
}

function embedFill(groove: Groove, fill: Groove): Groove {
  const span = groove.bars * groove.beatsPerBar * 480;
  const fillSpan = fill.bars * fill.beatsPerBar * 480;
  if (span <= fillSpan) return groove;
  const cut = span - fillSpan;
  const hits = groove.hits.filter((hit) => hit.tick < cut).map((hit) => ({ ...hit }));
  for (const hit of fill.hits) {
    if (hit.tick >= fillSpan) continue;
    hits.push({ ...hit, tick: hit.tick + cut });
  }
  return { ...groove, hits };
}

function firstOf(grooves: Groove[], section: SectionId, variation: number): Groove | undefined {
  return grooves.find((groove) => groove.section === section && groove.variation === variation) ?? grooves.find((groove) => groove.section === section);
}

function buildForm(grooves: Groove[], style: Style, brief: Brief): Groove | null {
  const order: { section: SectionId; variation: number; fill?: boolean }[] = [
    { section: 'intro', variation: 1 },
    { section: 'verse', variation: 1, fill: true },
    { section: 'prechorus', variation: 1 },
    { section: 'chorus', variation: 1 },
    { section: 'verse', variation: 2 },
    { section: 'chorus', variation: 2 },
    { section: 'bridge', variation: 1 },
    { section: 'chorus', variation: 1 },
    { section: 'outro', variation: 1 },
  ];
  const fill = grooves.find((groove) => groove.section === 'fill');
  const parts: Groove[] = [];
  for (const step of order) {
    const groove = firstOf(grooves, step.section, step.variation);
    if (!groove) continue;
    parts.push(step.fill && fill ? embedFill(groove, fill) : groove);
  }
  if (!parts.length) return null;
  let offset = 0;
  const hits: Hit[] = [];
  let bars = 0;
  parts.forEach((part, index) => {
    const span = part.bars * part.beatsPerBar * 480;
    const last = index === parts.length - 1;
    for (const hit of part.hits) {
      if (!last && hit.tick >= span) continue;
      hits.push({ ...hit, tick: hit.tick + offset });
    }
    offset += last ? part.lengthTicks : span;
    bars += part.bars;
  });
  return {
    id: `form-${brief.seed.toString(36)}`,
    name: 'Song form',
    section: 'verse',
    variation: 0,
    bars,
    beatsPerBar: style.beatsPerBar,
    bpm: brief.bpm,
    lengthTicks: offset,
    hits,
    blurb: 'Intro through outro, with a fill at the end of the first verse.',
    role: 'form',
  };
}

function sourceLabel(tap?: TapPerformance | null, hum?: HumAnalysis | null): string {
  if (tap && hum) return 'Tapped beat and hummed phrase';
  if (tap) return 'Tapped beat';
  if (hum) return 'Hummed phrase';
  return 'Description';
}

const TIMEKEEPING = new Set<number>([NOTE.hat, NOTE.hatOpen, NOTE.hatPedal, NOTE.ride, NOTE.bell, NOTE.shaker, NOTE.tamb]);

function retimeGroove(groove: Groove, from: number, to: number): Groove {
  if (groove.section === 'countin') {
    return {
      ...groove,
      beatsPerBar: to,
      lengthTicks: to * 480,
      hits: Array.from({ length: to }, (_, beat) => ({
        tick: beat * 480,
        note: NOTE.sidestick,
        velocity: beat === to - 1 ? 112 : 84,
      })),
    };
  }
  const bars = Math.max(1, groove.bars);
  const fromBar = from * 480;
  const toBar = to * 480;
  const tailStart = bars * fromBar;
  const hits: Hit[] = [];
  for (let bar = 0; bar < bars; bar++) {
    const source = groove.hits.filter((hit) => hit.tick >= bar * fromBar && hit.tick < bar * fromBar + fromBar);
    for (const hit of source) {
      const beat = Math.floor((hit.tick - bar * fromBar) / 480);
      if (beat >= to) continue;
      hits.push({ ...hit, tick: bar * toBar + (hit.tick - bar * fromBar) });
    }
    if (to > from) {
      const pulse = source.filter((hit) => Math.floor((hit.tick - bar * fromBar) / 480) === 0 && TIMEKEEPING.has(hit.note));
      for (let beat = from; beat < to; beat++) {
        for (const hit of pulse) {
          hits.push({ ...hit, tick: bar * toBar + beat * 480 + (hit.tick - bar * fromBar) });
        }
      }
    }
    const lastStart = bar * toBar + (to - 1) * 480;
    const hasSnare = hits.some((hit) => (hit.note === NOTE.snare || hit.note === 40) && hit.velocity >= 70 && hit.tick >= lastStart && hit.tick < lastStart + 480);
    if (!hasSnare) {
      const donor = source
        .filter((hit) => Math.floor((hit.tick - bar * fromBar) / 480) >= to && (hit.note === NOTE.snare || hit.note === 40) && hit.velocity >= 70)
        .sort((a, b) => b.velocity - a.velocity)[0];
      hits.push(donor ? { ...donor, tick: lastStart + ((donor.tick - bar * fromBar) % 480) } : { tick: lastStart, note: NOTE.snare, velocity: 104 });
    }
  }
  for (const hit of groove.hits) {
    if (hit.tick < tailStart) continue;
    hits.push({ ...hit, tick: bars * toBar + (hit.tick - tailStart) });
  }
  const lengthTicks = bars * toBar + Math.max(0, groove.lengthTicks - tailStart);
  return { ...groove, beatsPerBar: to, lengthTicks, hits: dedupe(hits).filter((hit) => hit.tick <= lengthTicks) };
}

export function retimeLibrary(library: Library, beats: number): Library {
  const style = getStyle(library.brief.styleId);
  if (beats === style.beatsPerBar) return library;
  const grooves = library.grooves.map((groove) => retimeGroove(groove, style.beatsPerBar, beats));
  const voiced = { ...style, beatsPerBar: beats, stepsPerBar: Math.round((style.stepsPerBar / style.beatsPerBar) * beats) };
  return {
    ...library,
    summary: library.summary.replace(/· \d\/4$/, `· ${beats}/4`),
    grooves,
    form: library.form ? buildForm(grooves, voiced, library.brief) : null,
  };
}

export function generateLibrary(
  brief: Brief,
  performance?: { tap?: TapPerformance | null; hum?: HumAnalysis | null; humMode?: HumMode; pocket?: Pocket | null; voiceBeat?: boolean; beatsPerBar?: number },
): Library {
  const base = getStyle(brief.styleId);
  const sungMeter = performance?.beatsPerBar ?? base.beatsPerBar;
  const style = sungMeter === base.beatsPerBar ? base : { ...base, beatsPerBar: sungMeter, stepsPerBar: Math.round((base.stepsPerBar / base.beatsPerBar) * sungMeter) };
  const drummer = getDrummer(brief.drummerId);
  const catalog = brief.catalogId ? getCatalog(brief.catalogId) : undefined;
  const rng = mulberry32(brief.seed || 1);
  const grooves: Groove[] = [];
  let serial = 0;

  const push = (groove: Omit<Groove, 'beatsPerBar' | 'bpm' | 'role'> & { role?: Groove['role'] }) => {
    grooves.push({ ...groove, beatsPerBar: style.beatsPerBar, bpm: brief.bpm, role: groove.role ?? 'loop' });
  };

  for (const section of brief.sections) {
    if (section === 'fill') {
      for (let i = 0; i < 8; i++) {
        const lengthTicks = style.beatsPerBar * 480 + 480;
        const touch = { ...drummer, jitterTicks: Math.min(6, drummer.jitterTicks), behindTicks: Math.round(drummer.behindTicks * 0.35) };
        push({
          id: `g${(brief.seed || 1).toString(36)}-${serial++}`,
          name: `Fill ${i + 1}`,
          section,
          variation: i + 1,
          bars: 1,
          lengthTicks,
          hits: dedupe(humanize(dedupe(makeFill(i, style, drummer, rng)), style, touch, lengthTicks, rng)),
          blurb: FILL_BLURB[i],
        });
      }
      continue;
    }

    const bars = section === 'countin' ? 1 : section === 'prechorus' ? Math.min(4, brief.loopBars) : brief.loopBars;
    const variations = section === 'countin' ? 1 : brief.variations;
    for (let variation = 1; variation <= variations; variation++) {
      let hits: Hit[];
      if (section === 'countin') hits = countIn(style);
      else if (performance?.tap && performance.tap.hits.length) {
        hits = hitsFromTap(performance.tap, bars);
        const hasTop = hits.some((hit) => hit.note === NOTE.hat || hit.note === NOTE.ride || hit.note === NOTE.hatOpen);
        if (!hasTop && !performance?.voiceBeat) {
          hits = hits.concat(
            patternToHits(style.patterns.groove[0], bars, style).filter((hit) => hit.note === NOTE.hat || hit.note === NOTE.ride),
          );
        }
      } else if (catalog && section === 'verse') {
        hits = patternToHits(catalog.patterns[(variation - 1) % catalog.patterns.length], bars, style);
      } else {
        const kind: PatternKind = section === 'chorus' ? 'chorus' : section === 'intro' || section === 'bridge' || section === 'breakdown' ? 'sparse' : 'groove';
        const patterns = style.patterns[kind];
        hits = vary(patternToHits(patterns[(variation - 1) % patterns.length], bars, style), variation, style);
      }
      const played = Boolean(performance?.tap?.hits.length) || (Boolean(performance?.hum) && (performance?.humMode ?? 'tune') === 'beat');
      const faithful = Boolean(catalog) && section === 'verse' && !played;
      if (!faithful && !played) {
        hits = applyDrummer(hits, style, drummer, bars, section, rng);
        hits = orchestrate(hits, section, style, drummer, variation, bars);
        hits = voiceTheKit(hits, style, drummer, bars, section, rng);
      }
      if (performance?.hum && !performance.voiceBeat && section !== 'countin') {
        hits = shapeWithHum(hits, performance.hum, bars, style, brief.bpm, performance.humMode ?? 'tune', Boolean(performance.tap));
      }
      if (performance?.voiceBeat && section !== 'countin') {
        hits = alignEntrance(hits, style.beatsPerBar, bars, performance.pocket?.nudge ?? 0);
        hits = holdThePattern(hits, style.beatsPerBar, bars);
        hits = steadyHats(hits, style.beatsPerBar, bars);
      }
      if (performance?.pocket && section !== 'countin' && (played || performance.hum || performance.voiceBeat)) {
        hits = applyDensity(hits, performance.pocket, style, bars);
      }
      if (performance?.voiceBeat && section !== 'countin') hits = applyHatFeel(hits, performance.pocket?.humanize ?? 0, style.beatsPerBar);
      const lengthTicks = bars * style.beatsPerBar * 480 + (section === 'outro' ? 480 : 0);
      const touch = performance?.voiceBeat
        ? { ...drummer, behindTicks: 0, jitterTicks: 0, velocityJitter: 0 }
        : faithful
          ? { ...drummer, behindTicks: Math.min(drummer.behindTicks, style.id === 'hiphop' ? 10 : 4), jitterTicks: 3, velocityJitter: 5 }
          : drummer;
      if (section !== 'countin' && !performance?.voiceBeat) hits = humanize(hits, style, touch, lengthTicks, rng);
      hits = dedupe(hits).filter((hit) => hit.tick <= lengthTicks);
      push({
        id: `g${(brief.seed || 1).toString(36)}-${serial++}`,
        name: faithful ? (variation === 1 ? catalog!.name : `${catalog!.name} · answer`) : variations === 1 ? sectionLabel(section) : `${sectionLabel(section)} ${variation}`,
        section,
        variation,
        bars,
        lengthTicks,
        hits,
        blurb: faithful
          ? variation === 1
            ? catalog!.blurb
            : 'Same hats and snare, a different kick phrase.'
          : section === 'countin'
            ? 'Sticks, last beat accented'
            : VARIATION_BLURB[(variation - 1) % VARIATION_BLURB.length],
      });
    }
  }

  const meter = style.beatsPerBar === 3 ? '3/4' : '4/4';
  return {
    id: `lib-${(brief.seed || 1).toString(36)}`,
    createdAt: Date.now(),
    title: catalog ? `${catalog.name} · ${brief.bpm} bpm` : `${style.name} · ${drummer.name} · ${brief.bpm} bpm`,
    summary: `${grooves.length} MIDI loops · ${meter}`,
    brief,
    grooves,
    form: buildForm(grooves, style, brief),
    source: sourceLabel(performance?.tap, performance?.hum),
  };
}
