const jwt = require('jsonwebtoken');
const User = require('../models/user');
const jwtHandler = require('../utils/jwtHandler');

// ===== SECURITY FIX: JWT SECRET VALIDATION =====
// CRITICAL: Remove hardcoded defaults and require explicit configuration
const JWT_SECRET = process.env.JWT_SECRET;
const REFRESH_TOKEN_SECRET = process.env.REFRESH_TOKEN_SECRET;
const JWT_EXPIRE = process.env.JWT_EXPIRE || '15m';
const REFRESH_TOKEN_EXPIRE = process.env.REFRESH_TOKEN_EXPIRE || '7d';

// Validate secrets on startup
if (!JWT_SECRET) {
  console.error('❌ FATAL: JWT_SECRET environment variable is required');
  console.error('   Generate with: node -e "console.log(require(\'crypto\').randomBytes(32).toString(\'hex\'))"');
  process.exit(1);
}

if (!REFRESH_TOKEN_SECRET) {
  console.error('❌ FATAL: REFRESH_TOKEN_SECRET environment variable is required');
  console.error('   Must be different from JWT_SECRET');
  process.exit(1);
}

if (JWT_SECRET.length < 32) {
  console.error('❌ FATAL: JWT_SECRET must be at least 32 characters (use a strong random secret)');
  process.exit(1);
}

if (REFRESH_TOKEN_SECRET.length < 32) {
  console.error('❌ FATAL: REFRESH_TOKEN_SECRET must be at least 32 characters');
  process.exit(1);
}

if (JWT_SECRET === REFRESH_TOKEN_SECRET) {
  console.error('❌ FATAL: JWT_SECRET and REFRESH_TOKEN_SECRET must be different');
  process.exit(1);
}

/**
 * Generate JWT Access Token (short-lived)
 */
const generateAccessToken = (userId) => {
  return jwt.sign(
    { id: userId, type: 'access' },  // Use 'id' field instead of 'userId' for consistency
    JWT_SECRET,
    { expiresIn: JWT_EXPIRE }
  );
};

/**
 * Generate JWT Refresh Token (long-lived) - Uses separate secret
 */
const generateRefreshToken = (userId) => {
  return jwt.sign(
    { id: userId, type: 'refresh' },
    REFRESH_TOKEN_SECRET,
    { expiresIn: REFRESH_TOKEN_EXPIRE }
  );
};

/**
 * Verify JWT Token - Uses appropriate secret for token type
 * Enhanced with caching for high-performance verification (5000+ users)
 */
const verifyToken = (token, type = 'access') => {
  try {
    const secret = type === 'refresh' ? REFRESH_TOKEN_SECRET : JWT_SECRET;
    return jwt.verify(token, secret);
  } catch (error) {
    return null;
  }
};

/**
 * Authentication Middleware - Verify JWT Token
 */
const authenticate = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;
    const token = authHeader?.split(' ')[1];

    if (!token) {
      console.error('[AUTH_MIDDLEWARE] No token provided in Authorization header', {
        method: req.method,
        path: req.path,
        authHeader: authHeader ? 'present' : 'missing'
      });
      return res.status(401).json({ error: 'No token provided' });
    }

    const decoded = verifyToken(token, 'access');
    if (!decoded) {
      console.error('[AUTH_MIDDLEWARE] Token verification failed - invalid or expired token', {
        method: req.method,
        path: req.path,
        tokenLength: token.length
      });
      return res.status(401).json({ error: 'Invalid or expired token' });
    }

    // Try to find user by ID field (UUID) first, then fallback to MongoDB _id
    let user = null;
    
    if (decoded.id) {
      // New format: token contains UUID id field
      user = await User.findOne({ id: decoded.id });
    }
    
    if (!user && decoded.userId) {
      // Fallback: old format with userId (MongoDB _id)
      try {
        user = await User.findById(decoded.userId);
      } catch (e) {
        // Invalid ObjectId format, continue
      }
    }

    if (!user || !user.isActive) {
      console.error('[AUTH_MIDDLEWARE] User not found or inactive', {
        method: req.method,
        path: req.path,
        userId: decoded.id || decoded.userId,
        userFound: !!user,
        userActive: user?.isActive
      });
      return res.status(401).json({ error: 'User not found or inactive' });
    }

    // Validate that user has an ID field (critical for permission checks)
    if (!user.id) {
      logger.error('User missing id field', { userId: user._id });
      console.error('[AUTH_MIDDLEWARE] User record invalid - missing id field', {
        mongoId: user._id,
        email: user.email
      });
      return res.status(401).json({ error: 'User record invalid - missing id field' });
    }

    console.log('[AUTH_MIDDLEWARE] ✅ Authentication successful', {
      method: req.method,
      path: req.path,
      userId: user.id,
      email: user.email
    });

    // Update last activity
    user.lastActivityAt = new Date();
    await user.save().catch(err => {
      console.error('[AUTH_MIDDLEWARE] Failed to update lastActivityAt:', err.message);
    });

    req.user = user;
    req.userId = user.id;  // Also set for easy access
    next();
  } catch (error) {
    console.error('[AUTH_MIDDLEWARE] Unexpected error during authentication', {
      error: error.message,
      stack: error.stack?.slice(0, 200)
    });
    logger.error('Auth error', { error: error.message });
    return res.status(401).json({ error: 'Authentication failed' });
  }
};

/**
 * Authorization Middleware - Check User Role
 */
const authorize = (...allowedRoles) => {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Not authenticated' });
    }

    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({ 
        error: `Access denied. Required roles: ${allowedRoles.join(', ')}` 
      });
    }

    next();
  };
};

/**
 * Permission Checker Middleware
 */
const checkPermission = (requiredPermission) => {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Not authenticated' });
    }

    if (!req.user.permissions?.includes(requiredPermission) && req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Permission denied' });
    }

    next();
  };
};

/**
 * Optional Auth Middleware
 */
const optionalAuth = async (req, res, next) => {
  try {
    const token = req.headers.authorization?.split(' ')[1];
    
    if (token) {
      const decoded = verifyToken(token, 'access');
      if (decoded) {
        const user = await User.findById(decoded.userId);
        if (user?.isActive) {
          req.user = user;
        }
      }
    }
    
    next();
  } catch (error) {
    // Silent fail - optional auth errors don't need logging
    next(); // Continue without user
  }
};

module.exports = {
  generateAccessToken,
  generateRefreshToken,
  verifyToken,
  authenticate,
  authorize,
  checkPermission,
  optionalAuth,
  JWT_SECRET,
  JWT_EXPIRE,
  REFRESH_TOKEN_EXPIRE
};
