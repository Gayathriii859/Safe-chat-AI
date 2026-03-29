/**
 * WEBRTC UTILITIES
 * ================
 * Helper functions for WebRTC operations: constraints, codec, quality settings
 */

/**
 * MEDIA CONSTRAINTS
 */
export const MediaConstraints = {
  // High quality (for good bandwidth)
  highQuality: {
    video: {
      width: { ideal: 1920 },
      height: { ideal: 1080 },
      frameRate: { ideal: 30 },
      facingMode: 'user'
    },
    audio: {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
      sampleRate: { ideal: 48000 },
      sampleSize: { ideal: 16 }
    }
  },

  // Medium quality (balanced for most connections)
  mediumQuality: {
    video: {
      width: { ideal: 1280 },
      height: { ideal: 720 },
      frameRate: { ideal: 24 },
      facingMode: 'user'
    },
    audio: {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true
    }
  },

  // Low quality (for poor bandwidth)
  lowQuality: {
    video: {
      width: { ideal: 640 },
      height: { ideal: 480 },
      frameRate: { ideal: 15 },
      facingMode: 'user'
    },
    audio: {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true
    }
  },

  // Screen share constraints
  screenShare: {
    video: {
      cursor: 'always',
      displaySurface: 'monitor'
    },
    audio: false
  }
};

/**
 * ICE SERVERS (STUN/TURN)
 */
export const ICEServers = {
  // Free Google STUN servers (public)
  google: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
    { urls: 'stun:stun3.l.google.com:19302' },
    { urls: 'stun:stun4.l.google.com:19302' }
  ],

  // Other free STUN servers
  openRelay: [
    { urls: 'stun:stun.openrelay.dev' },
    { urls: 'stun:stun.stunprotocol.org:3478' }
  ],

  // Combine multiple STUN providers for reliability
  combined: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun.openrelay.dev' },
    { urls: 'stun:stun.stunprotocol.org:3478' }
  ]
};

/**
 * RTC CONFIGURATION
 */
export const getRTCConfiguration = (quality: 'high' | 'medium' | 'low' = 'medium') => {
  return {
    iceServers: ICEServers.combined,
    // Codec preferences for better compatibility
    bundlePolicy: 'max-bundle' as const,
    rtcpMuxPolicy: 'require' as const
  };
};

/**
 * GET MEDIA QUALITY CONSTRAINTS
 */
export const getMediaConstraints = (quality: 'high' | 'medium' | 'low' = 'medium') => {
  return MediaConstraints[`${quality}Quality` as keyof typeof MediaConstraints];
};

/**
 * CHECK BROWSER COMPATIBILITY
 */
export const checkWebRTCSupport = (): {
  supported: boolean;
  missing: string[];
} => {
  const missing: string[] = [];

  if (!navigator.mediaDevices?.getUserMedia) {
    missing.push('getUserMedia');
  }

  if (!window.RTCPeerConnection) {
    missing.push('RTCPeerConnection');
  }

  if (!navigator.mediaDevices?.getDisplayMedia) {
    missing.push('getDisplayMedia (screen sharing)');
  }

  return {
    supported: missing.length === 0,
    missing
  };
};

/**
 * GET DEVICE PERMISSIONS
 */
export const requestPermissions = async (
  audio: boolean = true,
  video: boolean = true
) => {
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio,
      video
    });

    // Stop the stream since we only wanted to check permissions
    stream.getTracks().forEach(track => track.stop());

    return { success: true, message: 'Permissions granted' };
  } catch (error) {
    const err = error as any;
    return {
      success: false,
      message: err.name === 'NotAllowedError'
        ? 'Permission denied by user'
        : err.name === 'NotFoundError'
        ? 'No media devices found'
        : err.message || 'Failed to request permissions'
    };
  }
};

/**
 * GET AVAILABLE DEVICES
 */
export const getAvailableDevices = async () => {
  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    return {
      videoInputs: devices.filter(d => d.kind === 'videoinput'),
      audioInputs: devices.filter(d => d.kind === 'audioinput'),
      audioOutputs: devices.filter(d => d.kind === 'audiooutput')
    };
  } catch (error) {
    console.error('Failed to enumerate devices:', error);
    return {
      videoInputs: [],
      audioInputs: [],
      audioOutputs: []
    };
  }
};

