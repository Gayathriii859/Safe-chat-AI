/**
 * VIDEO TILE COMPONENT
 * ====================
 * Displays a single video stream with participant info
 * Features: Video display, display name, audio/video indicators, badges
 */

import React, { useEffect, useRef, useState } from 'react';

interface VideoTileProps {
  stream: MediaStream | null;
  displayName: string;
  userId?: string;
  isLocal?: boolean;
  isMuted?: boolean;
  isScreenShare?: boolean;
}

const VideoTile: React.FC<VideoTileProps> = ({
  stream,
  displayName,
  userId,
  isLocal = false,
  isMuted = true,
  isScreenShare = false
}) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [hasVideo, setHasVideo] = useState(false);
  const [hasAudio, setHasAudio] = useState(false);

  useEffect(() => {
    const videoElement = videoRef.current;
    if (!videoElement || !stream) return;

    videoElement.srcObject = stream;

    // Check for tracks
    setHasVideo(stream.getVideoTracks().length > 0);
    setHasAudio(stream.getAudioTracks().length > 0);

    // Monitor track changes
    const handleTrackAdded = (event: Event) => {
      const trackEvent = event as RTCTrackEvent;
      if (trackEvent.track.kind === 'video') {
        setHasVideo(true);
      } else if (trackEvent.track.kind === 'audio') {
        setHasAudio(true);
      }
    };

    const handleTrackRemoved = (event: Event) => {
      const trackEvent = event as RTCTrackEvent;
      if (trackEvent.track.kind === 'video') {
        setHasVideo(stream.getVideoTracks().length > 0);
      } else if (trackEvent.track.kind === 'audio') {
        setHasAudio(stream.getAudioTracks().length > 0);
      }
    };

    stream.addEventListener('addtrack', handleTrackAdded);
    stream.addEventListener('removetrack', handleTrackRemoved);

    return () => {
      stream.removeEventListener('addtrack', handleTrackAdded);
      stream.removeEventListener('removetrack', handleTrackRemoved);
    };
  }, [stream]);

  return (
    <div className="relative w-full h-full bg-gradient-to-b from-gray-900 to-black rounded-lg overflow-hidden shadow-lg hover:shadow-xl transition-shadow">
      {/* Video Element */}
      {hasVideo ? (
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted={isMuted || isLocal}
          className="w-full h-full object-cover"
        />
      ) : (
        <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-gray-700 to-gray-900">
          {/* Avatar placeholder */}
          <div className="text-center">
            <div className="w-16 h-16 mx-auto mb-2 bg-gradient-to-br from-blue-400 to-purple-500 rounded-full flex items-center justify-center text-2xl font-bold text-white">
              {displayName.charAt(0).toUpperCase()}
            </div>
            <p className="text-gray-300 text-sm">{displayName}</p>
            <p className="text-gray-500 text-xs mt-1">Camera off</p>
          </div>
        </div>
      )}

      {/* Display Name */}
      <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black to-transparent p-2">
        <p className="text-white text-sm font-semibold truncate">
          {displayName}
          {isLocal && <span className="ml-1 text-xs text-blue-300">(You)</span>}
        </p>
      </div>

      {/* Status Badge */}
      <div className="absolute top-2 right-2 flex gap-1">
        {/* Audio indicator */}
        {hasAudio ? (
          <div title="Audio enabled" className="bg-green-500 rounded-full p-1.5">
            <svg className="w-3 h-3 text-white" fill="currentColor" viewBox="0 0 20 20">
              <path d="M10 3a2 2 0 00-2 2v6a2 2 0 104 0V5a2 2 0 00-2-2z" />
            </svg>
          </div>
        ) : (
          <div title="Audio muted" className="bg-red-500 rounded-full p-1.5">
            <svg className="w-3 h-3 text-white" fill="currentColor" viewBox="0 0 20 20">
              <path fillRule="evenodd" d="M10 3a2 2 0 00-2 2v6a2 2 0 104 0V5a2 2 0 00-2-2zm0 14a7 7 0 110-14 7 7 0 010 14z" clipRule="evenodd" />
            </svg>
          </div>
        )}

        {/* Screen share badge */}
        {isScreenShare && (
          <div title="Screen share" className="bg-blue-500 rounded-full p-1.5">
            <svg className="w-3 h-3 text-white" fill="currentColor" viewBox="0 0 20 20">
              <path d="M4 3a2 2 0 00-2 2v10a2 2 0 002 2h12a2 2 0 002-2V5a2 2 0 00-2-2H4zm12 12H4l4-8 3 6 2-4 3 6z" />
            </svg>
          </div>
        )}
      </div>

      {/* Connection status for local stream */}
      {isLocal && (
        <div className="absolute top-2 left-2 bg-green-500 text-white text-xs px-2 py-1 rounded-full">
          Connected
        </div>
      )}
    </div>
  );
};

export default VideoTile;
