/**
 * Socket.IO Emission Helper
 * Centralized handler for emitting system messages to group members
 */

/**
 * Emit system message to all members in a group with real-time updates
 * @param {object} ioServer - Socket.IO server instance
 * @param {string} groupId - Group ID
 * @param {object} systemMessage - System message object { id, content, type, createdAt, actionType }
 * @param {object} options - Additional options
 *   - includeCreator {boolean}: Include the user who triggered the action (default: true)
 *   - metadata {object}: Additional metadata to include
 */
function emitSystemMessage(ioServer, groupId, systemMessage, options = {}) {
  if (!ioServer || !groupId || !systemMessage) {
    console.error('Invalid parameters for emitSystemMessage');
    return false;
  }

  try {
    const payload = {
      id: systemMessage.id,
      groupId: systemMessage.groupId || groupId,
      content: systemMessage.content,
      type: 'SYSTEM',
      messageType: 'text',
      createdAt: systemMessage.createdAt,
      actionType: systemMessage.actionType,
      senderProfile: null, // No sender for system messages
      userId: null,
      timestamp: new Date().getTime(),
      ...options.metadata,
    };

    // Emit to all members in this group
    ioServer.to(`group:${groupId}`).emit('group:system-message', payload);

    // Also emit to a general group updates channel for non-chat listeners
    ioServer.to(`group:${groupId}`).emit('group:message-update', {
      type: 'SYSTEM',
      message: payload,
    });

    console.log(`✓ System message emitted to group ${groupId}:`, systemMessage.content);
    return true;
  } catch (error) {
    console.error('Error emitting system message:', error);
    return false;
  }
}

/**
 * Emit multiple system messages (batch emission)
 * @param {object} ioServer - Socket.IO server instance
 * @param {string} groupId - Group ID
 * @param {array} systemMessages - Array of system message objects
 * @param {object} options - Additional options
 */
function emitBatchSystemMessages(ioServer, groupId, systemMessages, options = {}) {
  try {
    systemMessages.forEach((message) => {
      emitSystemMessage(ioServer, groupId, message, options);
    });
    return true;
  } catch (error) {
    console.error('Error emitting batch system messages:', error);
    return false;
  }
}

/**
 * Emit system message with notification to users
 * (for critical group actions that should notify even when not in chat)
 * @param {object} ioServer - Socket.IO server instance
 * @param {string} groupId - Group ID
 * @param {array} memberIds - Array of member IDs to notify
 * @param {object} systemMessage - System message object
 */
function emitSystemMessageWithNotification(ioServer, groupId, memberIds, systemMessage) {
  try {
    // Emit to group chat
    emitSystemMessage(ioServer, groupId, systemMessage);

    // Also send notification to each member
    if (Array.isArray(memberIds)) {
      memberIds.forEach((memberId) => {
        ioServer.to(`user:${memberId}`).emit('group:system-notification', {
          groupId,
          message: systemMessage.content,
          actionType: systemMessage.actionType,
          timestamp: new Date().getTime(),
          sound: true, // Trigger notification sound
        });
      });
    }

    return true;
  } catch (error) {
    console.error('Error emitting system message with notification:', error);
    return false;
  }
}

/**
 * Acknowledge that system message was received by a client
 * (useful for message delivery confirmation)
 * @param {object} socket - Socket instance
 * @param {string} messageId - Message ID
 * @param {string} userId - User ID
 */
function acknowledgeSystemMessageReceipt(socket, messageId, userId) {
  try {
    socket.emit('system-message:acknowledged', {
      messageId,
      userId,
      timestamp: new Date().getTime(),
    });
  } catch (error) {
    console.error('Error acknowledging system message:', error);
  }
}

module.exports = {
  emitSystemMessage,
  emitBatchSystemMessages,
  emitSystemMessageWithNotification,
  acknowledgeSystemMessageReceipt,
};
