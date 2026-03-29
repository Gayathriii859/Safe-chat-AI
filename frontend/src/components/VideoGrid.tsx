/**
 * VIDEO GRID COMPONENT
 * ====================
 * Displays local and remote video streams in a responsive grid layout
 * Features: Grid layout, screen sharing, participant labels, connection status
 */

import React, { useEffect, useRef } from 'react';
import VideoTile from './VideoTile';
import { RemoteStream } from '../hooks/useWebRTC';

interface VideoGridProps {
  localStream: MediaStream | null;
  remoteStreams: RemoteStream[];
  displayName: string;
  isScreenSharing: boolean;
  screenSharingUserId: string | null;
}

const VideoGrid: React.FC<VideoGridProps> = ({
  localStream,
  remoteStreams,
  displayName,
  isScreenSharing,
  screenSharingUserId
}) => {
  // Separate screen share and camera streams
  const screenShareStream = remoteStreams.find(s => s.isScreenShare);
  const cameraStreams = remoteStreams.filter(s => !s.isScreenShare);

  return (
    <div className="w-full h-full bg-gray-900 flex flex-col">
      {/* SCREEN SHARE VIEW (if active) */}
      {screenShareStream && (
        <div className="flex-1 flex items-center justify-center bg-black p-4">
          <VideoTile
            stream={screenShareStream.stream}
            displayName={`${screenShareStream.displayName} (Screen)`}
            isMuted={true}
            isScreenShare={true}
          />
        </div>
      )}

      {/* CAMERA GRID */}
      <div
        className={`${
          screenShareStream ? 'h-1/4' : 'flex-1'
        } bg-gray-800 overflow-y-auto`}
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2 p-2 h-full">
          {/* Local video */}
          <VideoTile
            stream={localStream}
            displayName={`${displayName} (You)`}
            isLocal={true}
            isMuted={true}
          />

          {/* Remote camera videos */}
          {cameraStreams.map((remoteStream) => (
            <VideoTile
              key={remoteStream.userId}
              stream={remoteStream.stream}
              displayName={remoteStream.displayName}
              userId={remoteStream.userId}
              isMuted={false}
            />
          ))}
        </div>
      </div>
    </div>
  );
};

export default VideoGrid;
