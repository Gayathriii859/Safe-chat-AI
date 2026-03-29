/**
 * WebRTC Video Call Signaling Handlers
 * Manages 1-to-1 video call initiation, acceptance, rejection, and ICE candidate exchange
 */

const logger = require('../utils/logger');

// Track active calls: callId -> { caller, receiver, initiatedAt, status }
const activeCalls = new Map();

// Track user to socket mapping
const userSocketMap = new Map();

/**
 * Register video call handlers for a socket connection
 */
const registerVideoCallHandlers = (io, socket) => {
  // Map user to their socket
  socket.on('register-user', (userId) => {
    userSocketMap.set(userId, socket.id);
    logger.info('User registered for video calls', { userId, socketId: socket.id });
  });

  /**
   * Initiate a video/audio call
   * Emits: "incoming-call" on receiver's socket
   */
  socket.on('call-user', async (data) => {
    try {
      const { toUserId, fromUserId, callId, callType } = data;

      if (!toUserId || !fromUserId || !callId) {
        logger.warn('Invalid call-user data', { data });
        socket.emit('call-error', { message: 'Missing required call parameters' });
        return;
      }

      // Check if receiver is online
      const receiverSocketId = userSocketMap.get(toUserId);
      if (!receiverSocketId) {
        socket.emit('call-error', { message: 'User offline' });
        logger.info('Call attempt to offline user', { toUserId, fromUserId, callId });
        return;
      }

      // Store active call
      activeCalls.set(callId, {
        callId,
        callType: callType || 'video',
        caller: fromUserId,
        receiver: toUserId,
        callerSocketId: socket.id,
        receiverSocketId,
        initiatedAt: new Date(),
        status: 'ringing',
        offer: null,
        answer: null,
        iceCandidates: {
          caller: [],
          receiver: []
        }
      });

      // Send incoming call to receiver
      io.to(receiverSocketId).emit('incoming-call', {
        callId,
        callType: callType || 'video',
        from: fromUserId,
        fromUser: data.fromUser, // User details with avatar, name
        timestamp: new Date().toISOString()
      });

      logger.info('Call initiated', {
        callId,
        caller: fromUserId,
        receiver: toUserId,
        callType: callType || 'video'
      });

    } catch (error) {
      logger.error('Error in call-user handler', { error: error.message });
      socket.emit('call-error', { message: 'Failed to initiate call' });
    }
  });

  /**
   * Accept incoming call
   * Emits: "call-accepted" on caller's socket
   */
  socket.on('accept-call', async (data) => {
    try {
      const { callId, userId } = data;

      const callData = activeCalls.get(callId);
      if (!callData) {
        logger.warn('Call not found', { callId });
        socket.emit('call-error', { message: 'Call not found' });
        return;
      }

      if (callData.receiver !== userId) {
        logger.warn('Unauthorized call acceptance', { callId, userId, receiver: callData.receiver });
        socket.emit('call-error', { message: 'Not the call receiver' });
        return;
      }

      // Update call status
      callData.status = 'connecting';

      // Notify caller
      io.to(callData.callerSocketId).emit('call-accepted', {
        callId,
        receiver: userId
      });

      // Notify receiver
      socket.emit('call-accepted-confirmed', { callId });

      logger.info('Call accepted', { callId, caller: callData.caller, receiver: userId });

    } catch (error) {
      logger.error('Error in accept-call handler', { error: error.message });
      socket.emit('call-error', { message: 'Failed to accept call' });
    }
  });

  /**
   * Reject incoming call
   * Emits: "call-rejected" on caller's socket
   */
  socket.on('reject-call', async (data) => {
    try {
      const { callId, userId, reason } = data;

      const callData = activeCalls.get(callId);
      if (!callData) {
        logger.warn('Call not found for rejection', { callId });
        return;
      }

      if (callData.receiver !== userId) {
        logger.warn('Unauthorized call rejection', { callId, userId });
        return;
      }

      // Notify caller
      io.to(callData.callerSocketId).emit('call-rejected', {
        callId,
        reason: reason || 'rejected'
      });

      // Clean up
      activeCalls.delete(callId);

      logger.info('Call rejected', { callId, caller: callData.caller, receiver: userId, reason });

    } catch (error) {
      logger.error('Error in reject-call handler', { error: error.message });
    }
  });

  /**
   * Exchange WebRTC Offer/Answer
   */
  socket.on('sdp-offer', async (data) => {
    try {
      const { callId, offer, fromUserId } = data;

      const callData = activeCalls.get(callId);
      if (!callData) {
        logger.warn('Call not found for SDP offer', { callId });
        return;
      }

      callData.offer = offer;

      // Send offer to receiver
      const targetSocketId = fromUserId === callData.caller 
        ? callData.receiverSocketId 
        : callData.callerSocketId;

      io.to(targetSocketId).emit('sdp-offer', {
        callId,
        offer,
        from: fromUserId
      });

      logger.debug('SDP offer exchanged', { callId, from: fromUserId });

    } catch (error) {
      logger.error('Error in sdp-offer handler', { error: error.message });
    }
  });

  socket.on('sdp-answer', async (data) => {
    try {
      const { callId, answer, fromUserId } = data;

      const callData = activeCalls.get(callId);
      if (!callData) {
        logger.warn('Call not found for SDP answer', { callId });
        return;
      }

      callData.answer = answer;
      callData.status = 'connected';

      // Send answer to caller
      const targetSocketId = fromUserId === callData.caller 
        ? callData.receiverSocketId 
        : callData.callerSocketId;

      io.to(targetSocketId).emit('sdp-answer', {
        callId,
        answer,
        from: fromUserId
      });

      logger.debug('SDP answer exchanged', { callId, from: fromUserId });

    } catch (error) {
      logger.error('Error in sdp-answer handler', { error: error.message });
    }
  });

  /**
   * Exchange ICE candidates
   */
  socket.on('ice-candidate', async (data) => {
    try {
      const { callId, candidate, fromUserId } = data;

      const callData = activeCalls.get(callId);
      if (!callData) {
        return;
      }

      // Store ICE candidate
      const candidateType = fromUserId === callData.caller ? 'caller' : 'receiver';
      callData.iceCandidates[candidateType].push(candidate);

      // Send candidate to peer
      const targetSocketId = fromUserId === callData.caller 
        ? callData.receiverSocketId 
        : callData.callerSocketId;

      io.to(targetSocketId).emit('ice-candidate', {
        callId,
        candidate,
        from: fromUserId
      });

    } catch (error) {
      logger.error('Error in ice-candidate handler', { error: error.message });
    }
  });

  /**
   * End call
   * Emits: "call-ended" on both sides
   */
  socket.on('end-call', async (data) => {
    try {
      const { callId, userId } = data;

      const callData = activeCalls.get(callId);
      if (!callData) {
        return;
      }

      // Notify both parties
      if (userId === callData.caller) {
        io.to(callData.receiverSocketId).emit('call-ended', {
          callId,
          reason: data.reason || 'caller-ended'
        });
      } else {
        io.to(callData.callerSocketId).emit('call-ended', {
          callId,
          reason: data.reason || 'receiver-ended'
        });
      }

      // Clean up
      activeCalls.delete(callId);

      logger.info('Call ended', { callId, endedBy: userId });

    } catch (error) {
      logger.error('Error in end-call handler', { error: error.message });
    }
  });

  /**
   * Handle user disconnect
   */
  socket.on('disconnect', () => {
    // Find and end any active calls for this user
    for (const [callId, callData] of activeCalls.entries()) {
      if (callData.callerSocketId === socket.id || callData.receiverSocketId === socket.id) {
        const otherSocketId = callData.callerSocketId === socket.id 
          ? callData.receiverSocketId 
          : callData.callerSocketId;

        io.to(otherSocketId).emit('call-ended', {
          callId,
          reason: 'peer-disconnected'
        });

        activeCalls.delete(callId);
        logger.info('Call ended due to disconnect', { callId });
      }
    }

    // Remove user from mapping
    for (const [userId, socketId] of userSocketMap.entries()) {
      if (socketId === socket.id) {
        userSocketMap.delete(userId);
        logger.info('User unregistered from video calls', { userId, socketId });
        break;
      }
    }
  });
};

module.exports = { registerVideoCallHandlers };
