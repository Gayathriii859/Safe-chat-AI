/**
 * VideoCallContext
 * Global state management for video calls
 */

import React, { createContext, useContext, useState, useCallback, useRef, useEffect } from 'react';

export interface IncomingCall {
  callId: string;
  caller_id: string;
  caller_username?: string;
  from: string;
  fromUser?: { username: string; avatar?: string };
  conversation_id: string;
  callType: 'audio' | 'video';
  timestamp: number;
}

export interface ActiveCall {
  callId: string;
  peerId: string;
  peerUsername?: string;
  peerUser?: { username: string; avatar?: string };
  conversationId: string;
  startedAt: number;
  isInitiator: boolean;
  localStream?: MediaStream;
  remoteStream?: MediaStream;
  status: 'ringing' | 'connecting' | 'connected' | 'ended';
}

interface VideoCallContextType {
  // State
  incomingCall: IncomingCall | null;
  activeCall: ActiveCall | null;
  callError: string | null;
  isMuted: boolean;
  isVideoEnabled: boolean;
  
  // Actions
  setIncomingCall: (call: IncomingCall | null) => void;
  setActiveCall: (call: ActiveCall | null) => void;
  setCallError: (error: string | null) => void;
  initiateCall: (peerId: string, conversationId: string, peerUsername?: string) => Promise<string | void>;
  acceptCall: (callId?: string) => Promise<void>;
  rejectCall: (callId?: string) => Promise<void>;
  endCall: (callId?: string) => Promise<void>;
  toggleMute: () => void;
  toggleVideo: () => void;
  
  // Socket events
  registerSocketHandlers: (socket: any) => void;
}

const VideoCallContext = createContext<VideoCallContextType | undefined>(undefined);

interface VideoCallProviderProps {
  children: React.ReactNode;
  socket: any;
}

