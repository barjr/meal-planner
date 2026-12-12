import nextJest from 'next/jest.js';

/** next/jest compiles TS/JSX with SWC and stubs CSS, images and next/font. */
const createJestConfig = nextJest({ dir: import.meta.dirname });

export default createJestConfig({
  testEnvironment: 'jsdom',
  setupFilesAfterEnv: ['<rootDir>/test/setup.ts'],
  moduleNameMapper: { '^@/(.*)$': '<rootDir>/src/$1' },
  testMatch: ['<rootDir>/test/**/*.test.ts?(x)'],
});
