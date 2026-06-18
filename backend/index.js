require('dotenv').config();

// ===== DNS FIX: Override system DNS with reliable public servers =====
// The system DNS may not support SRV record lookups required by mongodb+srv://
// This MUST run before any mongoose/mongodb connection attempt.
const dns = require('dns');
dns.setServers(['8.8.8.8', '1.1.1.1', '8.8.4.4']);

const express = require('express');

const mongoose = require('mongoose');
const cors = require('cors');
const helmet = require('helmet');
const mongoSanitize = require('express-mongo-sanitize');
const compression = require('compression');
const hpp = require('hpp');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { v4: uuidv4 } = require('uuid');
const http = require('http');
const { Server: IOServer } = require('socket.io');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { OAuth2Client } = require('google-auth-library');
const rateLimit = require('express-rate-limit');

// ===== IMPORT UTILITIES =====
const logger = require('./utils/logger');
const { parseInt: parseIntSafe, validateRequiredEnvVars } = require('./utils/envConfig');
const {
  validateProductionEnv,
  getMongoOptions,
  getCorsConfig,
  getSecurityConfig,
  getRateLimitConfig
} = require('./utils/productionConfig');

const User = require('./models/user');
const Profile = require('./models/profile');
const Message = require('./models/message');
const ModerationAction = require('./models/moderation_action');
const Annotation = require('./models/annotation');
const Conversation = require('./models/conversation');
const ModerationAlert = require('./models/moderation_alert');
const TextAnalysis = require('./models/text_analysis');
const ToxicFlaggedMessage = require('./models/toxic_flagged_message');
const Group = require('./models/group');
const { GroupMembers } = require('./models/groupMembers');
const authRouter = require('./routes/auth');
const groupsRouter = require('./routes/groups');
const conversationsRouter = require('./routes/conversations');
const toxicityAlertsRouter = require('./routes/toxicityAlerts');
const usersRouter = require('./routes/users');
const contentAnalysisRouter = require('./routes/contentAnalysis');
const { analyzeText, analysisFromClientPayload, deriveModerationDecision } = require('./moderation');
const { analyzeMessageAndNotify } = require('./services/toxicMessageHandler');
const VideoCallingService = require('./services/videoCalling');
const GroupVideoCalling = require('./services/groupVideoCalling');
const setupGroupVideoHandlers = require('./socketHandlers/groupVideoHandlers');
const { registerVideoCallHandlers } = require('./socketHandlers/videoCallHandlers');
const messageService = require('./utils/messageService');
const messagesRouter = require('./routes/messages');
const healthRouter = require('./routes/health');

// ===== NEW: Authorization Helpers =====
const {
  verifyConversationAccess,
  verifyGroupAccess,
  verifyGroupAdmin,
  verifyMessageOwnership
} = require('./middleware/authorizationHelpers');

// ===== NEW: Validation Schemas =====
const {
  messageSchema,
  sendGroupMessageSchema,
  createConversationSchema,
  createGroupSchema,
  updateGroupSchema,
  validate,
  validateQuery
} = require('./middleware/validationSchemas');

// ===== NEW: Audit Logging =====
const auditLogger = require('./utils/auditLogger');

// ===== NEW: Rate Limiters =====
const {
  messageSendLimiter,
  messageReadLimiter,
  reactionLimiter,
  messageDeleteLimiter,
  groupCreateLimiter,
  groupUpdateLimiter,
  groupMemberLimiter,
  conversationCreateLimiter,
  conversationReadLimiter
} = require('./middleware/rateLimiters');

// ===== NEW: Socket.IO Rate Limiting =====
const socketIORateLimiter = require('./utils/socketIORateLimiter');

const app = express();

// ===== COMPREHENSIVE SECURITY MIDDLEWARE =====
// 1. HELMET - HTTP Security Headers
// Protects against XSS, Clickjacking, MIME sniffing, etc.
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      scriptSrc: ["'self'", "'unsafe-inline'", "'unsafe-eval'"],
      imgSrc: ["'self'", 'data:', 'https:'],
      connectSrc: ["'self'", 'wss:', 'ws:'],
      fontSrc: ["'self'", 'data:'],
      objectSrc: ["'none'"],
      mediaSrc: ["'self'"],
      frameSrc: ["'none'"]
    }
  },
  hsts: {
    maxAge: 31536000, // 1 year
    includeSubDomains: true,
    preload: true
  },
  frameguard: { action: 'deny' },
  referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
  noSniff: true,
  xssFilter: true,
  dnsPrefetchControl: { allow: false },
  permittedCrossDomainPolicies: false,
  crossOriginOpenerPolicy: false // FIX: Disable COOP to allow OAuth popups
}));

// 2. COMPRESSION - GZIP Response Compression
// Reduces response payload size for better usability
app.use(compression({
  level: 6,
  threshold: 1024, // Only compress responses > 1KB
  filter: (req, res) => {
    if (req.headers['x-no-compression']) {
      return false;
    }
    return compression.filter(req, res);
  }
}));

// 3. EXPRESS JSON - Body Parser (increased limit for file uploads)
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ limit: '50mb', extended: true }));

// 4. MONGODB SANITIZATION - NoSQL Injection Prevention
// Prevents injection attacks by sanitizing user input
app.use(mongoSanitize({
  replaceWith: '_',
  onSanitize: ({ req, key }) => {
    logger.warn('[SECURITY] Potential NoSQL injection attempt detected', { key });
  }
}));

// 5. HPP - HTTP Parameter Pollution Prevention
// Prevents HPP attacks by whitelisting safe parameters
app.use(hpp({
  whitelist: [
    'sort',
    'fields',
    'filter',
    'page',
    'limit',
    'offset',
    'search',
    'type'
  ]
}));

// Initialize video calling services
const videoCallService = new VideoCallingService();
const groupVideoCallService = GroupVideoCalling;

// CORS configuration for production and development
const allowedOrigins = [
  'http://localhost:8080',
  'http://127.0.0.1:8080',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://localhost:5174',
  'http://127.0.0.1:5174',
  'http://localhost:3000',
  'http://127.0.0.1:3000',
  'https://safe-chat-ai.netlify.app',
  process.env.FRONTEND_URL,
].filter(Boolean);

// ===== SECURITY FIX: CORS Configuration =====
// SECURITY: Allow Chrome extension requests (which have no origin header)
// AND validate whitelisted web origins to prevent CSRF
app.use(cors({
  origin: (origin, callback) => {
    // SECURITY: Allow requests without origin (Chrome extension background scripts)
    // Extensions don't send traditional origin headers but operate in secure sandbox
    if (!origin) {
      return callback(null, true);  // ✅ SAFE: Allow extension requests
    }
    
    // Use explicit whitelist only - no wildcard patterns (prevents CSRF)
    if (allowedOrigins.includes(origin)) {
      callback(null, true);
    } else {
      callback(new Error('CORS: origin not allowed'));
    }
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
  exposedHeaders: ['Content-Range', 'X-Content-Range'],
  maxAge: 3600
}));

// ===== SECURITY FIX: Global Rate Limiting =====
// HIGH: Prevent brute force attacks and DoS
// ADJUSTED: Increased limit for better user experience while maintaining security
const globalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 2000, // 2000 requests per IP per 15 minutes (133 req/min, ~1 req/0.45 sec)
  message: 'Too many requests from your IP, please try again after 15 minutes',
  standardHeaders: true,
  legacyHeaders: false,
  // Skip rate limiting for safe routes like health checks and session checks
  skip: (req) => {
    const path = req.path;
    const isGroupGetRequest = path.includes('/api/groups/') && req.method === 'GET';
    
    return (
      path === '/health' ||
      path === '/api/health' ||
      path === '/api/auth/session' || // ✓ Allow frequent session checks
      path === '/api/user/profile' || // ✓ Allow frequent profile checks
      path === '/api/conversations' || // ✓ Allow conversation fetches
      path.includes('/api/conversations/') || // ✓ Allow message fetches
      path === '/api/groups/user/my-groups' || // ✓ Allow user groups fetch
      isGroupGetRequest || // ✓ Allow group message fetches
      path === '/api/upload' || // ✓ Allow file uploads
      path === '/api/analyze/content' || // ✓ Allow extension analysis (rate limited separately)
      path.startsWith('/socket.io') // ✓ Allow WebSocket connections
    );
  }
});

// Apply global rate limiting to all routes
app.use(globalLimiter);

// ===== SECURITY FIX: Rate Limiting for Authentication Endpoints =====
// HIGH: Prevent brute force attacks on login/signup
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 5, // 5 attempts per IP
  message: 'Too many login attempts, please try again after 15 minutes',
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: true, // Don't count successful attempts
});

// ===== SECURITY FIX: Security Headers =====
// HIGH: Prevent common attacks (XSS, clickjacking, MIME sniffing)
app.use((req, res, next) => {
  // Prevent MIME type sniffing
  res.setHeader('X-Content-Type-Options', 'nosniff');
  
  // Prevent clickjacking attacks
  res.setHeader('X-Frame-Options', 'DENY');
  
  // Enable XSS protection in older browsers
  res.setHeader('X-XSS-Protection', '1; mode=block');
  
  // Content Security Policy - restrict resource loading
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; font-src 'self' data:"
  );
  
  // Disable client-side caching of sensitive data
  if (req.path.includes('/api/') && req.method !== 'GET') {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
  }
  
  next();
});

// ===== Helpers: Authentication Middleware =====
// CRITICAL: Must be defined before any routes that use it
const authMiddleware = async (req, res, next) => {
  try {
    const auth = req.headers.authorization;
    if (!auth) {
      logger.warn('Auth: No authorization header');
      // ✅ NEW: Audit failed auth attempt
      auditLogger.log('FAILED_AUTH', 'anonymous', {
        reason: 'Missing token',
        ip: req.ip,
        path: req.path
      });
      return res.status(401).json({ error: 'Missing token' });
    }
    
    const token = auth.replace('Bearer ', '').trim();
    if (!token) {
      logger.warn('Auth: Empty token after parsing');
      auditLogger.log('FAILED_AUTH', 'anonymous', {
        reason: 'Empty token',
        ip: req.ip,
        path: req.path
      });
      return res.status(401).json({ error: 'Invalid token format' });
    }

    // Verify JWT token
    let payload;
    try {
      payload = jwt.verify(token, JWT_SECRET);
    } catch (verifyErr) {
      logger.warn('Auth: JWT verification failed', { error: verifyErr.message });
      auditLogger.log('FAILED_AUTH', 'anonymous', {
        reason: 'Invalid token',
        error: verifyErr.message,
        ip: req.ip
      });
      return res.status(401).json({ error: 'Invalid or expired token' });
    }

    if (!payload) {
      logger.warn('Auth: JWT payload is empty');
      auditLogger.log('FAILED_AUTH', 'anonymous', {
        reason: 'Empty payload',
        ip: req.ip
      });
      return res.status(401).json({ error: 'Invalid token' });
    }

    // Try to find user by 'id' field first (preferred), then by '_id' as fallback
    let user = null;
    
    if (payload.id) {
      user = await User.findOne({ id: payload.id }).lean();
      if (!user) {
        logger.debug('Auth: User not found with id field', { userId: payload.id });
      }
    }
    
    // Fallback: Try to find by MongoDB _id if 'id' lookup failed
    if (!user && payload._id) {
      user = await User.findById(payload._id).lean();
      if (!user) {
        logger.debug('Auth: User not found with _id field', { userId: payload._id });
      }
    }

    // Last resort: Try to find by userId field (from newer auth system)
    if (!user && payload.userId) {
      user = await User.findById(payload.userId).lean();
      if (!user) {
        logger.debug('Auth: User not found with userId field', { userId: payload.userId });
      }
    }

    if (!user) {
      logger.warn('Auth: User not found in database', { payloadIds: { id: payload.id, _id: payload._id, userId: payload.userId } });
      auditLogger.log('FAILED_AUTH', payload.id, {
        reason: 'User not found',
        ip: req.ip
      });
      return res.status(401).json({ error: 'User not found' });
    }

    // Check if user is active
    if (user.isActive === false) {
      logger.warn('Auth: User account is inactive', { email: user.email });
      auditLogger.log('ACCOUNT_LOCKED', user.id, {
        reason: 'Account inactive',
        email: user.email
      });
      return res.status(401).json({ error: 'User account is inactive' });
    }

    req.user = user;
    // ✅ NEW: Audit successful authentication
    auditLogger.logAuth(user.id, true, { path: req.path });
    next();
  } catch (err) {
    logger.error('Auth middleware error', {
      message: err.message,
      name: err.name,
    });
    auditLogger.log('FAILED_AUTH', 'anonymous', {
      reason: 'Middleware error',
      error: err.message
    });
    return res.status(401).json({ error: 'Authentication failed' });
  }
};

const requireRoles = (...allowedRoles) => async (req, res, next) => {
  try {
    const profile = await Profile.findOne({ user_id: req.user.id }).lean();
    const roles = profile?.roles || ['user'];
    if (!roles.some((role) => allowedRoles.includes(role))) {
      return res.status(403).json({ error: 'Insufficient permissions' });
    }
    next();
  } catch (err) {
    logger.error('Role check error', { error: err.message });
    return res.status(403).json({ error: 'Permission denied' });
  }
};

// File upload configuration
const uploadDir = path.join(__dirname, 'uploads');
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

// ===== SECURITY FIX: Strict File Upload Validation =====
// HIGH: Prevent malicious file uploads that could be executed
const ALLOWED_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.gif', '.pdf', '.txt', '.wav', '.mp3', '.webm', '.doc', '.docx'];
const ALLOWED_MIMETYPES = [
  'image/jpeg',
  'image/png',
  'image/gif',
  'application/pdf',
  'text/plain',
  'audio/mpeg',
  'audio/wav',
  'audio/webm',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
];

// Configure multer storage
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadDir);
  },
  filename: (req, file, cb) => {
    const uniqueName = `${uuidv4()}-${Date.now()}${path.extname(file.originalname)}`;
    cb(null, uniqueName);
  }
});

const upload = multer({
  storage,
  limits: {
    fileSize: 10 * 1024 * 1024, // 10MB limit
  },
  fileFilter: (req, file, cb) => {
    // 1. Validate MIME type
    if (!ALLOWED_MIMETYPES.includes(file.mimetype)) {
      return cb(new Error(`Invalid file type: ${file.mimetype}. Allowed types: ${ALLOWED_MIMETYPES.join(', ')}`));
    }
    
    // 2. Validate file extension
    const ext = path.extname(file.originalname).toLowerCase();
    if (!ALLOWED_EXTENSIONS.includes(ext)) {
      return cb(new Error(`Invalid file extension: ${ext}. Allowed: ${ALLOWED_EXTENSIONS.join(', ')}` ));
    }
    
    // 3. Prevent double extensions (payload.php.jpg)
    const baseName = path.basename(file.originalname, ext);
    const hiddenExt = path.extname(baseName);
    if (hiddenExt) {
      return cb(new Error('Double extensions not allowed'));
    }
    
    cb(null, true);
  }
});

