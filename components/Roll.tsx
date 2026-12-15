import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, fonts } from '../constants/theme';
import type { Hit } from '../lib/types';

const ROW: { note: number; label: string; color: string }[] = [
  { note: 49, label: 'Cym', color: colors.ride },
  { note: 51, label: 'Ride', color: colors.ride },
  { note: 42, label: 'Hat', color: colors.hat },
  { note: 46, label: 'Open', color: colors.hat },
  { note: 38, label: 'Sn', color: colors.coral },
  { note: 37, label: 'Rim', color: colors.coral },
  { note: 36, label: 'Kick', color: colors.brass },
];

export function Roll({ hits, bars, beatsPerBar }: { hits: Hit[]; bars: number; beatsPerBar: number }) {
  const steps = bars * beatsPerBar * 4;
  const span = bars * beatsPerBar * 480;
  const columns = Array.from({ length: Math.max(steps, 1) }, (_, index) => {
    const tick = (index / steps) * span;
    return ROW.map((row) => hits.some((hit) => hit.note === row.note && Math.abs(hit.tick - tick) < 70));
  });
  return (
    <View style={styles.wrap}>
      <View style={styles.labels}>
        {ROW.map((row) => (
          <Text key={row.note} style={styles.label}>
            {row.label}
          </Text>
        ))}
      </View>
      <View style={styles.grid}>
        {columns.map((column, index) => (
          <View key={index} style={[styles.column, index % (beatsPerBar * 4) === 0 && styles.barLine]}>
            {column.map((on, row) => (
              <View key={row} style={[styles.cell, on && { backgroundColor: ROW[row].color }]} />
            ))}
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', gap: 8 },
  labels: { justifyContent: 'space-between', paddingVertical: 2 },
  label: { color: colors.faint, fontFamily: fonts.mono, fontSize: 9, height: 12 },
  grid: { flex: 1, flexDirection: 'row', gap: 2, minHeight: 92 },
  column: { flex: 1, justifyContent: 'space-between' },
  barLine: { borderLeftWidth: 1, borderLeftColor: colors.line, paddingLeft: 2 },
  cell: { height: 10, borderRadius: 2, backgroundColor: '#2a261f' },
});
