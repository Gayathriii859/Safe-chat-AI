const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const { v4: uuidv4 } = require('uuid');
const User = require('../models/user');
const { generateAccessToken, generateRefreshToken, JWT_EXPIRE, REFRESH_TOKEN_EXPIRE } = require('./auth');
const { securityLogger } = require('./logging');
const { 
  validateUsernameFormat, 
  isUsernameAvailable,
  handleDuplicateKeyError 
} = require('../utils/usernameService');

// Account lockout settings
const MAX_LOGIN_ATTEMPTS = 5;
const LOCKOUT_TIME = 15 * 60 * 1000; // 15 minutes

/**
 * Hash password with bcrypt
 */
const hashPassword = async (password) => {
  const saltRounds = 12; // Higher for production
  return bcrypt.hash(password, saltRounds);
};

/**
 * Compare password with hash
 */
const comparePassword = async (password, hash) => {
  return bcrypt.compare(password, hash);
};

/**
 * Validate password strength
 */
const validatePasswordStrength = (password) => {
  const errors = [];

  if (password.length < 8) {
    errors.push('Password must be at least 8 characters long');
  }
  if (!/[a-z]/.test(password)) {
    errors.push('Password must contain lowercase letter');
  }
  if (!/[A-Z]/.test(password)) {
    errors.push('Password must contain uppercase letter');
  }
  if (!/\d/.test(password)) {
    errors.push('Password must contain number');
  }
  if (!/[@$!%*?&]/.test(password)) {
    errors.push('Password must contain special character (@$!%*?&)');
  }

  return {
    isValid: errors.length === 0,
    errors
  };
};

/**
 * Check if account is locked
 */
const isAccountLocked = (user) => {
  if (!user.lockoutTime) return false;

  const now = Date.now();
  const lockoutExpiry = user.lockoutTime.getTime() + LOCKOUT_TIME;

  if (now < lockoutExpiry) {
    return true;
  }

  // Unlock if time has passed
  user.lockoutTime = null;
  user.failedLoginAttempts = 0;
  return false;
};

/**
 * Record failed login attempt
 */
const recordFailedLogin = async (user, ipAddress) => {
  user.failedLoginAttempts = (user.failedLoginAttempts || 0) + 1;

  if (user.failedLoginAttempts >= MAX_LOGIN_ATTEMPTS) {
    user.lockoutTime = new Date();
    securityLogger.logAccountLockout(user._id, user.email, user.failedLoginAttempts);
  }

  securityLogger.logFailedLogin(user.email, ipAddress, `Attempt ${user.failedLoginAttempts}/${MAX_LOGIN_ATTEMPTS}`);
  await user.save();
};

/**
 * Reset failed login attempts
 */
const resetFailedLoginAttempts = async (user) => {
  user.failedLoginAttempts = 0;
  user.lockoutTime = null;
  await user.save();
};

/**
 * Create session record
 */
const createSession = async (user, sessionId, deviceInfo, ipAddress) => {
  const session = {
    sessionId,
    deviceInfo,
    ipAddress,
    lastActivity: new Date()
  };

  if (!user.activeSessions) {
    user.activeSessions = [];
  }

  // Remove old sessions (keep last 5)
  if (user.activeSessions.length >= 5) {
    user.activeSessions.shift();
  }

  user.activeSessions.push(session);
  await user.save();

  return session;
};

/**
 * Revoke all sessions (logout from all devices)
 */
const revokeAllSessions = async (userId) => {
  const user = await User.findById(userId);
  if (user) {
    user.activeSessions = [];
    user.refreshTokens = [];
    await user.save();
  }
};

/**
 * Register new user with required username
 * @param {string} email - User email
 * @param {string} password - User password
 * @param {string} name - User display name (optional)
 * @param {string} username - Unique username (required)
 * @param {string} ipAddress - IP address for logging
 * @returns {Promise<object>} User registration result
 */
const registerUser = async (email, password, name, username, ipAddress) => {
  try {
    // Validate all required fields
    if (!email || !password || !username) {
      throw new Error('Email, password, and username are required');
    }

    // Check if email exists
    let user = await User.findOne({ email: email.toLowerCase() });
    if (user) {
      throw new Error('Email already registered');
    }

    // Validate username format
    const usernameValidation = validateUsernameFormat(username);
    if (!usernameValidation.valid) {
      throw new Error(usernameValidation.error);
    }

    // Check username availability
    const available = await isUsernameAvailable(username);
    if (!available) {
      throw new Error('Username is already taken. Please choose another.');
    }

    // Validate password strength
    const passwordCheck = validatePasswordStrength(password);
    if (!passwordCheck.isValid) {
      throw new Error(passwordCheck.errors.join(', '));
    }

    // Hash password
    const passwordHash = await hashPassword(password);

    // Create user
    const userId = uuidv4();
    user = new User({
      email: email.toLowerCase(),
      username: username.toLowerCase().trim(),
      passwordHash,
      id: userId,
      role: 'user',
      permissions: ['read:own_messages', 'create:messages'],
      isEmailVerified: false,
      failedLoginAttempts: 0,
      isActive: true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    });

    await user.save();

    // Create user profile immediately after user creation
    const Profile = require('../models/profile');
    const profile = new Profile({
      user_id: userId,
      username: username.toLowerCase().trim(),
      email: email.toLowerCase(),
      public_key: null,
      roles: ['user'],
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    });

    await profile.save();

    // Generate email verification token
    user.emailVerificationToken = crypto.randomBytes(32).toString('hex');
    user.emailVerificationExpiry = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24 hours
    await user.save();

    securityLogger.logAction(`User registered: ${user.username} (${user.email})`, ipAddress);

    return {
      userId: user._id,
      username: user.username,
      email: user.email,
      verificationToken: user.emailVerificationToken,
      success: true
    };
  } catch (error) {
    // Handle MongoDB duplicate key errors
    const dupError = handleDuplicateKeyError(error);
    if (dupError.isDuplicateError) {
      throw new Error(`${dupError.field} is already taken`);
    }
    throw error;
  }
};

