/**
 * GROUP VIDEO CALL MAIN COMPONENT
 * ==============================
 * Orchestrates the group video call interface
 * Manages: room joining, WebRTC initialization, participant rendering, controls
 */

import React, { useEffect, useState, useCallback } from 'react';
import { useVideoCall } from '../contexts/GroupVideoCallContext';
import { useWebRTC } from '../hooks/useWebRTC';
import VideoGrid from './VideoGrid';
import CallControls from './CallControls';
import ParticipantsList from './ParticipantsList';

interface GroupVideoCallProps {
  roomId: string;
  displayName: string;
  socket: any;
  userId: string;
  onLeaveCall?: () => void;
}

const GroupVideoCall: React.FC<GroupVideoCallProps> = ({
  roomId,
  displayName,
  socket,
  userId,
  onLeaveCall
}) => {
  const videoCall = useVideoCall();
  const webrtc = useWebRTC();
  
  const [isInitializing, setIsInitializing] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showParticipantsList, setShowParticipantsList] = useState(false);

  // Initialize WebRTC when room is active
  useEffect(() => {
    if (!videoCall.activeRoom || !socket) return;

    const init = async () => {
      try {
        setIsInitializing(true);
        setError(null);

        // Initialize WebRTC with socket
        await webrtc.initWebRTC(socket, userId);

        console.log('[GroupVideoCall] WebRTC initialized', { roomId, userId });
        setIsInitializing(false);

      } catch (err) {
        console.error('[GroupVideoCall] Initialization error:', err);
        setError(err instanceof Error ? err.message : 'Failed to initialize WebRTC');
        setIsInitializing(false);
      }
    };

    init();

    return () => {
      webrtc.cleanup();
    };
  }, [videoCall.activeRoom, socket, userId, webrtc, roomId]);

  // Create offers to all other participants when new participant joins
  useEffect(() => {
    if (!videoCall.activeRoom || !webrtc.localStream) return;

    const createOffersToOthers = async () => {
      const participants = videoCall.activeRoom?.participants || [];
      for (const participant of participants) {
        if (participant.userId !== userId) {
          try {
            await webrtc.createOffer(participant.userId);
          } catch (err) {
            console.warn(`Failed to create offer to ${participant.userId}:`, err);
          }
        }
      }
    };

    // Small delay to ensure peer connections are ready
    const timer = setTimeout(createOffersToOthers, 500);
    return () => clearTimeout(timer);

  }, [videoCall.activeRoom?.participants?.length, userId, webrtc.localStream, webrtc.createOffer]);

  // Handle leave room
  const handleLeaveCall = useCallback(async () => {
    try {
      webrtc.cleanup();
      await videoCall.leaveRoom();
      onLeaveCall?.();
    } catch (err) {
      console.error('Error leaving call:', err);
    }
  }, [webrtc, videoCall, onLeaveCall]);

  // Handle audio toggle
  const handleToggleAudio = useCallback(async () => {
    try {
      const newState = !webrtc.isAudioEnabled;
      webrtc.toggleAudio(newState);
      await videoCall.toggleAudio(newState);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to toggle audio');
    }
  }, [webrtc, videoCall]);

  // Handle video toggle
  const handleToggleVideo = useCallback(async () => {
    try {
      const newState = !webrtc.isVideoEnabled;
      webrtc.toggleVideo(newState);
      await videoCall.toggleVideo(newState);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to toggle video');
    }
  }, [webrtc, videoCall]);

  // Handle screen share start
  const handleStartScreenShare = useCallback(async () => {
    try {
      await webrtc.startScreenShare();
      await videoCall.startScreenShare();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to start screen share');
    }
  }, [webrtc, videoCall]);

  // Handle screen share stop
  const handleStopScreenShare = useCallback(async () => {
    try {
      await webrtc.stopScreenShare();
      await videoCall.stopScreenShare();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to stop screen share');
    }
  }, [webrtc, videoCall]);

  if (isInitializing) {
    return (
      <div className="flex items-center justify-center w-full h-screen bg-gray-900">
        <div className="text-center">
          <div className="spinner mb-4" />
          <p className="text-white text-lg">Initializing video call...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full h-screen bg-gray-900 flex flex-col">
      {/* Error notification */}
      {error && (
        <div className="bg-red-500 text-white px-4 py-2 rounded-md mx-4 mt-4">
          {error}
          <button
            onClick={() => setError(null)}
            className="ml-auto font-bold"
          >
            ✕
          </button>
        </div>
      )}

      {/* Main video grid */}
      <div className="flex-1 overflow-hidden">
        <VideoGrid
          localStream={webrtc.localStream}
          remoteStreams={webrtc.remoteStreams}
          displayName={displayName}
          isScreenSharing={webrtc.isScreenSharing}
          screenSharingUserId={videoCall.screenSharingUserId}
        />
      </div>

      {/* Participants list (toggle) */}
      {showParticipantsList && (
        <ParticipantsList
          participants={videoCall.activeRoom?.participants || []}
          onClose={() => setShowParticipantsList(false)}
        />
      )}

      {/* Controls */}
      <CallControls
        isAudioEnabled={webrtc.isAudioEnabled}
        isVideoEnabled={webrtc.isVideoEnabled}
        isScreenSharing={webrtc.isScreenSharing}
        participantCount={videoCall.activeRoom?.participants.length || 1}
        onToggleAudio={handleToggleAudio}
        onToggleVideo={handleToggleVideo}
        onToggleScreenShare={
          webrtc.isScreenSharing
            ? handleStopScreenShare
            : handleStartScreenShare
        }
        onToggleParticipantsList={() => setShowParticipantsList(!showParticipantsList)}
        onLeaveCall={handleLeaveCall}
      />
    </div>
  );
};

export default GroupVideoCall;
