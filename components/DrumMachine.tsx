import { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { StepGrid } from './StepGrid';
import { colors, fonts } from '../constants/theme';
import { useSession } from '../context/Session';
import { KITS, playNote, setPatternFeel, setPatternMix, type KitId, type KitShape } from '../lib/machine';
import type { Groove } from '../lib/types';

const PADS = [
  { note: 36, label: 'Kick', key: 'a', color: colors.brass },
  { note: 35, label: 'Kick 2', key: 'z', color: colors.brass },
  { note: 38, label: 'Snare', key: 's', color: '#e07a62' },
  { note: 40, label: 'Snare 2', key: 'x', color: '#e07a62' },
  { note: 37, label: 'Stick', key: 'c', color: '#e07a62' },
  { note: 42, label: 'Hat', key: 'd', color: '#6eafc4' },
  { note: 46, label: 'Open', key: 'f', color: '#6eafc4' },
  { note: 44, label: 'Pedal', key: 'v', color: '#6eafc4' },
  { note: 51, label: 'Ride', key: 'g', color: '#d9c49a' },
  { note: 49, label: 'Crash', key: 'h', color: '#d9c49a' },
  { note: 50, label: 'Tom', key: 't', color: '#d09868' },
  { note: 45, label: 'Floor', key: 'y', color: colors.brass },
];

const METERS = [3, 4, 5, 6, 7];

type MidiInput = { onmidimessage: ((event: { data?: Uint8Array }) => void) | null };
type MidiAccess = {
  inputs: { values: () => Iterable<MidiInput> };
  onstatechange: (() => void) | null;
};

export function DrumMachine({
  groove,
  stepsPerBar,
  playhead,
  playing,
  bpm,
  meter,
  onToggle,
  onStop,
  onTempo,
  onMeter,
  onKit,
  onExportMidi,
  onExportZip,
  onExportFolder,
  onExportAll,
  exportName,
  flush,
  quantize,
  onEdit,
  onMove,
  onMoveEnd,
  onSave,
  onMidiNote,
}: {
  groove: Groove | null;
  stepsPerBar: number;
  playhead: number;
  playing: boolean;
  bpm: number;
  meter: number;
  onToggle: () => void;
  onStop: () => void;
  onTempo: (value: number) => void;
  onMeter: (beats: number) => void;
  onKit?: (id: KitId) => void;
  onExportMidi?: () => void;
  onExportZip?: () => void;
  onExportFolder?: () => void;
  onExportAll?: () => void;
  exportName?: string;
  flush?: boolean;
  quantize?: number;
  onQuantize?: (amount: number) => void;
  onEdit?: (step: number, note: number, velocity: number | null) => void;
  onMove?: (fromStep: number, fromNote: number, toStep: number, toNote: number) => void;
  onMoveEnd?: () => void;
  onSave?: () => void;
  onMidiNote?: (note: number, velocity: number) => void;
}) {
  const { kitId, setKit, shape, setShape } = useSession();
  const [kitOpen, setKitOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [kitBox, setKitBox] = useState({ x: 0, y: 0 });
  const [width, setWidth] = useState(640);
  const [midiReady, setMidiReady] = useState(false);
  const [quantizeAmount, setQuantizeAmount] = useState(quantize ?? 100);
  const [swingAmount, setSwingAmount] = useState(0);
  const [muted, setMuted] = useState<number[]>([]);
  const [solo, setSolo] = useState<number[]>([]);
  const midiHandler = useRef(onMidiNote);
  const playingRef = useRef(playing);
  midiHandler.current = onMidiNote;
  playingRef.current = playing;
  const kitButtonRef = useRef<View>(null);
  const bar = groove && playhead >= 0 ? Math.floor(playhead / Math.max(1, stepsPerBar)) + 1 : 0;
  const beat = groove && playhead >= 0 ? Math.floor((playhead % Math.max(1, stepsPerBar)) / Math.max(1, stepsPerBar / groove.beatsPerBar)) + 1 : 0;

  const setShapeValue = (key: keyof KitShape, value: number) => {
    const next = Math.max(0, Math.min(100, Math.round(value)));
    if (next === shape[key]) return;
    setShape({ ...shape, [key]: next });
  };

  const chooseKit = (id: KitId) => {
    setKitOpen(false);
    if (onKit) onKit(id);
    else if (id !== kitId) {
      onStop();
      void setKit(id);
    }
  };

  useEffect(() => {
    setPatternFeel(quantizeAmount, swingAmount);
  }, [quantizeAmount, swingAmount]);

  useEffect(() => {
    setPatternMix(muted, solo);
  }, [muted, solo]);

  const toggleMute = (note: number) => {
    setMuted((current) => (current.includes(note) ? current.filter((item) => item !== note) : [...current, note]));
  };

  const toggleSolo = (note: number) => {
    setSolo((current) => (current.includes(note) ? current.filter((item) => item !== note) : [...current, note]));
  };

  const stepKit = (delta: number) => {
    const index = KITS.findIndex((kit) => kit.id === kitId);
    const next = KITS[(index + delta + KITS.length) % KITS.length];
    if (next) chooseKit(next.id);
  };

  const enableMidi = () => {
    const request = (navigator as Navigator & { requestMIDIAccess?: () => Promise<MidiAccess> }).requestMIDIAccess;
    if (!request) return;
    void request.call(navigator).then((access) => {
      const listen = (input: MidiInput) => {
        input.onmidimessage = (event) => {
          const data = event.data;
          if (!data || data.length < 3) return;
          const command = data[0] & 0xf0;
          const note = data[1];
          const velocity = data[2];
          if (command === 0x90 && velocity > 0) {
            playNote(note, velocity);
            if (playingRef.current) midiHandler.current?.(note, velocity);
          }
        };
      };
      setMidiReady(true);
      for (const input of access.inputs.values()) listen(input);
      access.onstatechange = () => {
        for (const input of access.inputs.values()) listen(input);
      };
    }).catch(() => undefined);
  };

  return (
    <View
      style={[styles.playerWell, flush && styles.flush, (kitOpen || exportOpen) && styles.front]}
      onLayout={(event) => {
        const next = event.nativeEvent.layout.width;
        setWidth((current) => (current === next ? current : next));
      }}
    >
      <View style={styles.deck}>
        <View style={styles.transportStrip}>
          <View style={styles.transportKeys}>
            <View style={styles.keyRow}>
              <Pressable accessibilityLabel={playing ? 'Pause' : 'Play'} style={styles.playKey} onPress={onToggle}>
                {playing ? (
                  <View style={styles.pauseIcon}>
                    <View style={styles.pauseBar} />
                    <View style={styles.pauseBar} />
                  </View>
                ) : (
                  <View style={styles.playIcon} />
                )}
              </Pressable>
              <Pressable accessibilityLabel="Stop" style={styles.stopKey} onPress={onStop}>
                <View style={styles.stopIcon} />
              </Pressable>
              <View style={styles.led}>
                <Text style={styles.ledText}>{groove && playhead >= 0 ? `${bar}.${beat}` : '—.—'}</Text>
              </View>
            </View>
            <View style={styles.meters}>
              {METERS.map((beats) => {
                const on = meter === beats;
                return (
                  <Pressable key={beats} onPress={() => onMeter(beats)} style={[styles.meter, on && styles.meterOn]}>
                    <Text style={[styles.meterText, on && styles.meterTextOn]}>{beats}/4</Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
          <Knob label="Tempo" value={bpm} min={50} max={220} onChange={onTempo} />
          <Knob label="Quantize" value={quantizeAmount} min={0} max={100} onChange={setQuantizeAmount} />
          <Knob label="Swing" value={swingAmount} min={0} max={100} onChange={setSwingAmount} />
          <Pressable accessibilityLabel="Enable MIDI input" onPress={enableMidi} style={[styles.midiKey, midiReady && styles.midiKeyOn]}>
            <Text style={[styles.midiText, midiReady && styles.midiTextOn]}>{midiReady ? 'MIDI' : 'MIDI in'}</Text>
          </Pressable>
        </View>
        <View style={styles.kitStrip}>
          <View style={styles.kitSlot}>
            <View style={styles.kitControl}>
              <View ref={kitButtonRef} collapsable={false}>
                <Pressable
                  accessibilityLabel="Choose kit"
                  style={styles.kitButton}
                  onPress={() => {
                    setExportOpen(false);
                    setKitOpen((open) => {
                      if (!open) {
                        kitButtonRef.current?.measureInWindow((x, y, _w, height) => setKitBox({ x, y: y + height + 4 }));
                      }
                      return !open;
                    });
                  }}
                >
                  <Text style={styles.kitButtonText} numberOfLines={1}>
                    {KITS.find((kit) => kit.id === kitId)?.label} kit
                  </Text>
                  <View style={styles.kitCaret}>
                    <Caret direction={kitOpen ? 'up' : 'down'} size={7} />
                  </View>
                </Pressable>
              </View>
              <View style={styles.kitBank}>
                <Pressable accessibilityLabel="Previous kit" style={styles.kitStep} onPress={() => stepKit(-1)}>
                  <Caret direction="up" size={8} />
                </Pressable>
                <Pressable accessibilityLabel="Next kit" style={styles.kitStep} onPress={() => stepKit(1)}>
                  <Caret direction="down" size={8} />
                </Pressable>
              </View>
            </View>
          </View>
          <View style={styles.knobRow}>
            {(
              [
                ['tone', 'Tone'],
                ['punch', 'Punch'],
                ['room', 'Room'],
              ] as const
            ).map(([key, label]) => (
              <Knob key={key} label={label} value={shape[key]} min={0} max={100} onChange={(value) => setShapeValue(key, value)} />
            ))}
          </View>
        </View>
      </View>
      <View style={styles.gridStage}>
        <Pressable
          accessibilityLabel="Export options"
          style={styles.gridGear}
          onPress={() => {
            setKitOpen(false);
            setExportOpen((open) => !open);
          }}
        >
          <GearMark />
        </Pressable>
        {groove ? (
          <StepGrid
            groove={groove}
            stepsPerBar={stepsPerBar}
            playhead={playing ? playhead : -1}
            availableWidth={Math.max(280, width - 28)}
            maxHeight={300}
            onEdit={onEdit}
            muted={muted}
            solo={solo}
            swing={swingAmount}
            onMute={toggleMute}
            onSolo={toggleSolo}
            onMove={onMove}
            onMoveEnd={onMoveEnd}
            onSave={onSave}
          />
        ) : (
          <Text style={styles.note}>Pick a groove.</Text>
        )}
        {exportOpen ? (
          <View style={styles.exportMenu}>
            <Text style={styles.exportTitle} numberOfLines={1}>
              {exportName ?? groove?.name ?? 'Open a beat'}
            </Text>
            <Pressable style={styles.exportItem} disabled={!onExportMidi} onPress={onExportMidi}>
              <Text style={[styles.exportItemText, !onExportMidi && styles.exportItemOff]}>This groove</Text>
            </Pressable>
            <Pressable style={styles.exportItem} disabled={!onExportZip} onPress={onExportZip}>
              <Text style={[styles.exportItemText, !onExportZip && styles.exportItemOff]}>This song</Text>
            </Pressable>
            <Pressable style={styles.exportItem} disabled={!onExportFolder} onPress={onExportFolder}>
              <Text style={[styles.exportItemText, !onExportFolder && styles.exportItemOff]}>This folder</Text>
            </Pressable>
            <Pressable style={styles.exportItem} disabled={!onExportAll} onPress={onExportAll}>
              <Text style={[styles.exportItemText, !onExportAll && styles.exportItemOff]}>All grooves</Text>
            </Pressable>
          </View>
        ) : null}
      </View>
      <View style={styles.pads}>
        {PADS.map((pad) => (
          <Pressable key={pad.note} onPressIn={() => playNote(pad.note, 114)} style={styles.pad}>
            <View style={[styles.padMark, { backgroundColor: pad.color }]} />
            <Text style={styles.padLabel}>{pad.label}</Text>
            <Text style={styles.padKey}>{pad.key.toUpperCase()}</Text>
          </Pressable>
        ))}
      </View>
      {kitOpen || exportOpen ? (
        <Pressable
          style={styles.kitBackdrop}
          onPress={() => {
            setKitOpen(false);
            setExportOpen(false);
          }}
        />
      ) : null}
      {kitOpen ? (
        <View style={[styles.kitList, { top: kitBox.y, left: kitBox.x }, Platform.OS === 'web' ? ({ position: 'fixed' } as unknown as View['props']['style']) : null]}>
          {KITS.map((kit) => {
            const on = kit.id === kitId;
            return (
              <Pressable key={kit.id} onPress={() => chooseKit(kit.id)} style={[styles.kitOption, on && styles.rowOn]}>
                <Text style={[styles.rowName, on && styles.rowNameOn]}>{kit.label} kit</Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}
    </View>
  );
}

function Caret({ direction, size = 8 }: { direction: 'up' | 'down'; size?: number }) {
  const side = { borderLeftWidth: size, borderRightWidth: size, borderLeftColor: 'transparent', borderRightColor: 'transparent' } as const;
  const tip = Math.round(size * 1.15);
  return direction === 'down' ? (
    <View style={[styles.caret, side, { borderTopWidth: tip, borderTopColor: colors.brass }]} />
  ) : (
    <View style={[styles.caret, side, { borderBottomWidth: tip, borderBottomColor: colors.brass }]} />
  );
}

function Knob({ label, value, min, max, onChange, onRelease }: { label: string; value: number; min: number; max: number; onChange: (value: number) => void; onRelease?: (value: number) => void }) {
  const drag = useRef({ y: 0, value: 0 });
  const latest = useRef(value);
  latest.current = value;
  const span = Math.max(1, max - min);
  const angle = -140 + ((value - min) / span) * 280;
  return (
    <View
      accessibilityRole="adjustable"
      accessibilityLabel={label}
      style={styles.knobBlock}
      onStartShouldSetResponder={() => true}
      onMoveShouldSetResponder={() => true}
      onResponderTerminationRequest={() => false}
      onResponderGrant={(event) => {
        drag.current = { y: event.nativeEvent.pageY, value };
      }}
      onResponderMove={(event) => {
        const dy = drag.current.y - event.nativeEvent.pageY;
        const next = Math.max(min, Math.min(max, Math.round(drag.current.value + dy * (span / 110))));
        latest.current = next;
        onChange(next);
      }}
      onResponderRelease={() => onRelease?.(latest.current)}
    >
      <View style={styles.knobHit}>
        <View style={styles.knobBezel}>
          <View style={styles.knobMark} />
          <View style={[styles.knobDial, { transform: [{ rotate: `${angle}deg` }] }]}>
            <View style={styles.knobNeedle} />
          </View>
        </View>
      </View>
      <Text style={styles.knobValue}>{Math.round(value)}</Text>
      <Text style={styles.knobLabel}>{label}</Text>
    </View>
  );
}

function GearMark() {
  return (
    <View style={styles.gearIcon}>
      {Array.from({ length: 8 }, (_, index) => (
        <View key={index} style={[styles.gearTooth, { transform: [{ rotate: `${index * 45}deg` }] }]} />
      ))}
      <View style={styles.gearHole} />
    </View>
  );
}

const styles = StyleSheet.create({
  playerWell: {
    minHeight: 0,
    marginHorizontal: 12,
    padding: 12,
    gap: 8,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#3d5160',
    backgroundColor: '#050403',
    overflow: 'visible',
  },
  flush: { marginHorizontal: 0 },
  front: { zIndex: 40, position: 'relative' },
  deck: { flexDirection: 'row', alignItems: 'stretch', gap: 8, overflow: 'visible', zIndex: 8 },
  transportStrip: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 16,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 6,
    backgroundColor: '#2c261f',
    borderWidth: 1,
    borderColor: '#6b5e4c',
    borderBottomColor: '#15120e',
    borderBottomWidth: 3,
  },
  transportKeys: { gap: 8 },
  keyRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  playKey: {
    width: 72,
    height: 56,
    borderRadius: 3,
    backgroundColor: colors.brass,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#f0c27a',
    borderBottomWidth: 5,
    borderBottomColor: '#8a6424',
  },
  playIcon: {
    width: 0,
    height: 0,
    marginLeft: 3,
    borderTopWidth: 11,
    borderBottomWidth: 11,
    borderLeftWidth: 16,
    borderTopColor: 'transparent',
    borderBottomColor: 'transparent',
    borderLeftColor: colors.ink,
  },
  pauseIcon: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  pauseBar: { width: 5, height: 18, borderRadius: 1, backgroundColor: colors.ink },
  stopKey: {
    width: 72,
    height: 56,
    borderRadius: 3,
    backgroundColor: '#3a342c',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#6b6256',
    borderBottomWidth: 5,
    borderBottomColor: '#16130f',
  },
  stopIcon: { width: 16, height: 16, borderRadius: 1, backgroundColor: colors.text },
  led: {
    minWidth: 84,
    height: 56,
    paddingHorizontal: 10,
    borderRadius: 3,
    backgroundColor: '#050403',
    borderWidth: 1,
    borderColor: '#1c1916',
    alignItems: 'center',
    justifyContent: 'center',
  },
  ledText: { color: '#e7b45a', fontFamily: fonts.mono, fontSize: 22, letterSpacing: 1 },
  meters: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  meter: { paddingHorizontal: 6, paddingVertical: 4, borderRadius: 6, borderWidth: 1, borderColor: 'transparent' },
  meterOn: { borderColor: '#8d7d62', backgroundColor: '#241f18' },
  meterText: { color: colors.faint, fontFamily: fonts.mono, fontSize: 12 },
  meterTextOn: { color: colors.brass },
  kitStrip: {
    flex: 1.15,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 16,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 6,
    backgroundColor: '#1a242c',
    borderWidth: 1,
    borderColor: '#3d5160',
    borderBottomColor: '#0c1216',
    borderBottomWidth: 3,
    overflow: 'visible',
    zIndex: 12,
  },
  kitSlot: { position: 'relative', zIndex: 40, flexShrink: 0 },
  kitControl: { flexDirection: 'row', alignItems: 'stretch', gap: 4 },
  kitButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, height: 48, minWidth: 188, paddingLeft: 12, paddingRight: 8, borderRadius: 6, borderWidth: 1, borderColor: '#8d7d62', backgroundColor: '#141210' },
  kitButtonText: { color: colors.text, fontSize: 15, fontWeight: '600' },
  kitCaret: { width: 28, height: 28, borderRadius: 4, alignItems: 'center', justifyContent: 'center', backgroundColor: '#241f18', borderWidth: 1, borderColor: '#6b6256' },
  kitBank: { width: 36, gap: 4 },
  kitStep: { flex: 1, minHeight: 22, alignItems: 'center', justifyContent: 'center', borderRadius: 4, borderWidth: 1, borderColor: '#8d7d62', backgroundColor: '#141210' },
  caret: { width: 0, height: 0 },
  knobRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  knobBlock: { width: 58, alignItems: 'center', gap: 2 },
  knobHit: { width: 52, height: 52, alignItems: 'center', justifyContent: 'center' },
  knobBezel: { width: 48, height: 48, borderRadius: 24, backgroundColor: '#141210', borderWidth: 2, borderColor: '#6b6256', alignItems: 'center', justifyContent: 'center' },
  knobMark: { position: 'absolute', top: 3, width: 3, height: 5, borderRadius: 1, backgroundColor: '#8d7d62' },
  knobDial: { width: 36, height: 36, borderRadius: 18, backgroundColor: '#2c2822', alignItems: 'center' },
  knobNeedle: { width: 3, height: 12, borderRadius: 2, backgroundColor: colors.brass, marginTop: 3 },
  knobValue: { color: colors.text, fontFamily: fonts.mono, fontSize: 11 },
  knobLabel: { color: colors.faint, fontSize: 10, letterSpacing: 0.4 },
  gridStage: { position: 'relative', zIndex: 6 },
  gridGear: { position: 'absolute', top: 0, right: 0, zIndex: 7, width: 22, height: 22, alignItems: 'center', justifyContent: 'center' },
  gearIcon: { width: 15, height: 15, alignItems: 'center', justifyContent: 'center' },
  gearTooth: { position: 'absolute', width: 4, height: 15, borderRadius: 1, backgroundColor: colors.brass },
  gearHole: { width: 5, height: 5, borderRadius: 3, backgroundColor: '#070605', zIndex: 2 },
  midiKey: { minWidth: 64, height: 36, borderRadius: 6, borderWidth: 1, borderColor: '#3d5160', backgroundColor: '#121a20', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8 },
  midiKeyOn: { borderColor: '#3ec6c0', backgroundColor: '#12343a' },
  midiText: { color: colors.muted, fontFamily: fonts.mono, fontSize: 11 },
  midiTextOn: { color: '#7ef0e8' },
  exportMenu: { position: 'absolute', top: 22, right: 0, width: 200, borderRadius: 8, borderWidth: 1, borderColor: colors.line, backgroundColor: '#1a1713', zIndex: 50, overflow: 'hidden' },
  exportTitle: { color: colors.faint, fontSize: 11, paddingHorizontal: 10, paddingTop: 8, paddingBottom: 4 },
  exportItem: { paddingVertical: 8, paddingHorizontal: 10 },
  exportItemText: { color: colors.text, fontSize: 13 },
  exportItemOff: { color: colors.faint },
  note: { color: colors.muted, fontSize: 12, lineHeight: 16, paddingHorizontal: 4 },
  pads: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  pad: { minWidth: 48, borderWidth: 1, borderColor: colors.line, borderRadius: 6, backgroundColor: colors.sunken, paddingVertical: 4, paddingHorizontal: 6, alignItems: 'center' },
  padMark: { width: 16, height: 3, borderRadius: 1, marginBottom: 3 },
  padLabel: { color: colors.muted, fontFamily: fonts.mono, fontSize: 11 },
  padKey: { color: colors.faint, fontFamily: fonts.mono, fontSize: 10 },
  kitBackdrop: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, zIndex: 20 },
  kitList: { position: 'absolute', width: 220, borderRadius: 8, borderWidth: 1, borderColor: colors.line, backgroundColor: '#1a1713', overflow: 'hidden', zIndex: 80 },
  kitOption: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10, paddingHorizontal: 12 },
  rowOn: { backgroundColor: '#2a2418' },
  rowName: { color: colors.muted, fontSize: 13, fontWeight: '500', flex: 1 },
  rowNameOn: { color: colors.text },
});
