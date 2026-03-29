const mongoose = require('mongoose');

const messageSchema = new mongoose.Schema({
  id: { type: String, unique: true },
  // Message type: 'text', 'image', 'file', 'audio'
  messageType: { type: String, enum: ['text', 'image', 'file', 'audio'], default: 'text' },
  // For E2EE: store ciphertext fields only. Plaintext `content` is deprecated and not stored by default.
  // Optional client-side temporary id to reconcile optimistic messages
  client_temp_id: { type: String, default: null },
  content: { type: String, default: null },
  ciphertext: { type: String, default: null },
  nonce: { type: String, default: null },
  sender_pubkey: { type: String, default: null },
  // File/Image/Audio attachment support
  file_url: { type: String, default: null },
  file_name: { type: String, default: null },
  file_size: { type: Number, default: null },
  file_type: { type: String, default: null },
  // Audio-specific metadata
  audio_duration: { type: Number, default: null }, // Duration in seconds
  audio_waveform: { type: String, default: null }, // Base64 encoded waveform data for visualization
  // User and conversation/group info
  user_id: String,
  recipient_id: String,
  conversation_id: String,
  group_id: { type: String, default: null }, // For group messages
  created_at: String,
  // Moderation and toxicity
  is_abusive: Boolean,
  abuse_score: Number,
  abuse_type: String,
  severity: String,
  emotions: { type: Array, default: [] },
  category_hits: { type: Object, default: {} },
  analysis_source: { type: String, default: 'server' },
  analysis_version: { type: String, default: 'moderation-v2' },
  classification: { type: String, default: 'normal_message' },
  moderation_status: { type: String, default: 'allowed' },
  review_status: { type: String, default: 'cleared' },
  recommended_action: { type: String, default: 'allow' },
  is_quarantined: { type: Boolean, default: false },
  quarantine_reason: { type: String, default: null },
  user_reports: { type: Number, default: 0 },
  is_flagged: { type: Boolean, default: false },
  // read receipts: array of { user_id, read_at }
  read_by: { type: Array, default: [] },
});

// ===== DATABASE INDEXES =====
// Add indexes on frequently queried fields to improve query performance
messageSchema.index({ conversation_id: 1, created_at: -1 }); // For fetching conversation messages
messageSchema.index({ group_id: 1, created_at: -1 }); // For fetching group messages
messageSchema.index({ user_id: 1, created_at: -1 }); // For user-specific queries
messageSchema.index({ id: 1 }, { unique: true }); // Unique constraint on message ID
messageSchema.index({ is_abusive: 1, created_at: -1 }); // For finding toxic messages
messageSchema.index({ conversation_id: 1, is_quarantined: 1 }); // For moderation queries
messageSchema.index({ group_id: 1, is_quarantined: 1 }); // For group message moderation queries
messageSchema.index({ user_id: 1, conversation_id: 1, content: 1, created_at: -1 }); // For duplicate message detection

module.exports = mongoose.model('Message', messageSchema);
