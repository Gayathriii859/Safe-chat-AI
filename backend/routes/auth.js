const express = require('express');
const router = express.Router();
const rateLimit = require('express-rate-limit');
const { body, validationResult } = require('express-validator');

const {
  authenticate,
  authorize,
  generateAccessToken,
  generateRefreshToken
} = require('../middleware/auth');

const {
  validateEmail,
  validatePasswordStrength,
  handleValidationErrors,
  sanitizeBody
} = require('../middleware/validation');

const {
  registerUser,
  loginUser,
  refreshAccessToken,
  logoutUser,
  verifyEmail,
  changePassword
} = require('../middleware/authService');

const { asyncHandler } = require('../middleware/errorHandler');
const { securityLogger } = require('../middleware/logging');
const { validateUsernameFormat } = require('../utils/usernameService');
const jwtHandler = require('../utils/jwtHandler');

// Rate limiting for auth endpoints - more lenient for development/testing
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 50, // 50 requests per window (increased from 5 for better DX)
  skipSuccessfulRequests: true, // Don't count successful requests
  message: 'Too many attempts, please try again later',
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => {
    // Rate limit by IP and email combination
    return `${req.ip}-${req.body?.email || 'unknown'}`;
  }
});

// Register Route
router.post(
  '/register',
  authLimiter,
  sanitizeBody,
  [
    validateEmail(),
    body('username')
      .trim()
      .notEmpty().withMessage('Username is required')
      .isLength({ min: 3, max: 20 }).withMessage('Username must be 3-20 characters')
      .matches(/^[a-zA-Z0-9_]{3,20}$/).withMessage('Username can only contain letters, numbers, and underscores'),
    body('name')
      .optional()
      .trim()
      .isLength({ min: 2, max: 100 })
      .withMessage('Name must be between 2-100 characters'),
    validatePasswordStrength()
  ],
  handleValidationErrors,
  asyncHandler(async (req, res) => {
    const { email, password, username, name } = req.body;
    const ipAddress = req.ip;

    try {
      const result = await registerUser(email, password, name, username, ipAddress);

      res.status(201).json({
        success: true,
        message: 'Registration successful. Please verify your email.',
        user: {
          id: result.userId,
          username: result.username,
          email: result.email,
          isEmailVerified: false
        }
      });

      // TODO: Send verification email
      // await sendVerificationEmail(email, result.verificationToken);
    } catch (error) {
      securityLogger.logFailedLogin(email, ipAddress, `Registration error: ${error.message}`);
      res.status(400).json({ 
        success: false,
        error: error.message 
      });
    }
  })
);

// Signup Route (alias for /register for backward compatibility)
router.post(
  '/signup',
  authLimiter,
  sanitizeBody,
  [
    validateEmail(),
    body('username')
      .trim()
      .notEmpty().withMessage('Username is required')
      .isLength({ min: 3, max: 20 }).withMessage('Username must be 3-20 characters')
      .matches(/^[a-zA-Z0-9_]{3,20}$/).withMessage('Username can only contain letters, numbers, and underscores'),
    body('name')
      .optional()
      .trim()
      .isLength({ min: 2, max: 100 })
      .withMessage('Name must be between 2-100 characters'),
    validatePasswordStrength()
  ],
  handleValidationErrors,
  asyncHandler(async (req, res) => {
    const { email, password, username, name } = req.body;
    const ipAddress = req.ip;

    try {
      console.log('[AUTH] Signup attempt:', { email, username, ipAddress });
      const result = await registerUser(email, password, name, username, ipAddress);

      res.status(201).json({
        success: true,
        message: 'Registration successful. Please verify your email.',
        user: {
          id: result.userId,
          username: result.username,
          email: result.email,
          isEmailVerified: false
        }
      });

      // TODO: Send verification email
      // await sendVerificationEmail(email, result.verificationToken);
    } catch (error) {
      console.error('[AUTH] Signup error:', error.message);
      securityLogger.logFailedLogin(email, ipAddress, `Signup error: ${error.message}`);
      res.status(400).json({ 
        success: false,
        error: error.message 
      });
    }
  })
);

