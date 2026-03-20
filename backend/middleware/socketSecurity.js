const { verifyToken } = require('./auth');
const User = require('../models/user');

/**
 * Socket.IO Authentication Middleware
 */
const socketAuthMiddleware = async (socket, next) => {
  try {
    const token = socket.handshake.auth.token;

    if (!token) {
      return next(new Error('No token provided'));
    }

    const decoded = verifyToken(token, 'access');
    if (!decoded) {
      return next(new Error('Invalid or expired token'));
    }

    const user = await User.findById(decoded.userId);
    if (!user || !user.isActive) {
      return next(new Error('User not found or inactive'));
    }

    // Attach user to socket
    socket.userId = user._id;
    socket.userEmail = user.email;
    socket.userRole = user.role;

    // Log connection
    console.log(`[Socket] User connected: ${user.email} (${socket.id})`);

    next();
  } catch (error) {
    console.error('Socket auth error:', error);
    next(new Error('Authentication failed'));
  }
};

/**
 * Socket.IO Rate Limiting - Prevent message spamming
 */
class SocketRateLimiter {
  constructor(maxMessages = 10, windowMs = 60000) {
    this.maxMessages = maxMessages;
    this.windowMs = windowMs;
    this.userMessages = new Map();
  }

  checkLimit(userId) {
    const now = Date.now();
    const userData = this.userMessages.get(userId) || { count: 0, resetTime: now + this.windowMs };

    if (now > userData.resetTime) {
      userData.count = 0;
      userData.resetTime = now + this.windowMs;
    }

    userData.count++;
    this.userMessages.set(userId, userData);

    return userData.count <= this.maxMessages;
  }

  isRateLimited(userId) {
    const userData = this.userMessages.get(userId);
    if (!userData) return false;

    const now = Date.now();
    if (now > userData.resetTime) {
      return false;
    }

    return userData.count > this.maxMessages;
  }
}

/**
 * Sanitize Socket.IO Events - Validate event data
 */
const validateSocketEvent = (eventData, schema) => {
  if (!eventData || typeof eventData !== 'object') {
    return false;
  }

  for (const [key, validator] of Object.entries(schema)) {
    const value = eventData[key];
    
    if (validator.required && !value) {
      return false;
    }

    if (value && validator.type) {
      if (validator.type === 'string' && typeof value !== 'string') return false;
      if (validator.type === 'number' && typeof value !== 'number') return false;
      if (validator.type === 'array' && !Array.isArray(value)) return false;
    }

    if (value && validator.maxLength && value.length > validator.maxLength) {
      return false;
    }

    if (value && validator.minLength && value.length < validator.minLength) {
      return false;
    }
  }

  return true;
};

/**
 * Socket Event Schema Validators
 */
const socketEventSchemas = {
  send_message: {
    conversationId: { type: 'string', required: true },
    content: { type: 'string', maxLength: 5000, minLength: 1 },
    messageType: { type: 'string', required: true },
    file_url: { type: 'string', required: false }
  },

  start_typing: {
    conversationId: { type: 'string', required: true }
  },

  stop_typing: {
    conversationId: { type: 'string', required: true }
  },

  join_conversation: {
    conversationId: { type: 'string', required: true }
  },

  read_message: {
    messageId: { type: 'string', required: true }
  }
};

/**
 * Secure Socket.IO Connection Handler
 */
const handleSocketSecurity = (io, socket) => {
  // Store connection metadata
  const connectionData = {
    userId: socket.userId,
    userEmail: socket.userEmail,
    userRole: socket.userRole,
    connectedAt: new Date(),
    ipAddress: socket.handshake.address,
    userAgent: socket.handshake.headers['user-agent']
  };

  socket.data = connectionData;

  // Join user to their own room (for private notifications)
  socket.join(`user:${socket.userId}`);

  // Handle disconnection
  socket.on('disconnect', () => {
    console.log(`[Socket] User disconnected: ${socket.userEmail} (${socket.id})`);
  });

  // Handle reconnection
  socket.on('reconnect', () => {
    console.log(`[Socket] User reconnected: ${socket.userEmail} (${socket.id})`);
  });

  // Handle errors
  socket.on('error', (error) => {
    console.error(`[Socket Error] User: ${socket.userEmail} | Error: ${error}`);
  });
};

module.exports = {
  socketAuthMiddleware,
  SocketRateLimiter,
  validateSocketEvent,
  socketEventSchemas,
  handleSocketSecurity
};
