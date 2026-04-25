/**
 * Conversation API Routes
 * Endpoints for conversation management, message deletion, etc.
 */

const express = require('express');
const router = express.Router();
const Message = require('../models/message');
const Conversation = require('../models/conversation');
const { authenticate } = require('../middleware/auth');

/**
 * DELETE /api/conversations/:conversationId/messages
 * Delete all messages in a conversation (only authorized users)
 */
router.delete('/:conversationId/messages', authenticate, async (req, res) => {
  try {
    const { conversationId } = req.params;
    const userId = req.user.id;

    if (!conversationId) {
      return res.status(400).json({
        success: false,
        error: 'Conversation ID is required'
      });
    }

    // Check if user is participant in this conversation
    const conversation = await Conversation.findById(conversationId);

    if (!conversation) {
      return res.status(404).json({
        success: false,
        error: 'Conversation not found'
      });
    }

    // Verify user is a participant
    if (!conversation.participant_ids.includes(userId)) {
      return res.status(403).json({
        success: false,
        error: 'Not authorized to delete messages from this conversation'
      });
    }

    // Delete all messages in the conversation
    const result = await Message.deleteMany({
      conversation_id: conversationId
    });

    // Clear last_message from conversation
    await Conversation.findByIdAndUpdate(conversationId, {
      last_message_id: null
    });

    res.json({
      success: true,
      message: `Deleted ${result.deletedCount} messages from conversation`,
      deletedCount: result.deletedCount
    });

    console.log(`✓ Cleared ${result.deletedCount} messages from conversation: ${conversationId}`);
  } catch (error) {
    console.error('Error deleting conversation messages:', error);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

/**
 * GET /api/conversations/:conversationId
 * Get conversation details including participants
 */
router.get('/:conversationId', authenticate, async (req, res) => {
  try {
    const { conversationId } = req.params;
    const userId = req.user.id;

    if (!conversationId) {
      return res.status(400).json({
        success: false,
        error: 'Conversation ID is required'
      });
    }

    const conversation = await Conversation.findById(conversationId)
      .populate('participant_ids', 'username email')
      .populate('last_message_id');

    if (!conversation) {
      return res.status(404).json({
        success: false,
        error: 'Conversation not found'
      });
    }

    // Verify user is a participant
    if (!conversation.participant_ids.some(p => p._id.toString() === userId)) {
      return res.status(403).json({
        success: false,
        error: 'Not authorized to view this conversation'
      });
    }

    res.json({
      success: true,
      conversation: {
        id: conversation._id,
        participants: conversation.participant_ids.map(p => ({
          userId: p._id,
          username: p.username,
          email: p.email
        })),
        lastMessage: conversation.last_message_id || null,
        createdAt: conversation.created_at,
        updatedAt: conversation.updated_at
      }
    });
  } catch (error) {
    console.error('Error fetching conversation:', error);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

/**
 * GET /api/conversations/:conversationId/messages
 * Get messages for a specific conversation with pagination
 * Query params: ?limit=50&skip=0
 */
router.get('/:conversationId/messages', authenticate, async (req, res) => {
  const startTime = Date.now();
  
  try {
    const { conversationId } = req.params;
    const { limit = 50, skip = 0 } = req.query;
    const userId = req.user.id;

    if (!conversationId) {
      return res.status(400).json({
        success: false,
        error: 'Conversation ID is required'
      });
    }

    // Verify user has access to this conversation
    const conversation = await Conversation.findById(conversationId).lean();
    if (!conversation) {
      return res.status(404).json({
        success: false,
        error: 'Conversation not found'
      });
    }

    if (!conversation.participant_ids.includes(userId)) {
      return res.status(403).json({
        success: false,
        error: 'Not authorized to view these messages'
      });
    }

    // Create timeout controller - 25 second limit
    const timeoutPromise = new Promise((_, reject) => 
      setTimeout(() => reject(new Error('QUERY_TIMEOUT')), 25000)
    );
    
    const Message = require('../models/message');
    
    // Fetch messages with timeout
    const messagesPromise = Message.find({ conversation_id: conversationId })
      .sort({ created_at: -1 })
      .limit(parseInt(limit))
      .skip(parseInt(skip))
      .lean();
    
    const messages = await Promise.race([messagesPromise, timeoutPromise]);

    const duration = Date.now() - startTime;
    if (duration > 10000) {
      console.warn(`[Conversations] Slow query: GET /:id/messages took ${duration}ms`);
    }

    res.json({
      success: true,
      messages: messages || [],
      total: messages?.length || 0
    });
  } catch (error) {
    const duration = Date.now() - startTime;
    
    if (error.message === 'QUERY_TIMEOUT' || duration > 25000) {
      console.error(`[Conversations] Query timeout after ${duration}ms`);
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
    
    console.error('Error fetching conversation messages:', error.message);
    res.status(500).json({
      success: false,
      error: error.message || 'Failed to fetch messages',
      code: 'INTERNAL_ERROR'
    });
  }
});

/**
 * GET /api/conversations
 * Get all conversations for the authenticated user with pagination
 * Query params: ?limit=20&skip=0
 */
router.get('/', authenticate, async (req, res) => {
  const startTime = Date.now();
  
  try {
    const userId = req.user.id;
    const { limit = 20, skip = 0 } = req.query;

    // Create timeout controller - 25 second limit
    const timeoutPromise = new Promise((_, reject) => 
      setTimeout(() => reject(new Error('QUERY_TIMEOUT')), 25000)
    );
    
    // Fetch conversations with timeout
    const conversationsPromise = Conversation.find({
      participant_ids: userId
    })
    .sort({ updated_at: -1 })
    .limit(parseInt(limit))
    .skip(parseInt(skip))
    .populate('participant_ids', 'username email avatar')
    .populate('last_message_id')
    .lean();
    
    const conversations = await Promise.race([conversationsPromise, timeoutPromise]);

    const duration = Date.now() - startTime;
    if (duration > 10000) {
      console.warn(`[Conversations] Slow query: GET / took ${duration}ms`);
    }

    res.json({
      success: true,
      conversations: conversations || [],
      total: conversations?.length || 0
    });
  } catch (error) {
    const duration = Date.now() - startTime;
    
    if (error.message === 'QUERY_TIMEOUT' || duration > 25000) {
      console.error(`[Conversations] Query timeout after ${duration}ms`);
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
    
    console.error('Error fetching conversations:', error.message);
    res.status(500).json({
      success: false,
      error: error.message || 'Failed to fetch conversations',
      code: 'INTERNAL_ERROR'
    });
  }
});

/**
 * GET /api/conversations/unread-count
 * Get count of unread conversations for the authenticated user
 */
router.get('/unread-count', authenticate, async (req, res) => {
  const startTime = Date.now();
  
  try {
    const userId = req.user.id;

    // Create timeout controller - 10 second limit for count queries
    const timeoutPromise = new Promise((_, reject) => 
      setTimeout(() => reject(new Error('QUERY_TIMEOUT')), 10000)
    );
    
    // Count unread conversations
    const countPromise = Message.countDocuments({
      conversation_id: { $in: await Conversation.find({ participant_ids: userId }).distinct('_id') },
      read_by: { $nin: [userId] }
    });
    
    const unreadCount = await Promise.race([countPromise, timeoutPromise]);

    const duration = Date.now() - startTime;
    if (duration > 5000) {
      console.warn(`[Conversations] Slow query: GET /unread-count took ${duration}ms`);
    }

    res.json({
      success: true,
      unreadCount: unreadCount || 0
    });
  } catch (error) {
    const duration = Date.now() - startTime;
    
    if (error.message === 'QUERY_TIMEOUT' || duration > 10000) {
      console.error(`[Conversations] Query timeout after ${duration}ms for unread-count`);
      return res.status(504).json({
        success: false,
        error: 'Request timeout',
        code: 'REQUEST_TIMEOUT'
      });
    }
    
    console.error('Error fetching unread count:', error.message);
    res.status(500).json({
      success: false,
      error: error.message || 'Failed to fetch unread count',
      code: 'INTERNAL_ERROR'
    });
  }
});

module.exports = router;
