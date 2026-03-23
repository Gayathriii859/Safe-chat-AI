/**
 * VideoCallContainer Component
 * Main container managing video call flow and WebRTC connection
 */

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useVideoCall, type IncomingCall, type ActiveCall } from '../contexts/VideoCallContext';
import { useWebRTC } from '../hooks/useWebRTC';
import { VideoCallScreen } from './VideoCallScreen';
import { IncomingCallPopup } from './IncomingCallPopup';
import { CallStatusModal } from './CallStatusModal';
import { useAuth } from '../hooks/useAuth';

interface VideoCallContainerProps {
  socket: any;
}

export const VideoCallContainer: React.FC<VideoCallContainerProps> = ({ socket }) => {
  const { user } = useAuth();
  const { incomingCall, activeCall, acceptCall, rejectCall, endCall, setActiveCall } = useVideoCall();

  const [callState, setCallState] = useState<'idle' | 'calling' | 'connecting' | 'connected' | 'ending'>('idle');
  const [peerUsername, setPeerUsername] = useState('');
  const [callStartTime, setCallStartTime] = useState<number | null>(null);
  const [callDuration, setCallDuration] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const socketRef = useRef(socket);
  const durationIntervalRef = useRef<NodeJS.Timeout | null>(null);
  const peerIdRef = useRef<string | null>(null);

  useEffect(() => {
    socketRef.current = socket;
  }, [socket]);

  // Timer for call duration
  useEffect(() => {
    if (callStartTime) {
      durationIntervalRef.current = setInterval(() => {
        setCallDuration(Math.floor((Date.now() - callStartTime) / 1000));
      }, 1000);

      return () => {
        if (durationIntervalRef.current) clearInterval(durationIntervalRef.current);
      };
    }
  }, [callStartTime]);

  // WebRTC hook
  const webRTC = useWebRTC({
    callId: activeCall?.callId || incomingCall?.callId || '',
    userId: user?.id || '',
    isInitiator: activeCall?.isInitiator || false,
    socket: socketRef.current,
    onLocalStream: () => {
      // Local stream obtained
      setCallState('connecting');
    },
    onRemoteStream: () => {
      // Remote stream obtained
      setCallState('connected');
      setCallStartTime(Date.now());
    },
    onError: (error) => {
      console.error('[VideoCall] WebRTC Error:', error);
      setError(error.message);
      setCallState('idle');
    },
    onCallEnded: () => {
      handleCallEnded();
    },
  });

  // Handle incoming call
  const handleIncomingCall = useCallback(
    async (callData: IncomingCall) => {
      setCallState('calling');
      setPeerUsername(callData.caller_username || 'Unknown');
      peerIdRef.current = callData.caller_id;

      // Fetch caller username if not provided
      if (!callData.caller_username && socketRef.current) {
        socketRef.current.emit('get-user-profile', callData.caller_id, (profile: any) => {
          if (profile) {
            setPeerUsername(profile.username || 'Unknown');
          }
        });
      }
    },
    []
  );

  // Handle accept
  const handleAccept = useCallback(async () => {
    try {
      if (!incomingCall) return;

      setCallState('connecting');
      
      // Accept at context level
      await acceptCall(incomingCall.callId);

      // Set active call
      setActiveCall({
        callId: incomingCall.callId,
        peerId: incomingCall.caller_id,
        peerUsername,
        conversationId: incomingCall.conversation_id,
        startedAt: Date.now(),
        isInitiator: false,
      });

      // Start WebRTC as receiver
      peerIdRef.current = incomingCall.caller_id;
      
      // Get media but don't create offer
      try {
        await webRTC.start();
      } catch (err) {
        console.error('[VideoCall] Failed to start WebRTC:', err);
        setError((err as Error).message);
        setCallState('idle');
      }
    } catch (err) {
      console.error('[VideoCall] Accept call error:', err);
      setError((err as Error).message);
      setCallState('idle');
    }
  }, [incomingCall, peerUsername, acceptCall, setActiveCall, webRTC]);

  // Handle reject
  const handleReject = useCallback(async () => {
    try {
      if (!incomingCall) return;
      await rejectCall(incomingCall.callId);
      setCallState('idle');
      setPeerUsername('');
    } catch (err) {
      console.error('[VideoCall] Reject call error:', err);
      setError((err as Error).message);
    }
  }, [incomingCall, rejectCall]);

  // Handle end call
  const handleEndCall = useCallback(async () => {
    try {
      setCallState('ending');
      
      // End WebRTC connection
      webRTC.cleanup();

      // End call at context level
      if (activeCall) {
        await endCall(activeCall.callId);
      }

      // Reset state
      setCallState('idle');
      setCallStartTime(null);
      setCallDuration(0);
      setPeerUsername('');
      peerIdRef.current = null;
      setError(null);
    } catch (err) {
      console.error('[VideoCall] End call error:', err);
      setError((err as Error).message);
      setCallState('idle');
    }
  }, [activeCall, endCall, webRTC]);

  // Handle call ended from peer
  const handleCallEnded = useCallback(() => {
    console.log('[VideoCall] Call ended');
    webRTC.cleanup();
    handleEndCall();
  }, [webRTC, handleEndCall]);

  // Setup WebRTC signaling handlers
  useEffect(() => {
    if (!socket) return;

    const handleOffer = async (data: { callId: string; offer: RTCSessionDescriptionInit }) => {
      console.log('[VideoCall] Received offer');
      try {
        await webRTC.handleOffer(data.offer);
      } catch (err) {
        console.error('[VideoCall] Failed to handle offer:', err);
        setError((err as Error).message);
      }
    };

    const handleAnswer = async (data: { callId: string; answer: RTCSessionDescriptionInit }) => {
      console.log('[VideoCall] Received answer');
      try {
        await webRTC.handleAnswer(data.answer);
      } catch (err) {
        console.error('[VideoCall] Failed to handle answer:', err);
        setError((err as Error).message);
      }
    };

    const handleIceCandidate = async (data: { callId: string; candidate: RTCIceCandidate | null }) => {
      try {
        await webRTC.handleIceCandidate(data.candidate);
      } catch (err) {
        console.error('[VideoCall] Failed to handle ICE candidate:', err);
      }
    };

    socket.on('receive-offer', handleOffer);
    socket.on('receive-answer', handleAnswer);
    socket.on('receive-ice-candidate', handleIceCandidate);

    return () => {
      socket.off('receive-offer', handleOffer);
      socket.off('receive-answer', handleAnswer);
      socket.off('receive-ice-candidate', handleIceCandidate);
    };
  }, [socket, webRTC]);

  // Watch for incoming calls
  useEffect(() => {
    if (incomingCall && callState === 'idle') {
      handleIncomingCall(incomingCall);
    }
  }, [incomingCall, callState, handleIncomingCall]);

  // Render video call screen if active call
  if (activeCall && (callState === 'connecting' || callState === 'connected')) {
    return (
      <>
        {/* Status modal during connecting state */}
        <CallStatusModal
          status={callState === 'connecting' ? 'connecting' : 'connected'}
          message={
            callState === 'connecting'
              ? 'Establishing secure connection...'
              : 'Connection established'
          }
          peerUsername={peerUsername}
          error={error || undefined}
        />

        {/* Actual video call screen */}
        <VideoCallScreen
          localStream={webRTC.state.localStream}
          remoteStream={webRTC.state.remoteStream}
          peerUsername={peerUsername}
          connectionState={webRTC.state.connectionState}
          isAudioMuted={webRTC.state.isAudioMuted}
          isVideoEnabled={webRTC.state.isVideoEnabled}
          callDuration={callDuration}
          onToggleAudio={webRTC.toggleAudio}
          onToggleVideo={webRTC.toggleVideo}
          onEndCall={handleEndCall}
        />
      </>
    );
  }

  // Render incoming call popup
  if (incomingCall && callState === 'calling') {
    return (
      <>
        {/* Status modal if accepting */}
        {error && (
          <CallStatusModal
            status="error"
            message="Failed to start call"
            error={error}
          />
        )}

        <IncomingCallPopup
          callId={incomingCall.callId}
          callerUsername={peerUsername}
          onAccept={handleAccept}
          onReject={handleReject}
        />
      </>
    );
  }

  // No call - render nothing
  return null;
};