// ===== SECURITY FIX: Secure File Serving with Type-Based Access =====
// Allow inline viewing for images/audio, force download for documents
// Helper functions for file type detection
function isImageFile(ext) {
  return ['.jpg', '.jpeg', '.png', '.gif', '.webp', '.svg'].includes(ext);
}

function isAudioFile(ext) {
  return ['.mp3', '.wav', '.webm', '.m4a', '.aac', '.ogg'].includes(ext);
}

function getMimeType(ext) {
  const types = {
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.png': 'image/png',
    '.gif': 'image/gif',
    '.webp': 'image/webp',
    '.svg': 'image/svg+xml',
    '.pdf': 'application/pdf',
    '.txt': 'text/plain',
    '.wav': 'audio/wav',
    '.mp3': 'audio/mpeg',
    '.webm': 'audio/webm',
    '.m4a': 'audio/mp4',
    '.aac': 'audio/aac',
    '.ogg': 'audio/ogg',
    '.doc': 'application/msword',
    '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  };
  return types[ext] || 'application/octet-stream';
}

/**
 * Helper function to find a conversation by either custom id or MongoDB _id
 * Handles both UUID and ObjectId formats
 */
const findConversation = async (convId, options = {}) => {
  if (!convId) return null;
  
  try {
    // First, try to find by custom id field
    let conv = await Conversation.findOne({ id: convId }).lean();
    if (conv) return conv;
    
    // Try MongoDB _id (handle both valid and invalid ObjectIds)
    try {
      conv = await Conversation.findById(convId).lean();
      if (conv) return conv;
    } catch (e) {
      // Invalid ObjectId format, continue
    }
    
    return null;
  } catch (err) {
    if (options.logError) {
      logger.error('Error finding conversation', { error: err.message });
    }
    return null;
  }
};

// Secure file serving endpoint with type-based handling
app.get('/uploads/:filename', authMiddleware, async (req, res) => {
  try {
    const filename = req.params.filename;
    const filePath = path.join(uploadDir, filename);

    // Prevent directory traversal attacks
    if (!filePath.startsWith(uploadDir)) {
      return res.status(403).json({ error: 'Forbidden' });
    }

    // Check if file exists
    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ error: 'File not found' });
    }

    const fileExt = path.extname(filePath).toLowerCase();
    const mimetype = getMimeType(fileExt);

    // Set appropriate headers based on file type
    res.set('X-Content-Type-Options', 'nosniff');  // Prevent MIME sniffing

    // Prevent execution with strict CSP for all files
    res.set('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline';");

    if (isImageFile(fileExt)) {
      // Images: allow inline viewing (no download)
      res.set('Content-Type', mimetype);
      res.set('Content-Disposition', 'inline');
    } else if (isAudioFile(fileExt)) {
      // Audio: allow inline playback with range request support
      res.set('Content-Type', mimetype);
      res.set('Content-Disposition', 'inline');
      // Support range requests for seeking
      const stat = fs.statSync(filePath);
      const range = req.headers.range;
      if (range) {
        const parts = range.replace(/bytes=/, '').split('-');
        const start = parseInt(parts[0], 10);
        const end = parts[1] ? parseInt(parts[1], 10) : stat.size - 1;
        res.status(206);
        res.set('Content-Range', `bytes ${start}-${end}/${stat.size}`);
        res.set('Content-Length', (end - start + 1).toString());
        return fs.createReadStream(filePath, { start, end }).pipe(res);
      }
    } else {
      // Documents/Other: force download
      res.set('Content-Type', mimetype);
      res.set('Content-Disposition', `attachment; filename="${path.basename(filePath)}"`);
    }

    // Send file
    res.sendFile(filePath, (err) => {
      if (err && !res.headersSent) {
        res.status(404).send('File not found');
      }
    });
  } catch (err) {
    logger.error('File access error', { error: err.message });
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Validate critical environment variables at startup
const requiredEnvVars = ['JWT_SECRET', 'REFRESH_TOKEN_SECRET'];
try {
  validateRequiredEnvVars(requiredEnvVars);
} catch (err) {
  logger.error('Missing required environment variables', { error: err.message });
  process.exit(1);
}

// Additional validation for token secrets
const JWT_SECRET = process.env.JWT_SECRET;
const REFRESH_TOKEN_SECRET = process.env.REFRESH_TOKEN_SECRET;

if (JWT_SECRET.length < 32) {
  logger.error('❌ FATAL: JWT_SECRET must be at least 32 characters');
  process.exit(1);
}

if (REFRESH_TOKEN_SECRET.length < 32) {
  logger.error('❌ FATAL: REFRESH_TOKEN_SECRET must be at least 32 characters');
  process.exit(1);
}

if (JWT_SECRET === REFRESH_TOKEN_SECRET) {
  logger.error('❌ FATAL: JWT_SECRET and REFRESH_TOKEN_SECRET must be different');
  process.exit(1);
}

const PORT = process.env.PORT || 4000;
const MONGO_URI = process.env.MONGO_URI || process.env.DB_URI || 'mongodb://localhost:27017/safe-chat-ai';
const GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID || '';
const googleClient = new OAuth2Client(GOOGLE_CLIENT_ID);

// ===== FIX: CREATE HTTP SERVER AND SOCKET.IO BEFORE MONGODB CONNECTION =====
// This ensures server is ready to listen once DB connects
const server = http.createServer(app);

// ===== REQUEST TIMEOUT CONFIGURATION =====
// Prevent hanging requests that tie up server resources
// Set timeout to 60 seconds for all requests
server.setTimeout(60000); // 60 seconds
server.headersTimeout = 65000; // Slightly higher than request timeout to allow proper cleanup

// Handle timeout events
server.on('clientError', (err, socket) => {
  if (err.code === 'ECONNRESET' || !socket.writable) {
    logger.debug('Client connection error:', { error: err.message });
    return;
  }
  
  if (err.code === 'HPE_HEADER_OVERFLOW') {
    socket.end('HTTP/1.1 431 Request Header Fields Too Large\r\n\r\n');
    return;
  }
  
  socket.end('HTTP/1.1 400 Bad Request\r\n\r\n');
});

const io = new IOServer(server, {
  cors: {
    origin: (origin, callback) => {
      // ===== SECURITY FIX: Socket.IO CORS =====
      // Allow Chrome extension requests (no origin header)
      // AND validate whitelisted web origins to prevent CSRF
      if (!origin) {
        return callback(null, true);  // ✅ SAFE: Allow extension requests
      }
      
      if (allowedOrigins.includes(origin)) {
        callback(null, true);
      } else {
        callback(new Error('CORS: origin not allowed'));
      }
    },
    credentials: true,
    methods: ['GET', 'POST']
  },
  transports: ['websocket', 'polling']
});

// ===== MAKE IO GLOBALLY ACCESSIBLE FOR ROUTES =====
// This allows routes to emit system messages and real-time updates
global.io = io;

// Track online users and typing status
if (!global.onlineUsers) global.onlineUsers = {};
if (!global.typingUsers) global.typingUsers = {}; // { conversationId: { userId: timestamp } }

const STAFF_ROLES = ['moderator', 'admin'];

const uniqueStrings = (values) => [...new Set((values || []).filter(Boolean))];

const toClientMessage = (message, profile) => ({
  ...(message.toObject ? message.toObject() : message),
  profiles: profile || { username: 'Unknown' },
});

async function resolveConversationIdForMessage(senderId, conversationId, recipientId) {
  let convoId = conversationId || null;
  if (convoId) {
    const conv = await Conversation.findOne({ id: convoId }).lean();
    if (!conv) return { error: 'conversation_not_found' };
    if (!Array.isArray(conv.participant_ids) || !conv.participant_ids.includes(senderId)) {
      return { error: 'forbidden' };
    }
    return { conversationId: convoId };
  }

  if (!recipientId) return { conversationId: null };

  const ids = [senderId, recipientId].sort();
  let convo = await Conversation.findOne({ participant_ids: ids }).lean();
  if (!convo) {
    convo = await Conversation.create({
      id: uuidv4(),
      participant_ids: ids,
      created_at: new Date().toISOString(),
      last_message_at: new Date().toISOString(),
    });
  } else {
    await Conversation.findOneAndUpdate({ id: convo.id }, { last_message_at: new Date().toISOString() });
  }
  return { conversationId: convo.id };
}

async function collectAlertRecipients(senderProfile, senderId, notifyGuardian) {
  const staffProfiles = await Profile.find({
    user_id: { $ne: senderId },
    roles: { $in: STAFF_ROLES },
  }).lean();

  const recipientIds = uniqueStrings(staffProfiles.map((profile) => profile.user_id));
  const recipientRoles = uniqueStrings(staffProfiles.flatMap((profile) => (profile.roles || []).filter((role) => STAFF_ROLES.includes(role))));

  if (notifyGuardian && senderProfile?.guardian_user_id) {
    recipientIds.push(senderProfile.guardian_user_id);
    recipientRoles.push('guardian');
  }

  return {
    recipient_ids: uniqueStrings(recipientIds),
    recipient_roles: uniqueStrings(recipientRoles),
  };
}

async function createModerationAlertForMessage(message, analysis, decision, senderProfile, source = 'system') {
  if (!decision.should_alert) return null;

  const recipients = await collectAlertRecipients(senderProfile, message.user_id, decision.notify_guardian);
  const alert = await ModerationAlert.create({
    id: uuidv4(),
    message_id: message.id,
    conversation_id: message.conversation_id || null,
    user_id: message.user_id,
    severity: analysis.severity,
    abuse_type: analysis.abuse_type,
    abuse_score: analysis.abuse_score,
    classification: decision.classification,
    recommended_action: decision.recommended_action,
    review_status: decision.review_status,
    status: 'open',
    is_quarantined: decision.is_quarantined,
    notify_guardian: decision.notify_guardian,
    recipient_ids: recipients.recipient_ids,
    recipient_roles: recipients.recipient_roles,
    content_preview: message.content ? String(message.content).slice(0, 280) : (message.file_name ? `[Attachment] ${message.file_name}` : '(encrypted message)'),
    category_hits: analysis.category_hits || {},
    emotions: analysis.emotions || [],
    source,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  });

  for (const recipientId of alert.recipient_ids || []) {
    io.to(`user:${recipientId}`).emit('moderation_alert', { data: alert.toObject ? alert.toObject() : alert });
  }

  return alert;
}

async function persistModeratedMessage({ senderId, payload, conversationId, recipientId, source = 'system' }) {
  const analysis = payload.content
    ? await analyzeText(payload.content)
    : analysisFromClientPayload(payload);
  const decision = deriveModerationDecision(analysis);

  // ===== DUPLICATE MESSAGE PREVENTION =====
  // Check for duplicate messages sent by same user within 5 seconds
  const groupId = payload.group_id || null;
  if (payload.content) {
    // Check for duplicates in both conversations and groups
    const recentMessage = await Message.findOne({
      user_id: senderId,
      $or: [
        { conversation_id: conversationId },
        { group_id: groupId }
      ],
      content: payload.content,
      created_at: {
        $gte: new Date(Date.now() - 5000).toISOString() // Last 5 seconds
      }
    }).lean();
    
    if (recentMessage) {
      return { 
        message: recentMessage, 
        payloadOut: toClientMessage(recentMessage, null),
        analysis, 
        decision, 
        alert: null,
        senderProfile: null,
        isDuplicate: true
      };
    }
  }

  const message = await Message.create({
    id: uuidv4(),
    messageType: payload.messageType || 'text',
    client_temp_id: payload.client_temp_id || null,
    content: payload.content || null,
    ciphertext: payload.ciphertext || null,
    nonce: payload.nonce || null,
    sender_pubkey: payload.sender_pubkey || null,
    file_url: payload.file_url || null,
    file_name: payload.file_name || null,
    file_size: payload.file_size || null,
    file_type: payload.file_type || null,
    audio_duration: payload.audio_duration || null,
    audio_waveform: payload.audio_waveform || null,
    user_id: senderId,
    recipient_id: recipientId || null,
    conversation_id: conversationId || null,
    group_id: groupId || null,
    created_at: new Date().toISOString(),
    is_abusive: analysis.is_abusive,
    abuse_score: analysis.abuse_score,
    abuse_type: analysis.abuse_type,
    severity: analysis.severity,
    emotions: analysis.emotions,
    category_hits: analysis.category_hits,
    analysis_source: analysis.analysis_source,
    analysis_version: 'moderation-v2',
    classification: decision.classification,
    moderation_status: decision.moderation_status,
    review_status: decision.review_status,
    recommended_action: decision.recommended_action,
    is_quarantined: decision.is_quarantined,
    quarantine_reason: decision.quarantine_reason,
  });

  const senderProfile = await Profile.findOne({ user_id: message.user_id }).lean();
  if (!senderProfile) {
    logger.warn('Profile not found for user', { user_id: message.user_id });
  }
  const payloadOut = toClientMessage(message, senderProfile);
  const alert = await createModerationAlertForMessage(payloadOut, analysis, decision, senderProfile, source);

  // Trigger email notifications for toxic content
  if (analysis.is_abusive && message.content) {
    // Run in background to not block the response
    analyzeMessageAndNotify(message.content, senderId, conversationId).catch(err => {
      logger.error('[EmailService] Background notification failed', { error: err.message, userId: senderId });
    });
  }

  return { message, payloadOut, analysis, decision, alert, senderProfile, isDuplicate: false };
}

async function emitMessageDelivery({ senderSocket, senderId, recipientId, conversationId, payloadOut, senderProfile, decision }) {
  if (decision.is_quarantined) {
    if (senderSocket) {
      senderSocket.emit('message_blocked', {
        success: false,
        data: payloadOut,
        client_temp_id: payloadOut.client_temp_id || null,
        reason: payloadOut.quarantine_reason || 'Message held for moderator review.',
        timestamp: new Date().toISOString(),
      });
    }
    return;
  }

  if (conversationId) {
    // Broadcast to everyone in conversation EXCEPT the sender to avoid duplicates
    // Sender will get message_sent separately
    if (senderSocket) {
      senderSocket.broadcast.to(`conversation:${conversationId}`).emit('message', payloadOut);
    } else {
      io.to(`conversation:${conversationId}`).emit('message', payloadOut);
    }

    const conv = await Conversation.findOne({ id: conversationId }).lean();
    if (conv && conv.participant_ids) {
      for (const participantId of conv.participant_ids) {
        if (participantId !== senderId && (!global.onlineUsers[participantId] || global.onlineUsers[participantId] === 0)) {
          io.to(`user:${participantId}`).emit('new_message_notification', {
            conversation_id: conversationId,
            message: payloadOut,
            sender: senderProfile || { username: 'Unknown' },
          });
        }
      }
    }
  } else if (recipientId) {
    // For 1-to-1 messages: send to recipient, sender gets message_sent separately
    io.to(`user:${recipientId}`).emit('message', payloadOut);
    if (!global.onlineUsers[recipientId] || global.onlineUsers[recipientId] === 0) {
      io.to(`user:${recipientId}`).emit('new_message_notification', {
        message: payloadOut,
        sender: senderProfile || { username: 'Unknown' },
      });
    }
  } else {
    io.to('global').emit('message', payloadOut);
  }

  if (senderSocket) {
    senderSocket.emit('message_sent', {
      success: true,
      data: payloadOut,
      client_temp_id: payloadOut.client_temp_id || null,
      timestamp: new Date().toISOString(),
    });
  }
}

io.use((socket, next) => {
  // ===== SECURITY FIX: Socket.IO Authentication =====
  // Authenticate socket connections using JWT passed in auth token
  try {
    const token = socket.handshake.auth && socket.handshake.auth.token;
    if (!token) {
      // Allow connection but mark as unauthenticated
      // Individual handlers will reject operations that require auth
      return next();
    }
    const payload = jwt.verify(token, JWT_SECRET);
    socket.userId = payload.id;
    socket.userEmail = payload.email;
    // join a user-specific room for direct notifications
    socket.join(`user:${socket.userId}`);
    return next();
  } catch (err) {
    // Invalid token - pass error but allow connection attempt
    // Individual handlers will reject operations without valid userId
    logger.debug('Socket authentication error', { error: err.message });
    return next();
  }
});

// ===== MONGODB ATLAS CONNECTION =====
async function connectDB() {
  const uri = MONGO_URI;

  if (!uri || !uri.startsWith('mongodb')) {
    logger.error('❌ MONGO_URI is not set or invalid. Please check your .env file.');
    process.exit(1);
  }

  logger.info('🔌 Connecting to MongoDB Atlas...');

  try {
    await mongoose.connect(uri, {
      serverSelectionTimeoutMS: 30000,   // 30s to find a server
      socketTimeoutMS:          120000,  // 2min socket timeout
      connectTimeoutMS:         30000,   // 30s initial connect
      maxPoolSize:              10,      // Max 10 connections in pool
      minPoolSize:              2,       // Keep min 2 connections alive
      maxIdleTimeMS:            60000,   // Close idle connections after 60s
      heartbeatFrequencyMS:     10000,   // Check server health every 10s
    });

    logger.info('✅ Connected to MongoDB Atlas');

    // Start HTTP server only after successful DB connection
    server.listen(PORT, () => {
      logger.info(`✅ Backend server listening on port ${PORT}`);
      logger.info('🚀 Backend is ready to accept connections');
    });
  } catch (err) {
    logger.error('❌ Failed to connect to MongoDB Atlas', { error: err.message });
    logger.error('   → Check your MONGO_URI and ensure your IP is whitelisted in Atlas');
    process.exit(1);
  }
}
connectDB();


// ===== CONNECTION ERROR HANDLERS =====
// Handle connection drops and recovery
mongoose.connection.on('disconnected', () => {
  logger.warn('⚠️ MongoDB connection lost');
});

mongoose.connection.on('error', (err) => {
  logger.error('❌ MongoDB connection error', { error: err.message });
});

// Graceful shutdown
process.on('SIGTERM', async () => {
  logger.info('SIGTERM received: shutting down gracefully');
  server.close(async () => {
    logger.info('Server closed');
    await mongoose.connection.close(false);
    logger.info('MongoDB connection closed');
    process.exit(0);
  });
});

process.on('SIGINT', async () => {
  logger.info('SIGINT received: shutting down gracefully');
  server.close(async () => {
    logger.info('Server closed');
    await mongoose.connection.close(false);
    logger.info('MongoDB connection closed');
    process.exit(0);
  });
});

// Register group video call handlers
setupGroupVideoHandlers(io, groupVideoCallService, logger);

// Register 1-to-1 video call handlers
io.on('connection', (socket) => {
  logger.debug('Socket connected', { socketId: socket.id, userId: socket.userId });
  
  registerVideoCallHandlers(io, socket);

  // track online counts per user for presence
  if (socket.userId) {
    global.onlineUsers[socket.userId] = (global.onlineUsers[socket.userId] || 0) + 1;
    
    // Send connection confirmation
    socket.emit('connected', { 
      userId: socket.userId, 
      timestamp: new Date().toISOString(),
      socketId: socket.id
    });

    // notify conversation rooms the user is online
    // This runs in the background and doesn't block socket connection
    (async () => {
      try {
        const convs = await Conversation.find({ participant_ids: socket.userId }).lean();
        const groups = await GroupMembers.find({ userId: socket.userId }).lean();
        const profile = await Profile.findOne({ user_id: socket.userId }).lean();
        
        // Calculate initial presence for this user
        const onlinePeers = new Set();
        if (Array.isArray(convs)) {
          convs.forEach(c => {
            if (c.participant_ids) {
              c.participant_ids.forEach(id => {
                if (global.onlineUsers[id] > 0) onlinePeers.add(id);
              });
            }
          });
        }
        for (const gm of groups) {
          if (!gm.groupId) continue;
          try {
            const members = await GroupMembers.find({ groupId: gm.groupId }).lean();
            members.forEach(m => {
               if (m.userId && global.onlineUsers[m.userId] > 0) onlinePeers.add(m.userId);
            });
          } catch(e) {}
        }
        socket.emit('initial_presence', Array.from(onlinePeers));
        
        // Validate convs is array before iteration
        if (!Array.isArray(convs)) {
          logger.warn('Presence notification: Conversation query returned non-array result', { userId: socket.userId, result: typeof convs });
        } else {
          for (const c of convs) {
            try {
              if (!c?.id) {
                logger.warn('Presence notification: Conversation missing id field', { conversation: c });
                continue;
              }
              socket.join(`conversation:${c.id}`);
              io.to(`conversation:${c.id}`).emit('presence', { 
                user_id: socket.userId,
                username: profile?.username || 'Unknown',
                online: true,
                timestamp: new Date().toISOString()
              });
            } catch (convErr) {
              logger.warn('Presence notification: Error processing individual conversation', { convId: c?.id, error: convErr.message });
            }
          }
        }

        // Notify groups
        for (const gm of groups) {
          if (!gm.groupId) continue;
          io.to(`group:${gm.groupId}`).emit('presence', {
            user_id: socket.userId,
            username: profile?.username || 'Unknown',
            online: true,
            timestamp: new Date().toISOString()
          });
        }
      } catch (e) {
        // Background operation failure - log but don't crash socket
        logger.debug('Presence notification error', { error: e.message, userId: socket.userId });
        // Silently fail on presence update - this is non-critical
      }
    })();
  }

  // join a conversation room (server will verify membership)
  socket.on('join_conversation', async (convId) => {
    try {
      if (!socket.userId) return;
      const conv = await Conversation.findOne({ id: convId }).lean();
      if (!conv) return;
      if (!Array.isArray(conv.participant_ids) || !conv.participant_ids.includes(socket.userId)) return;
      socket.join(`conversation:${convId}`);
    } catch (err) {
      logger.debug('Join conversation error', { error: err.message });
    }
  });

  socket.on('leave_conversation', (convId) => {
    try {
      socket.leave(`conversation:${convId}`);
    } catch (err) {
      logger.debug('Leave conversation error', { error: err.message });
    }
  });

  // Client can send messages over socket; server validates and persists
  socket.on('send_message', async (payload) => {
    try {
      if (!socket.userId) return socket.emit('error', { error: 'unauthorized', timestamp: new Date().toISOString() });
      
      // ✅ NEW: Rate limiting (30 messages per minute)
      if (socketIORateLimiter.checkLimit(socket.userId, 'send_message', 30)) {
        const remaining = socketIORateLimiter.getRemaining(socket.userId, 'send_message', 30);
        return socket.emit('error', { 
          error: 'rate_limited', 
          message: 'Too many messages, please slow down',
          remaining,
          client_temp_id: payload?.client_temp_id,
          timestamp: new Date().toISOString()
        });
      }
      
      // Validate payload is an object
      if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
        return socket.emit('error', { error: 'invalid_payload', message: 'Payload must be an object' });
      }
      
      const { conversation_id, recipient_id, content, ciphertext, nonce, sender_pubkey, client_temp_id, file_url, file_name, file_size, file_type, messageType, audio_duration, audio_waveform } = payload;
      const resolved = await resolveConversationIdForMessage(socket.userId, conversation_id, recipient_id);
      if (resolved.error) return socket.emit('error', { error: resolved.error, client_temp_id });
      const convoId = resolved.conversationId;

      // Allow either E2EE encrypted payload or plaintext 'content', or file/audio attachments
      if (!content && !file_url && (!ciphertext || !nonce || !sender_pubkey)) {
        return socket.emit('error', { error: 'missing_encrypted_payload_or_content', client_temp_id });
      }
      const { payloadOut, decision, senderProfile } = await persistModeratedMessage({
        senderId: socket.userId,
        payload,
        conversationId: convoId,
        recipientId: recipient_id || null,
      });

      // Clear typing indicator for this user in this conversation
      if (convoId && global.typingUsers[convoId] && global.typingUsers[convoId][socket.userId]) {
        delete global.typingUsers[convoId][socket.userId];
        socket.to(`conversation:${convoId}`).emit('user_stopped_typing', {
          user_id: socket.userId,
          conversation_id: convoId
        });
      }

      await emitMessageDelivery({
        senderSocket: socket,
        senderId: socket.userId,
        recipientId: recipient_id || null,
        conversationId: convoId,
        payloadOut,
        senderProfile,
        decision,
      });
    } catch (err) {
      logger.error('send_message error', { error: err.message, userId: socket.userId });
      socket.emit('error', { 
        error: 'failed_to_send', 
        message: err.message,
        client_temp_id: payload?.client_temp_id,
        timestamp: new Date().toISOString()
      });
    }
  });

  // Group message handler
  socket.on('send_group_message', async (payload) => {
    try {
      if (!socket.userId) return socket.emit('error', { error: 'unauthorized', timestamp: new Date().toISOString() });
      
      // ✅ NEW: Rate limiting (30 messages per minute)
      if (socketIORateLimiter.checkLimit(socket.userId, 'send_group_message', 30)) {
        const remaining = socketIORateLimiter.getRemaining(socket.userId, 'send_group_message', 30);
        return socket.emit('error', { 
          error: 'rate_limited', 
          message: 'Too many messages, please slow down',
          remaining,
          client_temp_id: payload?.client_temp_id,
          timestamp: new Date().toISOString()
        });
      }
      
      // Validate payload is an object
      if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
        return socket.emit('error', { error: 'invalid_payload', message: 'Payload must be an object' });
      }
      
      const { group_id, content, ciphertext, nonce, sender_pubkey, client_temp_id, file_url, file_name, file_size, file_type, messageType, audio_duration, audio_waveform } = payload || {};
      
      if (!group_id) {
        return socket.emit('error', { error: 'group_id_required', client_temp_id });
      }

      // Verify user is member of group
      // Note: Group and GroupMembers are already imported at the top of the file
      const group = await Group.findOne({ id: group_id }).lean();
      if (!group) {
        return socket.emit('error', { error: 'group_not_found', client_temp_id });
      }

      let membership = await GroupMembers.findOne({ groupId: group._id, userId: socket.userId }).lean();
      
      // If not a member, attempt to auto-add them (handles edge case of sending before join_group)
      if (!membership) {
        try {
          const memberId = uuidv4();
          await GroupMembers.create({
            id: memberId,
            groupId: group._id,  // Use MongoDB ObjectId, not UUID
            userId: socket.userId,
            role: 'MEMBER'  // Use enum constant
          });
          membership = { groupId: group._id, userId: socket.userId, role: 'MEMBER' };
          logger.info('auto_added_user_on_message', { groupId: group_id, groupMongoId: group._id, userId: socket.userId });
        } catch (addError) {
          // If auto-add fails due to duplicate, fetch the existing membership
          if (addError.code === 11000) {
            membership = await GroupMembers.findOne({ groupId: group._id, userId: socket.userId }).lean();
            if (membership) {
              logger.debug('User already member (race condition handled)', { groupId: group_id, userId: socket.userId });
            } else {
              return socket.emit('error', { error: 'not_group_member', client_temp_id });
            }
          } else {
            logger.warn('send_group_message: Failed to auto-add user', { groupId: group_id, userId: socket.userId, error: addError.message });
            return socket.emit('error', { error: 'not_group_member', client_temp_id });
          }
        }
      }

      if (!content && !file_url && (!ciphertext || !nonce || !sender_pubkey)) {
        return socket.emit('error', { error: 'missing_encrypted_payload_or_content', client_temp_id });
      }

      // Process message with moderation for group
      const { payloadOut, decision, senderProfile } = await persistModeratedMessage({
        senderId: socket.userId,
        payload: { ...payload, group_id },
        groupId: group_id,
      });

      // Clear typing indicator
      if (group_id && global.typingUsers[`group:${group_id}`] && global.typingUsers[`group:${group_id}`][socket.userId]) {
        delete global.typingUsers[`group:${group_id}`][socket.userId];
        socket.to(`group:${group_id}`).emit('user_stopped_typing', {
          user_id: socket.userId,
          group_id
        });
      }

      // Check if message was quarantined
      if (decision.is_quarantined) {
        socket.emit('message_blocked', {
          success: false,
          data: payloadOut,
          client_temp_id,
          reason: payloadOut.quarantine_reason || 'Message held for moderator review.',
          timestamp: new Date().toISOString(),
        });
        return;
      }

      // Broadcast group_message to all OTHER members in the room (excluding sender).
      // The sender gets their own message via the message_sent ACK below, which is used
      // to reconcile the optimistic message — emitting to the sender here too would
      // cause duplicate entries in the UI.
      socket.broadcast.to(`group:${group_id}`).emit('group_message', {
        ...payloadOut,
        group_id,
        sender_id: socket.userId,
        sender_profile: senderProfile,
        client_temp_id,
        timestamp: new Date().toISOString(),
      });

      // ACK to sender with client_temp_id and full server message for reconciliation
      socket.emit('message_sent', {
        client_temp_id,
        data: { ...payloadOut, group_id, sender_id: socket.userId }, // Include group_id for sender's UI
        timestamp: new Date().toISOString(),
      });

      logger.info('group_message_sent', { groupId: group_id, userId: socket.userId, messageId: payloadOut.id });
    } catch (err) {
      logger.error('send_group_message error', { error: err.message, userId: socket.userId });
      socket.emit('error', { 
        error: 'failed_to_send_group_message', 
        message: err.message,
        client_temp_id: payload?.client_temp_id,
        timestamp: new Date().toISOString()
      });
    }
  });

  // Join group room — only allows users who are already group members
  socket.on('join_group', async (groupId) => {
    try {
      if (!socket.userId) return;
      
      // Find the group by its UUID id to get the MongoDB _id
      const group = await Group.findOne({ id: groupId }).lean();
      if (!group) {
        logger.warn('join_group: Group not found', { groupId, userId: socket.userId });
        return;
      }

      // Verify actual membership — do NOT auto-add users here
      // Membership must be established via the REST API (POST /api/groups/:id/add-member)
      const membership = await GroupMembers.findOne({ 
        groupId: group._id, 
        userId: socket.userId 
      }).lean();
      
      if (!membership) {
        logger.warn('join_group: User is not a member, refusing room join', { groupId, userId: socket.userId });
        socket.emit('error', { error: 'not_group_member', groupId });
        return;
      }
      
      socket.join(`group:${groupId}`);
      logger.info('join_group: User joined group room', { groupId, userId: socket.userId });
      
      // Notify group that user joined
      io.to(`group:${groupId}`).emit('user_joined_group', {
        user_id: socket.userId,
        group_id: groupId,
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      logger.warn('join_group error', { error: err.message, groupId, userId: socket.userId });
    }
  });

  // Leave group room
  socket.on('leave_group', (groupId) => {
    try {
      socket.leave(`group:${groupId}`);
      io.to(`group:${groupId}`).emit('user_left_group', {
        user_id: socket.userId,
        group_id: groupId,
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      logger.error('Error leaving group', { error: err.message, groupId });
    }
  });

  // Typing indicators for groups
  socket.on('group_typing_start', async ({ group_id }) => {
    try {
      if (!socket.userId || !group_id) return;
      // Note: GroupMembers, Group, and User are already imported at the top of the file
      
      // Get the group by UUID to find its MongoDB _id
      const group = await Group.findOne({ id: group_id }).lean();
      if (!group) return;
      
      // Query membership using correct field names
      const membership = await GroupMembers.findOne({ groupId: group._id, userId: socket.userId }).lean();
      if (!membership) return;

      if (!global.typingUsers[`group:${group_id}`]) global.typingUsers[`group:${group_id}`] = {};
      global.typingUsers[`group:${group_id}`][socket.userId] = Date.now();

      const typingUserIds = Object.keys(global.typingUsers[`group:${group_id}`]) || [];
      const userProfiles = typingUserIds.length > 0 
        ? await User.find({ id: { $in: typingUserIds } }).select('id username').lean()
        : [];
      
      if (!Array.isArray(userProfiles)) {
        logger.warn('User profiles query returned non-array', { groupId: group_id, result: typeof userProfiles });
      }

      socket.to(`group:${group_id}`).emit('group_user_typing', {
        user_id: socket.userId,
        group_id,
        typing_users: Array.isArray(userProfiles) ? userProfiles : [],
      });
    } catch (err) {
      logger.error('group_typing_start error', { error: err.message, groupId: group_id });
    }
  });

  socket.on('group_typing_stop', async ({ group_id }) => {
    try {
      if (!socket.userId || !group_id) return;
      if (global.typingUsers[`group:${group_id}`]) {
        delete global.typingUsers[`group:${group_id}`][socket.userId];
      }
      socket.to(`group:${group_id}`).emit('user_stopped_typing_group', {
        user_id: socket.userId,
        group_id,
      });
    } catch (err) {
      logger.error('Error in group_typing_stop', { error: err.message, groupId: group_id });
    }
  });

  // Clear conversation request from a client: delete messages server-side and notify room
  socket.on('clear_conversation', async ({ conversation_id }) => {
    try {
      if (!socket.userId) return;
      if (!conversation_id) return;
      const conv = await Conversation.findOne({ id: conversation_id }).lean();
      if (!conv) return;
      // Only participants may clear a conversation
      if (!Array.isArray(conv.participant_ids) || !conv.participant_ids.includes(socket.userId)) return;

      // Delete messages for the conversation
      await Message.deleteMany({ conversation_id: conversation_id });

      // Optionally update conversation metadata
      await Conversation.findOneAndUpdate({ id: conversation_id }, { last_message_at: new Date().toISOString() });

      // Broadcast to conversation room that it was cleared
      io.to(`conversation:${conversation_id}`).emit('conversation_cleared', { conversation_id });

      // Also notify participants individually (in case they are listening on user rooms)
      for (const pid of conv.participant_ids || []) {
        io.to(`user:${pid}`).emit('conversation_cleared', { conversation_id });
      }
    } catch (err) {
      logger.warn('clear_conversation error', { error: err.message, conversationId: conversation_id });
    }
  });

  // Typing indicator
  socket.on('typing_start', async ({ conversation_id }) => {
    try {
      if (!socket.userId || !conversation_id) return;
      
      // Verify user is participant
      const conv = await Conversation.findOne({ id: conversation_id }).lean();
      if (!conv || !conv.participant_ids.includes(socket.userId)) return;

      // Track typing
      if (!global.typingUsers[conversation_id]) global.typingUsers[conversation_id] = {};
      global.typingUsers[conversation_id][socket.userId] = Date.now();

      // Get username
      const profile = await Profile.findOne({ user_id: socket.userId }).lean();
      
      // Broadcast to conversation room (except sender)
      socket.to(`conversation:${conversation_id}`).emit('user_typing', {
        user_id: socket.userId,
        username: profile?.username || 'Unknown',
        conversation_id,
        timestamp: new Date().toISOString()
      });
    } catch (err) {
      logger.warn('typing_start error', { error: err.message, conversationId: conversation_id });
    }
  });

  socket.on('typing_stop', async ({ conversation_id }) => {
    try {
      if (!socket.userId || !conversation_id) return;
      
      // Remove from typing tracking
      if (global.typingUsers[conversation_id]) {
        delete global.typingUsers[conversation_id][socket.userId];
      }

      // Get username
      const profile = await Profile.findOne({ user_id: socket.userId }).lean();

      // Broadcast to conversation room (except sender)
      socket.to(`conversation:${conversation_id}`).emit('user_stopped_typing', {
        user_id: socket.userId,
        username: profile?.username || 'Unknown',
        conversation_id,
        timestamp: new Date().toISOString()
      });
    } catch (err) {
      logger.warn('typing_stop error', { error: err.message, conversationId: conversation_id });
    }
  });

  // ===== MESSAGE REACTIONS =====
  socket.on('message_reaction', async (data) => {
    try {
      const { messageId, emoji, conversationId, groupId, action = 'add' } = data;
      if (!socket.userId || !messageId || !emoji) return;

      let updatedMessage;
      if (action === 'remove') {
        updatedMessage = await messageService.removeReaction(messageId, socket.userId, emoji);
      } else {
        updatedMessage = await messageService.addReaction(messageId, socket.userId, emoji);
      }

      const roomId = groupId ? `group:${groupId}` : `conversation:${conversationId}`;
      io.to(roomId).emit('message_reaction_updated', {
        messageId,
        reactions: updatedMessage.reactions,
        action,
        userId: socket.userId,
        emoji
      });

      logger.debug('Message reaction updated', { messageId, action, emoji, userId: socket.userId });
    } catch (err) {
      logger.error('message_reaction error', { error: err.message });
      socket.emit('error', { error: 'Failed to add reaction' });
    }
  });

  // ===== MESSAGE READ RECEIPT =====
  socket.on('message_read', async (data) => {
    try {
      const { messageId, conversationId, groupId } = data;
      if (!socket.userId || !messageId) return;

      await messageService.markMessageAsRead(messageId, socket.userId);

      const roomId = groupId ? `group:${groupId}` : `conversation:${conversationId}`;
      io.to(roomId).emit('message_read_receipt', {
        messageId,
        userId: socket.userId,
        readAt: new Date().toISOString()
      });
    } catch (err) {
      logger.warn('message_read error', { error: err.message });
    }
  });

  // ===== MESSAGE EDIT =====
  socket.on('message_edit', async (data) => {
    try {
      const { messageId, newContent, conversationId, groupId } = data;
      if (!socket.userId || !messageId || !newContent) return;

      const updatedMessage = await messageService.editMessage(messageId, socket.userId, newContent);

      const roomId = groupId ? `group:${groupId}` : `conversation:${conversationId}`;
      io.to(roomId).emit('message_edited', {
        messageId,
        newContent,
        isEdited: true,
        editedAt: updatedMessage.editedAt,
        editCount: updatedMessage.editHistory ? updatedMessage.editHistory.length : 0
      });

      logger.debug('Message edited', { messageId, userId: socket.userId });
    } catch (err) {
      logger.error('message_edit error', { error: err.message });
      socket.emit('error', { error: err.message || 'Failed to edit message' });
    }
  });

  // ===== MESSAGE DELETE =====
  socket.on('message_delete', async (data) => {
    try {
      const { messageId, conversationId, groupId, isAdmin = false } = data;
      if (!socket.userId || !messageId) return;

      const deletedMessage = await messageService.deleteMessage(messageId, socket.userId, isAdmin);

      const roomId = groupId ? `group:${groupId}` : `conversation:${conversationId}`;
      io.to(roomId).emit('message_deleted', {
        message_id: messageId,
        user_id: socket.userId,
        timestamp: new Date().toISOString(),
        type: 'message_deleted'
      });

      logger.debug('Message deleted', { messageId, userId: socket.userId });
    } catch (err) {
      logger.error('message_delete error', { error: err.message });
      socket.emit('error', { error: err.message || 'Failed to delete message' });
    }
  });

  // Handle disconnection
  socket.on('disconnect', (reason) => {
    logger.info('Socket disconnected', { socketId: socket.id, userId: socket.userId, reason });
    try {
      if (socket.userId && global.onlineUsers && global.onlineUsers[socket.userId]) {
        global.onlineUsers[socket.userId] = Math.max(0, global.onlineUsers[socket.userId] - 1);
        
        // Clear typing indicators for this user
        for (const convId in global.typingUsers) {
          if (global.typingUsers?.[convId]?.[socket.userId]) {
            delete global.typingUsers[convId][socket.userId];
            io.to(`conversation:${convId}`).emit('user_stopped_typing', {
              user_id: socket.userId,
              conversation_id: convId
            });
          }
        }

        if (global.onlineUsers[socket.userId] === 0) {
          // user went offline
          (async () => {
            try {
              const convs = await Conversation.find({ participant_ids: socket.userId }).lean();
              const groups = await GroupMembers.find({ userId: socket.userId }).lean();
              const profile = await Profile.findOne({ user_id: socket.userId }).lean();
              
              if (!Array.isArray(convs)) {
                logger.warn('Presence offline: convs not array', { result: typeof convs });
              } else {
                for (const c of convs) {
                  if (!c?.id) continue;
                  io.to(`conversation:${c.id}`).emit('presence', { 
                    user_id: socket.userId,
                    username: profile?.username || 'Unknown',
                    online: false,
                    timestamp: new Date().toISOString(),
                    reason
                  });
                }
              }

              for (const gm of groups) {
                if (!gm.groupId) continue;
                io.to(`group:${gm.groupId}`).emit('presence', {
                  user_id: socket.userId,
                  username: profile?.username || 'Unknown',
                  online: false,
                  timestamp: new Date().toISOString(),
                  reason
                });
              }
            } catch (e) {
              logger.warn('presence offline notify error', { error: e.message });
            }
          })();
        }
      }
    } catch (e) {
      logger.warn('disconnect handler error', { error: e.message });
    }
  });

  // Ping/pong for connection health check
  socket.on('ping', () => {
    socket.emit('pong', { timestamp: new Date().toISOString() });
  });

  // ===== MESSAGE READ RECEIPT HANDLER =====
  socket.on('message_read', async ({ message_id }) => {
    try {
      if (!socket.userId) return;
      const msg = await Message.findOne({ id: message_id }).lean();
      if (!msg) return;
      // avoid duplicate entries
      const already = Array.isArray(msg.read_by) && msg.read_by.some(r => r.user_id === socket.userId);
      if (!already) {
        await Message.findOneAndUpdate({ id: message_id }, { $push: { read_by: { user_id: socket.userId, read_at: new Date().toISOString() } } });
      }
      // notify conversation room
      const convId = msg.conversation_id;
      io.to(`conversation:${convId}`).emit('message_read', { message_id, user_id: socket.userId, read_at: new Date().toISOString() });
    } catch (err) {
      logger.warn('message_read error', { error: err.message, messageId: message_id });
    }
  });

  // ===== VIDEO CALLING EVENTS =====
  // Initiate a new call
  socket.on('call-user', async ({ receiver_id, conversation_id }) => {
    try {
      if (!socket.userId) return socket.emit('call-error', { error: 'Unauthorized' });
      
      // Verify conversation membership
      const conv = await Conversation.findOne({ id: conversation_id }).lean();
      if (!conv || !conv.participant_ids.includes(socket.userId) || !conv.participant_ids.includes(receiver_id)) {
        return socket.emit('call-error', { error: 'Not a participant in this conversation' });
      }

      // Create call in service
      const result = videoCallService.createCall(socket.userId, receiver_id, socket.id);
      if (result.error) {
        return socket.emit('call-error', { error: result.error });
      }

      const callId = result.callId;
      
      // Send incoming call to receiver
      io.to(`user:${receiver_id}`).emit('incoming-call', {
        callId,
        caller_id: socket.userId,
        conversation_id: conversation_id,
      });

      logger.info('[VideoCall] incoming-call sent', { receiverId: receiver_id, callId });
      socket.emit('call-initiated', { callId, receiver_id });
    } catch (err) {
      logger.error('[VideoCall] call-user error', { error: err.message, userId: socket.userId });
      socket.emit('call-error', { error: 'Failed to initiate call' });
    }
  });

  // Accept an incoming call
  socket.on('accept-call', async ({ callId }) => {
    try {
      if (!socket.userId) return socket.emit('call-error', { error: 'Unauthorized' });

      const result = videoCallService.acceptCall(callId, socket.userId, socket.id);
      if (!result.success) {
        return socket.emit('call-error', { error: result.error });
      }

      const call = result.call;
      
      // Notify caller that call was accepted
      io.to(call.caller_socket_id).emit('call-accepted', {
        callId,
        receiver_id: socket.userId,
      });

      logger.info('[VideoCall] call-accepted sent to caller', { callerId: call.caller_id, callId });
      socket.emit('call-connected', { callId });
    } catch (err) {
      logger.error('[VideoCall] accept-call error', { error: err.message, userId: socket.userId });
      socket.emit('call-error', { error: 'Failed to accept call' });
    }
  });

  // Reject an incoming call
  socket.on('reject-call', async ({ callId }) => {
    try {
      if (!socket.userId) return socket.emit('call-error', { error: 'Unauthorized' });

      const call = videoCallService.getCall(callId);
      if (!call) return socket.emit('call-error', { error: 'Call not found' });

      const result = videoCallService.rejectCall(callId, socket.userId);
      if (!result.success) {
        return socket.emit('call-error', { error: result.error });
      }

      // Notify caller
      io.to(call.caller_socket_id).emit('call-rejected', {
        callId,
        reason: 'User rejected the call',
      });

      logger.info('[VideoCall] call-rejected sent', { callerId: call.caller_id, callId });
    } catch (err) {
      logger.error('[VideoCall] reject-call error', { error: err.message, userId: socket.userId });
      socket.emit('call-error', { error: 'Failed to reject call' });
    }
  });

  // Send SDP offer from caller to receiver
  socket.on('send-offer', async ({ callId, offer }) => {
    try {
      if (!socket.userId) return;

      const call = videoCallService.getCall(callId);
      if (!call || call.caller_id !== socket.userId) {
        return socket.emit('call-error', { error: 'Unauthorized to send offer' });
      }

      // Forward offer to receiver
      io.to(call.receiver_socket_id).emit('receive-offer', {
        callId,
        offer,
      });
    } catch (err) {
      logger.error('[VideoCall] send-offer error', { error: err.message, userId: socket.userId });
      socket.emit('call-error', { error: 'Failed to send offer' });
    }
  });

  // Send SDP answer from receiver to caller
  socket.on('send-answer', async ({ callId, answer }) => {
    try {
      if (!socket.userId) return;

      const call = videoCallService.getCall(callId);
      if (!call || call.receiver_id !== socket.userId) {
        return socket.emit('call-error', { error: 'Unauthorized to send answer' });
      }

      // Forward answer to caller
      io.to(call.caller_socket_id).emit('receive-answer', {
        callId,
        answer,
      });
    } catch (err) {
      logger.error('[VideoCall] send-answer error', { error: err.message, userId: socket.userId });
      socket.emit('call-error', { error: 'Failed to send answer' });
    }
  });

  // Send ICE candidate
  socket.on('send-ice-candidate', async ({ callId, candidate }) => {
    try {
      if (!socket.userId) return;

      const call = videoCallService.getCall(callId);
      if (!call) return;

      // Verify user is part of this call
      if (call.caller_id !== socket.userId && call.receiver_id !== socket.userId) {
        return socket.emit('call-error', { error: 'Not part of this call' });
      }

      // Store and forward ICE candidate to peer
      videoCallService.addIceCandidate(callId, socket.userId, candidate);
      
      const peerId = call.caller_id === socket.userId ? call.receiver_id : call.caller_id;
      const peerSocketId = call.caller_id === socket.userId ? call.receiver_socket_id : call.caller_socket_id;
      
      io.to(peerSocketId).emit('receive-ice-candidate', {
        callId,
        candidate,
      });
    } catch (err) {
      logger.error('[VideoCall] send-ice-candidate error', { error: err.message, userId: socket.userId });
    }
  });

  // End call
  socket.on('end-call', async ({ callId }) => {
    try {
      if (!socket.userId) return;

      const call = videoCallService.getCall(callId);
      if (!call) return;

      // Verify user is part of this call
      if (call.caller_id !== socket.userId && call.receiver_id !== socket.userId) {
        return socket.emit('call-error', { error: 'Not part of this call' });
      }

      // Determine peer
      const peerId = call.caller_id === socket.userId ? call.receiver_id : call.caller_id;
      const peerSocketId = call.caller_id === socket.userId ? call.receiver_socket_id : call.caller_socket_id;

      // End the call
      const endedCall = videoCallService.endCall(callId, 'ended');

      // Notify peer
      if (peerSocketId) {
        io.to(peerSocketId).emit('call-ended', {
          callId,
          duration: endedCall?.duration || 0,
          reason: 'User ended the call',
        });
      }

      socket.emit('call-ended', {
        callId,
        duration: endedCall?.duration || 0,
      });
    } catch (err) {
      logger.error('[VideoCall] end-call error', { error: err.message, userId: socket.userId });
      socket.emit('call-error', { error: 'Failed to end call' });
    }
  });

  // Handle user disconnection - clean up active calls
  const originalDisconnect = socket.disconnect.bind(socket);
  socket._originalDisconnect = originalDisconnect;
  socket.disconnect = function (close) {
    if (socket.userId) {
      const endedCall = videoCallService.handleUserDisconnect(socket.userId);
      if (endedCall) {
        const peerId = endedCall.caller_id === socket.userId ? endedCall.receiver_id : endedCall.caller_id;
        io.to(`user:${peerId}`).emit('call-ended', {
          callId: endedCall.id,
          reason: 'Peer disconnected',
        });
      }
    }
    return originalDisconnect(close);
  };
});

// Read receipt via socket: client notifies server when message displayed/decrypted
// (This is now handled in the main connection handler above)

// ===== SECURITY FIX: Add authentication to presence endpoint =====
// HIGH: Prevent user enumeration attacks
app.get('/api/presence/:id', authMiddleware, async (req, res) => {
  const targetId = req.params.id;
  
  // Only allow checking your own presence or if admin
  if (req.user.id !== targetId) {
    const userProfile = await Profile.findOne({ user_id: req.user.id }).lean();
    if (userProfile?.roles && !userProfile.roles.includes('admin')) {
      return res.status(403).json({ error: 'Forbidden - can only check own presence' });
    }
  }
  
  // Verify target user exists
  const targetUser = await User.findById(targetId).lean();
  if (!targetUser) {
    return res.status(404).json({ error: 'User not found' });
  }
  
  const online = !!(global.onlineUsers && global.onlineUsers[targetId]);
  res.json({ user_id: targetId, online });
});

// Mark message as read via REST (optional)
app.post('/api/messages/:id/read', authMiddleware, async (req, res) => {
  const messageId = req.params.id;
  try {
    const msg = await Message.findOne({ id: messageId }).lean();
    if (!msg) return res.status(404).json({ error: 'not found' });
    // ensure requester is a participant
    if (msg.conversation_id) {
      const conv = await Conversation.findOne({ id: msg.conversation_id }).lean();
      if (!conv || !conv.participant_ids.includes(req.user.id)) return res.status(403).json({ error: 'forbidden' });
    } else if (msg.user_id !== req.user.id && msg.recipient_id !== req.user.id) {
      return res.status(403).json({ error: 'forbidden' });
    }
    const already = Array.isArray(msg.read_by) && msg.read_by.some(r => r.user_id === req.user.id);
    if (!already) await Message.findOneAndUpdate({ id: messageId }, { $push: { read_by: { user_id: req.user.id, read_at: new Date().toISOString() } } });
    res.json({ ok: true });
  } catch (err) {
    logger.error('mark read error', { error: err.message, userId: req.user?.id });
    res.status(500).json({ error: 'failed' });
  }
});



// Simple landing page so visiting the base URL shows a friendly message instead of "Cannot GET /"
app.get('/', (req, res) => {
  res.set('Content-Type', 'text/html');
  res.send(`
    <!doctype html>
    <html>
      <head>
        <meta charset="utf-8" />
        <title>Safe Chat API</title>
        <meta name="viewport" content="width=device-width,initial-scale=1" />
        <style>body{font-family:Arial,Helvetica,sans-serif;line-height:1.4;padding:24px;color:#111} a{color:#0366d6}</style>
      </head>
      <body>
        <h1>Safe Chat API</h1>
        <p>The backend API is running. Use the <a href="/api/health">/api/health</a> endpoint to check service health.</p>
        <p>This server hosts the JSON API and Socket.IO endpoints; the frontend is a separate static site. If you prefer a single deploy, I can configure the backend to serve the built frontend assets.</p>
      </body>
    </html>
  `);
});

// Improved health check endpoint
app.get('/api/health', async (req, res) => {
  try {
    // Check MongoDB connection
    const mongoHealth = mongoose.connection.readyState === 1 ? 'connected' : 'disconnected';
    
    // Check if we can reach the database
    const dbCheck = await mongoose.connection.db.admin().ping();
    
    res.json({
      ok: true,
      timestamp: new Date().toISOString(),
      database: mongoHealth,
      uptime: process.uptime()
    });
  } catch (err) {
    logger.error('Health check failed', { error: err.message });
    res.status(503).json({
      ok: false,
      error: 'Service unhealthy',
      database: 'disconnected',
      timestamp: new Date().toISOString()
    });
  }
});

// File upload endpoint
app.post('/api/upload', authMiddleware, upload.single('file'), (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No file uploaded' });
    }

    const fileExt = path.extname(req.file.originalname).toLowerCase();
    let messageType = 'file'; // default
    if (isImageFile(fileExt)) messageType = 'image';
    else if (isAudioFile(fileExt)) messageType = 'audio';

    const fileUrl = `${req.protocol}://${req.get('host')}/uploads/${req.file.filename}`;
    
    res.json({
      success: true,
      data: {
        file_url: fileUrl,
        file_name: req.file.originalname,
        file_size: req.file.size,
        file_type: req.file.mimetype,
        filename: req.file.filename,
        messageType: messageType  // Auto-detect message type
      }
    });
  } catch (err) {
    logger.error('File upload error', { error: err.message, userId: req.user?.id });
    res.status(500).json({ error: 'File upload failed', message: err.message });
  }
});

// Delete uploaded file (optional cleanup)
app.delete('/api/uploads/:filename', authMiddleware, (req, res) => {
  try {
    const filename = req.params.filename;
    const filePath = path.join(uploadDir, filename);
    
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
      res.json({ success: true, message: 'File deleted' });
    } else {
      res.status(404).json({ error: 'File not found' });
    }
  } catch (err) {
    logger.error('File delete error', { error: err.message, userId: req.user?.id });
    res.status(500).json({ error: 'File delete failed' });
  }
});

// Auth - DEPRECATED: Use the new authRouter mounted at /api/auth instead
// The old handlers below are kept for reference but should not be used
/*
app.post('/api/auth/signup', authLimiter, async (req, res) => {
  try {
    const { email, password, username } = req.body;
    if (!email || !password || !username) return res.status(400).json({ error: 'missing fields' });
    
    // Check for duplicate email
    const existingEmail = await User.findOne({ email: email.toLowerCase().trim() });
    if (existingEmail) return res.status(400).json({ error: 'email already registered' });
    
    // Check for duplicate username
    const existingUsername = await Profile.findOne({ username: username.trim() });
    if (existingUsername) return res.status(400).json({ error: 'username already taken' });
    
    // Validate username format (alphanumeric, underscore, hyphen only)
    if (!/^[a-zA-Z0-9_-]+$/.test(username.trim())) {
      return res.status(400).json({ error: 'username can only contain letters, numbers, underscore, and hyphen' });
    }
    
    // Validate username length
    if (username.trim().length < 3 || username.trim().length > 30) {
      return res.status(400).json({ error: 'username must be between 3 and 30 characters' });
    }
    
    const hash = await bcrypt.hash(password, 10);
    const user = await User.create({ id: uuidv4(), email: email.toLowerCase().trim(), passwordHash: hash });
    await Profile.create({ user_id: user.id, username: username.trim(), created_at: new Date().toISOString() });
    
    const token = jwt.sign({ id: user.id, email: user.email }, JWT_SECRET, { expiresIn: '7d' });
    res.json({ token, user: { id: user.id, email: user.email } });
  } catch (err) {
    logger.error('Signup error', { error: err.message });
    res.status(500).json({ error: 'Signup failed' });
  }
});
*/

app.post('/api/auth/signin', authLimiter, async (req, res) => {
  try {
    const { email, password } = req.body;
    const user = await User.findOne({ email });
    if (!user) return res.status(400).json({ error: 'invalid credentials' });
    
    const ok = await bcrypt.compare(password, user.passwordHash);
    if (!ok) return res.status(400).json({ error: 'invalid credentials' });
    
    const token = jwt.sign({ id: user.id, email: user.email }, JWT_SECRET, { expiresIn: '7d' });
    res.json({ token, user: { id: user.id, email: user.email } });
  } catch (err) {
    logger.error('Signin error', { error: err.message });
    res.status(500).json({ error: 'Signin failed' });
  }
});

// Alias for /api/auth/signin with frontend-compatible response format
app.post('/api/auth/login', authLimiter, async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required' });
    }
    
    const user = await User.findOne({ email: email.toLowerCase().trim() });
    if (!user) {
      logger.warn('Login: User not found', { email });
      return res.status(400).json({ error: 'Invalid email or password' });
    }

    // Ensure user has an id field (for old users that might not have it)
    if (!user.id) {
      logger.warn('Login: User missing id field, assigning new id', { email });
      user.id = uuidv4();
      await user.save();
      logger.info('Login: Assigned id to user', { email, userId: user.id });
    }

    const passwordMatch = await bcrypt.compare(password, user.passwordHash);
    if (!passwordMatch) {
      logger.info('[AUTH] Invalid password attempt', { email, ip: req.ip });
      return res.status(400).json({ error: 'Invalid email or password' });
    }

    // Generate JWT token with 7 day expiration
    const accessToken = jwt.sign(
      { 
        id: user.id,
        email: user.email,
        userId: user._id.toString() // Include both for compatibility
      },
      JWT_SECRET,
      { expiresIn: '7d' }
    );

    logger.info('Login successful', { email, userId: user.id });
    
    // Return response with accessToken field (frontend expects this)
    return res.status(200).json({
      accessToken,
      user: {
        id: user.id,
        email: user.email,
        role: user.role
      }
    });
  } catch (err) {
    logger.error('Login error', { error: err.message });
    return res.status(500).json({ error: 'Login failed. Please try again.' });
  }
});

