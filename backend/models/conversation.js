const mongoose = require('mongoose');

const conversationSchema = new mongoose.Schema({
  id: { type: String, unique: true },
  participant_ids: { type: Array, default: [] },
  created_at: String,
  last_message_at: String,
});

// ===== DATABASE INDEXES =====
// Add indexes on frequently queried fields to improve query performance
conversationSchema.index({ id: 1 }, { unique: true }); // Unique constraint on conversation ID
conversationSchema.index({ participant_ids: 1 }); // For finding conversations by participant
conversationSchema.index({ last_message_at: -1 }); // For sorting conversations by recency
conversationSchema.index({ created_at: -1 }); // For sorting by creation time
conversationSchema.index({ participant_ids: 1, last_message_at: -1 }); // Compound index for common query pattern

module.exports = mongoose.model('Conversation', conversationSchema);
