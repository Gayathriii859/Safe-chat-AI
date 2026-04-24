/**
 * ===================================================================
 * SECURITY MIDDLEWARE CONFIGURATION
 * ===================================================================
 * 
 * Centralized security configuration for Express.js backend
 * Includes: Helmet, CORS, Rate Limiting, Sanitization, Compression
 */

const helmet = require('helmet');
const cors = require('cors');
const mongoSanitize = require('express-mongo-sanitize');
const compression = require('compression');
const hpp = require('hpp');
const expressSlowDown = require('express-slow-down');
const toobusyJs = require('toobusy-js');
const morgan = require('morgan');

/**
 * ===================================================================
 * 1. HELMET SECURITY HEADERS
 * ===================================================================
 * Sets comprehensive HTTP security headers
 */
const helmetConfig = helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      scriptSrc: ["'self'", "'unsafe-inline'"],
      imgSrc: ["'self'", 'data:', 'https:'],
      connectSrc: ["'self'"],
      fontSrc: ["'self'"],
      objectSrc: ["'none'"],
      mediaSrc: ["'self'"],
      frameSrc: ["'none'"]
    }
  },
  hsts: {
    maxAge: 31536000, // 1 year in seconds
    includeSubDomains: true,
    preload: true
  },
  frameguard: {
    action: 'deny'
  },
  referrerPolicy: {
    policy: 'strict-origin-when-cross-origin'
  },
  noSniff: true,
  xssFilter: true,
  dnsPrefetchControl: {
    allow: false
  },
  permittedCrossDomainPolicies: false,
  expectCt: {
    maxAge: 86400,
    enforce: true
  }
});

/**
 * ===================================================================
 * 2. CORS CONFIGURATION
 * ===================================================================
 * Cross-Origin Resource Sharing with whitelist
 */
