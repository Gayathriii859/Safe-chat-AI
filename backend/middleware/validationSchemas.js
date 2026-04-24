// ===== INPUT VALIDATION SCHEMAS =====
// Joi schemas for request validation

const Joi = require('joi');

// UUID validation pattern
const uuidSchema = Joi.string().uuid({ version: 'uuidv4' });
const emailSchema = Joi.string().email().lowercase().trim();

// ===== MESSAGE SCHEMAS =====
const messageSchema = Joi.object({
  conversation_id: uuidSchema.required(),
  group_id: uuidSchema.allow(null),
  content: Joi.string().max(5000).allow(null),
  ciphertext: Joi.string().allow(null),
  nonce: Joi.string().allow(null),
  sender_pubkey: Joi.string().allow(null),
  messageType: Joi.string().valid('text', 'image', 'file', 'audio').default('text'),
  replyTo: uuidSchema.allow(null)
}).xor('content', 'ciphertext'); // Either content OR ciphertext, not both

const sendGroupMessageSchema = Joi.object({
  group_id: uuidSchema.required(),
  content: Joi.string().max(5000).allow(null),
  ciphertext: Joi.string().allow(null),
  messageType: Joi.string().valid('text', 'image', 'file', 'audio').default('text')
}).xor('content', 'ciphertext');

// ===== CONVERSATION SCHEMAS =====
const createConversationSchema = Joi.object({
  participant_ids: Joi.array()
    .items(uuidSchema)
    .min(2)
    .max(2)
    .unique()
    .required()
});

// ===== GROUP SCHEMAS =====
const createGroupSchema = Joi.object({
  groupName: Joi.string().min(3).max(100).required().trim(),
  description: Joi.string().max(500).default('').trim(),
  member_ids: Joi.array()
    .items(uuidSchema)
    .min(1)
    .default([])
});

const updateGroupSchema = Joi.object({
  groupName: Joi.string().min(3).max(100).trim(),
  description: Joi.string().max(500).trim()
}).min(1); // At least one field required

const addGroupMemberSchema = Joi.object({
  userId: uuidSchema.required()
});

const removeGroupMemberSchema = Joi.object({
  userId: uuidSchema.required()
});

// ===== AUTHENTICATION SCHEMAS =====
const registerSchema = Joi.object({
  email: emailSchema.required(),
  username: Joi.string().alphanum().min(3).max(30).required().trim().lowercase(),
  password: Joi.string()
    .min(8)
    .pattern(/[A-Z]/, 'uppercase')
    .pattern(/[0-9]/, 'number')
    .pattern(/[!@#$%^&*]/, 'special character')
    .required(),
  confirmPassword: Joi.string().valid(Joi.ref('password')).required()
}).with('password', 'confirmPassword');

const loginSchema = Joi.object({
  email: emailSchema.required(),
  password: Joi.string().required()
});

const refreshTokenSchema = Joi.object({
  refreshToken: Joi.string().required()
});

// ===== REACTION SCHEMAS =====
const addReactionSchema = Joi.object({
  emoji: Joi.string()
    .pattern(/^[\p{Emoji}]$/u)
    .required()
});

// ===== UTILITY FUNCTIONS =====

/**
 * Middleware to validate request body against schema
 * @param {Joi.Schema} schema - Joi schema to validate against
 * @returns {Function} Express middleware
 */
const validate = (schema) => {
  return (req, res, next) => {
    const { error, value } = schema.validate(req.body, {
      abortEarly: false,
      stripUnknown: true,
      convert: true
    });
    
    if (error) {
      const details = error.details.map(d => ({
        field: d.path.join('.'),
        message: d.message
      }));
      return res.status(400).json({
        error: 'Validation failed',
        details
      });
    }
    
    // Replace req.body with validated/converted values
    req.body = value;
    next();
  };
};

/**
 * Validate query parameters
 * @param {Joi.Schema} schema - Joi schema to validate against
 */
const validateQuery = (schema) => {
  return (req, res, next) => {
    const { error, value } = schema.validate(req.query, {
      abortEarly: false,
      stripUnknown: true
    });
    
    if (error) {
      const details = error.details.map(d => ({
        field: d.path.join('.'),
        message: d.message
      }));
      return res.status(400).json({
        error: 'Validation failed',
        details
      });
    }
    
    req.query = value;
    next();
  };
};

module.exports = {
  // Schemas
  messageSchema,
  sendGroupMessageSchema,
  createConversationSchema,
  createGroupSchema,
  updateGroupSchema,
  addGroupMemberSchema,
  removeGroupMemberSchema,
  registerSchema,
  loginSchema,
  refreshTokenSchema,
  addReactionSchema,
  
  // Validators
  validate,
  validateQuery
};