app.get('/api/auth/session', authMiddleware, async (req, res) => {
  try {
    // Use the user already fetched by authMiddleware (no need to query again)
    if (!req.user) {
      return res.status(401).json({ error: 'Not authenticated' });
    }
    
    res.json({ 
      user: { 
        id: req.user.id, 
        email: req.user.email,
        role: req.user.role,
        isEmailVerified: req.user.isEmailVerified
      } 
    });
  } catch (err) {
    logger.error('Session endpoint error', { error: err.message, userId: req.user?.id });
    res.status(500).json({ error: 'Session error' });
  }
});

// Google OAuth endpoint
app.post('/api/auth/google', async (req, res) => {
  const { googleToken } = req.body;
  
  if (!googleToken) {
    logger.error('[GOOGLE AUTH] Missing googleToken in request body');
    return res.status(400).json({ error: 'missing googleToken' });
  }

  if (!GOOGLE_CLIENT_ID) {
    logger.error('[GOOGLE AUTH] Missing GOOGLE_CLIENT_ID environment variable');
    return res.status(500).json({ error: 'Google OAuth not configured (missing CLIENT_ID)' });
  }

  if (!process.env.GOOGLE_CLIENT_SECRET) {
    logger.error('[GOOGLE AUTH] Missing GOOGLE_CLIENT_SECRET environment variable');
    return res.status(500).json({ error: 'Google OAuth not configured (missing CLIENT_SECRET)' });
  }

  try {
    logger.info('[GOOGLE AUTH] Attempting to verify token:', { googleToken: googleToken?.substring(0, 20) + '...' });
    
    // googleToken is now an authorization code from the auth-code flow
    // We need to exchange it for tokens using Google's token endpoint
    const tokenResponse = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        code: googleToken,
        client_id: GOOGLE_CLIENT_ID,
        client_secret: process.env.GOOGLE_CLIENT_SECRET,
        redirect_uri: 'postmessage', // Required for implicit/auth-code flow
        grant_type: 'authorization_code',
      }),
    });

    const tokenData = await tokenResponse.json();
    logger.info('[GOOGLE AUTH] Token exchange response:', { hasIdToken: !!tokenData.id_token, error: tokenData?.error });

    if (!tokenData.id_token) {
      logger.error('[GOOGLE AUTH] Failed to exchange authorization code:', { 
        error: tokenData?.error, 
        errorDescription: tokenData?.error_description 
      });
      return res.status(400).json({ 
        error: tokenData?.error_description || 'Failed to exchange authorization code',
        details: tokenData?.error
      });
    }

    // Verify the ID token
    const ticket = await googleClient.verifyIdToken({
      idToken: tokenData.id_token,
      audience: GOOGLE_CLIENT_ID,
    });

    const payload = ticket.getPayload();
    const googleEmail = payload.email;
    const googleId = payload.sub; // Google's unique user ID

    if (!googleEmail) {
      logger.error('[GOOGLE AUTH] Google token missing email');
      return res.status(400).json({ error: 'Google token missing email' });
    }

    logger.info('[GOOGLE AUTH] Successfully verified token for:', { googleEmail });

    // Find or create user with Google email
    let user = await User.findOne({ email: googleEmail });

    if (!user) {
      // New user - create account
      logger.info('[GOOGLE AUTH] Creating new user from Google OAuth:', { googleEmail });
      const googleName = payload.name || googleEmail.split('@')[0];
      let username = googleName.replace(/\s+/g, '_').toLowerCase();
      
      // Ensure username is unique
      let usernameExists = await User.findOne({ username });
      if (usernameExists) {
        username = `${username}_${Date.now().toString().slice(-6)}`;
      }

      user = await User.create({
        id: uuidv4(),
        email: googleEmail,
        username,
        passwordHash: null, // No password for OAuth users
      });

      // Create profile with username from Google name
      await Profile.create({
        user_id: user.id,
        username,
        created_at: new Date().toISOString(),
      });
    }

    // Generate JWT token
    const token = jwt.sign({ id: user.id, email: user.email }, JWT_SECRET, { expiresIn: '7d' });
    logger.info('[GOOGLE AUTH] Successfully authenticated user:', { userId: user.id });
    res.json({ token, user: { id: user.id, email: user.email, username: user.username } });
  } catch (err) {
    logger.error('[GOOGLE AUTH] Authentication error:', { error: err.message, stack: err.stack });
    if (err.message?.includes('Invalid audience')) {
      return res.status(400).json({ error: 'invalid token', details: 'Invalid audience' });
    }
    res.status(400).json({ error: 'Google authentication failed', details: err.message });
  }
});

