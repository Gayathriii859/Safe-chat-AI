// ===== AUDIT LOGGING UTILITY =====
// Track sensitive operations for security compliance

const fs = require('fs');
const path = require('path');

class AuditLogger {
  constructor() {
    this.logsDir = path.join(__dirname, '../logs');
    this.ensureLogsDir();
  }

  ensureLogsDir() {
    if (!fs.existsSync(this.logsDir)) {
      fs.mkdirSync(this.logsDir, { recursive: true });
    }
  }

  /**
   * Log an audit event
   * @param {string} action - Action type (e.g., USER_LOGIN, MESSAGE_SENT, UNAUTHORIZED_ACCESS)
   * @param {string} userId - User performing the action
   * @param {object} details - Additional context
   */
  log(action, userId, details = {}) {
    try {
      const entry = {
        timestamp: new Date().toISOString(),
        action,
        userId: userId || 'anonymous',
        details
      };

      const today = new Date().toISOString().split('T')[0];
      const logFile = path.join(this.logsDir, `audit-${today}.log`);

      // Append to daily audit log
      fs.appendFileSync(logFile, JSON.stringify(entry) + '\n');

      // Log critical events to console
      if (this.isCritical(action)) {
        console.warn(`[AUDIT] ${action}:`, entry);
      }
    } catch (err) {
      console.error('Audit logging error:', err.message);
    }
  }

  /**
   * Determine if an action is critical and should be logged to console
   */
  isCritical(action) {
    const criticalActions = [
      'UNAUTHORIZED_ACCESS',
      'FAILED_AUTH',
      'PERMISSION_DENIED',
      'ACCOUNT_LOCKED',
      'ADMIN_ACTION',
      'DATA_EXPORT',
      'MASS_DELETE'
    ];
    return criticalActions.includes(action);
  }

  /**
   * Log authentication events
   */
  logAuth(userId, success, details = {}) {
    this.log(success ? 'USER_LOGIN' : 'FAILED_AUTH', userId, {
      ...details,
      timestamp: new Date().toISOString()
    });
  }

  /**
   * Log authorization failures
   */
  logAuthorizationFailure(userId, resource, action, details = {}) {
    this.log('PERMISSION_DENIED', userId, {
      resource,
      action,
      ...details
    });
  }

  /**
   * Log message operations
   */
  logMessageOperation(userId, operation, messageId, conversationId, details = {}) {
    this.log(`MESSAGE_${operation}`, userId, {
      messageId,
      conversationId,
      ...details
    });
  }

  /**
   * Log group operations
   */
  logGroupOperation(userId, operation, groupId, details = {}) {
    this.log(`GROUP_${operation}`, userId, {
      groupId,
      ...details
    });
  }

  /**
   * Log data access for sensitive operations
   */
  logDataAccess(userId, resource, details = {}) {
    this.log('DATA_ACCESS', userId, {
      resource,
      ...details
    });
  }

  /**
   * Query audit logs
   * @param {object} options - Query options { action, userId, fromDate, toDate, limit }
   */
  query(options = {}) {
    try {
      const { action, userId, fromDate, toDate, limit = 100 } = options;
      const entries = [];

      // Find all audit log files in range
      const files = fs.readdirSync(this.logsDir).filter(f => f.startsWith('audit-'));
      
      for (const file of files) {
        const content = fs.readFileSync(path.join(this.logsDir, file), 'utf8');
        const lines = content.trim().split('\n');

        for (const line of lines) {
          if (!line) continue;
          try {
            const entry = JSON.parse(line);

            // Apply filters
            if (action && entry.action !== action) continue;
            if (userId && entry.userId !== userId) continue;

            const entryTime = new Date(entry.timestamp);
            if (fromDate && entryTime < new Date(fromDate)) continue;
            if (toDate && entryTime > new Date(toDate)) continue;

            entries.push(entry);
          } catch (e) {
            // Skip malformed lines
          }
        }
      }

      return entries.slice(-limit);
    } catch (err) {
      console.error('Error querying audit logs:', err.message);
      return [];
    }
  }
}

module.exports = new AuditLogger();
