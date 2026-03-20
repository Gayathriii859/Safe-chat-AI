# 🔐 MERN Security Implementation Guide

## Overview

This guide documents all security measures implemented in the Safe-Chat-AI MERN application to protect against common vulnerabilities and attacks.

---

## Table of Contents

1. [Authentication & Authorization](#authentication--authorization)
2. [Password Security](#password-security)
3. [Backend Security Middleware](#backend-security-middleware)
4. [Input Validation & Sanitization](#input-validation--sanitization)
5. [Protection Against Attacks](#protection-against-attacks)
6. [Secure File Upload](#secure-file-upload)
7. [Socket.IO Security](#socketio-security)
8. [Data Protection](#data-protection)
9. [Database Security](#database-security)
10. [Logging & Monitoring](#logging--monitoring)
11. [Error Handling](#error-handling)
12. [Frontend Security](#frontend-security)
13. [Deployment Security](#deployment-security)
14. [Checklist](#security-checklist)

---

## Authentication & Authorization

### JWT-Based Authentication

**Short-lived Access Tokens**
- Default expiry: 15 minutes
- Used for all API requests
- Sent in Authorization header: `Bearer <token>`
- Never stored in localStorage (use memory or sessionStorage)

**Refresh Tokens (Long-lived)**
- Default expiry: 7 days
- Stored in HTTP-only, Secure cookies
- Used to generate new access tokens
- Stored in database with device info
- Can be invalidated server-side

**Implementation**
```javascript
// Generate tokens
const accessToken = generateAccessToken(userId);  // 15m
const refreshToken = generateRefreshToken(userId); // 7d

// Verify tokens
const decoded = verifyToken(token, 'access');

// Auto-refresh
const newAccessToken = await refreshAccessToken(refreshToken);
```

### Role-Based Access Control (RBAC)

**User Roles**
- `user`: Default role, can create messages
- `moderator`: Can flag and review content
- `admin`: Full system access

**Permission System**
```javascript
// Check role
authorize('admin', 'moderator')(req, res, next);

// Check permission
checkPermission('read:moderation_logs')(req, res, next);
```

**Protected Routes**
```javascript
// Backend
app.get('/api/admin/users', authenticate, authorize('admin'), getUsers);

// Frontend
<PrivateRoute requiredRole="admin" component={AdminPanel} />
```

---

## Password Security

### Bcrypt Hashing

**Configuration**
- Salt rounds: 12 (production)
- Algorithm: bcryptjs v2.4.3+
- Never store plain text passwords

**Password Strength Requirements**
- Minimum 8 characters
- Must contain uppercase letter (A-Z)
- Must contain lowercase letter (a-z)
- Must contain number (0-9)
- Must contain special character (@$!%*?&)
- Maximum 128 characters

**Implementation**
```javascript
// Validation
const validation = validatePasswordStrength(password);
if (!validation.isValid) {
  throw new Error(validation.errors.join(', '));
}

// Hashing
const hash = await hashPassword(password); // Bcrypt with salt 12

// Comparison
const isValid = await comparePassword(password, hash);
```

### Account Lockout Mechanism

**Failed Login Attempts**
- Maximum 5 failed attempts
- Account locks for 15 minutes
- Failed attempts logged for security
- Automatic unlock after lockout period

**Implementation**
```javascript
// Record failed attempt
await recordFailedLogin(user, ipAddress);

// Check lockout
if (isAccountLocked(user)) {
  throw new Error('Account locked. Try again in X minutes.');
}

// Reset on successful login
await resetFailedLoginAttempts(user);
```

---

## Backend Security Middleware

### Security Headers (Helmet.js)

**Enabled Protections**
- Content Security Policy (CSP)
- X-Frame-Options: DENY (prevent clickjacking)
- X-Content-Type-Options: nosniff
- Strict-Transport-Security (HSTS)
- X-XSS-Protection

```javascript
const helmet = require('helmet');
app.use(helmet()); // USE IN MAIN INDEX.JS
```

### CORS Configuration

**Allowed Origins**
- Configurable via environment variables
- Strict whitelist (no wildcards in production)
- Credentials enabled for cookies

```javascript
app.use(cors({
  origin: (origin, callback) => {
    if (!origin || allowedOrigins.includes(origin)) {
      callback(null, true);
    } else {
      callback(new Error('Not allowed by CORS'));
    }
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization']
}));
```

### Rate Limiting

**Implementation**
- `express-rate-limit` v7.1.5+
- Default: 100 requests per 15 minutes
- Auth endpoints: 5 requests per 15 minutes
- Per-IP throttling

```javascript
const rateLimit = require('express-rate-limit');

const generalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 100,
  message: 'Too many requests, please try again later'
});

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  skipSuccessfulRequests: true
});

app.use('/api/', generalLimiter);
app.use('/api/auth/login', authLimiter);
app.use('/api/auth/register', authLimiter);
```

### HTTP Parameter Pollution Protection (HPP)

```javascript
const hpp = require('hpp');
app.use(hpp()); // Prevent parameter pollution attacks
```

### Disable x-powered-by Header

```javascript
app.disable('x-powered-by');
```

---

## Input Validation & Sanitization

### Express-Validator

**Validation Chain**
```javascript
const { body, validationResult } = require('express-validator');

app.post('/api/auth/register', [
  validateEmail(),
  validatePasswordStrength(),
  handleValidationErrors
], registerController);
```

### Sanitization

**HTML & Script Injection Prevention**
```javascript
// Remove HTML tags
const sanitized = sanitizeHtml(input, { allowedTags: [] });

// Escape special characters
const escaped = validator.escape(sanitized);

// Trim whitespace
const cleaned = escaped.trim();
```

**Implementation in Middleware**
```javascript
// Auto-sanitize all inputs
app.use(sanitizeBody);

// Prevent NoSQL injection
app.use(preventNoSQLInjection);
```

### Database Query Safety

**Mongoose Validation**
```javascript
const schema = new mongoose.Schema({
  email: { type: String, required: true, lowercase: true, trim: true }
});

// Mongoose prevents injection via schema validation
```

---

## Protection Against Attacks

### XSS (Cross-Site Scripting) Protection

**Prevention Strategies**
1. Sanitize user inputs on backend
2. Escape output in frontend (React does this by default)
3. Use Content Security Policy (CSP) via Helmet
4. Avoid `dangerouslySetInnerHTML` in React

**Implementation**
```javascript
// Backend: Sanitize before saving
const sanitizedContent = sanitizeInput(userContent);
await message.save({ content: sanitizedContent });

// Frontend: React auto-escapes
<div>{message.content}</div> // Safe - auto-escaped
```

### CSRF (Cross-Site Request Forgery) Protection

**SameSite Cookies**
```javascript
app.use(express.json());
app.use(session({
  // ... other options
  cookie: { 
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict' // Prevents CSRF
  }
}));
```

**CSRF Token (Optional)**
```javascript
// Generate token endpoint
app.get('/api/csrf-token', (req, res) => {
  res.json({ token: generateCSRFToken() });
});

// Validate token
const validateCSRFToken = (req, res, next) => {
  const token = req.body._csrf || req.headers['x-csrf-token'];
  if (!isValidCSRFToken(token)) {
    return res.status(403).json({ error: 'Invalid CSRF token' });
  }
  next();
};
```

### NoSQL Injection Protection

**Mongoose Safe Queries**
```javascript
// SAFE - Mongoose automatically escapes
const user = await User.findOne({ email: userEmail });
const query = User.find({ name: { $regex: userInput } });

// UNSAFE - Direct MongoDB queries (avoid)
db.collection.find({ $where: userInput }); // Don't do this
```

**Input Validation**
```javascript
// Prevent special MongoDB operators
app.use(preventNoSQLInjection);
```

### SQL Injection (N/A - Using MongoDB)

Since we use MongoDB (NoSQL), SQL injection is not a concern, but NoSQL injection prevention is implemented above.

---

## Secure File Upload

### File Type Validation

**Allowed File Types**
- Images: `.jpg`, `.jpeg`, `.png`, `.gif`, `.webp`
- Documents: `.pdf`, `.doc`, `.docx`, `.xls`, `.xlsx`
- Audio: `.wav`, `.mp3`, `.webm`, `.ogg`
- Text: `.txt`

**MIME Type Checking**
```javascript
const allowedMimes = [
  'image/jpeg', 'image/png', 'image/gif', 'image/webp',
  'application/pdf',
  'application/msword',
  'application/vnd.ms-excel',
  'audio/mpeg', 'audio/wav', 'audio/webm',
  'text/plain'
];

if (!allowedMimes.includes(file.mimetype)) {
  throw new Error('File type not allowed');
}
```

### File Size Limits

**Default Limits**
- Maximum: 10 MB per file
- Configurable via `MAX_FILE_SIZE` env variable

```javascript
const upload = multer({
  limits: { fileSize: 10 * 1024 * 1024 }, // 10MB
  fileFilter: validateFileUpload
});
```

### File Renaming

**Prevent File Conflicts & Exploits**
```javascript
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadDir),
  filename: (req, file, cb) => {
    // Use UUID + timestamp to prevent conflicts
    const uniqueName = `${uuidv4()}-${Date.now()}${path.extname(file.originalname)}`;
    cb(null, uniqueName);
  }
});
```

### Secure Storage

**Local Storage**
- Files stored in `/backend/uploads/`
- Not web-accessible directly
- Served via authenticated endpoint

**Cloud Storage (Optional)**
- AWS S3: Encrypted buckets, signed URLs
- Firebase Storage: Authentication-based access
- Configure via environment variables

### File Metadata Storage

```javascript
const fileSchema = new mongoose.Schema({
  originalName: String,
  storedName: String,
  mimeType: String,
  size: Number,
  uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  uploadedAt: Date,
  isPublic: Boolean
});
```

---

## Socket.IO Security

### JWT Authentication

**Socket Connection Verification**
```javascript
const io = require('socket.io')(server, {
  cors: { origin: allowedOrigins, credentials: true },
  transports: ['websocket', 'polling']
});

io.use(socketAuthMiddleware); // Verify JWT token
```

**Middleware**
```javascript
const socketAuthMiddleware = async (socket, next) => {
  const token = socket.handshake.auth.token;
  const decoded = verifyToken(token, 'access');
  
  if (!decoded) return next(new Error('Auth failed'));
  
  socket.userId = decoded.userId;
  next();
};
```

### Event Validation

**Schema Validation**
```javascript
const socketEventSchemas = {
  send_message: {
    conversationId: { type: 'string', required: true },
    content: { type: 'string', maxLength: 5000 }
  }
};

socket.on('send_message', (data) => {
  if (!validateSocketEvent(data, socketEventSchemas.send_message)) {
    return socket.emit('error', { message: 'Invalid data' });
  }
  // Process message
});
```

### Rate Limiting

**Message Spamming Prevention**
```javascript
const limiter = new SocketRateLimiter(
  maxMessages = 10,    // 10 messages
  windowMs = 60000     // per 60 seconds
);

socket.on('send_message', (data) => {
  if (!limiter.checkLimit(socket.userId)) {
    return socket.emit('error', { message: 'Rate limited' });
  }
  // Send message
});
```

### Disconnect & Error Handling

```javascript
socket.on('disconnect', () => {
  console.log(`User disconnected: ${socket.userId}`);
});

socket.on('error', (error) => {
  console.error(`Socket error for ${socket.userId}:`, error);
  socket.disconnect();
});
```

---

## Data Protection

### HTTPS/TLS

**Production Configuration**
- Enforce HTTPS in production
- Redirect HTTP to HTTPS
- Use valid SSL/TLS certificate
- Enable HSTS header (1 year+)

```javascript
// Helmet enables HSTS automatically
app.use(helmet({
  hsts: { maxAge: 31536000, includeSubDomains: true }
}));
```

### Secure Cookies

**Cookie Configuration**
```javascript
const cookieOptions = {
  httpOnly: true,        // Not accessible by JavaScript
  secure: process.env.NODE_ENV === 'production', // HTTPS only
  sameSite: 'strict',    // CSRF protection
  maxAge: 7 * 24 * 60 * 60 * 1000 // 7 days
};

res.cookie('refreshToken', token, cookieOptions);
```

### Encryption (Optional)

**For Sensitive Data**
```javascript
const crypto = require('crypto');

const encryptData = (data, key) => {
  const iv = crypto.randomBytes(16);
  const cipher = crypto.createCipheriv('aes-256-gcm', Buffer.from(key), iv);
  let encrypted = cipher.update(data, 'utf8', 'hex');
  encrypted += cipher.final('hex');
  const authTag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${encrypted}:${authTag.toString('hex')}`;
};

const decryptData = (encryptedData, key) => {
  const [iv, encrypted, authTag] = encryptedData.split(':');
  const decipher = crypto.createDecipheriv(
    'aes-256-gcm',
    Buffer.from(key),
    Buffer.from(iv, 'hex')
  );
  decipher.setAuthTag(Buffer.from(authTag, 'hex'));
  let decrypted = decipher.update(encrypted, 'hex', 'utf8');
  decrypted += decipher.final('utf8');
  return decrypted;
};
```

---

## Database Security

### Mongoose Schema Validation

```javascript
const userSchema = new mongoose.Schema({
  email: {
    type: String,
    required: true,
    lowercase: true,
    trim: true,
    unique: true,
    index: true
  },
  passwordHash: { type: String, required: true },
  role: {
    type: String,
    enum: ['user', 'moderator', 'admin'],
    default: 'user'
  }
});

// Prevent MongoDB injection via strict schema
userSchema.set('minimize', false);
```

### Database Access Control

**Environment-based Connection**
```javascript
const uri = process.env.MONGO_URI || 'mongodb://localhost:27017/emotion-shield';
mongoose.connect(uri, {
  useNewUrlParser: true,
  useUnifiedTopology: true,
  maxPoolSize: 10
});
```

### Indexes for Performance & Security

```javascript
userSchema.index({ email: 1 });
userSchema.index({ createdAt: -1 });
userSchema.index({ role: 1 });

messageSchema.index({ conversationId: 1, createdAt: -1 });
messageSchema.index({ senderId: 1 });
```

---

## Logging & Monitoring

### Morgan HTTP Logging

```javascript
const { morganMiddleware } = require('./middleware/logging');
app.use(morganMiddleware);
```

### Security Event Logging

```javascript
const { securityLogger } = require('./middleware/logging');

// Log failed login attempts
securityLogger.logFailedLogin(email, ipAddress, reason);

// Log account lockout
securityLogger.logAccountLockout(userId, email, attempts);

// Log unauthorized access
securityLogger.logUnauthorizedAccess(userId, route, ipAddress);

// Log suspicious activities
securityLogger.logSuspiciousActivity(userId, activity, details);

// Log rate limit violations
securityLogger.logRateLimitViolation(ipAddress, endpoint, attempts);
```

### Log Monitoring

**Recommended Tools**
- ELK Stack (Elasticsearch, Logstash, Kibana)
- Splunk
- Datadog
- New Relic

---

## Error Handling

### Centralized Error Handler

```javascript
const { errorHandler, asyncHandler } = require('./middleware/errorHandler');

// Wrap async routes
app.get('/api/data', asyncHandler(async (req, res) => {
  const data = await getData();
  res.json(data);
}));

// Error handling middleware (last)
app.use(errorHandler);
```

### Error Response Format

**Production**
```json
{
  "error": "Internal server error"
}
```

**Development**
```json
{
  "error": "Validation failed",
  "details": ["Email is invalid", "Password too short"]
}
```

### Never Expose Sensitive Info

- ❌ Stack traces in production responses
- ❌ Database connection errors
- ❌ File paths
- ❌ API keys or credentials
- ✅ Generic error messages for users
- ✅ Detailed logs for developers

---

## Frontend Security

### Protected Routes

```typescript
// React Router with authentication guard
<Routes>
  <Route path="/login" element={<LoginPage />} />
  <Route 
    path="/dashboard" 
    element={
      <PrivateRoute requiredRole="user">
        <Dashboard />
      </PrivateRoute>
    } 
  />
  <Route 
    path="/admin" 
    element={
      <PrivateRoute requiredRole="admin">
        <AdminPanel />
      </PrivateRoute>
    } 
  />
</Routes>
```

### Token Storage & Handling

```typescript
// DON'T USE localStorage for sensitive tokens
// localStorage.setItem('token', accessToken); // ❌ XSS vulnerable

// DO USE:
const tokenRef = useRef(accessToken); // Memory storage
sessionStorage.setItem('token', accessToken); // Session-scoped

// Best: HTTP-only cookies (handled server-side)
```

### Auto Logout on Inactivity

```typescript
useEffect(() => {
  const timeout = setTimeout(() => {
    logout(); // Auto-logout after inactivity
  }, INACTIVITY_TIMEOUT);

  const resetTimeout = () => {
    clearTimeout(timeout);
    // Reset timeout...
  };

  window.addEventListener('mousemove', resetTimeout);
  return () => window.removeEventListener('mousemove', resetTimeout);
}, []);
```

### Content Security

```typescript
// UNSAFE - React will warn
<div dangerouslySetInnerHTML={{ __html: userContent }} /> // ❌

// SAFE - React escapes automatically
<div>{userContent}</div> // ✅

// If needed, sanitize on frontend too
import DOMPurify from 'dompurify';
<div>{DOMPurify.sanitize(userContent)}</div> // ✅
```

---

## Deployment Security

### Environment Configuration

**Before Deployment Checklist**
- [ ] Generate strong `JWT_SECRET` (min 32 chars, random)
- [ ] Generate strong `SESSION_SECRET`
- [ ] Set `NODE_ENV=production`
- [ ] Set `SECURE_COOKIES=true` (with HTTPS)
- [ ] Configure allowed origins (no localhost)
- [ ] Set up HTTPS/SSL certificate
- [ ] Enable rate limiting
- [ ] Configure monitoring & logging
- [ ] Run `npm audit` and update dependencies

```bash
# Generate secure secrets
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"

# Check for vulnerabilities
npm audit
npm audit fix

# Production build
npm install --production
NODE_ENV=production npm start
```

### Nginx Configuration (Reverse Proxy)

```nginx
server {
  listen 443 ssl http2;
  server_name yourdomain.com;

  # SSL Configuration
  ssl_certificate /etc/ssl/certs/certificate.crt;
  ssl_certificate_key /etc/ssl/private/private.key;
  ssl_protocols TLSv1.2 TLSv1.3;
  ssl_ciphers HIGH:!aNULL:!MD5;

  # Security Headers
  add_header Strict-Transport-Security "max-age=31536000; includeSubDomains" always;
  add_header X-Content-Type-Options "nosniff" always;
  add_header X-Frame-Options "DENY" always;

  # Rate Limiting
  limit_req_zone $binary_remote_addr zone=api:10m rate=10r/s;
  limit_req /api rate=10r/s;

  # Proxy
  location /api/ {
    proxy_pass http://localhost:4000;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection 'upgrade';
    proxy_set_header Host $host;
    proxy_cache_bypass $http_upgrade;
  }
}

# Redirect HTTP to HTTPS
server {
  listen 80;
  server_name yourdomain.com;
  return 301 https://$server_name$request_uri;
}
```

---

## Security Checklist

### Backend Security

- [ ] **Authentication**
  - [ ] JWT tokens implemented
  - [ ] Access tokens (15m expiry)
  - [ ] Refresh tokens (7d expiry, HTTP-only cookies)
  - [ ] Token verification on all protected routes
  - [ ] RBAC implemented (user/moderator/admin)

- [ ] **Password Security**
  - [ ] Bcrypt hashing (salt rounds 12)
  - [ ] Password strength requirements enforced
  - [ ] Account lockout after 5 attempts
  - [ ] Lockout duration 15 minutes
  - [ ] Password change logs updated

- [ ] **Middleware**
  - [ ] Helmet.js for security headers
  - [ ] CORS whitelist configured
  - [ ] Rate limiting (100 req/15m general, 5 req/15m auth)
  - [ ] HPP protection enabled
  - [ ] x-powered-by header disabled

- [ ] **Input Validation**
  - [ ] Email validation
  - [ ] Password strength validation
  - [ ] Message content max length (5000 chars)
  - [ ] File type validation (whitelist)
  - [ ] File size limits (10MB)
  - [ ] NoSQL injection prevention

- [ ] **Protection Against Attacks**
  - [ ] XSS prevention (sanitize inputs)
  - [ ] CSRF prevention (SameSite cookies)
  - [ ] NoSQL injection prevention
  - [ ] Account lockout in place
  - [ ] Rate limiting on auth endpoints

- [ ] **File Upload**
  - [ ] MIME type validation
  - [ ] File size enforced
  - [ ] Files renamed (UUID + timestamp)
  - [ ] Metadata stored in DB
  - [ ] Secure serving (authenticated endpoint)

- [ ] **Socket.IO**
  - [ ] JWT authentication required
  - [ ] Event validation
  - [ ] Rate limiting (10 msg/60s)
  - [ ] Error handling

- [ ] **Data Protection**
  - [ ] HTTPS in production
  - [ ] Secure cookies (httpOnly, secure, sameSite)
  - [ ] Sensitive data encrypted (optional)

- [ ] **Database**
  - [ ] Mongoose schema validation
  - [ ] Indexes for performance
  - [ ] User roles & permissions
  - [ ] Connection URI from env

- [ ] **Logging**
  - [ ] Morgan HTTP logging
  - [ ] Security event logging
  - [ ] Failed login attempts logged
  - [ ] Unauthorized access logged
  - [ ] Rate limit violations logged

- [ ] **Error Handling**
  - [ ] Centralized error handler
  - [ ] No stack traces in production
  - [ ] Generic error messages
  - [ ] Detailed logs for debugging

### Frontend Security

- [ ] **Authentication**
  - [ ] Protected routes implemented
  - [ ] Token verification before render
  - [ ] Redirect to login on 401

- [ ] **Token Management**
  - [ ] Tokens in memory or sessionStorage (not localStorage)
  - [ ] HTTP-only cookies for refresh tokens
  - [ ] Auto-refresh on token expiry

- [ ] **Auto Logout**
  - [ ] Logout on inactivity
  - [ ] Inactivity timeout (1 hour)

- [ ] **Content Security**
  - [ ] No dangerouslySetInnerHTML
  - [ ] React auto-escaping used
  - [ ] User input sanitized

### Deployment

- [ ] **Environment**
  - [ ] Generate strong JWT_SECRET
  - [ ] Generate strong SESSION_SECRET
  - [ ] NODE_ENV=production
  - [ ] SECURE_COOKIES=true
  - [ ] Allowed origins configured

- [ ] **HTTPS**
  - [ ] SSL/TLS certificate installed
  - [ ] HTTPS only in production
  - [ ] HTTP redirects to HTTPS

- [ ] **Dependencies**
  - [ ] npm audit clean
  - [ ] All packages up-to-date
  - [ ] Security patches applied

- [ ] **Monitoring**
  - [ ] Logging configured
  - [ ] Error tracking enabled
  - [ ] Security alerts set up

---

## Support & Additional Resources

- [OWASP Top 10](https://owasp.org/Top10/)
- [Node.js Security Best Practices](https://nodejs.org/en/docs/guides/security/)
- [Express Security](https://expressjs.com/en/advanced/best-practice-security.html)
- [MongoDB Security](https://docs.mongodb.com/manual/security/)
- [React Security](https://reactjs.org/docs/dom-elements.html#dangerouslysetinnerhtml)

---

**Last Updated**: March 2026
**Security Level**: High
**Status**: Production Ready ✅
