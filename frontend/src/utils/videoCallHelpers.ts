/**
 * VIDEO CALL HELPERS
 * ==================
 * Common helper functions for video call management
 */

import { Participant } from '../contexts/GroupVideoCallContext';

/**
 * PARTICIPANT SORTING
 */
export const sortParticipants = (
  participants: Participant[],
  sortBy: 'name' | 'joined' | 'status' = 'joined'
): Participant[] => {
  const sorted = [...participants];

  switch (sortBy) {
    case 'name':
      return sorted.sort((a, b) => a.displayName.localeCompare(b.displayName));
    
    case 'status':
      const statusOrder = { connected: 0, connecting: 1, failed: 2, disconnected: 3 };
      return sorted.sort(
        (a, b) =>
          (statusOrder[a.connectionStatus as keyof typeof statusOrder] ?? 4) -
          (statusOrder[b.connectionStatus as keyof typeof statusOrder] ?? 4)
      );
    
    case 'joined':
    default:
      return sorted.sort((a, b) => (a.joinedAt || 0) - (b.joinedAt || 0));
  }
};

/**
 * FILTER PARTICIPANTS
 */
export const filterParticipants = (
  participants: Participant[],
  filters: {
    hasVideo?: boolean;
    hasAudio?: boolean;
    isScreenSharing?: boolean;
    connectionStatus?: Participant['connectionStatus'];
  }
): Participant[] => {
  return participants.filter(p => {
    if (filters.hasVideo !== undefined && p.videoEnabled !== filters.hasVideo) return false;
    if (filters.hasAudio !== undefined && p.audioEnabled !== filters.hasAudio) return false;
    if (filters.isScreenSharing !== undefined && p.isScreenSharing !== filters.isScreenSharing) {
      return false;
    }
    if (filters.connectionStatus && p.connectionStatus !== filters.connectionStatus) return false;
    return true;
  });
};

/**
 * GET PARTICIPANT STATUS COLOR
 */
export const getParticipantStatusColor = (
  status: Participant['connectionStatus']
): string => {
  switch (status) {
    case 'connected':
      return 'text-green-500';
    case 'connecting':
      return 'text-yellow-500';
    case 'failed':
      return 'text-red-500';
    case 'disconnected':
      return 'text-gray-500';
    default:
      return 'text-gray-400';
  }
};

/**
 * GET PARTICIPANT STATUS ICON
 */
export const getParticipantStatusIcon = (status: Participant['connectionStatus']): string => {
  switch (status) {
    case 'connected':
      return '●';
    case 'connecting':
      return '◐';
    case 'failed':
      return '✕';
    case 'disconnected':
      return '○';
    default:
      return '?';
  }
};

/**
 * VALIDATE ROOM ID
 */
export const validateRoomId = (roomId: string): boolean => {
  // Basic validation: non-empty string, reasonable length
  return typeof roomId === 'string' && roomId.length > 0 && roomId.length <= 255;
};

/**
 * VALIDATE DISPLAY NAME
 */
export const validateDisplayName = (name: string): { valid: boolean; error?: string } => {
  if (!name || typeof name !== 'string') {
    return { valid: false, error: 'Display name is required' };
  }

  if (name.length < 1) {
    return { valid: false, error: 'Display name cannot be empty' };
  }

  if (name.length > 50) {
    return { valid: false, error: 'Display name cannot exceed 50 characters' };
  }

  if (!/^[a-zA-Z0-9\s\-_@.]+$/.test(name)) {
    return { valid: false, error: 'Display name contains invalid characters' };
  }

  return { valid: true };
};

/**
 * PARSE ROOM ID FROM URL
 */
export const parseRoomIdFromUrl = (): string | null => {
  const urlParams = new URLSearchParams(window.location.search);
  return urlParams.get('roomId');
};

/**
 * CREATE ROOM SHARE LINK
 */
export const createRoomShareLink = (roomId: string, baseUrl: string = window.location.origin): string => {
  return `${baseUrl}?roomId=${encodeURIComponent(roomId)}`;
};

/**
 * COPY TO CLIPBOARD
 */
export const copyToClipboard = async (text: string): Promise<boolean> => {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    } else {
      // Fallback for older browsers
      const textarea = document.createElement('textarea');
      textarea.value = text;
      document.body.appendChild(textarea);
      textarea.select();
      const success = document.execCommand('copy');
      document.body.removeChild(textarea);
      return success;
    }
  } catch (error) {
    console.error('Failed to copy:', error);
    return false;
  }
};

/**
 * FORMAT DISPLAY NAME WITH PREFIX
 */
export const formatDisplayName = (name: string, suffix?: string): string => {
  return suffix ? `${name} (${suffix})` : name;
};

/**
 * GET INITIAL FOR AVATAR
 */
export const getAvatarInitial = (displayName: string): string => {
  return (displayName && displayName.charAt(0).toUpperCase()) || 'A';
};

/**
 * GENERATE AVATAR COLOR
 */
export const generateAvatarColor = (userId: string): string => {
  const colors = [
    'bg-red-500',
    'bg-orange-500',
    'bg-yellow-500',
    'bg-green-500',
    'bg-blue-500',
    'bg-indigo-500',
    'bg-purple-500',
    'bg-pink-500'
  ];

  // Use userId to consistently generate the same color
  let hash = 0;
  for (let i = 0; i < userId.length; i++) {
    hash = userId.charCodeAt(i) + ((hash << 5) - hash);
  }

  return colors[Math.abs(hash) % colors.length];
};

/**
 * FORMAT CONNECTION QUALITY
 */
export const formatConnectionQuality = (stats: {
  connection: { currentRoundTripTime: number; availableOutgoingBitrate: number };
}): { quality: 'excellent' | 'good' | 'fair' | 'poor'; label: string } => {
  const rtt = stats.connection.currentRoundTripTime * 1000; // Convert to ms
  const bitrate = stats.connection.availableOutgoingBitrate;

  // Evaluate based on RTT and bitrate
  if (rtt < 100 && bitrate > 1000000) {
    return { quality: 'excellent', label: 'Excellent' };
  } else if (rtt < 200 && bitrate > 500000) {
    return { quality: 'good', label: 'Good' };
  } else if (rtt < 400 && bitrate > 250000) {
    return { quality: 'fair', label: 'Fair' };
  } else {
    return { quality: 'poor', label: 'Poor' };
  }
};

/**
 * SHOULD AUTO-ADJUST QUALITY
 */
export const shouldAutoAdjustQuality = (stats: {
  audio: { packetsLost: number };
  video: { packetsLost: number };
}): boolean => {
  const totalPacketsLost = stats.audio.packetsLost + stats.video.packetsLost;
  return totalPacketsLost > 10; // Threshold for packet loss
};

/**
 * GET QUALITY RECOMMENDATION
 */
export const getQualityRecommendation = (stats: {
  audio: { packetsLost: number };
  video: { packetsLost: number };
  connection: { currentRoundTripTime: number; availableOutgoingBitrate: number };
}): 'high' | 'medium' | 'low' => {
  const quality = formatConnectionQuality(stats);

  if (quality.quality === 'excellent') return 'high';
  if (quality.quality === 'good') return 'medium';
  return 'low';
};
