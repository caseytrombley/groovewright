import { useEffect, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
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
  onEditMany,
  muted,
  solo,
  swing = 0,
  onMute,
  onSolo,
  onMove,
  onMoveEnd,
  onEditEnd,
  onUndo,
  onRedo,
  canUndo = false,
  canRedo = false,
  onSave,
  onSaveAs,
  edited = false,
  stored = false,
  onExportMidi,
  onExportZip,
  onExportFolder,
  onExportAll,
}: {
  groove: Groove;
  stepsPerBar: number;
  playhead: number;
  availableWidth?: number;
  maxHeight?: number;
  onEdit?: (step: number, note: number, velocity: number | null) => void;
  onEditMany?: (edits: { step: number; note: number; velocity: number | null }[]) => void;
  muted?: number[];
  solo?: number[];
  swing?: number;
  onMute?: (note: number) => void;
  onSolo?: (note: number) => void;
  onMove?: (fromStep: number, fromNote: number, toStep: number, toNote: number) => void;
  onMoveEnd?: () => void;
  onEditEnd?: () => void;
  onUndo?: () => void;
  onRedo?: () => void;
  canUndo?: boolean;
  canRedo?: boolean;
  onSave?: () => void;
  onSaveAs?: (name: string) => void;
  edited?: boolean;
  stored?: boolean;
  onExportMidi?: () => void;
  onExportZip?: () => void;
  onExportFolder?: () => void;
  onExportAll?: () => void;
}) {
  const { width } = useWindowDimensions();
  const scroll = useRef<ScrollView>(null);
  const boardScroll = useRef<ScrollView>(null);
  const boardHeight = useRef(maxHeight);
  const [measured, setMeasured] = useState(0);
  const [selected, setSelected] = useState<string[]>([]);
  const [band, setBand] = useState<{ left: number; top: number; width: number; height: number } | null>(null);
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
    setSelected([]);
  }, [groove.id]);

  useEffect(() => {
    scroll.current?.scrollTo({ x: 0, animated: false });
    showPattern();
  }, [groove.id, page, rowsShown, used]);

  const cellKey = (note: number, step: number) => `${note}:${step}`;
  const everyNote = () => {
    const next: string[] = [];
    cells.forEach((velocity, key) => {
      if (velocity <= 0) return;
      const [row, column] = key.split(':').map(Number);
      const drum = rowsShown[row];
      if (drum) next.push(cellKey(drum.note, column));
    });
    setSelected(next);
  };
  const startGesture = (step: number, note: number, velocity: number, clientX: number, clientY: number, shiftKey: boolean) => {
    if (Platform.OS !== 'web') return;
    const occupied = velocity > 0;
    const state = {
      startX: clientX,
      startY: clientY,
      moved: false,
      atStep: step,
      atNote: note,
      shiftKey,
    };
    const move = (ev: PointerEvent) => {
      const dx = ev.clientX - state.startX;
      const dy = ev.clientY - state.startY;
      if (!state.moved && Math.hypot(dx, dy) < 6) return;
      state.moved = true;
      if (occupied && onMove) {
        setBand(null);
        const target = cellUnder(ev.clientX, ev.clientY);
        if (!target || (target.step === state.atStep && target.note === state.atNote)) return;
        onMove(step, note, target.step, target.note);
        state.atStep = target.step;
        state.atNote = target.note;
        setSelected([cellKey(target.note, target.step)]);
        return;
      }
      const left = Math.min(state.startX, ev.clientX);
      const top = Math.min(state.startY, ev.clientY);
      setBand({ left, top, width: Math.abs(ev.clientX - state.startX), height: Math.abs(ev.clientY - state.startY) });
    };
    const up = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      onMoveEnd?.();
      setBand(null);
      if (state.moved) {
        if (!occupied) {
          const hits = notesInRect(state.startX, state.startY, ev.clientX, ev.clientY);
          setSelected((current) => (state.shiftKey ? [...new Set([...current, ...hits])] : hits));
        }
        return;
      }
      const key = cellKey(note, step);
      if (!occupied) {
        onEdit?.(step, note, 104);
        setSelected([key]);
        return;
      }
      if (ev.shiftKey || state.shiftKey) {
        setSelected((current) => (current.includes(key) ? current.filter((item) => item !== key) : [...current, key]));
        return;
      }
      if (selected.length === 1 && selected[0] === key) {
        onEdit?.(step, note, null);
        setSelected([]);
        return;
      }
      setSelected([key]);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  const selectedHits = selected.flatMap((key) => {
    const [note, step] = key.split(':').map(Number);
    const row = rowsShown.findIndex((item) => item.note === note);
    const hitVelocity = row >= 0 ? cells.get(`${row}:${step}`) ?? 0 : 0;
    return hitVelocity > 0 ? [{ note, step, velocity: hitVelocity }] : [];
  });
  const selectionValues = selectedHits.map((hit) => hit.velocity);
  const mixedVelocity = selectionValues.length > 1 && selectionValues.some((value) => value !== selectionValues[0]);
  const selectedVelocity = selectionValues.length === 0 ? 0 : mixedVelocity ? Math.round(selectionValues.reduce((sum, value) => sum + value, 0) / selectionValues.length) : selectionValues[0];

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
      {onSaveAs ? (
        <FileMenu
          name={groove.name}
          edited={edited}
          stored={stored}
          canUndo={canUndo}
          canRedo={canRedo}
          onUndo={onUndo}
          onRedo={onRedo}
          onSave={onSave}
          onSaveAs={onSaveAs}
          onExportMidi={onExportMidi}
          onExportZip={onExportZip}
          onExportFolder={onExportFolder}
          onExportAll={onExportAll}
        />
      ) : null}
      <View style={styles.meta}>
        <View style={styles.metaCopy}>
          <View style={styles.titleRow}>
            <Text style={styles.metaTitle} numberOfLines={1}>
              {groove.name}
            </Text>
            {edited ? <Text style={styles.editedMark}>Edited</Text> : null}
          </View>
          <Text style={styles.metaHint} numberOfLines={1}>
            {`Bar ${Math.min(bar, groove.bars)} of ${groove.bars} · beat ${beat}`}
          </Text>
        </View>
      </View>
      {band ? <View pointerEvents="none" style={[styles.band, band, Platform.OS === 'web' ? ({ position: 'fixed' } as object) : null]} /> : null}
      <View style={styles.board}>
        <View style={styles.playRow}>
          <View style={styles.velocityDock}>
            <VelocityDial
              value={selectedVelocity}
              mixed={mixedVelocity}
              count={selectedHits.length}
              onSelectAll={everyNote}
              onChange={(value) => {
                if (selectedHits.length === 0) return;
                const apply = onEditMany ?? ((edits) => edits.forEach((edit) => onEdit?.(edit.step, edit.note, edit.velocity)));
                apply(selectedHits.map((hit) => ({ step: hit.step, note: hit.note, velocity: value })));
              }}
              onChangeEnd={onEditEnd}
            />
          </View>
          <ScrollView
            ref={boardScroll}
            style={[styles.scroller, { maxHeight, flex: 1 }]}
            nestedScrollEnabled
            showsVerticalScrollIndicator
            onLayout={(event) => {
              boardHeight.current = event.nativeEvent.layout.height;
              showPattern();
            }}
            onContentSizeChange={showPattern}
          >
            <View style={styles.gridRow}>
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
                        picked={selected.includes(cellKey(row.note, step))}
                        nudge={step % 2 === 1 ? (swing / 100) * col * 0.45 : 0}
                        onGesture={onEdit || onMove ? (clientX, clientY, shiftKey) => startGesture(step, row.note, velocity, clientX, clientY, shiftKey) : undefined}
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
      </View>
    </View>
  );
}