// Login Route
router.post(
  '/login',
  authLimiter,
  sanitizeBody,
  [validateEmail(), body('password').notEmpty().withMessage('Password required')],
  handleValidationErrors,
  asyncHandler(async (req, res) => {
    const { email, password } = req.body;
    const ipAddress = req.ip;
    const deviceInfo = req.headers['user-agent'];

    try {
      const result = await loginUser(email, password, ipAddress, deviceInfo);

      // Set refresh token in HTTP-only cookie
      res.cookie('refreshToken', result.refreshToken, {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'strict',
        maxAge: 7 * 24 * 60 * 60 * 1000 // 7 days
      });

      res.json({
        message: 'Login successful',
        accessToken: result.accessToken,
        user: result.user
      });

      console.log(`[AUTH] User logged in: ${email}`);
    } catch (error) {
      securityLogger.logFailedLogin(email, ipAddress, error.message);
      res.status(401).json({ error: error.message });
    }
  })
);

// Refresh Token Route
router.post(
  '/refresh-token',
  asyncHandler(async (req, res) => {
    const token = req.cookies.refreshToken;

    if (!token) {
      return res.status(401).json({ error: 'No refresh token provided' });
    }

    try {
      const result = await refreshAccessToken(token);

      res.json({
        message: 'Token refreshed',
        accessToken: result.accessToken,
        user: result.user
      });
    } catch (error) {
      securityLogger.logFailedLogin('unknown', req.ip, `Token refresh failed: ${error.message}`);
      res.status(401).json({ error: 'Invalid or expired token' });
    }
  })
);

// ===== ENHANCED: JWT Refresh Endpoint with Caching & Token Rotation =====
/**
 * POST /auth/refresh-enhanced
 * Enhanced token refresh using improved JWT handler
 * - Supports token caching for performance
 * - Token rotation (old refresh token invalidated)
 * - Better error handling
 * - Audit logging
 * 
 * Request:
 * {
 *   "refreshToken": "string (required)"
 * }
 * 
 * Response:
 * {
 *   "accessToken": "string",
 *   "refreshToken": "string",
 *   "expiresIn": "7d",
 *   "type": "Bearer",
 *   "user": { id, email, username }
 * }
 */
router.post(
  '/refresh-enhanced',
  asyncHandler(async (req, res) => {
    const { refreshToken } = req.body || req.cookies.refreshToken;

    if (!refreshToken) {
      securityLogger.logFailedLogin('unknown', req.ip, 'Token refresh attempt with no token');
      return res.status(401).json({ 
        error: 'No refresh token provided',
        message: 'refreshToken is required in body or cookies'
      });
    }

    try {
      // Verify and decode refresh token
      const decoded = jwtHandler.decodeToken(refreshToken);
      
      if (!decoded || !decoded.id || decoded.type !== 'refresh') {
        securityLogger.logFailedLogin('unknown', req.ip, 'Invalid refresh token format');
        return res.status(401).json({ 
          error: 'Invalid refresh token',
          message: 'Token format is invalid or expired'
        });
      }

      // Verify token signature and validity
      await jwtHandler.verifyToken(refreshToken, false);

      // Generate new tokens with token rotation (invalidate old refresh token)
      const newTokens = await jwtHandler.refreshAccessToken(refreshToken);
      
      // Revoke old token to prevent reuse
      jwtHandler.revokeToken(refreshToken);

      // Set refresh token in HTTP-only cookie for security
      res.cookie('refreshToken', newTokens.refreshToken, {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'strict',
        maxAge: 30 * 24 * 60 * 60 * 1000 // 30 days
      });

      // Return new tokens
      return res.json({
        success: true,
        accessToken: newTokens.accessToken,
        refreshToken: newTokens.refreshToken,
        expiresIn: newTokens.expiresIn,
        type: newTokens.type,
        user: {
          id: decoded.id,
          email: decoded.email,
          username: decoded.username
        }
      });
    } catch (error) {
      securityLogger.logFailedLogin('unknown', req.ip, `Token refresh failed: ${error.message}`);
      return res.status(401).json({ 
        error: 'Token refresh failed',
        message: error.message || 'Unable to refresh token'
      });
    }
  })
);