/**
 * Login user
 */
const loginUser = async (email, password, ipAddress, deviceInfo) => {
  // Find user
  const user = await User.findOne({ email: email.toLowerCase() });

  if (!user) {
    securityLogger.logFailedLogin(email, ipAddress, 'User not found');
    throw new Error('Invalid email or password');
  }

  // Check if account is locked
  if (isAccountLocked(user)) {
    const timeRemaining = Math.ceil((LOCKOUT_TIME - (Date.now() - user.lockoutTime.getTime())) / 1000 / 60);
    securityLogger.logFailedLogin(email, ipAddress, `Account locked (${timeRemaining}m remaining)`);
    throw new Error(`Account locked. Try again in ${timeRemaining} minutes.`);
  }

  // Check if account is suspended
  if (user.isSuspended) {
    securityLogger.logFailedLogin(email, ipAddress, 'Account suspended');
    throw new Error('Account suspended');
  }

  // Check if account is active
  if (!user.isActive) {
    securityLogger.logFailedLogin(email, ipAddress, 'Account inactive');
    throw new Error('Account is inactive');
  }

  // Verify password
  const isPasswordValid = await comparePassword(password, user.passwordHash);

  if (!isPasswordValid) {
    await recordFailedLogin(user, ipAddress);
    throw new Error('Invalid email or password');
  }

  // Reset failed attempts
  await resetFailedLoginAttempts(user);

  // Create session
  const sessionId = crypto.randomBytes(16).toString('hex');
  await createSession(user, sessionId, deviceInfo, ipAddress);

  // Generate tokens using UUID for consistency
  const accessToken = generateAccessToken(user.id || user._id.toString());
  const refreshToken = generateRefreshToken(user.id || user._id.toString());

  // Store refresh token in DB
  user.refreshTokens = user.refreshTokens || [];
  user.refreshTokens.push({
    token: refreshToken,
    createdAt: new Date(),
    expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    deviceInfo
  });

  user.lastLoginAt = new Date();
  user.lastActivityAt = new Date();
  await user.save();

  return {
    accessToken,
    refreshToken,
    user: {
      id: user.id,           // ← Return UUID
      _id: user._id,
      email: user.email,
      role: user.role,
      isEmailVerified: user.isEmailVerified
    }
  };
};

/**
 * Refresh access token
 */
const refreshAccessToken = async (refreshToken) => {
  const user = await User.findOne({
    'refreshTokens.token': refreshToken
  });

  if (!user) {
    throw new Error('Invalid refresh token');
  }

  const tokenData = user.refreshTokens.find(t => t.token === refreshToken);
  
  if (new Date() > tokenData.expiresAt) {
    throw new Error('Refresh token expired');
  }

  // Generate new access token using UUID for consistency
  const newAccessToken = generateAccessToken(user.id || user._id.toString());

  return {
    accessToken: newAccessToken,
    user: {
      id: user.id,
      _id: user._id,
      email: user.email,
      role: user.role
    }
  };
};

/**
 * Logout user
 */
const logoutUser = async (userId) => {
  const user = await User.findById(userId);
  if (user) {
    // Clear current refresh tokens or specific token
    user.refreshTokens = user.refreshTokens || [];
    user.refreshTokens = [];
    await user.save();
  }
};

/**
 * Verify email
 */
const verifyEmail = async (email, token) => {
  const user = await User.findOne({ email: email.toLowerCase() });

  if (!user) {
    throw new Error('User not found');
  }

  if (user.emailVerificationToken !== token) {
    throw new Error('Invalid verification token');
  }

  if (new Date() > user.emailVerificationExpiry) {
    throw new Error('Verification token expired');
  }

  user.isEmailVerified = true;
  user.emailVerificationToken = null;
  user.emailVerificationExpiry = null;
  await user.save();

  return { email: user.email, verified: true };
};

/**
 * Change password
 */
const changePassword = async (userId, oldPassword, newPassword) => {
  const user = await User.findById(userId);

  if (!user) {
    throw new Error('User not found');
  }

  // Verify old password
  const isPasswordValid = await comparePassword(oldPassword, user.passwordHash);

  if (!isPasswordValid) {
    throw new Error('Current password is incorrect');
  }

  // Validate new password
  const passwordCheck = validatePasswordStrength(newPassword);
  if (!passwordCheck.isValid) {
    throw new Error(passwordCheck.errors.join(', '));
  }

  // Check password is different
  if (oldPassword === newPassword) {
    throw new Error('New password must be different from current password');
  }

  // Hash and save new password
  user.passwordHash = await hashPassword(newPassword);
  user.passwordChangedAt = new Date();
  user.refreshTokens = []; // Logout from all devices
  await user.save();

  return { message: 'Password changed successfully' };
};

module.exports = {
  hashPassword,
  comparePassword,
  validatePasswordStrength,
  isAccountLocked,
  recordFailedLogin,
  resetFailedLoginAttempts,
  createSession,
  revokeAllSessions,
  registerUser,
  loginUser,
  refreshAccessToken,
  logoutUser,
  verifyEmail,
  changePassword,
  MAX_LOGIN_ATTEMPTS,
  LOCKOUT_TIME
};
