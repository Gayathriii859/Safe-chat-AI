const mongoose = require('mongoose');

// Define allowed roles as constants for type validation
const ROLES = {
  OWNER: 'OWNER',
  ADMIN: 'ADMIN',
  MEMBER: 'MEMBER'
};

const groupMembersSchema = new mongoose.Schema({
  id: { 
    type: String, 
    unique: true, 
    required: true,
    index: true 
  },
  groupId: { 
    type: mongoose.Schema.Types.ObjectId, 
    ref: 'Group', 
    required: true,
    index: true
  },
  userId: { 
    type: mongoose.Schema.Types.ObjectId, 
    ref: 'User', 
    required: true,
    index: true
  },
  role: { 
    type: String, 
    enum: Object.values(ROLES),
    default: ROLES.MEMBER,
    required: true
  },
  joinedAt: { 
    type: Date, 
    default: Date.now,
    index: true
  },
  updated_at: { 
    type: Date, 
    default: Date.now
  }
});

// ===== COMPOUND INDEXES =====
// Ensures a user can only have one membership record per group
groupMembersSchema.index({ groupId: 1, userId: 1 }, { unique: true });

// Optimize for common queries
groupMembersSchema.index({ userId: 1 }); // Find all groups a user belongs to
groupMembersSchema.index({ groupId: 1, role: 1 }); // Find members by role in a group
groupMembersSchema.index({ groupId: 1, joinedAt: -1 }); // Find members sorted by join time

// Auto-update the updated_at timestamp before saving
groupMembersSchema.pre('save', function(next) {
  this.updated_at = new Date();
  next();
});

// Instance method to check if member has specific role
groupMembersSchema.methods.hasRole = function(role) {
  return this.role === role;
};

// Instance method to check if member has admin or owner privileges
groupMembersSchema.methods.isPrivileged = function() {
  return this.role === ROLES.OWNER || this.role === ROLES.ADMIN;
};

module.exports = {
  GroupMembers: mongoose.model('GroupMembers', groupMembersSchema),
  ROLES
};
