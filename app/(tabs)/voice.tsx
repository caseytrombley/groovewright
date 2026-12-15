import { setAudioModeAsync, useAudioStream } from 'expo-audio';
import { useFocusEffect } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { DrumMachine } from '../../components/DrumMachine';
import { TopNav } from '../../components/TopNav';
import { colors, fonts } from '../../constants/theme';
import { useSession } from '../../context/Session';
import { deliver } from '../../lib/deliver';
import { editGroove } from '../../lib/edit';
import { grooveFile } from '../../lib/export';
import { generateLibrary } from '../../lib/generate';
import { analyzeHum, bufferPeak, gridRhythm, transcribeBeat, voiceGroove } from '../../lib/hum';
import { audioTime, ensureKit, heardGroove, playNote, playPattern, resumeAudio, stopPattern, updatePatternHits, type KitId, type PatternPlayer } from '../../lib/machine';
import { getStyle } from '../../lib/styles';
import { NOTE, type Groove, type Pocket, type SungPhrase, type TapVoice } from '../../lib/types';

const PADS: { voice: TapVoice; label: string; keyLabel: string; color: string }[] = [
  { voice: 'kick', label: 'Kick', keyLabel: 'A', color: colors.brass },
  { voice: 'snare', label: 'Snare', keyLabel: 'S', color: '#e07a62' },
  { voice: 'hat', label: 'Hat', keyLabel: 'D', color: colors.hat },
  { voice: 'ride', label: 'Ride', keyLabel: 'F', color: colors.ride },
];

const SHAPE: { key: keyof Pocket; label: string; hint: string }[] = [
  { key: 'kick', label: 'Kick', hint: 'More or fewer kicks' },
  { key: 'snare', label: 'Snare', hint: 'More or fewer snares' },
  { key: 'hat', label: 'Hats', hint: 'More or fewer hats' },
  { key: 'humanize', label: 'Humanize', hint: 'Opens the offbeats' },
];

