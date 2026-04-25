import React, { useState, useCallback } from 'react';
import { MoreVertical, Edit2, Trash2, Smile, Reply } from 'lucide-react';
import './Message.tsx';

interface Reaction {
  userId: string;
  emoji: string;
  timestamp: Date;
}

interface ReplyTo {
  messageId: string;
  content: string;
  senderName: string;
}

interface Recipient {
  userId: string;
  readAt: Date;
}

interface MessageProps {
  id: string;
  userId: string;
  username: string;
  userAvatar?: string;
  content: string;
  messageType: 'text' | 'image' | 'video' | 'audio' | 'file';
  fileUrl?: string;
  fileName?: string;
  reactions: Reaction[];
  readBy: Recipient[];
  replyTo?: ReplyTo;
  isEdited: boolean;
  isDeleted: boolean;
  createdAt: string;
  isOwn: boolean;
  onReply: () => void;
  onEdit: (newContent: string) => void;
  onDelete: () => void;
  onReaction: (emoji: string) => void;
  onOpenReply?: (messageId: string) => void;
  conversationId?: string;
  groupId?: string;
  currentUserId: string;
}

/**
 * Message Component - Displays a single message with reactions, read receipts, etc.
 */
const Message: React.FC<MessageProps> = ({
  id,
  userId,
  username,
  userAvatar,
  content,
  messageType,
  fileUrl,
  fileName,
  reactions = [],
  readBy = [],
  replyTo,
  isEdited,
  isDeleted,
  createdAt,
  isOwn,
  onReply,
  onEdit,
  onDelete,
  onReaction,
  onOpenReply,
  currentUserId
}) => {
  const [showMenu, setShowMenu] = useState(false);
  const [showReactions, setShowReactions] = useState(false);
  const [editMode, setEditMode] = useState(false);
  const [editContent, setEditContent] = useState(content);

  const handleEdit = () => {
    if (editContent.trim()) {
      onEdit(editContent);
      setEditMode(false);
    }
  };

  const handleEmojiSelect = (emoji: string) => {
    onReaction(emoji);
    setShowReactions(false);
  };

  const formatTime = (dateString: string) => {
    if (!dateString) return '';
    const date = new Date(dateString);
    if (isNaN(date.getTime())) return '';
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  };

  // Group reactions by emoji
  const reactionCounts: Record<string, number> = {};
  const userReactions: Record<string, string[]> = {};

  reactions.forEach((reaction) => {
    if (!reactionCounts[reaction.emoji]) {
      reactionCounts[reaction.emoji] = 0;
      userReactions[reaction.emoji] = [];
    }
    reactionCounts[reaction.emoji]++;
    userReactions[reaction.emoji].push(reaction.userId);
  });

  const commonEmojis = ['👍', '😂', '❤️', '😮', '😢', '🔥'];

  return (
    <div className={`flex gap-2 mb-3 ${isOwn ? 'flex-row-reverse' : 'flex-row'}`}>
      {/* Avatar */}
      {!isOwn && userAvatar && (
        <img
          src={userAvatar}
          alt={username}
          className="w-8 h-8 rounded-full flex-shrink-0"
        />
      )}

      <div className={`flex flex-col ${isOwn ? 'items-end' : 'items-start'} flex-1`}>
        {/* Username and timestamp (receiver only) */}
        {!isOwn && (
          <div className="flex gap-2 mb-1 text-xs text-gray-500">
            <span className="font-semibold">{username}</span>
            <span>{formatTime(createdAt)}</span>
          </div>
        )}

        {/* Message body container */}
        <div
          className={`group relative max-w-xs px-3 py-2 rounded-lg ${
            isOwn
              ? 'bg-blue-500 text-white rounded-br-none'
              : 'bg-gray-200 text-gray-900 rounded-bl-none'
          } ${isDeleted ? 'opacity-60 italic' : ''}`}
        >
          {/* Reply preview */}
          {replyTo && (
            <div
              className={`mb-2 pb-2 border-b-2 ${
                isOwn ? 'border-blue-400' : 'border-gray-300'
              } text-xs`}
            >
              <p className={isOwn ? 'text-blue-100' : 'text-gray-600'}>
                ↳ {replyTo.senderName}
              </p>
              <p className={`truncate ${isOwn ? 'text-blue-50' : 'text-gray-700'}`}>
                {replyTo.content}
              </p>
            </div>
          )}

          {/* Media handling */}
          {messageType === 'image' && fileUrl && (
            <img
              src={fileUrl}
              alt="Message attachment"
              className="mb-2 max-w-full rounded"
              onClick={() => window.open(fileUrl, '_blank')}
            />
          )}

          {messageType === 'video' && fileUrl && (
            <video
              src={fileUrl}
              controls
              className="mb-2 max-w-full rounded"
              style={{ maxHeight: '300px' }}
            />
          )}

          {messageType === 'audio' && fileUrl && (
            <audio
              src={fileUrl}
              controls
              className="mb-2"
              style={{ maxWidth: '100%' }}
            />
          )}

          {messageType === 'file' && fileUrl && (
            <a
              href={fileUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={`underline ${isOwn ? 'text-blue-100' : 'text-blue-600'}`}
            >
              📎 {fileName || 'Download file'}
            </a>
          )}

          {/* Message content */}
          {editMode ? (
            <div className="flex gap-2">
              <input
                type="text"
                value={editContent}
                onChange={(e) => setEditContent(e.target.value)}
                className="flex-1 px-2 py-1 bg-white text-gray-900 rounded text-sm"
                autoFocus
              />
              <button
                onClick={handleEdit}
                className="px-2 py-1 bg-green-500 text-white rounded text-sm hover:bg-green-600"
              >
                Save
              </button>
              <button
                onClick={() => setEditMode(false)}
                className="px-2 py-1 bg-gray-500 text-white rounded text-sm hover:bg-gray-600"
              >
                Cancel
              </button>
            </div>
          ) : (
            <>
              <p className="break-words">{content}</p>
              {isEdited && (
                <p className={`text-xs mt-1 ${isOwn ? 'text-blue-100' : 'text-gray-500'}`}>
                  (edited)
                </p>
              )}
            </>
          )}

          {/* Message menu */}
          <div
            className={`absolute -top-8 ${
              isOwn ? 'right-0' : 'left-0'
            } opacity-0 group-hover:opacity-100 transition-opacity flex gap-2`}
          >
            {!isDeleted && (
              <>
                <button
                  onClick={() => setShowReactions(!showReactions)}
                  className="p-1 bg-white rounded-full shadow hover:bg-gray-100"
                  title="Add reaction"
                >
                  <Smile size={16} className="text-gray-600" />
                </button>
                <button
                  onClick={onReply}
                  className="p-1 bg-white rounded-full shadow hover:bg-gray-100"
                  title="Reply"
                >
                  <Reply size={16} className="text-gray-600" />
                </button>
              </>
            )}
            {isOwn && !isDeleted && (
              <>
                <button
                  onClick={() => setEditMode(true)}
                  className="p-1 bg-white rounded-full shadow hover:bg-gray-100"
                  title="Edit message"
                >
                  <Edit2 size={16} className="text-gray-600" />
                </button>
                <button
                  onClick={onDelete}
                  className="p-1 bg-white rounded-full shadow hover:bg-gray-100"
                  title="Delete message"
                >
                  <Trash2 size={16} className="text-red-600" />
                </button>
              </>
            )}
          </div>

          {/* Emoji picker */}
          {showReactions && (
            <div className="absolute bottom-full left-0 mb-2 p-2 bg-white rounded-lg shadow-lg flex gap-1 flex-wrap w-48 z-50">
              {commonEmojis.map((emoji) => (
                <button
                  key={emoji}
                  onClick={() => handleEmojiSelect(emoji)}
                  className="text-xl hover:scale-125 transition-transform cursor-pointer"
                  title={emoji}
                >
                  {emoji}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Reactions display */}
        {Object.keys(reactionCounts).length > 0 && (
          <div className="flex gap-1 mt-1 flex-wrap">
            {Object.entries(reactionCounts).map(([emoji, count]) => (
              <div
                key={emoji}
                className="px-2 py-1 bg-gray-200 rounded-full text-xs flex items-center gap-1 cursor-pointer hover:bg-gray-300"
                title={`${userReactions[emoji].join(', ')} reacted`}
                onClick={() => handleEmojiSelect(emoji)}
              >
                <span>{emoji}</span>
                {count > 1 && <span className="text-gray-600">{count}</span>}
              </div>
            ))}
          </div>
        )}

        {/* Read receipts (own messages only) */}
        {isOwn && readBy && readBy.length > 0 && (
          <div className="flex items-center gap-1 mt-1 text-xs text-blue-500">
            <span>✓✓</span>
            <span>{readBy.length} read</span>
          </div>
        )}

        {/* Timestamp (own messages only) */}
        {isOwn && (
          <span className="text-xs text-gray-500 mt-1">{formatTime(createdAt)}</span>
        )}
      </div>
    </div>
  );
};

export default Message;
