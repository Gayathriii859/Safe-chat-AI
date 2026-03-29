/**
 * GROUP VIDEO CALLING SERVICE
 * ===========================
 * Manages WebRTC signaling for group video calls
 * Features:
 * - Multi-user room management
 * - Participant tracking
 * - ICE candidate exchange
 * - Screen sharing support
 * - Connection state management
 * - Automatic cleanup
 */

const { v4: uuidv4 } = require('uuid');
const EventEmitter = require('events');

class GroupVideoCallingService extends EventEmitter {
  constructor() {
    super();
    
    // Rooms: roomId -> { id, name, createdBy, createdAt, maxParticipants, participants: Map }
    this.rooms = new Map();
    
    // User sessions: userId -> { roomId, socketId, displayName, isScreenSharing, connectedAt }
    this.userSessions = new Map();
    
    // Peer connections cache: userId -> { peerId -> { offer, answer, iceCandidates } }
    this.peerCache = new Map();
    
    // ICE candidates queue: roomId -> { [peerId]: { [targetPeerId]: [candidates] } }
    this.iceCandidatesQueue = new Map();
    
    // Configuration
    this.CONFIG = {
      MAX_PARTICIPANTS_PER_ROOM: 20,
      ROOM_IDLE_TIMEOUT: 3600000, // 1 hour
      ICE_CANDIDATE_TIMEOUT: 30000, // 30s
      STUN_SERVERS: [
        { urls: 'stun:stun.l.google.com:19302' },
        { urls: 'stun:stun1.l.google.com:19302' },
        { urls: 'stun:stun2.l.google.com:19302' },
        { urls: 'stun:stun3.l.google.com:19302' },
      ],
      TURN_SERVERS: [
        // Add your TURN servers here for production
        // { urls: 'turn:your-turn-server.com:3478', username: 'user', credential: 'pass' }
      ]
    };
    
    // Cleanup timers
    this.cleanupTimers = new Map();
  }

  /**
   * GET ICE SERVERS (with fallback)
   */
  getIceServers() {
    return {
      iceServers: [...this.CONFIG.STUN_SERVERS, ...this.CONFIG.TURN_SERVERS]
    };
  }

  /**
   * CREATE A NEW ROOM
   * @param {object} options - { roomName, createdBy, maxParticipants }
   * @returns {object} - { roomId, roomName, ... }
   */
  createRoom(options = {}) {
    const {
      roomName = `Room-${uuidv4().slice(0, 8)}`,
      createdBy,
      maxParticipants = 20
    } = options;

    if (!createdBy) {
      throw new Error('createdBy is required');
    }

    if (maxParticipants < 1 || maxParticipants > this.CONFIG.MAX_PARTICIPANTS_PER_ROOM) {
      throw new Error(`Max participants must be between 1 and ${this.CONFIG.MAX_PARTICIPANTS_PER_ROOM}`);
    }

    const roomId = uuidv4();
    const room = {
      id: roomId,
      name: roomName,
      createdBy,
      createdAt: Date.now(),
      maxParticipants,
      participants: new Map(), // userId -> participant info
      recordingEnabled: false,
      createdByUsername: null
    };

    this.rooms.set(roomId, room);
    this.iceCandidatesQueue.set(roomId, {});
    
    console.log(`[GroupVideo] Room created: ${roomId} (${roomName})`);
    
    // Clear existing cleanup timer if any
    if (this.cleanupTimers.has(roomId)) {
      clearTimeout(this.cleanupTimers.get(roomId));
    }
    
    return this._serializeRoom(room);
  }

  /**
   * GET ROOM
   */
  getRoom(roomId) {
    const room = this.rooms.get(roomId);
    if (!room) return null;
    return this._serializeRoom(room);
  }

  /**
   * DELETE ROOM
   */
  deleteRoom(roomId) {
    if (this.rooms.has(roomId)) {
      this.rooms.delete(roomId);
      this.iceCandidatesQueue.delete(roomId);
      
      if (this.cleanupTimers.has(roomId)) {
        clearTimeout(this.cleanupTimers.get(roomId));
        this.cleanupTimers.delete(roomId);
      }
      
      console.log(`[GroupVideo] Room deleted: ${roomId}`);
      return true;
    }
    return false;
  }

