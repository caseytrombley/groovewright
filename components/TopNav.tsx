import { Ionicons } from '@expo/vector-icons';
import { usePathname, useRouter } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, fonts } from '../constants/theme';

const LINKS: { href: '/'; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { href: '/', label: 'Grooves', icon: 'albums-outline' },
];

export function TopNav() {
  const path = usePathname();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.bar, { paddingTop: insets.top + 10 }]}>
      <Text style={styles.brand}>Groovewright</Text>
      <View style={styles.links}>
        {LINKS.map((link) => {
          const on = path === '/' || path.startsWith('/grooves');
          return (
            <Pressable key={link.href} onPress={() => router.navigate(link.href)} style={[styles.link, on && styles.linkOn]}>
              <Ionicons name={link.icon} size={18} color={on ? '#7ef0e8' : colors.muted} />
              <Text style={[styles.linkText, on && styles.linkTextOn]}>{link.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingHorizontal: 16,
    paddingBottom: 10,
    backgroundColor: colors.raised,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  brand: { color: colors.text, fontFamily: fonts.display, fontSize: 22 },
  links: { flexDirection: 'row', gap: 6 },
  link: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 8, borderWidth: 1, borderColor: 'transparent', paddingHorizontal: 12, paddingVertical: 8 },
  linkOn: { borderColor: '#245860', backgroundColor: '#12343a' },
  linkText: { color: colors.muted, fontSize: 16 },
  linkTextOn: { color: colors.text, fontWeight: '700' },
});
