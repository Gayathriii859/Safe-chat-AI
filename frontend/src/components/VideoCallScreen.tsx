/**
 * VideoCallScreen Component
 * Main video call UI with local and remote video streams
 */

import React, { useState, useEffect, useRef } from 'react';
import { Card } from './ui/card';
import { Button } from './ui/button';
import { Mic, MicOff, Video, VideoOff, Phone, PhoneOff, Copy, Check, Wifi, WifiOff, Loader2 } from 'lucide-react';

interface VideoCallScreenProps {
  localStream: MediaStream | null;
  remoteStream: MediaStream | null;
  peerUsername: string;
  connectionState: string;
  isAudioMuted: boolean;
  isVideoEnabled: boolean;
  callDuration: number;
  onToggleAudio: (mute: boolean) => void;
  onToggleVideo: (enable: boolean) => void;
  onEndCall: () => Promise<void>;
}

export const VideoCallScreen: React.FC<VideoCallScreenProps> = ({
  localStream,
  remoteStream,
  peerUsername,
  connectionState,
  isAudioMuted,
  isVideoEnabled,
  callDuration,
  onToggleAudio,
  onToggleVideo,
  onEndCall,
}) => {
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const [isEndingCall, setIsEndingCall] = useState(false);
  const [copiedStats, setCopiedStats] = useState(false);
  const [durationDisplay, setDurationDisplay] = useState('00:00');
  const [showStats, setShowStats] = useState(false);

  // Format call duration
  useEffect(() => {
    const minutes = Math.floor(callDuration / 60);
    const seconds = callDuration % 60;
    setDurationDisplay(`${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`);
  }, [callDuration]);

  // Set up local video stream
  useEffect(() => {
    if (localVideoRef.current && localStream) {
      localVideoRef.current.srcObject = localStream;
    }
  }, [localStream]);

  // Set up remote video stream
  useEffect(() => {
    if (remoteVideoRef.current && remoteStream) {
      remoteVideoRef.current.srcObject = remoteStream;
    }
  }, [remoteStream]);

  const handleEndCall = async () => {
    try {
      setIsEndingCall(true);
      await onEndCall();
    } catch (err) {
      console.error('Error ending call:', err);
      setIsEndingCall(false);
    }
  };

  const copyConnectionStats = async () => {
    const stats = {
      connectionState,
      duration: durationDisplay,
      peer: peerUsername,
      timestamp: new Date().toISOString(),
    };
    await navigator.clipboard.writeText(JSON.stringify(stats, null, 2));
    setCopiedStats(true);
    setTimeout(() => setCopiedStats(false), 2000);
  };

  const isConnected = connectionState === 'connected';
  const isConnecting = connectionState === 'connecting';

  // Handle keyboard shortcuts
  useEffect(() => {
    const handleKeyPress = (e: KeyboardEvent) => {
      if (!isConnected) return;
      
      switch(e.code) {
        case 'KeyM':
          e.preventDefault();
          onToggleAudio(!isAudioMuted);
          break;
        case 'KeyV':
          e.preventDefault();
          onToggleVideo(!isVideoEnabled);
          break;
        case 'Escape':
          e.preventDefault();
          handleEndCall();
          break;
      }
    };

    window.addEventListener('keydown', handleKeyPress);
    return () => window.removeEventListener('keydown', handleKeyPress);
  }, [isAudioMuted, isVideoEnabled, isConnected, onToggleAudio, onToggleVideo, handleEndCall]);

  return (
    <div className="fixed inset-0 bg-black/95 z-50 flex flex-col focus-visible:outline-none" role="dialog" aria-label="Video call interface">
      {/* Remote video (main) */}
      <div className="flex-1 relative bg-black overflow-hidden group">
        {remoteStream && remoteVideoRef.current && isVideoEnabled ? (
          <video
            ref={remoteVideoRef}
            autoPlay
            playsInline
            className="w-full h-full object-cover"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center flex-col gap-6 bg-gradient-to-br from-gray-900 via-blue-900 to-black">
            {isConnecting && (
              <>
                <Loader2 className="w-12 h-12 text-blue-400 animate-spin" />
                <p className="text-gray-300 animate-pulse">Connecting...</p>
              </>
            )}
            {isConnected && (
              <>
                <div className="w-32 h-32 bg-gradient-to-br from-blue-400 to-purple-600 rounded-full flex items-center justify-center shadow-2xl">
                  <span className="text-white text-6xl font-bold">
                    {peerUsername.charAt(0).toUpperCase()}
                  </span>
                </div>
                <p className="text-white text-2xl font-bold text-center">{peerUsername}</p>
                <p className="text-gray-400 text-sm">Camera is disabled</p>
              </>
            )}
          </div>
        )}

        {/* Connection status overlay - Top */}
        <div className="absolute top-0 left-0 right-0 bg-gradient-to-b from-black/70 to-transparent p-3 sm:p-4 flex justify-between items-start gap-2 sm:gap-4" role="status" aria-live="polite">
          <div className="text-white min-w-0 flex-1">
            <div className="flex items-center gap-2 sm:gap-3 flex-wrap">
              <h2 className="text-base sm:text-lg md:text-xl font-bold truncate max-w-xs" title={peerUsername}>
                {(peerUsername?.length || 0) > 20 ? (peerUsername?.substring(0, 17) || 'Peer') + '...' : peerUsername || 'Peer'}
              </h2>
              <div className="flex items-center gap-1 flex-shrink-0">
                {isConnected ? (
                  <span className="flex items-center gap-1 text-green-400 text-xs sm:text-sm font-semibold">
                    <Wifi className="w-3 h-3 sm:w-4 sm:h-4" aria-hidden="true" />
                    <span className="hidden sm:inline">Connected</span>
                    <span className="sm:hidden">OK</span>
                  </span>
                ) : (
                  <span className="flex items-center gap-1 text-yellow-400 text-xs sm:text-sm font-semibold">
                    <Loader2 className="w-3 h-3 sm:w-4 sm:h-4 animate-spin" aria-hidden="true" />
                    <span className="hidden sm:inline">Connecting</span>
                    <span className="sm:hidden">...</span>
                  </span>
                )}
              </div>
            </div>
            <p className="text-gray-300 text-xs sm:text-sm md:text-base font-mono mt-1 sm:mt-2" aria-label="Call duration">{durationDisplay}</p>
          </div>

          {/* Stats button */}
          <div className="flex gap-1 sm:gap-2 flex-shrink-0">
            <Button
              onClick={() => setShowStats(!showStats)}
              variant="ghost"
              size="sm"
              className="text-white hover:bg-white/20 transition-all p-2 sm:p-2 h-auto w-auto"
              title="Show connection details"
              aria-label="Toggle connection details"
              aria-pressed={showStats}
            >
              <Wifi className="w-4 h-4 sm:w-5 sm:h-5" aria-hidden="true" />
            </Button>
            <Button
              onClick={copyConnectionStats}
              variant="ghost"
              size="sm"
              className="text-white hover:bg-white/20 transition-all p-2 sm:p-2 h-auto w-auto"
              title="Copy connection stats"
              aria-label="Copy connection stats to clipboard"
            >
              {copiedStats ? (
                <Check className="w-4 h-4 sm:w-5 sm:h-5 text-green-400" aria-hidden="true" />
              ) : (
                <Copy className="w-4 h-4 sm:w-5 sm:h-5" aria-hidden="true" />
              )}
            </Button>
          </div>
        </div>

        {/* Stats overlay */}
        {showStats && (
          <div className="absolute top-16 sm:top-20 right-2 sm:right-4 bg-black/90 border border-white/20 rounded-lg p-3 sm:p-4 text-white text-xs sm:text-sm space-y-2 max-w-xs z-40 backdrop-blur-sm" role="region" aria-label="Connection details">
            <div className="font-semibold text-blue-400 mb-2 sm:mb-3">Connection Details</div>
            <div className="space-y-1">
              <div className="flex justify-between gap-2">
                <span className="text-gray-400 flex-shrink-0">State:</span>
                <span className="text-green-400 font-mono text-right break-words">{connectionState}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-gray-400 flex-shrink-0">Duration:</span>
                <span className="text-white font-mono text-right">{durationDisplay}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-gray-400 flex-shrink-0">Audio:</span>
                <span className={`text-right font-semibold ${ isAudioMuted ? 'text-red-400' : 'text-green-400'}`}>
                  {isAudioMuted ? 'Muted' : 'Active'}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-gray-400 flex-shrink-0">Video:</span>
                <span className={`text-right font-semibold ${isVideoEnabled ? 'text-green-400' : 'text-red-400'}`}>
                  {isVideoEnabled ? 'On' : 'Off'}
                </span>
              </div>
              <div className="border-t border-white/10 mt-2 sm:mt-3 pt-2">
                <button
                  onClick={copyConnectionStats}
                  className="text-blue-400 hover:text-blue-300 text-xs sm:text-sm flex items-center gap-1 transition-colors"
                  title="Copy connection details to clipboard"
                >
                  <Copy className="w-3 h-3" aria-hidden="true" />
                  Copy Details
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Local video (picture-in-picture) */}
      <div className="absolute bottom-20 sm:bottom-24 md:bottom-28 right-2 sm:right-4 w-20 h-28 sm:w-24 sm:h-36 md:w-32 md:h-44 bg-black border-2 sm:border-3 md:border-4 border-white/30 rounded-lg sm:rounded-xl md:rounded-2xl overflow-hidden shadow-lg sm:shadow-xl md:shadow-2xl hover:border-white/50 transition-all" title="Your video">
        {localStream && localVideoRef.current ? (
          <>
            <video
              ref={localVideoRef}
              autoPlay
              playsInline
              muted
              className="w-full h-full object-cover"
              aria-label="Your local video"
            />
          </>
        ) : (
          <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-gray-700 to-gray-900">
            <p className="text-white text-xs text-center px-1" aria-label="Starting camera">Starting...</p>
          </div>
        )}

        {/* Video disabled indicator */}
        {!isVideoEnabled && (
          <div className="absolute inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center" aria-hidden="true">
            <span className="text-white text-xs font-semibold flex items-center gap-1">
              <VideoOff className="w-3 h-3 sm:w-4 sm:h-4" />
              <span className="hidden sm:inline">Off</span>
            </span>
          </div>
        )}

        {/* Mic muted indicator */}
        {isAudioMuted && (
          <div className="absolute top-1 right-1 sm:top-2 sm:right-2 bg-red-600 text-white rounded-full p-0.5 sm:p-1" title="Microphone is muted" aria-label="Microphone is muted">
            <MicOff className="w-3 h-3" aria-hidden="true" />
          </div>
        )}
      </div>

      {/* Control bar with better styling */}
      <div className="bg-gradient-to-t from-black/80 via-black/60 to-transparent px-3 sm:px-6 py-4 sm:py-6 flex items-center justify-center gap-3 sm:gap-6 flex-wrap sm:flex-nowrap">
        {/* Mute audio */}
        <Button
          onClick={() => onToggleAudio(!isAudioMuted)}
          className={`rounded-full p-2.5 sm:p-3 md:p-4 transition-all transform hover:scale-110 active:scale-95 ${
            isAudioMuted
              ? 'bg-red-600 hover:bg-red-700 shadow-lg shadow-red-600/50'
              : 'bg-gray-700 hover:bg-gray-600 shadow-lg'
          }`.trim()}
          title={isAudioMuted ? 'Unmute microphone (M)' : 'Mute microphone (M)'}
          aria-label={isAudioMuted ? 'Unmute microphone' : 'Mute microphone'}
          aria-pressed={isAudioMuted}
        >
          {isAudioMuted ? (
            <MicOff className="w-5 h-5 sm:w-6 sm:h-6 text-white" aria-hidden="true" />
          ) : (
            <Mic className="w-5 h-5 sm:w-6 sm:h-6 text-white" aria-hidden="true" />
          )}
        </Button>

        {/* Toggle video */}
        <Button
          onClick={() => onToggleVideo(!isVideoEnabled)}
          className={`rounded-full p-2.5 sm:p-3 md:p-4 transition-all transform hover:scale-110 active:scale-95 ${
            !isVideoEnabled
              ? 'bg-red-600 hover:bg-red-700 shadow-lg shadow-red-600/50'
              : 'bg-gray-700 hover:bg-gray-600 shadow-lg'
          }`.trim()}
          title={isVideoEnabled ? 'Turn off camera (V)' : 'Turn on camera (V)'}
          aria-label={isVideoEnabled ? 'Turn off camera' : 'Turn on camera'}
          aria-pressed={isVideoEnabled}
        >
          {isVideoEnabled ? (
            <Video className="w-5 h-5 sm:w-6 sm:h-6 text-white" aria-hidden="true" />
          ) : (
            <VideoOff className="w-5 h-5 sm:w-6 sm:h-6 text-white" aria-hidden="true" />
          )}
        </Button>

        {/* End call - Prominent button */}
        <Button
          onClick={handleEndCall}
          disabled={isEndingCall}
          className="rounded-full p-2.5 sm:p-3 md:p-4 bg-red-600 hover:bg-red-700 active:bg-red-800 hover:active:scale-95 disabled:bg-gray-600 text-white shadow-lg sm:shadow-2xl shadow-red-600/50 transform hover:scale-110 transition-all font-semibold text-sm sm:text-base flex items-center gap-2 min-h-12 sm:min-h-14"
          title="End call (Esc)"
          aria-label="End call"
        >
          {isEndingCall ? (
            <>
              <Loader2 className="w-5 h-5 sm:w-6 sm:h-6 animate-spin" aria-hidden="true" />
              <span className="hidden sm:inline">Ending...</span>
            </>
          ) : (
            <>
              <PhoneOff className="w-5 h-5 sm:w-6 sm:h-6" aria-hidden="true" />
              <span className="hidden sm:inline">End</span>
            </>
          )}
        </Button>
      </div>

      {/* Keyboard shortcuts hint */}
      <div className="absolute bottom-2 sm:bottom-20 left-2 sm:left-4 text-xs text-gray-500 hidden lg:block pointer-events-none select-none">
        <p>💡 M: mute • V: video • Esc: end call</p>
      </div>
    </div>
  );
};
