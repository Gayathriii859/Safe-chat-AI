/**
 * System Message Generator
 * Creates formatted system messages using usernames (NOT emails)
 */

const Message = require('../models/message');
const User = require('../models/user');
const { getUserDisplayName } = require('./usernameService');

/**
 * Generate system message for group actions
 * @param {string} action - Action type (MEMBER_ADDED, MEMBER_REMOVED, GROUP_CREATED, etc.)
 * @param {string} actorId - User ID performing the action
 * @param {string} targetId - User ID being acted upon (optional)
 * @param {string} groupId - Group ID
 * @param {string} additionalInfo - Additional context (optional)
 * @returns {Promise<string>} Formatted system message
 */
async function generateSystemMessage(action, actorId, groupId, targetId = null, additionalInfo = null) {
  try {
    // Batch fetch users to avoid N+1 queries
    const userIds = [actorId, targetId].filter(Boolean);
    const users = await User.find({ _id: { $in: userIds } }).select('_id username').lean();
    const usersById = Object.fromEntries(users.map(u => [String(u._id), u]));

    const actorName = usersById[String(actorId)]?.username || 'Unknown User';
    const targetName = targetId ? (usersById[String(targetId)]?.username || 'Unknown User') : null;

    let message = '';

    switch (action) {
      case 'MEMBER_ADDED': {
        message = `${actorName} added ${targetName}`;
        break;
      }

      case 'MEMBER_REMOVED': {
        message = `${actorName} removed ${targetName}`;
        break;
      }

      case 'MEMBER_LEFT': {
        message = `${actorName} left the group`;
        break;
      }

      case 'MEMBER_PROMOTED': {
        message = `${actorName} promoted ${targetName} to admin`;
        break;
      }

      case 'MEMBER_DEMOTED': {
        message = `${actorName} demoted ${targetName}`;
        break;
      }

      case 'GROUP_CREATED': {
        const groupName = additionalInfo || 'New Group';
        message = `${actorName} created group "${groupName}"`;
        break;
      }

      case 'GROUP_RENAMED': {
        const newName = additionalInfo || 'Untitled Group';
        message = `${actorName} renamed the group to "${newName}"`;
        break;
      }

      case 'GROUP_DISBANDED': {
        message = `${actorName} disbanded the group`;
        break;
      }

      case 'DESCRIPTION_CHANGED': {
        message = `${actorName} changed the group description`;
        break;
      }

      case 'ADMIN_RIGHTS_GRANTED': {
        message = `${actorName} made ${targetName} an admin`;
        break;
      }

      case 'ADMIN_RIGHTS_REVOKED': {
        message = `${actorName} removed admin rights from ${targetName}`;
        break;
      }

      default:
        message = `${actorName} performed an action`;
    }

    return message;
  } catch (error) {
    console.error('Error generating system message:', error);
    return 'System action occurred';
  }
}

/**
 * Create and save a system message
 * @param {object} params - Parameters
 * @param {string} params.action - Action type
 * @param {string} params.actorId - Actor user ID
 * @param {string} params.groupId - Group ID
 * @param {string} params.targetId - Target user ID (optional)
 * @param {string} params.additionalInfo - Additional context (optional)
 * @returns {Promise<object>} Created system message
 */
async function createSystemMessage(params) {
  try {
    const { action, actorId, groupId, targetId, additionalInfo } = params;

    // Generate message content
    const content = await generateSystemMessage(action, actorId, groupId, targetId, additionalInfo);

    // Create message document
    const message = new Message({
      id: `msg_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
      group_id: groupId,
      conversation_id: null,
      user_id: null, // System messages don't have a sender
      type: 'SYSTEM',
      messageType: 'text',
      content,
      created_at: new Date().toISOString(),
      is_deleted: false,
      read_by: []
    });

    await message.save();
    
    return {
      id: message.id,
      content: message.content,
      type: 'SYSTEM',
      username: 'System',
      createdAt: message.created_at
    };
  } catch (error) {
    console.error('Error creating system message:', error);
    throw error;
  }
}

module.exports = {
  generateSystemMessage,
  createSystemMessage
};
