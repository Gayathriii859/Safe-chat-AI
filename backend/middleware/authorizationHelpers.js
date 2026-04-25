// ===== AUTHORIZATION HELPERS =====
// Centralized authorization middleware for DRY code

const Conversation = require('../models/conversation');
const Group = require('../models/group');
const { GroupMembers } = require('../models/groupMembers');
const Message = require('../models/message');
const auditLogger = require('../utils/auditLogger');

/**
 * Verify user has access to a conversation
 * @param {string} paramName - Name of the URL param containing conversation ID
 */
const verifyConversationAccess = (paramName = 'id') => {
  return async (req, res, next) => {
    try {
      const convId = req.params[paramName];
      const userId = req.user.id;
      
      if (!convId) {
        return res.status(400).json({ error: 'Conversation ID required' });
      }
      
      const conversation = await Conversation.findOne({ id: convId }).lean();
      if (!conversation) {
        // ✅ Audit: Attempted access to non-existent conversation
        auditLogger.logAuthorizationFailure(userId, `conversation:${convId}`, 'READ', {
          reason: 'Conversation not found'
        });
        return res.status(404).json({ error: 'Conversation not found' });
      }
      
      // ✅ CRITICAL: Verify user is participant
      if (!conversation.participant_ids.includes(userId)) {
        // ✅ Audit: Unauthorized access attempt
        auditLogger.logAuthorizationFailure(userId, `conversation:${convId}`, 'READ', {
          reason: 'Not a participant',
          participants: conversation.participant_ids.length
        });
        return res.status(403).json({ error: 'You do not have access to this conversation' });
      }
      
      req.conversation = conversation;
      next();
    } catch (err) {
      auditLogger.log('PERMISSION_DENIED', req.user?.id, {
        resource: 'conversation',
        error: err.message
      });
      res.status(500).json({ error: 'Authorization check failed' });
    }
  };
};

/**
 * Verify user is a group member
 * @param {string} paramName - Name of the URL param containing group ID
 */
const verifyGroupAccess = (paramName = 'id') => {
  return async (req, res, next) => {
    try {
      const groupId = req.params[paramName];
      const userId = req.user.id;
      
      if (!groupId) {
        return res.status(400).json({ error: 'Group ID required' });
      }
      
      const group = await Group.findOne({ id: groupId });
      if (!group) {
        return res.status(404).json({ error: 'Group not found' });
      }
      
      const membership = await GroupMembers.findOne({
        groupId: group._id,
        userId: userId
      }).lean();
      
      if (!membership) {
        // ✅ Audit: Unauthorized group access attempt
        auditLogger.logAuthorizationFailure(userId, `group:${groupId}`, 'READ', {
          reason: 'Not a group member'
        });
        return res.status(403).json({ error: 'You are not a member of this group' });
      }
      
      req.groupMembership = membership;
      req.groupId = groupId;
      next();
    } catch (err) {
      auditLogger.log('PERMISSION_DENIED', req.user?.id, {
        resource: 'group',
        error: err.message
      });
      res.status(500).json({ error: 'Authorization check failed' });
    }
  };
};

/**
 * Verify user is group admin or owner
 * @param {string} paramName - Name of the URL param containing group ID
 */
const verifyGroupAdmin = (paramName = 'id') => {
  return async (req, res, next) => {
    try {
      const groupId = req.params[paramName];
      const userId = req.user.id;
      
      const group = await Group.findOne({ id: groupId });
      if (!group) {
        return res.status(404).json({ error: 'Group not found' });
      }
      
      const membership = await GroupMembers.findOne({
        groupId: group._id,
        userId: userId
      }).lean();
      
      if (!membership || (membership.role !== 'ADMIN' && membership.role !== 'OWNER')) {
        // ✅ Audit: Unauthorized admin action
        auditLogger.logAuthorizationFailure(userId, `group:${groupId}`, 'ADMIN', {
          reason: 'Insufficient permissions',
          role: membership?.role || 'none'
        });
        return res.status(403).json({ error: 'Only group admins or owners can perform this action' });
      }
      
      req.groupMembership = membership;
      req.memberData = {
        userId: userId,
        role: membership.role
      };
      next();
    } catch (err) {
      auditLogger.log('PERMISSION_DENIED', req.user?.id, {
        resource: 'group_admin',
        error: err.message
      });
      res.status(500).json({ error: 'Authorization check failed' });
    }
  };
};

/**
 * Verify user owns a message
 */
const verifyMessageOwnership = async (req, res, next) => {
  try {
    const messageId = req.params.messageId;
    const userId = req.user.id;
    
    const message = await Message.findOne({ id: messageId }).lean();
    if (!message) {
      return res.status(404).json({ error: 'Message not found' });
    }
    
    if (message.user_id !== userId) {
      // ✅ Audit: Unauthorized message modification
      auditLogger.logAuthorizationFailure(userId, `message:${messageId}`, 'MODIFY', {
        reason: 'Not message owner',
        owner: message.user_id
      });
      return res.status(403).json({ error: 'You can only modify your own messages' });
    }
    
    req.message = message;
    next();
  } catch (err) {
    auditLogger.log('PERMISSION_DENIED', req.user?.id, {
      resource: 'message',
      error: err.message
    });
    res.status(500).json({ error: 'Authorization check failed' });
  }
};

module.exports = {
  verifyConversationAccess,
  verifyGroupAccess,
  verifyGroupAdmin,
  verifyMessageOwnership
};
