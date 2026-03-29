# Chat UI Improvements Integration Guide

This document provides step-by-step instructions for integrating the new chat UI components into your existing ChatInterface component.

## Created Components Overview

### 1. MessageBubble.tsx
**Location**: `frontend/src/components/MessageBubble.tsx`

Individual message bubble component with memoization for performance.

**Key Features**:
- Message alignment (right for sender, left for receiver)
- Toxicity badge display with color-coded severity
- Hover-based action buttons (Delete, Flag, Download)
- Status indicators (Sending, Delivered, Failed)
- Read receipts for sent messages
- Support for text, audio, image, and file attachments

**Props Interface**:
```typescript
interface MessageBubbleProps {
  message: Message;
  currentUserId: string;
  onDelete: (messageId: string) => Promise<void>;
  onFlag: (messageId: string, reason: string) => Promise<void>;
  onDownload: (url: string, filename: string) => void;
  showUserHeader?: boolean;
  isFirstInGroup?: boolean;
}
```

### 2. MessageGroup.tsx
**Location**: `frontend/src/components/MessageGroup.tsx`

Groups consecutive messages from the same sender to reduce visual clutter.

**Key Features**:
- Automatically groups consecutive messages from same sender
- Reduces vertical spacing within groups
- Only shows user header on first message
- Memoized grouping logic for performance

**Exports**:
- `MessageGroup` component
- `useMessageGroups()` hook

**Usage**:
```typescript
const messageGroups = useMessageGroups(messages);
{messageGroups.map((group, idx) => (
  <MessageGroup 
    key={`group-${group[0].id}`}
    messages={group}
    currentUserId={currentUserId}
    onDelete={handleDelete}
    onFlag={handleFlag}
    onDownload={handleDownload}
  />
))}
```

### 3. toxicityChecker.ts
**Location**: `frontend/src/lib/toxicityChecker.ts`

Utility functions for pre-send toxicity analysis and warning generation.

**Key Functions**:
- `checkMessageToxicity(text, backendUrl, token)` - Calls backend API
- `getToxicityWarningClass(severity)` - Returns Tailwind classes for modal
- `getMessageBubbleClass(isSender, isToxic, severity)` - Returns alignment + style classes
- `formatToxicityDetails(isAbusive, score, severity, type)` - Formats display text

**API Integration**:
```typescript
const result = await checkMessageToxicity(text, backendUrl, token);
// Returns: { isToxic, score, severity, type, warning }
```

### 4. ImprovedMessageInput.tsx
**Location**: `frontend/src/components/ImprovedMessageInput.tsx`

Message input component with pre-send toxicity checking and modal warnings.

**Key Features**:
- Pre-send toxicity analysis
- Warning modal for unsafe content
- File attachment preview
- Voice message recording
- Enter to send, Shift+Enter for multiline

**Props Interface**:
```typescript
interface ImprovedMessageInputProps {
  onSendMessage: (msg: {
    content: string;
    file?: File;
    isToxic?: boolean;
  }) => Promise<void>;
  backendUrl: string;
  token: string;
  onVoiceRecord?: (audio: Blob) => void;
  isLoading?: boolean;
  placeholder?: string;
}
```

### 5. useMessageActions.ts
**Location**: `frontend/src/hooks/useMessageActions.ts`

Utility hook for managing message operations and state.

**Exports**:
- `useMessageActions()` - Main hook for delete, flag, download, edit, react
- `useMessageFormatting()` - Format time, file size, initials
- `useMessageSelection()` - Bulk selection operations
- `useMessageSearch()` - Search and filter messages

## Integration Steps

### Step 1: Update Imports in ChatInterface.tsx

Add these imports at the top of your ChatInterface component:

```typescript
import MessageGroup from './MessageGroup';
import { useMessageGroups } from './MessageGroup';
import ImprovedMessageInput from './ImprovedMessageInput';
import { useMessageActions } from '../hooks/useMessageActions';
import '../styles/chat-improvements.css';
```

