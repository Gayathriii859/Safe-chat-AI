/**
 * Message API Routes
 * Endpoints for message CRUD operations, reactions, read receipts, etc.
 */

const express = require('express');
const router = express.Router();
const messageService = require('../utils/messageService');
const Message = require('../models/message');
const User = require('../models/user');
const Profile = require('../models/profile');
const { authenticate } = require('../middleware/auth');
const { getUserDisplayName } = require('../utils/usernameService');
const {
  verifyConversationAccess,
  verifyGroupAccess,
  verifyMessageOwnership
} = require('../middleware/authorizationHelpers');
const {
  messageSchema,
  sendGroupMessageSchema,
  addReactionSchema,
  validate
} = require('../middleware/validationSchemas');

// ===== SEND MESSAGE =====
/**
 * POST /api/messages/send
 * Send a new message
 */
router.post('/send', authenticate, async (req, res) => {
  try {
    const {
      conversationId,
      groupId,
      content,
      messageType = 'text',
      fileUrl = null,
      fileName = null,
      fileSize = null,
      replyToId = null
    } = req.body;

    const userId = req.user.id;

    // Validation
    if (!content || (!conversationId && !groupId)) {
      return res.status(400).json({
        success: false,
        error: 'Missing required fields: content and either conversationId or groupId'
      });
    }

    // Get sender username first (for efficiency)
    const sender = await User.findById(userId).select('username avatar');
    if (!sender) {
      return res.status(400).json({
        success: false,
        error: 'User not found'
      });
    }

    // Create message
    const messageData = {
      user_id: userId,
      conversation_id: conversationId || null,
      group_id: groupId || null,
      content,
      messageType,
      type: 'USER',
      file_url: fileUrl,
      file_name: fileName,
      file_size: fileSize
    };

    if (replyToId) {
      messageData.replyTo = {
        messageId: replyToId,
        content: await getReplyPreview(replyToId),
        senderName: null
      };
    }

    const message = await messageService.createMessage(messageData);

    res.status(201).json({
      success: true,
      message: {
        id: message.id,
        conversationId: message.conversation_id,
        groupId: message.group_id,
        userId: message.user_id,
        username: sender.username,
        userAvatar: sender.avatar || null,
        content: message.content,
        messageType: message.messageType,
        fileUrl: message.file_url,
        fileName: message.file_name,
        replyTo: message.replyTo,
        reactions: message.reactions,
        isEdited: message.isEdited,
        isDeleted: message.isDeleted,
        createdAt: message.created_at
      }
    });

    console.log(`✓ Message sent: ${message.id}`);
  } catch (error) {
    console.error('Error sending message:', error);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

// ===== GET MESSAGES =====
/**
 * GET /api/messages
 * Get messages for conversation or group with pagination
 */
router.get('/', authenticate, async (req, res) => {
  const startTime = Date.now();
  
  try {
    const { conversationId, groupId, limit = 50, skip = 0 } = req.query;

    if (!conversationId && !groupId) {
      return res.status(400).json({
        success: false,
        error: 'Missing conversationId or groupId'
      });
    }

    const chatId = conversationId || groupId;
    
    // Create timeout controller - 25 second limit
    const timeoutPromise = new Promise((_, reject) => 
      setTimeout(() => reject(new Error('QUERY_TIMEOUT')), 25000)
    );
    
    // Race the query against timeout
    const enrichedMessages = await Promise.race([
      messageService.getMessagesWithUserInfo(
        chatId, 
        parseInt(limit), 
        parseInt(skip)
      ),
      timeoutPromise
    ]);

    const duration = Date.now() - startTime;
    if (duration > 10000) {
      console.warn(`[Messages] Slow query: GET / took ${duration}ms for ${chatId}`);
    }

    res.json({
      success: true,
      messages: enrichedMessages,
      total: enrichedMessages.length
    });
  } catch (error) {
    const duration = Date.now() - startTime;
    
    if (error.message === 'QUERY_TIMEOUT' || duration > 25000) {
      console.error(`[Messages] Query timeout after ${duration}ms:`, error.message);
      return res.status(504).json({
        success: false,
        error: 'Request timeout - please try again',
        code: 'REQUEST_TIMEOUT'
      });
    }
    
    if (error.code === 'ECONNREFUSED' || error.code === 'ECONNRESET') {
      return res.status(503).json({
        success: false,
        error: 'Database connection failed',
        code: 'DATABASE_UNAVAILABLE'
      });
    }
    
    console.error('Error fetching messages:', error.message);
    res.status(500).json({
      success: false,
      error: error.message || 'Failed to fetch messages',
      code: 'INTERNAL_ERROR'
    });
  }
});

// ===== GET SINGLE MESSAGE =====
/**
 * GET /api/messages/:messageId
 * Get a specific message
 */
router.get('/:messageId', authenticate, async (req, res) => {
  try {
    const { messageId } = req.params;
    const message = await messageService.getMessageById(messageId);

    if (!message) {
      return res.status(404).json({
        success: false,
        error: 'Message not found'
      });
    }

    // Get sender info
    let senderInfo = { username: 'System' };
    if (message.type !== 'SYSTEM' && message.user_id) {
      const sender = await User.findById(message.user_id).select('username');
      senderInfo = {
        username: sender?.username || 'Unknown User'
      };
    }

    res.json({
      success: true,
      message: {
        ...message.toObject(),
        ...senderInfo
      }
    });
  } catch (error) {
    console.error('Error fetching message:', error);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

// ===== EDIT MESSAGE =====
/**
 * PATCH /api/messages/:messageId
 * Edit a message (only by sender)
 */
router.patch('/:messageId', authenticate, verifyMessageOwnership, async (req, res) => {
  try {
    const { messageId } = req.params;
    const { content } = req.body;
    const userId = req.user.id;

    if (!content) {
      return res.status(400).json({
        success: false,
        error: 'New content is required'
      });
    }

    const updatedMessage = await messageService.editMessage(messageId, userId, content);

    res.json({
      success: true,
      message: {
        id: updatedMessage.id,
        content: updatedMessage.content,
        isEdited: true,
        editedAt: updatedMessage.editedAt,
        editHistory: updatedMessage.editHistory
      }
    });

    console.log(`✓ Message edited: ${messageId}`);
  } catch (error) {
    console.error('Error editing message:', error);
    res.status(400).json({
      success: false,
      error: error.message
    });
  }
});

// ===== DELETE MESSAGE =====
/**
 * DELETE /api/messages/:messageId
 * Delete a message (soft delete - only by sender or admin)
 */
router.delete('/:messageId', authenticate, verifyMessageOwnership, async (req, res) => {
  try {
    const { messageId } = req.params;
    const userId = req.user.id;

    if (!userId) {
      console.error('[DELETE_MESSAGE] No userId in request - authentication issue');
      return res.status(401).json({
        success: false,
        error: 'User not authenticated'
      });
    }

    // Check if user is admin for authorization bypass
    let isAdmin = false;
    if (userId) {
      const profile = await Profile.findOne({ user_id: userId }).lean();
      isAdmin = profile && profile.roles && profile.roles.includes('admin');
    }

    console.log(`[DELETE_MESSAGE_API] User ${userId} attempting to delete message ${messageId} (isAdmin: ${isAdmin})`);

    const deletedMessage = await messageService.deleteMessage(messageId, userId, isAdmin);

    res.json({
      success: true,
      message: {
        id: deletedMessage.id,
        isDeleted: true,
        deletedAt: deletedMessage.deletedAt
      }
    });

    console.log(`✓ Message deleted: ${messageId} by user ${userId}`);
  } catch (error) {
    console.error('[DELETE_MESSAGE_API] Error deleting message:', {
      error: error.message,
      messageId: req.params.messageId,
      userId: req.user?.id
    });
    
    // Distinguish between authorization errors and other errors
    if (error.message && error.message.includes('not') && error.message.includes('delete')) {
      // Authorization error
      return res.status(403).json({
        success: false,
        error: error.message
      });
    }
    
    res.status(400).json({
      success: false,
      error: error.message
    });
  }
});

// ===== ADD REACTION =====
/**
 * POST /api/messages/:messageId/reactions
 * Add emoji reaction to message
 */
router.post('/:messageId/reactions', authenticate, validate(addReactionSchema), async (req, res) => {
  try {
    const { messageId } = req.params;
    const { emoji } = req.body;
    const userId = req.user.id;

    if (!emoji) {
      return res.status(400).json({
        success: false,
        error: 'Emoji is required'
      });
    }

    const updatedMessage = await messageService.addReaction(messageId, userId, emoji);

    res.json({
      success: true,
      reactions: updatedMessage.reactions,
      message: 'Reaction added'
    });

    console.log(`✓ Reaction added: ${emoji} on ${messageId}`);
  } catch (error) {
    console.error('Error adding reaction:', error);
    res.status(400).json({
      success: false,
      error: error.message
    });
  }
});

// ===== REMOVE REACTION =====
/**
 * DELETE /api/messages/:messageId/reactions/:emoji
 * Remove emoji reaction from message
 */
router.delete('/:messageId/reactions/:emoji', authenticate, async (req, res) => {
  try {
    const { messageId, emoji } = req.params;
    const userId = req.user.id;

    const updatedMessage = await messageService.removeReaction(messageId, userId, emoji);

    res.json({
      success: true,
      reactions: updatedMessage.reactions,
      message: 'Reaction removed'
    });

    console.log(`✓ Reaction removed: ${emoji} from ${messageId}`);
  } catch (error) {
    console.error('Error removing reaction:', error);
    res.status(400).json({
      success: false,
      error: error.message
    });
  }
});

// ===== GET REACTIONS =====
/**
 * GET /api/messages/:messageId/reactions
 * Get all reactions for a message
 */
router.get('/:messageId/reactions', authenticate, async (req, res) => {
  try {
    const { messageId } = req.params;
    const reactions = await messageService.getReactions(messageId);

    res.json({
      success: true,
      reactions
    });
  } catch (error) {
    console.error('Error fetching reactions:', error);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

// ===== MARK AS READ =====
/**
 * POST /api/messages/:messageId/read
 * Mark message as read
 */
router.post('/:messageId/read', authenticate, async (req, res) => {
  try {
    const { messageId } = req.params;
    const userId = req.user.id;

    const updatedMessage = await messageService.markMessageAsRead(messageId, userId);

    res.json({
      success: true,
      readBy: updatedMessage.read_by
    });
  } catch (error) {
    console.error('Error marking as read:', error);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

// ===== MARK MULTIPLE AS READ =====
/**
 * POST /api/messages/read-batch
 * Mark multiple messages as read
 */
router.post('/read-batch', authenticate, async (req, res) => {
  try {
    const { messageIds } = req.body;
    const userId = req.user.id;

    if (!Array.isArray(messageIds) || messageIds.length === 0) {
      return res.status(400).json({
        success: false,
        error: 'messageIds array is required'
      });
    }

    const result = await messageService.markMessagesAsRead(messageIds, userId);

    res.json({
      success: true,
      modifiedCount: result.modifiedCount,
      message: `${result.modifiedCount} messages marked as read`
    });
  } catch (error) {
    console.error('Error marking messages as read:', error);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

// ===== GET READ RECEIPTS =====
/**
 * GET /api/messages/:messageId/read-receipts
 * Get who read this message
 */
router.get('/:messageId/read-receipts', authenticate, async (req, res) => {
  try {
    const { messageId } = req.params;
    const receipts = await messageService.getReadReceipts(messageId);

    res.json({
      success: true,
      receipts
    });
  } catch (error) {
    console.error('Error fetching read receipts:', error);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

// ===== SEARCH MESSAGES =====
/**
 * GET /api/messages/search/query
 * Search messages in conversation/group
 */
router.get('/search/:conversationId', authenticate, verifyConversationAccess('conversationId'), async (req, res) => {
  try {
    const { conversationId } = req.params;
    const { q, userId, messageType } = req.query;

    if (!q) {
      return res.status(400).json({
        success: false,
        error: 'Search query (q) is required'
      });
    }

    const filters = {};
    if (userId) filters.userId = userId;
    if (messageType) filters.messageType = messageType;

    const results = await messageService.searchMessages(conversationId, q, filters);

    res.json({
      success: true,
      results,
      count: results.length
    });
  } catch (error) {
    console.error('Error searching messages:', error);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

// ===== GET MESSAGE STATISTICS =====
/**
 * GET /api/messages/stats/:conversationId
 * Get statistics for a conversation
 */
router.get('/stats/:conversationId', authenticate, verifyConversationAccess('conversationId'), async (req, res) => {
  try {
    const { conversationId } = req.params;
    const stats = await messageService.getMessageStats(conversationId);

    res.json({
      success: true,
      stats
    });
  } catch (error) {
    console.error('Error fetching statistics:', error);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

// ===== HELPER FUNCTION =====
async function getReplyPreview(messageId) {
  try {
    const message = await messageService.getMessageById(messageId);
    if (!message) return '[Message not found]';
    if (message.isDeleted) return '[Message was deleted]';
    if (message.messageType !== 'text') return `[${message.messageType.toUpperCase()} message]`;
    return message.content.substring(0, 100);
  } catch (error) {
    return '[Unable to load message]';
  }
}

module.exports = router;