  /**
   * JOIN ROOM
   * @param {string} roomId - Room ID
   * @param {string} userId - User ID
   * @param {string} socketId - Socket.IO socket ID
   * @param {object} options - { displayName }
   * @returns {object} - { success, participants, iceServers, ... }
   */
  joinRoom(roomId, userId, socketId, options = {}) {
    const { displayName = `User-${userId.slice(0, 8)}` } = options;

    const room = this.rooms.get(roomId);
    if (!room) {
      return { success: false, error: 'Room not found' };
    }

    // Check if user already in another room
    if (this.userSessions.has(userId)) {
      return { success: false, error: 'User already in a room' };
    }

    // Check max participants
    if (room.participants.size >= room.maxParticipants) {
      return { success: false, error: 'Room is full' };
    }

    // Add participant
    const participant = {
      userId,
      socketId,
      displayName,
      joinedAt: Date.now(),
      isScreenSharing: false,
      audioEnabled: true,
      videoEnabled: true,
      connectionStatus: 'connecting'
    };

    room.participants.set(userId, participant);

    // Track user session
    this.userSessions.set(userId, {
      roomId,
      socketId,
      displayName,
      isScreenSharing: false,
      connectedAt: Date.now()
    });

    // Initialize ICE candidates for this user
    if (!this.iceCandidatesQueue.get(roomId)[userId]) {
      this.iceCandidatesQueue.get(roomId)[userId] = {};
    }

    // Clear idle cleanup timer
    if (this.cleanupTimers.has(roomId)) {
      clearTimeout(this.cleanupTimers.get(roomId));
      this.cleanupTimers.delete(roomId);
    }

    console.log(`[GroupVideo] User ${displayName} joined ${roomId} (Total: ${room.participants.size})`);

    return {
      success: true,
      roomId,
      participants: Array.from(room.participants.values()).map(p => ({
        userId: p.userId,
        displayName: p.displayName,
        isScreenSharing: p.isScreenSharing,
        audioEnabled: p.audioEnabled,
        videoEnabled: p.videoEnabled,
        connectionStatus: p.connectionStatus
      })),
      iceServers: this.getIceServers(),
      me: { userId, displayName }
    };
  }

  /**
   * LEAVE ROOM
   */
  leaveRoom(roomId, userId) {
    const room = this.rooms.get(roomId);
    if (!room) return false;

    room.participants.delete(userId);
    this.userSessions.delete(userId);

    // Clean ICE candidates
    if (this.iceCandidatesQueue.has(roomId)) {
      delete this.iceCandidatesQueue.get(roomId)[userId];
    }

    console.log(`[GroupVideo] User ${userId} left ${roomId} (Remaining: ${room.participants.size})`);

    // If room is empty, schedule cleanup
    if (room.participants.size === 0) {
      this.scheduleRoomCleanup(roomId);
    }

    return true;
  }

  /**
   * SCHEDULE ROOM CLEANUP (for empty rooms)
   */
  scheduleRoomCleanup(roomId) {
    if (this.cleanupTimers.has(roomId)) {
      clearTimeout(this.cleanupTimers.get(roomId));
    }

    const timer = setTimeout(() => {
      this.deleteRoom(roomId);
    }, this.CONFIG.ROOM_IDLE_TIMEOUT);

    this.cleanupTimers.set(roomId, timer);
  }

  /**
   * GET ROOM PARTICIPANTS
   */
  getRoomParticipants(roomId) {
    const room = this.rooms.get(roomId);
    if (!room) return [];

    return Array.from(room.participants.values()).map(p => ({
      userId: p.userId,
      displayName: p.displayName,
      isScreenSharing: p.isScreenSharing,
      audioEnabled: p.audioEnabled,
      videoEnabled: p.videoEnabled,
      connectionStatus: p.connectionStatus,
      joinedAt: p.joinedAt
    }));
  }

  /**
   * UPDATE PARTICIPANT STATUS
   */
  updateParticipantStatus(roomId, userId, updates) {
    const room = this.rooms.get(roomId);
    if (!room || !room.participants.has(userId)) {
      return false;
    }

    const participant = room.participants.get(userId);
    Object.assign(participant, updates);

    return true;
  }

  /**
   * HANDLE OFFER
   * Stores offer and returns list of existing participants
   */
  handleOffer(roomId, fromUserId, toUserId, offer) {
    if (!this.peerCache.has(fromUserId)) {
      this.peerCache.set(fromUserId, {});
    }

    if (!this.peerCache.get(fromUserId)[toUserId]) {
      this.peerCache.get(fromUserId)[toUserId] = {};
    }

    this.peerCache.get(fromUserId)[toUserId].offer = offer;

    console.log(`[GroupVideo] Offer stored: ${fromUserId} -> ${toUserId}`);

    return {
      success: true,
      timestamp: Date.now()
    };
  }

