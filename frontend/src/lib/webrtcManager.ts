/**
 * WebRTC Peer Connection Manager
 * Handles RTCPeerConnection setup and lifecycle
 */

import { errorHandler } from './errorHandler';

export class WebRTCPeerManager {
  peerConnection: RTCPeerConnection | null;
  localStream: MediaStream | null;
  remoteStream: MediaStream | null;
  iceCandidateBuffer: RTCIceCandidateInit[];
  isConnected: boolean;
  iceServers: RTCIceServer[];
  config: Record<string, any>;
  onRemoteStreamCallback: ((stream: MediaStream) => void) | null;
  onConnectionStateChangeCallback: ((state: RTCPeerConnectionState) => void) | null;
  onIceCandidateCallback: ((candidate: RTCIceCandidate) => void) | null;

  constructor(config: Record<string, any> = {}) {
    this.peerConnection = null;
    this.localStream = null;
    this.remoteStream = null;
    this.iceCandidateBuffer = [];
    this.isConnected = false;
    
    // STUN/TURN servers for NAT traversal
    this.iceServers = config.iceServers || [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' },
      { urls: 'stun:stun.stunprotocol.org:3478' },
    ];
    
    this.config = config;
    this.onRemoteStreamCallback = null;
    this.onConnectionStateChangeCallback = null;
    this.onIceCandidateCallback = null;
  }

  /**
   * Get user media (camera + microphone)
   */
  async getLocalStream(constraints = { video: true, audio: true }) {
    try {
      this.localStream = await navigator.mediaDevices.getUserMedia(constraints);
      errorHandler.info('Local media stream acquired', { 
        hasVideo: this.localStream.getVideoTracks().length > 0,
        hasAudio: this.localStream.getAudioTracks().length > 0
      });
      return this.localStream;
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      errorHandler.error('Failed to get local media stream', { error: errorMessage });
      throw error;
    }
  }

  /**
   * Stop local media tracks
   */
  stopLocalStream() {
    if (this.localStream) {
      this.localStream.getTracks().forEach((track: MediaStreamTrack) => {
        track.stop();
      });
      this.localStream = null;
    }
  }

  /**
   * Create RTCPeerConnection
   */
  createPeerConnection() {
    try {
      const peerConnectionConfig: RTCConfiguration = {
        iceServers: this.iceServers,
        bundlePolicy: 'max-bundle' as RTCBundlePolicy,
        rtcpMuxPolicy: 'require' as RTCRtcpMuxPolicy
      };

      this.peerConnection = new RTCPeerConnection(peerConnectionConfig);

      // Add local stream tracks to peer connection
      if (this.localStream) {
        this.localStream.getTracks().forEach((track: MediaStreamTrack) => {
          this.peerConnection!.addTrack(track, this.localStream!);
        });
      }

      // Handle remote stream
      this.peerConnection.ontrack = (event: RTCTrackEvent) => {
        errorHandler.info('Remote track received', { kind: event.track.kind });
        if (!this.remoteStream) {
          this.remoteStream = new MediaStream();
        }
        this.remoteStream.addTrack(event.track);
        if (this.onRemoteStreamCallback) {
          this.onRemoteStreamCallback(this.remoteStream);
        }
      };

      // Handle ICE candidates
      this.peerConnection.onicecandidate = (event: RTCPeerConnectionIceEvent) => {
        if (event.candidate) {
          if (this.onIceCandidateCallback) {
            this.onIceCandidateCallback(event.candidate);
          }
        } else {
          errorHandler.debug('ICE candidate gathering completed');
        }
      };

      // Handle connection state changes
      this.peerConnection.onconnectionstatechange = () => {
        const state = this.peerConnection!.connectionState;
        errorHandler.info('Peer connection state changed', { state });
        
        this.isConnected = state === 'connected';
        
        if (this.onConnectionStateChangeCallback) {
          this.onConnectionStateChangeCallback(state);
        }

        if (state === 'failed') {
          this.handleConnectionFailure();
        }
      };

      // Handle ICE connection state
      this.peerConnection.oniceconnectionstatechange = () => {
        const state = this.peerConnection!.iceConnectionState;
        errorHandler.debug('ICE connection state changed', { state });
      };

      errorHandler.info('Peer connection created successfully');
      return this.peerConnection;

    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      errorHandler.error('Failed to create peer connection', { error: errorMessage });
      throw error;
    }
  }

