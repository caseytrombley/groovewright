import { Platform } from 'react-native';

function safeName(value: string): string {
  return value.replace(/[^\w.\- ]+/g, '').replace(/\s+/g, ' ').trim() || 'groove.mid';
}

export async function deliver(filename: string, data: Uint8Array, mime: string): Promise<void> {
  if (Platform.OS === 'web') {
    const copy = new Uint8Array(data.byteLength);
    copy.set(data);
    const blob = new Blob([copy], { type: mime });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = safeName(filename);
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    return;
  }
  const { File, Paths } = await import('expo-file-system');
  const Sharing = await import('expo-sharing');
  const file = new File(Paths.cache, safeName(filename));
  file.create({ overwrite: true });
  file.write(data);
  if (!(await Sharing.isAvailableAsync())) {
    throw new Error('This device cannot share files from Groovewright.');
  }
  await Sharing.shareAsync(file.uri, { mimeType: mime, dialogTitle: filename });
}
