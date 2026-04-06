import { useState, useEffect, useRef, useCallback } from 'react';
import { Socket } from 'socket.io-client';

interface Reaction {
  userId: string;
  emoji: string;
  timestamp: Date;
}

interface MessageType {
  id: string;
  userId: string;
  username: string;
  userAvatar?: string;
  content: string;
  messageType: 'text' | 'image' | 'video' | 'audio' | 'file';
  fileUrl?: string;
  fileName?: string;
  reactions: Reaction[];
  readBy: { userId: string; read_at: Date }[];
  replyTo?: any;
  isEdited: boolean;
  isDeleted: boolean;
  createdAt: string;
  clientTempId?: string;
}

interface TypingUser {
  userId: string;
  username: string;
}

/**
 * useMessages Hook
 * Manages message state and real-time socket events
 */
export const useMessages = (
  socket: Socket | null,
  conversationId: string | null,
  groupId: string | null,
  currentUserId: string
) => {
  const [messages, setMessages] = useState<MessageType[]>([]);
  const [typingUsers, setTypingUsers] = useState<TypingUser[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const messageMapRef = useRef<Map<string, MessageType>>(new Map());

  const roomId = groupId ? `group:${groupId}` : `conversation:${conversationId}`;

  // ===== SOCKET EVENT HANDLERS =====

  // Listen for incoming messages
  useEffect(() => {
    if (!socket) return;

    socket.on('receive_message', (data: { message: MessageType }) => {
      const { message } = data;

      // Update message map
      messageMapRef.current.set(message.id, message);

      // If message has clientTempId, replace it
      if (message.clientTempId) {
        setMessages((prev) =>
          prev.map((msg) =>
            msg.clientTempId === message.clientTempId ? message : msg
          )
        );
      } else {
        // Add new message (prevent duplicates)
        setMessages((prev) =>
          prev.find((m) => m.id === message.id)
            ? prev
            : [...prev, message]
        );
      }
    });

    socket.on('receive_system_message', (data: { message: MessageType }) => {
      const { message } = data;
      messageMapRef.current.set(message.id, message);
      setMessages((prev) => [...prev, message]);
    });

    socket.on('user_typing', (data: { userId: string; username: string }) => {
      if (data.userId !== currentUserId) {
        setTypingUsers((prev) => {
          const exists = prev.find((u) => u.userId === data.userId);
          return exists ? prev : [...prev, data];
        });
      }
    });

    socket.on('user_stop_typing', (data: { userId: string }) => {
      setTypingUsers((prev) => prev.filter((u) => u.userId !== data.userId));
    });

    socket.on('message_reaction_updated', (data) => {
      const { messageId, reactions, action, userId, emoji } = data;
      setMessages((prev) =>
        prev.map((msg) =>
          msg.id === messageId
            ? { ...msg, reactions }
            : msg
        )
      );
    });

    socket.on('message_read_receipt', (data) => {
      const { messageId, userId, readAt } = data;
      setMessages((prev) =>
        prev.map((msg) =>
          msg.id === messageId
            ? {
              ...msg,
              readBy: [
                ...(msg.readBy || []),
                { userId, read_at: new Date(readAt) }
              ]
            }
            : msg
        )
      );
    });

    socket.on('messages_read_receipt_batch', (data) => {
      const { messageIds, userId, readAt } = data;
      const readByEntry = { userId, read_at: new Date(readAt) };

      setMessages((prev) =>
        prev.map((msg) =>
          messageIds.includes(msg.id)
            ? {
              ...msg,
              readBy: [...(msg.readBy || []), readByEntry]
            }
            : msg
        )
      );
    });

    socket.on('message_edited', (data) => {
      const { messageId, newContent, isEdited, editedAt } = data;
      setMessages((prev) =>
        prev.map((msg) =>
          msg.id === messageId
            ? {
              ...msg,
              content: newContent,
              isEdited,
              editedAt
            }
            : msg
        )
      );
    });

    socket.on('message_deleted', (data) => {
      const { messageId } = data;
      setMessages((prev) =>
        prev.map((msg) =>
          msg.id === messageId
            ? {
              ...msg,
              isDeleted: true,
              content: '[This message was deleted]',
              messageType: 'text'
            }
            : msg
        )
      );
    });

    socket.on('error', (data: { error: string }) => {
      setError(data.error);
    });

    return () => {
      socket.off('receive_message');
      socket.off('receive_system_message');
      socket.off('user_typing');
      socket.off('user_stop_typing');
      socket.off('message_reaction_updated');
      socket.off('message_read_receipt');
      socket.off('messages_read_receipt_batch');
      socket.off('message_edited');
      socket.off('message_deleted');
      socket.off('error');
    };
  }, [socket, currentUserId]);

  // ===== ACTION FUNCTIONS =====

  const sendMessage = useCallback(
    (
      content: string,
      messageType: 'text' | 'image' | 'video' | 'audio' | 'file' = 'text',
      fileUrl?: string,
      fileName?: string,
      replyToId?: string
    ) => {
      if (!socket) return;

      const clientTempId = `temp_${Date.now()}_${Math.random()}`;

      // Add optimistic message
      const tempMessage: MessageType = {
        id: clientTempId,
        clientTempId,
        userId: currentUserId,
        username: 'You',
        content,
        messageType,
        fileUrl,
        fileName,
        reactions: [],
        readBy: [],
        replyTo: replyToId ? { messageId: replyToId } : undefined,
        isEdited: false,
        isDeleted: false,
        createdAt: new Date().toISOString()
      };

      setMessages((prev) => [...prev, tempMessage]);

      // Emit to server
      socket.emit('send_message', {
        conversationId,
        groupId,
        userId: currentUserId,
        content,
        messageType,
        fileUrl,
        fileName,
        replyToId,
        clientTempId
      });
    },
    [socket, conversationId, groupId, currentUserId]
  );

  const markAsRead = useCallback(
    (messageId: string) => {
      if (!socket) return;

      socket.emit('message_read', {
        messageId,
        userId: currentUserId,
        conversationId,
        groupId
      });
    },
    [socket, conversationId, groupId, currentUserId]
  );

  const markBatchAsRead = useCallback(
    (messageIds: string[]) => {
      if (!socket || messageIds.length === 0) return;

      socket.emit('messages_read_batch', {
        messageIds,
        userId: currentUserId,
        conversationId,
        groupId
      });
    },
    [socket, conversationId, groupId, currentUserId]
  );

  const addReaction = useCallback(
    (messageId: string, emoji: string) => {
      if (!socket) return;

      socket.emit('message_reaction', {
        messageId,
        userId: currentUserId,
        emoji,
        conversationId,
        groupId,
        action: 'add'
      });
    },
    [socket, conversationId, groupId, currentUserId]
  );

  const removeReaction = useCallback(
    (messageId: string, emoji: string) => {
      if (!socket) return;

      socket.emit('message_reaction', {
        messageId,
        userId: currentUserId,
        emoji,
        conversationId,
        groupId,
        action: 'remove'
      });
    },
    [socket, conversationId, groupId, currentUserId]
  );

  const editMessage = useCallback(
    (messageId: string, newContent: string) => {
      if (!socket) return;

      socket.emit('message_edit', {
        messageId,
        userId: currentUserId,
        newContent,
        conversationId,
        groupId
      });
    },
    [socket, conversationId, groupId, currentUserId]
  );

  const deleteMessage = useCallback(
    (messageId: string, isAdmin = false) => {
      if (!socket) return;

      socket.emit('message_delete', {
        messageId,
        userId: currentUserId,
        conversationId,
        groupId,
        isAdmin
      });
    },
    [socket, conversationId, groupId, currentUserId]
  );

  const startTyping = useCallback(() => {
    if (!socket) return;

    socket.emit('typing', {
      conversationId,
      groupId,
      userId: currentUserId,
      username: 'User'
    });
  }, [socket, conversationId, groupId, currentUserId]);

  const stopTyping = useCallback(() => {
    if (!socket) return;

    socket.emit('stop_typing', {
      conversationId,
      groupId,
      userId: currentUserId
    });
  }, [socket, conversationId, groupId, currentUserId]);

  const clearError = useCallback(() => {
    setError(null);
  }, []);

  return {
    messages,
    typingUsers,
    loading,
    error,
    sendMessage,
    markAsRead,
    markBatchAsRead,
    addReaction,
    removeReaction,
    editMessage,
    deleteMessage,
    startTyping,
    stopTyping,
    clearError
  };
};

/**
 * useTypingIndicator Hook
 * Manages typing indicator with debounce
 */
export const useTypingIndicator = (
  startTyping: () => void,
  stopTyping: () => void,
  debounceMs = 2000
) => {
  const timeoutRef = useRef<NodeJS.Timeout>();

  const handleTyping = useCallback(() => {
    startTyping();

    // Clear previous timeout
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
    }

    // Set new timeout to emit stop_typing
    timeoutRef.current = setTimeout(() => {
      stopTyping();
    }, debounceMs);
  }, [startTyping, stopTyping, debounceMs]);

  useEffect(() => {
    return () => {
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
      }
    };
  }, []);

  return { handleTyping };
};