  /**
   * Create and send offer
   */
  async createOffer() {
    try {
      if (!this.peerConnection) {
        throw new Error('Peer connection not initialized');
      }

      const offer = await this.peerConnection.createOffer({
        offerToReceiveVideo: true,
        offerToReceiveAudio: true
      });

      await this.peerConnection.setLocalDescription(offer);
      errorHandler.info('Offer created and set as local description');
      return offer;

    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      errorHandler.error('Failed to create offer', { error: errorMessage });
      throw error;
    }
  }

  /**
   * Set remote offer and create answer
   */
  async setRemoteOfferAndCreateAnswer(offer: RTCSessionDescriptionInit) {
    try {
      if (!this.peerConnection) {
        throw new Error('Peer connection not initialized');
      }

      // Set remote description
      await this.peerConnection.setRemoteDescription(new RTCSessionDescription(offer));
      errorHandler.info('Remote offer set as remote description');

      // Create answer
      const answer = await this.peerConnection.createAnswer();
      await this.peerConnection.setLocalDescription(answer);
      errorHandler.info('Answer created and set as local description');

      return answer;

    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      errorHandler.error('Failed to set remote offer and create answer', { error: errorMessage });
      throw error;
    }
  }

  /**
   * Set remote answer
   */
  async setRemoteAnswer(answer: RTCSessionDescriptionInit) {
    try {
      if (!this.peerConnection) {
        throw new Error('Peer connection not initialized');
      }

      await this.peerConnection.setRemoteDescription(new RTCSessionDescription(answer));
      errorHandler.info('Remote answer set as remote description');

    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      errorHandler.error('Failed to set remote answer', { error: errorMessage });
      throw error;
    }
  }

  /**
   * Add ICE candidate
   */
  async addIceCandidate(candidate: RTCIceCandidateInit) {
    try {
      if (!this.peerConnection) {
        // Buffer candidate if peer connection not ready
        this.iceCandidateBuffer.push(candidate);
        return;
      }

      if (this.peerConnection.remoteDescription) {
        await this.peerConnection.addIceCandidate(new RTCIceCandidate(candidate));
      } else {
        // Buffer candidate until remote description is set
        this.iceCandidateBuffer.push(candidate);
      }

    } catch (error) {
      // Ignore duplicate candidates and other non-critical errors
      const errorMessage = error instanceof Error ? error.message : String(error);
      if (!errorMessage.includes('duplicate')) {
        errorHandler.warn('Error adding ICE candidate', { error: errorMessage });
      }
    }
  }

  /**
   * Process buffered ICE candidates
   */
  async addBufferedCandidates() {
    try {
      while (this.iceCandidateBuffer.length > 0) {
        const candidate = this.iceCandidateBuffer.shift();
        if (candidate && this.peerConnection) {
          await this.peerConnection.addIceCandidate(new RTCIceCandidate(candidate));
        }
      }
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      errorHandler.warn('Error adding buffered candidates', { error: errorMessage });
    }
  }

  /**
   * Handle connection failure
   */
  handleConnectionFailure() {
    errorHandler.warn('Peer connection failed - attempting restart');
    // Could implement ICE restart here if needed
  }

  /**
   * Close peer connection
   */
  closePeerConnection() {
    if (this.peerConnection) {
      this.peerConnection.close();
      this.peerConnection = null;
      this.isConnected = false;
      errorHandler.info('Peer connection closed');
    }
    this.stopLocalStream();
  }

  /**
   * Get connection stats
   */
  async getStats() {
    if (!this.peerConnection) return null;

    try {
      const stats = await this.peerConnection.getStats();
      const statsData: Record<string, any> = {};

      stats.forEach(report => {
        if (report.type === 'inbound-rtp') {
          statsData.inbound = {
            bytesReceived: (report as any).bytesReceived,
            packetsReceived: (report as any).packetsReceived,
            packetsLost: (report as any).packetsLost,
            jitter: (report as any).jitter ? ((report as any).jitter as number).toFixed(4) : 0
          };
        } else if (report.type === 'outbound-rtp') {
          statsData.outbound = {
            bytesSent: (report as any).bytesSent,
            packetsSent: (report as any).packetsSent,
            qualityLimitation: (report as any).qualityLimitation
          };
        }
      });

      return statsData;
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      errorHandler.error('Failed to get connection stats', { error: errorMessage });
      return null;
    }
  }

  /**
   * Register callbacks
   */
  onRemoteStream(callback: (stream: MediaStream) => void) {
    this.onRemoteStreamCallback = callback;
  }

  onConnectionStateChange(callback: (state: RTCPeerConnectionState) => void) {
    this.onConnectionStateChangeCallback = callback;
  }

  onIceCandidate(callback: (candidate: RTCIceCandidate) => void) {
    this.onIceCandidateCallback = callback;
  }
}

export default WebRTCPeerManager;
