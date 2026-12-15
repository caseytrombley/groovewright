import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { DrumMachine } from './DrumMachine';
import { TopNav } from './TopNav';
import { colors, fonts } from '../constants/theme';
import { useSession } from '../context/Session';
import { BANKS, FOLDERS, type Bank } from '../lib/banks';
import { ALL_SECTIONS, resolveBrief } from '../lib/brief';
import { deliver } from '../lib/deliver';
import { editGroove, editHits, moveHit } from '../lib/edit';
import { collectionArchive, grooveFile, libraryArchive } from '../lib/export';
import { generateLibrary, retimeLibrary } from '../lib/generate';
import { heardGroove, KITS, playNote, playPattern, stopPattern, updatePatternHits, type KitId, type KitShape, type PatternPlayer } from '../lib/machine';
import { getStyle } from '../lib/styles';
import type { Groove, Library } from '../lib/types';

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

type CategoryId = string;

function stepsFor(groove: Groove, styleId: string): number {
  const style = getStyle(styleId);
  return Math.max(1, Math.round(groove.beatsPerBar * (style.stepsPerBar / style.beatsPerBar)));
}

function mainGroove(library: Library): Groove | null {
  return library.grooves.find((groove) => groove.section === 'verse') ?? library.grooves[0] ?? library.form ?? null;
}

function cloneGroove(groove: Groove): Groove {
  return { ...groove, hits: groove.hits.map((hit) => ({ ...hit })) };
}

function hitsKey(groove: Groove): string {
  return groove.hits.map((hit) => `${hit.tick}:${hit.note}:${hit.velocity}`).join('|');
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
  };
}