export default function PerformScreen() {
  const insets = useSafeAreaInsets();
  const { preview, tap, setTap, humMode, setHumMode, pocket, setPocket, phrases, activePhraseId, addPhrase, updatePhrase, removePhrase, selectPhrase, saveLibrary, kitId, setKit } = useSession();
  const style = getStyle(preview.styleId);
  const [tempo, setTempo] = useState(preview.bpm || 100);
  const [meter, setMeter] = useState(style.beatsPerBar === 3 ? 3 : 4);
  const [takeBars, setTakeBars] = useState<2 | 4>(4);
  const beats = meter;
  const bpm = tempo;
  const bars = takeBars;
  const [recording, setRecording] = useState(false);
  const [beat, setBeat] = useState(-1);
  const [raw, setRaw] = useState<{ voice: TapVoice; timeMs: number }[]>([]);
  const [quantize, setQuantize] = useState(0.85);
  const [humming, setHumming] = useState(false);
  const [clockBeat, setClockBeat] = useState(-1);
  const [level, setLevel] = useState(0);
  const [micError, setMicError] = useState('');
  const [playing, setPlaying] = useState(false);
  const [paused, setPaused] = useState(false);
  const [playhead, setPlayhead] = useState(-1);
  const [addedId, setAddedId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Groove | null>(null);
  const [nextIsNew, setNextIsNew] = useState(false);
  const startRef = useRef(0);
  const listening = useRef(false);
  const downbeatRef = useRef(0);
  const tempoRef = useRef(tempo);
  const meterRef = useRef(meter);
  const barsRef = useRef(takeBars);
  const finishing = useRef(false);
  const finishRef = useRef<() => void>(() => undefined);
  const clockStop = useRef<(() => void) | null>(null);
  const openingMic = useRef<Promise<void> | null>(null);
  const chunks = useRef<{ frames: Float32Array; at: number }[]>([]);
  const levelRef = useRef(0);
  const rateRef = useRef(16000);
  const player = useRef<PatternPlayer | null>(null);
  const focused = useRef(false);
  const hitRef = useRef<(voice: TapVoice) => void>(() => undefined);
  const webMic = useRef<WebMic | null>(null);

  const pushFrames = (frames: Float32Array, sampleRate: number) => {
    if (!listening.current) return;
    chunks.current.push({ frames, at: performance.now() });
    rateRef.current = sampleRate || 16000;
    let sum = 0;
    for (let i = 0; i < frames.length; i += 16) sum += frames[i] * frames[i];
    levelRef.current = Math.min(1, Math.sqrt(sum / Math.max(1, frames.length / 16)) * 5);
  };

  const { stream } = useAudioStream({
    sampleRate: 16000,
    channels: 1,
    encoding: 'float32',
    onBuffer: (buffer) => {
      pushFrames(new Float32Array(buffer.data), buffer.sampleRate || 16000);
    },
  });

  useEffect(() => {
    void ensureKit();
  }, []);

  useFocusEffect(
    useCallback(() => {
      focused.current = true;
      stopPattern();
      return () => {
        focused.current = false;
        listening.current = false;
        webMic.current?.stop();
        webMic.current = null;
        player.current?.stop();
        player.current = null;
        clockStop.current?.();
        clockStop.current = null;
        setPlaying(false);
        setPaused(false);
        setPlayhead(-1);
        setHumming(false);
        setRecording(false);
        setBeat(-1);
        setClockBeat(-1);
        try {
          stream?.stop();
        } catch {
          // stream may already be stopped
        }
      };
    }, [stream]),
  );

  useEffect(() => {
    if (!humming) return;
    const timer = setInterval(() => setLevel(levelRef.current), 80);
    return () => clearInterval(timer);
  }, [humming]);

  const pushRef = useRef(pushFrames);
  pushRef.current = pushFrames;

  const warmMic = () => {
    if (webMic.current && !webMic.current.raw) {
      webMic.current.stop();
      webMic.current = null;
    }
    if (webMic.current?.raw) return Promise.resolve();
    if (stream) return stream.start().then(() => undefined);
    if (!openingMic.current) {
      openingMic.current = openWebMic((frames, sampleRate) => pushRef.current(frames, sampleRate))
        .then((mic) => {
          webMic.current = mic;
        })
        .finally(() => {
          openingMic.current = null;
        });
    }
    return openingMic.current;
  };

  useEffect(() => {
    let dead = false;
    void setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true }).catch(() => undefined);
    void resumeAudio()
      .then(() => {
        if (!dead) return warmMic();
      })
      .catch(() => undefined);
    return () => {
      dead = true;
    };
  }, [stream]);

  const hitPad = (voice: TapVoice) => {
    playNote(NOTE[voice], 112);
    if (Platform.OS !== 'web') void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    if (!recording) return;
    const elapsed = performance.now() - startRef.current;
    const countInMs = beats * (60000 / bpm);
    const timeMs = elapsed - countInMs;
    if (timeMs < 0) return;
    setRaw((current) => [...current, { voice, timeMs }]);
  };
  hitRef.current = hitPad;

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onKey = (event: KeyboardEvent) => {
      if (!focused.current) return;
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      const map: Record<string, TapVoice> = { a: 'kick', s: 'snare', d: 'hat', f: 'ride' };
      const voice = map[event.key.toLowerCase()];
      if (!voice || event.repeat) return;
      event.preventDefault();
      hitRef.current(voice);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const stepTicks = style.stepsPerBar / style.beatsPerBar === 3 ? 160 : 120;
  const quantized = quantizeHits(raw, bpm, quantize, stepTicks, bars, beats);
  const activePhrase = phrases.find((phrase) => phrase.id === activePhraseId) ?? null;
  const liveTap = quantized.length ? { bpm, beatsPerBar: beats, bars, hits: quantized } : tap;
  const takeKey = `${preview.styleId}|${bpm}|${beats}|${liveTap?.hits.map((hit) => `${hit.voice}${hit.tick}`).join('.') ?? ''}|${activePhrase?.id ?? ''}|${activePhrase?.hits.map((hit) => `${hit.voice}${hit.tick}${hit.velocity}`).join('.') ?? ''}|${humMode}|${pocket.kick}.${pocket.snare}.${pocket.hat}.${pocket.humanize}.${pocket.nudge}|downbeat`;
  const audition = useMemo(() => {
    if (activePhrase?.hits.length) {
      const library = generateLibrary(
        { ...preview, catalogId: undefined, bpm: activePhrase.bpm, sections: ['verse'], variations: 1, loopBars: activePhrase.bars, seed: 1 },
        { tap: { bpm: activePhrase.bpm, beatsPerBar: activePhrase.beatsPerBar, bars: activePhrase.bars, hits: activePhrase.hits }, voiceBeat: true, beatsPerBar: activePhrase.beatsPerBar, pocket },
      );
      return library.grooves.find((groove) => groove.section === 'verse') ?? null;
    }
    if (!liveTap?.hits.length) return null;
    const library = generateLibrary(
      { ...preview, catalogId: undefined, bpm, sections: ['verse'], variations: 1, loopBars: bars, seed: 1 },
      { tap: liveTap, pocket },
    );
    return library.grooves.find((groove) => groove.section === 'verse') ?? null;
  }, [takeKey]);

  const playable = draft ?? audition;
  const playableRef = useRef(playable);
  playableRef.current = playable;
  const gridSteps = (playable?.beatsPerBar ?? meter) * 4;
  useEffect(() => {
    setDraft(null);
  }, [takeKey]);
  useEffect(() => {
    const groove = playableRef.current;
    if (!playing || !groove?.hits.length) {
      player.current?.stop();
      player.current = null;
      setPlayhead(-1);
      return;
    }
    player.current = playPattern(groove, groove.bpm, gridSteps, (step) => setPlayhead(step));
    return () => {
      player.current?.stop();
      player.current = null;
    };
  }, [playing, takeKey, gridSteps]);

  const armClick = (bpmValue: number, totalBeats: number, perBar: number, onBeat: (index: number) => void, onDone: () => void) => {
    clockStop.current?.();
    player.current?.stop();
    player.current = null;
    const clock = runClick(bpmValue, totalBeats, perBar, onBeat, onDone);
    clockStop.current = clock.stop;
    startRef.current = clock.startedAt;
    downbeatRef.current = clock.downbeatAt;
  };

  const startTap = () => {
    if (humming) {
      clockStop.current?.();
      clockStop.current = null;
      finishing.current = true;
      setHumming(false);
      setClockBeat(-1);
      chunks.current = [];
      listening.current = false;
    }
    setPlaying(false);
    setRaw([]);
    setRecording(true);
    armClick(bpm, (bars + 1) * beats, beats, setBeat, () => {
      clockStop.current = null;
      setRecording(false);
      setBeat(-1);
    });
  };

  const keepTap = () => {
    if (!quantized.length) return;
    setTap({ bpm, beatsPerBar: beats, bars, hits: quantized });
  };

  const releaseMic = () => {
    listening.current = false;
  };

  const finishHum = () => {
    if (finishing.current) return;
    finishing.current = true;
    listening.current = false;
    setLevel(0);
    const downbeat = downbeatRef.current;
    const aligned = alignToClick(chunks.current, downbeat, rateRef.current);
    const takeSamples = Math.round(((barsRef.current * meterRef.current * 60) / tempoRef.current) * rateRef.current);
    const samples = aligned.subarray(0, Math.max(0, Math.min(aligned.length, takeSamples)));
    releaseMic();
    chunks.current = [];
    if (samples.length < rateRef.current * 0.3) {
      setMicError('That phrase was too short. Sing through the bars after the count-in.');
      return;
    }
    const analysis = analyzeHum(samples, rateRef.current);
    const loudness = bufferPeak(samples);
    if (humMode === 'beat') {
      if (loudness < 0.004) {
        setMicError('The microphone recorded silence. Allow the mic for this site and try again.');
        return;
      }
    } else if (!analysis.events.length) {
      if (loudness < 0.004) {
        setMicError('The microphone recorded silence. Allow the mic for this site and try again.');
        return;
      }
      analysis.events = gridRhythm(samples, rateRef.current, tempoRef.current, meterRef.current, barsRef.current);
      analysis.onsets = analysis.events.map((event) => event.time);
    }
    const heard = humMode === 'beat' ? transcribeBeat(samples, rateRef.current, tempoRef.current, meterRef.current, barsRef.current) : null;
    if (heard) {
      analysis.events = heard.events;
      analysis.onsets = heard.events.map((event) => event.time);
    }
    const groove = heard ?? voiceGroove(analysis, meterRef.current, tempoRef.current, { bpm: tempoRef.current, bars: barsRef.current });
    const patch = {
      mode: humMode,
      bpm: groove.bpm,
      beatsPerBar: meterRef.current,
      bars: groove.bars,
      hits: groove.hits,
      analysis,
    };
    const keep = activePhraseId && !nextIsNew;
    if (keep) {
      updatePhrase(activePhraseId, patch);
    } else {
      addPhrase({
        id: `phrase-${Date.now().toString(36)}`,
        name: `Take ${phrases.length + 1}`,
        ...patch,
      });
    }
    setNextIsNew(false);
  };
  finishRef.current = finishHum;

  const startHum = () => {
    setMicError('');
    setPlaying(false);
    setRecording(false);
    setBeat(-1);
    finishing.current = false;
    chunks.current = [];
    tempoRef.current = tempo;
    meterRef.current = meter;
    barsRef.current = takeBars;
    setHumming(true);
    void webMic.current?.resume();
    armClick(tempo, meter * (1 + takeBars), meter, setClockBeat, () => {
      clockStop.current = null;
      setClockBeat(-1);
      setHumming(false);
      finishRef.current();
    });
    void warmMic()
      .then(() => {
        if (finishing.current) return;
        listening.current = true;
        return webMic.current?.resume();
      })
      .catch((caught) => {
        clockStop.current?.();
        clockStop.current = null;
        finishing.current = true;
        listening.current = false;
        setHumming(false);
        setClockBeat(-1);
        const message = caught instanceof Error ? caught.message : '';
        setMicError(
          /denied|notallowed|permission/i.test(message)
            ? 'The microphone is blocked. Allow it for this site, then try again.'
            : message || 'The microphone could not start.',
        );
      });
  };

  const stopHum = () => {
    clockStop.current?.();
    clockStop.current = null;
    const started = downbeatRef.current > 0 && performance.now() >= downbeatRef.current;
    setHumming(false);
    setClockBeat(-1);
    if (!started) {
      finishing.current = true;
      chunks.current = [];
      listening.current = false;
      return;
    }
    finishHum();
  };

  const addGroove = async (phrase: SungPhrase) => {
    const library = generateLibrary(
      { ...preview, catalogId: undefined, bpm: phrase.bpm, sections: ['verse'], variations: 1, loopBars: phrase.bars, seed: Date.now() % 100000 },
      { tap: { bpm: phrase.bpm, beatsPerBar: phrase.beatsPerBar, bars: phrase.bars, hits: phrase.hits }, voiceBeat: true, beatsPerBar: phrase.beatsPerBar, pocket },
    );
    const name = phrase.name.trim() || 'Sung phrase';
    await saveLibrary({
      ...library,
      id: `sung-${phrase.id}`,
      title: name,
      summary: `${phrase.bpm} bpm · ${phrase.hits.length} hits`,
      folder: 'sung',
      source: phrase.mode === 'beat' ? 'Voice is the beat' : 'Hummed melody',
      grooves: draft && phrase.id === activePhraseId ? [{ ...draft, name }] : library.grooves.map((groove, index) => (index === 0 ? { ...groove, name } : groove)),
    });
    setAddedId(phrase.id);
  };

  const nudge = (key: keyof Pocket, delta: number) => {
    setPocket((current) => ({ ...current, [key]: Math.max(0, Math.min(100, (current[key] ?? 0) + delta)) }));
  };

  const slide = (delta: number) => {
    setPocket((current) => ({ ...current, nudge: Math.max(-16, Math.min(16, (current.nudge ?? 0) + delta)) }));
  };

  const editAudition = (step: number, note: number, velocity: number | null) => {
    const base = draft ?? audition;
    if (!base) return;
    const next = editGroove(base, Math.max(1, base.beatsPerBar * 4), step, note, velocity);
    setDraft(next);
    updatePatternHits(next.hits);
  };

  const shown = useMemo<Groove>(() => {
    if (draft) return activePhrase ? { ...draft, name: activePhrase.name || draft.name } : draft;
    if (audition) return activePhrase ? { ...audition, name: activePhrase.name || 'Beat' } : audition;
    return {
      id: 'empty-beat',
      name: 'Beat',
      section: 'verse',
      variation: 1,
      bars: takeBars,
      beatsPerBar: meter,
      bpm: tempo,
      lengthTicks: takeBars * meter * 480,
      hits: [],
      blurb: '',
      role: 'loop',
    };
  }, [draft, audition, activePhrase, takeBars, meter, tempo]);

  const togglePlay = () => {
    if (!audition?.hits.length) return;
    if (!playing) {
      setPaused(false);
      setPlaying(true);
      return;
    }
    if (!paused) {
      player.current?.pause();
      setPaused(true);
      return;
    }
    player.current?.resume();
    setPaused(false);
  };

  const stopPlay = () => {
    setPlaying(false);
    setPaused(false);
    setPlayhead(-1);
  };

  const pickKit = (id: KitId) => {
    if (id === kitId || humming) return;
    const wasPlaying = playing && !paused;
    player.current?.stop();
    player.current = null;
    setPlaying(false);
    setPaused(false);
    void setKit(id).then(() => {
      if (wasPlaying) setPlaying(true);
    });
  };

  const stepsPerBar = Math.max(1, shown.beatsPerBar * 4);
  const beatReadout =
    playhead >= 0
      ? `${Math.floor(playhead / stepsPerBar) + 1}.${Math.floor((playhead % stepsPerBar) / Math.max(1, stepsPerBar / shown.beatsPerBar)) + 1}`
      : '—.—';

  const counting = humming && clockBeat >= 0 && clockBeat < meter;
  const recordingTake = humming && clockBeat >= meter;

  return (
    <View style={styles.screen}>
    <TopNav />
    <ScrollView style={styles.screen} contentContainerStyle={[styles.page, { paddingTop: 16, paddingBottom: insets.bottom + 28 }]}>
      <View style={[styles.stage, counting && styles.stageCount, recordingTake && styles.stageRec]}>
        <Text style={styles.hero}>Voice is the beat</Text>
        <Text style={styles.help}>The first hit you play becomes beat 1, and that bar loops. Nudge slides the pattern if the downbeat feels late. Hats sit on every 8th. Headphones keep the click out of the take.</Text>
        <View style={styles.row}>
          <Pressable style={[styles.mode, humMode === 'beat' && styles.modeOn]} onPress={() => setHumMode('beat')}>
            <Text style={[styles.modeText, humMode === 'beat' && styles.modeTextOn]}>Voice is the beat</Text>
          </Pressable>
          <Pressable style={[styles.mode, humMode === 'tune' && styles.modeOn]} onPress={() => setHumMode('tune')}>
            <Text style={[styles.modeText, humMode === 'tune' && styles.modeTextOn]}>Hum the melody</Text>
          </Pressable>
        </View>
        <View style={styles.row}>
          {([2, 4] as const).map((value) => (
            <Pressable key={value} style={[styles.chip, takeBars === value && styles.chipOn]} onPress={() => setTakeBars(value)} disabled={humming}>
              <Text style={[styles.chipText, takeBars === value && styles.chipTextOn]}>{value} bars</Text>
            </Pressable>
          ))}
        </View>
        <View style={[styles.countBlock, counting && styles.countBlockOn, recordingTake && styles.countBlockRec]}>
          <Text style={[styles.countKicker, recordingTake && styles.countKickerRec]}>{counting ? 'COUNT' : recordingTake ? 'RECORDING' : 'READY'}</Text>
          {humming ? <Text style={styles.countNum}>{counting ? (clockBeat % meter) + 1 : (clockBeat % meter) + 1}</Text> : null}
          <Text style={styles.countSub}>
            {counting ? 'Recording starts on the next 1' : recordingTake ? `Bar ${Math.floor((clockBeat - meter) / meter) + 1} of ${takeBars}` : 'The count starts the moment you press Record'}
          </Text>
        </View>
        <View style={styles.beatRow}>
          {Array.from({ length: meter }, (_, index) => (
            <View key={index} style={[styles.downbeat, humming && clockBeat % meter === index && (counting ? styles.downbeatCount : styles.downbeatRec), humming && index === 0 && clockBeat % meter === 0 && styles.downbeatAccent]} />
          ))}
        </View>
        <Pressable style={[styles.record, counting && styles.recordCount, recordingTake && styles.recordLive]} onPress={humming ? stopHum : startHum}>
          <View style={[styles.recordDot, humming && styles.recordSquare]} />
          <Text style={styles.recordText}>{humming ? 'Stop' : activePhrase && !nextIsNew ? 'Re-record' : 'Record'}</Text>
        </Pressable>
        <Text style={styles.takeNote}>
          {activePhrase && !nextIsNew ? 'Re-record replaces the take in the grid.' : nextIsNew ? 'The next recording is a new take. The one in the grid stays.' : 'The recording becomes the take in the grid.'}
        </Text>
        {activePhrase && !nextIsNew ? (
          <Pressable onPress={() => setNextIsNew(true)}>
            <Text style={styles.newTake}>Keep this take and record a new one</Text>
          </Pressable>
        ) : null}
        {humming ? (
          <View style={styles.meterBar}>
            <View style={[styles.meterFill, { width: `${Math.round(level * 100)}%` }]} />
          </View>
        ) : null}
        {micError ? <Text style={styles.error}>{micError}</Text> : null}
      </View>

      <View style={styles.dials}>
        <Dial label="Nudge" value={pocket.nudge ?? 0} hint="Slides beat 1" onLess={() => slide(-1)} onMore={() => slide(1)} />
        {SHAPE.filter((item) => item.key !== 'nudge').map((item) => (
          <Dial key={item.key} label={item.label} value={pocket[item.key] ?? 0} hint={item.hint} onLess={() => nudge(item.key, -10)} onMore={() => nudge(item.key, 10)} />
        ))}
      </View>
      <DrumMachine
        flush
        groove={shown}
        stepsPerBar={stepsPerBar}
        playhead={playhead}
        playing={playing && !paused}
        bpm={bpm}
        meter={meter}
        onToggle={togglePlay}
        onStop={stopPlay}
        onTempo={(value) => {
          if (!humming) setTempo(value);
        }}
        onMeter={(beats) => {
          if (!humming) setMeter(beats);
        }}
        onKit={pickKit}
        onEdit={editAudition}
        onMidiNote={(note, velocity) => {
          if (!playing || playhead < 0) return;
          editAudition(playhead, note, velocity);
        }}
        onExportMidi={shown.hits.length ? () => void deliver(`${shown.name}.mid`, grooveFile(heardGroove(shown, stepsPerBar)), 'audio/midi') : undefined}
        exportName={shown.name}
      />
      {phrases.map((phrase) => {
          const on = phrase.id === activePhrase?.id;
          return (
            <View key={phrase.id} style={[styles.phrase, on && styles.phraseOn]}>
              <Text style={styles.fieldLabel}>Name this take</Text>
              <TextInput
                value={phrase.name}
                onChangeText={(name) => updatePhrase(phrase.id, { name })}
                onFocus={() => selectPhrase(phrase.id)}
                placeholder="Type a name before you save"
                placeholderTextColor={colors.faint}
                style={styles.phraseName}
              />
              <Text style={styles.takeMeta}>
                {on ? 'In the grid' : 'Saved'} · {phrase.mode === 'beat' ? 'Voice is the beat' : 'Melody'} · {phrase.bpm} bpm. The name above is the name of this beat.
              </Text>
              <View style={styles.row}>
                <Pressable style={styles.keep} onPress={() => void addGroove(phrase)}>
                  <Text style={styles.keepText}>{addedId === phrase.id ? 'Saved' : 'Save this beat'}</Text>
                </Pressable>
                <Pressable onPress={() => removePhrase(phrase.id)}>
                  <Text style={styles.clear}>Remove</Text>
                </Pressable>
              </View>
            </View>
          );
        })}
    </ScrollView>
    </View>
  );
}

