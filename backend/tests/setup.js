/**
 * Jest Test Setup File
 * 
 * Runs before all tests to set up:
 * - Environment variables
 * - Global mocks
 * - Database connections
 * - Test utilities
 */

// Set test environment
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-jwt-secret-key-should-be-changed';
process.env.REFRESH_TOKEN_SECRET = 'test-refresh-secret-key-should-be-changed';
process.env.MONGODB_URI = 'mongodb://localhost:27017/safe-chat-test';

// Suppress console errors during tests (optional)
const originalError = console.error;
beforeAll(() => {
  console.error = (...args) => {
    if (
      typeof args[0] === 'string' &&
      (args[0].includes('DeprecationWarning') ||
        args[0].includes('ExperimentalWarning'))
    ) {
      return;
    }
    originalError.call(console, ...args);
  };
});

afterAll(() => {
  console.error = originalError;
});

// Global test utilities
global.generateTestId = () => {
  const { randomUUID } = require('crypto');
  return randomUUID();
};

global.generateTestEmail = () => {
  return `test-${Date.now()}@example.com`;
};

global.sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));