export function Studio() {
  const insets = useSafeAreaInsets();
  const { libraries, saveLibrary, deleteLibrary, kitId, setKit, shape, setShape, incoming, consumeLibrary } = useSession();
  const cache = useRef(new Map<string, Library>());
  const starter = useRef<Library | null>(null);
  if (!starter.current) {
    const bank = BANKS.find((item) => item.family === 'funk');
    if (bank) {
      const next = libraryFor(bank);
      cache.current.set(bank.id, next);
      starter.current = next;
    }
  }
  const partsScroll = useRef<ScrollView>(null);
  const player = useRef<PatternPlayer | null>(null);
  const focused = useRef(true);
  const actions = useRef({
    begin: (_groove: Groove, _source: Library) => undefined as void,
    pick: (_groove: Groove, _source: Library) => undefined as void,
    toggle: () => undefined as void,
    stop: () => undefined as void,
    nudge: (_delta: number) => undefined as void,
    parts: [] as Groove[],
    library: null as Library | null,
    selectedId: null as string | null,
  });
  const bpmRef = useRef(starter.current?.brief.bpm ?? 104);
  const rawLibrary = useRef<Library | null>(starter.current);
  const meterRef = useRef(4);
  const sectionDrag = useRef({ y: 0, height: 280 });
  const moving = useRef<Groove | null>(null);
  const baselines = useRef(new Map<string, { stamp: string; groove: Groove }>());
  const histories = useRef(new Map<string, { undo: Groove[]; redo: Groove[] }>());
  const gesture = useRef(false);
  const undoRef = useRef<() => void>(() => undefined);
  const redoRef = useRef<() => void>(() => undefined);
  const [historyRev, setHistoryRev] = useState(0);
  const [folderHeight, setFolderHeight] = useState(280);
  const [category, setCategory] = useState<CategoryId>(() => {
    const bankId = starter.current?.id.startsWith('bank-') ? starter.current.id.slice(5) : '';
    return BANKS.find((item) => item.id === bankId)?.folder ?? 'funk';
  });
  const [kitOpen, setKitOpen] = useState(false);
  const [kitBox, setKitBox] = useState({ x: 0, y: 0 });
  const kitButtonRef = useRef<View>(null);
  const [exportOpen, setExportOpen] = useState(false);
  const [library, setLibrary] = useState<Library | null>(starter.current);
  const [selectedId, setSelectedId] = useState<string | null>(starter.current ? mainGroove(starter.current)?.id ?? null : null);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [paused, setPaused] = useState(false);
  const [playhead, setPlayhead] = useState(-1);
  const [bpm, setBpm] = useState(starter.current?.brief.bpm ?? 104);
  const [meter, setMeter] = useState(4);
  const [message, setMessage] = useState('');
  const [frame, setFrame] = useState({ width: 640, height: 420 });
  bpmRef.current = bpm;
  meterRef.current = meter;

  const materialize = (bank: Bank) => {
    const cached = cache.current.get(bank.id);
    if (cached) return cached;
    const next = libraryFor(bank);
    cache.current.set(bank.id, next);
    return next;
  };

  const selected = useMemo(() => {
    if (!library) return null;
    if (library.form?.id === selectedId) return library.form;
    return library.grooves.find((groove) => groove.id === selectedId) ?? mainGroove(library);
  }, [library, selectedId]);

  const groups = useMemo(() => {
    if (!library) return [];
    const next: { label: string; grooves: Groove[] }[] = [];
    const arrangement = library.grooves.some((groove) => groove.section === 'intro' || groove.section === 'chorus');
    if (library.form && arrangement) next.push({ label: 'Song', grooves: [library.form] });
    for (const section of ALL_SECTIONS) {
      const grooves = library.grooves.filter((groove) => groove.section === section.id);
      if (grooves.length) next.push({ label: section.label, grooves });
    }
    return next;
  }, [library]);

  const parts = useMemo(() => groups.flatMap((group) => group.grooves), [groups]);

  const songs = useMemo(() => {
    if (category === 'recent' || category === 'describe') return [];
    return BANKS.filter((bank) => bank.folder === category);
  }, [category]);

  useEffect(() => {
    if (!incoming) return;
    const next = incoming;
    consumeLibrary();
    const bank = BANKS.find((item) => (item.catalogId && item.catalogId === next.brief.catalogId) || next.id === `bank-${item.id}`);
    if (next.folder === 'sung' || next.folder === 'saved' || next.folder === 'recent') setCategory('saved');
    else if (bank) setCategory(bank.folder);
    else setCategory('saved');
    adopt(next, true);
  }, [incoming, consumeLibrary]);

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onKey = (event: KeyboardEvent) => {
      if (!focused.current) return;
      const target = event.target as HTMLElement | null;
      const key = event.key;
      if (target?.id === 'groovewright-tempo' && (key === 'ArrowUp' || key === 'ArrowDown')) {
        event.preventDefault();
        actions.current.nudge(key === 'ArrowUp' ? 1 : -1);
        return;
      }
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return;
      const command = event.metaKey || event.ctrlKey;
      if (command && !event.altKey) {
        const lowered = key.toLowerCase();
        if (lowered === 'z' && !event.shiftKey) {
          event.preventDefault();
          undoRef.current();
          return;
        }
        if (lowered === 'y' || (lowered === 'z' && event.shiftKey)) {
          event.preventDefault();
          redoRef.current();
          return;
        }
      }
      if (command || event.altKey || event.metaKey) return;
      if (key === 'ArrowDown' || key === 'ArrowUp') {
        event.preventDefault();
        const list = actions.current.parts;
        const source = actions.current.library;
        if (!list.length || !source) return;
        const index = list.findIndex((groove) => groove.id === actions.current.selectedId);
        const nextIndex = key === 'ArrowDown' ? Math.min(list.length - 1, Math.max(0, index) + (index < 0 ? 0 : 1)) : Math.max(0, index <= 0 ? 0 : index - 1);
        const groove = list[nextIndex];
        if (!groove) return;
        if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
        actions.current.pick(groove, source);
        partsScroll.current?.scrollTo({ y: Math.max(0, nextIndex * 32 - 48), animated: true });
        return;
      }
      if (key === ' ' || key === 'Spacebar') {
        event.preventDefault();
        actions.current.toggle();
        return;
      }
      const pad = PADS.find((item) => item.key === key.toLowerCase());
      if (!pad || event.repeat) return;
      event.preventDefault();
      playNote(pad.note, 112);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);

  useEffect(() => () => {
    player.current?.stop();
    stopPattern();
  }, []);

  const showGroove = (groove: Groove, source: Library, play: boolean, tempo = bpmRef.current) => {
    if (!play) {
      player.current?.stop();
      player.current = null;
      setLibrary(source);
      setSelectedId(groove.id);
      setPaused(false);
      setPlayingId(null);
      setPlayhead(-1);
      return;
    }
    begin(groove, source, tempo);
  };

  const begin = (groove: Groove, source: Library, tempo = bpmRef.current) => {
    player.current?.stop();
    setPaused(false);
    setLibrary(source);
    setSelectedId(groove.id);
    setPlayingId(groove.id);
    setPlayhead(0);
    const steps = stepsFor(groove, source.brief.styleId);
    player.current = playPattern(groove, tempo, steps, (step) => setPlayhead(step));
  };

  const adopt = (next: Library, play: boolean) => {
    rawLibrary.current = next;
    const timed = retimeLibrary(next, meterRef.current);
    const tempo = timed.brief.bpm;
    bpmRef.current = tempo;
    setBpm(tempo);
    setLibrary(timed);
    const groove = mainGroove(timed);
    setSelectedId(groove?.id ?? null);
    if (play && groove) begin(groove, timed, tempo);
    else {
      player.current?.stop();
      setPlayingId(null);
      setPlayhead(-1);
    }
  };

  const stop = () => {
    player.current?.stop();
    player.current = null;
    setPaused(false);
    setPlayingId(null);
    setPlayhead(-1);
  };

  useFocusEffect(
    useCallback(() => {
      focused.current = true;
      return () => {
        focused.current = false;
        player.current?.stop();
        player.current = null;
        setPaused(false);
        setPlayingId(null);
        setPlayhead(-1);
      };
    }, []),
  );

  const toggle = () => {
    if (!selected || !library) return;
    if (playingId === selected.id && !paused) {
      player.current?.pause();
      setPaused(true);
      return;
    }
    if (playingId === selected.id && paused) {
      player.current?.resume();
      setPaused(false);
      return;
    }
    begin(selected, library);
  };

  const arm = useRef({ key: '', at: 0 });
  const activate = (key: string, run: (play: boolean) => void) => {
    const now = Date.now();
    const again = arm.current.key === key && now - arm.current.at < 400;
    arm.current = { key, at: now };
    run(again || (Boolean(playingId) && !paused));
  };

  actions.current = {
    begin,
    pick: (groove, source) => showGroove(groove, source, Boolean(playingId) && !paused),
    toggle,
    stop,
    parts,
    library,
    selectedId,
    nudge: (delta) => changeTempo(bpmRef.current + delta),
  };

  const changeMeter = (beats: number) => {
    if (beats === meterRef.current) return;
    meterRef.current = beats;
    setMeter(beats);
    const raw = rawLibrary.current;
    if (!raw) return;
    const next = retimeLibrary(raw, beats);
    const groove = (selectedId && next.form?.id === selectedId ? next.form : next.grooves.find((item) => item.id === selectedId)) ?? mainGroove(next);
    setLibrary(next);
    if (groove && (playingId || paused)) begin(groove, next);
    else if (groove) setSelectedId(groove.id);
  };

  const openBank = (bank: Bank, play: boolean) => {
    adopt(materialize(bank), play);
  };

  const openSaved = (next: Library, play: boolean) => {
    adopt(next, play);
  };

  const changeTempo = (value: number) => {
    if (!Number.isFinite(value)) return;
    const next = Math.max(50, Math.min(220, Math.round(value)));
    bpmRef.current = next;
    setBpm(next);
    player.current?.setTempo(next);
  };

  const setShapeValue = (key: keyof KitShape, value: number) => {
    const next = Math.max(0, Math.min(100, Math.round(value)));
    if (next === shape[key]) return;
    setShape({ ...shape, [key]: next });
  };

  const pickKit = (id: KitId) => {
    if (id === kitId) return;
    const groove = selected;
    const source = library;
    const wasPlaying = Boolean(groove && playingId === groove.id);
    stop();
    void setKit(id).then(() => {
      if (wasPlaying && groove && source) begin(groove, source);
    });
  };

  const stepKit = (delta: number) => {
    const index = KITS.findIndex((kit) => kit.id === kitId);
    const next = KITS[(index + delta + KITS.length) % KITS.length];
    if (next) pickKit(next.id);
  };

  const placeKitMenu = () => {
    kitButtonRef.current?.measureInWindow((x, y, _width, height) => {
      setKitBox({ x, y: y + height + 4 });
    });
  };

  const dragFolder = (pageY: number, starting: boolean) => {
    if (starting) {
      sectionDrag.current = { y: pageY, height: folderHeight };
      if (Platform.OS === 'web') {
        document.body.classList.add('groovewright-resizing');
        document.body.style.cursor = 'grabbing';
        window.getSelection()?.removeAllRanges();
      }
      return;
    }
    const next = sectionDrag.current.height + (pageY - sectionDrag.current.y);
    setFolderHeight(Math.max(180, Math.min(640, next)));
  };

  const endSectionDrag = () => {
    if (Platform.OS !== 'web') return;
    document.body.classList.remove('groovewright-resizing');
    document.body.style.cursor = '';
    window.getSelection()?.removeAllRanges();
  };

  const exportGroup = async (groups: { folder: string; library: Library }[], filename: string) => {
    setMessage('');
    setExportOpen(false);
    if (!groups.length) {
      setMessage('This folder is empty.');
      return;
    }
    try {
      await deliver(filename, collectionArchive(groups), 'application/zip');
      setMessage(`Exported ${filename}.`);
    } catch (caught) {
      setMessage(caught instanceof Error ? caught.message : 'Could not export the grooves.');
    }
  };

  const exportFolder = () => {
    if (category === 'saved') {
      void exportGroup(
        savedLibraries.map((item) => ({ folder: 'Saved', library: item })),
        'Saved beats.zip',
      );
      return;
    }
    const label = FOLDERS.find((item) => item.id === category)?.label ?? category;
    void exportGroup(
      songs.map((bank) => ({ folder: label, library: materialize(bank) })),
      `${label}.zip`,
    );
  };

  const exportAll = () => {
    void exportGroup(
      BANKS.map((bank) => ({ folder: FOLDERS.find((item) => item.id === bank.folder)?.label ?? bank.folder, library: materialize(bank) })),
      'Groovewright grooves.zip',
    );
  };

  const exportZip = async () => {
    if (!library) return;
    setMessage('');
    setExportOpen(false);
    try {
      await deliver(`${library.title}.zip`, libraryArchive(library), 'application/zip');
      setMessage(`Exported ${library.title}.zip.`);
    } catch (caught) {
      setMessage(caught instanceof Error ? caught.message : 'Could not export the library.');
    }
  };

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

  const editSelected = (step: number, note: number, velocity: number | null) => {
    if (!selected || !library) return;
    gesture.current = false;
    moving.current = null;
    const next = editGroove(selected, stepsFor(selected, library.brief.styleId), step, note, velocity);
    if (hitsKey(next) === hitsKey(selected)) return;
    pushHistory();
    writeGroove(next);
  };

  const editMany = (edits: { step: number; note: number; velocity: number | null }[]) => {
    if (!selected || !library || edits.length === 0) return;
    moving.current = null;
    const next = editHits(selected, stepsFor(selected, library.brief.styleId), edits);
    if (!gesture.current && hitsKey(next) === hitsKey(selected)) return;
    if (!gesture.current) pushHistory();
    gesture.current = true;
    writeGroove(next);
  };

  const editMove = (fromStep: number, fromNote: number, toStep: number, toNote: number) => {
    if (!selected || !library) return;
    if (!moving.current) moving.current = cloneGroove(selected);
    const next = moveHit(moving.current, stepsFor(selected, library.brief.styleId), fromStep, fromNote, toStep, toNote);
    if (!gesture.current && hitsKey(next) === hitsKey(moving.current)) return;
    if (!gesture.current) pushHistory();
    gesture.current = true;
    writeGroove(next);
  };

  const endGesture = () => {
    gesture.current = false;
  };

  const fileKey = library && selected ? `${library.id}:${selected.id}` : '';
  const stampOf = (groove: Groove, tempo: number) =>
    JSON.stringify({
      name: groove.name,
      bars: groove.bars,
      beats: groove.beatsPerBar,
      bpm: tempo,
      hits: groove.hits.map((hit) => [hit.tick, hit.note, hit.velocity]),
    });
  const pushHistory = () => {
    if (!fileKey || !selected || gesture.current) return;
    const entry = histories.current.get(fileKey) ?? { undo: [], redo: [] };
    entry.undo.push(cloneGroove(selected));
    if (entry.undo.length > 100) entry.undo.shift();
    entry.redo = [];
    histories.current.set(fileKey, entry);
    setHistoryRev((rev) => rev + 1);
  };
  const undo = () => {
    if (!fileKey || !selected) return;
    const entry = histories.current.get(fileKey);
    const previous = entry?.undo.pop();
    if (!entry || !previous) return;
    gesture.current = false;
    moving.current = null;
    entry.redo.push(cloneGroove(selected));
    writeGroove(previous);
    setHistoryRev((rev) => rev + 1);
  };
  const redo = () => {
    if (!fileKey || !selected) return;
    const entry = histories.current.get(fileKey);
    const next = entry?.redo.pop();
    if (!entry || !next) return;
    gesture.current = false;
    moving.current = null;
    entry.undo.push(cloneGroove(selected));
    writeGroove(next);
    setHistoryRev((rev) => rev + 1);
  };
  undoRef.current = undo;
  redoRef.current = redo;
  const history = histories.current.get(fileKey);
  const canUndo = historyRev >= 0 && (history?.undo.length ?? 0) > 0;
  const canRedo = (history?.redo.length ?? 0) > 0;
  if (fileKey && selected && !baselines.current.has(fileKey)) {
    baselines.current.set(fileKey, { stamp: stampOf(selected, bpm), groove: cloneGroove(selected) });
  }
  const edited = Boolean(fileKey && selected && baselines.current.get(fileKey)?.stamp !== stampOf(selected, bpm));
  const stored = Boolean(library?.id.startsWith('file-'));

  const remember = (next: Library, tempo: number) => {
    const groove = next.grooves[0];
    if (groove) baselines.current.set(`${next.id}:${groove.id}`, { stamp: stampOf(groove, tempo), groove: cloneGroove(groove) });
  };

  const saveEdits = async () => {
    if (!selected || !library || !stored) return;
    if (!edited) {
      setMessage('No edits to save.');
      return;
    }
    const existing = libraries.find((item) => item.id === library.id);
    const title = selected.name || 'Beat';
    const next: Library = {
      id: library.id,
      createdAt: existing?.createdAt ?? library.createdAt,
      title,
      summary: `${bpm} bpm · ${selected.bars} bars`,
      brief: { ...library.brief, bpm, prompt: title },
      grooves: [{ ...selected, name: title, bpm }],
      form: null,
      source: 'Editor',
      folder: 'saved',
    };
    remember(next, bpm);
    await saveLibrary(next);
    setLibrary(next);
    setMessage(`Saved edits to “${title}”.`);
  };

  const saveCopy = async (name: string) => {
    if (!selected || !library) return;
    const title = name.trim();
    if (!title) return;
    if (library.id.startsWith('bank-')) {
      const base = baselines.current.get(fileKey);
      const bankId = library.id.slice(5);
      if (base) {
        cache.current.set(bankId, {
          ...library,
          grooves: library.grooves.map((item) => (item.id === selected.id ? cloneGroove(base.groove) : item)),
          form: library.form?.id === selected.id ? cloneGroove(base.groove) : library.form,
        });
      }
    }
    const next: Library = {
      id: `file-${Date.now()}`,
      createdAt: Date.now(),
      title,
      summary: `${bpm} bpm · ${selected.bars} bars`,
      brief: { ...library.brief, bpm, prompt: title },
      grooves: [{ ...selected, name: title, bpm }],
      form: null,
      source: 'Editor',
      folder: 'saved',
    };
    remember(next, bpm);
    await saveLibrary(next);
    setLibrary(next);
    setSelectedId(next.grooves[0]?.id ?? null);
    setCategory('saved');
    setMessage(`Saved a copy as “${title}”.`);
  };

  const saveMidi = (groove: Groove) => {
    setMessage('');
    setExportOpen(false);
    try {
      const steps = library ? stepsFor(groove, library.brief.styleId) : groove.beatsPerBar * 4;
      void deliver(`${groove.name}.mid`, grooveFile(heardGroove({ ...groove, bpm }, steps)), 'audio/midi')
        .then(() => setMessage(`Exported ${groove.name}.mid.`))
        .catch((caught: unknown) => {
          setMessage(caught instanceof Error ? caught.message : 'Could not export the MIDI file.');
        });
    } catch (caught) {
      setMessage(caught instanceof Error ? caught.message : 'Could not export the MIDI file.');
    }
  };

  const stepsPerBar = selected && library ? stepsFor(selected, library.brief.styleId) : 16;
  const activeBankId = library?.id.startsWith('bank-') ? library.id.slice(5) : null;
  const bankFolder = activeBankId ? BANKS.find((item) => item.id === activeBankId)?.folder : undefined;
  const savedLibraries = libraries.filter((item) => item.folder === 'saved' || item.folder === 'sung' || item.folder === 'recent' || item.id.startsWith('file-'));
  const libraryMatches = category === 'saved' ? savedLibraries.some((item) => item.id === library?.id) : bankFolder === category;
  const showParts = Boolean(libraryMatches && library && groups.length > 0);
  const styleFolders = FOLDERS.filter((item) => item.id !== 'sung' && item.id !== 'recent');
  const folderCount = (id: string) => BANKS.filter((bank) => bank.folder === id).length;
  const openFolder = FOLDERS.find((item) => item.id === category);

  const browser = (
    <View style={styles.browser}>
      <View style={[styles.column, styles.columnSide]}>
        <View style={styles.columnBar}>
          <Text style={styles.columnTitle}>Folders</Text>
        </View>
        <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent}>
          <Text style={[styles.group, styles.groupFirst]}>Saved</Text>
          <FolderRow label="Saved beats" count={savedLibraries.length} selected={category === 'saved'} onPress={() => setCategory('saved')} />
          <Text style={styles.group}>Styles</Text>
          {styleFolders.map((item) => (
            <FolderRow key={item.id} label={item.label} count={folderCount(item.id)} selected={category === item.id} onPress={() => setCategory(item.id)} />
          ))}
        </ScrollView>
      </View>

      <View style={styles.column}>
        <View style={styles.columnBar}>
          <Text style={styles.columnTitle} numberOfLines={1}>
            {category === 'saved' ? 'Saved beats' : openFolder?.label ?? 'Beats'}
          </Text>
        </View>
        <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent}>
          {category === 'saved' && savedLibraries.length === 0 ? <Text style={styles.note}>Use File, then Save As, to keep a copy here.</Text> : null}
          {category === 'saved'
            ? savedLibraries.map((item) => {
                const on = item.id === library?.id;
                return (
                  <View key={item.id} style={[styles.fileRow, on && styles.fileRowOn]}>
                    <Pressable style={styles.fileMain} onPress={() => activate(item.id, (play) => openSaved(item, play))}>
                      <Text style={[styles.rowName, on && styles.rowNameOn]} numberOfLines={1}>
                        {item.title}
                      </Text>
                    </Pressable>
                    <Pressable onPress={() => void deleteLibrary(item.id)} style={styles.delete}>
                      <Text style={styles.deleteText}>Delete</Text>
                    </Pressable>
                  </View>
                );
              })
            : songs.map((bank) => {
                const on = bank.id === activeBankId;
                return (
                  <Pressable key={bank.id} onPress={() => activate(bank.id, (play) => openBank(bank, play))} style={[styles.fileRow, on && styles.fileRowOn]}>
                    <Text style={[styles.rowName, on && styles.rowNameOn]} numberOfLines={1}>
                      {bank.name}
                    </Text>
                    {on ? <Text style={styles.chevron}>›</Text> : null}
                  </Pressable>
                );
              })}
        </ScrollView>
      </View>

      <View style={[styles.column, styles.columnSide]}>
        <View style={styles.columnBar}>
          <Text style={styles.columnTitle} numberOfLines={1}>
            {showParts && library ? library.title : 'Parts'}
          </Text>
        </View>
        <ScrollView ref={partsScroll} style={styles.scroll} contentContainerStyle={styles.scrollContent}>
          {showParts
            ? groups.map((group) => (
                <View key={group.label}>
                  <Text style={styles.group}>{group.label}</Text>
                  {group.grooves.map((groove) => {
                    const on = groove.id === selected?.id;
                    return (
                      <Pressable key={groove.id} onPress={() => library && activate(groove.id, (play) => showGroove(groove, library, play))} style={[styles.fileRow, on && styles.fileRowOn]}>
                        <View style={[styles.lamp, on && styles.lampOn]} />
                        <Text style={[styles.rowName, on && styles.rowNameOn]} numberOfLines={1}>
                          {groove.name}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              ))
            : <Text style={styles.note}>Open a beat to see its parts.</Text>}
        </ScrollView>
      </View>
    </View>
  );

  return (
    <View style={styles.screen}>
      <TopNav />
      <ScrollView style={styles.stack} contentContainerStyle={{ paddingBottom: Math.max(28, insets.bottom + 20) }}>
      <View style={[styles.section, { height: folderHeight }]}>
      {browser}
      </View>
      <View
        accessibilityLabel="Resize section"
        style={styles.splitter}
        onStartShouldSetResponder={() => true}
        onMoveShouldSetResponder={() => true}
        onResponderGrant={(event) => dragFolder(event.nativeEvent.pageY, true)}
        onResponderMove={(event) => dragFolder(event.nativeEvent.pageY, false)}
        onResponderRelease={endSectionDrag}
        onResponderTerminate={endSectionDrag}
      >
        <View style={styles.splitterBar} />
      </View>

      <DrumMachine
        groove={selected}
        stepsPerBar={stepsPerBar}
        playhead={playhead}
        playing={Boolean(playingId && !paused)}
        bpm={bpm}
        meter={meter}
        onToggle={toggle}
        onStop={stop}
        onTempo={changeTempo}
        onMeter={changeMeter}
        onKit={pickKit}
        onEdit={editSelected}
        onEditMany={editMany}
        onMove={editMove}
        onMoveEnd={() => {
          moving.current = null;
          endGesture();
        }}
        onEditEnd={endGesture}
        onUndo={undo}
        onRedo={redo}
        canUndo={canUndo}
        canRedo={canRedo}
        onSave={() => void saveEdits()}
        onSaveAs={(name) => void saveCopy(name)}
        edited={edited}
        stored={stored}
        onMidiNote={(note, velocity) => {
          if (playhead < 0 || !selected) return;
          editSelected(playhead, note, velocity);
        }}
        onExportMidi={selected ? () => saveMidi(selected) : undefined}
        onExportZip={library ? () => void exportZip() : undefined}
        onExportFolder={exportFolder}
        onExportAll={exportAll}
        exportName={selected?.name}
      />
      </ScrollView>
      {message ? <Text style={styles.error}>{message}</Text> : null}
    </View>
  );
}

function FolderGlyph() {
  return (
    <View style={styles.folderGlyph}>
      <View style={styles.folderTab} />
      <View style={styles.folderBody} />
    </View>
  );
}

function FolderRow({ label, count, selected, onPress }: { label: string; count: number; selected: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={[styles.fileRow, selected && styles.fileRowOn]}>
      <FolderGlyph />
      <Text style={[styles.rowName, selected && styles.rowNameOn]} numberOfLines={1}>
        {label}
      </Text>
      <Text style={styles.count}>{count}</Text>
      {selected ? <Text style={styles.chevron}>›</Text> : <View style={styles.chevronGap} />}
    </Pressable>
  );
}

function Knob({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (value: number) => void }) {
  const drag = useRef({ y: 0, value: 0 });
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
        const next = Math.round(drag.current.value + dy * (span / 110));
        onChange(Math.max(min, Math.min(max, next)));
      }}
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

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#0c0b09', gap: 8 },
  stack: { flex: 1, minHeight: 0 },
  section: { minHeight: 0, overflow: 'hidden' },
  sectionScroll: { flex: 1 },
  sectionFront: { zIndex: 40, position: 'relative' },
  splitter: { height: 12, alignItems: 'center', justifyContent: 'center' },
  splitterBar: { width: 46, height: 4, borderRadius: 2, backgroundColor: '#5c5346' },
  describeHero: { marginHorizontal: 12, padding: 12, gap: 8, borderRadius: 12, borderWidth: 1, borderColor: '#8d7d62', backgroundColor: '#241f18', flexGrow: 1 },
  describeHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' },
  describeCopy: { flexGrow: 1, flexBasis: 240, gap: 2 },
  describeTitle: { color: colors.text, fontFamily: fonts.display, fontSize: 28, lineHeight: 32 },
  describeHelp: { color: colors.muted, fontSize: 13, lineHeight: 18 },
  describeOptions: { gap: 8 },
  optionsToggle: { color: colors.brass, fontSize: 13 },
  kitSlot: { position: 'relative', zIndex: 40, flexShrink: 0 },
  kitControl: { flexDirection: 'row', alignItems: 'stretch', gap: 4 },
  kitButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, height: 48, minWidth: 188, paddingLeft: 12, paddingRight: 8, borderRadius: 6, borderWidth: 1, borderColor: '#8d7d62', backgroundColor: '#141210' },
  kitButtonText: { color: colors.text, fontSize: 15, fontWeight: '600' },
  kitCaret: { width: 28, height: 28, borderRadius: 4, alignItems: 'center', justifyContent: 'center', backgroundColor: '#241f18', borderWidth: 1, borderColor: '#6b6256' },
  kitBank: { width: 36, gap: 4 },
  kitStep: { flex: 1, minHeight: 22, alignItems: 'center', justifyContent: 'center', borderRadius: 4, borderWidth: 1, borderColor: '#8d7d62', backgroundColor: '#141210' },
  caret: { width: 0, height: 0 },
  kitList: { position: 'absolute', width: 220, borderRadius: 8, borderWidth: 1, borderColor: colors.line, backgroundColor: '#1a1713', overflow: 'hidden', zIndex: 80 },
  kitOption: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10, paddingHorizontal: 12 },
  kitBackdrop: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, zIndex: 20 },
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
  knobRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  knobBlock: { width: 58, alignItems: 'center', gap: 2 },
  knobHit: { width: 52, height: 52, alignItems: 'center', justifyContent: 'center' },
  knobBezel: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#141210',
    borderWidth: 2,
    borderColor: '#6b6256',
    alignItems: 'center',
    justifyContent: 'center',
  },
  knobMark: { position: 'absolute', top: 3, width: 3, height: 5, borderRadius: 1, backgroundColor: '#8d7d62' },
  knobDial: { width: 36, height: 36, borderRadius: 18, backgroundColor: '#2c2822', alignItems: 'center' },
  knobNeedle: { width: 3, height: 12, borderRadius: 2, backgroundColor: colors.brass, marginTop: 3 },
  knobValue: { color: colors.text, fontFamily: fonts.mono, fontSize: 11 },
  knobLabel: { color: colors.faint, fontSize: 10, letterSpacing: 0.4 },
  kit: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: colors.line, borderRadius: 6, paddingHorizontal: 8, paddingVertical: 4 },
  kitOn: { borderColor: '#8d7d62', backgroundColor: '#241f18' },
  kitText: { color: colors.faint, fontSize: 12 },
  kitTextOn: { color: colors.text },
  meters: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  meter: { paddingHorizontal: 6, paddingVertical: 4, borderRadius: 6, borderWidth: 1, borderColor: 'transparent' },
  meterOn: { borderColor: '#8d7d62', backgroundColor: '#241f18' },
  meterText: { color: colors.faint, fontFamily: fonts.mono, fontSize: 12 },
  meterTextOn: { color: colors.brass },
  position: { color: colors.muted, fontFamily: fonts.mono, fontSize: 12, minWidth: 28 },
  small: { borderWidth: 1, borderColor: colors.line, borderRadius: 6, paddingHorizontal: 8, paddingVertical: 5 },
  smallText: { color: colors.muted, fontSize: 12 },
  error: { color: colors.coral, marginHorizontal: 12 },
  browser: { flex: 1, minHeight: 0, flexDirection: 'row', gap: 10, marginHorizontal: 12 },
  column: { flex: 1.4, minWidth: 0, minHeight: 0, backgroundColor: '#1c1914', borderRadius: 8, borderWidth: 1, borderColor: '#6b5e4c', overflow: 'hidden', justifyContent: 'flex-start' },
  columnBar: { height: 32, flexGrow: 0, flexShrink: 0, justifyContent: 'center' },
  gridStage: { position: 'relative', zIndex: 6 },
  gridGear: { position: 'absolute', top: 0, right: 0, zIndex: 7, width: 22, height: 22, alignItems: 'center', justifyContent: 'center' },
  gearIcon: { width: 15, height: 15, alignItems: 'center', justifyContent: 'center' },
  gearTooth: { position: 'absolute', width: 4, height: 15, borderRadius: 1, backgroundColor: colors.brass },
  gearHole: { width: 5, height: 5, borderRadius: 3, backgroundColor: '#070605', zIndex: 2 },
  exportMenu: { position: 'absolute', top: 22, right: 0, width: 180, borderRadius: 8, borderWidth: 1, borderColor: colors.line, backgroundColor: '#1a1713', zIndex: 50, overflow: 'hidden' },
  exportTitle: { color: colors.faint, fontSize: 11, paddingHorizontal: 10, paddingTop: 8, paddingBottom: 4 },
  exportItem: { paddingVertical: 8, paddingHorizontal: 10 },
  exportItemText: { color: colors.text, fontSize: 13 },
  exportItemOff: { color: colors.faint },
  columnSide: { flex: 1, flexGrow: 1, flexBasis: 0 },
  fileRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6, paddingHorizontal: 8, borderRadius: 4 },
  fileMain: { flex: 1, minWidth: 0 },
  delete: { paddingHorizontal: 4, paddingVertical: 2 },
  deleteText: { color: colors.coral, fontSize: 11 },
  fileRowOn: { backgroundColor: '#2a2418' },
  folderGlyph: { width: 16, height: 13, justifyContent: 'flex-end' },
  folderTab: { position: 'absolute', top: 0, left: 0, width: 7, height: 4, borderTopLeftRadius: 2, borderTopRightRadius: 1, backgroundColor: '#c4a36a' },
  folderBody: { height: 10, borderRadius: 2, backgroundColor: '#e2a84a' },
  chevron: { color: colors.brass, fontSize: 16, lineHeight: 16, width: 12, textAlign: 'center' },
  chevronGap: { width: 12 },
  columnTitle: { flexShrink: 1, minWidth: 0, color: colors.faint, fontFamily: fonts.mono, fontSize: 10, letterSpacing: 1, textTransform: 'uppercase', paddingHorizontal: 10 },
  scroll: { flexGrow: 1, flexShrink: 1, flexBasis: 0 },
  scrollContent: { paddingBottom: 10, paddingHorizontal: 6, gap: 2, justifyContent: 'flex-start', alignItems: 'stretch' },
  describe: { padding: 8, gap: 8, paddingBottom: 20 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 5, paddingHorizontal: 8 },
  rowOn: { backgroundColor: '#241f18', borderRadius: 6 },
  rowText: { flex: 1, gap: 1 },
  rowName: { color: colors.muted, fontSize: 13, fontWeight: '500', flex: 1 },
  rowNameOn: { color: colors.text },
  rowMeta: { color: colors.muted, fontSize: 11, lineHeight: 14 },
  count: { color: colors.faint, fontFamily: fonts.mono, fontSize: 11 },
  group: { color: colors.faint, fontFamily: fonts.mono, fontSize: 10, letterSpacing: 0.8, textTransform: 'uppercase', marginTop: 6, marginBottom: 2, marginLeft: 6 },
  groupFirst: { marginTop: 2 },
  lamp: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.line },
  lampOn: { backgroundColor: colors.brass },
  note: { color: colors.muted, fontSize: 12, lineHeight: 16, paddingHorizontal: 4 },
  prompt: {
    minHeight: 48,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.bg,
    color: colors.text,
    borderRadius: 10,
    padding: 10,
    fontSize: 15,
    lineHeight: 20,
  },
  write: { backgroundColor: colors.brass, borderRadius: 8, paddingVertical: 10, paddingHorizontal: 16, alignItems: 'center' },
  writeBusy: { opacity: 0.6 },
  writeText: { color: colors.ink, fontWeight: '700' },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { borderRadius: 6, borderWidth: 1, borderColor: colors.line, paddingHorizontal: 8, paddingVertical: 4, backgroundColor: 'transparent' },
  chipOn: { borderColor: '#8d7d62', backgroundColor: '#241f18' },
  chipText: { color: colors.muted, fontSize: 12 },
  chipTextOn: { color: colors.text },
  playerBar: { flexDirection: 'row', alignItems: 'center', gap: 12, zIndex: 5 },
  playerSpacer: { flex: 1 },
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
  pads: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  pad: { minWidth: 48, borderWidth: 1, borderColor: colors.line, borderRadius: 6, backgroundColor: colors.sunken, paddingVertical: 4, paddingHorizontal: 6, alignItems: 'center' },
  padMark: { width: 16, height: 3, borderRadius: 1, marginBottom: 3 },
  padLabel: { color: colors.muted, fontFamily: fonts.mono, fontSize: 11 },
  padKey: { color: colors.faint, fontFamily: fonts.mono, fontSize: 10 },
});
