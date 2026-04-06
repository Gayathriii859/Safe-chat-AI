/**
 * useGroupSystemMessages Hook
 * Listens for system messages in group chats and handles real-time updates
 * 
 * Usage in React component:
 * const systemMessages = useGroupSystemMessages(socket, groupId);
 * 
 * System messages are formatted differently:
 * - No sender profile/avatar
 * - Center-aligned text
 * - Gray color scheme
 * - Smaller font size
 */

import { useEffect, useCallback } from 'react';

/**
 * Hook to listen for and handle system messages in group chats
 * @param {object} socket - Socket.IO client instance
 * @param {string} groupId - ID of the current group
 * @param {function} onSystemMessage - Callback when system message received
 * @returns {void}
 */
export const useGroupSystemMessages = (socket, groupId, onSystemMessage) => {
  useEffect(() => {
    if (!socket || !groupId) return;

    // ===== LISTEN FOR SYSTEM MESSAGES =====
    const handleSystemMessage = (payload) => {
      console.log('[Socket] System message received:', payload);

      // Format system message for display
      const systemMessage = {
        id: payload.id,
        groupId: payload.groupId,
        content: payload.content,
        type: 'SYSTEM',
        messageType: 'text',
        createdAt: payload.createdAt,
        actionType: payload.actionType,
        timestamp: payload.timestamp || new Date().getTime(),
        isSystemMessage: true,
      };

      // Call the callback with formatted message
      if (onSystemMessage) {
        onSystemMessage(systemMessage);
      }
    };

    // Listen for system messages
    socket.on('group:system-message', handleSystemMessage);

    // ===== CLEANUP =====
    return () => {
      socket.off('group:system-message', handleSystemMessage);
    };
  }, [socket, groupId, onSystemMessage]);
};

/**
 * Format system message for display
 * @param {object} message - System message object
 * @returns {string} Formatted display text
 */
export const formatSystemMessageForDisplay = (message) => {
  if (!message || !message.content) return '';
  return message.content;
};

/**
 * Get CSS classes for system message styling
 * @returns {object} Object with className strings for styling
 */
export const getSystemMessageStyles = () => {
  return {
    containerClass: 'flex items-center justify-center my-4',
    textClass: 'text-gray-500 text-sm italic px-4 py-2',
    dividerClass: 'flex-1 border-t border-gray-300',
  };
};

export default useGroupSystemMessages;