### Step 2: Replace Message Rendering (Lines ~2790-3050)

**Find**: The current message map rendering in ChatInterface.tsx
```typescript
{messages.map((message) => (
  <div key={message.id} className="animate-slide-up">
    <Card className="p-3 md:p-4 bg-card border-border">
      {/* Current message rendering logic */}
    </Card>
  </div>
))}
```

**Replace with**:
```typescript
{(() => {
  const messageGroups = useMessageGroups(messages);
  return messageGroups.map((group, idx) => (
    <MessageGroup
      key={`group-${group[0].id}`}
      messages={group}
      currentUserId={user?.id || ''}
      onDelete={async (messageId) => {
        await handleDeleteMessage(messageId);
      }}
      onFlag={async (messageId, reason) => {
        await handleFlagMessage(messageId, reason);
      }}
      onDownload={(url, filename) => {
        downloadFile(url, filename);
      }}
      previousSenderId={idx > 0 ? messageGroups[idx - 1][0].user_id : undefined}
    />
  ));
})()}
```

### Step 3: Replace Message Input Component

**Find**: Current message input section in ChatInterface
```typescript
{/* Current input component */}
```

**Replace with**:
```typescript
<ImprovedMessageInput
  onSendMessage={async (message) => {
    try {
      const messageData = {
        content: message.content,
        isToxic: message.isToxic || false,
        timestamp: new Date().toISOString(),
      };

      if (isGroupChat) {
        socket?.emit('send_group_message', {
          group_id: groupId,
          message: messageData.content,
          isToxic: messageData.isToxic,
        });
      } else {
        socket?.emit('send_message', {
          receiver_id: conversation?.receiver?.id,
          message: messageData.content,
          isToxic: messageData.isToxic,
        });
      }
    } catch (error) {
      console.error('Error sending message:', error);
      logger.error('Message send failed', { error });
    }
  }}
  backendUrl={backendUrl}
  token={token}
  isLoading={isSendingMessage}
  placeholder="Type your message..."
/>
```

### Step 4: Add Message Action Handlers

Add these functions to your ChatInterface component:

