/**
 * Jest Configuration for Safe Chat Backend
 * 
 * Testing setup for:
 * - Unit tests (utils, helpers)
 * - Integration tests (multiple modules together)
 * - API endpoint tests (HTTP routes)
 * - Socket.IO tests (real-time events)
 */

module.exports = {
  testEnvironment: 'node',
  collectCoverageFrom: [
    'middleware/**/*.js',
    'utils/**/*.js',
    'routes/**/*.js',
    'models/**/*.js',
    'services/**/*.js',
    '!**/*.test.js',
    '!**/node_modules/**'
  ],
  coveragePathIgnorePatterns: [
    '/node_modules/',
    '/tests/'
  ],
  testPathIgnorePatterns: [
    '/node_modules/'
  ],
  testMatch: [
    '**/tests/**/*.test.js'
  ],
  moduleNameMapper: {
    '^@/(.*)$': '<rootDir>/$1'
  },
  transform: {
    '^.+\\.jsx?$': 'babel-jest'
  },
  transformIgnorePatterns: [
    'node_modules/(?!(uuid|jose)/)'
  ],
  testTimeout: 10000,
  verbose: true,
  bail: false,
  detectOpenHandles: false,
  forceExit: true,
  clearMocks: true,
  resetMocks: true,
  restoreMocks: true,
  globals: {
    NODE_ENV: 'test'
  },
  setupFilesAfterEnv: ['<rootDir>/tests/setup.js'],
  coverageThreshold: {
    global: {
      branches: 60,
      functions: 60,
      lines: 60,
      statements: 60
    }
  }
};
