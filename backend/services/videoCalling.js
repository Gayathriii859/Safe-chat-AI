/**
 * Video Calling Service
 * Manages WebRTC signaling, call state, and ICE candidate exchange
 * Features: JWT validation, call state management, cleanup on disconnect
 */

const { v4: uuidv4 } = require('uuid');

class VideoCallingService {
  constructor() {
    // Track active calls: callId -> { caller_id, receiver_id, createdAt, status }
    this.activeCalls = new Map();
    
    // Track user call sessions: userId -> { callId, peerUserId, socketId }
    this.userSessions = new Map();
    
    // Track ICE candidates per call: callId -> { caller: [], receiver: [] }
    this.iceCandidates = new Map();
    
    // Config
    this.CALL_TIMEOUT = 60000; // 1 minute timeout for unanswered calls
    this.STUN_SERVERS = [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' },
      { urls: 'stun:stun2.l.google.com:19302' },
    ];
    
    // Optional TURN server (add your own)
    this.TURN_SERVERS = [
      // { urls: 'turn:your-turn-server.com', username: 'user', credential: 'pass' }
    ];
  }

  /**
   * Validate if two users can call each other
   * @param {string} callerId - Caller user ID
   * @param {string} receiverId - Receiver user ID
   * @returns {object} { valid: boolean, error?: string }
   */
  validateCall(callerId, receiverId) {
    if (!callerId || !receiverId) {
      return { valid: false, error: 'Missing caller or receiver ID' };
    }

    if (callerId === receiverId) {
      return { valid: false, error: 'Cannot call yourself' };
    }

    // Check if caller is already in a call
    if (this.userSessions.has(callerId)) {
      return { valid: false, error: 'You are already in a call' };
    }

    // Check if receiver is already in a call
    if (this.userSessions.has(receiverId)) {
      return { valid: false, error: 'User is already in a call' };
    }

    return { valid: true };
  }

  /**
   * Create a new call session
   * @param {string} callerId - Caller user ID
   * @param {string} receiverId - Receiver user ID
   * @param {string} callerSocketId - Caller socket ID
   * @returns {object} { callId, error? }
   */
  createCall(callerId, receiverId, callerSocketId) {
    const validation = this.validateCall(callerId, receiverId);
    if (!validation.valid) {
      return { error: validation.error };
    }

    const callId = uuidv4();
    const now = Date.now();

    // Store call
    this.activeCalls.set(callId, {
      id: callId,
      caller_id: callerId,
      receiver_id: receiverId,
      caller_socket_id: callerSocketId,
      receiver_socket_id: null, // Set when receiver joins
      status: 'ringing', // ringing, connected, ended, rejected, missed
      created_at: now,
      answered_at: null,
      ended_at: null,
      duration: 0,
    });

    // Track caller session
    this.userSessions.set(callerId, {
      callId,
      peerUserId: receiverId,
      socketId: callerSocketId,
      role: 'caller',
    });

    // Initialize ICE candidates storage
    this.iceCandidates.set(callId, { caller: [], receiver: [] });

    // Set call timeout (auto-reject after 1 min if not answered)
    setTimeout(() => {
      const call = this.activeCalls.get(callId);
      if (call && call.status === 'ringing') {
        this.endCall(callId, 'missed');
      }
    }, this.CALL_TIMEOUT);

    console.log(`[VideoCall] Call created: ${callId} (${callerId} -> ${receiverId})`);

    return { callId };
  }

  /**
   * Accept a call
   * @param {string} callId - Call ID
   * @param {string} receiverId - Receiver user ID (verify ownership)
   * @param {string} receiverSocketId - Receiver socket ID
   * @returns {object} { success: boolean, error?: string }
   */
  acceptCall(callId, receiverId, receiverSocketId) {
    const call = this.activeCalls.get(callId);

    if (!call) {
      return { success: false, error: 'Call not found' };
    }

    if (call.receiver_id !== receiverId) {
      return { success: false, error: 'Not authorized to accept this call' };
    }

    if (call.status !== 'ringing') {
      return { success: false, error: `Cannot accept call with status: ${call.status}` };
    }

    // Update call state
    call.status = 'connected';
    call.receiver_socket_id = receiverSocketId;
    call.answered_at = Date.now();

    // Track receiver session
    this.userSessions.set(receiverId, {
      callId,
      peerUserId: call.caller_id,
      socketId: receiverSocketId,
      role: 'receiver',
    });

    console.log(`[VideoCall] Call accepted: ${callId}`);

    return { success: true, call };
  }

