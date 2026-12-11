/** @type {import('jest').Config} */
module.exports = {
  preset: 'jest-expo',
  roots: ['<rootDir>/test'],
  // Count every source file, not just the ones a test happens to load.
  collectCoverageFrom: ['src/**/*.{ts,tsx}'],
  // The first render in a file lazily loads and transforms much of React Native. On a
  // cold CI runner, running alongside the other packages' tests, that alone can pass
  // Jest's 5 s default, so allow more time per test.
  testTimeout: 20000,
  setupFilesAfterEnv: ['<rootDir>/test/setup.ts'],
  moduleNameMapper: {
    '^@meal-planner/core$': '<rootDir>/../../packages/core/src',
  },
  // pnpm nests packages under node_modules/.pnpm, so allow transforming them there too.
  transformIgnorePatterns: [
    'node_modules/(?!(\\.pnpm|(jest-)?react-native|@react-native(-community)?|expo(nent)?|@expo(nent)?/.*|@expo-google-fonts/.*|react-navigation|@react-navigation/.*|react-native-svg))',
  ],
};