function commandKeys() {
  const mac = Platform.OS === 'web' && typeof navigator !== 'undefined' && /Mac|iPhone|iPad|iPod/.test(navigator.platform || '');
  return mac
    ? { undo: '⌘Z', redo: '⇧⌘Z', save: '⌘S', saveAs: '⇧⌘S' }
    : { undo: 'Ctrl+Z', redo: 'Ctrl+Y', save: 'Ctrl+S', saveAs: 'Ctrl+Shift+S' };
}

function FileMenu({
  name,
  edited,
  stored,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onSave,
  onSaveAs,
  onExportMidi,
  onExportZip,
  onExportFolder,
  onExportAll,
}: {
  name: string;
  edited: boolean;
  stored: boolean;
  canUndo: boolean;
  canRedo: boolean;
  onUndo?: () => void;
  onRedo?: () => void;
  onSave?: () => void;
  onSaveAs: (name: string) => void;
  onExportMidi?: () => void;
  onExportZip?: () => void;
  onExportFolder?: () => void;
  onExportAll?: () => void;
}) {
  const [menu, setMenu] = useState<null | 'file' | 'edit' | 'saveas'>(null);
  const [hover, setHover] = useState<null | 'file' | 'edit'>(null);
  const [draft, setDraft] = useState('');
  const keys = commandKeys();
  const canSave = stored && edited;
  const confirmSaveAs = () => {
    const title = draft.trim();
    if (!title) return;
    setMenu(null);
    onSaveAs(title);
  };
  const openSaveAs = () => {
    const base = name.trim() || 'Beat';
    setDraft(stored ? `${base} copy` : base);
    setMenu('saveas');
  };
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMenu(null);
        return;
      }
      const command = event.metaKey || event.ctrlKey;
      if (!command || event.altKey || event.key.toLowerCase() !== 's') return;
      event.preventDefault();
      if (event.shiftKey) openSaveAs();
      else if (menu === 'saveas') confirmSaveAs();
      else if (canSave) {
        setMenu(null);
        onSave?.();
      } else openSaveAs();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [canSave, menu, draft, stored, name, onSave, onSaveAs]);
  useEffect(() => {
    if (!menu || Platform.OS !== 'web') return;
    const close = (event: PointerEvent) => {
      const host = document.getElementById('gw-file-menu');
      if (host && event.target instanceof Node && host.contains(event.target)) return;
      setMenu(null);
    };
    window.addEventListener('pointerdown', close);
    return () => window.removeEventListener('pointerdown', close);
  }, [menu]);
  const choose = (id: 'file' | 'edit') => {
    setMenu((current) => (current === id ? null : id));
  };
  const enter = (id: 'file' | 'edit') => {
    setHover(id);
    setMenu((current) => (current && current !== 'saveas' && current !== id ? id : current));
  };
  return (
    <View nativeID="gw-file-menu" accessibilityRole="menubar" style={styles.menuBar}>
      <View style={styles.menuSlot}>
        <Pressable accessibilityLabel="File" accessibilityRole="button" onPress={() => choose('file')} onHoverIn={() => enter('file')} onHoverOut={() => setHover(null)} style={[styles.menuTitle, (menu === 'file' || menu === 'saveas' || hover === 'file') && styles.menuTitleOn]}>
          <Text style={styles.menuTitleText}>File</Text>
        </Pressable>
        {menu === 'file' ? (
          <View accessibilityRole="menu" style={styles.dropdown}>
            <MenuRow label="Save" shortcut={keys.save} disabled={!canSave} onPress={() => { setMenu(null); onSave?.(); }} />
            <MenuRow label="Save As…" shortcut={keys.saveAs} onPress={openSaveAs} />
            {onExportMidi || onExportZip || onExportFolder || onExportAll ? <View style={styles.menuRule} /> : null}
            {onExportMidi ? <MenuRow label="Export MIDI…" onPress={() => { setMenu(null); onExportMidi(); }} /> : null}
            {onExportZip ? <MenuRow label="Export Song…" onPress={() => { setMenu(null); onExportZip(); }} /> : null}
            {onExportFolder ? <MenuRow label="Export Folder…" onPress={() => { setMenu(null); onExportFolder(); }} /> : null}
            {onExportAll ? <MenuRow label="Export All Grooves…" onPress={() => { setMenu(null); onExportAll(); }} /> : null}
          </View>
        ) : null}
        {menu === 'saveas' ? (
          <View style={styles.dropdown}>
            <View style={styles.saveAs}>
              <Text style={styles.menuLabel}>Save As</Text>
              <Text style={styles.saveAsHint}>{stored ? 'Name the copy. The beat already in Saved beats stays as it is.' : 'Name the copy. It goes into Saved beats, and the bank groove stays as it is.'}</Text>
              <TextInput accessibilityLabel="Beat name" value={draft} onChangeText={setDraft} autoFocus selectTextOnFocus onSubmitEditing={confirmSaveAs} style={styles.nameField} />
              <View style={styles.saveAsActions}>
                <Pressable accessibilityLabel="Cancel" accessibilityRole="button" onPress={() => setMenu(null)} style={styles.menuCancel}>
                  <Text style={styles.menuCancelText}>Cancel</Text>
                </Pressable>
                <Pressable accessibilityLabel="Save copy" accessibilityRole="button" disabled={!draft.trim()} onPress={confirmSaveAs} style={[styles.menuConfirm, !draft.trim() && styles.menuItemOff]}>
                  <Text style={styles.menuConfirmText}>Save</Text>
                </Pressable>
              </View>
            </View>
          </View>
        ) : null}
      </View>
      <View style={styles.menuSlot}>
        <Pressable accessibilityLabel="Edit" accessibilityRole="button" onPress={() => choose('edit')} onHoverIn={() => enter('edit')} onHoverOut={() => setHover(null)} style={[styles.menuTitle, (menu === 'edit' || hover === 'edit') && styles.menuTitleOn]}>
          <Text style={styles.menuTitleText}>Edit</Text>
        </Pressable>
        {menu === 'edit' ? (
          <View accessibilityRole="menu" style={styles.dropdown}>
            <MenuRow label="Undo" shortcut={keys.undo} disabled={!canUndo} onPress={() => { setMenu(null); onUndo?.(); }} />
            <MenuRow label="Redo" shortcut={keys.redo} disabled={!canRedo} onPress={() => { setMenu(null); onRedo?.(); }} />
          </View>
        ) : null}
      </View>
    </View>
  );
}

