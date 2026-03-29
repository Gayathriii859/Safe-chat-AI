/**
 * Active Call Screen
 * Shows local and remote video feeds during an active call
 */

import React, { useRef, useEffect, useState } from 'react';
import { useVideoCall } from '../contexts/VideoCallContext';
import { Phone, PhoneOff, Mic, MicOff, Video, VideoOff } from 'lucide-react';
import './ActiveCallScreen.css';

export const ActiveCallScreen: React.FC = () => {
  const { activeCall, endCall, toggleMute, toggleVideo, isMuted, isVideoEnabled } = useVideoCall();
  const localVideoRef = useRef<HTMLVideoElement>(null);
  const remoteVideoRef = useRef<HTMLVideoElement>(null);
  const [callDuration, setCallDuration] = useState(0);

  // Update call duration timer
  useEffect(() => {
    if (!activeCall) return;

    const interval = setInterval(() => {
      setCallDuration(prev => prev + 1);
    }, 1000);

    return () => clearInterval(interval);
  }, [activeCall]);

  // Stream local video
  useEffect(() => {
    if (activeCall?.localStream && localVideoRef.current) {
      localVideoRef.current.srcObject = activeCall.localStream;
    }
  }, [activeCall?.localStream]);

  // Stream remote video
  useEffect(() => {
    if (activeCall?.remoteStream && remoteVideoRef.current) {
      remoteVideoRef.current.srcObject = activeCall.remoteStream;
    }
  }, [activeCall?.remoteStream]);

  if (!activeCall) return null;

  const formatTime = (seconds: number) => {
    const hrs = Math.floor(seconds / 3600);
    const mins = Math.floor((seconds % 3600) / 60);
    const secs = seconds % 60;

    if (hrs > 0) {
      return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
    }
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  };

  return (
    <div className="active-call-screen">
      {/* Remote Video - Main */}
      <div className="video-container main-video-container">
        {activeCall.remoteStream ? (
          <>
            <video
              ref={remoteVideoRef}
              autoPlay
              playsInline
              className="video-element remote-video"
            />
            <div className="call-info-overlay">
              <div className="peer-name">
                {activeCall.peerUser?.username || activeCall.peerId}
              </div>
              <div className="call-duration">
                {formatTime(callDuration)}
              </div>
            </div>
          </>
        ) : (
          <div className="video-placeholder">
            <div className="placeholder-avatar">
              {(activeCall.peerUser?.username?.[0] || 'U').toUpperCase()}
            </div>
            <p className="placeholder-text">
              {activeCall.status === 'connecting' ? 'Connecting...' : 'Waiting for video...'}
            </p>
          </div>
        )}
      </div>

      {/* Local Video - Picture in Picture */}
      <div className="video-container pip-video-container">
        {isVideoEnabled ? (
          <video
            ref={localVideoRef}
            autoPlay
            playsInline
            muted
            className="video-element local-video"
          />
        ) : (
          <div className="video-disabled">
            <div className="disabled-avatar">
              {('U').toUpperCase()}
            </div>
            <span>Video Off</span>
          </div>
        )}

        {/* Mute Indicator */}
        {isMuted && (
          <div className="mute-indicator">
            <MicOff size={20} />
          </div>
        )}
      </div>

      {/* Control Bar */}
      <div className="call-controls">
        <button
          className={`control-button ${isMuted ? 'active' : ''}`}
          onClick={toggleMute}
          title={isMuted ? 'Unmute' : 'Mute'}
        >
          {isMuted ? <MicOff size={24} /> : <Mic size={24} />}
        </button>

        <button
          className={`control-button ${!isVideoEnabled ? 'active' : ''}`}
          onClick={toggleVideo}
          title={isVideoEnabled ? 'Stop Video' : 'Start Video'}
        >
          {isVideoEnabled ? <Video size={24} /> : <VideoOff size={24} />}
        </button>

        <button
          className="control-button end-call-button"
          onClick={() => endCall()}
          title="End call"
        >
          <PhoneOff size={24} />
        </button>
      </div>

      {/* Call Status */}
      {activeCall.status !== 'connected' && (
        <div className="call-status">
          <div className="status-spinner"></div>
          <span>
            {activeCall.status === 'ringing' && 'Calling...'}
            {activeCall.status === 'connecting' && 'Connecting...'}
          </span>
        </div>
      )}
    </div>
  );
};

export default ActiveCallScreen;
