/**
 * System Message Helper
 * Generates formatted system messages for group actions
 * Ensures consistency across the application
 */

const { v4: uuidv4 } = require('uuid');
const Message = require('../models/message');

/**
 * System message action types
 */
const SYSTEM_MESSAGE_TYPES = {
  MEMBER_ADDED: 'MEMBER_ADDED',
  MEMBER_REMOVED: 'MEMBER_REMOVED',
  MEMBER_PROMOTED: 'MEMBER_PROMOTED',
  MEMBER_DEMOTED: 'MEMBER_DEMOTED',
  GROUP_CREATED: 'GROUP_CREATED',
};

/**
 * Format system message text based on action type
 * @param {string} actionType - Type of action (MEMBER_ADDED, MEMBER_REMOVED, etc.)
 * @param {string} actorName - Name of user performing action
 * @param {string} targetName - Name of user being acted upon
 * @returns {string} Formatted message text
 */
function formatSystemMessage(actionType, actorName, targetName) {
  const messages = {
    [SYSTEM_MESSAGE_TYPES.MEMBER_ADDED]: `${actorName} added ${targetName}`,
    [SYSTEM_MESSAGE_TYPES.MEMBER_REMOVED]: `${actorName} removed ${targetName}`,
    [SYSTEM_MESSAGE_TYPES.MEMBER_PROMOTED]: `${actorName} made ${targetName} an admin`,
    [SYSTEM_MESSAGE_TYPES.MEMBER_DEMOTED]: `${actorName} removed ${targetName} as admin`,
    [SYSTEM_MESSAGE_TYPES.GROUP_CREATED]: `${actorName} created the group`,
  };

  return messages[actionType] || 'System notification';
}

/**
 * Create a system message in the database
 * @param {string} groupId - Group ID where message is sent
 * @param {string} actionType - Type of system action
 * @param {string} actorName - Name of user performing action
 * @param {string} targetName - Name of user being acted upon
 * @param {object} additionalData - Additional metadata
 * @returns {Promise<object>} Created message object
 */
async function createSystemMessage(groupId, actionType, actorName, targetName, additionalData = {}) {
  try {
    if (!groupId) {
      throw new Error('GROUP_ID_REQUIRED');
    }

    const messageText = formatSystemMessage(actionType, actorName, targetName);
    const now = new Date().toISOString();

    const message = await Message.create({
      id: uuidv4(),
      group_id: groupId,
      user_id: null, // System messages have no sender
      content: messageText,
      type: 'SYSTEM', // Mark as system message
      messageType: 'text',
      created_at: now,
      ...additionalData,
    });

    return {
      success: true,
      message: {
        id: message.id,
        groupId: message.group_id,
        content: message.content,
        type: 'SYSTEM',
        messageType: 'text',
        createdAt: message.created_at,
        actionType, // Include action type for frontend
      },
    };
  } catch (error) {
    console.error('Error creating system message:', error);
    return {
      success: false,
      error: error.message,
    };
  }
}

/**
 * Format system message for Socket.IO emission
 * @param {object} messageData - Message data from database
 * @returns {object} Formatted message for client
 */
function formatSystemMessageForClient(messageData) {
  return {
    id: messageData.id,
    groupId: messageData.group_id,
    content: messageData.content,
    type: 'SYSTEM',
    messageType: 'text',
    createdAt: messageData.created_at,
    // For system messages, no sender profile
    senderProfile: null,
    userId: null,
  };
}

/**
 * Batch create system messages (useful for group creation)
 * @param {string} groupId - Group ID
 * @param {array} actions - Array of action objects { actionType, actorName, targetName }
 * @returns {Promise<array>} Array of created messages
 */
async function createBatchSystemMessages(groupId, actions) {
  try {
    const messages = [];
    for (const action of actions) {
      const result = await createSystemMessage(
        groupId,
        action.actionType,
        action.actorName,
        action.targetName,
        action.additionalData
      );
      if (result.success) {
        messages.push(result.message);
      }
    }
    return messages;
  } catch (error) {
    console.error('Error creating batch system messages:', error);
    return [];
  }
}

/**
 * Get system messages for a group (for loading chat history)
 * @param {string} groupId - Group ID
 * @param {number} limit - Maximum number of messages to retrieve
 * @param {number} skip - Number of messages to skip
 * @returns {Promise<array>} Array of system messages
 */
async function getGroupSystemMessages(groupId, limit = 50, skip = 0) {
  try {
    const messages = await Message.find({
      group_id: groupId,
      type: 'SYSTEM',
    })
      .sort({ created_at: -1 })
      .skip(skip)
      .limit(limit)
      .lean();

    return messages.map(formatSystemMessageForClient);
  } catch (error) {
    console.error('Error fetching system messages:', error);
    return [];
  }
}

/**
 * Verify that a system message is valid (cannot be created from client)
 * Safety check to ensure only backend generates system messages
 * @param {object} messageData - Message data from client
 * @returns {boolean} True if message is NOT a system message attempt
 */
function validateUserMessage(messageData) {
  // Reject any attempt to set type as SYSTEM from client
  if (messageData.type === 'SYSTEM') {
    return false;
  }
  // Reject if user_id is null (system messages only)
  if (!messageData.user_id) {
    return false;
  }
  return true;
}

module.exports = {
  SYSTEM_MESSAGE_TYPES,
  formatSystemMessage,
  createSystemMessage,
  formatSystemMessageForClient,
  createBatchSystemMessages,
  getGroupSystemMessages,
  validateUserMessage,
};
