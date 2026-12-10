/** @type {import('jest').Config} */
module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  roots: ['<rootDir>/test'],
  // Use the core package's TypeScript source directly so tests don't need a build step.
  moduleNameMapper: { '^@meal-planner/core$': '<rootDir>/../../packages/core/src' },
};
