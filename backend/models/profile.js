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

module.exports = mongoose.model('Profile', profileSchema);
