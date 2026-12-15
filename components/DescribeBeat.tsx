import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { colors, fonts } from '../constants/theme';
import { useSession } from '../context/Session';
import { ALL_SECTIONS } from '../lib/brief';
import { DRUMMERS } from '../lib/drummers';
import { generateLibrary } from '../lib/generate';
import { STYLES } from '../lib/styles';
import type { Feel, SectionId } from '../lib/types';

const FEELS: { id: Feel; label: string }[] = [
  { id: 'auto', label: 'As described' },
  { id: 'straight', label: 'Straight' },
  { id: 'shuffle', label: 'Shuffle' },
];

export function DescribeBeat() {
  const router = useRouter();
  const { draft, setDraft, preview, saveLibrary, tap, hum, humMode, pocket, stageLibrary } = useSession();
  const [options, setOptions] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  const write = async () => {
    setBusy(true);
    setMessage('');
    try {
      const next = generateLibrary({ ...preview, bpm: preview.bpm, seed: Date.now() }, { tap, hum, humMode, pocket });
      await saveLibrary(next);
      stageLibrary(next);
      router.navigate('/grooves');
    } catch (caught) {
      setMessage(caught instanceof Error ? caught.message : 'The library could not be written.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.panel}>
      <View style={styles.head}>
        <View style={styles.copy}>
          <Text style={styles.title}>Describe a beat</Text>
          <Text style={styles.help}>Write the feel and the drummer. It is saved under Described and opens in the Grooves player.</Text>
        </View>
        <Pressable style={[styles.write, busy && styles.writeBusy]} disabled={busy} onPress={() => void write()}>
          <Text style={styles.writeText}>{busy ? 'Writing…' : 'Create this beat'}</Text>
        </Pressable>
      </View>
      <TextInput
        value={draft.prompt}
        onChangeText={(prompt) => setDraft({ prompt })}
        placeholder="70s rock, mid tempo, Steve Gadd feel"
        placeholderTextColor={colors.faint}
        multiline
        style={styles.prompt}
      />
      {preview.notes.map((note) => (
        <Text key={note} style={styles.note}>
          {note}
        </Text>
      ))}
      {message ? <Text style={styles.error}>{message}</Text> : null}
      <Pressable onPress={() => setOptions((open) => !open)}>
        <Text style={styles.toggle}>{options ? 'Hide style and drummer' : 'Style, drummer, and sections'}</Text>
      </Pressable>
      {options ? (
        <View style={styles.options}>
          <Text style={styles.label}>Style</Text>
          <View style={styles.wrap}>
            <Chip label="From the description" selected={!draft.styleId} onPress={() => setDraft({ styleId: null })} />
            {STYLES.map((style) => (
              <Chip
                key={style.id}
                label={style.name}
                selected={draft.styleId === style.id}
                onPress={() => setDraft({ styleId: draft.styleId === style.id ? null : style.id })}
              />
            ))}
          </View>
          <Text style={styles.label}>Drummer</Text>
          <View style={styles.wrap}>
            <Chip label="From the description" selected={!draft.drummerId} onPress={() => setDraft({ drummerId: null })} />
            {DRUMMERS.map((drummer) => (
              <Chip
                key={drummer.id}
                label={drummer.name}
                selected={draft.drummerId === drummer.id}
                onPress={() => setDraft({ drummerId: draft.drummerId === drummer.id ? null : drummer.id })}
              />
            ))}
          </View>
          <View style={styles.wrap}>
            {FEELS.map((feel) => (
              <Chip key={feel.id} label={feel.label} selected={draft.feel === feel.id} onPress={() => setDraft({ feel: feel.id })} />
            ))}
            <Chip label="2-bar" selected={draft.loopBars === 2} onPress={() => setDraft({ loopBars: 2 })} />
            <Chip label="4-bar" selected={draft.loopBars === 4} onPress={() => setDraft({ loopBars: 4 })} />
            <Chip label="8-bar" selected={draft.loopBars === 8} onPress={() => setDraft({ loopBars: 8 })} />
          </View>
          <Text style={styles.label}>Sections</Text>
          <View style={styles.wrap}>
            {ALL_SECTIONS.map((section) => (
              <Chip
                key={section.id}
                label={section.label}
                selected={draft.sections.includes(section.id)}
                onPress={() => {
                  const next = draft.sections.includes(section.id) ? draft.sections.filter((id) => id !== section.id) : [...draft.sections, section.id];
                  if (next.length) setDraft({ sections: next as SectionId[] });
                }}
              />
            ))}
          </View>
        </View>
      ) : null}
    </View>
  );
}

function Chip({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={[styles.chip, selected && styles.chipOn]}>
      <Text style={[styles.chipText, selected && styles.chipTextOn]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  panel: { width: '100%', padding: 16, gap: 12, borderRadius: 12, borderWidth: 1, borderColor: '#a89068', backgroundColor: '#2a2318' },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' },
  copy: { flexGrow: 1, flexBasis: 240, gap: 2 },
  title: { color: colors.text, fontFamily: fonts.display, fontSize: 32, lineHeight: 36 },
  help: { color: colors.muted, fontSize: 13, lineHeight: 18 },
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
  note: { color: colors.muted, fontSize: 12, lineHeight: 16 },
  error: { color: colors.coral, fontSize: 13 },
  toggle: { color: colors.brass, fontSize: 13 },
  options: { gap: 8 },
  label: { color: colors.faint, fontFamily: fonts.mono, fontSize: 10, letterSpacing: 1, textTransform: 'uppercase' },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { borderRadius: 6, borderWidth: 1, borderColor: colors.line, paddingHorizontal: 8, paddingVertical: 4 },
  chipOn: { borderColor: '#8d7d62', backgroundColor: '#1c1914' },
  chipText: { color: colors.muted, fontSize: 12 },
  chipTextOn: { color: colors.text },
  write: { backgroundColor: colors.brass, borderRadius: 8, paddingVertical: 10, paddingHorizontal: 16, alignItems: 'center' },
  writeBusy: { opacity: 0.6 },
  writeText: { color: colors.ink, fontWeight: '700' },
});
