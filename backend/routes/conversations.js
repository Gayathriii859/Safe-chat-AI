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

module.exports = router;
