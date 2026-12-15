import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { fonts } from '../constants/theme';
import { useSession } from '../context/Session';
import { BANKS, FOLDERS, type Bank } from '../lib/banks';
import { ALL_SECTIONS, resolveBrief } from '../lib/brief';
import { deliver } from '../lib/deliver';
import { editGroove } from '../lib/edit';
import { grooveFile } from '../lib/export';
import { generateLibrary } from '../lib/generate';
import { GM_DRUMS } from '../lib/gm';
import { heardGroove, KITS, patternSteps, playPattern, setPatternFeel, setPatternMix, stopPattern, updatePatternHits, type KitId, type PatternPlayer } from '../lib/machine';
import type { Groove, Hit, Library } from '../lib/types';

const CORE = [36, 38, 42, 46, 51, 50, 48, 45, 43, 49, 57, 70];
const ORDER = [36, 35, 38, 40, 37, 39, 42, 46, 44, 51, 53, 50, 48, 47, 45, 43, 41, 49, 57, 55, 52, 59, 70, 54, 56];
const NAMES: Record<number, string> = {
  36: 'Kick',
  35: 'Kick 2',
  38: 'Snare',
  40: 'Snare 2',
  37: 'Stick',
  39: 'Clap',
  42: 'Hi-Hat',
  46: 'Open hat',
  44: 'Pedal hat',
  51: 'Ride',
  53: 'Bell',
  50: 'Rack tom 1',
  48: 'Rack tom 2',
  47: 'Rack tom 3',
  45: 'Floor tom 1',
  43: 'Floor tom 2',
  41: 'Floor tom 3',
  49: 'Crash 1',
  57: 'Crash 2',
  55: 'Splash',
  52: 'China',
  59: 'Ride 2',
  70: 'Shaker',
  54: 'Tambourine',
  56: 'Cowbell',
};

function drumName(note: number): string {
  return NAMES[note] ?? GM_DRUMS.find((row) => row.note === note)?.label ?? String(note);
}

function drumColor(note: number): string {
  const group = GM_DRUMS.find((row) => row.note === note)?.group;
  if (group === 'kick') return '#e2a84a';
  if (group === 'snare') return '#ef6b4a';
  if (group === 'hat') return '#3ec6c0';
  if (group === 'tom') return '#d09868';
  if (group === 'perc') return '#8fbf73';
  return '#d9c49a';
}

function stepsOf(groove: Groove): number {
  return groove.beatsPerBar * 4;
}

function libraryFor(bank: Bank): Library {
  return {
    ...generateLibrary({
      ...resolveBrief({
        prompt: bank.prompt,
        styleId: bank.styleId,
        drummerId: bank.drummerId,
        bpm: bank.bpm,
        feel: 'auto',
        loopBars: bank.loopBars,
        variations: bank.variations,
        sections: bank.sections,
        seed: bank.seed,
      }),
      catalogId: bank.catalogId,
    }),
    id: `bank-${bank.id}`,
    folder: bank.folder,
  };
}

function firstGroove(library: Library): Groove | null {
  return library.grooves.find((groove) => groove.section === 'verse') ?? library.grooves[0] ?? library.form;
}

function blankLibrary(bpm: number): Library {
  const bars = 2;
  const beats = 4;
  const groove: Groove = {
    id: `groove-${Date.now()}`,
    name: 'Untitled',
    section: 'verse',
    variation: 1,
    bars,
    beatsPerBar: beats,
    bpm,
    lengthTicks: bars * beats * 480,
    hits: [],
    blurb: '',
    role: 'loop',
  };
  return {
    id: `draft-${Date.now()}`,
    createdAt: Date.now(),
    title: 'Untitled',
    summary: `${bpm} bpm · 2 bars`,
    brief: {
      prompt: '',
      styleId: 'pop',
      drummerId: 'session',
      bpm,
      feel: 'straight',
      loopBars: 2,
      variations: 1,
      sections: ['verse'],
      seed: 1,
      notes: [],
    },
    grooves: [groove],
    form: null,
    source: 'Editor',
    folder: 'My files',
  };
}

function withMeter(groove: Groove, beats: number): Groove {
  if (groove.beatsPerBar === beats) return groove;
  const from = groove.beatsPerBar * 480;
  const to = beats * 480;
  const hits: Hit[] = [];
  for (let bar = 0; bar < groove.bars; bar += 1) {
    for (const hit of groove.hits) {
      const into = hit.tick - bar * from;
      if (into < 0 || into >= from || into >= to) continue;
      hits.push({ ...hit, tick: bar * to + into });
    }
  }
  return { ...groove, beatsPerBar: beats, lengthTicks: groove.bars * to, hits };
}

function withBars(groove: Groove, bars: number): Groove {
  const next = Math.max(1, Math.min(8, bars));
  const lengthTicks = next * groove.beatsPerBar * 480;
  return { ...groove, bars: next, lengthTicks, hits: groove.hits.filter((hit) => hit.tick < lengthTicks) };
}

