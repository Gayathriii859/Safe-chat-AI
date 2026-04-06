const mongoose = require('mongoose');
const { v4: uuidv4 } = require('uuid');

const userSchema = new mongoose.Schema({
  id: { type: String, unique: true, required: true, default: uuidv4 },
  username: { 
    type: String, 
    required: true,
    unique: true, 
    lowercase: true,
    trim: true,
    minlength: 3,
    maxlength: 20,
    match: /^[a-zA-Z0-9_]{3,20}$/,
    index: true
  },
  email: { type: String, unique: true, lowercase: true, trim: true, required: true },
  passwordHash: { type: String },
  
  // Role-Based Access Control
  role: {
    type: String,
    enum: ['user', 'moderator', 'admin'],
    default: 'user'
  },
  permissions: [{ type: String }],
  
  // Account Security
  isEmailVerified: { type: Boolean, default: false },
  emailVerificationToken: String,
  emailVerificationExpiry: Date,
  
  // Password Security
  failedLoginAttempts: { type: Number, default: 0 },
  lockoutTime: Date,
  passwordChangedAt: Date,
  passwordResetToken: String,
  passwordResetExpiry: Date,
  
  // Session Management
  refreshTokens: [{
    token: String,
    createdAt: { type: Date, default: Date.now },
    expiresAt: Date,
    deviceInfo: String
  }],
  activeSessions: [{ 
    sessionId: String,
    deviceInfo: String,
    ipAddress: String,
    lastActivity: Date
  }],
  
  // Two-Factor Authentication (optional)
  twoFactorEnabled: { type: Boolean, default: false },
  twoFactorSecret: String,
  
  // OAuth
  googleId: String,
  googleAccessToken: String,
  
  // Account Status
  isActive: { type: Boolean, default: true },
  isSuspended: { type: Boolean, default: false },
  suspensionReason: String,
  
  // Timestamps
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now },
  lastLoginAt: Date,
  lastActivityAt: Date
});

// ===== DATABASE INDEXES =====
// Index for efficient queries - both existing and new
userSchema.index({ email: 1 }, { unique: true }); // Unique email for authentication
userSchema.index({ username: 1 }, { unique: true }); // Unique username for search (REQUIRED - not sparse)
userSchema.index({ id: 1 }, { unique: true }); // Unique user ID
userSchema.index({ googleId: 1 }, { sparse: true }); // OAuth lookups
userSchema.index({ createdAt: -1 }); // Sorting users by registration date
userSchema.index({ lastLoginAt: -1 }); // For user activity queries
userSchema.index({ isSuspended: 1, createdAt: -1 }); // For moderation queries
userSchema.index({ role: 1, createdAt: -1 }); // For role-based user queries

module.exports = mongoose.model('User', userSchema);
