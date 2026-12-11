import { Redirect } from 'expo-router';
import { ActivityIndicator, View } from 'react-native';
import { isProfileComplete, useApp } from '../state/AppState';

export default function Index() {
  const { state } = useApp();
  if (!state.loaded) {
    return (
      <View style={{ flex: 1, justifyContent: 'center' }}>
        <ActivityIndicator />
      </View>
    );
  }
  // First launch (or setup left unfinished) opens setup; it resumes on the saved step.
  if (!state.onboarded) return <Redirect href="/onboarding" />;
  return <Redirect href={isProfileComplete(state.profile) ? '/week' : '/setup'} />;
}
