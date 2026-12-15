import { Platform } from 'react-native';
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import { encodeWav, PREVIEW_RATE, renderGrooves } from './audio';
import type { Groove } from './types';

let player: AudioPlayer | null = null;
let webContext: AudioContext | null = null;
let webSource: AudioBufferSourceNode | null = null;

export async function stopPlayback(): Promise<void> {
  if (webSource) {
    try {
      webSource.stop();
    } catch {
      // already stopped
    }
    webSource.disconnect();
    webSource = null;
  }
  if (player) {
    try {
      player.pause();
      player.release();
    } catch {
      // already released
    }
    player = null;
  }
}

export async function playGrooves(grooves: Groove[]): Promise<void> {
  await stopPlayback();
  if (!grooves.length) return;
  const samples = renderGrooves(grooves);
  if (Platform.OS === 'web') {
    const Ctx = window.AudioContext ?? (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) throw new Error('This browser cannot play the preview.');
    if (!webContext) webContext = new Ctx();
    if (webContext.state === 'suspended') await webContext.resume();
    const buffer = webContext.createBuffer(1, samples.length, PREVIEW_RATE);
    buffer.getChannelData(0).set(samples);
    const source = webContext.createBufferSource();
    source.buffer = buffer;
    source.connect(webContext.destination);
    source.start();
    webSource = source;
    return;
  }
  const { File, Paths } = await import('expo-file-system');
  const file = new File(Paths.cache, `groovewright-preview-${Date.now()}.wav`);
  file.create({ overwrite: true });
  file.write(encodeWav(samples));
  await setAudioModeAsync({ playsInSilentMode: true });
  player = createAudioPlayer(file.uri);
  player.play();
}

export function click(accent: boolean): void {
  if (Platform.OS !== 'web') return;
  const Ctx = window.AudioContext ?? (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return;
  if (!webContext) webContext = new Ctx();
  void webContext.resume();
  const osc = webContext.createOscillator();
  const gain = webContext.createGain();
  osc.frequency.value = accent ? 1760 : 1180;
  gain.gain.setValueAtTime(0.18, webContext.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, webContext.currentTime + 0.04);
  osc.connect(gain);
  gain.connect(webContext.destination);
  osc.start();
  osc.stop(webContext.currentTime + 0.05);
}