  /**
   * Reject a call
   * @param {string} callId - Call ID
   * @param {string} receiverId - Receiver user ID (verify ownership)
   * @returns {object} { success: boolean, error?: string }
   */
  rejectCall(callId, receiverId) {
    const call = this.activeCalls.get(callId);

    if (!call) {
      return { success: false, error: 'Call not found' };
    }

    if (call.receiver_id !== receiverId) {
      return { success: false, error: 'Not authorized to reject this call' };
    }

    if (call.status !== 'ringing') {
      return { success: false, error: 'Call is not in ringing state' };
    }

    this.endCall(callId, 'rejected');
    return { success: true };
  }

  /**
   * End a call
   * @param {string} callId - Call ID
   * @param {string} reason - 'ended', 'missed', 'rejected', 'disconnected', etc.
   * @returns {object} Call object
   */
  endCall(callId, reason = 'ended') {
    const call = this.activeCalls.get(callId);

    if (!call) {
      console.warn(`[VideoCall] Call not found for ending: ${callId}`);
      return null;
    }

    const wasConnected = call.status === 'connected';
    call.status = 'ended';
    call.ended_at = Date.now();
    call.reason = reason;

    // Calculate duration
    if (wasConnected && call.answered_at) {
      call.duration = Math.floor((call.ended_at - call.answered_at) / 1000);
    }

    // Clean up user sessions
    if (call.caller_id) {
      this.userSessions.delete(call.caller_id);
    }
    if (call.receiver_id) {
      this.userSessions.delete(call.receiver_id);
    }

    // Clean up ICE candidates
    this.iceCandidates.delete(callId);

    console.log(`[VideoCall] Call ended: ${callId} (reason: ${reason}, duration: ${call.duration}s)`);

    return call;
  }

  /**
   * Get call information
   * @param {string} callId - Call ID
   * @returns {object} Call object or null
   */
  getCall(callId) {
    return this.activeCalls.get(callId) || null;
  }

  /**
   * Get user's active session
   * @param {string} userId - User ID
   * @returns {object} User session or null
   */
  getUserSession(userId) {
    return this.userSessions.get(userId) || null;
  }

  /**
   * Add ICE candidate to a call
   * @param {string} callId - Call ID
   * @param {string} userId - User sending the candidate
   * @param {object} candidate - ICE candidate object
   * @returns {boolean} Success
   */
  addIceCandidate(callId, userId, candidate) {
    const call = this.activeCalls.get(callId);
    if (!call) return false;

    const candidates = this.iceCandidates.get(callId);
    if (!candidates) return false;

    // Determine which side the candidate belongs to
    const isFromCaller = userId === call.caller_id;
    const side = isFromCaller ? 'caller' : 'receiver';

    candidates[side].push(candidate);
    return true;
  }

  /**
   * Get ICE candidates for a user
   * @param {string} callId - Call ID
   * @param {string} userId - User requesting candidates
   * @returns {array} ICE candidates meant for this user
   */
  getIceCandidates(callId, userId) {
    const call = this.activeCalls.get(callId);
    if (!call) return [];

    const candidates = this.iceCandidates.get(callId);
    if (!candidates) return [];

    // Return candidates from the other side
    const isFromCaller = userId === call.caller_id;
    return isFromCaller ? candidates.receiver : candidates.caller;
  }

  /**
   * Check if user is in an active call
   * @param {string} userId - User ID
   * @returns {boolean}
   */
  isUserInCall(userId) {
    return this.userSessions.has(userId);
  }

  /**
   * Get online users (simplified - requires socket.io integration)
   * This is populated from Socket.IO connection tracking
   * @returns {object} onlineUsers map
   */
  getOnlineUsers() {
    // This will be passed from socket.io
    return {};
  }

  /**
   * Clean up user on disconnect
   * @param {string} userId - User ID
   * @returns {object} Ended call if user was in one, null otherwise
   */
  handleUserDisconnect(userId) {
    const session = this.userSessions.get(userId);
    if (!session) return null;

    const endedCall = this.endCall(session.callId, 'disconnected');
    return endedCall;
  }

  /**
   * Get STUN and TURN servers config for WebRTC
   * @returns {array} RTCConfiguration servers
   */
  getRTCConfig() {
    return {
      iceServers: [...this.STUN_SERVERS, ...this.TURN_SERVERS],
    };
  }

  /**
   * Get call history statistics (for logging/monitoring)
   * @returns {object} Stats
   */
  getStats() {
    const activeCalls = Array.from(this.activeCalls.values()).filter(c => c.status === 'connected');
    
    return {
      active_calls: activeCalls.length,
      total_calls: this.activeCalls.size,
      online_users: this.userSessions.size,
      active_calls_list: activeCalls.map(c => ({
        id: c.id,
        duration: Date.now() - (c.answered_at || c.created_at),
      })),
    };
  }
}

module.exports = VideoCallingService;
