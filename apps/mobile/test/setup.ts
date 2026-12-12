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
  // Screens set their own header title; record it so tests can read it.
  Stack: {
    Screen: ({ options }: { options?: { title?: string } }) => {
      mockScreenOptions = options ?? {};
      return null;
    },
  },
}));

let mockScreenOptions: { title?: string } = {};
/** The options the screen under test last gave its header. */
export function screenOptions() {
  return mockScreenOptions;
}

export function setParams(params: Record<string, string>) {
  mockParams = params;
}
export const router = mockRouter;

beforeEach(() => {
  jest.clearAllMocks();
  mockParams = {};
  mockScreenOptions = {};
});

// The TikTok player is a web view; in tests it renders as a plain view with its props.
jest.mock('react-native-webview', () => {
  const { View } = jest.requireActual('react-native');
  const { createElement } = jest.requireActual('react');
  return { WebView: (props: object) => createElement(View, props) };
});