function Dial({ label, value, hint, onLess, onMore }: { label: string; value: number; hint: string; onLess: () => void; onMore: () => void }) {
  return (
    <View style={styles.dial}>
      <Text style={styles.dialLabel}>{label}</Text>
      <View style={styles.dialRow}>
        <Pressable accessibilityLabel={`${label} down`} style={styles.dialStep} onPress={onLess}>
          <Text style={styles.dialStepText}>−</Text>
        </Pressable>
        <Text style={styles.dialValue}>{value}</Text>
        <Pressable accessibilityLabel={`${label} up`} style={styles.dialStep} onPress={onMore}>
          <Text style={styles.dialStepText}>+</Text>
        </Pressable>
      </View>
      <Text style={styles.dialHint}>{hint}</Text>
    </View>
  );
}

type WebMic = { stop: () => void; resume: () => Promise<void>; raw: true };

async function openWebMic(onFrame: (frames: Float32Array, sampleRate: number) => void): Promise<WebMic> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
    throw new Error('This browser cannot open the microphone.');
  }
  const media = await navigator.mediaDevices.getUserMedia({
    audio: {
      channelCount: 1,
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
    },
    video: false,
  });
  const Ctx = window.AudioContext ?? (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) throw new Error('This browser cannot open the microphone.');
  const context = new Ctx();
  if (context.state === 'suspended') await context.resume();
  const source = context.createMediaStreamSource(media);
  const processor = context.createScriptProcessor(4096, 1, 1);
  const mute = context.createGain();
  mute.gain.value = 0;
  processor.onaudioprocess = (event) => {
    const input = event.inputBuffer.getChannelData(0);
    onFrame(new Float32Array(input), context.sampleRate);
  };
  source.connect(processor);
  processor.connect(mute);
  mute.connect(context.destination);
  return {
    raw: true,
    resume() {
      return context.resume().then(() => undefined);
    },
    stop() {
      processor.onaudioprocess = null;
      processor.disconnect();
      source.disconnect();
      mute.disconnect();
      for (const track of media.getTracks()) track.stop();
      void context.close();
    },
  };
}

