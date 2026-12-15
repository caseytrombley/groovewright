import { patternSteps } from './machine';
import type { Groove } from './types';

export function editGroove(groove: Groove, stepsPerBar: number, step: number, note: number, velocity: number | null): Groove {
  const { ticksPerStep } = patternSteps(groove, stepsPerBar);
  const rest = groove.hits.filter((hit) => !(hit.note === note && Math.round(hit.tick / ticksPerStep) === step));
  if (velocity == null || velocity <= 0) return { ...groove, hits: rest };
  const tick = Math.round(step * ticksPerStep);
  const next = Math.max(1, Math.min(127, Math.round(velocity)));
  return { ...groove, hits: [...rest, { tick, note, velocity: next }].sort((a, b) => a.tick - b.tick || a.note - b.note) };
}

export function editHits(groove: Groove, stepsPerBar: number, edits: { step: number; note: number; velocity: number | null }[]): Groove {
  return edits.reduce((current, edit) => editGroove(current, stepsPerBar, edit.step, edit.note, edit.velocity), groove);
}

export function moveHit(groove: Groove, stepsPerBar: number, fromStep: number, fromNote: number, toStep: number, toNote: number): Groove {
  if (fromStep === toStep && fromNote === toNote) return groove;
  const { ticksPerStep } = patternSteps(groove, stepsPerBar);
  const source = groove.hits.find((hit) => hit.note === fromNote && Math.round(hit.tick / ticksPerStep) === fromStep);
  if (!source) return groove;
  const rest = groove.hits.filter((hit) => {
    const step = Math.round(hit.tick / ticksPerStep);
    if (hit.note === fromNote && step === fromStep) return false;
    if (hit.note === toNote && step === toStep) return false;
    return true;
  });
  return {
    ...groove,
    hits: [...rest, { tick: Math.round(toStep * ticksPerStep), note: toNote, velocity: source.velocity }].sort((a, b) => a.tick - b.tick || a.note - b.note),
  };
}

export function quantizeGroove(groove: Groove, stepsPerBar: number, amount: number): Groove {
  const { ticksPerStep } = patternSteps(groove, stepsPerBar);
  const strength = Math.max(0, Math.min(1, amount / 100));
  return {
    ...groove,
    hits: groove.hits.map((hit) => {
      const nearest = Math.round(hit.tick / ticksPerStep) * ticksPerStep;
      return { ...hit, tick: Math.max(0, Math.round(hit.tick * (1 - strength) + nearest * strength)) };
    }),
  };
}