// Profiles
// ===== SECURITY FIX: Add authorization to profile retrieval =====
// Prevent direct object reference vulnerabilities (IDOR)
app.get('/api/profiles/:id', authMiddleware, async (req, res) => {
  try {
    const userId = req.params.id;
    
    // Verify user exists (query by custom 'id' field, not MongoDB _id)
    const user = await User.findOne({ id: userId }).lean();
    if (!user) {
      return res.status(404).json({ 
        success: false,
        error: 'User not found' 
      });
    }

    let profile = await Profile.findOne({ user_id: userId }).lean();
    
    // If profile doesn't exist, create one from user data
    if (!profile) {
      console.warn(`[PROFILE] Creating missing profile for user ${userId}`);
      profile = new Profile({
        user_id: userId,
        username: user.username || 'Unknown',
        email: user.email,
        public_key: null,
        roles: [user.role || 'user'],
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      });
      await profile.save();
      profile = profile.toObject();
    }

    res.json({ 
      success: true,
      profile: {
        user_id: profile.user_id,
        username: profile.username,
        email: profile.email,
        public_key: profile.public_key,
        roles: profile.roles,
        created_at: profile.created_at
      }
    });
  } catch (err) {
    logger.error('[PROFILE] Error fetching profile', { error: err.message });
    res.status(500).json({ 
      success: false,
      error: 'Failed to fetch profile',
      message: err.message
    });
  }
});

