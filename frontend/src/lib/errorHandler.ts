/**
 * Frontend Error Handler
 * Centralized error logging and handling for production
 */

type LogLevel = 'debug' | 'info' | 'warn' | 'error';

interface LogEntry {
  level: LogLevel;
  timestamp: string;
  message: string;
  context?: Record<string, any>;
  userAgent?: string;
}

class ErrorHandler {
  private isDevelopment = import.meta.env.MODE === 'development';
  private logs: LogEntry[] = [];
  private maxLogs = 100;

  private log(level: LogLevel, message: string, context?: Record<string, any>) {
    const entry: LogEntry = {
      level,
      timestamp: new Date().toISOString(),
      message,
      context,
      userAgent: navigator.userAgent
    };

    this.logs.push(entry);
    if (this.logs.length > this.maxLogs) {
      this.logs.shift();
    }

    // In development, always log to console
    if (this.isDevelopment) {
      const style = `color: ${this.getColor(level)}; font-weight: bold;`;
      console.log(`%c[${level.toUpperCase()}]`, style, message, context || '');
    }

    // Send errors to server for monitoring
    if (level === 'error') {
      this.sendToServer(entry).catch(() => {});
    }
  }

  private getColor(level: LogLevel): string {
    const colors: Record<LogLevel, string> = {
      debug: '#888888',
      info: '#0066cc',
      warn: '#ff8800',
      error: '#cc0000'
    };
    return colors[level];
  }

  private sendToServer(entry: LogEntry): Promise<void> {
    // Optional: Send errors to backend for monitoring
    return Promise.resolve();
  }

  debug(message: string, context?: Record<string, any>) {
    this.log('debug', message, context);
  }

  info(message: string, context?: Record<string, any>) {
    this.log('info', message, context);
  }

  warn(message: string, context?: Record<string, any>) {
    this.log('warn', message, context);
  }

  error(message: string, context?: Record<string, any>) {
    this.log('error', message, context);
  }

  getLogs(): LogEntry[] {
    return [...this.logs];
  }

  clearLogs() {
    this.logs = [];
  }
}

export const errorHandler = new ErrorHandler();