```typescript
const { handleDelete, handleFlag, handleDownload } = useMessageActions({
  onDelete: async (messageId: string, userId: string) => {
    try {
      if (userId !== user?.id) {
        throw new Error('You can only delete your own messages');
      }
      
      const response = await fetch(
        `${backendUrl}/api/messages/${messageId}`,
        {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${token}` },
        }
      );
      
      if (!response.ok) throw new Error('Failed to delete message');
      
      setMessages(messages.filter(m => m.id !== messageId));
      logger.info('Message deleted', { messageId });
    } catch (error) {
      logger.error('Delete message error', { error, messageId });
      throw error;
    }
  },
  
  onFlag: async (messageId: string, reason: string) => {
    try {
      const response = await fetch(
        `${backendUrl}/api/messages/${messageId}/flag`,
        {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ reason }),
        }
      );
      
      if (!response.ok) throw new Error('Failed to flag message');
      logger.info('Message flagged', { messageId, reason });
    } catch (error) {
      logger.error('Flag message error', { error, messageId });
      throw error;
    }
  },
  
  onDownload: async (attachmentUrl: string, filename: string) => {
    try {
      const response = await fetch(attachmentUrl);
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      link.click();
      URL.revokeObjectURL(url);
      logger.info('File downloaded', { filename });
    } catch (error) {
      logger.error('Download error', { error, filename });
      throw error;
    }
  },
});
```

### Step 5: Update Backend Socket Handlers

Modify your backend socket handlers to accept the `isToxic` flag:

**In backend/index.js** (around line 796):

```javascript
socket.on('send_message', async (data) => {
  try {
    const { receiver_id, message, isToxic = false } = data;
    
    // Existing message creation code...
    const newMessage = await Message.create({
      sender_id: userId,
      receiver_id,
      content: message,
      isToxic, // ADD THIS LINE
      status: 'delivered',
      created_at: new Date(),
    });

    // ... rest of handler
  } catch (error) {
    logger.error('send_message error', { error, userId });
    socket.emit('message_error', {
      error: 'Failed to send message',
      details: error.message,
    });
  }
});
```

### Step 6: Add CSS Imports

Ensure the chat improvements CSS is imported in your main style file or at the top of ChatInterface:

```typescript
import '../styles/chat-improvements.css';
```

## Backend Message Model Update

Update your Message model to include the `isToxic` field:

**backend/models/message.js**:
```javascript
const messageSchema = new mongoose.Schema({
  sender_id: String,
  receiver_id: String,
  content: String,
  isToxic: {
    type: Boolean,
    default: false,
    index: true, // For filtering queries
  },
  is_abusive: Boolean,
  abuse_score: Number,
  severity: String,
  abuse_type: String,
  is_quarantined: Boolean,
  attachment_url: String,
  status: {
    type: String,
    enum: ['sending', 'delivered', 'read', 'failed'],
    default: 'delivered',
  },
  created_at: Date,
  updated_at: Date,
});
```

## Testing Checklist

- [ ] Message grouping works with 3+ consecutive messages
- [ ] Avatar/name only shown on first message of group
- [ ] Messages right-aligned for sender, left for receiver
- [ ] Hover reveals action buttons (Delete, Flag, Download)
- [ ] Delete only available for own messages and shows confirmation
- [ ] Flag button opens reason modal and submits
- [ ] Download works for attachments
- [ ] Toxicity warning modal appears for unsafe content
- [ ] "Send Anyway" button includes isToxic flag
- [ ] File attachment preview shows + x button to remove
- [ ] Voice recorder toggles on/off properly
- [ ] Enter sends message, Shift+Enter creates newline
- [ ] No console errors or warnings
- [ ] No TypeScript type errors
- [ ] Performance remains good with 100+ messages

## Optional Enhancements

### Auto-Scroll to Latest Message
```typescript
const messagesEndRef = useRef<HTMLDivElement>(null);

useEffect(() => {
  messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
}, [messages]);

// In JSX:
{/* messages rendering */}
<div ref={messagesEndRef} />
```

### Typing Indicator
Add to your message input area:
```typescript
{typingUsers.map(username => (
  <div key={username} className="flex items-center gap-1 text-sm text-muted-foreground">
    <span>{username} is typing</span>
    <div className="flex gap-1">
      <span className="typing-dot">.</span>
      <span className="typing-dot">.</span>
      <span className="typing-dot">.</span>
    </div>
  </div>
))}
```

### Message Reactions
Extend MessageBubble to show emoji reactions and add reaction handler to useMessageActions.

## Troubleshooting

### Messages not grouping
- Verify `useMessageGroups()` hook is properly imported
- Check that messages have `user_id` field populated
- Ensure messages are sorted by timestamp

### Toxicity modal not showing
- Verify backend `/api/messages/analyze` endpoint is working
- Check that `backendUrl` and `token` are passed to ImprovedMessageInput
- Review browser console for API errors

### Delete not working
- Confirm user ID matches message sender
- Verify backend DELETE endpoint returns 200 status
- Check authorization header is correctly formatted

### File download failing
- Ensure attachment_url is valid URL
- Check CORS headers on attachment server
- Verify download doesn't exceed size limits

## Performance Notes

- MessageBubble and MessageGroup use React.memo to prevent unnecessary re-renders
- useMessageGroups uses useMemo to prevent recalculating groupings
- Consider implementing virtual scrolling for 1000+ messages
- Avatar rendering is optimized - only computed once per group

## Accessibility

All components include:
- Proper ARIA labels
- Keyboard navigation support
- Color contrast compliant with WCAG AA
- Reduced motion support for animations
- Screen reader friendly text

## Migration Notes

- Old message rendering now replaced with new grouped display
- Existing message data structure remains compatible
- isToxic field is optional (defaults to false for existing messages)
- No database migrations required (backward compatible)
