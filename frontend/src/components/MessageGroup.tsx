import React, { useMemo } from 'react';
import { MessageBubble } from './MessageBubble';

interface MessageGroupProps {
  messages: any[];
  currentUserId: string;
  onDelete: (id: string) => void;
  onFlag: (id: string) => void;
  onDownload: (url: string, filename: string) => void;
  previousSenderId?: string;
}

/**
 * MessageGroup component groups consecutive messages from the same sender
 * Shows profile header only for first message in group
 * Reduces spacing between grouped messages
 */
export const MessageGroup = React.memo(({
  messages,
  currentUserId,
  onDelete,
  onFlag,
  onDownload,
  previousSenderId,
}: MessageGroupProps) => {
  const groupSenderId = messages[0]?.user_id;
  const showGroupHeader = groupSenderId !== previousSenderId;
  
  return (
    <div className="flex flex-col gap-0">
      {messages.map((message, index) => (
        <MessageBubble
          key={message.id}
          message={message}
          currentUserId={currentUserId}
          onDelete={onDelete}
          onFlag={onFlag}
          onDownload={onDownload}
          showUserHeader={index === 0 && showGroupHeader}
          isFirstInGroup={index === 0}
        />
      ))}
      {/* Spacing after group */}
      <div className="h-2" />
    </div>
  );
});

MessageGroup.displayName = 'MessageGroup';

/**
 * useMessageGroups hook groups consecutive messages from the same sender
 * Returns array of message arrays where each sub-array is a group
 */
export const useMessageGroups = (messages: any[]) => {
  return useMemo(() => {
    if (!messages.length) return [];
    
    const groups: any[][] = [];
    let currentGroup: any[] = [];
    let lastSenderId: string | null = null;
    
    messages.forEach((msg) => {
      // If sender changed, start new group
      if (msg.user_id !== lastSenderId && currentGroup.length > 0) {
        groups.push(currentGroup);
        currentGroup = [];
      }
      
      currentGroup.push(msg);
      lastSenderId = msg.user_id;
    });
    
    // Push last group
    if (currentGroup.length > 0) {
      groups.push(currentGroup);
    }
    
    return groups;
  }, [messages]);
};
