const morgan = require('morgan');

/**
 * Morgan logging configuration for production
 */
const morganMiddleware = morgan((tokens, req, res) => {
  const timestamp = new Date().toISOString();
  const method = tokens.method(req, res);
  const url = tokens.url(req, res);
  const status = tokens.status(req, res);
  const responseTime = tokens['response-time'](req, res);
  const userId = req.user?.id || 'anonymous';
  const ipAddress = req.ip;

  // Log failed authentications
  if (status >= 400) {
    console.error(`[${timestamp}] ${method} ${url} | Status: ${status} | User: ${userId} | IP: ${ipAddress} | Time: ${responseTime}ms`);
  } else {
    console.log(`[${timestamp}] ${method} ${url} | Status: ${status} | User: ${userId} | Time: ${responseTime}ms`);
  }

  return '';
});

/**
 * Custom logging for security events
 */
const securityLogger = {
  logFailedLogin: (email, ipAddress, reason) => {
    console.warn(`[SECURITY] Failed login attempt | Email: ${email} | IP: ${ipAddress} | Reason: ${reason} | Time: ${new Date().toISOString()}`);
  },

  logAccountLockout: (userId, email, attempts) => {
    console.warn(`[SECURITY] Account locked | User: ${userId} | Email: ${email} | Failed attempts: ${attempts} | Time: ${new Date().toISOString()}`);
  },

  logUnauthorizedAccess: (userId, route, ipAddress) => {
    console.warn(`[SECURITY] Unauthorized access attempt | User: ${userId} | Route: ${route} | IP: ${ipAddress} | Time: ${new Date().toISOString()}`);
  },

  logSuspiciousActivity: (userId, activity, details) => {
    console.warn(`[SECURITY] Suspicious activity | User: ${userId} | Activity: ${activity} | Details: ${JSON.stringify(details)} | Time: ${new Date().toISOString()}`);
  },

  logRateLimitViolation: (ipAddress, endpoint, attempts) => {
    console.warn(`[SECURITY] Rate limit exceeded | IP: ${ipAddress} | Endpoint: ${endpoint} | Attempts: ${attempts} | Time: ${new Date().toISOString()}`);
  }
};

module.exports = {
  morganMiddleware,
  securityLogger
};
