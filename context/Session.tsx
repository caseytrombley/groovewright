import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { resolveBrief } from '../lib/brief';
import { getCatalog } from '../lib/catalog';
import { getDrummer } from '../lib/drummers';
import { selectKit, setKitShape, DEFAULT_KIT_SHAPE, type KitId, type KitShape } from '../lib/machine';
import { getStyle } from '../lib/styles';
import { EVEN_POCKET, type Feel, type HumAnalysis, type HumMode, type Library, type Pocket, type SectionId, type SungPhrase, type TapPerformance } from '../lib/types';
import { DEFAULT_SECTIONS } from '../lib/brief';

const KEY = 'groovewright.libraries.v1';
const KIT_KEY = 'groovewright.kit.v1';
const SHAPE_KEY = 'groovewright.shape.v1';
const PHRASE_KEY = 'groovewright.phrases.v1';

function storedKit(raw: string | null): KitId {
  return raw === 'room' || raw === 'jazz' || raw === 'standard' || raw === 'pearl' || raw === 'zeppelin' ? raw : 'standard';
}

function storedShape(raw: string | null): KitShape {
  if (!raw) return { ...DEFAULT_KIT_SHAPE };
  try {
    const parsed = JSON.parse(raw) as Partial<KitShape>;
    const clamp = (value: unknown, fallback: number) => (typeof value === 'number' && value >= 0 && value <= 100 ? Math.round(value) : fallback);
    return {
      tone: clamp(parsed.tone, DEFAULT_KIT_SHAPE.tone),
      punch: clamp(parsed.punch, DEFAULT_KIT_SHAPE.punch),
      room: clamp(parsed.room, DEFAULT_KIT_SHAPE.room),
    };
  } catch {
    return { ...DEFAULT_KIT_SHAPE };
  }
}

function present(library: Library): Library {
  if (library.folder === 'sung') return library;
  if (library.brief.catalogId) {
    const loop = getCatalog(library.brief.catalogId);
    if (loop) {
      const title = `${loop.name} · ${library.brief.bpm} bpm`;
      return library.title === title ? library : { ...library, title };
    }
  }
  const style = getStyle(library.brief.styleId);
  const drummer = getDrummer(library.brief.drummerId);
  const title = `${style.name} · ${drummer.name} · ${library.brief.bpm} bpm`;
  return library.title === title ? library : { ...library, title };
}

export type Draft = {
  prompt: string;
  styleId: string | null;
  drummerId: string | null;
  bpm: number;
  bpmTouched: boolean;
  feel: Feel;
  loopBars: 2 | 4 | 8;
  variations: number;
  sections: SectionId[];
};

const INITIAL_DRAFT: Draft = {
  prompt: '',
  styleId: null,
  drummerId: null,
  bpm: 104,
  bpmTouched: false,
  feel: 'auto',
  loopBars: 4,
  variations: 4,
  sections: DEFAULT_SECTIONS,
};

type SessionValue = {
  draft: Draft;
  setDraft: (patch: Partial<Draft>) => void;
  libraries: Library[];
  ready: boolean;
  saveLibrary: (library: Library) => Promise<void>;
  deleteLibrary: (id: string) => Promise<void>;
  tap: TapPerformance | null;
  setTap: (tap: TapPerformance | null) => void;
  hum: HumAnalysis | null;
  setHum: (hum: HumAnalysis | null) => void;
  humMode: HumMode;
  setHumMode: (mode: HumMode) => void;
  phrases: SungPhrase[];
  activePhraseId: string | null;
  addPhrase: (phrase: SungPhrase) => void;
  updatePhrase: (id: string, patch: Partial<Omit<SungPhrase, 'id'>>) => void;
  removePhrase: (id: string) => void;
  selectPhrase: (id: string | null) => void;
  pocket: Pocket;
  setPocket: (pocket: Pocket | ((current: Pocket) => Pocket)) => void;
  preview: ReturnType<typeof resolveBrief>;
  kitId: KitId;
  setKit: (id: KitId) => Promise<void>;
  shape: KitShape;
  setShape: (shape: KitShape) => void;
  incoming: Library | null;
  stageLibrary: (library: Library) => void;
  consumeLibrary: () => void;
};