  /**
   * HANDLE ANSWER
   */
  handleAnswer(roomId, fromUserId, toUserId, answer) {
    if (!this.peerCache.has(fromUserId)) {
      this.peerCache.set(fromUserId, {});
    }

    if (!this.peerCache.get(fromUserId)[toUserId]) {
      this.peerCache.get(fromUserId)[toUserId] = {};
    }

    this.peerCache.get(fromUserId)[toUserId].answer = answer;

    console.log(`[GroupVideo] Answer stored: ${fromUserId} -> ${toUserId}`);

    return {
      success: true,
      timestamp: Date.now()
    };
  }

  /**
   * QUEUE ICE CANDIDATE
   */
  queueIceCandidate(roomId, fromUserId, toUserId, candidate) {
    if (!this.iceCandidatesQueue.has(roomId)) {
      this.iceCandidatesQueue.set(roomId, {});
    }

    if (!this.iceCandidatesQueue.get(roomId)[fromUserId]) {
      this.iceCandidatesQueue.get(roomId)[fromUserId] = {};
    }

    if (!this.iceCandidatesQueue.get(roomId)[fromUserId][toUserId]) {
      this.iceCandidatesQueue.get(roomId)[fromUserId][toUserId] = [];
    }

    this.iceCandidatesQueue.get(roomId)[fromUserId][toUserId].push(candidate);

    return {
      success: true,
      queued: true
    };
  }

  /**
   * GET & CLEAR ICE CANDIDATES
   */
  getIceCandidates(roomId, userId, fromUserId) {
    const candidates = this.iceCandidatesQueue.get(roomId)?.[fromUserId]?.[userId] || [];
    
    // Clear after retrieval
    if (this.iceCandidatesQueue.get(roomId)?.[fromUserId]?.[userId]) {
      delete this.iceCandidatesQueue.get(roomId)[fromUserId][userId];
    }

    return candidates;
  }

  /**
   * ENABLE/DISABLE SCREEN SHARING
   */
  setScreenSharing(roomId, userId, isSharing) {
    const room = this.rooms.get(roomId);
    if (!room || !room.participants.has(userId)) {
      return false;
    }

    const participant = room.participants.get(userId);
    participant.isScreenSharing = isSharing;

    this.userSessions.get(userId).isScreenSharing = isSharing;

    console.log(`[GroupVideo] Screen sharing ${isSharing ? 'enabled' : 'disabled'} for ${userId}`);

    return true;
  }

  /**
   * TOGGLE AUDIO/VIDEO
   */
  setMediaState(roomId, userId, mediaType, enabled) {
    const room = this.rooms.get(roomId);
    if (!room || !room.participants.has(userId)) {
      return false;
    }

    const participant = room.participants.get(userId);
    if (mediaType === 'audio') {
      participant.audioEnabled = enabled;
    } else if (mediaType === 'video') {
      participant.videoEnabled = enabled;
    }

    return true;
  }

  /**
   * GET ALL ROOMS (for debugging/stats)
   */
  getAllRooms() {
    return Array.from(this.rooms.values()).map(room => ({
      id: room.id,
      name: room.name,
      participantCount: room.participants.size,
      maxParticipants: room.maxParticipants,
      createdAt: room.createdAt,
      createdBy: room.createdBy
    }));
  }

  /**
   * GET USER SESSION
   */
  getUserSession(userId) {
    return this.userSessions.get(userId) || null;
  }

  /**
   * CLEANUP ON DISCONNECT
   */
  handleDisconnect(userId) {
    const session = this.userSessions.get(userId);
    if (session) {
      this.leaveRoom(session.roomId, userId);
      return session.roomId;
    }
    return null;
  }

  /**
   * SERIALIZE ROOM (for sending to clients)
   */
  _serializeRoom(room) {
    return {
      id: room.id,
      name: room.name,
      createdBy: room.createdBy,
      createdAt: room.createdAt,
      maxParticipants: room.maxParticipants,
      participantCount: room.participants.size,
      participants: Array.from(room.participants.values()).map(p => ({
        userId: p.userId,
        displayName: p.displayName,
        isScreenSharing: p.isScreenSharing,
        audioEnabled: p.audioEnabled,
        videoEnabled: p.videoEnabled,
        connectionStatus: p.connectionStatus,
        joinedAt: p.joinedAt
      }))
    };
  }

  /**
   * CLEAR ALL DATA (for testing/cleanup)
   */
  clear() {
    this.rooms.clear();
    this.userSessions.clear();
    this.peerCache.clear();
    this.iceCandidatesQueue.clear();
    
    this.cleanupTimers.forEach(timer => clearTimeout(timer));
    this.cleanupTimers.clear();
  }
}

module.exports = new GroupVideoCallingService();