/**
 * GENERATE ROOM ID
 */
export const generateRoomId = (): string => {
  return `room-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
};

/**
 * FORMAT DURATION
 */
export const formatDuration = (seconds: number): string => {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;

  const parts = [];
  if (hours > 0) parts.push(`${hours}h`);
  if (minutes > 0) parts.push(`${minutes}m`);
  parts.push(`${secs}s`);

  return parts.join(' ');
};

/**
 * DETECT BANDWIDTH
 * Returns 'high', 'medium', or 'low' based on connection
 */
export const detectBandwidth = async (): Promise<'high' | 'medium' | 'low'> => {
  try {
    const connection = (navigator as any).connection || (navigator as any).mozConnection || (navigator as any).webkitConnection;
    
    if (!connection) {
      return 'medium'; // Default
    }

    const effectiveType = connection.effectiveType;

    if (effectiveType === '4g') return 'high';
    if (effectiveType === '3g') return 'medium';
    return 'low';

  } catch {
    return 'medium';
  }
};

/**
 * BITRATE CONTROLS
 */
export const BitrateControls = {
  high: {
    audio: { maxaveragebitrate: 128000 }, // 128 kbps
    video: { maxaveragebitrate: 2500000 } // 2.5 mbps
  },
  medium: {
    audio: { maxaveragebitrate: 96000 }, // 96 kbps
    video: { maxaveragebitrate: 1000000 } // 1 mbps
  },
  low: {
    audio: { maxaveragebitrate: 64000 }, // 64 kbps
    video: { maxaveragebitrate: 500000 } // 500 kbps
  }
};

/**
 * APPLY BITRATE CONTROL
 */
export const applyBitrateControl = (
  peerConnection: RTCPeerConnection,
  quality: 'high' | 'medium' | 'low' = 'medium'
) => {
  const bitrate = BitrateControls[quality];

  peerConnection.getSenders().forEach(sender => {
    if (sender.track?.kind === 'audio') {
      const params = sender.getParameters();
      if (!params.encodings) params.encodings = [{}];
      params.encodings.forEach(enc => {
        enc.maxBitrate = bitrate.audio.maxaveragebitrate;
      });
      sender.setParameters(params).catch(console.warn);
    } else if (sender.track?.kind === 'video') {
      const params = sender.getParameters();
      if (!params.encodings) params.encodings = [{}];
      params.encodings.forEach(enc => {
        enc.maxBitrate = bitrate.video.maxaveragebitrate;
      });
      sender.setParameters(params).catch(console.warn);
    }
  });
};

/**
 * GET STATS
 */
export const getWebRTCStats = async (peerConnection: RTCPeerConnection) => {
  const stats = await peerConnection.getStats();
  const result = {
    audio: { bytesSent: 0, bytesReceived: 0, packetsLost: 0 },
    video: { bytesSent: 0, bytesReceived: 0, packetsLost: 0 },
    connection: { currentRoundTripTime: 0, availableOutgoingBitrate: 0 }
  };

  stats.forEach(report => {
    if (report.type === 'inbound-rtp') {
      if (report.mediaType === 'audio') {
        result.audio.bytesReceived = report.bytesReceived;
        result.audio.packetsLost = report.packetsLost;
      } else if (report.mediaType === 'video') {
        result.video.bytesReceived = report.bytesReceived;
        result.video.packetsLost = report.packetsLost;
      }
    } else if (report.type === 'outbound-rtp') {
      if (report.mediaType === 'audio') {
        result.audio.bytesSent = report.bytesSent;
      } else if (report.mediaType === 'video') {
        result.video.bytesSent = report.bytesSent;
      }
    } else if (report.type === 'candidate-pair' && report.state === 'succeeded') {
      result.connection.currentRoundTripTime = report.currentRoundTripTime;
      result.connection.availableOutgoingBitrate = report.availableOutgoingBitrate;
    }
  });

  return result;
};
