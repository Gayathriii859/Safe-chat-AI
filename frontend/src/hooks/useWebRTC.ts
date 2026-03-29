/**
 * useWebRTC Hook (Enhanced Multi-Peer Version)
 * Manages multiple WebRTC peer connections for group video calls
 * Features: Multi-peer connections, screen sharing, media control
 */

import { useRef, useCallback, useState } from 'react';
import { parseMediaError, type PermissionError } from '../utils/mediaPermissions';

export interface RemoteStream {
  userId: string;
  stream: MediaStream | null;
  videoTrack: MediaStreamVideoTrack | null;
  audioTrack: MediaStreamAudioTrack | null;
  isScreenShare: boolean;
  displayName: string;
}

export interface UseWebRTCOptions {
  iceServers?: RTCIceServer[];
  videoConstraints?: MediaStreamConstraints;
  audioConstraints?: MediaStreamConstraints;
}

/**
 * USE WEBRTC HOOK - Multi-Peer Version
 */
export const useWebRTC = (options: UseWebRTCOptions = {}) => {
  const {
    iceServers = {
      iceServers: [
        { urls: 'stun:stun.l.google.com:19302' },
        { urls: 'stun:stun1.l.google.com:19302' }
      ]
    },
    videoConstraints = {
      video: {
        width: { ideal: 1280 },
        height: { ideal: 720 },
        facingMode: 'user'
      }
    },
    audioConstraints = {
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true
      }
    }
  } = options;

  const peerConnectionsRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const remoteStreamsRef = useRef<Map<string, RemoteStream>>(new Map());
  const localStreamRef = useRef<MediaStream | null>(null);
  const socketRef = useRef<any>(null);
  const userIdRef = useRef<string | null>(null);

  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStreams, setRemoteStreams] = useState<RemoteStream[]>([]);
  const [isAudioEnabled, setIsAudioEnabled] = useState(true);
  const [isVideoEnabled, setIsVideoEnabled] = useState(true);
  const [isScreenSharing, setIsScreenSharing] = useState(false);

  // ============================================================
  // LOCAL MEDIA INITIALIZATION
  // ============================================================

  /**
   * GET USER MEDIA (camera + microphone)
   */
  const getUserMedia = useCallback(async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: videoConstraints as any,
        audio: audioConstraints as any
      });

      localStreamRef.current = stream;
      setLocalStream(stream);

      console.log('[WebRTC] Local media stream obtained');
      return stream;

    } catch (error) {
      console.error('[WebRTC] Failed to get user media:', error);
      
      // Parse the error to provide user-friendly message
      const permissionError = parseMediaError(error as any);
      console.error('[WebRTC] Permission Error:', permissionError.userMessage);
      
      throw permissionError;
    }
  }, [videoConstraints, audioConstraints]);

  /**
   * STOP LOCAL MEDIA
   */
  const stopLocalMedia = useCallback(() => {
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((track) => {
        track.stop();
      });
      localStreamRef.current = null;
      setLocalStream(null);
      console.log('[WebRTC] Local media stopped');
    }
  }, []);

  /**
   * TOGGLE AUDIO
   */
  const toggleAudio = useCallback((enabled: boolean) => {
    if (localStreamRef.current) {
      localStreamRef.current.getAudioTracks().forEach((track) => {
        track.enabled = enabled;
      });
      setIsAudioEnabled(enabled);
    }
  }, []);

  /**
   * TOGGLE VIDEO
   */
  const toggleVideo = useCallback((enabled: boolean) => {
    if (localStreamRef.current) {
      localStreamRef.current.getVideoTracks().forEach((track) => {
        track.enabled = enabled;
      });
      setIsVideoEnabled(enabled);
    }
  }, []);

  // ============================================================
  // SCREEN SHARING
  // ============================================================

  /**
   * START SCREEN SHARE - Replace video track with screen share
   */
  const startScreenShare = useCallback(async () => {
    try {
      const screenStream = await navigator.mediaDevices.getDisplayMedia({
        video: {
          cursor: 'always'
        } as any,
        audio: false as any
      });

      const screenTrack = screenStream.getVideoTracks()[0];

      if (!localStreamRef.current) {
        throw new Error('No local stream');
      }

      // Replace video track in local stream
      const oldVideoTrack = localStreamRef.current.getVideoTracks()[0];
      localStreamRef.current.removeTrack(oldVideoTrack);
      localStreamRef.current.addTrack(screenTrack);

      // Replace in all peer connections
      const peerConnections = peerConnectionsRef.current;
      for (const [peerId, peerConnection] of peerConnections.entries()) {
        const sender = peerConnection
          .getSenders()
          .find((s) => s.track?.kind === 'video');

        if (sender) {
          await sender.replaceTrack(screenTrack);
          console.log(`[WebRTC] Replaced video track for peer ${peerId}`);
        }
      }

      // Handle screen share stop
      screenTrack.onended = () => {
        stopScreenShare().catch(console.error);
      };

      setIsScreenSharing(true);
      console.log('[WebRTC] Screen sharing started');

    } catch (error) {
      console.error('[WebRTC] Failed to start screen share:', error);
      throw error;
    }
  }, []);

  /**
   * STOP SCREEN SHARE - Restore original video track
   */
  const stopScreenShare = useCallback(async () => {
    try {
      if (!localStreamRef.current) return;

      // Get the screen track (current video track)
      const screenTrack = localStreamRef.current.getVideoTracks()[0];
      if (screenTrack) {
        screenTrack.stop();
        localStreamRef.current.removeTrack(screenTrack);
      }

      // Get new camera track
      const cameraStream = await navigator.mediaDevices.getUserMedia({
        video: videoConstraints as any
      });
      const cameraTrack = cameraStream.getVideoTracks()[0];

      // Add to local stream
      localStreamRef.current.addTrack(cameraTrack);

      // Replace in all peer connections
      const peerConnections = peerConnectionsRef.current;
      for (const [peerId, peerConnection] of peerConnections.entries()) {
        const sender = peerConnection
          .getSenders()
          .find((s) => s.track?.kind === 'video');

        if (sender) {
          await sender.replaceTrack(cameraTrack);
          console.log(`[WebRTC] Restored video track for peer ${peerId}`);
        }
      }

      setIsScreenSharing(false);
      console.log('[WebRTC] Screen sharing stopped');

    } catch (error) {
      console.error('[WebRTC] Failed to stop screen share:', error);
      throw error;
    }
  }, [videoConstraints]);

  // ============================================================
  // PEER CONNECTION MANAGEMENT
  // ============================================================

  /**
   * CREATE PEER CONNECTION
   */
  const createPeerConnection = useCallback(
    (peerId: string) => {
      if (peerConnectionsRef.current.has(peerId)) {
        return peerConnectionsRef.current.get(peerId)!;
      }

      const peerConnection = new RTCPeerConnection(iceServers as any);

      // Add local stream tracks
      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((track) => {
          peerConnection.addTrack(track, localStreamRef.current!);
        });
      }

      // Handle remote track
      peerConnection.ontrack = (event: RTCTrackEvent) => {
        console.log(`[WebRTC] Received remote track from ${peerId}:`, event.track.kind);

        const remoteStream = event.streams[0];
        const remoteStreamData: RemoteStream = {
          userId: peerId,
          stream: remoteStream,
          videoTrack: remoteStream.getVideoTracks()[0] || null,
          audioTrack: remoteStream.getAudioTracks()[0] || null,
          isScreenShare: event.track.label.includes('screen'),
          displayName: ''
        };

        remoteStreamsRef.current.set(peerId, remoteStreamData);
        setRemoteStreams(Array.from(remoteStreamsRef.current.values()));
      };

      // Handle ICE candidates
      peerConnection.onicecandidate = (event: RTCPeerConnectionIceEvent) => {
        if (event.candidate && socketRef.current) {
          socketRef.current.emit('send-ice-candidate', {
            toUserId: peerId,
            candidate: event.candidate
          });
        }
      };

      // Connection state changes
      peerConnection.onconnectionstatechange = () => {
        console.log(`[WebRTC] Connection state with ${peerId}: ${peerConnection.connectionState}`);

        if (
          peerConnection.connectionState === 'failed' ||
          peerConnection.connectionState === 'disconnected'
        ) {
          closePeerConnection(peerId);
        }
      };

      peerConnectionsRef.current.set(peerId, peerConnection);
      console.log(`[WebRTC] Peer connection created for ${peerId}`);

      return peerConnection;
    },
    [iceServers]
  );

  /**
   * CLOSE PEER CONNECTION
   */
  const closePeerConnection = useCallback((peerId: string) => {
    const peerConnection = peerConnectionsRef.current.get(peerId);

    if (peerConnection) {
      peerConnection.close();
      peerConnectionsRef.current.delete(peerId);

      remoteStreamsRef.current.delete(peerId);
      setRemoteStreams(Array.from(remoteStreamsRef.current.values()));

      console.log(`[WebRTC] Peer connection closed for ${peerId}`);
    }
  }, []);

  /**
   * CLOSE ALL PEER CONNECTIONS
   */
  const closeAllPeerConnections = useCallback(() => {
    peerConnectionsRef.current.forEach((pc, peerId) => {
      pc.close();
    });
    peerConnectionsRef.current.clear();
    remoteStreamsRef.current.clear();
    setRemoteStreams([]);
    console.log('[WebRTC] All peer connections closed');
  }, []);

  // ============================================================
  // OFFER/ANSWER EXCHANGE
  // ============================================================

  /**
   * CREATE OFFER
   */
  const createOffer = useCallback(
    async (peerId: string) => {
      try {
        const peerConnection = createPeerConnection(peerId);
        const offer = await peerConnection.createOffer({
          offerToReceiveAudio: true,
          offerToReceiveVideo: true
        });

        await peerConnection.setLocalDescription(offer);

        if (socketRef.current) {
          socketRef.current.emit('send-offer', {
            toUserId: peerId,
            offer
          });
        }

        console.log(`[WebRTC] Offer sent to ${peerId}`);

      } catch (error) {
        console.error(`[WebRTC] Failed to create offer for ${peerId}:`, error);
        throw error;
      }
    },
    [createPeerConnection]
  );

  /**
   * HANDLE OFFER
   */
  const handleOffer = useCallback(
    async (peerId: string, offer: RTCSessionDescriptionInit) => {
      try {
        const peerConnection = createPeerConnection(peerId);

        if (peerConnection.signalingState === 'stable') {
          await peerConnection.setRemoteDescription(new RTCSessionDescription(offer));

          const answer = await peerConnection.createAnswer({
            offerToReceiveAudio: true,
            offerToReceiveVideo: true
          });

          await peerConnection.setLocalDescription(answer);

          if (socketRef.current) {
            socketRef.current.emit('send-answer', {
              toUserId: peerId,
              answer
            });
          }

          console.log(`[WebRTC] Answer sent to ${peerId}`);
        }

      } catch (error) {
        console.error(`[WebRTC] Failed to handle offer from ${peerId}:`, error);
        throw error;
      }
    },
    [createPeerConnection]
  );

  /**
   * HANDLE ANSWER
   */
  const handleAnswer = useCallback(
    async (peerId: string, answer: RTCSessionDescriptionInit) => {
      try {
        const peerConnection = peerConnectionsRef.current.get(peerId);

        if (peerConnection) {
          if (peerConnection.signalingState === 'have-local-offer') {
            await peerConnection.setRemoteDescription(new RTCSessionDescription(answer));
            console.log(`[WebRTC] Answer received from ${peerId}`);
          }
        }

      } catch (error) {
        console.error(`[WebRTC] Failed to handle answer from ${peerId}:`, error);
        throw error;
      }
    },
    []
  );

  /**
   * HANDLE ICE CANDIDATE
   */
  const handleIceCandidate = useCallback(
    async (peerId: string, candidate: RTCIceCandidateInit) => {
      try {
        const peerConnection = peerConnectionsRef.current.get(peerId);

        if (peerConnection && candidate) {
          await peerConnection.addIceCandidate(new RTCIceCandidate(candidate));
        }

      } catch (error) {
        console.error(`[WebRTC] Failed to add ICE candidate from ${peerId}:`, error);
      }
    },
    []
  );

  // ============================================================
  // INITIALIZATION & CLEANUP
  // ============================================================

  /**
   * INITIALIZE WEBRTC
   */
  const initWebRTC = useCallback(
    async (socket: any, userId: string) => {
      try {
        socketRef.current = socket;
        userIdRef.current = userId;

        // Get local media
        await getUserMedia();

        // Register socket listeners
        socket.off('receive-offer');
        socket.off('receive-answer');
        socket.off('receive-ice-candidate');

        socket.on('receive-offer', (data: any) => {
          console.log('[WebRTC] Offer received from:', data.fromUserId);
          handleOffer(data.fromUserId, data.offer);
        });

        socket.on('receive-answer', (data: any) => {
          console.log('[WebRTC] Answer received from:', data.fromUserId);
          handleAnswer(data.fromUserId, data.answer);
        });

        socket.on('receive-ice-candidate', (data: any) => {
          handleIceCandidate(data.fromUserId, data.candidate);
        });

        console.log('[WebRTC] WebRTC initialized for user:', userId);

      } catch (error) {
        console.error('[WebRTC] Initialization failed:', error);
        throw error;
      }
    },
    [getUserMedia, handleOffer, handleAnswer, handleIceCandidate]
  );

  /**
   * CLEANUP
   */
  const cleanup = useCallback(() => {
    stopLocalMedia();
    closeAllPeerConnections();

    if (socketRef.current) {
      socketRef.current.off('receive-offer');
      socketRef.current.off('receive-answer');
      socketRef.current.off('receive-ice-candidate');
    }

    console.log('[WebRTC] Cleanup complete');
  }, [stopLocalMedia, closeAllPeerConnections]);

  return {
    // State
    localStream,
    remoteStreams,
    isAudioEnabled,
    isVideoEnabled,
    isScreenSharing,

    // Media control
    toggleAudio,
    toggleVideo,

    // Screen sharing
    startScreenShare,
    stopScreenShare,

    // Peer management
    createOffer,
    handleOffer,
    handleAnswer,
    handleIceCandidate,
    closePeerConnection,
    closeAllPeerConnections,

    // Lifecycle
    initWebRTC,
    getUserMedia,
    stopLocalMedia,
    cleanup
  };
};
