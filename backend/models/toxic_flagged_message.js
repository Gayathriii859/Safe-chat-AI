const mongoose = require('mongoose');

const toxicFlaggedMessageSchema = new mongoose.Schema({
  id: { type: String, unique: true },
  message_id: String,
  conversation_id: String,
  user_id: String,
  username: String,
  email: String,
  message_content: String,
  toxicity_score: Number,
  toxic_categories: {
    toxic: { type: Number, default: 0 },
    severe_toxic: { type: Number, default: 0 },
    insult: { type: Number, default: 0 },
    threat: { type: Number, default: 0 },
    obscene: { type: Number, default: 0 },
    hate_speech: { type: Number, default: 0 },
    cyberbullying: { type: Number, default: 0 },
    harassment: { type: Number, default: 0 },
    abuse: { type: Number, default: 0 },
    identity_hate: { type: Number, default: 0 },
  },
  primary_category: String,
  confidence: Number,
  model_version: String,
  model_name: String,
  user_notification_sent: { type: Boolean, default: false },
  user_notification_at: Date,
  admin_notification_sent: { type: Boolean, default: false },
  admin_notification_at: Date,
  admin_emails_notified: [String],
  notification_attempts: { type: Number, default: 0 },
  last_notification_attempt: Date,
  notification_error: String,
  moderation_status: { 
    type: String, 
    enum: ['pending', 'reviewed', 'resolved', 'dismissed'],
    default: 'pending'
  },
  moderator_action: String,
  moderator_id: String,
  moderator_notes: String,
  resolved_at: Date,
  is_appeal: { type: Boolean, default: false },
  appeal_reason: String,
  created_at: { type: Date, default: Date.now },
  updated_at: { type: Date, default: Date.now },
});

// ===== DATABASE INDEXES =====
// Index for efficient querying - both existing and new optimizations
toxicFlaggedMessageSchema.index({ id: 1 }, { unique: true }); // Unique constraint on message ID
toxicFlaggedMessageSchema.index({ created_at: -1 }); // Sorting by creation date
toxicFlaggedMessageSchema.index({ user_id: 1 }); // User-specific queries
toxicFlaggedMessageSchema.index({ message_id: 1 }); // Message lookups
toxicFlaggedMessageSchema.index({ conversation_id: 1 }); // Conversation-level queries
toxicFlaggedMessageSchema.index({ moderation_status: 1 }); // Filtering by status
toxicFlaggedMessageSchema.index({ toxicity_score: -1 }); // Sorting by severity
toxicFlaggedMessageSchema.index({ moderation_status: 1, created_at: -1 }); // Compound index for pending reviews
toxicFlaggedMessageSchema.index({ user_id: 1, moderation_status: 1 }); // User alerts by status
toxicFlaggedMessageSchema.index({ primary_category: 1, moderation_status: 1 }); // Category filtering

module.exports = mongoose.model('ToxicFlaggedMessage', toxicFlaggedMessageSchema);
