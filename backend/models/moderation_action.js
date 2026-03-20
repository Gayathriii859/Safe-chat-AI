const mongoose = require('mongoose');

const moderationSchema = new mongoose.Schema({
  id: { type: String, unique: true },
  message_id: String,
  user_id: String,
  moderator_id: String,
  action_type: String,
  reason: String,
  expires_at: String,
  created_at: String,
});

// ===== DATABASE INDEXES =====
// Add indexes on frequently queried fields to improve query performance
moderationSchema.index({ id: 1 }, { unique: true }); // Unique constraint on action ID
moderationSchema.index({ message_id: 1 }); // For finding actions by message
moderationSchema.index({ user_id: 1, created_at: -1 }); // For user moderation history
moderationSchema.index({ moderator_id: 1, created_at: -1 }); // For moderator audit trail
moderationSchema.index({ action_type: 1, created_at: -1 }); // For action type queries
moderationSchema.index({ expires_at: 1 }); // For expiring temporary bans

module.exports = mongoose.model('ModerationAction', moderationSchema);