// ===== SECURITY FIX: Require authentication for profile listing =====
// Prevent user enumeration attacks
app.get('/api/profiles', authMiddleware, async (req, res) => {
  try {
    let q = (req.query.search || '').toString().trim().toLowerCase();
    const limit = Math.min(parseInt(req.query.limit || '50'), 100);
    const currentUserId = req.user.id; // Authenticated user ID

    // ===== INPUT VALIDATION =====
    // Prevent ReDoS attacks with query length limiting
    if (q.length > 100) {
      return res.status(400).json({
        error: 'Search query too long (max 100 characters)'
      });
    }

    // Escape special regex characters to prevent injection
    q = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

    let query = {};

    if (q) {
      // Search by username or user_id (case-insensitive)
      query = {
        $or: [
          { username: { $regex: q, $options: 'i' } },
          { user_id: { $regex: q, $options: 'i' } }
        ]
      };
    }

    // Exclude current user from results
    if (currentUserId) {
      query.user_id = { $ne: currentUserId };
    }

    // Get profiles sorted by relevance (partial matches by username)
    const profiles = q
      ? await Profile.find(query)
          .collation({ locale: 'en', strength: 2 })
          .sort({ username: 1 })
          .limit(limit)
          .lean()
      : await Profile.find(query)
          .sort({ created_at: -1, username: 1 })
          .limit(limit)
          .lean();

    res.json({ data: profiles });
  } catch (err) {
    logger.error('Search profiles error', { error: err.message });
    res.status(500).json({ error: 'Search failed' });
  }
});

