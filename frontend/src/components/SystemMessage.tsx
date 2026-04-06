/**
 * SystemMessage Component
 * Displays system-generated messages in group chats
 * Similar to WhatsApp-style system notifications
 * 
 * Features:
 * - Center-aligned text
 * - Gray styling
 * - No avatar/sender profile
 * - Smaller font size
 * - Optional timestamp
 * - Action-specific icons (optional)
 * 
 * Example Usage:
 * <SystemMessage 
 *   message="Ravi added Suresh"
 *   timestamp={newDate().toISOString()}
 *   actionType="MEMBER_ADDED"
 * />
 */

import React from 'react';

const SystemMessage = ({ 
  message, 
  timestamp, 
  actionType,
  className = ''
}) => {
  if (!message) return null;

  // Get icon for action type
  const getActionIcon = (type) => {
    const icons = {
      MEMBER_ADDED: '➕',      // Add icon
      MEMBER_REMOVED: '➖',    // Remove icon
      MEMBER_PROMOTED: '⬆️',   // Up icon
      MEMBER_DEMOTED: '⬇️',    // Down icon
      GROUP_CREATED: '✨',     // Star icon
    };
    return icons[type] || null;
  };

  // Format timestamp for display
  const formatTime = (isoString) => {
    if (!isoString) return '';
    try {
      const date = new Date(isoString);
      return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    } catch (e) {
      return '';
    }
  };

  const icon = getActionIcon(actionType);
  const timeStr = formatTime(timestamp);

  return (
    <div className={`
      flex flex-col items-center justify-center 
      py-3 px-4 my-3 
      ${className}
    `}>
      {/* ===== DIVIDER WITH MESSAGE ===== */}
      <div className="flex items-center w-full gap-3">
        {/* Left divider */}
        <div className="flex-1 h-px bg-gray-300 dark:bg-gray-600" />
        
        {/* Message content */}
        <div className="flex items-center gap-2 px-2">
          {icon && (
            <span className="text-base leading-none">{icon}</span>
          )}
          <p className="
            text-sm text-gray-600 dark:text-gray-400
            font-medium whitespace-nowrap
            text-center
          ">
            {message}
          </p>
        </div>

        {/* Right divider */}
        <div className="flex-1 h-px bg-gray-300 dark:bg-gray-600" />
      </div>

      {/* ===== OPTIONAL TIMESTAMP ===== */}
      {timeStr && (
        <span className="
          text-xs text-gray-400 dark:text-gray-500
          mt-1 font-light
        ">
          {timeStr}
        </span>
      )}
    </div>
  );
};

/**
 * SystemMessageGroup Component
 * Container for multiple system messages
 * Useful for grouping consecutive system actions
 */
export const SystemMessageGroup = ({ messages, className = '' }) => {
  if (!Array.isArray(messages) || messages.length === 0) {
    return null;
  }

  return (
    <div className={`system-message-group ${className}`}>
      {messages.map((msg, idx) => (
        <SystemMessage
          key={msg.id || idx}
          message={msg.content}
          timestamp={msg.createdAt}
          actionType={msg.actionType}
        />
      ))}
    </div>
  );
};

export default SystemMessage;
