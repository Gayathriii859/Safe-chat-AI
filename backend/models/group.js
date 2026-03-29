const mongoose = require('mongoose');

const groupSchema = new mongoose.Schema({
  id: { 
    type: String, 
    unique: true, 
    required: true,
    index: true 
  },
  name: { 
    type: String, 
    required: true,
    minlength: 1,
    maxlength: 100,
    trim: true
  },
  description: { 
    type: String, 
    maxlength: 500,
    trim: true,
    default: ''
  },
  ownerId: { 
    type: mongoose.Schema.Types.ObjectId, 
    ref: 'User', 
    required: true,
    index: true
  },
  created_at: { 
    type: Date, 
    default: Date.now,
    index: true
  },
  updated_at: { 
    type: Date, 
    default: Date.now
  },
  isActive: {
    type: Boolean,
    default: true,
    index: true
  }
});

// ===== DATABASE INDEXES =====
// Optimize for common group queries
groupSchema.index({ ownerId: 1 }); // Find groups by owner
groupSchema.index({ isActive: 1, created_at: -1 }); // Find active groups, sorted by recency
groupSchema.index({ id: 1, isActive: 1 }); // Unique active group ID lookup

// Auto-update the updated_at timestamp before saving
groupSchema.pre('save', function(next) {
  this.updated_at = new Date();
  next();
});

module.exports = mongoose.model('Group', groupSchema);