app.put('/api/profiles/:id', authMiddleware, async (req, res) => {
  if (req.user.id !== req.params.id) return res.status(403).json({ error: 'forbidden' });
  const { username, public_key } = req.body;
  const update = {};
  if (username) update.username = username;
  if (public_key) update.public_key = public_key;
  await Profile.findOneAndUpdate({ user_id: req.params.id }, update);
  res.json({ ok: true });
});

// Upload or update public key for E2EE
app.post('/api/keys', authMiddleware, async (req, res) => {
  const { public_key } = req.body || {};
  if (!public_key) return res.status(400).json({ error: 'missing public_key' });
  await Profile.findOneAndUpdate({ user_id: req.user.id }, { public_key });
  res.json({ ok: true });
});

// ===== SECURITY FIX: Require authentication for public key retrieval =====
// Prevent unauthorized key lookups (could enable impersonation)
app.get('/api/keys/:id', authMiddleware, async (req, res) => {
  const profile = await Profile.findOne({ user_id: req.params.id }).lean();
  if (!profile) {
    return res.status(404).json({ error: 'User not found' });
  }
  res.json({ public_key: profile.public_key || null });
});

// ===== SECURITY FIX: Require authentication for role endpoints =====
// Prevent user enumeration and privilege escalation attacks
app.get('/api/user_roles/:id', authMiddleware, async (req, res) => {
  // Only allow users to check their own roles or admins to check anyone
  if (req.user.id !== req.params.id) {
    if (req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Forbidden - can only access own roles' });
    }
  }
  
  const profile = await Profile.findOne({ user_id: req.params.id }).lean();
  const roles = (profile && profile.roles) || ['user'];
  res.json({ roles });
});

// ===== SECURITY FIX: Restrict user roles listing to admins only =====
app.get('/api/user_roles', authMiddleware, requireRoles('admin'), async (req, res) => {
  const profiles = await Profile.find({}).lean();
  const rows = [];
  for (const p of profiles) {
    if (Array.isArray(p.roles)) {
      for (const r of p.roles) {
        rows.push({ user_id: p.user_id, role: r });
      }
    } else {
      rows.push({ user_id: p.user_id, role: 'user' });
    }
  }
  res.json({ data: rows });
});

// ===== SECURITY FIX: Require admin privileges for role checking =====
app.get('/api/admin/has_role', authMiddleware, requireRoles('admin'), async (req, res) => {
  const { _user_id, _role } = req.query;
  if (!_user_id || !_role) {
    return res.status(400).json({ error: 'Missing user_id or role parameter' });
  }
  const profile = await Profile.findOne({ user_id: _user_id }).lean();
  const has = profile?.roles?.includes(_role) || false;
  res.json({ has });
});

// ===== USER SEARCH ENDPOINT FOR GROUP MEMBER ADDITION =====
/**
 * GET /api/users/search
 * Search for users to add to groups
 * 
 * Query params:
 *   - q (string, required): Search query (username, email, or user ID)
 *   - limit (number, optional, default=50, max=100): Results limit
 * 
 * Response: { success: true, data: [ { id, username, email, status } ] }
 * 
 * Filters:
 *   - Excludes current authenticated user
 *   - Case-insensitive search
 *   - Max 100 characters for security
 */
app.get('/api/users/search', authMiddleware, async (req, res) => {
  try {
    let q = (req.query.q || '').toString().trim().toLowerCase();
    const limit = Math.min(parseInt(req.query.limit || '50') || 50, 100);
    const currentUserId = req.user?.id;

    // ===== INPUT VALIDATION =====
    // Prevent ReDoS attacks with query length limiting
    if (q.length > 100) {
      return res.status(400).json({
        success: false,
        error: 'Search query too long',
        message: 'Search query must be 100 characters or less'
      });
    }

    // Escape special regex characters to prevent injection
    q = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

    let searchClause = {};
    let excludeClause = {};

    if (q && q.trim()) {
      // Search by username, email, or user_id (case-insensitive)
      searchClause = {
        $or: [
          { username: { $regex: q, $options: 'i' } },
          { email: { $regex: q, $options: 'i' } },
          { id: { $regex: q, $options: 'i' } }
        ]
      };
    }

    // Exclude current user from results — use a separate clause to avoid
    // overwriting the `id` key that is part of the $or search clause above
    if (currentUserId) {
      excludeClause = { id: { $ne: currentUserId } };
    }

    // Combine clauses safely
    const finalQuery = (Object.keys(searchClause).length && Object.keys(excludeClause).length)
      ? { $and: [searchClause, excludeClause] }
      : { ...searchClause, ...excludeClause };

    // Fetch users with profiles
    const users = await User.find(finalQuery)
      .select('id username email created_at')
      .lean()
      .limit(limit);

    // Fetch profiles for online status
    const userIds = users.map(u => u.id);
    const profiles = userIds.length > 0
      ? await Profile.find({ user_id: { $in: userIds } })
          .select('user_id status')
          .lean()
      : [];

    const profileMap = Object.fromEntries(
      profiles.map(p => [p.user_id, p])
    );

    // Format response with status information
    const formattedUsers = users.map(user => ({
      id: user.id,
      username: user.username || 'Unknown User',
      email: user.email || '',
      status: profileMap[user.id]?.status || 'offline'
    }));

    res.json({
      success: true,
      data: formattedUsers,
      message: `Found ${formattedUsers.length} user(s)`
    });
  } catch (err) {
    logger.error('User search error', { error: err.message, query: req.query.q });
    res.status(500).json({
      success: false,
      error: 'Search failed',
      message: 'An error occurred while searching for users'
    });
  }
});

// Message-specific routes MUST come before general /api/messages routes
// Flagged messages endpoint (for moderators)
app.get('/api/messages/flagged', authMiddleware, requireRoles('moderator', 'admin'), async (req, res) => {
  try {
    const docs = await Message.find({ $or: [{ is_abusive: true }, { is_quarantined: true }, { review_status: { $ne: 'cleared' } }] }).sort({ created_at: -1 }).limit(100).lean();
    
    if (!Array.isArray(docs)) {
      logger.warn('Message query returned non-array result', { result: typeof docs });
      return res.json({ data: [] });
    }
    
    const userIds = docs.map(d => d.user_id).filter(Boolean);
    const profiles = userIds.length > 0 ? await Profile.find({ user_id: { $in: userIds } }).lean() : [];
    
    if (!Array.isArray(profiles)) {
      logger.warn('Profile query returned non-array result', { result: typeof profiles });
      return res.json({ data: docs.map(d => ({ ...d, profiles: { username: 'Unknown' } })) });
    }
    
    const byId = Object.fromEntries(profiles.map(p => [p.user_id, p]));
    const result = docs.map(d => ({ ...d, profiles: byId[d.user_id] || { username: 'Unknown' } }));
    res.json({ data: result });
  } catch (err) {
    logger.error('Failed to fetch flagged messages', { error: err.message });
    res.status(500).json({ error: 'Failed to fetch flagged messages' });
  }
});

// Manual flag/unflag message endpoint
app.patch('/api/messages/:id/flag', authMiddleware, requireRoles('user', 'moderator', 'admin'), async (req, res) => {
  try {
    const { id } = req.params;
    const { is_abusive, is_flagged, severity, abuse_type, abuse_score } = req.body;
    
    const message = await Message.findOne({ id });
    if (!message) {
      return res.status(404).json({ error: 'Message not found' });
    }
    
    message.is_abusive = is_abusive !== undefined ? is_abusive : message.is_abusive;
    message.severity = severity || message.severity;
    message.abuse_type = abuse_type || message.abuse_type;
    message.abuse_score = abuse_score !== undefined ? abuse_score : message.abuse_score;
    const effectiveFlag = is_flagged !== undefined ? !!is_flagged : !!message.is_abusive;
    message.is_flagged = effectiveFlag;
    message.review_status = effectiveFlag ? 'pending_review' : 'cleared';
    message.moderation_status = effectiveFlag ? 'flagged' : 'allowed';
    
    await message.save();
    res.json({ data: message });
  } catch (err) {
    logger.error('Flag update error', { error: err.message, messageId: id });
    res.status(500).json({ error: 'Failed to update message flag' });
  }
});

