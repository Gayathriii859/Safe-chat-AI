/**
 * =====================================================================
 * PRODUCTION CONFIGURATION MODULE
 * =====================================================================
 * 
 * This module provides environment validation and configuration for production
 * deployment. It ensures all required variables are set and validates their values.
 */

const { validateRequiredEnvVars } = require('./envConfig');
const logger = require('./logger');

// Define required environment variables for production
const REQUIRED_VARS = {
  production: [
    'NODE_ENV',
    'PORT',
    'MONGODB_URI',
    'JWT_SECRET',
    'FRONTEND_URL',
    'CORS_ORIGIN'
  ],
  development: ['MONGODB_URI', 'JWT_SECRET'],
};

/**
 * Validate production environment
 * @throws {Error} If required variables are missing
 */
function validateProductionEnv() {
  const nodeEnv = process.env.NODE_ENV || 'development';
  const requiredVars = REQUIRED_VARS[nodeEnv] || REQUIRED_VARS.development;

  const missing = validateRequiredEnvVars(requiredVars);
  if (missing.length > 0) {
    const errorMsg = `Missing required environment variables for ${nodeEnv} mode: ${missing.join(', ')}`;
    logger.error(errorMsg);
    throw new Error(errorMsg);
  }

  logger.info('[Config] Environment validation passed', {
    mode: nodeEnv,
    requiredVars: requiredVars.length
  });
}

/**
 * Get database connection options
 */
function getMongoOptions() {
  return {
    maxPoolSize: parseInt(process.env.MONGODB_MAX_POOL_SIZE || '50'),
    minPoolSize: parseInt(process.env.MONGODB_MIN_POOL_SIZE || '10'),
    serverSelectionTimeoutMS: parseInt(process.env.MONGODB_TIMEOUT || '30000'),
    socketTimeoutMS: parseInt(process.env.MONGODB_TIMEOUT || '30000'),
    retryWrites: true,
    retryReads: true,
    w: 'majority',
    journal: true,
    // Connection monitoring
    monitorCommands: process.env.NODE_ENV === 'development',
  };
}

/**
 * Get CORS configuration
 */
function getCorsConfig() {
  const origins = (process.env.CORS_ORIGIN || 'http://localhost:5173').split(',').map(o => o.trim());
  
  return {
    origin: origins,
    credentials: process.env.CORS_CREDENTIALS === 'true',
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With'],
    maxAge: 86400, // 24 hours
    optionsSuccessStatus: 200
  };
}

/**
 * Get security headers configuration
 */
function getSecurityConfig() {
  return {
    enableCSP: process.env.HELMET_CSP === 'true',
    enableHSTS: process.env.NODE_ENV === 'production',
    hstsMaxAge: parseInt(process.env.HELMET_HSTS_MAX_AGE || '31536000'), // 1 year
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'", "'unsafe-inline'"], // Adjust as needed
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", 'data:', 'https:'],
        connectSrc: ["'self'", process.env.FRONTEND_URL || 'http://localhost:5173']
      }
    }
  };
}

/**
 * Get rate limiting configuration
 */
function getRateLimitConfig() {
  return {
    windowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS || '900000'), // 15 minutes
    max: parseInt(process.env.RATE_LIMIT_MAX_REQUESTS || '100'), // requests per windowMs
    standardHeaders: true, // Return rate limit info in `RateLimit-*` headers
    legacyHeaders: false, // Disable `X-RateLimit-*` headers
    skip: (req) => {
      // Skip rate limiting for health checks
      return req.path === '/health';
    }
  };
}

/**
 * Get session configuration
 */
function getSessionConfig() {
  return {
    secret: process.env.SESSION_SECRET || 'your-session-secret',
    resave: false,
    saveUninitialized: false,
    cookie: {
      secure: process.env.NODE_ENV === 'production', // HTTPS only in production
      httpOnly: true,
      maxAge: parseInt(process.env.SESSION_TIMEOUT || '3600000'), // 1 hour
      sameSite: 'strict'
    }
  };
}

/**
 * Get file upload configuration
 */
function getUploadConfig() {
  return {
    maxFileSize: parseInt(process.env.MAX_FILE_SIZE_MB || '10') * 1024 * 1024,
    uploadDir: process.env.UPLOAD_DIR || './uploads',
    allowedMimeTypes: [
      'image/jpeg',
      'image/png',
      'image/gif',
      'image/webp',
      'audio/webm',
      'audio/mpeg',
      'audio/wav',
      'application/pdf',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'text/plain'
    ]
  };
}

/**
 * Get logging configuration
 */
function getLoggingConfig() {
  return {
    level: process.env.LOG_LEVEL || 'info',
    format: process.env.LOG_FORMAT || 'json',
    errorLogFile: './logs/error.log',
    combinedLogFile: './logs/combined.log',
    maxSize: '20m',
    maxFiles: '14d'
  };
}

module.exports = {
  validateProductionEnv,
  getMongoOptions,
  getCorsConfig,
  getSecurityConfig,
  getRateLimitConfig,
  getSessionConfig,
  getUploadConfig,
  getLoggingConfig
};
