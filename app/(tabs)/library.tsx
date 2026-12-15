import { useRouter } from 'expo-router';
import { useEffect } from 'react';
import { View } from 'react-native';
import { colors } from '../../constants/theme';

export default function LibraryScreen() {
  const router = useRouter();
  useEffect(() => {
    router.replace('/grooves');
  }, [router]);
  return <View style={{ flex: 1, backgroundColor: colors.bg }} />;
}