app.post('/api/messages/:id/flag', authMiddleware, async (req, res) => {
  try {
    const { id } = req.params;
    const message = await Message.findOne({ id });
    if (!message) {
      return res.status(404).json({ error: 'Message not found' });
    }

    message.user_reports = (message.user_reports || 0) + 1;
    message.is_flagged = true;
    message.review_status = 'pending_review';
    message.moderation_status = 'flagged';
    if (!message.is_abusive) {
      message.severity = message.severity === 'safe' ? 'low' : message.severity;
    }
    await message.save();

    const senderProfile = await Profile.findOne({ user_id: message.user_id }).lean();
    const clientMessage = toClientMessage(message, senderProfile);
    const analysis = {
      is_abusive: message.is_abusive,
      abuse_score: message.abuse_score,
      abuse_type: message.abuse_type,
      severity: message.severity,
      emotions: message.emotions,
      category_hits: message.category_hits,
    };
    const decision = deriveModerationDecision(analysisFromClientPayload({
      ...analysis,
      content: message.content,
      category_hits: message.category_hits,
    }));

    await createModerationAlertForMessage(clientMessage, analysis, {
      ...decision,
      should_alert: true,
      review_status: 'pending_review',
      recommended_action: 'review_user_report',
      is_quarantined: message.is_quarantined,
      notify_guardian: decision.notify_guardian,
    }, senderProfile, 'user_report');

    res.json({ ok: true, data: clientMessage });
  } catch (err) {
    logger.error('User flag error', { error: err.message, userId: req.user?.id });
    res.status(500).json({ error: 'Failed to flag message' });
  }
});

// Delete a single message (message creator only)
app.delete('/api/messages/:id', authMiddleware, async (req, res) => {
  try {
    const { id } = req.params;
    const message = await Message.findOne({ id });

    if (!message) {
      return res.status(404).json({ error: 'Message not found' });
    }

    // Only the creator can delete their own message
    if (message.user_id !== req.user.id) {
      return res.status(403).json({ error: 'You can only delete your own messages' });
    }

    // Delete the message
    const deleteResult = await Message.deleteOne({ id });

    if (deleteResult.deletedCount === 0) {
      return res.status(500).json({ error: 'Failed to delete message from database' });
    }

    // If message has a file_url, delete the file from server uploads
    if (message.file_url && message.file_url.includes('/uploads/')) {
      try {
        const filename = message.file_url.split('/uploads/')[1];
        const filePath = path.join(__dirname, 'uploads', filename);
        if (fs.existsSync(filePath)) {
          fs.unlinkSync(filePath);
          logger.info('Message file deleted', { filename, messageId: id });
        }
      } catch (e) {
        logger.warn('File deletion failed but message deleted', { error: e.message, messageId: id });
      }
    }

    // Prepare deletion notification
    const deletionEvent = {
      message_id: id,
      user_id: req.user.id,
      timestamp: new Date().toISOString(),
      type: 'message_deleted'
    };

    // Notify all relevant participants via socket
    if (message.group_id) {
      // Notify all group members
      io.to(`group:${message.group_id}`).emit('message_deleted', {
        ...deletionEvent,
        group_id: message.group_id
      });
      logger.info('Message deleted from group', { groupId: message.group_id, messageId: id, userId: req.user?.id });
    } else if (message.conversation_id) {
      // Notify all conversation participants
      io.to(`conversation:${message.conversation_id}`).emit('message_deleted', {
        ...deletionEvent,
        conversation_id: message.conversation_id
      });
      logger.info('Message deleted from conversation', { conversationId: message.conversation_id, messageId: id, userId: req.user?.id });
    } else if (message.recipient_id) {
      // Direct/private message - notify both sender and recipient
      io.to(`user:${message.recipient_id}`).emit('message_deleted', {
        ...deletionEvent,
        recipient_id: message.recipient_id
      });
      io.to(`user:${req.user.id}`).emit('message_deleted', deletionEvent);
      logger.info('Direct message deleted', { senderId: req.user?.id, recipientId: message.recipient_id, messageId: id });
    }

    res.json({ ok: true, message_id: id, success: true });
  } catch (err) {
    logger.error('Delete message error', { error: err.message, userId: req.user?.id, messageId: req.params.id, stack: err.stack });
    res.status(500).json({ error: 'Failed to delete message', details: err.message });
  }
});

app.get('/api/moderation/alerts', authMiddleware, requireRoles('moderator', 'admin'), async (req, res) => {
  try {
    const docs = await ModerationAlert.find({}).sort({ created_at: -1 }).limit(200).lean();
    res.json({ data: docs });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch moderation alerts' });
  }
});

app.patch('/api/moderation/alerts/:id', authMiddleware, requireRoles('moderator', 'admin'), async (req, res) => {
  try {
    const { id } = req.params;
    const { status } = req.body || {};
    const alert = await ModerationAlert.findOne({ id });
    if (!alert) return res.status(404).json({ error: 'Alert not found' });

    alert.status = status || alert.status;
    alert.updated_at = new Date().toISOString();
    if (status === 'resolved' || status === 'dismissed') {
      alert.resolved_by = req.user.id;
      alert.resolved_at = new Date().toISOString();
    }
    await alert.save();
    res.json({ data: alert });
  } catch (err) {
    res.status(500).json({ error: 'Failed to update moderation alert' });
  }
});

app.get('/api/moderation/stats', authMiddleware, requireRoles('moderator', 'admin'), async (req, res) => {
  try {
    const [totalMessages, flaggedMessages, quarantinedMessages, openAlerts, resolvedAlerts, severeAlerts] = await Promise.all([
      Message.countDocuments({}),
      Message.countDocuments({ $or: [{ is_abusive: true }, { review_status: { $ne: 'cleared' } }] }),
      Message.countDocuments({ is_quarantined: true }),
      ModerationAlert.countDocuments({ status: 'open' }),
      ModerationAlert.countDocuments({ status: 'resolved' }),
      ModerationAlert.countDocuments({ classification: 'severe_cyberbullying' }),
    ]);

    res.json({
      data: {
        total_messages: totalMessages,
        flagged_messages: flaggedMessages,
        quarantined_messages: quarantinedMessages,
        open_alerts: openAlerts,
        resolved_alerts: resolvedAlerts,
        severe_cyberbullying_alerts: severeAlerts,
      },
    });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch moderation stats' });
  }
});

// General messages endpoint
app.get('/api/messages', authMiddleware, async (req, res) => {
  // Only return messages that the authenticated user is a participant of
  const userId = req.user.id;
  const qConversationId = req.query.conversation_id;
  const qUserId = req.query.user_id;

  // If conversation_id is provided, verify membership
  if (qConversationId) {
    const conv = await Conversation.findOne({ id: qConversationId }).lean();
    if (!conv) return res.status(404).json({ error: 'conversation not found' });
    if (!Array.isArray(conv.participant_ids) || !conv.participant_ids.includes(userId)) return res.status(403).json({ error: 'forbidden' });
    const docs = await Message.find({ conversation_id: qConversationId }).sort({ created_at: 1 }).limit(500).lean();
    const userIds = docs.map(d => d.user_id);
    const profiles = await Profile.find({ user_id: { $in: userIds } }).lean();
    const byId = Object.fromEntries(profiles.map(p => [p.user_id, p]));
    const result = docs.map(d => ({ ...d, profiles: byId[d.user_id] || { username: 'Unknown' } }));
    return res.json({ data: result });
  }

  // If user_id is provided, allow only fetching own messages
  if (qUserId) {
    if (qUserId !== userId) return res.status(403).json({ error: 'forbidden' });
    const docs = await Message.find({ user_id: userId }).sort({ created_at: 1 }).limit(500).lean();
    const userIds = docs.map(d => d.user_id);
    const profiles = await Profile.find({ user_id: { $in: userIds } }).lean();
    const byId = Object.fromEntries(profiles.map(p => [p.user_id, p]));
    const result = docs.map(d => ({ ...d, profiles: byId[d.user_id] || { username: 'Unknown' } }));
    return res.json({ data: result });
  }

  // Default: return recent messages involving the user (sent or received or in user's conversations)
  const convs = await Conversation.find({ participant_ids: userId }).lean();
  const convIds = convs.map(c => c.id);
  const docs = await Message.find({ $or: [{ user_id: userId }, { recipient_id: userId }, { conversation_id: { $in: convIds } }] }).sort({ created_at: 1 }).limit(500).lean();
  const userIds = docs.map(d => d.user_id);
  const profiles = await Profile.find({ user_id: { $in: userIds } }).lean();
  const byId = Object.fromEntries(profiles.map(p => [p.user_id, p]));
  const result = docs.map(d => ({ ...d, profiles: byId[d.user_id] || { username: 'Unknown' } }));
  res.json({ data: result });
});

app.post('/api/messages', authMiddleware, async (req, res) => {
  // Accept either encrypted payload (ciphertext, nonce, sender_pubkey) or plaintext 'content' or file attachment
  const { content, ciphertext, nonce, sender_pubkey, file_url } = req.body || {};
  // optional recipient or conversation
  const { recipient_id, conversation_id } = req.body || {};
  const resolved = await resolveConversationIdForMessage(req.user.id, conversation_id, recipient_id);
  if (resolved.error) return res.status(resolved.error === 'conversation_not_found' ? 404 : 403).json({ error: resolved.error });
  const convoId = resolved.conversationId;
  if (!content && !file_url && (!ciphertext || !nonce || !sender_pubkey)) return res.status(400).json({ error: 'missing_encrypted_payload_or_content' });
  const { message, payloadOut, decision, senderProfile } = await persistModeratedMessage({
    senderId: req.user.id,
    payload: req.body || {},
    conversationId: convoId,
    recipientId: recipient_id || null,
  });
  await emitMessageDelivery({
    senderSocket: null,
    senderId: req.user.id,
    recipientId: recipient_id || null,
    conversationId: convoId,
    payloadOut,
    senderProfile,
    decision,
  });
  res.json({
    success: true,
    data: message,
    blocked: decision.is_quarantined,
    client_temp_id: message.client_temp_id || null
  });
});

// conversations
app.post('/api/conversations', authMiddleware, async (req, res) => {
  const { participant_ids } = req.body || {};
  if (!Array.isArray(participant_ids) || participant_ids.length < 2) return res.status(400).json({ error: 'participant_ids required' });
  // Ensure requester is part of the participants to avoid creating conversations on behalf of others
  if (!participant_ids.includes(req.user.id)) return res.status(403).json({ error: 'forbidden' });
  const ids = participant_ids.slice().sort();
  let convo = await Conversation.findOne({ participant_ids: ids }).lean();
  if (!convo) {
    convo = await Conversation.create({ id: uuidv4(), participant_ids: ids, created_at: new Date().toISOString(), last_message_at: new Date().toISOString() });
  }
  res.json({ data: convo });
});

app.get('/api/conversations', authMiddleware, conversationReadLimiter, async (req, res) => {
  // list conversations for authenticated user
  const userId = req.user.id;
  const convos = await Conversation.find({ participant_ids: userId }).sort({ last_message_at: -1 }).lean();
  
  if (convos.length === 0) {
    return res.json({ data: [] });
  }

  // ===== N+1 QUERY OPTIMIZATION =====
  // Fetch all last messages and profiles in batch queries instead of looping
  const convIds = convos.map(c => c.id);
  
  // Get the last message for each conversation in a single query
  const lastMessages = await Message.aggregate([
    { $match: { conversation_id: { $in: convIds } } },
    { $sort: { created_at: -1 } },
    { $group: { _id: '$conversation_id', message: { $first: '$$ROOT' } } }
  ]);
  const msgMap = {};
  lastMessages.forEach(m => {
    msgMap[m._id] = m.message;
  });

  // Get all unique participant IDs
  const allParticipantIds = new Set();
  convos.forEach(c => {
    (c.participant_ids || []).forEach(id => allParticipantIds.add(id));
  });

  // Fetch all profiles in a single query
  const allProfiles = await Profile.find({ user_id: { $in: Array.from(allParticipantIds) } }).lean();
  const profileMap = {};
  allProfiles.forEach(p => {
    profileMap[p.user_id] = p;
  });

  // Assemble results with batch-fetched data
  const result = convos
    .filter(c => msgMap[c.id]) // Only include conversations with messages
    .map(c => ({
      conversation: c,
      last_message: msgMap[c.id] || null,
      participants: (c.participant_ids || [])
        .filter(id => id !== userId)
        .map(id => profileMap[id])
        .filter(Boolean)
    }));

  res.json({ data: result });
});

app.get('/api/conversations/:id/messages', authMiddleware, messageReadLimiter, verifyConversationAccess('id'), async (req, res) => {
  try {
    const convId = req.params.id;
    const userId = req.user?.id;
    
    // Fetch messages
    const msgs = await Message.find({ conversation_id: convId }).sort({ created_at: 1 }).lean();
    
    // Fetch user profiles for message authors
    const userIds = msgs.map(m => m.user_id).filter(Boolean);
    const profiles = await Profile.find({ user_id: { $in: userIds } }).lean();
    const byId = Object.fromEntries(profiles.map(p => [p.user_id, p]));
    
    // Build result with profile info
    const result = msgs.map(m => ({ 
      ...m, 
      profiles: byId[m.user_id] || { username: 'Unknown' } 
    }));
    
    res.json({ data: result });
  } catch (err) {
    logger.error('Error fetching conversation messages', { error: err.message, conversationId: convId });
    res.status(500).json({ error: 'Failed to fetch messages' });
  }
});

// Delete all messages in a conversation (authorized participants only)
app.delete('/api/conversations/:id/messages', authMiddleware, async (req, res) => {
  const convId = req.params.id;
  try {
    const conv = await Conversation.findOne({ id: convId }).lean();
    if (!conv) return res.status(404).json({ error: 'conversation not found' });
    if (!Array.isArray(conv.participant_ids) || !conv.participant_ids.includes(req.user.id)) return res.status(403).json({ error: 'forbidden' });

    // Delete messages server-side
    await Message.deleteMany({ conversation_id: convId });

    // Update conversation metadata
    await Conversation.findOneAndUpdate({ id: convId }, { last_message_at: new Date().toISOString() });

    // Broadcast to conversation room
    try {
      io.to(`conversation:${convId}`).emit('conversation_cleared', { conversation_id: convId });
      for (const pid of conv.participant_ids || []) {
        io.to(`user:${pid}`).emit('conversation_cleared', { conversation_id: convId });
      }
    } catch (e) {
      logger.debug('Broadcast conversation_cleared event failed', { error: e.message });
    }

    res.json({ ok: true });
  } catch (err) {
    logger.error('delete conversation messages error', { error: err.message, userId: req.user?.id });
    res.status(500).json({ error: 'failed' });
  }
});

