/**
 * Username Service
 * Handles username validation, checking availability, and uniqueness
 */

const User = require('../models/user');

// ===== CONSTANTS =====
const USERNAME_MIN_LENGTH = 3;
const USERNAME_MAX_LENGTH = 20;
const USERNAME_REGEX = /^[a-zA-Z0-9_]{3,20}$/;

// ===== VALIDATION =====

/**
 * Validate username format
 * @param {string} username - Username to validate
 * @returns {object} { valid: boolean, error?: string }
 */
const validateUsernameFormat = (username) => {
  if (!username || typeof username !== 'string') {
    return { valid: false, error: 'Username is required' };
  }

  const trimmed = username.trim().toLowerCase();

  if (trimmed.length < USERNAME_MIN_LENGTH) {
    return { 
      valid: false, 
      error: `Username must be at least ${USERNAME_MIN_LENGTH} characters` 
    };
  }

  if (trimmed.length > USERNAME_MAX_LENGTH) {
    return { 
      valid: false, 
      error: `Username must not exceed ${USERNAME_MAX_LENGTH} characters` 
    };
  }

  if (!USERNAME_REGEX.test(trimmed)) {
    return { 
      valid: false, 
      error: 'Username can only contain letters, numbers, and underscores' 
    };
  }

  return { valid: true };
};

/**
 * Check if username is available (not taken)
 * @param {string} username - Username to check
 * @param {string} excludeUserId - Optional: user ID to exclude from check (for updates)
 * @returns {Promise<boolean>} true if available, false if taken
 */
const isUsernameAvailable = async (username, excludeUserId = null) => {
  try {
    const query = { username: username.toLowerCase().trim() };
    
    // Exclude current user's ID if provided (for username updates)
    if (excludeUserId) {
      query._id = { $ne: excludeUserId };
    }

    const existingUser = await User.findOne(query);
    return !existingUser; // Available if no user found
  } catch (error) {
    console.error('Error checking username availability:', error);
    throw new Error('Failed to check username availability');
  }
};

/**
 * Get user by username
 * @param {string} username - Username to search for
 * @returns {Promise<object>} User object or null
 */
const getUserByUsername = async (username) => {
  try {
    return await User.findOne({ 
      username: username.toLowerCase().trim() 
    }).select('-passwordHash -emailVerificationToken -passwordResetToken');
  } catch (error) {
    console.error('Error fetching user by username:', error);
    throw new Error('Failed to fetch user');
  }
};

/**
 * Check if username exists
 * @param {string} username - Username to check
 * @returns {Promise<boolean>} true if exists, false otherwise
 */
const usernameExists = async (username) => {
  try {
    const user = await User.findOne({ 
      username: username.toLowerCase().trim() 
    });
    return !!user;
  } catch (error) {
    console.error('Error checking if username exists:', error);
    throw new Error('Failed to check username');
  }
};

/**
 * Generate unique username from base (if automatic generation needed)
 * @param {string} baseUsername - Base username to build from
 * @returns {Promise<string>} Unique username
 */
const generateUniqueUsername = async (baseUsername) => {
  try {
    let username = baseUsername.toLowerCase().trim().replace(/\s+/g, '_');

    // Ensure it matches the format
    if (!USERNAME_REGEX.test(username)) {
      // Clean up non-alphanumeric characters
      username = username.replace(/[^a-zA-Z0-9_]/g, '_');
      
      // Ensure length constraints
      if (username.length < USERNAME_MIN_LENGTH) {
        username = username + '_';
      }
      if (username.length > USERNAME_MAX_LENGTH) {
        username = username.substring(0, USERNAME_MAX_LENGTH);
      }
    }

    // Check if available
    let available = await isUsernameAvailable(username);
    if (available) {
      return username;
    }

    // If not available, append random suffix
    for (let i = 0; i < 100; i++) {
      const randomSuffix = Math.floor(Math.random() * 10000);
      const newUsername = `${username.substring(0, 14)}_${randomSuffix}`;
      
      if ((available = await isUsernameAvailable(newUsername))) {
        return newUsername;
      }
    }

    throw new Error('Could not generate unique username');
  } catch (error) {
    console.error('Error generating unique username:', error);
    throw error;
  }
};

/**
 * Update user's username
 * @param {string} userId - User ID
 * @param {string} newUsername - New username
 * @returns {Promise<object>} Updated user object
 */
const updateUsername = async (userId, newUsername) => {
  try {
    // Validate format
    const validation = validateUsernameFormat(newUsername);
    if (!validation.valid) {
      throw new Error(validation.error);
    }

    // Check if available (excluding current user)
    const available = await isUsernameAvailable(newUsername, userId);
    if (!available) {
      throw new Error('Username is already taken');
    }

    // Update user
    const user = await User.findByIdAndUpdate(
      userId,
      { username: newUsername.toLowerCase().trim() },
      { new: true, runValidators: true }
    ).select('-passwordHash -emailVerificationToken -passwordResetToken');

    if (!user) {
      throw new Error('User not found');
    }

    return user;
  } catch (error) {
    // Handle MongoDB duplicate key error
    if (error.code === 11000 && error.keyPattern && error.keyPattern.username) {
      throw new Error('Username is already taken');
    }
    throw error;
  }
};

/**
 * Format user data for display (never include email in chat context)
 * @param {object} user - User object
 * @returns {object} Formatted user data safe for display
 */
const formatUserForDisplay = (user) => {
  if (!user) return null;

  return {
    id: user._id || user.id,
    username: user.username,
    avatar: user.avatar || null,
    role: user.role || 'user'
    // NOTE: Do NOT include email here - it will leak into frontend
  };
};

/**
 * Format user data for system messages
 * @param {object} user - User object
 * @returns {string} Username for display
 */
const getUserDisplayName = (user) => {
  if (!user) return 'Unknown User';
  return user.username || 'Unknown User';
};

// ===== ERROR HANDLING =====

/**
 * Handle MongoDB duplicate key errors
 * @param {object} error - MongoDB error
 * @returns {object} { isDuplicateError: boolean, field?: string }
 */
const handleDuplicateKeyError = (error) => {
  if (error.code === 11000 && error.keyPattern) {
    const field = Object.keys(error.keyPattern)[0];
    return {
      isDuplicateError: true,
      field,
      message: `${field} already exists`
    };
  }
  return { isDuplicateError: false };
};

module.exports = {
  // Constants
  USERNAME_MIN_LENGTH,
  USERNAME_MAX_LENGTH,
  USERNAME_REGEX,

  // Validation
  validateUsernameFormat,
  isUsernameAvailable,
  usernameExists,

  // User operations
  getUserByUsername,
  generateUniqueUsername,
  updateUsername,

  // Display formatting
  formatUserForDisplay,
  getUserDisplayName,

  // Error handling
  handleDuplicateKeyError
};