function MenuRow({ label, shortcut, disabled, onPress }: { label: string; shortcut?: string; disabled?: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityLabel={label} accessibilityRole="menuitem" disabled={disabled} onPress={onPress} style={({ pressed }) => [styles.menuRow, pressed && !disabled && styles.menuRowOn, disabled && styles.menuItemOff]}>
      <Text style={styles.menuLabel}>{label}</Text>
      {shortcut ? <Text style={styles.menuShortcut}>{shortcut}</Text> : null}
    </Pressable>
  );
}

const VELOCITY_TRACK = 96;

function VelocityDial({
  value,
  mixed,
  count,
  onChange,
  onChangeEnd,
  onSelectAll,
}: {
  value: number;
  mixed: boolean;
  count: number;
  onChange: (value: number) => void;
  onChangeEnd?: () => void;
  onSelectAll: () => void;
}) {
  const armed = count > 0;
  const setFromX = (locationX: number) => {
    const mix = Math.max(0, Math.min(1, locationX / VELOCITY_TRACK));
    onChange(Math.max(1, Math.min(127, Math.round(1 + mix * 126))));
  };
  const thumb = armed ? ((Math.max(1, Math.min(127, value)) - 1) / 126) * (VELOCITY_TRACK - 3) : 0;
  const shown = !armed ? '—' : mixed ? 'Mix' : String(value);
  return (
    <View style={[styles.velocity, !armed && styles.velocityOff]}>
      <Text style={styles.velocityLabel}>Velocity</Text>
      <Text style={[styles.velocityValue, armed && !mixed && { color: velocityColor(value) }]}>{shown}</Text>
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
        onResponderRelease={() => onChangeEnd?.()}
        onResponderTerminate={() => onChangeEnd?.()}
      >
        <View
          pointerEvents="none"
          style={[styles.velocityFill, Platform.OS === 'web' ? ({ backgroundImage: 'linear-gradient(90deg, rgb(214, 230, 240), rgb(80, 155, 200) 40%, rgb(40, 110, 165) 62%, rgb(232, 208, 146) 75%, rgb(226, 176, 96) 88%, rgb(226, 168, 74))' } as object) : null]}
        />
        {armed ? <View pointerEvents="none" style={[styles.velocityThumb, { transform: [{ translateX: thumb }] }]} /> : null}
      </View>
      <Text style={styles.velocityCount}>{armed ? `${count} ${count === 1 ? 'note' : 'notes'}` : 'Drag across notes'}</Text>
      <Pressable accessibilityLabel="Select all notes" accessibilityRole="button" onPress={onSelectAll} style={styles.allNotes}>
        <Text style={styles.allNotesText}>All notes</Text>
      </Pressable>
    </View>
  );
}