export const VideoCallProvider: React.FC<VideoCallProviderProps> = ({ children, socket }) => {
  const [incomingCall, setIncomingCall] = useState<IncomingCall | null>(null);
  const [activeCall, setActiveCall] = useState<ActiveCall | null>(null);
  const [callError, setCallError] = useState<string | null>(null);
  const [isMuted, setIsMuted] = useState(false);
  const [isVideoEnabled, setIsVideoEnabled] = useState(true);
  
  const socketRef = useRef(socket);
  const activeCallIdRef = useRef<string | null>(null);
  const callContextRef = useRef<{
    peerId: string;
    conversationId: string;
    peerUsername?: string;
    isInitiator: boolean;
  } | null>(null);

  useEffect(() => {
    socketRef.current = socket;
  }, [socket]);

  // Initialize incoming call
  const handleIncomingCall = useCallback(
    (data: { callId: string; from: string; fromUser?: any; callType: 'audio' | 'video'; conversation_id: string }) => {
      console.log('[VideoCall] Incoming call:', data);
      setIncomingCall({
        callId: data.callId,
        caller_id: data.from,
        from: data.from,
        fromUser: data.fromUser,
        caller_username: data.fromUser?.username,
        conversation_id: data.conversation_id,
        callType: data.callType || 'video',
        timestamp: Date.now(),
      });
      setCallError(null);
    },
    []
  );

  // Call initiated
  const handleCallInitiated = useCallback((data: { callId: string; receiver_id: string }) => {
    console.log('[VideoCall] Call initiated:', data);
    activeCallIdRef.current = data.callId;
    setCallError(null);

    // Set active call state with context from callContextRef
    if (callContextRef.current) {
      const context = callContextRef.current;
      setActiveCall({
        callId: data.callId,
        peerId: context.peerId,
        peerUsername: context.peerUsername,
        peerUser: { username: context.peerUsername || '' },
        conversationId: context.conversationId,
        startedAt: Date.now(),
        isInitiator: true,
        status: 'ringing',
      });
    }
  }, []);

  // Call accepted
  const handleCallAccepted = useCallback(
    (data: { callId: string; receiver_id: string; receiver_username?: string }) => {
      console.log('[VideoCall] Call accepted');
      setIncomingCall(null);
      // Update active call status to connecting
      setActiveCall(prev => prev ? { ...prev, status: 'connecting' } : null);
    },
    []
  );

  // Call rejected
  const handleCallRejected = useCallback((data: { callId: string; reason: string }) => {
    console.log('[VideoCall] Call rejected:', data.reason);
    activeCallIdRef.current = null;
    setActiveCall(null);
    setCallError('Call was rejected');
    setTimeout(() => setCallError(null), 5000);
  }, []);

  // Call connected
  const handleCallConnected = useCallback((data: { callId: string }) => {
    console.log('[VideoCall] Call connected');
    activeCallIdRef.current = data.callId;
    setActiveCall(prev => prev ? { ...prev, status: 'connected' } : null);
    setIncomingCall(null);
    setCallError(null);
  }, []);

  // Call ended
  const handleCallEnded = useCallback((data: { callId: string; duration?: number; reason?: string }) => {
    console.log('[VideoCall] Call ended:', data);
    activeCallIdRef.current = null;
    callContextRef.current = null;
    setIncomingCall(null);
    setActiveCall(null);
    setIsMuted(false);
    setIsVideoEnabled(true);
  }, []);

  // Call error
  const handleCallError = useCallback((data: { error: string }) => {
    console.error('[VideoCall] Error:', data.error);
    setCallError(data.error);
    activeCallIdRef.current = null;
    callContextRef.current = null;
  }, []);

  // Register socket handlers
  const registerSocketHandlers = useCallback(
    (socketInstance: any) => {
      socketInstance.on('incoming-call', handleIncomingCall);
      socketInstance.on('call-initiated', handleCallInitiated);
      socketInstance.on('call-accepted', handleCallAccepted);
      socketInstance.on('call-rejected', handleCallRejected);
      socketInstance.on('call-connected', handleCallConnected);
      socketInstance.on('call-ended', handleCallEnded);
      socketInstance.on('call-error', handleCallError);

      return () => {
        socketInstance.off('incoming-call', handleIncomingCall);
        socketInstance.off('call-initiated', handleCallInitiated);
        socketInstance.off('call-accepted', handleCallAccepted);
        socketInstance.off('call-rejected', handleCallRejected);
        socketInstance.off('call-connected', handleCallConnected);
        socketInstance.off('call-ended', handleCallEnded);
        socketInstance.off('call-error', handleCallError);
      };
    },
    [
      handleIncomingCall,
      handleCallInitiated,
      handleCallAccepted,
      handleCallRejected,
      handleCallConnected,
      handleCallEnded,
      handleCallError,
    ]
  );

  // Register handlers on mount
  useEffect(() => {
    if (socket) {
      const unregister = registerSocketHandlers(socket);
      return unregister;
    }
  }, [socket, registerSocketHandlers]);

  // Initiate a call
  const initiateCall = useCallback(
    async (peerId: string, conversationId: string, peerUsername?: string) => {
      try {
        setCallError(null);

        // Verify we're not already in a call
        if (activeCallIdRef.current || activeCall) {
          throw new Error('You are already in a call');
        }

        // Store call context for use in handleCallInitiated
        callContextRef.current = {
          peerId,
          conversationId,
          peerUsername,
          isInitiator: true,
        };

        // Emit call-user event
        socketRef.current.emit('call-user', {
          receiver_id: peerId,
          conversation_id: conversationId,
        });

        return undefined; // callId will be set when call-initiated is received
      } catch (err) {
        const error = (err as Error).message;
        setCallError(error);
        throw err;
      }
    },
    [activeCall]
  );

  // Accept a call
  const acceptCall = useCallback(async (callId?: string) => {
    try {
      setCallError(null);
      const id = callId || incomingCall?.callId;
      if (id) {
        socketRef.current.emit('accept-call', { callId: id });
      }
    } catch (err) {
      const error = (err as Error).message;
      setCallError(error);
      throw err;
    }
  }, [incomingCall?.callId]);

  // Reject a call
  const rejectCall = useCallback(async (callId?: string) => {
    try {
      setCallError(null);
      const id = callId || incomingCall?.callId;
      if (id) {
        socketRef.current.emit('reject-call', { callId: id });
      }
      setIncomingCall(null);
    } catch (err) {
      const error = (err as Error).message;
      setCallError(error);
      throw err;
    }
  }, [incomingCall?.callId]);

  // End call
  const endCall = useCallback(async (callId?: string) => {
    try {
      setCallError(null);
      const id = callId || activeCallIdRef.current;
      if (id) {
        socketRef.current.emit('end-call', { callId: id });
      }
      activeCallIdRef.current = null;
      callContextRef.current = null;
      setActiveCall(null);
      setIncomingCall(null);
    } catch (err) {
      const error = (err as Error).message;
      setCallError(error);
      throw err;
    }
  }, []);

  // Toggle mute
  const toggleMute = useCallback(() => {
    setIsMuted(prev => !prev);
    if (activeCall?.localStream) {
      activeCall.localStream.getAudioTracks().forEach(track => {
        track.enabled = isMuted; // Toggle enabled state
      });
    }
  }, [activeCall?.localStream, isMuted]);

  // Toggle video
  const toggleVideo = useCallback(() => {
    setIsVideoEnabled(prev => !prev);
    if (activeCall?.localStream) {
      activeCall.localStream.getVideoTracks().forEach(track => {
        track.enabled = isVideoEnabled; // Toggle enabled state
      });
    }
  }, [activeCall?.localStream, isVideoEnabled]);

  const value: VideoCallContextType = {
    incomingCall,
    activeCall,
    callError,
    isMuted,
    isVideoEnabled,
    setIncomingCall,
    setActiveCall,
    setCallError,
    initiateCall,
    acceptCall,
    rejectCall,
    endCall,
    toggleMute,
    toggleVideo,
    registerSocketHandlers,
  };

  return <VideoCallContext.Provider value={value}>{children}</VideoCallContext.Provider>;
};

/**
 * Hook to use video call context
 */
export const useVideoCall = (): VideoCallContextType => {
  const context = useContext(VideoCallContext);
  if (!context) {
    throw new Error('useVideoCall must be used within VideoCallProvider');
  }
  return context;
};