/**
 * useAutoReadReceipts Hook
 * Automatically marks visible messages as read
 */
export const useAutoReadReceipts = (
  messages: MessageType[],
  markAsRead: (messageId: string) => void,
  markBatchAsRead: (messageIds: string[]) => void,
  currentUserId: string,
  debounceMs = 1000
) => {
  const timeoutRef = useRef<NodeJS.Timeout>();
  const observerRef = useRef<IntersectionObserver>();
  const readMessagesRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    // Create intersection observer to detect visible messages
    observerRef.current = new IntersectionObserver(
      (entries) => {
        const visibleMessageIds: string[] = [];

        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            const messageId = (entry.target as HTMLElement).dataset.messageId;
            if (messageId && !readMessagesRef.current.has(messageId)) {
              visibleMessageIds.push(messageId);
              readMessagesRef.current.add(messageId);
            }
          }
        });

        if (visibleMessageIds.length > 0) {
          // Clear previous timeout
          if (timeoutRef.current) {
            clearTimeout(timeoutRef.current);
          }

          // Debounce batch read
          timeoutRef.current = setTimeout(() => {
            markBatchAsRead(visibleMessageIds);
          }, debounceMs);
        }
      },
      {
        threshold: 0.5
      }
    );

    return () => {
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
      }
      observerRef.current?.disconnect();
    };
  }, [markAsRead, markBatchAsRead, debounceMs]);

  return observerRef;
};

export default useMessages;
