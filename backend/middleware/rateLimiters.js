// ===== RATE LIMITING CONFIGURATION =====
// Different rate limits for different operations

const rateLimit = require('express-rate-limit');

// ===== MESSAGE OPERATIONS =====
/**
 * Message sending rate limiter
 * Limit: 30 messages per minute per user
 */
const messageSendLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  max: 30,
  keyGenerator: (req) => req.user?.id || req.ip,
  message: 'Too many messages, please try again later',
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) => !req.user // Skip if not authenticated
});

/**
 * Message read/fetch rate limiter
 * Limit: 60 fetches per minute per user
 */
const messageReadLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 60,
  keyGenerator: (req) => req.user?.id || req.ip,
  message: 'Too many requests, please try again later',
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) => !req.user
});

/**
 * Message reaction limiter
 * Limit: 50 reactions per minute per user
 */
const reactionLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 50,
  keyGenerator: (req) => req.user?.id || req.ip,
  message: 'Too many reactions, please slow down',
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) => !req.user
});

/**
 * Message delete limiter
 * Limit: 20 deletes per minute per user
 */
const messageDeleteLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 20,
  keyGenerator: (req) => req.user?.id || req.ip,
  message: 'Too many deletions, please try again later',
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) => !req.user
});

// ===== GROUP OPERATIONS =====
/**
 * Group creation limiter
 * Limit: 10 groups per hour per user
 */
const groupCreateLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  max: 10,
  keyGenerator: (req) => req.user?.id || req.ip,
  message: 'Too many groups created, please try again later',
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) => !req.user
});

/**
 * Group update limiter
 * Limit: 30 updates per hour per user
 */
const groupUpdateLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 30,
  keyGenerator: (req) => req.user?.id || req.ip,
  message: 'Too many group updates, please try again later',
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) => !req.user
});

/**
 * Group member operations limiter
 * Limit: 50 member changes per hour per user
 */
const groupMemberLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 50,
  keyGenerator: (req) => req.user?.id || req.ip,
  message: 'Too many member changes, please try again later',
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) => !req.user
});

// ===== CONVERSATION OPERATIONS =====
/**
 * Conversation creation limiter
 * Limit: 30 conversations per hour per user
 */
const conversationCreateLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 30,
  keyGenerator: (req) => req.user?.id || req.ip,
  message: 'Too many conversations, please try again later',
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) => !req.user
});

/**
 * Conversation read limiter
 * Limit: 100 reads per minute per user
 */
const conversationReadLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 100,
  keyGenerator: (req) => req.user?.id || req.ip,
  message: 'Too many requests, please try again later',
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) => !req.user
});

module.exports = {
  // Message limiters
  messageSendLimiter,
  messageReadLimiter,
  reactionLimiter,
  messageDeleteLimiter,
  
  // Group limiters
  groupCreateLimiter,
  groupUpdateLimiter,
  groupMemberLimiter,
  
  // Conversation limiters
  conversationCreateLimiter,
  conversationReadLimiter
};
