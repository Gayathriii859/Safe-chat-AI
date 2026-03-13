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

module.exports = mongoose.model('ModerationAlert', moderationAlertSchema);