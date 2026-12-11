/** @type {import('jest').Config} */
module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  roots: ['<rootDir>/test'],
  // Count every source file, not just the ones a test happens to load.
  collectCoverageFrom: ['src/**/*.ts'],
};
