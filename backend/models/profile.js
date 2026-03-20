const mongoose = require('mongoose');

const profileSchema = new mongoose.Schema({
  user_id: { type: String, unique: true },
  username: String,
  // public key for end-to-end encryption (base64 / hex)
  public_key: { type: String, default: null },
  avatar_url: String,
  created_at: String,
  roles: { type: [String], default: ['user'] },
  guardian_user_id: { type: String, default: null },
  guardian_email: { type: String, default: null },
  notification_preferences: {
    type: Object,
    default: {
      alert_moderators: true,
      alert_guardian: false,
    },
  },
});

// ===== DATABASE INDEXES =====
// Add indexes on frequently queried fields to improve query performance
profileSchema.index({ user_id: 1 }, { unique: true }); // Unique constraint on user_id
profileSchema.index({ username: 1 }, { unique: true, sparse: true }); // Unique constraint on username
profileSchema.index({ guardian_user_id: 1 }, { sparse: true }); // For finding profiles by guardian
profileSchema.index({ created_at: -1 }); // For sorting profiles by creation time
profileSchema.index({ roles: 1 }); // For role-based queries

module.exports = mongoose.model('Profile', profileSchema);