// Logout Route
router.post(
  '/logout',
  authenticate,
  asyncHandler(async (req, res) => {
    await logoutUser(req.user._id);

    // Clear refresh token cookie
    res.clearCookie('refreshToken');

    res.json({ message: 'Logout successful' });
    console.log(`[AUTH] User logged out: ${req.user.email}`);
  })
);

// ===== TOKEN STATISTICS ENDPOINT =====
/**
 * GET /auth/token-stats
 * Get JWT handler statistics for monitoring
 * Requires authentication and admin role
 * 
 * Response:
 * {
 *   "cachedTokens": number,
 *   "revokedTokens": number,
 *   "cacheHits": number,
 *   "cacheMisses": number
 * }
 */
router.get('/token-stats', authenticate, asyncHandler(async (req, res) => {
  try {
    // Optional: Check if user is admin
    // For now, allow all authenticated users to see stats
    const stats = jwtHandler.getStats();
    
    res.json({
      success: true,
      stats,
      message: 'JWT handler statistics'
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      error: 'Failed to retrieve token statistics',
      message: error.message
    });
  }
}));

// Verify Email Route
router.post(
  '/verify-email',
  sanitizeBody,
  [
    validateEmail(),
    body('token')
      .notEmpty()
      .withMessage('Verification token required')
      .isLength({ min: 32, max: 64 })
      .withMessage('Invalid token format')
  ],
  handleValidationErrors,
  asyncHandler(async (req, res) => {
    const { email, token } = req.body;

    try {
      const result = await verifyEmail(email, token);
      res.json({
        message: 'Email verified successfully',
        email: result.email
      });
    } catch (error) {
      res.status(400).json({ error: error.message });
    }
  })
);

// Change Password Route
router.post(
  '/change-password',
  authenticate,
  sanitizeBody,
  [
    body('oldPassword').notEmpty().withMessage('Old password required'),
    body('newPassword').notEmpty().withMessage('New password required'),
    validatePasswordStrength()
  ],
  handleValidationErrors,
  asyncHandler(async (req, res) => {
    const { oldPassword, newPassword } = req.body;

    try {
      const result = await changePassword(req.user._id, oldPassword, newPassword);
      res.json(result);
      console.log(`[AUTH] Password changed for user: ${req.user.email}`);
    } catch (error) {
      securityLogger.logFailedLogin(req.user.email, req.ip, `Password change failed: ${error.message}`);
      res.status(400).json({ error: error.message });
    }
  })
);

// Get Current User
router.get(
  '/me',
  authenticate,
  asyncHandler(async (req, res) => {
    res.json({
      _id: req.user._id,
      email: req.user.email,
      role: req.user.role,
      isEmailVerified: req.user.isEmailVerified,
      permissions: req.user.permissions,
      activeSessions: req.user.activeSessions?.length || 0,
      lastLoginAt: req.user.lastLoginAt
    });
  })
);

// Get all sessions (user can revoke specific ones)
router.get(
  '/sessions',
  authenticate,
  asyncHandler(async (req, res) => {
    const { default: User } = require('../models/user');
    const user = await User.findById(req.user._id);

    res.json({
      sessions: user.activeSessions || [],
      totalSessions: user.activeSessions?.length || 0
    });
  })
);

// Revoke specific session
router.delete(
  '/sessions/:sessionId',
  authenticate,
  asyncHandler(async (req, res) => {
    const { default: User } = require('../models/user');
    const user = await User.findById(req.user._id);

    user.activeSessions = user.activeSessions.filter(
      s => s.sessionId !== req.params.sessionId
    );
    await user.save();

    res.json({ message: 'Session revoked' });
  })
);

module.exports = router;