function runClick(bpm: number, beats: number, perBar: number, onBeat: (index: number) => void, onDone: () => void) {
  const seconds = 60 / bpm;
  const audioNow = audioTime();
  const lead = audioNow == null ? 0 : 0.012;
  const wall = performance.now();
  if (audioNow == null) playNote(NOTE.sidestick, 112);
  else {
    for (let index = 0; index < beats; index += 1) {
      playNote(NOTE.sidestick, index % perBar === 0 ? 112 : 74, audioNow + lead + index * seconds);
    }
  }
  onBeat(0);
  let shown = 0;
  let dead = false;
  let timer = 0;
  const arm = () => {
    if (dead) return;
    const elapsed = (performance.now() - wall) / 1000 - lead;
    const index = Math.floor(elapsed / seconds + 0.0001);
    if (index >= beats) {
      onDone();
      return;
    }
    if (index > shown) {
      if (audioNow == null) playNote(NOTE.sidestick, index % perBar === 0 ? 112 : 74);
      shown = index;
      onBeat(index);
    }
    const nextEdge = (Math.max(index, 0) + 1) * seconds;
    timer = setTimeout(arm, Math.max(8, (nextEdge - elapsed) * 1000));
  };
  timer = setTimeout(arm, Math.max(8, (lead + seconds) * 1000));
  return {
    startedAt: wall + lead * 1000,
    downbeatAt: wall + (lead + perBar * seconds) * 1000,
    stop() {
      dead = true;
      clearTimeout(timer);
      stopPattern();
    },
  };
}

