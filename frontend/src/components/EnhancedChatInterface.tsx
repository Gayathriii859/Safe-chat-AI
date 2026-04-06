import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Socket } from 'socket.io-client';
import Message from './Message';
import MessageInput from './MessageInput';
import { useMessages, useTypingIndicator, useAutoReadReceipts } from '../hooks/useMessages';
import './ChatInterface.css';

interface ChatInterfaceProps {
  socket: Socket | null;
  conversationId?: string;
  groupId?: string;
  currentUserId: string;
  currentUsername: string;
  onClose?: () => void;
}

/**
 * Chat Interface Component
 * Complete messaging UI with real-time updates
 */
const ChatInterface: React.FC<ChatInterfaceProps> = ({
  socket,
  conversationId,
  groupId,
  currentUserId,
  currentUsername,
  onClose
}) => {
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const messagesContainerRef = useRef<HTMLDivElement>(null);
  const [replyingToMessage, setReplyingToMessage] = useState<any>(null);
  const [isSending, setIsSending] = useState(false);

  // Use message hook
  const {
    messages,
    typingUsers,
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
  } = useMessages(socket, conversationId || null, groupId || null, currentUserId);

  // Use typing indicator hook
  const { handleTyping } = useTypingIndicator(startTyping, stopTyping);

  // Use auto read receipts
  const autoReadRef = useAutoReadReceipts(
    messages,
    markAsRead,
    markBatchAsRead,
    currentUserId
  );

  // Auto-scroll to newest message
  const scrollToBottom = useCallback(() => {
    setTimeout(() => {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, 100);
  }, []);

  useEffect(() => {
    scrollToBottom();
  }, [messages, scrollToBottom]);

  // Join conversation/group room
  useEffect(() => {
    if (!socket) return;

    if (groupId) {
      socket.emit('join_group', groupId);
      return () => {
        socket.emit('leave_group', groupId);
      };
    } else if (conversationId) {
      socket.emit('join_conversation', conversationId);
      return () => {
        socket.emit('leave_conversation', conversationId);
      };
    }
  }, [socket, conversationId, groupId]);

  // Handle send message
  const handleSendMessage = useCallback(
    async (messageData: any) => {
      setIsSending(true);
      try {
        sendMessage(
          messageData.content,
          messageData.messageType,
          messageData.fileUrl,
          messageData.fileName,
          messageData.replyToId
        );
        setReplyingToMessage(null);
      } catch (err) {
        console.error('Error sending message:', err);
      } finally {
        setIsSending(false);
      }
    },
    [sendMessage]
  );

  // Handle reply
  const handleReply = useCallback((messageId: string) => {
    const message = messages.find((m) => m.id === messageId);
    if (message) {
      setReplyingToMessage({
        id: message.id,
        content: message.content,
        senderName: message.username
      });
    }
  }, [messages]);

  // Handle reaction
  const handleReaction = useCallback(
    (messageId: string, emoji: string, hasReacted: boolean) => {
      if (hasReacted) {
        removeReaction(messageId, emoji);
      } else {
        addReaction(messageId, emoji);
      }
    },
    [addReaction, removeReaction]
  );

  // Handle edit
  const handleEdit = useCallback(
    (messageId: string, newContent: string) => {
      editMessage(messageId, newContent);
    },
    [editMessage]
  );

  // Handle delete
  const handleDelete = useCallback(
    (messageId: string) => {
      if (window.confirm('Delete this message?')) {
        deleteMessage(messageId);
      }
    },
    [deleteMessage]
  );

  return (
    <div className="flex flex-col h-full bg-white">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b bg-gray-50">
        <div>
          <h2 className="text-lg font-semibold">
            {groupId ? 'Group Chat' : 'Conversation'}
          </h2>
          <p className="text-xs text-gray-500">
            {typingUsers.length > 0
              ? `${typingUsers.map((u) => u.username).join(', ')} is typing...`
              : 'Online'}
          </p>
        </div>
        {onClose && (
          <button
            onClick={onClose}
            className="px-4 py-2 text-gray-600 hover:bg-gray-200 rounded"
          >
            ✕
          </button>
        )}
      </div>

      {/* Error message */}
      {error && (
        <div className="px-4 py-2 bg-red-50 border border-red-200 text-red-700 text-sm flex items-center justify-between">
          <span>{error}</span>
          <button
            onClick={clearError}
            className="ml-2 text-red-700 hover:text-red-900"
          >
            ✕
          </button>
        </div>
      )}

      {/* Messages container */}
      <div
        ref={messagesContainerRef}
        className="flex-1 overflow-y-auto p-4 space-y-2"
      >
        {messages.length === 0 ? (
          <div className="flex items-center justify-center h-full text-gray-500">
            <p>No messages yet. Start the conversation!</p>
          </div>
        ) : (
          messages.map((msg) => {
            const isOwnMessage = msg.userId === currentUserId;
            const hasReacted = msg.reactions?.some((r) => r.userId === currentUserId);

            return (
              <div
                key={msg.id}
                ref={(el) => {
                  if (el && autoReadRef.current && !isOwnMessage) {
                    autoReadRef.current.observe(el);
                  }
                }}
                data-message-id={msg.id}
              >
                {msg.type === 'SYSTEM' ? (
                  // System message centered
                  <div className="flex justify-center my-3">
                    <div className="px-3 py-1 bg-gray-200 text-gray-700 text-xs rounded-full italic">
                      {msg.content}
                    </div>
                  </div>
                ) : (
                  // Regular message
                  <Message
                    id={msg.id}
                    userId={msg.userId}
                    username={msg.username}
                    userAvatar={msg.userAvatar}
                    content={msg.content}
                    messageType={msg.messageType}
                    fileUrl={msg.fileUrl}
                    fileName={msg.fileName}
                    reactions={msg.reactions || []}
                    readBy={msg.readBy || []}
                    replyTo={msg.replyTo}
                    isEdited={msg.isEdited}
                    isDeleted={msg.isDeleted}
                    createdAt={msg.createdAt}
                    isOwn={isOwnMessage}
                    onReply={() => handleReply(msg.id)}
                    onEdit={(newContent) => handleEdit(msg.id, newContent)}
                    onDelete={() => handleDelete(msg.id)}
                    onReaction={(emoji) => handleReaction(msg.id, emoji, hasReacted)}
                    currentUserId={currentUserId}
                  />
                )}
              </div>
            );
          })
        )}

        {/* Typing indicator */}
        {typingUsers.length > 0 && (
          <div className="flex gap-2 mb-2">
            <div className="w-8 h-8 rounded-full bg-gray-300 flex items-center justify-center">
              <span className="text-xs">👤</span>
            </div>
            <div className="flex items-center gap-1">
              <div className="w-2 h-2 bg-gray-400 rounded-full animate-bounce" />
              <div
                className="w-2 h-2 bg-gray-400 rounded-full animate-bounce"
                style={{ animationDelay: '0.1s' }}
              />
              <div
                className="w-2 h-2 bg-gray-400 rounded-full animate-bounce"
                style={{ animationDelay: '0.2s' }}
              />
            </div>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Message input */}
      <MessageInput
        onSendMessage={handleSendMessage}
        onTyping={handleTyping}
        onStopTyping={stopTyping}
        isLoading={isSending}
        replyingToMessage={replyingToMessage}
        onCancelReply={() => setReplyingToMessage(null)}
        conversationId={conversationId}
        groupId={groupId}
        currentUserId={currentUserId}
      />
    </div>
  );
};

export default ChatInterface;
