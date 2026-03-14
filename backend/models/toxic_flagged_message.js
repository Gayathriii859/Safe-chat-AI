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

// Index for efficient querying
toxicFlaggedMessageSchema.index({ created_at: -1 });
toxicFlaggedMessageSchema.index({ user_id: 1 });
toxicFlaggedMessageSchema.index({ message_id: 1 });
toxicFlaggedMessageSchema.index({ moderation_status: 1 });
toxicFlaggedMessageSchema.index({ toxicity_score: -1 });

module.exports = mongoose.model('ToxicFlaggedMessage', toxicFlaggedMessageSchema);
