import mockAsyncStorage from '@react-native-async-storage/async-storage/jest/async-storage-mock';

jest.mock('@react-native-async-storage/async-storage', () => mockAsyncStorage);

const mockRouter = { push: jest.fn(), replace: jest.fn(), navigate: jest.fn(), back: jest.fn() };
let mockParams: Record<string, string> = {};

jest.mock('expo-router', () => ({
  useRouter: () => mockRouter,
  useLocalSearchParams: () => mockParams,
  // Screens in tests are always focused: run the effect once on mount.
  useFocusEffect: (effect: () => void | (() => void)) =>
    jest.requireActual('react').useEffect(effect, [effect]),
  Redirect: ({ href }: { href: string }) => `redirect:${href}`,
}));

export function setParams(params: Record<string, string>) {
  mockParams = params;
}
export const router = mockRouter;

beforeEach(() => {
  jest.clearAllMocks();
  mockParams = {};
});

// The TikTok player is a web view; in tests it renders as a plain view with its props.
jest.mock('react-native-webview', () => {
  const { View } = jest.requireActual('react-native');
  const { createElement } = jest.requireActual('react');
  return { WebView: (props: object) => createElement(View, props) };
});
