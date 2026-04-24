/**
 * Message Service Utilities
 * Handles all message operations: create, update, delete, reactions, read receipts
 */

const Message = require('../models/message');

// ===== MESSAGE CREATION =====

/**
 * Create a new message
 * @param {Object} messageData - Message data
 * @returns {Promise<Object>} Created message document
 */
async function createMessage(messageData) {
  try {
    // Validate required fields
    if (!messageData.user_id) {
      throw new Error('Message must have a sender (user_id)');
    }

    // For SYSTEM messages, user_id should be null
    if (messageData.type === 'SYSTEM' && messageData.user_id !== null) {
      throw new Error('SYSTEM messages cannot have a user_id');
    }

    // Create unique message ID
    const messageId = `msg_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;

    const message = new Message({
      id: messageId,
      ...messageData,
      created_at: new Date().toISOString(),
      type: messageData.type || 'USER',
      messageType: messageData.messageType || 'text'
    });

    await message.save();
    return message;
  } catch (error) {
    console.error('Error creating message:', error);
    throw error;
  }
}

/**
 * Get message by ID
 * @param {String} messageId - Message ID
 * @returns {Promise<Object>} Message document
 */
async function getMessageById(messageId) {
  try {
    const message = await Message.findOne({ id: messageId });
    return message;
  } catch (error) {
    console.error('Error getting message:', error);
    throw error;
  }
}

/**
 * Get messages for conversation or group
 * @param {String} conversationId - Conversation ID or Group ID
 * @param {Number} limit - Number of messages to fetch
 * @param {Number} skip - Number of messages to skip (pagination)
 * @param {Boolean} includeDeleted - Include deleted messages
 * @returns {Promise<Array>} Array of messages
 */
async function getMessages(conversationId, limit = 50, skip = 0, includeDeleted = false) {
  try {
    const query = {
      $or: [
        { conversation_id: conversationId },
        { group_id: conversationId }
      ]
    };

    if (!includeDeleted) {
      query.isDeleted = false;
    }

    const messages = await Message.find(query)
      .sort({ created_at: -1 })
      .limit(limit)
      .skip(skip)
      .lean();

    return messages.reverse(); // Return in chronological order
  } catch (error) {
    console.error('Error getting messages:', error);
    throw error;
  }
}

/**
 * Get messages for conversation or group WITH sender usernames (efficient batch lookup)
 * @param {String} conversationId - Conversation ID or Group ID
 * @param {Number} limit - Number of messages to fetch
 * @param {Number} skip - Number of messages to skip (pagination)
 * @param {Boolean} includeDeleted - Include deleted messages
 * @returns {Promise<Array>} Array of messages with username and avatar data
 */
async function getMessagesWithUserInfo(conversationId, limit = 50, skip = 0, includeDeleted = false) {
  try {
    const User = require('../models/user');
    
    const query = {
      $or: [
        { conversation_id: conversationId },
        { group_id: conversationId }
      ]
    };

    if (!includeDeleted) {
      query.isDeleted = false;
    }

    // Fetch messages
    const messages = await Message.find(query)
      .sort({ created_at: -1 })
      .limit(limit)
      .skip(skip)
      .lean();

    // Extract unique user IDs for batch lookup
    const userIds = [...new Set(messages.map(m => m.user_id).filter(Boolean))];

    // Batch fetch all users at once (solves N+1 problem)
    let usersById = {};
    if (userIds.length > 0) {
      const users = await User.find({ _id: { $in: userIds } }).select('_id username avatar').lean();
      usersById = Object.fromEntries(users.map(u => [String(u._id), u]));
    }

    // Enrich messages with user info
    const enrichedMessages = messages.map(msg => {
      const user = usersById[String(msg.user_id)];
      return {
        ...msg,
        username: user?.username || 'Unknown User',
        userAvatar: user?.avatar || null
      };
    });

    return enrichedMessages.reverse(); // Return in chronological order
  } catch (error) {
    console.error('Error getting messages with user info:', error);
    throw error;
  }
}

// ===== MESSAGE REACTIONS =====

/**
 * Add reaction to message
 * @param {String} messageId - Message ID
 * @param {String} userId - User ID
 * @param {String} emoji - Emoji character
 * @returns {Promise<Object>} Updated message
 */
async function addReaction(messageId, userId, emoji) {
  try {
    // Check if user already reacted with this emoji
    const message = await Message.findOne({ id: messageId });
    if (!message) {
      throw new Error('Message not found');
    }

    // Remove existing reaction from this user with this emoji
    const existingIndex = message.reactions.findIndex(
      r => r.userId === userId && r.emoji === emoji
    );

    if (existingIndex !== -1) {
      // If already exists, remove it (toggle behavior)
      message.reactions.splice(existingIndex, 1);
    } else {
      // Add new reaction
      message.reactions.push({
        userId,
        emoji,
        timestamp: new Date()
      });
    }

    await message.save();
    return message;
  } catch (error) {
    console.error('Error adding reaction:', error);
    throw error;
  }
}

/**
 * Remove reaction from message
 * @param {String} messageId - Message ID
 * @param {String} userId - User ID
 * @param {String} emoji - Emoji character
 * @returns {Promise<Object>} Updated message
 */
async function removeReaction(messageId, userId, emoji) {
  try {
    const message = await Message.findOne({ id: messageId });
    if (!message) {
      throw new Error('Message not found');
    }

    message.reactions = message.reactions.filter(
      r => !(r.userId === userId && r.emoji === emoji)
    );

    await message.save();
    return message;
  } catch (error) {
    console.error('Error removing reaction:', error);
    throw error;
  }
}

/**
 * Get all reactions for a message
 * @param {String} messageId - Message ID
 * @returns {Promise<Array>} Array of reactions with emoji counts
 */
async function getReactions(messageId) {
  try {
    const message = await Message.findOne({ id: messageId }, { reactions: 1 });
    if (!message) {
      throw new Error('Message not found');
    }

    // Group reactions by emoji and count
    const reactionCounts = {};
    const reactionUsers = {};

    message.reactions.forEach(reaction => {
      if (!reactionCounts[reaction.emoji]) {
        reactionCounts[reaction.emoji] = 0;
        reactionUsers[reaction.emoji] = [];
      }
      reactionCounts[reaction.emoji]++;
      reactionUsers[reaction.emoji].push(reaction.userId);
    });

    return {
      counts: reactionCounts,
      users: reactionUsers,
      total: message.reactions.length
    };
  } catch (error) {
    console.error('Error getting reactions:', error);
    throw error;
  }
}

// ===== MESSAGE READ RECEIPTS =====

/**
 * Mark message as read by user
 * @param {String} messageId - Message ID
 * @param {String} userId - User ID
 * @returns {Promise<Object>} Updated message
 */
async function markMessageAsRead(messageId, userId) {
  try {
    const message = await Message.findOne({ id: messageId });
    if (!message) {
      throw new Error('Message not found');
    }

    // Check if user already marked as read
    const alreadyRead = message.read_by && message.read_by.some(r => r.userId === userId);
    if (!alreadyRead) {
      if (!message.read_by) {
        message.read_by = [];
      }
      message.read_by.push({
        userId,
        read_at: new Date()
      });
      await message.save();
    }

    return message;
  } catch (error) {
    console.error('Error marking message as read:', error);
    throw error;
  }
}

/**
 * Mark multiple messages as read
 * @param {Array} messageIds - Array of message IDs
 * @param {String} userId - User ID
 * @returns {Promise<Object>} Update result
 */
async function markMessagesAsRead(messageIds, userId) {
  try {
    const result = await Message.updateMany(
      {
        id: { $in: messageIds },
        'read_by.userId': { $ne: userId }
      },
      {
        $push: {
          read_by: {
            userId,
            read_at: new Date()
          }
        }
      }
    );

    return result;
  } catch (error) {
    console.error('Error marking messages as read:', error);
    throw error;
  }
}

/**
 * Get read receipt info for message
 * @param {String} messageId - Message ID
 * @returns {Promise<Object>} Read receipt information
 */
async function getReadReceipts(messageId) {
  try {
    const message = await Message.findOne({ id: messageId }, { read_by: 1 });
    if (!message) {
      throw new Error('Message not found');
    }

    return {
      totalReads: message.read_by ? message.read_by.length : 0,
      readBy: message.read_by || [],
      receipts: (message.read_by || []).map(r => ({
        userId: r.userId,
        readAt: r.read_at
      }))
    };
  } catch (error) {
    console.error('Error getting read receipts:', error);
    throw error;
  }
}

// ===== MESSAGE EDITING & DELETION =====

/**
 * Edit message (only by sender)
 * @param {String} messageId - Message ID
 * @param {String} userId - User ID (must be sender)
 * @param {String} newContent - New message content
 * @returns {Promise<Object>} Updated message
 */
async function editMessage(messageId, userId, newContent) {
  try {
    const message = await Message.findOne({ id: messageId });
    if (!message) {
      throw new Error('Message not found');
    }

    // Only sender can edit
    if (message.user_id !== userId) {
      throw new Error('Only message sender can edit this message');
    }

    // Don't allow editing deleted messages
    if (message.isDeleted) {
      throw new Error('Cannot edit deleted message');
    }

    // Store edit history
    if (!message.editHistory) {
      message.editHistory = [];
    }
    message.editHistory.push({
      content: message.content,
      editedAt: new Date()
    });

    // Update message
    message.content = newContent;
    message.isEdited = true;
    message.editedAt = new Date();

    await message.save();
    return message;
  } catch (error) {
    console.error('Error editing message:', error);
    throw error;
  }
}

/**
 * Soft delete message (only by sender)
 * @param {String} messageId - Message ID
 * @param {String} userId - User ID (must be sender or group admin)
 * @returns {Promise<Object>} Updated message
 */
async function deleteMessage(messageId, userId, isAdmin = false) {
  try {
    const message = await Message.findOne({ id: messageId });
    if (!message) {
      throw new Error('Message not found');
    }

    // ===== AUTHORIZATION CHECK =====
    // Convert both to strings for comparison to avoid type mismatches (ObjectId vs String)
    const messageSenderId = String(message.user_id || '').trim();
    const currentUserId = String(userId || '').trim();
    
    // Debug logging to help troubleshoot authorization issues
    console.log(`[DELETE_MESSAGE] Authorization check:`, {
      messageId,
      messageSenderId,
      currentUserId,
      isAdmin,
      mismatch: messageSenderId !== currentUserId
    });

    // Only sender or admin can delete
    if (messageSenderId !== currentUserId && !isAdmin) {
      console.error(`[DELETE_MESSAGE] Authorization denied - user ${currentUserId} not sender of message (sender: ${messageSenderId})`);
      throw new Error('Only message sender or admin can delete this message');
    }

    // Soft delete
    message.isDeleted = true;
    message.deletedAt = new Date();
    message.deletedBy = userId;
    message.content = '[This message was deleted]';

    await message.save();
    console.log(`[DELETE_MESSAGE] Message successfully deleted by user ${currentUserId}`);
    return message;
  } catch (error) {
    console.error('Error deleting message:', error);
    throw error;
  }
}

/**
 * Permanently delete message (admin only)
 * @param {String} messageId - Message ID
 * @param {String} userId - Admin user ID
 * @returns {Promise<Object>} Delete result
 */
async function permanentlyDeleteMessage(messageId, userId) {
  try {
    const result = await Message.deleteOne({ id: messageId });
    return result;
  } catch (error) {
    console.error('Error permanently deleting message:', error);
    throw error;
  }
}

// ===== MESSAGE REPLY =====

/**
 * Reply to a message
 * @param {Object} replyData - Reply message data (extends createMessage)
 * @param {String} repliedMessageId - ID of message being replied to
 * @returns {Promise<Object>} Created reply message
 */
async function replyToMessage(replyData, repliedMessageId) {
  try {
    // Get the original message
    const originalMessage = await Message.findOne({ id: repliedMessageId });
    if (!originalMessage) {
      throw new Error('Original message not found');
    }

    // Create reply with reference
    const messageData = {
      ...replyData,
      replyTo: {
        messageId: repliedMessageId,
        content: originalMessage.content || '[Media message]',
        senderName: originalMessage.user_id // We'll resolve name in route
      }
    };

    return await createMessage(messageData);
  } catch (error) {
    console.error('Error replying to message:', error);
    throw error;
  }
}

// ===== MESSAGE SEARCH & FILTERING =====

/**
 * Search messages
 * @param {String} conversationId - Conversation/Group ID
 * @param {String} searchQuery - Search query
 * @param {Object} filters - Additional filters (by user, type, etc.)
 * @returns {Promise<Array>} Search results
 */
async function searchMessages(conversationId, searchQuery, filters = {}) {
  try {
    const query = {
      $or: [
        { conversation_id: conversationId },
        { group_id: conversationId }
      ],
      isDeleted: false,
      content: { $regex: searchQuery, $options: 'i' }
    };

    if (filters.userId) {
      query.user_id = filters.userId;
    }

    if (filters.messageType) {
      query.messageType = filters.messageType;
    }

    if (filters.startDate || filters.endDate) {
      query.created_at = {};
      if (filters.startDate) {
        query.created_at.$gte = filters.startDate;
      }
      if (filters.endDate) {
        query.created_at.$lte = filters.endDate;
      }
    }

    const messages = await Message.find(query)
      .sort({ created_at: -1 })
      .limit(100)
      .lean();

    return messages;
  } catch (error) {
    console.error('Error searching messages:', error);
    throw error;
  }
}

// ===== MESSAGE STATISTICS =====

/**
 * Get message statistics for a conversation
 * @param {String} conversationId - Conversation/Group ID
 * @returns {Promise<Object>} Statistics
 */
async function getMessageStats(conversationId) {
  try {
    const stats = await Message.aggregate([
      {
        $match: {
          $or: [
            { conversation_id: conversationId },
            { group_id: conversationId }
          ],
          isDeleted: false
        }
      },
      {
        $facet: {
          totalMessages: [{ $count: 'count' }],
          messagesByType: [
            {
              $group: {
                _id: '$messageType',
                count: { $sum: 1 }
              }
            }
          ],
          messagesBySender: [
            {
              $group: {
                _id: '$user_id',
                count: { $sum: 1 }
              }
            }
          ]
        }
      }
    ]);

    return {
      totalMessages: stats[0].totalMessages[0]?.count || 0,
      byType: stats[0].messagesByType,
      bySender: stats[0].messagesBySender
    };
  } catch (error) {
    console.error('Error getting message stats:', error);
    throw error;
  }
}

module.exports = {
  createMessage,
  getMessageById,
  getMessages,
  getMessagesWithUserInfo,
  addReaction,
  removeReaction,
  getReactions,
  markMessageAsRead,
  markMessagesAsRead,
  getReadReceipts,
  editMessage,
  deleteMessage,
  permanentlyDeleteMessage,
  replyToMessage,
  searchMessages,
  getMessageStats
};
