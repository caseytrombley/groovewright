import { useEffect, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { colors, fonts } from '../constants/theme';
import { GM_DRUMS } from '../lib/gm';
import { patternSteps } from '../lib/machine';
import type { Groove } from '../lib/types';

const VELOCITY_STOPS: Array<[number, number, number, number]> = [
  [0, 214, 230, 240],
  [0.4, 80, 155, 200],
  [0.62, 40, 110, 165],
  [0.75, 232, 208, 146],
  [0.88, 226, 176, 96],
  [1, 226, 168, 74],
];

function velocityColor(velocity: number): string {
  const t = Math.max(0, Math.min(1, (Math.max(1, velocity) - 1) / 126));
  let index = 0;
  while (index < VELOCITY_STOPS.length - 2 && t > VELOCITY_STOPS[index + 1][0]) index += 1;
  const from = VELOCITY_STOPS[index];
  const to = VELOCITY_STOPS[index + 1];
  const span = to[0] - from[0] || 1;
  const mix = (t - from[0]) / span;
  const channel = (start: number, end: number) => Math.round(start + (end - start) * mix);
  return `rgb(${channel(from[1], to[1])}, ${channel(from[2], to[2])}, ${channel(from[3], to[3])})`;
}

const ROW = 22;

export function StepGrid({
  groove,
  stepsPerBar,
  playhead,
  availableWidth,
  maxHeight = 520,
  onEdit,
  muted,
  solo,
  swing = 0,
  onMute,
  onSolo,
  onMove,
  onMoveEnd,
  onSave,
}: {
  groove: Groove;
  stepsPerBar: number;
  playhead: number;
  availableWidth?: number;
  maxHeight?: number;
  onEdit?: (step: number, note: number, velocity: number | null) => void;
  muted?: number[];
  solo?: number[];
  swing?: number;
  onMute?: (note: number) => void;
  onSolo?: (note: number) => void;
  onMove?: (fromStep: number, fromNote: number, toStep: number, toNote: number) => void;
  onMoveEnd?: () => void;
  onSave?: () => void;
}) {
  const { width } = useWindowDimensions();
  const scroll = useRef<ScrollView>(null);
  const boardScroll = useRef<ScrollView>(null);
  const boardHeight = useRef(maxHeight);
  const [measured, setMeasured] = useState(0);
  const [selected, setSelected] = useState<{ step: number; note: number } | null>(null);
  const muteSet = useMemo(() => new Set(muted ?? []), [muted]);
  const soloSet = useMemo(() => new Set(solo ?? []), [solo]);
  const { totalSteps } = patternSteps(groove, stepsPerBar);
  const stepsPerBeat = Math.max(1, stepsPerBar / groove.beatsPerBar);
  const narrow = width < 720;
  const windowBars = groove.bars <= 4 ? groove.bars : 4;
  const windowSteps = Math.max(1, windowBars * stepsPerBar);
  const pageCount = Math.max(1, Math.ceil(totalSteps / windowSteps));
  const page = playhead >= 0 ? Math.min(pageCount - 1, Math.floor(playhead / windowSteps)) : 0;
  const start = page * windowSteps;
  const count = Math.min(windowSteps, totalSteps - start);
  const fallback = availableWidth && availableWidth > 80 ? availableWidth : Math.max(320, narrow ? width - 36 : width - 48);
  const stage = measured > 80 ? measured : fallback;
  let beatMarks = 0;
  for (let index = 0; index < count; index += 1) {
    if ((start + index) % stepsPerBeat === 0) beatMarks += 1;
  }
  const usable = Math.max(count * 8, stage - 136 - beatMarks);
  const col = usable / Math.max(1, count);

  const used = useMemo(() => {
    const notes = new Set<number>();
    for (const hit of groove.hits) notes.add(hit.note);
    return notes;
  }, [groove]);

  const rowsShown = useMemo(
    () => GM_DRUMS.filter((row) => row.note <= 59 || used.has(row.note)),
    [used],
  );

  const cells = useMemo(() => {
    const { ticksPerStep } = patternSteps(groove, stepsPerBar);
    const map = new Map<string, number>();
    for (const hit of groove.hits) {
      const column = Math.round(hit.tick / ticksPerStep);
      const row = rowsShown.findIndex((item) => item.note === hit.note);
      if (row < 0 || column < 0 || column >= totalSteps) continue;
      const key = `${row}:${column}`;
      map.set(key, Math.max(map.get(key) ?? 0, hit.velocity));
    }
    return map;
  }, [groove, rowsShown, stepsPerBar, totalSteps]);

  const showPattern = () => {
    const last = rowsShown.reduce((found, row, index) => (used.has(row.note) ? index : found), -1);
    if (last < 0) return;
    const y = Math.max(0, 16 + (last + 1) * ROW - boardHeight.current + 28);
    boardScroll.current?.scrollTo({ y, animated: false });
  };

  useEffect(() => {
    setSelected(null);
  }, [groove.id, page]);

  useEffect(() => {
    scroll.current?.scrollTo({ x: 0, animated: false });
    showPattern();
  }, [groove.id, page, rowsShown, used]);

  const startGesture = (step: number, note: number, velocity: number, clientX: number, clientY: number) => {
    if (Platform.OS !== 'web') return;
    const occupied = velocity > 0;
    const state = {
      startX: clientX,
      startY: clientY,
      moved: false,
      atStep: step,
      atNote: note,
    };
    const move = (ev: PointerEvent) => {
      const dx = ev.clientX - state.startX;
      const dy = ev.clientY - state.startY;
      if (!state.moved && Math.hypot(dx, dy) < 6) return;
      state.moved = true;
      if (!occupied || !onMove) return;
      const target = cellUnder(ev.clientX, ev.clientY);
      if (!target || (target.step === state.atStep && target.note === state.atNote)) return;
      onMove(step, note, target.step, target.note);
      state.atStep = target.step;
      state.atNote = target.note;
      setSelected({ step: target.step, note: target.note });
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      onMoveEnd?.();
      if (state.moved) return;
      if (!occupied) {
        onEdit?.(step, note, 104);
        setSelected({ step, note });
        return;
      }
      if (selected?.step === step && selected?.note === note) {
        onEdit?.(step, note, null);
        setSelected(null);
        return;
      }
      setSelected({ step, note });
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  const selectedRow = selected ? rowsShown.findIndex((row) => row.note === selected.note) : -1;
  const selectedVelocity = selected && selectedRow >= 0 ? cells.get(`${selectedRow}:${selected.step}`) ?? 0 : 0;

  const localHead = playhead >= start && playhead < start + count ? playhead - start : -1;
  const bar = playhead >= 0 ? Math.floor(playhead / stepsPerBar) + 1 : 1;
  const beat = playhead >= 0 ? Math.floor((playhead % stepsPerBar) / stepsPerBeat) + 1 : 1;
  return (
    <View
      style={styles.wrap}
      onLayout={(event) => {
        const next = Math.round(event.nativeEvent.layout.width);
        setMeasured((current) => (current === next ? current : next));
      }}
    >
      <View style={styles.meta}>
        <View style={styles.metaCopy}>
          <Text style={styles.metaTitle} numberOfLines={1}>
            {groove.name}
          </Text>
          <Text style={styles.metaHint} numberOfLines={1}>
            {`Bar ${Math.min(bar, groove.bars)} of ${groove.bars} · beat ${beat}`}
          </Text>
        </View>
        <VelocityDial
          value={selectedVelocity}
          onChange={(value) => {
            if (!selected || selectedVelocity <= 0) return;
            onEdit?.(selected.step, selected.note, value);
          }}
        />
        {onSave ? (
          <Pressable accessibilityLabel="Save" onPress={onSave} style={styles.save}>
            <Text style={styles.saveText}>Save</Text>
          </Pressable>
        ) : null}
      </View>
      <ScrollView
        ref={boardScroll}
        style={[styles.scroller, { maxHeight }]}
        nestedScrollEnabled
        showsVerticalScrollIndicator
        onLayout={(event) => {
          boardHeight.current = event.nativeEvent.layout.height;
          showPattern();
        }}
        onContentSizeChange={showPattern}
      >
        <View style={styles.board}>
          <View style={styles.labels}>
            <View style={styles.rulerSpace} />
            {rowsShown.map((row) => {
              const isMuted = muteSet.has(row.note);
              const isSolo = soloSet.has(row.note);
              return (
                <View key={row.note} style={styles.labelRow}>
                  <Pressable style={styles.labelName} onPress={() => onMute?.(row.note)}>
                    <Text style={[styles.label, (used.has(row.note) || isMuted || isSolo) && styles.labelOn, isMuted && styles.labelMute]} numberOfLines={1}>
                      {row.note} {row.label}
                    </Text>
                  </Pressable>
                  <Pressable accessibilityLabel={`Solo ${row.label}`} onPress={() => onSolo?.(row.note)} style={[styles.solo, isSolo && styles.soloOn]}>
                    <Text style={[styles.soloText, isSolo && styles.soloTextOn]}>S</Text>
                  </Pressable>
                </View>
              );
            })}
          </View>
          <ScrollView horizontal ref={scroll} style={styles.lane} showsHorizontalScrollIndicator={false}>
            <View>
              <View style={styles.ruler}>
                {Array.from({ length: count }, (_, index) => {
                  const step = start + index;
                  const beatStart = step % stepsPerBeat === 0;
                  return (
                    <View key={step} style={[styles.tick, { width: col }]}>
                      <Text style={styles.tickText}>{beatStart ? (Math.floor(step / stepsPerBeat) % groove.beatsPerBar) + 1 : ''}</Text>
                    </View>
                  );
                })}
              </View>
              {rowsShown.map((row, rowIndex) => (
                <View key={row.note} style={styles.row}>
                  {Array.from({ length: count }, (_, index) => {
                    const step = start + index;
                    const velocity = cells.get(`${rowIndex}:${step}`) ?? 0;
                    const on = velocity > 0;
                    const head = index === localHead;
                    const hidden = muteSet.has(row.note) || (soloSet.size > 0 && !soloSet.has(row.note));
                    return (
                      <GridCell
                        key={step}
                        step={step}
                        note={row.note}
                        width={col}
                        velocity={velocity}
                        beat={step % stepsPerBeat === 0}
                        head={head}
                        hidden={hidden}
                        picked={selected?.step === step && selected?.note === row.note}
                        nudge={step % 2 === 1 ? (swing / 100) * col * 0.45 : 0}
                        onGesture={onEdit || onMove ? (clientX, clientY) => startGesture(step, row.note, velocity, clientX, clientY) : undefined}
                      />
                    );
                  })}
                </View>
              ))}
            </View>
          </ScrollView>
        </View>
      </ScrollView>
    </View>
  );
}

const VELOCITY_TRACK = 120;

function VelocityDial({ value, onChange }: { value: number; onChange: (value: number) => void }) {
  const armed = value > 0;
  const setFromX = (locationX: number) => {
    const mix = Math.max(0, Math.min(1, locationX / VELOCITY_TRACK));
    onChange(Math.max(1, Math.min(127, Math.round(1 + mix * 126))));
  };
  const thumb = armed ? ((Math.max(1, Math.min(127, value)) - 1) / 126) * (VELOCITY_TRACK - 3) : 0;
  return (
    <View style={[styles.velocity, !armed && styles.velocityOff]}>
      <Text style={styles.velocityLabel}>Velocity</Text>
      <Text style={[styles.velocityValue, armed && { color: velocityColor(value) }]}>{armed ? value : '—'}</Text>
      <View
        accessibilityRole="adjustable"
        accessibilityLabel="Velocity"
        accessibilityValue={{ min: 1, max: 127, now: armed ? value : 0 }}
        style={styles.velocityTrack}
        onStartShouldSetResponder={() => armed}
        onMoveShouldSetResponder={() => armed}
        onResponderTerminationRequest={() => false}
        onResponderGrant={(event) => setFromX(event.nativeEvent.locationX)}
        onResponderMove={(event) => setFromX(event.nativeEvent.locationX)}
      >
        <View
          pointerEvents="none"
          style={[styles.velocityFill, Platform.OS === 'web' ? ({ backgroundImage: 'linear-gradient(90deg, rgb(214, 230, 240), rgb(80, 155, 200) 40%, rgb(40, 110, 165) 62%, rgb(232, 208, 146) 75%, rgb(226, 176, 96) 88%, rgb(226, 168, 74))' } as object) : null]}
        />
        {armed ? <View pointerEvents="none" style={[styles.velocityThumb, { transform: [{ translateX: thumb }] }]} /> : null}
      </View>
    </View>
  );
}

function cellUnder(x: number, y: number): { step: number; note: number } | null {
  const nodes = document.elementsFromPoint(x, y);
  for (const node of nodes) {
    const host = node instanceof Element ? node.closest('[id^="gw-"]') : null;
    const match = host?.id.match(/^gw-(\d+)-(\d+)$/);
    if (match) return { note: Number(match[1]), step: Number(match[2]) };
  }
  return null;
}

function GridCell({
  width,
  velocity,
  beat,
  head,
  hidden,
  picked,
  nudge,
  step,
  note,
  onGesture,
}: {
  width: number;
  velocity: number;
  beat: boolean;
  head: boolean;
  hidden: boolean;
  picked: boolean;
  nudge: number;
  step: number;
  note: number;
  onGesture?: (clientX: number, clientY: number) => void;
}) {
  const on = velocity > 0;
  const pointerDown = (event: { nativeEvent: { clientX: number; clientY: number }; preventDefault?: () => void; stopPropagation?: () => void }) => {
    if (!onGesture || Platform.OS !== 'web') return;
    event.preventDefault?.();
    event.stopPropagation?.();
    onGesture(event.nativeEvent.clientX, event.nativeEvent.clientY);
  };
  return (
    <View
      accessibilityRole={onGesture ? 'button' : undefined}
      accessibilityLabel={on ? `Velocity ${velocity}` : 'Empty step'}
      nativeID={`gw-${note}-${step}`}
      style={[styles.hit, { width, transform: [{ translateX: nudge }] }, Platform.OS === 'web' ? ({ touchAction: 'none' } as object) : null]}
      onPointerDown={pointerDown}
    >
      {head ? <View pointerEvents="none" style={styles.playheadBar} /> : null}
      <View
        style={[
          styles.cell,
          { width: Math.max(6, width - 4) },
          !on && beat && styles.downbeat,
          on && { backgroundColor: velocityColor(velocity), height: 14, opacity: hidden ? 0.22 : 1 },
          picked && on && styles.pickedNote,
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 8, alignSelf: 'stretch', width: '100%' },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  metaCopy: { flex: 1, minWidth: 0 },
  metaTitle: { color: colors.text, fontSize: 15, fontWeight: '700' },
  metaHint: { color: colors.muted, fontFamily: fonts.mono, fontSize: 12, marginTop: 2 },
  save: { flexShrink: 0, backgroundColor: colors.brass, borderRadius: 6, paddingHorizontal: 18, paddingVertical: 10 },
  saveText: { color: '#1a1208', fontSize: 16, fontWeight: '700' },
  velocity: { flexShrink: 0, alignItems: 'center', gap: 4 },
  velocityOff: { opacity: 0.4 },
  velocityLabel: { color: colors.muted, fontSize: 11 },
  velocityValue: { color: colors.text, fontFamily: fonts.mono, fontSize: 15, fontWeight: '700', minWidth: 28, textAlign: 'center' },
  velocityTrack: { width: VELOCITY_TRACK, height: 18, justifyContent: 'center' },
  velocityFill: { height: 8, borderRadius: 4, backgroundColor: '#3aa0c4' },
  velocityThumb: { position: 'absolute', top: 1, left: 0, width: 3, height: 16, borderRadius: 1, backgroundColor: '#12181e' },
  scroller: { borderRadius: 16, overflow: 'hidden', alignSelf: 'stretch' },
  board: { flexDirection: 'row', alignSelf: 'stretch', width: '100%', backgroundColor: colors.sunken, borderRadius: 8, borderWidth: 1, borderColor: colors.line, padding: 10 },
  lane: { flex: 1 },
  labels: { width: 108, marginRight: 6 },
  labelRow: { height: ROW, flexDirection: 'row', alignItems: 'center', gap: 2 },
  labelName: { flex: 1, minWidth: 0 },
  rulerSpace: { height: 16 },
  label: { color: '#4a453c', fontFamily: fonts.mono, fontSize: 10, height: ROW, lineHeight: ROW },
  labelOn: { color: colors.text },
  labelMute: { color: '#6a5a4a', textDecorationLine: 'line-through' },
  solo: { width: 16, height: 16, borderRadius: 3, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#3d5160' },
  soloOn: { backgroundColor: '#12343a', borderColor: '#3ec6c0' },
  soloText: { color: colors.faint, fontFamily: fonts.mono, fontSize: 9 },
  soloTextOn: { color: '#7ef0e8' },
  ruler: { flexDirection: 'row', height: 16 },
  tick: { alignItems: 'center' },
  tickText: { color: colors.faint, fontFamily: fonts.mono, fontSize: 10 },
  row: { flexDirection: 'row', height: ROW, alignItems: 'center' },
  hit: { height: ROW, alignItems: 'center', justifyContent: 'center' },
  cell: {
    height: 8,
    borderRadius: 2,
    backgroundColor: '#2a261f',
  },
  downbeat: { backgroundColor: '#3a342c' },
  pickedNote: { boxShadow: '0 0 0 1px #080c10, 0 0 0 2px #f4f7f8' },
  playheadBar: { position: 'absolute', top: 0, left: 1, right: 1, height: 2, backgroundColor: '#f3ead8' },
});