const corsConfig = cors({
  origin: function (origin, callback) {
    // Allowed origins
    const allowedOrigins = [
      process.env.FRONTEND_URL || 'http://localhost:5173',
      'http://localhost:3000',
      'http://localhost:5173',
      'https://safechat.com',
      'https://www.safechat.com'
    ];

    // Allow requests with no origin (like mobile apps or curl requests)
    if (!origin || allowedOrigins.includes(origin)) {
      callback(null, true);
    } else {
      callback(new Error('Not allowed by CORS'));
    }
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With'],
  maxAge: 86400, // 24 hours
  optionsSuccessStatus: 200
});

/**
 * ===================================================================
 * 3. RATE LIMITING
 * ===================================================================
 * Slow down requests with exponential backoff
 */
const speedLimiter = expressSlowDown({
  windowMs: 15 * 60 * 1000, // 15 minutes
  delayAfter: 100, // Start delaying after 100 requests
  delayMs: (hits) => hits * 100, // Add 100ms per request over limit
  skipSuccessfulRequests: false,
  skipFailedRequests: false,
  keyGenerator: (req) => {
    return req.user?.id || req.ip; // Rate limit per user or IP
  }
});

/**
 * ===================================================================
 * 4. MONGODB SANITIZATION
 * ===================================================================
 * Prevent NoSQL injection attacks
 */
const mongoSanitizeConfig = mongoSanitize({
  replaceWith: '_',
  onSanitize: ({ req, key }) => {
    console.warn(`Potential NoSQL injection attempt on key: ${key}`);
  }
});

/**
 * ===================================================================
 * 5. HTTP PARAMETER POLLUTION PREVENTION
 * ===================================================================
 * Prevent HPP attacks
 */
const hppConfig = hpp({
  whitelist: [
    'sort',
    'fields',
    'filter',
    'page',
    'limit',
    'offset'
  ]
});

/**
 * ===================================================================
 * 6. COMPRESSION
 * ===================================================================
 * GZIP compression for response bodies
 */
const compressionConfig = compression({
  level: 6, // Compression level (0-9)
  threshold: 1024, // Only compress responses larger than 1KB
  filter: (req, res) => {
    if (req.headers['x-no-compression']) {
      return false;
    }
    return compression.filter(req, res);
  }
});

/**
 * ===================================================================
 * 7. MORGAN LOGGING
 * ===================================================================
 * HTTP request logging
 */
const morganConfig = morgan((tokens, req, res) => {
  // Custom morgan format with security considerations
  return [
    tokens.method(req, res),
    tokens.url(req, res),
    tokens.status(req, res),
    tokens['response-time'](req, res), 'ms',
    tokens.res(req, res, 'content-length'), 'bytes'
  ].join(' ');
});

/**
 * ===================================================================
 * 8. SERVER OVERLOAD PROTECTION
 * ===================================================================
 * Monitor server load and reject requests if overloaded
 */
const overloadProtection = (req, res, next) => {
  if (toobusyJs()) {
    res.status(503).json({
      error: 'Server is too busy. Please try again later.',
      retryAfter: 60
    });
  } else {
    next();
  }
};

/**
 * ===================================================================
 * SECURITY MIDDLEWARE EXPORT
 * ===================================================================
 */
const securityMiddleware = {
  // Individual middleware exports
  helmet: helmetConfig,
  cors: corsConfig,
  mongoSanitize: mongoSanitizeConfig,
  compression: compressionConfig,
  hpp: hppConfig,
  speedLimiter,
  morganConfig,
  overloadProtection,

  // Batch apply all middleware
  applyAll: (app) => {
    // 1. Server overload protection (first)
    app.use(overloadProtection);

    // 2. Helmet security headers
    app.use(helmetConfig);

    // 3. CORS
    app.use(corsConfig);

    // 4. Morgan logging
    app.use(morganConfig);

    // 5. Body parsing (built-in Express)
    app.use(require('express').json({ limit: '10mb' }));
    app.use(require('express').urlencoded({ limit: '10mb', extended: true }));

    // 6. Compression
    app.use(compressionConfig);

    // 7. MongoDB Sanitization (before routes)
    app.use(mongoSanitizeConfig);

    // 8. HTTP Parameter Pollution prevention
    app.use(hppConfig);

    // 9. Speed limiter (request rate limiting with slowdown)
    app.use(speedLimiter);
  },

  // Configuration documentation
  documentation: () => {
    return {
      helmet: {
        description: 'Sets 15+ HTTP security headers',
        headers: [
          'Content-Security-Policy',
          'X-Content-Type-Options: nosniff',
          'X-Frame-Options: DENY',
          'X-XSS-Protection: 1; mode=block',
          'Strict-Transport-Security',
          'Referrer-Policy',
          'Permissions-Policy',
          'Expect-CT'
        ]
      },
      cors: {
        description: 'Prevents unauthorized cross-origin requests',
        config: {
          allowedOrigins: 'See corsConfig.origin whitelist',
          credentials: true,
          methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS']
        }
      },
      mongoSanitize: {
        description: 'Prevents NoSQL injection attacks',
        method: 'Replaces prohibited characters with underscore'
      },
      hpp: {
        description: 'Prevents HTTP Parameter Pollution attacks',
        whitelistedParams: ['sort', 'fields', 'filter', 'page', 'limit', 'offset']
      },
      compression: {
        description: 'Compresses responses for faster transfer',
        minSize: '1KB',
        level: '6 (balanced)'
      },
      speedLimiter: {
        description: 'Rate limiting with exponential backoff',
        window: '15 minutes',
        delayAfter: '100 requests',
        backoff: '100ms per request over limit'
      },
      morgan: {
        description: 'HTTP request logging',
        format: 'METHOD URL STATUS RESPONSE_TIME BYTES'
      },
      overloadProtection: {
        description: 'Server load monitoring',
        action: 'Returns 503 if server is overloaded'
      }
    };
  }
};

module.exports = securityMiddleware;