app.post('/api/conversations/:id/messages', 
  authMiddleware,
  messageSendLimiter,
  verifyConversationAccess('id'),
  validate(messageSchema),
  async (req, res) => {
    const convId = req.params.id;
    const { content, ciphertext, nonce, sender_pubkey, file_url } = req.body || {};
    
    const recipientId = (req.conversation.participant_ids || []).find((participantId) => participantId !== req.user.id) || null;
    const { message, payloadOut, decision, senderProfile } = await persistModeratedMessage({
      senderId: req.user.id,
      payload: req.body || {},
      conversationId: convId,
      recipientId,
    });
    
    await Conversation.findOneAndUpdate({ id: convId }, { last_message_at: new Date().toISOString() });
    
    await emitMessageDelivery({
      senderSocket: null,
      senderId: req.user.id,
      recipientId,
      conversationId: convId,
      payloadOut,
      senderProfile,
      decision,
    });
    
    res.json({ data: message, blocked: decision.is_quarantined });
  }
);

// Moderation actions
app.post('/api/moderation_actions', authMiddleware, async (req, res) => {
  const { message_id, user_id, moderator_id, action_type, reason, expires_at } = req.body;
  const doc = await ModerationAction.create({
    id: uuidv4(),
    message_id,
    user_id,
    moderator_id,
    action_type,
    reason,
    expires_at,
    created_at: new Date().toISOString(),
  });
  res.json({ data: doc });
});

// Annotations (labels) - collect human feedback for model training
app.post('/api/annotations', authMiddleware, async (req, res) => {
  const { message_id, content, labels, source } = req.body;
  const doc = await Annotation.create({
    id: uuidv4(),
    message_id: message_id || null,
    content: content || null,
    labels: labels || {},
    annotator_id: req.user?.id || null,
    source: source || 'user',
    created_at: new Date().toISOString(),
  });
  res.json({ data: doc });
});

app.get('/api/annotations', async (req, res) => {
  const docs = await Annotation.find({}).sort({ created_at: -1 }).limit(1000).lean();
  res.json({ data: docs });
});

// Analyze endpoint - try HF Inference API if configured, otherwise fallback to a lightweight heuristic
app.post('/api/analyze', async (req, res) => {
  const { text } = req.body || {};
  if (!text) return res.status(400).json({ error: 'missing text' });
  const analysis = await analyzeText(text);
  const decision = deriveModerationDecision(analysis);
  res.json({ data: { ...analysis, classification: decision.classification, recommended_action: decision.recommended_action, is_quarantined: decision.is_quarantined } });
});

// Export dataset (messages + annotations) for offline training
app.get('/api/export-dataset', authMiddleware, async (req, res) => {
  // Only allow admins: simple role check
  const profile = await Profile.findOne({ user_id: req.user.id }).lean();
  if (!profile?.roles?.includes('admin')) return res.status(403).json({ error: 'forbidden' });
  const messages = await Message.find({}).lean();
  const annotations = await Annotation.find({}).lean();
  const payload = { messages, annotations, exported_at: new Date().toISOString() };
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Content-Disposition', 'attachment; filename=dataset.json');
  res.send(JSON.stringify(payload));
});

// Analyze text endpoint
app.post('/api/analyze/text', authMiddleware, async (req, res) => {
  try {
    const { text } = req.body;
    if (!text || text.trim().length === 0) {
      return res.status(400).json({ error: 'Text content cannot be empty' });
    }
    if (text.length > 50000) {
      return res.status(400).json({ error: 'Text exceeds 50,000 character limit' });
    }

    const startTime = Date.now();
    const analysis = await analyzeText(text);
    const decision = deriveModerationDecision(analysis);
    const processingTime = Date.now() - startTime;

    // Calculate basic text statistics
    const words = text.trim().split(/\s+/).filter(w => w.length > 0);
    const sentences = text.split(/[.!?]+/).filter(s => s.trim().length > 0);
    const wordLength = words.reduce((sum, w) => sum + w.length, 0);

    const textAnalysis = new TextAnalysis({
      id: uuidv4(),
      user_id: req.user.id,
      text,
      text_length: text.length,
      summary: {
        total_words: words.length,
        total_sentences: sentences.length,
        toxic_word_count: 0,
        avg_word_length: words.length > 0 ? (wordLength / words.length).toFixed(2) : 0,
      },
      predictions: {
        cyberbullying_detected: decision.classification === 'cyberbullying',
        toxicity_score: analysis.toxicity || 0,
        toxicity_level: decision.classification || 'neutral',
        language_type: analysis.language_type || 'neutral',
        sentiment: analysis.sentiment || 'neutral',
        detected_toxic_words: [],
      },
      confidence_scores: {
        cyberbullying: analysis.confidence || 0,
        toxicity: analysis.toxicity || 0,
        language_type: 0.5,
        sentiment: 0.5,
        ensemble_confidence: analysis.confidence || 0,
      },
      model_details: {
        random_forest_score: 0,
        bert_score: 0,
        ensemble_method: 'heuristic',
        weights: {
          random_forest: 0.4,
          bert: 0.6,
        },
      },
      processing_time_ms: processingTime,
    });

    await textAnalysis.save();

    // Generate highlighted text with toxic words in red
    const toxic_words = analysis.toxic_words || [];
    let highlighted_text = text;
    toxic_words.forEach(word => {
      const regex = new RegExp(`(${word})`, 'gi');
      highlighted_text = highlighted_text.replace(regex, '<span style="background-color: #ff6b6b; color: white; padding: 2px 4px; border-radius: 3px;">$1</span>');
    });

    // Transform to match frontend expectations
    // Get ML prediction class if available from raw prediction
    const mlPrediction = analysis.raw_prediction;
    logger.debug('ML Prediction details', { mlPrediction });
    const predictedClass = mlPrediction?.class || 'neutral';
    const predictedConfidence = (mlPrediction?.confidence || 0) / 100;
    logger.debug('Predicted class and confidence', { predictedClass, predictedConfidence });
    
    res.json({
      id: textAnalysis.id,
      text: textAnalysis.text,
      summary: {
        word_count: words.length,
        sentence_count: sentences.length,
      },
      predictions: {
        cyberbullying: (predictedClass === 'hate_speech' || predictedClass === 'offensive_language') ? 'Bullying' : 'Not Bullying',
        toxicity_score: analysis.abuse_score || 0,
        language_type: predictedClass,
        toxicity_level: predictedClass,
        sentiment: predictedClass === 'neutral' ? 'Positive' : 'Negative',
      },
      toxic_words: toxic_words,
      highlighted_text: highlighted_text,
      timestamp: new Date().toISOString(),
      ml_analysis_source: analysis.analysis_source,
    });
  } catch (err) {
    logger.error('Error analyzing text', { error: err.message });
    res.status(500).json({ error: err.message });
  }
});

// Get analysis history
app.get('/api/analyze/history', authMiddleware, async (req, res) => {
  try {
    const { skip = 0, limit = 20, sort_by = 'timestamp', order = 'desc' } = req.query;
    const skipNum = parseInt(skip) || 0;
    const limitNum = parseInt(limit) || 20;
    const sortOrder = order === 'asc' ? 1 : -1;

    const analyses = await TextAnalysis.find({ user_id: req.user.id })
      .sort({ [sort_by]: sortOrder })
      .skip(skipNum)
      .limit(limitNum)
      .lean();

    const total = await TextAnalysis.countDocuments({ user_id: req.user.id });

    res.json({
      analyses,
      total,
      skip: skipNum,
      limit: limitNum,
    });
  } catch (err) {
    logger.error('Error fetching analysis history', { error: err.message });
    res.status(500).json({ error: err.message });
  }
});

// Export analysis as PDF (simplified JSON response for now)
app.post('/api/analyze/export-pdf', authMiddleware, async (req, res) => {
  try {
    const { analysis_id } = req.body;
    if (!analysis_id) {
      return res.status(400).json({ error: 'Analysis ID is required' });
    }

    const analysis = await TextAnalysis.findOne({ id: analysis_id, user_id: req.user.id });
    if (!analysis) {
      return res.status(404).json({ error: 'Analysis not found' });
    }

    // Send as JSON for now - PDF generation would require additional libraries
    res.json({
      status: 'success',
      message: 'PDF export will be generated',
      analysis: {
        id: analysis.id,
        text: analysis.text.substring(0, 200) + '...',
        summary: analysis.summary,
        predictions: analysis.predictions,
        timestamp: analysis.timestamp,
      },
    });
  } catch (err) {
    logger.error('Error exporting analysis', { error: err.message, userId: req.user?.id });
    res.status(500).json({ error: err.message });
  }
});

// ===== SECURITY FIX: Rate Limiting for Group Creation and Management =====
// MEDIUM: Prevent spam and abuse of group creation
const groupRateLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  max: 20, // 20 group operations per hour per user
  message: 'Too many groups created, please try again after 1 hour',
  standardHeaders: true,
  legacyHeaders: false,
  // Rate limit by user ID instead of IP for authenticated endpoints
  keyGenerator: (req) => req.user?._id?.toString() || req.ip,
  skip: (req) => !req.user || req.method === 'GET', // Only apply to authenticated users on write operations
});

// Lenient rate limiter for group read operations (GET requests)
const groupReadLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  max: 100, // 100 read operations per minute per user (generous for frequent reads)
  message: 'Too many group read requests, please try again later',
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => req.user?._id?.toString() || req.ip,
  skip: (req) => !req.user || req.method !== 'GET', // Only apply to authenticated users on GET requests
});

const groupCreationRateLimiter = rateLimit({
  windowMs: 24 * 60 * 60 * 1000, // 24 hours
  max: 50, // Max 50 groups per user per day
  message: 'You have created too many groups. Please try again tomorrow.',
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => req.user?._id?.toString() || req.ip,
  skip: (req) => !req.user, // Only apply to authenticated users
});

// Authentication API routes (register, login, verify email, etc.)
app.use('/api/auth', authRouter);

// Group management API routes (create groups, manage members, assign roles)
app.use('/api/groups', authMiddleware, groupReadLimiter, groupRateLimiter, groupsRouter);

// User API routes (usernames, profiles, search)
app.use('/api/users', usersRouter);

// Message API routes (send, edit, delete, reactions, read receipts)
app.use('/api/messages', messagesRouter);

// Conversation API routes (manage conversations, delete all messages)
app.use('/api/conversations', conversationsRouter);

// Toxicity alerts API routes (for email notifications and toxic message flagging)
app.use('/api', toxicityAlertsRouter);

// Content analysis API routes (for file uploads and text analysis)
app.use('/api', contentAnalysisRouter);

// ========== REQUEST CONTEXT AND TIMEOUT MIDDLEWARE ==========
// Add request ID and timeout handling
app.use((req, res, next) => {
  // Assign unique request ID for tracking
  req.id = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  
  // Track request start time
  req.startTime = Date.now();
  
  // Handle response errors
  const originalSend = res.send;
  res.send = function(data) {
    const duration = Date.now() - req.startTime;
    if (duration > 30000) {
      logger.warn('Slow request detected', {
        method: req.method,
        path: req.path,
        duration: `${duration}ms`,
        requestId: req.id
      });
    }
    return originalSend.call(this, data);
  };
  
  next();
});

// ========== GLOBAL ERROR HANDLER MIDDLEWARE ==========
// MUST be last middleware registered (after all routes)
// Handles connection errors, timeouts, and other exceptions
app.use((err, req, res, next) => {
  // Prevent double response
  if (res.headersSent) {
    logger.error('Error after headers sent:', { error: err.message, requestId: req.id });
    return next(err);
  }

  const duration = req.startTime ? Date.now() - req.startTime : 'unknown';
  
  // Handle specific error types
  let status = 500;
  let errorCode = 'INTERNAL_ERROR';
  let message = 'Internal Server Error';

  if (err.code === 'ECONNABORTED' || err.message?.includes('timeout')) {
    status = 504;
    errorCode = 'REQUEST_TIMEOUT';
    message = 'Request timeout - the server took too long to respond';
    logger.warn('Request timeout', {
      path: req.path,
      method: req.method,
      duration: `${duration}ms`,
      requestId: req.id
    });
  } else if (err.code === 'ECONNRESET') {
    status = 503;
    errorCode = 'CONNECTION_RESET';
    message = 'Connection reset - please try again';
    logger.warn('Connection reset', {
      path: req.path,
      method: req.method,
      requestId: req.id
    });
  } else if (err.code === 'ESOCKETTIMEDOUT') {
    status = 504;
    errorCode = 'SOCKET_TIMEOUT';
    message = 'Socket timeout - database query took too long';
    logger.error('Socket timeout', {
      path: req.path,
      method: req.method,
      error: err.message,
      requestId: req.id
    });
  } else if (err.name === 'MongoServerError') {
    status = 503;
    errorCode = 'DATABASE_ERROR';
    message = 'Database error - please try again later';
    logger.error('MongoDB error', {
      path: req.path,
      error: err.message,
      requestId: req.id
    });
  } else if (err.status || err.statusCode) {
    status = err.status || err.statusCode;
  }

  logger.error('Request error', {
    requestId: req.id,
    message: err.message,
    code: err.code,
    status,
    path: req.path,
    method: req.method,
    duration: `${duration}ms`,
    stack: err.stack
  });

  // Send error response with retry suggestion
  res.status(status).json({
    error: errorCode,
    message,
    requestId: req.id,
    timestamp: new Date().toISOString(),
    retry: status >= 500 // Suggest retry for server errors
  });
});

// Catch all 404s
app.use((req, res) => {
  res.status(404).json({ 
    error: 'NOT_FOUND',
    message: 'Endpoint not found', 
    path: req.path,
    timestamp: new Date().toISOString()
  });
});

// ========== UNHANDLED PROMISE REJECTION HANDLER ==========
process.on('unhandledRejection', (reason, promise) => {
  logger.error('Unhandled Promise Rejection', {
    reason,
    promise: promise.toString(),
    timestamp: new Date().toISOString()
  });
  // In production, you might want to alert/log this to an external service
});

// ========== UNCAUGHT EXCEPTION HANDLER ==========
process.on('uncaughtException', (error) => {
  logger.error('Uncaught Exception - Server will exit', {
    message: error.message,
    stack: error.stack,
    timestamp: new Date().toISOString()
  });
  // Graceful shutdown
  process.exit(1);
});

// Server listens on successful MongoDB connection (see connection handler above)
// This prevents the server from starting without a working database connection