function notesInRect(x0: number, y0: number, x1: number, y1: number): string[] {
  const left = Math.min(x0, x1);
  const right = Math.max(x0, x1);
  const top = Math.min(y0, y1);
  const bottom = Math.max(y0, y1);
  const hits: string[] = [];
  for (const node of document.querySelectorAll('[id^="gw-"]')) {
    if (!(node instanceof HTMLElement)) continue;
    if (!(node.getAttribute('aria-label') || '').startsWith('Velocity ')) continue;
    const rect = node.getBoundingClientRect();
    if (rect.right < left || rect.left > right || rect.bottom < top || rect.top > bottom) continue;
    const match = node.id.match(/^gw-(\d+)-(\d+)$/);
    if (match) hits.push(`${match[1]}:${match[2]}`);
  }
  return hits;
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
  onGesture?: (clientX: number, clientY: number, shiftKey: boolean) => void;
}) {
  const on = velocity > 0;
  const pointerDown = (event: { shiftKey?: boolean; nativeEvent: { clientX: number; clientY: number; shiftKey?: boolean }; preventDefault?: () => void; stopPropagation?: () => void }) => {
    if (!onGesture || Platform.OS !== 'web') return;
    event.preventDefault?.();
    event.stopPropagation?.();
    onGesture(event.nativeEvent.clientX, event.nativeEvent.clientY, Boolean(event.shiftKey || event.nativeEvent.shiftKey));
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
  menuBar: {
    alignSelf: 'stretch',
    flexDirection: 'row',
    alignItems: 'center',
    height: 32,
    paddingHorizontal: 4,
    backgroundColor: '#141c22',
    borderWidth: 1,
    borderColor: '#2c3a44',
    borderRadius: 6,
    zIndex: 40,
    position: 'relative',
  },
  menuSlot: { position: 'relative' },
  menuTitle: { paddingHorizontal: 12, height: 24, borderRadius: 4, justifyContent: 'center' },
  menuTitleOn: { backgroundColor: '#243848' },
  menuTitleText: { color: colors.text, fontSize: 13, fontWeight: '500' },
  dropdown: {
    position: 'absolute',
    top: 28,
    left: 0,
    minWidth: 248,
    paddingVertical: 4,
    backgroundColor: '#1a232b',
    borderWidth: 1,
    borderColor: '#2c3a44',
    borderRadius: 6,
    zIndex: 80,
    shadowColor: '#000',
    shadowOpacity: 0.5,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 10 },
  },
  menuRow: { minHeight: 28, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 24 },
  menuRowOn: { backgroundColor: '#243848' },
  menuLabel: { color: colors.text, fontSize: 13 },
  menuShortcut: { color: colors.faint, fontFamily: fonts.mono, fontSize: 12 },
  menuItemOff: { opacity: 0.4 },
  saveAs: { paddingHorizontal: 12, paddingVertical: 10, gap: 8, width: 280 },
  saveAsHint: { color: colors.faint, fontSize: 12, lineHeight: 16 },
  nameField: { color: colors.text, fontSize: 15, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.sunken, borderRadius: 4, paddingHorizontal: 8, paddingVertical: 8 },
  saveAsActions: { flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', gap: 8 },
  menuCancel: { paddingHorizontal: 8, paddingVertical: 6 },
  menuCancelText: { color: colors.muted, fontSize: 13 },
  menuConfirm: { backgroundColor: colors.brass, borderRadius: 4, paddingHorizontal: 10, paddingVertical: 6 },
  menuConfirmText: { color: '#1a1208', fontSize: 13, fontWeight: '700' },
  menuRule: { height: 1, backgroundColor: colors.line, marginVertical: 4 },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  metaCopy: { flex: 1, minWidth: 0 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  metaTitle: { color: colors.text, fontSize: 15, fontWeight: '700', flexShrink: 1 },
  editedMark: { color: colors.brass, fontSize: 11, fontWeight: '700' },
  metaHint: { color: colors.muted, fontFamily: fonts.mono, fontSize: 12, marginTop: 2 },
  velocity: { alignItems: 'flex-start', justifyContent: 'center', gap: 2 },
  velocityDock: { width: 108, marginRight: 8 },
  playRow: { flexDirection: 'row', alignItems: 'flex-start' },
  gridRow: { flexDirection: 'row', alignSelf: 'stretch', width: '100%' },
  velocityOff: { opacity: 0.4 },
  velocityLabel: { color: colors.muted, fontSize: 11 },
  velocityValue: { color: colors.text, fontFamily: fonts.mono, fontSize: 15, fontWeight: '700', minWidth: 28, textAlign: 'center' },
  velocityTrack: { width: VELOCITY_TRACK, height: 18, justifyContent: 'center' },
  velocityCount: { color: colors.faint, fontSize: 10 },
  allNotes: { paddingVertical: 1 },
  allNotesText: { color: colors.muted, fontSize: 11, fontWeight: '600' },
  band: { borderWidth: 1, borderColor: '#7ef0e8', backgroundColor: 'rgba(62, 198, 192, 0.18)', zIndex: 70 },
  velocityFill: { height: 8, borderRadius: 4, backgroundColor: '#3aa0c4' },
  velocityThumb: { position: 'absolute', top: 1, left: 0, width: 3, height: 16, borderRadius: 1, backgroundColor: '#12181e' },
  scroller: { borderRadius: 16, overflow: 'hidden', alignSelf: 'stretch' },
  board: { alignSelf: 'stretch', width: '100%', backgroundColor: colors.sunken, borderRadius: 8, borderWidth: 1, borderColor: colors.line, padding: 10 },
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