function alignToClick(chunks: { frames: Float32Array; at: number }[], downbeat: number, rate: number) {
  if (!chunks.length || downbeat <= 0 || rate <= 0) return new Float32Array();
  let end = downbeat;
  const pieces = chunks.map((chunk) => {
    const start = chunk.at - (chunk.frames.length / rate) * 1000;
    end = Math.max(end, chunk.at);
    return { frames: chunk.frames, start };
  });
  const total = Math.max(1, Math.ceil(((end - downbeat) / 1000) * rate));
  const out = new Float32Array(total);
  for (const piece of pieces) {
    for (let index = 0; index < piece.frames.length; index += 1) {
      const time = piece.start + (index / rate) * 1000;
      if (time < downbeat) continue;
      const sample = Math.round(((time - downbeat) / 1000) * rate);
      if (sample >= 0 && sample < out.length) out[sample] = piece.frames[index];
    }
  }
  return out;
}

function quantizeHits(
  raw: { voice: TapVoice; timeMs: number }[],
  bpm: number,
  amount: number,
  stepTicks: number,
  bars: number,
  beats: number,
) {
  const msPerTick = 60000 / bpm / 480;
  const limit = bars * beats * 480;
  return raw
    .map((hit) => {
      const tick = hit.timeMs / msPerTick;
      const nearest = Math.round(tick / stepTicks) * stepTicks;
      return { voice: hit.voice, tick: Math.max(0, Math.round(tick * (1 - amount) + nearest * amount)) };
    })
    .filter((hit) => hit.tick < limit);
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  page: { paddingHorizontal: 16, gap: 12, width: '100%' },
  meter: { color: colors.faint, fontFamily: fonts.mono, fontSize: 12 },
  methods: { gap: 12 },
  methodsWide: { flexDirection: 'row', alignItems: 'stretch' },
  stage: { backgroundColor: '#0c2228', borderRadius: 12, borderWidth: 1, borderColor: '#3ec6c0', padding: 16, gap: 12 },
  stageCount: { backgroundColor: '#082028', borderColor: '#7ef0e8' },
  stageRec: { backgroundColor: '#241428', borderColor: '#e070c0' },
  voiceScroll: { padding: 14, gap: 10 },
  countBlock: { alignItems: 'center', gap: 2, borderRadius: 10, paddingVertical: 8 },
  countBlockOn: { backgroundColor: '#083038' },
  countBlockRec: { backgroundColor: '#2a1830' },
  countKicker: { color: '#7ef0e8', fontFamily: fonts.mono, fontSize: 13, letterSpacing: 3 },
  countKickerRec: { color: '#f0a0dc' },
  countNum: { color: colors.text, fontFamily: fonts.display, fontSize: 48, lineHeight: 52 },
  countSub: { color: colors.muted, fontFamily: fonts.mono, fontSize: 13 },
  hero: { color: colors.text, fontFamily: fonts.display, fontSize: 22, lineHeight: 26 },
  help: { color: colors.muted, fontSize: 13, lineHeight: 18 },
  mode: { borderRadius: 8, borderWidth: 1, borderColor: colors.line, paddingHorizontal: 12, paddingVertical: 8 },
  modeOn: { backgroundColor: '#3ec6c0', borderColor: '#3ec6c0' },
  modeText: { color: colors.muted, fontSize: 14 },
  modeTextOn: { color: colors.ink, fontWeight: '700' },
  chip: { borderRadius: 8, borderWidth: 1, borderColor: '#245860', paddingHorizontal: 12, paddingVertical: 8 },
  chipOn: { backgroundColor: '#12343a', borderColor: '#3ec6c0' },
  chipText: { color: colors.muted, fontSize: 13 },
  chipTextOn: { color: colors.text },
  record: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, backgroundColor: '#3ec6c0', borderRadius: 8, minHeight: 48, paddingHorizontal: 18 },
  recordCount: { backgroundColor: '#7ef0e8' },
  recordLive: { backgroundColor: '#e070c0' },
  recordDot: { width: 14, height: 14, borderRadius: 7, backgroundColor: colors.ink },
  recordSquare: { borderRadius: 2, width: 12, height: 12 },
  recordText: { color: colors.ink, fontWeight: '700', fontSize: 18 },
  takeNote: { color: colors.muted, fontSize: 13, lineHeight: 18 },
  newTake: { color: '#7ef0e8', fontSize: 14 },
  player: { backgroundColor: colors.sunken, borderRadius: 8, borderWidth: 1, borderColor: colors.line, padding: 12, gap: 10 },
  kits: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  kit: { borderWidth: 1, borderColor: colors.line, borderRadius: 6, paddingHorizontal: 10, paddingVertical: 6 },
  kitOn: { borderColor: '#8d7d62', backgroundColor: '#241f18' },
  kitText: { color: colors.faint, fontSize: 13 },
  kitTextOn: { color: colors.text },
  playerBar: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  dials: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  dial: { flexGrow: 1, flexBasis: 156, minWidth: 156, borderWidth: 1, borderColor: '#245860', borderRadius: 10, backgroundColor: '#0c1a20', paddingHorizontal: 12, paddingVertical: 10, gap: 6 },
  dialLabel: { color: colors.text, fontSize: 16, fontWeight: '700' },
  dialRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  dialStep: { width: 36, height: 36, borderRadius: 18, borderWidth: 1, borderColor: '#3ec6c0', backgroundColor: '#12343a', alignItems: 'center', justifyContent: 'center' },
  dialStepText: { color: colors.text, fontSize: 20, lineHeight: 22 },
  dialValue: { color: colors.text, fontFamily: fonts.mono, fontSize: 22, minWidth: 44, textAlign: 'center' },
  dialHint: { color: colors.faint, fontSize: 12 },
  fieldLabel: { color: colors.muted, fontSize: 12, fontFamily: fonts.mono },
  playOff: { opacity: 0.4 },
  playKey: { width: 72, height: 56, borderRadius: 3, backgroundColor: colors.brass, alignItems: 'center', justifyContent: 'center', borderBottomWidth: 5, borderBottomColor: colors.brassDark },
  playIcon: { width: 0, height: 0, marginLeft: 4, borderTopWidth: 11, borderBottomWidth: 11, borderLeftWidth: 16, borderTopColor: 'transparent', borderBottomColor: 'transparent', borderLeftColor: colors.ink },
  pauseIcon: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  pauseBar: { width: 5, height: 18, borderRadius: 1, backgroundColor: colors.ink },
  stopKey: { width: 72, height: 56, borderRadius: 3, backgroundColor: '#3a342c', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#6b6256', borderBottomWidth: 5, borderBottomColor: '#16130f' },
  stopIcon: { width: 16, height: 16, borderRadius: 1, backgroundColor: colors.text },
  playerWell: { backgroundColor: '#070605', borderRadius: 14, borderWidth: 1, borderColor: '#2a261f', padding: 12, gap: 8 },
  deck: { flexDirection: 'row', alignItems: 'stretch', gap: 8, flexWrap: 'wrap' },
  transportStrip: { flexGrow: 1, flexBasis: 320, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingHorizontal: 12, paddingVertical: 10, borderRadius: 6, backgroundColor: '#2c261f', borderWidth: 1, borderColor: '#6b5e4c', borderBottomWidth: 3, borderBottomColor: '#15120e' },
  transportKeys: { gap: 8 },
  keyRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  led: { minWidth: 84, height: 56, paddingHorizontal: 10, borderRadius: 3, backgroundColor: '#050403', borderWidth: 1, borderColor: '#1c1916', alignItems: 'center', justifyContent: 'center' },
  ledText: { color: '#e7b45a', fontFamily: fonts.mono, fontSize: 22, letterSpacing: 1 },
  meters: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  meterChip: { paddingHorizontal: 6, paddingVertical: 4, borderRadius: 6, borderWidth: 1, borderColor: 'transparent' },
  meterChipOn: { borderColor: '#8d7d62', backgroundColor: '#241f18' },
  meterChipText: { color: colors.faint, fontFamily: fonts.mono, fontSize: 12 },
  meterChipTextOn: { color: colors.brass },
  tempoBox: { alignItems: 'center', gap: 2 },
  tempoStep: { width: 28, height: 22, borderRadius: 4, borderWidth: 1, borderColor: '#6b6256', backgroundColor: '#141210', alignItems: 'center', justifyContent: 'center' },
  tempoStepText: { color: colors.text, fontSize: 16, lineHeight: 18 },
  tempoValue: { color: colors.text, fontFamily: fonts.mono, fontSize: 16 },
  tempoLabel: { color: colors.faint, fontSize: 10 },
  kitStrip: { flexGrow: 1, flexBasis: 280, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start', gap: 6, paddingHorizontal: 12, paddingVertical: 10, borderRadius: 6, backgroundColor: '#1a242c', borderWidth: 1, borderColor: '#3d5160', borderBottomWidth: 3, borderBottomColor: '#0c1216' },
  kitChoice: { borderRadius: 6, borderWidth: 1, borderColor: '#3d5160', backgroundColor: '#121a20', paddingHorizontal: 10, paddingVertical: 8 },
  kitChoiceOn: { borderColor: colors.brass, backgroundColor: '#243038' },
  kitChoiceText: { color: colors.muted, fontSize: 13, fontWeight: '600' },
  kitChoiceTextOn: { color: colors.text },
  splitter: { height: 12, alignItems: 'center', justifyContent: 'center' },
  splitterBar: { width: 46, height: 4, borderRadius: 2, backgroundColor: '#5c5346' },
  tap: { gap: 8, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: colors.line, backgroundColor: '#1c1914' },
  moduleTitle: { color: colors.text, fontFamily: fonts.display, fontSize: 22, lineHeight: 26 },
  tapLabel: { color: colors.faint, fontFamily: fonts.mono, fontSize: 12, marginRight: 4 },
  beatRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  lamp: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.bg, borderWidth: 1, borderColor: colors.line },
  downbeat: { width: 28, height: 28, borderRadius: 14, backgroundColor: '#0a1a20', borderWidth: 1, borderColor: '#2a6a72' },
  downbeatCount: { backgroundColor: '#7ef0e8', borderColor: '#7ef0e8' },
  downbeatRec: { backgroundColor: '#e070c0', borderColor: '#e070c0' },
  downbeatAccent: { backgroundColor: colors.text, borderColor: colors.text },
  lampOn: { backgroundColor: colors.brass, borderColor: colors.brass },
  beatLabel: { color: colors.muted, marginLeft: 4, fontFamily: fonts.mono, fontSize: 12 },
  pads: { flexDirection: 'row', gap: 8 },
  pad: { minWidth: 64, borderRadius: 6, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.sunken, alignItems: 'center', justifyContent: 'center', gap: 2, paddingVertical: 6, paddingHorizontal: 8 },
  padMark: { width: 18, height: 3, borderRadius: 1 },
  padLabel: { color: colors.text, fontSize: 13 },
  padKey: { color: colors.faint, fontFamily: fonts.mono, fontSize: 10 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  primary: { backgroundColor: colors.brass, borderRadius: 8, paddingHorizontal: 14, paddingVertical: 10, alignSelf: 'flex-start' },
  primaryOff: { opacity: 0.4 },
  primaryText: { color: colors.ink, fontWeight: '700', fontSize: 14 },
  ghost: { borderRadius: 8, borderWidth: 1, borderColor: colors.line, paddingHorizontal: 12, paddingVertical: 10 },
  ghostText: { color: colors.muted, fontSize: 13 },
  take: { gap: 8 },
  takeMeta: { color: colors.muted, fontFamily: fonts.mono, fontSize: 12 },
  keep: { alignSelf: 'flex-start', borderRadius: 8, borderWidth: 1, borderColor: '#3ec6c0', backgroundColor: '#12343a', paddingHorizontal: 12, paddingVertical: 8 },
  keepText: { color: colors.text, fontSize: 13 },
  choice: { borderRadius: 8, borderWidth: 1, borderColor: colors.line, paddingHorizontal: 12, paddingVertical: 10, gap: 3 },
  choiceOn: { borderColor: '#8d7d62', backgroundColor: '#241f18' },
  choiceTitle: { color: colors.muted, fontSize: 15 },
  choiceTitleOn: { color: colors.text },
  choiceHelp: { color: colors.faint, fontSize: 12, lineHeight: 16 },
  meterBar: { height: 8, borderRadius: 4, backgroundColor: colors.bg, overflow: 'hidden' },
  meterFill: { height: '100%', backgroundColor: '#3ec6c0' },
  error: { color: colors.coral, lineHeight: 18 },
  contour: { flexDirection: 'row', alignItems: 'flex-end', gap: 3, height: 48 },
  contourBar: { flex: 1, backgroundColor: colors.hat, borderRadius: 2 },
  clear: { color: colors.muted, fontSize: 13, paddingVertical: 8 },
  phrase: { borderRadius: 8, borderWidth: 1, borderColor: '#245860', padding: 10, gap: 6, backgroundColor: '#0c1a20' },
  phraseOn: { borderColor: '#3ec6c0', backgroundColor: '#0c2228' },
  phraseName: { color: colors.text, fontSize: 16, borderWidth: 1, borderColor: '#245860', borderRadius: 8, backgroundColor: '#081216', paddingVertical: 8, paddingHorizontal: 10 },
  shapeRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 14 },
  shape: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  shapeLabel: { color: colors.muted, fontSize: 12, width: 48 },
  step: { width: 26, height: 26, borderRadius: 6, borderWidth: 1, borderColor: colors.line, alignItems: 'center', justifyContent: 'center' },
  stepText: { color: colors.text, fontSize: 16 },
  shapeValue: { color: colors.text, fontFamily: fonts.mono, fontSize: 14, width: 28, textAlign: 'center' },
});