const SessionContext = createContext<SessionValue | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [draft, setDraftState] = useState<Draft>(INITIAL_DRAFT);
  const [libraries, setLibraries] = useState<Library[]>([]);
  const [ready, setReady] = useState(false);
  const [tap, setTap] = useState<TapPerformance | null>(null);
  const [hum, setHum] = useState<HumAnalysis | null>(null);
  const [humMode, setHumMode] = useState<HumMode>('beat');
  const [phrases, setPhrases] = useState<SungPhrase[]>([]);
  const [activePhraseId, setActivePhraseId] = useState<string | null>(null);
  const [pocket, setPocketState] = useState<Pocket>(EVEN_POCKET);
  const setPocket = useCallback((next: Pocket | ((current: Pocket) => Pocket)) => {
    setPocketState(next);
  }, []);
  const [kitId, setKitState] = useState<KitId>('standard');
  const [shape, setShapeState] = useState<KitShape>(DEFAULT_KIT_SHAPE);
  const [incoming, setIncoming] = useState<Library | null>(null);

  useEffect(() => {
    AsyncStorage.getItem(KEY)
      .then((raw) => {
        if (!raw) return;
        const parsed = JSON.parse(raw) as Library[];
        const next = parsed.map(present);
        setLibraries(next);
        if (next.some((library, index) => library.title !== parsed[index]?.title)) {
          void AsyncStorage.setItem(KEY, JSON.stringify(next));
        }
      })
      .catch(() => undefined)
      .finally(() => setReady(true));
    AsyncStorage.getItem(KIT_KEY)
      .then((raw) => {
        const id = storedKit(raw);
        setKitState(id);
        void selectKit(id);
      })
      .catch(() => undefined);
    AsyncStorage.getItem(PHRASE_KEY)
      .then((raw) => {
        if (!raw) return;
        const parsed = JSON.parse(raw) as SungPhrase[];
        if (!Array.isArray(parsed)) return;
        setPhrases(parsed.filter((phrase) => phrase && Array.isArray(phrase.hits)));
        if (parsed[0]?.id) setActivePhraseId(parsed[0].id);
      })
      .catch(() => undefined);
    AsyncStorage.getItem(SHAPE_KEY)
      .then((raw) => {
        const next = storedShape(raw);
        setShapeState(next);
        setKitShape(next);
      })
      .catch(() => undefined);
  }, []);

  const setKit = useCallback((id: KitId) => {
    setKitState(id);
    void AsyncStorage.setItem(KIT_KEY, id);
    return selectKit(id);
  }, []);

  const addPhrase = useCallback((phrase: SungPhrase) => {
    setPhrases((current) => {
      const next = [phrase, ...current.filter((item) => item.id !== phrase.id)].slice(0, 24);
      void AsyncStorage.setItem(PHRASE_KEY, JSON.stringify(next));
      return next;
    });
    setActivePhraseId(phrase.id);
  }, []);

  const updatePhrase = useCallback((id: string, patch: Partial<Omit<SungPhrase, 'id'>>) => {
    setPhrases((current) => {
      const next = current.map((phrase) => (phrase.id === id ? { ...phrase, ...patch } : phrase));
      void AsyncStorage.setItem(PHRASE_KEY, JSON.stringify(next));
      return next;
    });
  }, []);

  const removePhrase = useCallback((id: string) => {
    setPhrases((current) => {
      const next = current.filter((phrase) => phrase.id !== id);
      void AsyncStorage.setItem(PHRASE_KEY, JSON.stringify(next));
      setActivePhraseId((active) => (active === id ? next[0]?.id ?? null : active));
      return next;
    });
  }, []);

  const selectPhrase = useCallback((id: string | null) => {
    setActivePhraseId(id);
  }, []);

  const setShape = useCallback((next: KitShape) => {
    setShapeState(next);
    setKitShape(next);
    void AsyncStorage.setItem(SHAPE_KEY, JSON.stringify(next));
  }, []);

  const stageLibrary = useCallback((library: Library) => {
    setIncoming(library);
  }, []);

  const consumeLibrary = useCallback(() => {
    setIncoming(null);
  }, []);

  const persist = useCallback(async (next: Library[]) => {
    setLibraries(next);
    await AsyncStorage.setItem(KEY, JSON.stringify(next));
  }, []);

  const saveLibrary = useCallback(async (library: Library) => {
    const next = [library, ...libraries.filter((item) => item.id !== library.id)].slice(0, 400);
    await persist(next);
  }, [libraries, persist]);

  const deleteLibrary = useCallback(async (id: string) => {
    await persist(libraries.filter((item) => item.id !== id));
  }, [libraries, persist]);

  const setDraft = useCallback((patch: Partial<Draft>) => {
    setDraftState((current) => ({ ...current, ...patch }));
  }, []);

  const preview = useMemo(
    () =>
      resolveBrief({
        prompt: draft.prompt,
        styleId: draft.styleId,
        drummerId: draft.drummerId,
        bpm: draft.bpmTouched ? draft.bpm : null,
        feel: draft.feel,
        loopBars: draft.loopBars,
        variations: draft.variations,
        sections: draft.sections,
        seed: 1,
      }),
    [draft],
  );

  const value = useMemo(
    () => ({
      draft,
      setDraft,
      libraries,
      ready,
      saveLibrary,
      deleteLibrary,
      tap,
      setTap,
      hum,
      setHum,
      humMode,
      setHumMode,
      phrases,
      activePhraseId,
      addPhrase,
      updatePhrase,
      removePhrase,
      selectPhrase,
      pocket,
      setPocket,
      preview,
      kitId,
      setKit,
      shape,
      setShape,
      incoming,
      stageLibrary,
      consumeLibrary,
    }),
    [draft, setDraft, libraries, ready, saveLibrary, deleteLibrary, tap, hum, humMode, phrases, activePhraseId, addPhrase, updatePhrase, removePhrase, selectPhrase, pocket, preview, kitId, setKit, shape, setShape, incoming, stageLibrary, consumeLibrary],
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionValue {
  const value = useContext(SessionContext);
  if (!value) throw new Error('Session missing');
  return value;
}
