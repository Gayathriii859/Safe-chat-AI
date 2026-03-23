/**
 * useWebRTC Hook
 * Manages WebRTC peer connections, media streams, and signaling
 */

import { useEffect, useState, useRef, useCallback } from 'react';

interface UseWebRTCProps {
  callId: string;
  userId: string;
  isInitiator: boolean;
  socket: any;
  onLocalStream: (stream: MediaStream) => void;
  onRemoteStream: (stream: MediaStream) => void;
  onError: (error: Error) => void;
  onCallEnded: () => void;
}

interface WebRTCState {
  localStream: MediaStream | null;
  remoteStream: MediaStream | null;
  connectionState: 'new' | 'connecting' | 'connected' | 'disconnected' | 'failed' | 'closed';
  isAudioMuted: boolean;
  isVideoEnabled: boolean;
}

const RTC_CONFIG = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
  ],
};

export const useWebRTC = ({
  callId,
  userId,
  isInitiator,
  socket,
  onLocalStream,
  onRemoteStream,
  onError,
  onCallEnded,
}: UseWebRTCProps) => {
  const [state, setState] = useState<WebRTCState>({
    localStream: null,
    remoteStream: null,
    connectionState: 'new',
    isAudioMuted: false,
    isVideoEnabled: true,
  });

  const peerConnectionRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteStreamRef = useRef<MediaStream | null>(null);
  const iceCandidatesRef = useRef<RTCIceCandidate[]>([]);

  /**
   * Request camera and microphone access
   */
  const getLocalMediaStream = useCallback(async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
        video: {
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
      });

      localStreamRef.current = stream;
      setState((prev) => ({ ...prev, localStream: stream }));
      onLocalStream(stream);

      return stream;
    } catch (err) {
      const error = new Error(`Failed to get local media: ${(err as Error).message}`);
      onError(error);
      throw error;
    }
  }, [onLocalStream, onError]);

  /**
   * Create and configure RTCPeerConnection
   */
  const createPeerConnection = useCallback(async () => {
    try {
      const peerConnection = new RTCPeerConnection(RTC_CONFIG);

      // Add local stream tracks
      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((track) => {
          peerConnection.addTrack(track, localStreamRef.current!);
        });
      }

      // Handle ICE candidates
      peerConnection.onicecandidate = (event) => {
        if (event.candidate) {
          console.log('[WebRTC] ICE candidate:', event.candidate);
          socket.emit('send-ice-candidate', {
            callId,
            candidate: event.candidate.toJSON(),
          });
        }
      };

      // Handle connection state changes
      peerConnection.onconnectionstatechange = () => {
        console.log('[WebRTC] Connection state:', peerConnection.connectionState);
        setState((prev) => ({
          ...prev,
          connectionState: peerConnection.connectionState as WebRTCState['connectionState'],
        }));

        if (peerConnection.connectionState === 'failed') {
          peerConnection.restartIce();
        } else if (peerConnection.connectionState === 'disconnected' || peerConnection.connectionState === 'closed') {
          onCallEnded();
        }
      };

      // Handle ICE connection state changes
      peerConnection.oniceconnectionstatechange = () => {
        console.log('[WebRTC] ICE connection state:', peerConnection.iceConnectionState);
      };

      // Handle remote track
      peerConnection.ontrack = (event) => {
        console.log('[WebRTC] Remote track received:', event.track.kind);
        
        if (!remoteStreamRef.current) {
          remoteStreamRef.current = new MediaStream();
          setState((prev) => ({ ...prev, remoteStream: remoteStreamRef.current }));
          onRemoteStream(remoteStreamRef.current);
        }

        remoteStreamRef.current!.addTrack(event.track);
      };

      // Handle signaling state
      peerConnection.onsignalingstatechange = () => {
        console.log('[WebRTC] Signaling state:', peerConnection.signalingState);
      };

      peerConnectionRef.current = peerConnection;
      setState((prev) => ({ ...prev, connectionState: 'connecting' }));

      return peerConnection;
    } catch (err) {
      const error = new Error(`Failed to create peer connection: ${(err as Error).message}`);
      onError(error);
      throw error;
    }
  }, [callId, socket, onError, onRemoteStream, onCallEnded]);

  /**
   * Start the WebRTC connection
   */
  const start = useCallback(async () => {
    try {
      // Get local media
      await getLocalMediaStream();

      // Create peer connection
      const peerConnection = await createPeerConnection();

      // If initiator, create and send offer
      if (isInitiator) {
        console.log('[WebRTC] Creating offer (initiator)');
        const offer = await peerConnection.createOffer({
          offerToReceiveAudio: true,
          offerToReceiveVideo: true,
        });

        await peerConnection.setLocalDescription(offer);
        socket.emit('send-offer', { callId, offer });
      }
    } catch (err) {
      console.error('[WebRTC] Start error:', err);
      onError(err as Error);
    }
  }, [getLocalMediaStream, createPeerConnection, isInitiator, callId, socket, onError]);

  /**
   * Handle offer from peer
   */
  const handleOffer = useCallback(
    async (offer: RTCSessionDescriptionInit) => {
      try {
        if (!peerConnectionRef.current) {
          throw new Error('Peer connection not initialized');
        }

        console.log('[WebRTC] Received offer, setting remote description');
        await peerConnectionRef.current.setRemoteDescription(new RTCSessionDescription(offer));

        // Send back answer
        const answer = await peerConnectionRef.current.createAnswer();
        await peerConnectionRef.current.setLocalDescription(answer);
        socket.emit('send-answer', { callId, answer });
      } catch (err) {
        const error = new Error(`Failed to handle offer: ${(err as Error).message}`);
        console.error('[WebRTC] Handle offer error:', error);
        onError(error);
      }
    },
    [callId, socket, onError]
  );

  /**
   * Handle answer from peer
   */
  const handleAnswer = useCallback(
    async (answer: RTCSessionDescriptionInit) => {
      try {
        if (!peerConnectionRef.current) {
          throw new Error('Peer connection not initialized');
        }

        console.log('[WebRTC] Received answer, setting remote description');
        await peerConnectionRef.current.setRemoteDescription(new RTCSessionDescription(answer));
      } catch (err) {
        const error = new Error(`Failed to handle answer: ${(err as Error).message}`);
        console.error('[WebRTC] Handle answer error:', error);
        onError(error);
      }
    },
    [onError]
  );

  /**
   * Handle ICE candidate from peer
   */
  const handleIceCandidate = useCallback(
    async (candidate: RTCIceCandidate | null) => {
      try {
        if (!candidate) return;

        if (!peerConnectionRef.current) {
          // Store ICE candidates until peer connection is ready
          iceCandidatesRef.current.push(new RTCIceCandidate(candidate));
          return;
        }

        // Add buffered ICE candidates if peer connection just became available
        if (iceCandidatesRef.current.length > 0) {
          const candidates = iceCandidatesRef.current;
          iceCandidatesRef.current = [];
          for (const cand of candidates) {
            await peerConnectionRef.current.addIceCandidate(cand);
          }
        }

        // Add the new ICE candidate
        if (peerConnectionRef.current.remoteDescription) {
          await peerConnectionRef.current.addIceCandidate(new RTCIceCandidate(candidate));
        } else {
          // Buffer ICE candidate until remote description is set
          iceCandidatesRef.current.push(new RTCIceCandidate(candidate));
        }
      } catch (err) {
        console.warn('[WebRTC] Failed to add ICE candidate:', err);
      }
    },
    []
  );

  /**
   * Mute/unmute audio
   */
  const toggleAudio = useCallback((mute: boolean) => {
    if (localStreamRef.current) {
      localStreamRef.current.getAudioTracks().forEach((track) => {
        track.enabled = !mute;
      });
      setState((prev) => ({ ...prev, isAudioMuted: mute }));
    }
  }, []);

  /**
   * Enable/disable video
   */
  const toggleVideo = useCallback((enable: boolean) => {
    if (localStreamRef.current) {
      localStreamRef.current.getVideoTracks().forEach((track) => {
        track.enabled = enable;
      });
      setState((prev) => ({ ...prev, isVideoEnabled: enable }));
    }
  }, []);

  /**
   * Clean up call
   */
  const cleanup = useCallback(() => {
    // Stop all tracks
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((track) => {
        track.stop();
      });
      localStreamRef.current = null;
    }

    if (remoteStreamRef.current) {
      remoteStreamRef.current.getTracks().forEach((track) => {
        track.stop();
      });
      remoteStreamRef.current = null;
    }

    // Close peer connection
    if (peerConnectionRef.current) {
      peerConnectionRef.current.close();
      peerConnectionRef.current = null;
    }

    // Clear state
    setState({
      localStream: null,
      remoteStream: null,
      connectionState: 'closed',
      isAudioMuted: false,
      isVideoEnabled: true,
    });

    iceCandidatesRef.current = [];
  }, []);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      cleanup();
    };
  }, [cleanup]);

  return {
    state,
    start,
    handleOffer,
    handleAnswer,
    handleIceCandidate,
    toggleAudio,
    toggleVideo,
    cleanup,
  };
};
