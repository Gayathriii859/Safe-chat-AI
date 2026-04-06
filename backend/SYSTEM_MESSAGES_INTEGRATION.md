/**
 * SYSTEM MESSAGES INTEGRATION GUIDE
 * =================================
 * 
 * This guide shows how to integrate system messages into your group chat interface
 * for WhatsApp-like notifications when group actions occur.
 * 
 * ========================================================
 * STEP 1: BACKEND SETUP (Already Completed)
 * ========================================================
 * 
 * ✅ Message Schema Updated
 *    - Added 'type' field with enum ['USER', 'SYSTEM']
 *    - System messages have user_id = null
 * 
 * ✅ System Message Helpers Created
 *    - systemMessageHelper.js: Format and create messages
 *    - socketEmissionHelper.js: Emit real-time updates
 * 
 * ✅ Group Management Service Updated
 *    - addMember() returns systemMessageData
 *    - removeMember() returns systemMessageData
 *    - promoteToAdmin() returns systemMessageData
 *    - demoteFromAdmin() returns systemMessageData
 * 
 * ✅ Routes Updated
 *    - All group action routes emit system messages
 *    - Uses Socket.IO to broadcast to all members
 * 
 * ✅ Global io Instance
 *    - Made global (global.io) for access from routes
 * 
 * ========================================================
 * STEP 2: FRONTEND SETUP
 * ========================================================
 * 
 * Option A: Using the Hook (Recommended)
 * ----------------------------------------
 * 
 * import { useGroupSystemMessages } from '@/hooks/useGroupSystemMessages';
 * import SystemMessage from '@/components/SystemMessage';
 * 
 * function GroupChat({ groupId, socket }) {
 *   const [messages, setMessages] = useState([]);
 * 
 *   // Listen for system messages
 *   useGroupSystemMessages(
 *     socket,
 *     groupId,
 *     (systemMessage) => {
 *       // Add system message to chat
 *       setMessages(prev => [...prev, systemMessage]);
 *     }
 *   );
 * 
 *   return (
 *     <div className="chat-container">
 *       {messages.map(msg => (
 *         msg.isSystemMessage ? (
 *           <SystemMessage
 *             key={msg.id}
 *             message={msg.content}
 *             timestamp={msg.createdAt}
 *             actionType={msg.actionType}
 *           />
 *         ) : (
 *           <UserMessage key={msg.id} message={msg} />
 *         )
 *       ))}
 *     </div>
 *   );
 * }
 * 
 * 
 * Option B: Manual Socket Listener
 * ---------------------------------
 * 
 * useEffect(() => {
 *   socket.on('group:system-message', (payload) => {
 *     const systemMessage = {
 *       id: payload.id,
 *       content: payload.content,
 *       type: 'SYSTEM',
 *       createdAt: payload.createdAt,
 *       actionType: payload.actionType,
 *       isSystemMessage: true,
 *     };
 *     
 *     setMessages(prev => [...prev, systemMessage]);
 *   });
 * 
 *   return () => socket.off('group:system-message');
 * }, [socket]);
 * 
 * 
 * ========================================================
 * STEP 3: RENDER SYSTEM MESSAGES
 * ========================================================
 * 
 * In your message rendering logic:
 * 
 * {messages.map(message => {
 *   if (message.isSystemMessage) {
 *     return (
 *       <SystemMessage
 *         key={message.id}
 *         message={message.content}
 *         timestamp={message.createdAt}
 *         actionType={message.actionType}
 *       />
 *     );
 *   } else {
 *     // Render regular user message
 *     return (
 *       <UserMessage key={message.id} message={message} />
 *     );
 *   }
 * })}
 * 
 * 
 * ========================================================
 * SYSTEM MESSAGE FORMATS
 * ========================================================
 * 
 * MEMBER_ADDED:
 *   "Ravi added Suresh"
 * 
 * MEMBER_REMOVED:
 *   "Ravi removed Suresh"
 * 
 * MEMBER_PROMOTED:
 *   "Ravi made Suresh an admin"
 * 
 * MEMBER_DEMOTED:
 *   "Ravi removed Suresh as admin"
 * 
 * 
 * ========================================================
 * RAW SOCKET EVENT FORMAT
 * ========================================================
 * 
 * Event: 'group:system-message'
 * Broadcast to: All members in group (io.to(`group:${groupId}`))
 * 
 * Payload:
 * {
 *   id: "uuid",
 *   groupId: "group-uuid",
 *   content: "Ravi added Suresh",
 *   type: "SYSTEM",
 *   messageType: "text",
 *   createdAt: "2024-04-06T10:30:00Z",
 *   actionType: "MEMBER_ADDED",
 *   senderProfile: null,
 *   userId: null,
 *   timestamp: 1712406600000
 * }
 * 
 * 
 * ========================================================
 * SOCKET.IO SETUP
 * ========================================================
 * 
 * In your Socket.IO initialization:
 * 
 * import io from 'socket.io-client';
 * 
 * const socket = io(process.env.REACT_APP_BACKEND_URL, {
 *   auth: {
 *     token: localStorage.getItem('token')
 *   }
 * });
 * 
 * // Join group room
 * socket.emit('join-group', { groupId });
 * 
 * // Listen for system messages
 * socket.on('group:system-message', handleSystemMessage);
 * 
 * 
 * ========================================================
 * BACKEND SOCKET.IO ROOMS
 * ========================================================
 * 
 * When a group action triggers a system message:
 * 
 * 1. Service layer processes action (add/remove/promote/demote)
 * 2. Route layer receives result with systemMessageData
 * 3. Route creates system message in DB
 * 4. Route emits via Socket.IO:
 * 
 *    io.to(`group:${groupId}`).emit('group:system-message', {
 *      id: messageId,
 *      groupId: groupId,
 *      content: "Actor Name action Target Name",
 *      type: "SYSTEM",
 *      createdAt: ISO8601,
 *      actionType: "MEMBER_ADDED|REMOVED|PROMOTED|DEMOTED",
 *      ...
 *    })
 * 
 * 5. All clients in group:${groupId} room receive message
 * 6. Frontend renders using SystemMessage component
 * 
 * 
 * ========================================================
 * OPTIONAL: SHOW "You" INSTEAD OF USERNAME
 * ========================================================
 * 
 * To personalize messages (show "You" for current user):
 * 
 * const personalizeSystemMessage = (message, currentUserId) => {
 *   let content = message.content;
 *   
 *   // You could parse the message and replace names
 *   // This depends on your naming convention
 *   
 *   return content;
 * };
 * 
 * 
 * ========================================================
 * DATABASE QUERIES
 * ========================================================
 * 
 * Get all system messages for a group:
 * 
 * const systemMessages = await Message.find({
 *   group_id: groupId,
 *   type: 'SYSTEM'
 * }).sort({ created_at: -1 });
 * 
 * 
 * Get mixed user and system messages:
 * 
 * const allMessages = await Message.find({
 *   group_id: groupId
 * }).sort({ created_at: -1 });
 * 
 * 
 * ========================================================
 * SECURITY NOTES
 * ========================================================
 * 
 * ✅ System messages can ONLY be created by backend
 * ✅ Client cannot manually create system messages
 * ✅ type: "SYSTEM" validation on backend
 * ✅ user_id must be null for system messages
 * ✅ Attempted manual creation is rejected
 * 
 * In systemMessageHelper.js:
 * 
 * function validateUserMessage(messageData) {
 *   // Reject any attempt to set type as SYSTEM from client
 *   if (messageData.type === 'SYSTEM') {
 *     return false; // REJECTED
 *   }
 *   // Reject if user_id is null (system messages only)
 *   if (!messageData.user_id) {
 *     return false; // REJECTED
 *   }
 *   return true; // ALLOWED
 * }
 * 
 * 
 * ========================================================
 * TROUBLESHOOTING
 * ========================================================
 * 
 * 1. System messages not appearing?
 *    - Check if socket.on('group:system-message') is registered
 *    - Check if client is in correct Socket.IO room (group:${groupId})
 *    - Check backend console for emission errors
 *    - Verify global.io is set in index.js
 * 
 * 2. System messages appearing to wrong group?
 *    - Verify groupId in emit matches client's room
 *    - Check Socket.IO room membership
 * 
 * 3. Duplicate messages?
 *    - May be listening twice - check listener cleanup
 *    - Multiple hooks mounting
 *    - Verify Socket.IO deduplcation
 * 
 * 4. Messages not rendering?
 *    - Check SystemMessage component import
 *    - Verify message.isSystemMessage is set
 *    - Check CSS classes for visibility
 * 
 * 
 * ========================================================
 * PERFORMANCE TIPS
 * ========================================================
 * 
 * 1. Use useCallback for message handler to prevent re-renders
 * 2. Memoize SystemMessage component with React.memo
 * 3. Consider message pagination for large groups
 * 4. Use useMemo for formatted timestamps
 * 5. Debounce message additions if needed
 * 
 * \n */

export const SYSTEM_MESSAGES_GUIDE = 'INTEGRATION_COMPLETE';
