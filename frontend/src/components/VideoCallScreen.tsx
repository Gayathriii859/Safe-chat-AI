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

  return (
    <div className="fixed inset-0 bg-black/95 z-50 flex flex-col">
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
        <div className="absolute top-0 left-0 right-0 bg-gradient-to-b from-black/70 to-transparent p-4 flex justify-between items-start">
          <div className="text-white">
            <div className="flex items-center gap-3">
              <h2 className="text-xl font-bold">{peerUsername}</h2>
              <div className="flex items-center gap-1">
                {isConnected ? (
                  <span className="flex items-center gap-1 text-green-400 text-sm font-semibold">
                    <Wifi className="w-4 h-4" />
                    Connected
                  </span>
                ) : (
                  <span className="flex items-center gap-1 text-yellow-400 text-sm font-semibold">
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Connecting
                  </span>
                )}
              </div>
            </div>
            <p className="text-gray-300 text-lg font-mono mt-2">{durationDisplay}</p>
          </div>

          {/* Stats button */}
          <div className="flex gap-2">
            <Button
              onClick={() => setShowStats(!showStats)}
              variant="ghost"
              size="sm"
              className="text-white hover:bg-white/20 transition-all"
              title="Show connection details"
            >
              <Wifi className="w-4 h-4" />
            </Button>
            <Button
              onClick={copyConnectionStats}
              variant="ghost"
              size="sm"
              className="text-white hover:bg-white/20 transition-all"
              title="Copy connection stats"
            >
              {copiedStats ? (
                <Check className="w-4 h-4 text-green-400" />
              ) : (
                <Copy className="w-4 h-4" />
              )}
            </Button>
          </div>
        </div>

        {/* Stats overlay */}
        {showStats && (
          <div className="absolute top-20 right-4 bg-black/80 border border-white/20 rounded-lg p-4 text-white text-xs space-y-2 max-w-xs z-40 backdrop-blur-sm">
            <div className="font-semibold text-blue-400 mb-3">Connection Details</div>
            <div className="space-y-1">
              <div className="flex justify-between">
                <span className="text-gray-400">State:</span>
                <span className="text-green-400 font-mono">{connectionState}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-400">Duration:</span>
                <span className="text-white font-mono">{durationDisplay}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-400">Audio:</span>
                <span className={isAudioMuted ? 'text-red-400' : 'text-green-400'}>
                  {isAudioMuted ? 'Muted' : 'Active'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-400">Video:</span>
                <span className={isVideoEnabled ? 'text-green-400' : 'text-red-400'}>
                  {isVideoEnabled ? 'Enabled' : 'Disabled'}
                </span>
              </div>
              <div className="border-t border-white/10 mt-2 pt-2">
                <button
                  onClick={copyConnectionStats}
                  className="text-blue-400 hover:text-blue-300 text-xs flex items-center gap-1"
                >
                  <Copy className="w-3 h-3" />
                  Copy Details
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Local video (picture-in-picture) */}
      <div className="absolute bottom-24 right-4 w-32 sm:w-40 h-44 sm:h-56 bg-black border-4 border-white/30 rounded-2xl overflow-hidden shadow-2xl hover:border-white/50 transition-all">
        {localStream && localVideoRef.current ? (
          <>
            <video
              ref={localVideoRef}
              autoPlay
              playsInline
              muted
              className="w-full h-full object-cover"
            />
          </>
        ) : (
          <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-gray-700 to-gray-900">
            <p className="text-white text-xs text-center px-2">Starting Camera...</p>
          </div>
        )}

        {/* Video disabled indicator */}
        {!isVideoEnabled && (
          <div className="absolute inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center">
            <span className="text-white text-xs font-semibold flex items-center gap-2">
              <VideoOff className="w-4 h-4" />
              Camera Off
            </span>
          </div>
        )}

        {/* Mic muted indicator */}
        {isAudioMuted && (
          <div className="absolute top-2 right-2 bg-red-600 text-white rounded-full p-1">
            <MicOff className="w-3 h-3" />
          </div>
        )}
      </div>

      {/* Control bar with better styling */}
      <div className="bg-gradient-to-t from-black/80 via-black/60 to-transparent px-6 py-6 flex items-center justify-center gap-6">
        {/* Mute audio */}
        <Button
          onClick={() => onToggleAudio(!isAudioMuted)}
          className={`rounded-full p-4 transition-all transform hover:scale-110 ${
            isAudioMuted
              ? 'bg-red-600 hover:bg-red-700 shadow-lg shadow-red-600/50'
              : 'bg-gray-700 hover:bg-gray-600 shadow-lg'
          }`}
          title={isAudioMuted ? 'Unmute microphone' : 'Mute microphone'}
        >
          {isAudioMuted ? (
            <MicOff className="w-6 h-6 text-white" />
          ) : (
            <Mic className="w-6 h-6 text-white" />
          )}
        </Button>

        {/* Toggle video */}
        <Button
          onClick={() => onToggleVideo(!isVideoEnabled)}
          className={`rounded-full p-4 transition-all transform hover:scale-110 ${
            !isVideoEnabled
              ? 'bg-red-600 hover:bg-red-700 shadow-lg shadow-red-600/50'
              : 'bg-gray-700 hover:bg-gray-600 shadow-lg'
          }`}
          title={isVideoEnabled ? 'Turn off camera' : 'Turn on camera'}
        >
          {isVideoEnabled ? (
            <Video className="w-6 h-6 text-white" />
          ) : (
            <VideoOff className="w-6 h-6 text-white" />
          )}
        </Button>

        {/* End call - Prominent button */}
        <div className="flex items-center justify-center">
          <Button
            onClick={handleEndCall}
            disabled={isEndingCall}
            className="rounded-full p-4 bg-red-600 hover:bg-red-700 active:bg-red-800 disabled:bg-gray-600 text-white shadow-2xl shadow-red-600/50 transform hover:scale-110 transition-all font-semibold text-base flex items-center gap-2"
            title="End call"
          >
            {isEndingCall ? (
              <>
                <Loader2 className="w-6 h-6 animate-spin" />
                <span className="hidden sm:inline">Ending...</span>
              </>
            ) : (
              <>
                <PhoneOff className="w-6 h-6" />
                <span className="hidden sm:inline">End</span>
              </>
            )}
          </Button>
        </div>
      </div>

      {/* Keyboard shortcuts hint */}
      <div className="absolute bottom-20 left-4 text-xs text-gray-500 hidden lg:block">
        <p>💡 Tip: Press M to mute, V to toggle video</p>
      </div>
    </div>
  );
};
