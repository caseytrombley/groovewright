import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { Platform } from 'react-native';
import { SessionProvider } from '../context/Session';
import { colors } from '../constants/theme';

export default function RootLayout() {
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    document.body.style.backgroundColor = colors.bg;
    document.documentElement.style.backgroundColor = colors.bg;
    const style = document.createElement('style');
    style.textContent = [
      '[role="button"]:focus, [role="button"]:focus-visible { outline: none; box-shadow: none; }',
      '[role="button"], [role="button"] * { cursor: pointer; user-select: none; -webkit-user-select: none; }',
      '[role="slider"], [role="slider"] * { cursor: grab; user-select: none; -webkit-user-select: none; touch-action: none; }',
      '[aria-label="Resize section"], [aria-label="Resize section"] * { cursor: grab; user-select: none; -webkit-user-select: none; }',
      '[aria-label="Resize section"]:active, [aria-label="Resize section"]:active * { cursor: grabbing; }',
      'body.groovewright-dragging, body.groovewright-dragging * { user-select: none !important; -webkit-user-select: none !important; cursor: pointer !important; }',
      'body.groovewright-knobbing, body.groovewright-knobbing * { user-select: none !important; -webkit-user-select: none !important; cursor: pointer !important; }',
      'body.groovewright-resizing, body.groovewright-resizing * { user-select: none !important; -webkit-user-select: none !important; cursor: grabbing !important; }',
    ].join(' ');
    document.head.appendChild(style);
    const kindOf = (target: EventTarget | null) => {
      const el = target instanceof Element ? target : null;
      if (!el || el.closest('input, textarea, [contenteditable="true"]')) return null;
      if (el.closest('[aria-label="Resize section"]')) return 'resize';
      if (el.closest('[role="slider"]')) return 'knob';
      if (el.closest('[role="button"]')) return 'press';
      return null;
    };
    const hold = () =>
      document.body.classList.contains('groovewright-dragging') ||
      document.body.classList.contains('groovewright-knobbing') ||
      document.body.classList.contains('groovewright-resizing');
    const onPointerDown = (event: PointerEvent) => {
      const kind = kindOf(event.target);
      if (!kind) return;
      document.body.classList.remove('groovewright-dragging', 'groovewright-knobbing', 'groovewright-resizing');
      document.body.classList.add(kind === 'resize' ? 'groovewright-resizing' : kind === 'knob' ? 'groovewright-knobbing' : 'groovewright-dragging');
      window.getSelection()?.removeAllRanges();
    };
    const release = () => {
      if (!hold()) return;
      document.body.classList.remove('groovewright-dragging', 'groovewright-knobbing', 'groovewright-resizing');
      document.body.style.cursor = '';
      window.getSelection()?.removeAllRanges();
    };
    const blockSelect = (event: Event) => {
      if (!hold() && !kindOf(event.target)) return;
      event.preventDefault();
      window.getSelection()?.removeAllRanges();
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('pointerup', release, true);
    document.addEventListener('pointercancel', release, true);
    document.addEventListener('selectstart', blockSelect, true);
    document.addEventListener('dragstart', blockSelect, true);
    return () => {
      style.remove();
      document.body.classList.remove('groovewright-dragging', 'groovewright-knobbing', 'groovewright-resizing');
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('pointerup', release, true);
      document.removeEventListener('pointercancel', release, true);
      document.removeEventListener('selectstart', blockSelect, true);
      document.removeEventListener('dragstart', blockSelect, true);
    };
  }, []);

  return (
    <SessionProvider>
      <StatusBar style="light" />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: colors.bg },
          headerTintColor: colors.text,
          contentStyle: { backgroundColor: colors.bg },
          headerShadowVisible: false,
        }}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="kit/[id]" options={{ headerShown: false }} />
      </Stack>
    </SessionProvider>
  );
}
