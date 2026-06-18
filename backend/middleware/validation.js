const { body, param, query, validationResult } = require('express-validator');
const validator = require('validator');
const sanitizeHtml = require('sanitize-html');

/**
 * Centralized Validation Error Handler
 */
const handleValidationErrors = (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ 
      error: 'Validation failed',
      errors: errors.array().map(err => ({
        field: err.param || err.path || 'unknown',
        message: err.msg,
        value: err.value
      }))
    });
  }
  next();
};

/**
 * Custom sanitization function
 */
const sanitizeInput = (input) => {
  if (typeof input !== 'string') return input;
  
  // Remove HTML tags and sanitize
  input = sanitizeHtml(input, {
    allowedTags: [],
    allowedAttributes: {}
  });
  
  // Escape special characters
  input = validator.escape(input);
  
  // Trim whitespace
  input = input.trim();
  
  return input;
};

/**
 * Sanitize request body
 * NOTE: Password fields are intentionally excluded from HTML sanitization
 * to prevent validator.escape() from converting special chars (e.g. @ ! $ % * ? &)
 * into HTML entities, which would break bcrypt password comparison.
 */
const PASSWORD_FIELDS = new Set(['password', 'newPassword', 'oldPassword', 'currentPassword', 'confirmPassword']);

const sanitizeBody = (req, res, next) => {
  const sanitize = (obj) => {
    for (let key in obj) {
      if (PASSWORD_FIELDS.has(key)) {
        // Never mutate password fields — pass them through as-is
        continue;
      }
      if (typeof obj[key] === 'string') {
        obj[key] = sanitizeInput(obj[key]);
      } else if (typeof obj[key] === 'object' && obj[key] !== null) {
        sanitize(obj[key]);
      }
    }
  };

  if (req.body) sanitize(req.body);
  next();
};


/**
 * Authentication Validators
 */
const validateEmail = () => {
  return body('email')
    .isEmail()
    .normalizeEmail()
    .withMessage('Invalid email format');
};

const validatePassword = () => {
  return body('password')
    .isLength({ min: 8 })
    .withMessage('Password must be at least 8 characters long')
    .matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[a-zA-Z\d@$!%*?&]/)
    .withMessage('Password must contain uppercase, lowercase, number, and special character');
};

const validatePasswordStrength = () => {
  return body('password')
    .custom((value) => {
      if (!value) throw new Error('Password is required');
      if (value.length < 8) throw new Error('Password must be at least 8 characters long');
      if (!(/[a-z]/.test(value))) throw new Error('Password must contain at least one lowercase letter (a-z)');
      if (!(/[A-Z]/.test(value))) throw new Error('Password must contain at least one uppercase letter (A-Z)');
      if (!(/\d/.test(value))) throw new Error('Password must contain at least one number (0-9)');
      if (!(/[@$!%*?&]/.test(value))) throw new Error('Password must contain at least one special character: @ $ ! % * ? &');
      if (value.length > 128) throw new Error('Password is too long (max 128 characters)');
      return true;
    });
};

/**
 * Composite validation chains
 */
const validateRegister = () => [
  validateEmail(),
  body('name')
    .trim()
    .isLength({ min: 2, max: 100 })
    .withMessage('Name must be between 2 and 100 characters'),
  validatePasswordStrength()
];

const validateLogin = () => [
  validateEmail(),
  body('password')
    .notEmpty()
    .withMessage('Password is required')
];

const validateMessageContent = () => [
  body('content')
    .optional()
    .trim()
    .isLength({ max: 5000 })
    .withMessage('Message content must not exceed 5000 characters'),
  body('messageType')
    .optional()
    .isIn(['text', 'image', 'file', 'audio'])
    .withMessage('Invalid message type')
];

const validateFileUpload = () => {
  return (req, res, next) => {
    if (!req.file) {
      return res.status(400).json({ error: 'No file uploaded' });
    }

    // Allowed MIME types
    const allowedMimes = [
      'image/jpeg',
      'image/png',
      'image/gif',
      'image/webp',
      'application/pdf',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.ms-excel',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'audio/mpeg',
      'audio/wav',
      'audio/webm',
      'text/plain'
    ];

    if (!allowedMimes.includes(req.file.mimetype)) {
      return res.status(400).json({ 
        error: `File type not allowed. Allowed types: ${allowedMimes.join(', ')}` 
      });
    }

    // Maximum file size: 10MB
    const maxSize = 10 * 1024 * 1024;
    if (req.file.size > maxSize) {
      return res.status(400).json({ 
        error: `File size exceeds maximum limit of ${maxSize / 1024 / 1024}MB` 
      });
    }

    next();
  };
};

/**
 * Prevent NoSQL Injection
 */
const preventNoSQLInjection = (req, res, next) => {
  const checkForInjection = (obj) => {
    for (let key in obj) {
      if (obj[key] && typeof obj[key] === 'object') {
        checkForInjection(obj[key]);
      }
      // Check for common NoSQL injection patterns
      if (typeof obj[key] === 'string') {
        if (obj[key].includes('$') && obj[key].includes('where')) {
          throw new Error('Potential NoSQL injection detected');
        }
      }
    }
  };

  try {
    if (req.body) checkForInjection(req.body);
    if (req.query) checkForInjection(req.query);
    if (req.params) checkForInjection(req.params);
    next();
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }
};

module.exports = {
  handleValidationErrors,
  sanitizeInput,
  sanitizeBody,
  validateEmail,
  validatePassword,
  validatePasswordStrength,
  validateRegister,
  validateLogin,
  validateMessageContent,
  validateFileUpload,
  preventNoSQLInjection
};
