/**
 * Socket.IO Message Event Handlers
 * Handles real-time messaging events: send, receive, typing, read receipts, reactions
 */

const messageService = require('../utils/messageService');
const Profile = require('../models/profile');

// Track typing users per conversation
const typingUsers = new Map(); // { conversationId: Set(userIds) }

/**
 * Initialize message socket handlers
 * @param {Socket} socket - Socket.IO socket instance
 * @param {Object} io - Socket.IO server instance
 */
function initializeMessageHandlers(socket, io) {
  // ===== SEND MESSAGE =====
  socket.on('send_message', async (data) => {
    try {
      const {
        conversationId,
        groupId,
        userId,
        content,
        messageType = 'text',
        fileUrl = null,
        fileName = null,
        replyToId = null,
        clientTempId = null
      } = data;

      // Validate required fields
      if (!userId || (!conversationId && !groupId) || !content) {
        socket.emit('send_message_error', {
          error: 'Missing required fields'
        });
        return;
      }

      // Create message data
      const messageData = {
        user_id: userId,
        conversation_id: conversationId || null,
        group_id: groupId || null,
        content,
        messageType,
        type: 'USER',
        client_temp_id: clientTempId,
        file_url: fileUrl,
        file_name: fileName
      };

      // Handle reply
      if (replyToId) {
        messageData.replyTo = {
          messageId: replyToId,
          content: await getReplyPreviewContent(replyToId),
          senderName: null
        };
      }

      // Save message to database
      const savedMessage = await messageService.createMessage(messageData);

      // Get sender info for display
      const senderProfile = await Profile.findOne({ user_id: userId });
      const senderName = senderProfile?.name || 'User';
      const senderAvatar = senderProfile?.profile_pic || null;

      // Format message for broadcast with sender info
      const messageForBroadcast = {
        id: savedMessage.id,
        conversationId: savedMessage.conversation_id,
        groupId: savedMessage.group_id,
        userId: savedMessage.user_id,
        userName: senderName,
        userAvatar: senderAvatar,
        content: savedMessage.content,
        messageType: savedMessage.messageType,
        fileUrl: savedMessage.file_url,
        fileName: savedMessage.file_name,
        replyTo: savedMessage.replyTo,
        reactions: savedMessage.reactions,
        readBy: savedMessage.read_by,
        isEdited: savedMessage.isEdited,
        isDeleted: savedMessage.isDeleted,
        createdAt: savedMessage.created_at,
        clientTempId: clientTempId
      };

      // Emit to receiver: send_message_success for sender's client
      socket.emit('send_message_success', {
        message: messageForBroadcast,
        messageId: savedMessage.id,
        clientTempId,
        timestamp: new Date().toISOString()
      });

      // Broadcast to conversation/group
      const roomId = groupId ? `group:${groupId}` : `conversation:${conversationId}`;
      socket.broadcast.to(roomId).emit('receive_message', {
        message: messageForBroadcast,
        timestamp: new Date().toISOString()
      });

      // Emit to sender as well (for own message display)
      socket.emit('receive_message', {
        message: messageForBroadcast,
        timestamp: new Date().toISOString()
      });

      console.log(`✓ Message sent: ${savedMessage.id} in ${roomId}`);
    } catch (error) {
      console.error('Error sending message:', error);
      socket.emit('send_message_error', {
        error: error.message,
        clientTempId: data.clientTempId
      });
    }
  });

  // ===== TYPING INDICATOR =====
  socket.on('typing', (data) => {
    try {
      const { conversationId, groupId, userId, userName } = data;
      const roomId = groupId ? `group:${groupId}` : `conversation:${conversationId}`;

      // Track typing user
      if (!typingUsers.has(roomId)) {
        typingUsers.set(roomId, new Set());
      }
      typingUsers.get(roomId).add(userId);

      // Broadcast typing indicator
      io.to(roomId).emit('user_typing', {
        userId,
        userName,
        roomId
      });

      // Auto-clear after 5 seconds
      setTimeout(() => {
        const users = typingUsers.get(roomId);
        if (users) {
          users.delete(userId);
          if (users.size === 0) {
            typingUsers.delete(roomId);
          }
        }
      }, 5000);
    } catch (error) {
      console.error('Error handling typing:', error);
    }
  });

  // ===== STOP TYPING =====
  socket.on('stop_typing', (data) => {
    try {
      const { conversationId, groupId, userId } = data;
      const roomId = groupId ? `group:${groupId}` : `conversation:${conversationId}`;

      // Remove typing user
      if (typingUsers.has(roomId)) {
        typingUsers.get(roomId).delete(userId);
        if (typingUsers.get(roomId).size === 0) {
          typingUsers.delete(roomId);
        }
      }

      // Broadcast stop typing
      io.to(roomId).emit('user_stop_typing', {
        userId,
        roomId
      });
    } catch (error) {
      console.error('Error handling stop typing:', error);
    }
  });

  // ===== MESSAGE READ RECEIPT =====
  socket.on('message_read', async (data) => {
    try {
      const { messageId, userId, conversationId, groupId } = data;

      // Mark as read in database
      await messageService.markMessageAsRead(messageId, userId);

      const roomId = groupId ? `group:${groupId}` : `conversation:${conversationId}`;

      // Broadcast read receipt
      io.to(roomId).emit('message_read_receipt', {
        messageId,
        userId,
        readAt: new Date().toISOString()
      });
    } catch (error) {
      console.error('Error marking message as read:', error);
    }
  });

  // ===== MARK MULTIPLE MESSAGES AS READ =====
  socket.on('messages_read_batch', async (data) => {
    try {
      const { messageIds, userId, conversationId, groupId } = data;

      // Mark all as read
      await messageService.markMessagesAsRead(messageIds, userId);

      const roomId = groupId ? `group:${groupId}` : `conversation:${conversationId}`;

      // Broadcast batch read receipt
      io.to(roomId).emit('messages_read_receipt_batch', {
        messageIds,
        userId,
        readAt: new Date().toISOString()
      });
    } catch (error) {
      console.error('Error marking messages as read:', error);
    }
  });

  // ===== MESSAGE REACTION =====
  socket.on('message_reaction', async (data) => {
    try {
      const { messageId, userId, emoji, conversationId, groupId, action = 'add' } = data;

      let updatedMessage;
      if (action === 'remove') {
        updatedMessage = await messageService.removeReaction(messageId, userId, emoji);
      } else {
        updatedMessage = await messageService.addReaction(messageId, userId, emoji);
      }

      const roomId = groupId ? `group:${groupId}` : `conversation:${conversationId}`;

      // Broadcast reaction update
      io.to(roomId).emit('message_reaction_update', {
        messageId,
        reactions: updatedMessage.reactions,
        action,
        userId,
        emoji
      });
    } catch (error) {
      console.error('Error handling message reaction:', error);
      socket.emit('message_reaction_error', {
        error: error.message,
        messageId: data.messageId
      });
    }
  });

  // ===== MESSAGE EDIT =====
  socket.on('message_edit', async (data) => {
    try {
      const { messageId, userId, newContent, conversationId, groupId } = data;

      // Edit message
      const updatedMessage = await messageService.editMessage(messageId, userId, newContent);

      const roomId = groupId ? `group:${groupId}` : `conversation:${conversationId}`;

      // Broadcast edited message
      io.to(roomId).emit('message_edited', {
        messageId,
        newContent,
        isEdited: true,
        editedAt: updatedMessage.editedAt,
        editCount: updatedMessage.editHistory.length
      });
    } catch (error) {
      console.error('Error editing message:', error);
      socket.emit('message_edit_error', {
        error: error.message,
        messageId: data.messageId
      });
    }
  });

  // ===== MESSAGE DELETE =====
  socket.on('message_delete', async (data) => {
    try {
      const { messageId, userId, conversationId, groupId, isAdmin = false } = data;

      // Delete message
      const deletedMessage = await messageService.deleteMessage(messageId, userId, isAdmin);

      const roomId = groupId ? `group:${groupId}` : `conversation:${conversationId}`;

      // Broadcast deleted message
      io.to(roomId).emit('message_deleted', {
        messageId,
        deletedAt: deletedMessage.deletedAt,
        deletedBy: userId
      });
    } catch (error) {
      console.error('Error deleting message:', error);
      socket.emit('message_delete_error', {
        error: error.message,
        messageId: data.messageId
      });
    }
  });

  // ===== GROUP SYSTEM MESSAGE =====
  socket.on('group_system_message', async (data) => {
    try {
      const {
        groupId,
        actionType, // 'MEMBER_ADDED', 'MEMBER_REMOVED', 'MEMBER_PROMOTED', 'MEMBER_DEMOTED'
        actorId,
        targetId,
        actorName,
        targetName
      } = data;

      // Format system message content
      let content;
      switch (actionType) {
        case 'MEMBER_ADDED':
          content = `${actorName} added ${targetName}`;
          break;
        case 'MEMBER_REMOVED':
          content = `${actorName} removed ${targetName}`;
          break;
        case 'MEMBER_PROMOTED':
          content = `${actorName} made ${targetName} an admin`;
          break;
        case 'MEMBER_DEMOTED':
          content = `${actorName} removed ${targetName} as admin`;
          break;
        default:
          content = `Group action: ${actionType}`;
      }

      // Create system message
      const systemMessage = await messageService.createMessage({
        group_id: groupId,
        user_id: null, // System messages have no sender
        content,
        messageType: 'text',
        type: 'SYSTEM'
      });

      // Broadcast system message
      io.to(`group:${groupId}`).emit('receive_system_message', {
        message: {
          id: systemMessage.id,
          groupId,
          content,
          actionType,
          type: 'SYSTEM',
          createdAt: systemMessage.created_at
        },
        timestamp: new Date().toISOString()
      });

      console.log(`✓ System message: ${content}`);
    } catch (error) {
      console.error('Error sending system message:', error);
    }
  });

  // ===== DISCONNECT =====
  socket.on('disconnect', () => {
    // Clean up typing users
    for (const [roomId, users] of typingUsers.entries()) {
      if (users.has(socket.userId)) {
        users.delete(socket.userId);
        if (users.size === 0) {
          typingUsers.delete(roomId);
        }
      }
    }

    console.log(`✓ User disconnected: ${socket.id}`);
  });

  return socket;
}

/**
 * Helper: Get preview text for reply
 */
async function getReplyPreviewContent(messageId) {
  try {
    const message = await messageService.getMessageById(messageId);
    if (!message) return '[Message not found]';

    if (message.isDeleted) return '[Message was deleted]';

    if (message.messageType !== 'text') {
      return `[${message.messageType.toUpperCase()} message]`;
    }

    return message.content.substring(0, 100);
  } catch (error) {
    return '[Unable to load message]';
  }
}

module.exports = {
  initializeMessageHandlers,
  typingUsers
};
