/**
 * Frontend Logger Utility
 * Provides consistent logging across the React application
 * Automatically suppresses logs in production
 */

const isDevelopment = (import.meta.env.DEV as boolean) === true;
const enableConsoleLogs = (import.meta.env.VITE_ENABLE_CONSOLE_LOGS as string) === 'true';

// Only log in development or if explicitly enabled
const shouldLog = isDevelopment || enableConsoleLogs;

const logger = {
  /**
   * Log info level message
   */
  info: (message: string, data?: any) => {
    if (shouldLog) {
      console.log(`[INFO] ${message}`, data !== undefined ? data : '');
    }
  },

  /**
   * Log debug level message
   */
  debug: (message: string, data?: any) => {
    if (shouldLog && isDevelopment) {
      console.debug(`[DEBUG] ${message}`, data !== undefined ? data : '');
    }
  },

  /**
   * Log warning message
   */
  warn: (message: string, data?: any) => {
    if (shouldLog) {
      console.warn(`[WARN] ${message}`, data !== undefined ? data : '');
    }
  },

  /**
   * Log error message
   */
  error: (message: string, error?: Error | any) => {
    if (shouldLog) {
      console.error(`[ERROR] ${message}`, error !== undefined ? error : '');
    }
  },

  /**
   * Log WebRTC-related events
   */
  webrtc: (event: string, data?: any) => {
    if (shouldLog && isDevelopment) {
      console.log(`[WebRTC] ${event}`, data !== undefined ? data : '');
    }
  },

  /**
   * Log authentication events
   */
  auth: (event: string, data?: any) => {
    if (shouldLog && isDevelopment) {
      console.debug(`[Auth] ${event}`, data !== undefined ? data : '');
    }
  },

  /**
   * Log API calls
   */
  api: (method: string, endpoint: string, status?: number) => {
    if (shouldLog && isDevelopment) {
      const statusStr = status ? ` (${status})` : '';
      console.log(`[API] ${method} ${endpoint}${statusStr}`);
    }
  },
};

export default logger;
