export default {
  testEnvironment: 'node',
  testMatch: ['**/src/__tests__/**/*.test.js'],
  transform: {},
  collectCoverageFrom: ['src/**/*.js', '!src/index.js', '!src/__tests__/**'],
  testTimeout: 15000,
};
