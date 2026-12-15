import { Platform } from 'react-native';

export const colors = {
  bg: '#0c1014',
  raised: '#12181e',
  sunken: '#080c10',
  line: '#243038',
  text: '#e7eef2',
  muted: '#93a8b3',
  faint: '#627884',
  brass: '#e2a84a',
  brassDark: '#8a6424',
  ink: '#062024',
  coral: '#ef6b4a',
  good: '#8fbf73',
  hat: '#3ec6c0',
  ride: '#d9c49a',
};

export const fonts = {
  display: Platform.select({
    ios: 'Georgia',
    android: 'serif',
    default: 'Georgia, "Iowan Old Style", Palatino, serif',
  }),
  mono: Platform.select({
    ios: 'Menlo',
    android: 'monospace',
    default: 'ui-monospace, Menlo, monospace',
  }),
};
