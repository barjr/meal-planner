import mockAsyncStorage from '@react-native-async-storage/async-storage/jest/async-storage-mock';

jest.mock('@react-native-async-storage/async-storage', () => mockAsyncStorage);

const mockRouter = { push: jest.fn(), replace: jest.fn(), navigate: jest.fn(), back: jest.fn() };
let mockParams: Record<string, string> = {};

jest.mock('expo-router', () => ({
  useRouter: () => mockRouter,
  useLocalSearchParams: () => mockParams,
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

// Reanimated needs its native runtime, so stand in for the few APIs the app uses.
// Animations finish instantly: withTiming returns its target value.
jest.mock('react-native-reanimated', () => {
  const { View } = jest.requireActual('react-native');
  return {
    __esModule: true,
    default: { View },
    Easing: { out: (f: unknown) => f, cubic: (t: number) => t },
    ReduceMotion: { System: 'system' },
    useAnimatedStyle: (fn: () => object) => fn(),
    useReducedMotion: () => false,
    useSharedValue: <T>(value: T) => ({ value }),
    withTiming: <T>(to: T) => to,
  };
});
