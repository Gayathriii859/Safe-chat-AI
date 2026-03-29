/**
 * Centralized logging service for production and development
 * Provides consistent logging across the application
 */

const fs = require('fs');
const path = require('path');

// Log levels
const LOG_LEVELS = {
  ERROR: 0,
  WARN: 1,
  INFO: 2,
  DEBUG: 3,
};

// Default log level based on environment
const DEFAULT_LOG_LEVEL = process.env.NODE_ENV === 'production' ? LOG_LEVELS.INFO : LOG_LEVELS.DEBUG;
const CURRENT_LOG_LEVEL = LOG_LEVELS[process.env.LOG_LEVEL] || DEFAULT_LOG_LEVEL;

// Log directory
const LOG_DIR = process.env.LOG_DIR || path.join(__dirname, '../../logs');

// Ensure log directory exists
if (!fs.existsSync(LOG_DIR)) {
  fs.mkdirSync(LOG_DIR, { recursive: true });
}

/**
 * Format log message with timestamp
 */
function formatLogMessage(level, message, metadata = {}) {
  const timestamp = new Date().toISOString();
  const metaStr = Object.keys(metadata).length > 0 ? ` | ${JSON.stringify(metadata)}` : '';
  return `[${timestamp}] [${level}] ${message}${metaStr}`;
}

/**
 * Write to log file
 */
function writeToFile(level, message) {
  try {
    const logFile = path.join(LOG_DIR, `${level.toLowerCase()}.log`);
    fs.appendFileSync(logFile, message + '\n', { encoding: 'utf8' });
  } catch (err) {
    // Silently fail if unable to write log file
    if (process.env.DEBUG_LOGGER) {
      console.error('Logger: Failed to write log file', err.message);
    }
  }
}

/**
 * Centralized logger object
 */
const logger = {
  error: (message, metadata) => {
    if (CURRENT_LOG_LEVEL >= LOG_LEVELS.ERROR) {
      const formatted = formatLogMessage('ERROR', message, metadata);
      console.error(formatted);
      writeToFile('error', formatted);
    }
  },

  warn: (message, metadata) => {
    if (CURRENT_LOG_LEVEL >= LOG_LEVELS.WARN) {
      const formatted = formatLogMessage('WARN', message, metadata);
      console.warn(formatted);
      writeToFile('warn', formatted);
    }
  },

  info: (message, metadata) => {
    if (CURRENT_LOG_LEVEL >= LOG_LEVELS.INFO) {
      const formatted = formatLogMessage('INFO', message, metadata);
      console.log(formatted);
      writeToFile('info', formatted);
    }
  },

  debug: (message, metadata) => {
    if (CURRENT_LOG_LEVEL >= LOG_LEVELS.DEBUG) {
      const formatted = formatLogMessage('DEBUG', message, metadata);
      console.log(formatted);
      if (process.env.DEBUG_LOG_FILE === 'true') {
        writeToFile('debug', formatted);
      }
    }
  },

  /**
   * Log security-related events
   */
  security: (event, metadata = {}) => {
    logger.warn(`[SECURITY] ${event}`, metadata);
  },

  /**
   * Log database operations (debug only)
   */
  db: (operation, metadata = {}) => {
    logger.debug(`[DB] ${operation}`, metadata);
  },

  /**
   * Log socket events (debug only)
   */
  socket: (event, metadata = {}) => {
    logger.debug(`[SOCKET] ${event}`, metadata);
  },
};

module.exports = logger;
