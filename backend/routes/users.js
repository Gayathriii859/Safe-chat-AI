/**
 * User Routes
 * Endpoints for user operations including username management
 */

const express = require('express');
const router = express.Router();
const { body, query, validationResult } = require('express-validator');

const { authenticate } = require('../middleware/auth');
const { handleValidationErrors } = require('../middleware/validation');
const { asyncHandler } = require('../middleware/errorHandler');

const User = require('../models/user');
const {
  validateUsernameFormat,
  isUsernameAvailable,
  getUserByUsername,
  updateUsername,
  formatUserForDisplay,
  handleDuplicateKeyError
} = require('../utils/usernameService');

// ===== CHECK USERNAME AVAILABILITY =====
/**
 * GET /api/users/check-username
 * Check if a username is available (not taken)
 * 
 * Query Parameters:
 *   username - Username to check (required)
 * 
 * Response:
 *   { available: boolean, message: string }
 */
router.get(
  '/check-username',
  [
    query('username')
      .trim()
      .notEmpty().withMessage('Username is required')
  ],
  handleValidationErrors,
  asyncHandler(async (req, res) => {
    const { username } = req.query;

    // Validate format
    const validation = validateUsernameFormat(username);
    if (!validation.valid) {
      return res.json({
        available: false,
        message: validation.error
      });
    }

    // Check availability
    const available = await isUsernameAvailable(username);

    res.json({
      available,
      message: available ? 'Username is available' : 'Username is already taken'
    });
  })
);

// ===== GET USER BY USERNAME =====
/**
 * GET /api/users/username/:username
 * Get a user's public profile by username
 * 
 * URL Parameters:
 *   username - Username to fetch
 * 
 * Response:
 *   { success: boolean, user: object }
 */
router.get(
  '/username/:username',
  asyncHandler(async (req, res) => {
    const { username } = req.params;

    const user = await getUserByUsername(username);
    if (!user) {
      return res.status(404).json({
        success: false,
        error: 'User not found'
      });
    }

    res.json({
      success: true,
      user: formatUserForDisplay(user)
    });
  })
);

// ===== UPDATE USERNAME (Authenticated) =====
/**
 * PATCH /api/users/update-username
 * Update authenticated user's username
 * 
 * Request Body:
 *   { newUsername: string }
 * 
 * Response:
 *   { success: boolean, user: object }
 */
router.patch(
  '/update-username',
  authenticate,
  [
    body('newUsername')
      .trim()
      .notEmpty().withMessage('New username is required')
      .isLength({ min: 3, max: 20 }).withMessage('Username must be 3-20 characters')
      .matches(/^[a-zA-Z0-9_]{3,20}$/).withMessage('Username can only contain letters, numbers, and underscores')
  ],
  handleValidationErrors,
  asyncHandler(async (req, res) => {
    const { newUsername } = req.body;
    const userId = req.user._id || req.user.id;

    try {
      // Update username
      const updatedUser = await updateUsername(userId, newUsername);

      res.json({
        success: true,
        message: 'Username updated successfully',
        user: formatUserForDisplay(updatedUser)
      });
    } catch (error) {
      // Handle specific errors
      if (error.message.includes('already taken')) {
        return res.status(400).json({
          success: false,
          error: 'Username is already taken. Please choose another.'
        });
      }

      res.status(400).json({
        success: false,
        error: error.message
      });
    }
  })
);

// ===== GET CURRENT USER PROFILE =====
/**
 * GET /api/users/me
 * Get authenticated user's full profile (includes email, can be sensitive)
 * 
 * Response:
 *   { success: boolean, user: object }
 */
router.get(
  '/me',
  authenticate,
  asyncHandler(async (req, res) => {
    const userId = req.user._id || req.user.id;

    const user = await User.findById(userId).select('-passwordHash -emailVerificationToken -passwordResetToken');
    if (!user) {
      return res.status(404).json({
        success: false,
        error: 'User not found'
      });
    }

    res.json({
      success: true,
      user: {
        id: user._id,
        username: user.username,
        email: user.email,
        role: user.role,
        createdAt: user.createdAt
      }
    });
  })
);

// ===== SEARCH USERS BY USERNAME =====
/**
 * GET /api/users/search
 * Search for users by username (partial match, for autocomplete)
 * 
 * Query Parameters:
 *   q - Search query (minimum 2 characters)
 *   limit - Maximum results (default: 10)
 * 
 * Response:
 *   { success: boolean, users: array }
 */
router.get(
  '/search',
  [
    query('q')
      .trim()
      .isLength({ min: 2 }).withMessage('Search query must be at least 2 characters'),
    query('limit')
      .optional()
      .isInt({ min: 1, max: 50 }).withMessage('Limit must be between 1 and 50')
  ],
  handleValidationErrors,
  asyncHandler(async (req, res) => {
    const { q } = req.query;
    const limit = parseInt(req.query.limit) || 10;

    // Search users by username (case-insensitive prefix match)
    const users = await User.find({
      username: { $regex: `^${q}`, $options: 'i' }
    })
      .select('username _id')
      .limit(limit);

    res.json({
      success: true,
      users: users.map(formatUserForDisplay)
    });
  })
);

module.exports = router;
