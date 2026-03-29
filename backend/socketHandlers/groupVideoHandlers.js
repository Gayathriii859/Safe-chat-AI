/**
 * GROUP VIDEO CALL SOCKET HANDLERS
 * ================================
 * Socket.IO event handlers for WebRTC group video calling
 * 
 * Integration: Add this to your main backend/index.js
 */

/**
 * SETUP GROUP VIDEO CALL HANDLERS
 * @param {Object} io - Socket.IO server instance
 * @param {Object} groupVideoService - Group video calling service instance
 * @param {Object} logger - Logger service instance
 */
function setupGroupVideoHandlers(io, groupVideoService, logger) {

  io.on('connection', (socket) => {
    const userId = socket.data?.userId;
    const userName = socket.data?.userName || 'Anonymous';

    // ============================================================
    // ROOM MANAGEMENT EVENTS
    // ============================================================

    /**
     * EVENT: create-room
     * Creates a new video call room
     * 
     * Data: { roomName, maxParticipants }
     * Response: { success, roomId, room }
     */
    socket.on('create-room', (data, callback) => {
      try {
        if (!userId) {
          return callback({ success: false, error: 'Not authenticated' });
        }

        const roomName = data?.roomName || `Room-${Date.now()}`;
        const maxParticipants = Math.min(data?.maxParticipants || 20, 20);

        const room = groupVideoService.createRoom({
          roomName,
          createdBy: userId,
          maxParticipants
        });

        callback({ success: true, room });
        logger.info('[SocketIO] Room created', { userName, roomId: room.id, maxParticipants: room.maxParticipants });

      } catch (error) {
        logger.error('[SocketIO] create-room error', { error: error.message, userName });
        callback({ success: false, error: error.message });
      }
    });

    /**
     * EVENT: join-room
     * User joins a video call room
     * 
     * Data: { roomId, displayName }
     * Response: { success, participants, iceServers, ... }
     * Broadcast: participants-updated
     */
    socket.on('join-room', (data, callback) => {
      try {
        if (!userId) {
          return callback({ success: false, error: 'Not authenticated' });
        }

        const { roomId, displayName = userName } = data;

        const result = groupVideoService.joinRoom(roomId, userId, socket.id, {
          displayName: displayName || userName
        });

        if (!result.success) {
          return callback(result);
        }

        // Join socket.io room
        socket.join(roomId);
        socket.data.roomId = roomId;
        socket.data.displayName = displayName || userName;

        // Send join confirmation
        callback({
          success: true,
          participants: result.participants,
          iceServers: result.iceServers,
          me: result.me
        });

        // Broadcast to other participants
        socket.to(roomId).emit('participant-joined', {
          userId: result.me.userId,
          displayName: result.me.displayName,
          totalParticipants: result.participants.length
        });

        logger.info('[SocketIO] User joined room', { displayName, roomId, totalParticipants: result.participants.length });

      } catch (error) {
        logger.error('[SocketIO] join-room error', { error: error.message, displayName, roomId });
        callback({ success: false, error: error.message });
      }
    });

    /**
     * EVENT: leave-room
     * User leaves the video call room
     * 
     * Broadcast: participant-left
     */
    socket.on('leave-room', (data, callback) => {
      try {
        const roomId = socket.data?.roomId;
        if (!roomId || !userId) {
          return callback?.({ success: false, error: 'Not in a room' });
        }

        groupVideoService.leaveRoom(roomId, userId);
        socket.leave(roomId);

        delete socket.data.roomId;
        delete socket.data.displayName;

        callback?.({ success: true });

        // Broadcast to remaining participants
        const room = groupVideoService.getRoom(roomId);
        socket.to(roomId).emit('participant-left', {
          userId,
          displayName: socket.data.displayName || userName,
          remainingParticipants: room ? room.participants.length : 0
        });

        logger.info('[SocketIO] User left room', { userId, roomId, remainingParticipants: room ? room.participants.length : 0 });

      } catch (error) {
        logger.error('[SocketIO] leave-room error', { error: error.message, userId, roomId });
        callback?.({ success: false, error: error.message });
      }
    });

    /**
     * EVENT: get-room-participants
     * Get current list of room participants
     * 
     * Data: { roomId }
     * Response: { success, participants }
     */
    socket.on('get-room-participants', (data, callback) => {
      try {
        const { roomId } = data;
        const participants = groupVideoService.getRoomParticipants(roomId);
        callback({ success: true, participants });
      } catch (error) {
        logger.error('[SocketIO] get-room-participants error', { error: error.message, roomId: data?.roomId });
        callback({ success: false, error: error.message });
      }
    });

    // ============================================================
    // WEBRTC SIGNALING EVENTS
    // ============================================================

    /**
     * EVENT: send-offer
     * Send WebRTC offer to peer(s)
     * 
     * Data: { roomId, toUserId, offer }
     * Target: Single user or broadcast to all
     */
    socket.on('send-offer', (data, callback) => {
      try {
        const { roomId, toUserId, offer } = data;

        groupVideoService.handleOffer(roomId, userId, toUserId, offer);

        // Send to specific peer or all peers
        if (toUserId && toUserId !== 'all') {
          io.to(toUserId).emit('receive-offer', {
            fromUserId: userId,
            displayName: socket.data.displayName,
            offer,
            roomId
          });
        } else {
          // Broadcast offer to all in room
          socket.to(roomId).emit('receive-offer', {
            fromUserId: userId,
            displayName: socket.data.displayName,
            offer,
            roomId
          });
        }

        callback?.({ success: true, sent: true });

      } catch (error) {
        logger.error('[SocketIO] send-offer error', { error: error.message, userId, roomId: data?.roomId });
        callback?.({ success: false, error: error.message });
      }
    });

    /**
     * EVENT: send-answer
     * Send WebRTC answer to peer
     * 
     * Data: { roomId, toUserId, answer }
     */
    socket.on('send-answer', (data, callback) => {
      try {
        const { roomId, toUserId, answer } = data;

        groupVideoService.handleAnswer(roomId, userId, toUserId, answer);

        // Send answer to specific peer
        io.to(toUserId).emit('receive-answer', {
          fromUserId: userId,
          displayName: socket.data.displayName,
          answer,
          roomId
        });

        callback?.({ success: true, sent: true });

      } catch (error) {
        logger.error('[SocketIO] send-answer error', { error: error.message, userId, roomId: data?.roomId });
        callback?.({ success: false, error: error.message });
      }
    });

    /**
     * EVENT: send-ice-candidate
     * Send ICE candidate to peer
     * 
     * Data: { roomId, toUserId, candidate }
     */
    socket.on('send-ice-candidate', (data, callback) => {
      try {
        const { roomId, toUserId, candidate } = data;

        // Queue candidate in service
        groupVideoService.queueIceCandidate(roomId, userId, toUserId, candidate);

        // Send immediately to peer
        io.to(toUserId).emit('receive-ice-candidate', {
          fromUserId: userId,
          candidate,
          roomId
        });

        callback?.({ success: true });

      } catch (error) {
        logger.error('[SocketIO] send-ice-candidate error', { error: error.message, userId, roomId: data?.roomId });
      }
    });

    /**
     * EVENT: get-ice-candidates
     * Retrieve queued ICE candidates
     * 
     * Data: { roomId, fromUserId }
     * Response: { candidates }
     */
    socket.on('get-ice-candidates', (data, callback) => {
      try {
        const { roomId, fromUserId } = data;
        const candidates = groupVideoService.getIceCandidates(roomId, userId, fromUserId);
        callback({ success: true, candidates });
      } catch (error) {
        logger.error('[SocketIO] get-ice-candidates error', { error: error.message, roomId: data?.roomId, fromUserId: data?.fromUserId });
        callback?.({ success: false, error: error.message });
      }
    });

    // ============================================================
    // MEDIA STATE EVENTS
    // ============================================================

    /**
     * EVENT: toggle-audio
     * User mutes/unmutes their audio
     * 
     * Data: { enabled }
     * Broadcast: media-state-changed
     */
    socket.on('toggle-audio', (data, callback) => {
      try {
        const roomId = socket.data?.roomId;
        const { enabled } = data;

        if (!roomId) {
          return callback?.({ success: false, error: 'Not in a room' });
        }

        groupVideoService.setMediaState(roomId, userId, 'audio', enabled);

        socket.to(roomId).emit('media-state-changed', {
          userId,
          displayName: socket.data.displayName,
          mediaType: 'audio',
          enabled
        });

        callback?.({ success: true });

      } catch (error) {
        logger.error('[SocketIO] toggle-audio error', { error: error.message, userId });
        callback?.({ success: false, error: error.message });
      }
    });

    /**
     * EVENT: toggle-video
     * User enables/disables their video
     * 
     * Data: { enabled }
     * Broadcast: media-state-changed
     */
    socket.on('toggle-video', (data, callback) => {
      try {
        const roomId = socket.data?.roomId;
        const { enabled } = data;

        if (!roomId) {
          return callback?.({ success: false, error: 'Not in a room' });
        }

        groupVideoService.setMediaState(roomId, userId, 'video', enabled);

        socket.to(roomId).emit('media-state-changed', {
          userId,
          displayName: socket.data.displayName,
          mediaType: 'video',
          enabled
        });

        callback?.({ success: true });

      } catch (error) {
        logger.error('[SocketIO] toggle-video error', { error: error.message, userId });
        callback?.({ success: false, error: error.message });
      }
    });

    // ============================================================
    // SCREEN SHARING EVENTS
    // ============================================================

    /**
     * EVENT: start-screen-share
     * User starts screen sharing
     * 
     * Broadcast: screen-share-started
     */
    socket.on('start-screen-share', (data, callback) => {
      try {
        const roomId = socket.data?.roomId;

        if (!roomId) {
          return callback?.({ success: false, error: 'Not in a room' });
        }

        groupVideoService.setScreenSharing(roomId, userId, true);

        socket.to(roomId).emit('screen-share-started', {
          userId,
          displayName: socket.data.displayName
        });

        callback?.({ success: true });

      } catch (error) {
        logger.error('[SocketIO] start-screen-share error', { error: error.message, userId, roomId: data?.roomId });
        callback?.({ success: false, error: error.message });
      }
    });

    /**
     * EVENT: stop-screen-share
     * User stops screen sharing
     * 
     * Broadcast: screen-share-stopped
     */
    socket.on('stop-screen-share', (data, callback) => {
      try {
        const roomId = socket.data?.roomId;

        if (!roomId) {
          return callback?.({ success: false, error: 'Not in a room' });
        }

        groupVideoService.setScreenSharing(roomId, userId, false);

        socket.to(roomId).emit('screen-share-stopped', {
          userId,
          displayName: socket.data.displayName
        });

        callback?.({ success: true });

      } catch (error) {
        logger.error('[SocketIO] stop-screen-share error', { error: error.message, userId, roomId: data?.roomId });
        callback?.({ success: false, error: error.message });
      }
    });

    // ============================================================
    // CONNECTION LIFECYCLE
    // ============================================================

    /**
     * Handle user disconnect
     * Clean up room membership and active calls
     */
    socket.on('disconnect', () => {
      try {
        const roomId = groupVideoService.handleDisconnect(userId);

        if (roomId) {
          socket.to(roomId).emit('participant-left', {
            userId,
            displayName: socket.data?.displayName || userName,
            reason: 'disconnect'
          });

          logger.info('[SocketIO] User disconnected from room', { userId, roomId });
        }

      } catch (error) {
        logger.error('[SocketIO] disconnect error', { error: error.message, userId });
      }
    });
  });

  logger.info('[GroupVideo] Socket.IO handlers registered');
}

module.exports = setupGroupVideoHandlers;