export function Editor() {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const { libraries, saveLibrary, deleteLibrary, kitId, setKit } = useSession();
  const cache = useRef(new Map<string, Library>());
  const player = useRef<PatternPlayer | null>(null);
  const focused = useRef(true);
  const arm = useRef({ key: '', at: 0 });
  const [library, setLibrary] = useState<Library | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [paused, setPaused] = useState(false);
  const [playhead, setPlayhead] = useState(-1);
  const [bpm, setBpm] = useState(100);
  const [quantize, setQuantize] = useState(100);
  const [swing, setSwing] = useState(0);
  const [muted, setMuted] = useState<number[]>([]);
  const [solo, setSolo] = useState<number[]>([]);
  const [activeNote, setActiveNote] = useState(36);
  const [panel, setPanel] = useState<'banks' | 'files' | null>(null);
  const [folderId, setFolderId] = useState('funk');
  const [fileFolder, setFileFolder] = useState('All');
  const [name, setName] = useState('');
  const [folderName, setFolderName] = useState('My files');
  const [message, setMessage] = useState('');
  const [kitOpen, setKitOpen] = useState(false);
  const [velocityReadout, setVelocityReadout] = useState<number | null>(null);

  const groove = useMemo(() => {
    if (!library) return null;
    if (library.form?.id === selectedId) return library.form;
    return library.grooves.find((item) => item.id === selectedId) ?? firstGroove(library);
  }, [library, selectedId]);

  const saved = Boolean(library?.id.startsWith('file-'));

  useEffect(() => {
    const bank = BANKS.find((item) => item.folder === 'funk' && item.group === 'loop') ?? BANKS[0];
    if (!bank) return;
    const next = libraryFor(bank);
    cache.current.set(bank.id, next);
    setLibrary(next);
    setSelectedId(firstGroove(next)?.id ?? null);
    setBpm(next.brief.bpm);
    setName(next.title);
    setFolderName('My files');
  }, []);

  useEffect(() => {
    setPatternFeel(quantize, swing);
  }, [quantize, swing]);

  useEffect(() => {
    setPatternMix(muted, solo);
  }, [muted, solo]);

  useFocusEffect(
    useCallback(() => {
      focused.current = true;
      return () => {
        focused.current = false;
        player.current?.stop();
        player.current = null;
        stopPattern();
      };
    }, []),
  );

  const writeGroove = (nextGroove: Groove) => {
    setLibrary((current) => {
      if (!current) return current;
      const next = {
        ...current,
        grooves: current.grooves.map((item) => (item.id === nextGroove.id ? nextGroove : item)),
        form: current.form?.id === nextGroove.id ? nextGroove : current.form,
      };
      const bankId = current.id.startsWith('bank-') ? current.id.slice(5) : null;
      if (bankId) cache.current.set(bankId, next);
      return next;
    });
    if (playingId === nextGroove.id) updatePatternHits(nextGroove.hits);
  };

  const begin = (next: Groove, tempo: number) => {
    player.current?.stop();
    setPatternFeel(quantize, swing);
    setPatternMix(muted, solo);
    player.current = playPattern(next, tempo, stepsOf(next), (step) => {
      if (focused.current) setPlayhead(step);
    });
    setPlayingId(next.id);
    setPaused(false);
  };

  const stop = () => {
    player.current?.stop();
    player.current = null;
    setPaused(false);
    setPlayingId(null);
    setPlayhead(-1);
  };

  const loadLibrary = (next: Library, play: boolean) => {
    const picked = firstGroove(next);
    setLibrary(next);
    setSelectedId(picked?.id ?? null);
    setBpm(next.brief.bpm);
    setName(next.title);
    setFolderName(next.folder && next.folder !== 'sung' && next.folder !== 'recent' ? next.folder : 'My files');
    setMessage('');
    if (play && picked) begin({ ...picked, bpm: next.brief.bpm }, next.brief.bpm);
    else stop();
  };

  const openBank = (bank: Bank, play: boolean) => {
    const cached = cache.current.get(bank.id);
    const next = cached ?? libraryFor(bank);
    if (!cached) cache.current.set(bank.id, next);
    loadLibrary(next, play);
  };

  const chooseGroove = (next: Groove, play: boolean) => {
    setSelectedId(next.id);
    if (play || (playingId && !paused)) begin({ ...next, bpm }, bpm);
    else if (playingId) stop();
  };

  const toggle = () => {
    if (!groove) return;
    if (playingId === groove.id && !paused) {
      player.current?.pause();
      setPaused(true);
      return;
    }
    if (playingId === groove.id && paused) {
      player.current?.resume();
      setPaused(false);
      return;
    }
    begin(groove, bpm);
  };

  const edit = (step: number, note: number, velocity: number | null) => {
    if (!groove) return;
    setActiveNote(note);
    const next = editGroove({ ...groove, bpm }, stepsOf(groove), step, note, velocity);
    writeGroove(next);
    if (velocity == null) setVelocityReadout(null);
    else setVelocityReadout(Math.max(1, Math.min(127, Math.round(velocity))));
  };

  const changeTempo = (value: number) => {
    const next = Math.max(50, Math.min(220, Math.round(value)));
    setBpm(next);
    player.current?.setTempo(next);
    if (groove) writeGroove({ ...groove, bpm: next });
  };

  const changeMeter = (beats: number) => {
    if (!groove || groove.beatsPerBar === beats) return;
    const next = withMeter({ ...groove, bpm }, beats);
    writeGroove(next);
    if (playingId === groove.id) begin(next, bpm);
  };

  const changeBars = (bars: number) => {
    if (!groove) return;
    const next = withBars({ ...groove, bpm }, bars);
    writeGroove(next);
    if (playingId === groove.id) begin(next, bpm);
  };

  const save = async (asCopy = false) => {
    if (!library || !groove) return;
    const title = name.trim() || groove.name || 'Untitled';
    const folder = folderName.trim() || 'My files';
    const keepId = !asCopy && library.id.startsWith('file-');
    const id = keepId ? library.id : `file-${Date.now()}`;
    const named = { ...groove, name: library.grooves.length === 1 ? title : groove.name, bpm };
    const next: Library = {
      ...library,
      id,
      createdAt: keepId ? library.createdAt : Date.now(),
      title,
      summary: `${bpm} bpm · ${groove.bars} bars`,
      folder,
      source: 'Editor',
      brief: { ...library.brief, bpm, prompt: title },
      grooves: library.grooves.map((item) => (item.id === groove.id ? named : { ...item, bpm })),
      form: library.form ? { ...library.form, bpm } : null,
    };
    await saveLibrary(next);
    setLibrary(next);
    setName(title);
    setMessage(keepId ? 'Saved.' : 'Saved a copy in your files.');
    setPanel('files');
    setFileFolder(folder);
  };

  const makeNew = () => {
    const next = blankLibrary(bpm);
    loadLibrary(next, false);
    setPanel(null);
  };

  const rows = useMemo(() => {
    const used = new Set((groove?.hits ?? []).map((hit) => hit.note));
    const core = new Set(CORE);
    const notes = ORDER.filter((note) => core.has(note) || used.has(note));
    for (const note of used) if (!notes.includes(note)) notes.push(note);
    return notes.map((note) => ({ note, label: drumName(note) }));
  }, [groove]);

  const grid = useMemo(() => {
    if (!groove) return { steps: 0, ticksPerStep: 120, cells: new Map<string, number>() };
    const stepsPerBar = stepsOf(groove);
    const { totalSteps, ticksPerStep } = patternSteps(groove, stepsPerBar);
    const cells = new Map<string, number>();
    for (const hit of groove.hits) {
      const step = Math.round(hit.tick / ticksPerStep);
      if (step < 0 || step >= totalSteps) continue;
      const key = `${hit.note}:${step}`;
      cells.set(key, Math.max(cells.get(key) ?? 0, hit.velocity));
    }
    return { steps: totalSteps, ticksPerStep, cells };
  }, [groove]);

  const panelWidth = panel ? Math.min(380, Math.max(280, width * 0.32)) : 0;
  const gridWidth = Math.max(240, width - panelWidth - 176);
  const col = groove ? Math.max(16, (width - panelWidth - 196) / Math.max(1, grid.steps)) : 16;
  const contentWidth = col * Math.max(1, grid.steps);
  const playing = Boolean(groove && playingId === groove.id && !paused);
  const stepsPerBar = groove ? stepsOf(groove) : 16;
  const bar = playhead >= 0 ? Math.floor(playhead / stepsPerBar) + 1 : 0;
  const beat = playhead >= 0 ? Math.floor((playhead % stepsPerBar) / 4) + 1 : 0;
  const styleFolders = FOLDERS.filter((item) => item.id !== 'sung' && item.id !== 'recent');
  const banksHere = BANKS.filter((item) => item.folder === folderId);
  const fileFolders = ['All', ...Array.from(new Set(libraries.map((item) => item.folder || 'My files')))];
  const files = libraries.filter((item) => fileFolder === 'All' || (item.folder || 'My files') === fileFolder);
  const kit = KITS.find((item) => item.id === kitId) ?? KITS[0];

  const tapBank = (bank: Bank) => {
    const now = Date.now();
    const again = arm.current.key === bank.id && now - arm.current.at < 400;
    arm.current = { key: bank.id, at: now };
    openBank(bank, again || Boolean(playingId && !paused));
  };

  return (
    <View style={[styles.page, { height, paddingTop: insets.top }]}>
      <View style={styles.header}>
        <Text style={styles.brand}>Groovewright</Text>
        <Pressable onPress={() => setPanel(panel === 'banks' ? null : 'banks')} style={[styles.headerButton, panel === 'banks' && styles.headerButtonOn]}>
          <Text style={styles.headerButtonText}>Banks</Text>
        </Pressable>
        <Pressable onPress={() => setPanel(panel === 'files' ? null : 'files')} style={[styles.headerButton, panel === 'files' && styles.headerButtonOn]}>
          <Text style={styles.headerButtonText}>Files</Text>
        </Pressable>
        <Pressable onPress={makeNew} style={styles.headerButton}>
          <Text style={styles.headerButtonText}>New</Text>
        </Pressable>
        <TextInput value={name} onChangeText={setName} placeholder="Name this file" placeholderTextColor="#6d6458" style={styles.name} />
        <Text style={styles.origin}>{saved ? 'Saved file' : library?.id.startsWith('bank-') ? 'Bank groove' : 'New file'}</Text>
        <Pressable onPress={() => void save(false)} style={styles.save}>
          <Text style={styles.saveText}>{saved ? 'Save' : 'Save copy'}</Text>
        </Pressable>
        <Pressable
          onPress={() => {
            if (!groove) return;
            void deliver(`${name || groove.name}.mid`, grooveFile(heardGroove({ ...groove, bpm, name: name || groove.name }, stepsOf(groove))), 'audio/midi');
          }}
          style={styles.headerButton}
        >
          <Text style={styles.headerButtonText}>MIDI</Text>
        </Pressable>
      </View>
      {message ? <Text style={styles.message}>{message}</Text> : null}
      <View style={styles.body}>
        {panel ? (
          <View style={[styles.panel, { width: panelWidth }]}>
            {panel === 'banks' ? (
              <View style={styles.panelRow}>
                <ScrollView style={styles.folderCol}>
                  {styleFolders.map((folder) => {
                    const count = BANKS.filter((item) => item.folder === folder.id).length;
                    const on = folder.id === folderId;
                    return (
                      <Pressable key={folder.id} onPress={() => setFolderId(folder.id)} style={[styles.folderRow, on && styles.folderRowOn]}>
                        <Text style={[styles.folderLabel, on && styles.folderLabelOn]} numberOfLines={1}>{folder.label}</Text>
                        <Text style={styles.folderCount}>{count}</Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>
                <ScrollView style={styles.listCol}>
                  {banksHere.map((bank) => (
                    <Pressable key={bank.id} onPress={() => tapBank(bank)} style={styles.listRow}>
                      <Text style={styles.listTitle} numberOfLines={1}>{bank.name}</Text>
                      <Text style={styles.listMeta}>{bank.bpm} bpm · {bank.group === 'song' ? 'song' : `${bank.loopBars} bars`}</Text>
                    </Pressable>
                  ))}
                </ScrollView>
              </View>
            ) : (
              <View style={styles.files}>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
                  {fileFolders.map((folder) => (
                    <Pressable key={folder} onPress={() => setFileFolder(folder)} style={[styles.chip, fileFolder === folder && styles.chipOn]}>
                      <Text style={[styles.chipText, fileFolder === folder && styles.chipTextOn]}>{folder === 'sung' ? 'Your beats' : folder === 'recent' ? 'Described' : folder}</Text>
                    </Pressable>
                  ))}
                </ScrollView>
                <Text style={styles.fileHint}>Folder for the next save</Text>
                <TextInput value={folderName} onChangeText={setFolderName} style={styles.folderInput} />
                <ScrollView style={styles.listCol}>
                  {files.length === 0 ? <Text style={styles.empty}>No files in this folder yet.</Text> : null}
                  {files.map((item) => (
                    <View key={item.id} style={styles.fileRow}>
                      <Pressable style={styles.fileMain} onPress={() => loadLibrary(item, Boolean(playingId && !paused))}>
                        <Text style={styles.listTitle} numberOfLines={1}>{item.title}</Text>
                        <Text style={styles.listMeta}>{item.summary || item.folder || 'My files'}</Text>
                      </Pressable>
                      <Pressable onPress={() => void deleteLibrary(item.id)} style={styles.delete}>
                        <Text style={styles.deleteText}>Delete</Text>
                      </Pressable>
                    </View>
                  ))}
                </ScrollView>
              </View>
            )}
          </View>
        ) : null}
        <View style={styles.editor}>
          {library && (library.grooves.length > 1 || library.form) ? (
            <View style={styles.partsBar}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.partsScroll} contentContainerStyle={styles.parts}>
              {library.form ? (
                <Pressable onPress={() => chooseGroove(library.form!, Boolean(playingId && !paused))} style={[styles.part, selectedId === library.form.id && styles.partOn]}>
                  <Text style={styles.partText}>Song</Text>
                </Pressable>
              ) : null}
              {library.grooves.map((item) => {
                const section = ALL_SECTIONS.find((entry) => entry.id === item.section)?.label ?? item.section;
                return (
                  <Pressable key={item.id} onPress={() => chooseGroove(item, Boolean(playingId && !paused))} style={[styles.part, selectedId === item.id && styles.partOn]}>
                    <Text style={styles.partText} numberOfLines={1}>{item.name || section}</Text>
                  </Pressable>
                );
              })}
            </ScrollView>
            </View>
          ) : null}
          {groove ? (
            <ScrollView style={styles.gridFrame} contentContainerStyle={styles.gridContent}>
              <View style={styles.labelCol}>
                <View style={styles.rulerSpace} />
                {rows.map((row) => {
                  const isMuted = muted.includes(row.note);
                  const isSolo = solo.includes(row.note);
                  const on = row.note === activeNote;
                  return (
                    <View key={row.note} style={[styles.labelRow, on && styles.labelRowOn]}>
                      <Pressable style={styles.labelName} onPress={() => setActiveNote(row.note)}>
                        <Text style={[styles.labelText, on && styles.labelTextOn]} numberOfLines={1}>{row.label}</Text>
                      </Pressable>
                      <Pressable
                        accessibilityLabel={`Solo ${row.label}`}
                        onPress={() => setSolo((current) => (current.includes(row.note) ? current.filter((note) => note !== row.note) : [...current, row.note]))}
                        style={[styles.mix, isSolo && styles.soloOn]}
                      >
                        <Text style={[styles.mixText, isSolo && styles.mixTextOn]}>S</Text>
                      </Pressable>
                      <Pressable
                        accessibilityLabel={`Mute ${row.label}`}
                        onPress={() => setMuted((current) => (current.includes(row.note) ? current.filter((note) => note !== row.note) : [...current, row.note]))}
                        style={[styles.mix, isMuted && styles.muteOn]}
                      >
                        <Text style={[styles.mixText, isMuted && styles.mixTextOn]}>M</Text>
                      </Pressable>
                    </View>
                  );
                })}
                <View style={styles.laneLabel}>
                  <Text style={styles.laneLabelText}>Velocity</Text>
                </View>
              </View>
              <ScrollView horizontal showsHorizontalScrollIndicator style={{ width: gridWidth, height: 22 + rows.length * 28 + 96 }}>
                <View style={{ width: contentWidth }}>
                  <View style={styles.ruler}>
                    {Array.from({ length: grid.steps }, (_, step) => {
                      const beatStart = step % 4 === 0;
                      const barStart = step % stepsPerBar === 0;
                      const label = beatStart ? `${Math.floor(step / stepsPerBar) + 1}.${Math.floor((step % stepsPerBar) / 4) + 1}` : '';
                      return (
                        <View key={step} style={[styles.tick, { width: col }, barStart && styles.barTick]}>
                          <Text style={styles.tickText}>{label}</Text>
                        </View>
                      );
                    })}
                  </View>
                  {rows.map((row) => {
                    const hidden = muted.includes(row.note) || (solo.length > 0 && !solo.includes(row.note));
                    return (
                      <View key={row.note} style={[styles.gridRow, row.note === activeNote && styles.gridRowOn]}>
                        {Array.from({ length: grid.steps }, (_, step) => {
                          const velocity = grid.cells.get(`${row.note}:${step}`) ?? 0;
                          const barStart = step % stepsPerBar === 0;
                          const beatStart = step % 4 === 0;
                          const head = playing && step === playhead;
                          return (
                            <Cell
                              key={step}
                              width={col}
                              velocity={velocity}
                              color={drumColor(row.note)}
                              bar={barStart}
                              beat={beatStart}
                              head={head}
                              hidden={hidden}
                              onEdit={(next) => edit(step, row.note, next)}
                            />
                          );
                        })}
                      </View>
                    );
                  })}
                  <View style={styles.velocityLane}>
                    {Array.from({ length: grid.steps }, (_, step) => {
                      const velocity = grid.cells.get(`${activeNote}:${step}`) ?? 0;
                      return (
                        <LaneCell
                          key={step}
                          width={col}
                          velocity={velocity}
                          bar={step % stepsPerBar === 0}
                          onEdit={(next) => edit(step, activeNote, next)}
                        />
                      );
                    })}
                  </View>
                  {playing ? <View pointerEvents="none" style={[styles.playhead, { left: playhead * col }]} /> : null}
                </View>
              </ScrollView>
            </ScrollView>
          ) : (
            <View style={styles.emptyEditor}>
              <Text style={styles.empty}>Open a bank or start a new file.</Text>
            </View>
          )}
        </View>
      </View>
      <View style={[styles.transport, { paddingBottom: Math.max(10, insets.bottom) }]}>
        <Pressable accessibilityLabel="Stop" onPress={stop} style={styles.stop}>
          <View style={styles.stopMark} />
        </Pressable>
        <Pressable accessibilityLabel={playing ? 'Pause' : 'Play'} onPress={toggle} style={[styles.play, playing && styles.playOn]}>
          <Text style={styles.playText}>{playing ? 'Pause' : 'Play'}</Text>
        </Pressable>
        <View style={styles.led}>
          <Text style={styles.ledText}>{playhead >= 0 ? `${bar}.${beat}` : '—.—'}</Text>
        </View>
        <View style={styles.meterRow}>
          {[3, 4, 5, 6, 7].map((beats) => (
            <Pressable key={beats} onPress={() => changeMeter(beats)} style={[styles.meter, groove?.beatsPerBar === beats && styles.meterOn]}>
              <Text style={styles.meterText}>{beats}/4</Text>
            </Pressable>
          ))}
        </View>
        <DragValue label="Tempo" value={bpm} min={50} max={220} onChange={changeTempo} />
        <DragValue label="Bars" value={groove?.bars ?? 2} min={1} max={8} onChange={changeBars} />
        <DragValue label="Quantize" value={quantize} min={0} max={100} onChange={setQuantize} />
        <DragValue label="Swing" value={swing} min={0} max={100} onChange={setSwing} />
        <Text style={styles.readout}>{velocityReadout != null ? `Velocity ${velocityReadout}` : 'Drag a hit up or down'}</Text>
        <Pressable accessibilityLabel="Choose kit" onPress={() => setKitOpen((open) => !open)} style={styles.kitButton}>
          <Text style={styles.kitText}>{kit.label} kit</Text>
        </Pressable>
        {kitOpen ? (
          <View style={styles.kitMenu}>
            {KITS.map((item) => (
              <Pressable
                key={item.id}
                onPress={() => {
                  setKitOpen(false);
                  const was = Boolean(groove && playingId === groove.id && !paused);
                  stop();
                  void setKit(item.id).then(() => {
                    if (was && groove) begin(groove, bpm);
                  });
                }}
                style={styles.kitItem}
              >
                <Text style={styles.kitText}>{item.label} kit</Text>
              </Pressable>
            ))}
          </View>
        ) : null}
      </View>
    </View>
  );
}

function Cell({
  width,
  velocity,
  color,
  bar,
  beat,
  head,
  hidden,
  onEdit,
}: {
  width: number;
  velocity: number;
  color: string;
  bar: boolean;
  beat: boolean;
  head: boolean;
  hidden: boolean;
  onEdit: (velocity: number | null) => void;
}) {
  const on = velocity > 0;
  const pointerDown = (event: { nativeEvent: { clientY: number }; preventDefault?: () => void; stopPropagation?: () => void }) => {
    event.preventDefault?.();
    event.stopPropagation?.();
    const startY = event.nativeEvent.clientY;
    const start = on ? velocity : 100;
    let moved = false;
    const move = (ev: PointerEvent) => {
      const dy = startY - ev.clientY;
      if (Math.abs(dy) < 3) return;
      moved = true;
      onEdit(Math.max(1, Math.min(127, Math.round(start + dy * 1.5))));
    };
    const up = (ev: PointerEvent) => {
      if (!moved && Math.abs(startY - ev.clientY) < 3) onEdit(on ? null : 104);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };
  return (
    <View
      accessibilityLabel={on ? `Velocity ${velocity}` : 'Empty step'}
      accessibilityRole="button"
      onPointerDown={pointerDown}
      style={[styles.cell, { width }, bar && styles.cellBar, beat && styles.cellBeat, head && styles.cellHead]}
    >
      {on ? <View style={[styles.hit, { height: 6 + (velocity / 127) * 16, backgroundColor: color, opacity: hidden ? 0.25 : 1 }]} /> : null}
    </View>
  );
}

function LaneCell({ width, velocity, bar, onEdit }: { width: number; velocity: number; bar: boolean; onEdit: (velocity: number | null) => void }) {
  const pointerDown = (event: { nativeEvent: { clientY: number; locationY?: number }; preventDefault?: () => void; stopPropagation?: () => void }) => {
    event.preventDefault?.();
    event.stopPropagation?.();
    const startY = event.nativeEvent.clientY;
    const startLocal = event.nativeEvent.locationY ?? 48;
    const fromClient = (clientY: number) => {
      const local = startLocal + (clientY - startY);
      return Math.max(1, Math.min(127, Math.round((1 - local / 96) * 127)));
    };
    let moved = false;
    const move = (ev: PointerEvent) => {
      if (Math.abs(ev.clientY - startY) < 3) return;
      moved = true;
      onEdit(fromClient(ev.clientY));
    };
    const up = (ev: PointerEvent) => {
      if (!moved) onEdit(velocity > 0 ? null : fromClient(ev.clientY));
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };
  return (
    <View accessibilityRole="button" onPointerDown={pointerDown} style={[styles.laneCell, { width }, bar && styles.cellBar]}>
      {velocity > 0 ? <View style={[styles.laneBar, { height: 4 + (velocity / 127) * 84 }]} /> : null}
    </View>
  );
}

function DragValue({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (value: number) => void }) {
  const drag = useRef({ y: 0, value: 0 });
  return (
    <View
      accessibilityRole="adjustable"
      accessibilityLabel={label}
      style={styles.drag}
      onStartShouldSetResponder={() => true}
      onMoveShouldSetResponder={() => true}
      onResponderTerminationRequest={() => false}
      onResponderGrant={(event) => {
        drag.current = { y: event.nativeEvent.pageY, value };
      }}
      onResponderMove={(event) => {
        const dy = drag.current.y - event.nativeEvent.pageY;
        onChange(Math.max(min, Math.min(max, Math.round(drag.current.value + dy / 2))));
      }}
    >
      <Text style={styles.dragValue}>{value}</Text>
      <Text style={styles.dragLabel}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { backgroundColor: '#100e0c', flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 8, backgroundColor: '#1a1612', borderBottomWidth: 1, borderBottomColor: '#3a3228' },
  brand: { color: '#f3ead8', fontFamily: fonts.display, fontSize: 20, marginRight: 8 },
  headerButton: { borderWidth: 1, borderColor: '#4a4034', borderRadius: 4, paddingHorizontal: 10, paddingVertical: 6, backgroundColor: '#241e18' },
  headerButtonOn: { backgroundColor: '#3a2e22', borderColor: '#e2a84a' },
  headerButtonText: { color: '#f3ead8', fontSize: 13, fontWeight: '600' },
  name: { flex: 1, minWidth: 120, color: '#f3ead8', borderWidth: 1, borderColor: '#4a4034', borderRadius: 4, paddingHorizontal: 10, paddingVertical: 6, fontSize: 14, backgroundColor: '#0c0a08' },
  origin: { color: '#a89880', fontSize: 12 },
  save: { backgroundColor: '#e2a84a', borderRadius: 4, paddingHorizontal: 12, paddingVertical: 7 },
  saveText: { color: '#1a1208', fontWeight: '700', fontSize: 13 },
  message: { color: '#e2a84a', paddingHorizontal: 12, paddingTop: 4, fontSize: 12 },
  body: { flex: 1, flexDirection: 'row', minHeight: 0 },
  panel: { backgroundColor: '#17130f', borderRightWidth: 1, borderRightColor: '#3a3228', alignSelf: 'stretch' },
  panelRow: { flex: 1, flexDirection: 'row', minHeight: 0 },
  folderCol: { width: 148, borderRightWidth: 1, borderRightColor: '#2c261f' },
  listCol: { flex: 1 },
  folderRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 10, paddingVertical: 8 },
  folderRowOn: { backgroundColor: '#2a2218' },
  folderLabel: { color: '#cbbba4', fontSize: 13, flex: 1 },
  folderLabelOn: { color: '#f3ead8', fontWeight: '700' },
  folderCount: { color: '#8d7d68', fontFamily: fonts.mono, fontSize: 11 },
  listRow: { paddingHorizontal: 12, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: '#2a241c' },
  listTitle: { color: '#f3ead8', fontSize: 14 },
  listMeta: { color: '#8d7d68', fontSize: 11, marginTop: 2 },
  files: { flex: 1, padding: 8, gap: 8 },
  chips: { gap: 6, paddingBottom: 8 },
  chip: { borderWidth: 1, borderColor: '#4a4034', borderRadius: 99, paddingHorizontal: 10, paddingVertical: 4 },
  chipOn: { backgroundColor: '#3a2e22', borderColor: '#e2a84a' },
  chipText: { color: '#cbbba4', fontSize: 12 },
  chipTextOn: { color: '#f3ead8' },
  fileHint: { color: '#8d7d68', fontSize: 11 },
  folderInput: { color: '#f3ead8', borderWidth: 1, borderColor: '#4a4034', borderRadius: 4, paddingHorizontal: 8, paddingVertical: 6, marginBottom: 8, backgroundColor: '#0c0a08' },
  fileRow: { flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: '#2a241c' },
  fileMain: { flex: 1, paddingVertical: 8, paddingHorizontal: 4 },
  delete: { paddingHorizontal: 8, paddingVertical: 6 },
  deleteText: { color: '#ef6b4a', fontSize: 12 },
  empty: { color: '#8d7d68', padding: 12 },
  editor: { flex: 1, minWidth: 0, minHeight: 0, backgroundColor: '#14110e' },
  partsBar: { height: 40, maxHeight: 40, overflow: 'hidden' },
  partsScroll: { height: 40, maxHeight: 40, flexGrow: 0 },
  parts: { alignItems: 'center', flexDirection: 'row', gap: 6, paddingHorizontal: 8, height: 40 },
  part: { height: 28, justifyContent: 'center', borderWidth: 1, borderColor: '#3a3228', borderRadius: 4, paddingHorizontal: 8, backgroundColor: '#1c1814' },
  partOn: { borderColor: '#e2a84a', backgroundColor: '#3a2e22' },
  partText: { color: '#f3ead8', fontSize: 12 },
  gridFrame: { flex: 1, minHeight: 0 },
  gridContent: { flexDirection: 'row', alignItems: 'flex-start' },
  labelCol: { width: 176, backgroundColor: '#1a1612', borderRightWidth: 1, borderRightColor: '#3a3228' },
  rulerSpace: { height: 22 },
  labelRow: { height: 28, flexDirection: 'row', alignItems: 'center', paddingLeft: 8, gap: 4 },
  labelRowOn: { backgroundColor: '#2a2218' },
  labelName: { flex: 1, minWidth: 0 },
  labelText: { color: '#cbbba4', fontSize: 12 },
  labelTextOn: { color: '#f3ead8', fontWeight: '700' },
  mix: { width: 18, height: 18, borderRadius: 3, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#4a4034' },
  soloOn: { backgroundColor: '#12343a', borderColor: '#3ec6c0' },
  muteOn: { backgroundColor: '#4a2418', borderColor: '#ef6b4a' },
  mixText: { color: '#8d7d68', fontSize: 10, fontFamily: fonts.mono },
  mixTextOn: { color: '#f3ead8' },
  laneLabel: { height: 96, justifyContent: 'flex-end', padding: 8 },
  laneLabelText: { color: '#a89880', fontSize: 12 },
  ruler: { height: 22, flexDirection: 'row', backgroundColor: '#1c1814' },
  tick: { height: 22, justifyContent: 'flex-end' },
  barTick: { borderLeftWidth: 1, borderLeftColor: '#6a5a46' },
  tickText: { color: '#a89880', fontSize: 10, fontFamily: fonts.mono },
  gridRow: { height: 28, flexDirection: 'row', backgroundColor: '#16130f' },
  gridRowOn: { backgroundColor: '#221c16' },
  cell: { height: 28, alignItems: 'center', justifyContent: 'center', borderRightWidth: 1, borderRightColor: '#2a241c', borderBottomWidth: 1, borderBottomColor: '#241e18' },
  cellBeat: { borderLeftWidth: 1, borderLeftColor: '#3a3228' },
  cellBar: { borderLeftWidth: 1, borderLeftColor: '#6a5a46' },
  cellHead: { backgroundColor: '#3a3020' },
  hit: { width: '70%', borderRadius: 2 },
  velocityLane: { height: 96, flexDirection: 'row', backgroundColor: '#0c0a08', borderTopWidth: 1, borderTopColor: '#3a3228' },
  laneCell: { height: 96, justifyContent: 'flex-end', alignItems: 'center', borderRightWidth: 1, borderRightColor: '#241e18' },
  laneBar: { width: '60%', backgroundColor: '#e2a84a', borderTopLeftRadius: 2, borderTopRightRadius: 2 },
  playhead: { position: 'absolute', top: 0, bottom: 0, width: 2, backgroundColor: '#f3ead8' },
  emptyEditor: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  transport: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingTop: 8, backgroundColor: '#1a1612', borderTopWidth: 1, borderTopColor: '#3a3228', flexWrap: 'wrap' },
  stop: { width: 44, height: 36, backgroundColor: '#2a241c', alignItems: 'center', justifyContent: 'center', borderRadius: 3 },
  stopMark: { width: 12, height: 12, backgroundColor: '#f3ead8' },
  play: { height: 36, paddingHorizontal: 16, backgroundColor: '#e2a84a', alignItems: 'center', justifyContent: 'center', borderRadius: 3 },
  playOn: { backgroundColor: '#c4842e' },
  playText: { color: '#1a1208', fontWeight: '800' },
  led: { backgroundColor: '#050403', borderRadius: 3, paddingHorizontal: 10, paddingVertical: 6, minWidth: 54, alignItems: 'center' },
  ledText: { color: '#e7b45a', fontFamily: fonts.mono, fontSize: 16 },
  meterRow: { flexDirection: 'row', gap: 4 },
  meter: { paddingHorizontal: 6, paddingVertical: 4, borderRadius: 3, borderWidth: 1, borderColor: '#4a4034' },
  meterOn: { borderColor: '#e2a84a', backgroundColor: '#3a2e22' },
  meterText: { color: '#f3ead8', fontSize: 11, fontFamily: fonts.mono },
  drag: { alignItems: 'center', minWidth: 52 },
  dragValue: { color: '#f3ead8', fontFamily: fonts.mono, fontSize: 14 },
  dragLabel: { color: '#8d7d68', fontSize: 10 },
  readout: { color: '#a89880', fontSize: 12, flexGrow: 1 },
  kitButton: { borderWidth: 1, borderColor: '#4a4034', borderRadius: 4, paddingHorizontal: 10, paddingVertical: 6 },
  kitText: { color: '#f3ead8', fontSize: 13 },
  kitMenu: { position: 'absolute', right: 12, bottom: 52, backgroundColor: '#241e18', borderWidth: 1, borderColor: '#4a4034', borderRadius: 4, zIndex: 5 },
  kitItem: { paddingHorizontal: 12, paddingVertical: 8 },
});
