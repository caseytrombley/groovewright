import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef } from 'react';
import { View } from 'react-native';
import { colors } from '../../constants/theme';
import { useSession } from '../../context/Session';

export default function KitScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { libraries, ready, stageLibrary } = useSession();
  const sent = useRef(false);

  useEffect(() => {
    if (!ready || sent.current) return;
    sent.current = true;
    const library = libraries.find((item) => item.id === id);
    if (library) stageLibrary(library);
    router.replace('/grooves');
  }, [ready, id, libraries, stageLibrary, router]);

  return <View style={{ flex: 1, backgroundColor: colors.bg }} />;
}
