const morgan = require('morgan');
const logger = require('../utils/logger');

/**
 * Morgan logging configuration for production
 */
const morganMiddleware = morgan((tokens, req, res) => {
  const method = tokens.method(req, res);
  const url = tokens.url(req, res);
  const status = tokens.status(req, res);
  const responseTime = tokens['response-time'](req, res);
  const userId = req.user?.id || 'anonymous';
  const ipAddress = req.ip;

  // Log failed authentications
  if (status >= 400) {
    logger.warn('HTTP error response', {
      method,
      url,
      status,
      userId,
      ipAddress,
      responseTime: `${responseTime}ms`
    });
  } else {
    logger.info('HTTP request', {
      method,
      url,
      status,
      userId,
      responseTime: `${responseTime}ms`
    });
  }

  return '';
});

/**
 * Custom logging for security events
 */
const securityLogger = {
  logAction: (message, ipAddress) => {
    logger.security('Action', { message, ipAddress });
  },

  logFailedLogin: (email, ipAddress, reason) => {
    logger.security('Failed login attempt', { email, ipAddress, reason });
  },

  logAccountLockout: (userId, email, attempts) => {
    logger.security('Account locked', { userId, email, attempts });
  },

  logUnauthorizedAccess: (userId, route, ipAddress) => {
    logger.security('Unauthorized access attempt', { userId, route, ipAddress });
  },

  logSuspiciousActivity: (userId, activity, details) => {
    logger.security('Suspicious activity', { userId, activity, details });
  },

  logRateLimitViolation: (ipAddress, endpoint, attempts) => {
    logger.security('Rate limit exceeded', { ipAddress, endpoint, attempts });
  }
};

module.exports = {
  morganMiddleware,
  securityLogger
};
