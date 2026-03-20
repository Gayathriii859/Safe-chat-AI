const mongoose = require('mongoose');

const moderationAlertSchema = new mongoose.Schema({
  id: { type: String, unique: true },
  message_id: String,
  conversation_id: String,
  user_id: String,
  severity: String,
  abuse_type: String,
  abuse_score: Number,
  classification: String,
  recommended_action: String,
  review_status: String,
  status: { type: String, default: 'open' },
  is_quarantined: { type: Boolean, default: false },
  notify_guardian: { type: Boolean, default: false },
  recipient_ids: { type: [String], default: [] },
  recipient_roles: { type: [String], default: [] },
  content_preview: String,
  category_hits: { type: Object, default: {} },
  emotions: { type: Array, default: [] },
  source: { type: String, default: 'system' },
  resolved_by: { type: String, default: null },
  resolved_at: { type: String, default: null },
  created_at: String,
  updated_at: String,
});

// ===== DATABASE INDEXES =====
// Add indexes on frequently queried fields to improve query performance
moderationAlertSchema.index({ id: 1 }, { unique: true }); // Unique constraint on alert ID
moderationAlertSchema.index({ message_id: 1 }); // For finding alerts by message
moderationAlertSchema.index({ conversation_id: 1 }); // For conversation-level queries
moderationAlertSchema.index({ user_id: 1 }); // For user-specific alerts
moderationAlertSchema.index({ status: 1, created_at: -1 }); // For open/closed alerts sorted by date
moderationAlertSchema.index({ severity: 1, status: 1 }); // For severity-based filtering
moderationAlertSchema.index({ review_status: 1, created_at: -1 }); // For reviewing alerts
moderationAlertSchema.index({ is_quarantined: 1, created_at: -1 }); // For quarantine queries

module.exports = mongoose.model('ModerationAlert', moderationAlertSchema);