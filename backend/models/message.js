const mongoose = require('mongoose');

const messageSchema = new mongoose.Schema({
  id: { type: String, unique: true },
  // For E2EE: store ciphertext fields only. Plaintext `content` is deprecated and not stored by default.
  // Optional client-side temporary id to reconcile optimistic messages
  client_temp_id: { type: String, default: null },
  content: { type: String, default: null },
  ciphertext: { type: String, default: null },
  nonce: { type: String, default: null },
  sender_pubkey: { type: String, default: null },
  // File attachment support
  file_url: { type: String, default: null },
  file_name: { type: String, default: null },
  file_size: { type: Number, default: null },
  file_type: { type: String, default: null },
  user_id: String,
  recipient_id: String,
  conversation_id: String,
  created_at: String,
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

module.exports = mongoose.model('Message', messageSchema);
