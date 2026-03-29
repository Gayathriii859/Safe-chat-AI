/**
 * CALL CONTROLS COMPONENT
 * =======================
 * Control panel for media management and call actions
 * Features: Audio/video toggle, screen share, participant list, leave call
 */

import React, { useState } from 'react';

interface CallControlsProps {
  isAudioEnabled: boolean;
  isVideoEnabled: boolean;
  isScreenSharing: boolean;
  participantCount: number;
  onToggleAudio: () => void;
  onToggleVideo: () => void;
  onToggleScreenShare: () => void;
  onToggleParticipantsList: () => void;
  onLeaveCall: () => void;
}

const CallControls: React.FC<CallControlsProps> = ({
  isAudioEnabled,
  isVideoEnabled,
  isScreenSharing,
  participantCount,
  onToggleAudio,
  onToggleVideo,
  onToggleScreenShare,
  onToggleParticipantsList,
  onLeaveCall
}) => {
  const [showTooltip, setShowTooltip] = useState<string | null>(null);

  const ControlButton: React.FC<{
    onClick: () => void;
    isActive?: boolean;
    isDanger?: boolean;
    title?: string;
    children: React.ReactNode;
    tooltip?: string;
  }> = ({
    onClick,
    isActive = true,
    isDanger = false,
    title,
    children,
    tooltip
  }) => (
    <div className="relative">
      <button
        onClick={onClick}
        title={title}
        onMouseEnter={() => tooltip && setShowTooltip(tooltip)}
        onMouseLeave={() => setShowTooltip(null)}
        className={`
          relative p-3 rounded-full transition-all duration-200
          ${
            isDanger
              ? 'bg-red-500 hover:bg-red-600 text-white'
              : isActive
              ? 'bg-blue-500 hover:bg-blue-600 text-white'
              : 'bg-gray-700 hover:bg-gray-600 text-white'
          }
          shadow-lg hover:shadow-xl
          transform hover:scale-105
          focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500
        `}
      >
        {children}
      </button>
      {tooltip && showTooltip === tooltip && (
        <div className="absolute bottom-full mb-2 left-1/2 transform -translate-x-1/2 bg-gray-900 text-white text-xs px-2 py-1 rounded whitespace-nowrap">
          {tooltip}
        </div>
      )}
    </div>
  );

  return (
    <div className="bg-gradient-to-t from-gray-900 to-gray-800 border-t border-gray-700 px-4 py-4">
      {/* Main controls container */}
      <div className="flex items-center justify-center gap-3 mb-3 flex-wrap">
        {/* Audio Toggle */}
        <ControlButton
          onClick={onToggleAudio}
          isActive={isAudioEnabled}
          title={isAudioEnabled ? 'Mute microphone' : 'Unmute microphone'}
          tooltip={isAudioEnabled ? 'Click to mute' : 'Click to unmute'}
        >
          {isAudioEnabled ? (
            <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 20 20">
              <path d="M10 3a2 2 0 00-2 2v6a2 2 0 104 0V5a2 2 0 00-2-2z" />
            </svg>
          ) : (
            <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 20 20">
              <path fillRule="evenodd" d="M10 3a2 2 0 00-2 2v6a2 2 0 104 0V5a2 2 0 00-2-2zm0 14a7 7 0 110-14 7 7 0 010 14z" clipRule="evenodd" />
            </svg>
          )}
        </ControlButton>

        {/* Video Toggle */}
        <ControlButton
          onClick={onToggleVideo}
          isActive={isVideoEnabled}
          title={isVideoEnabled ? 'Turn off camera' : 'Turn on camera'}
          tooltip={isVideoEnabled ? 'Click to turn off' : 'Click to turn on'}
        >
          {isVideoEnabled ? (
            <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 20 20">
              <path d="M4 3a2 2 0 00-2 2v10a2 2 0 002 2h12a2 2 0 002-2V5a2 2 0 00-2-2H4zm12 12H4l4-8 3 6 2-4 3 6z" />
            </svg>
          ) : (
            <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 20 20">
              <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z" clipRule="evenodd" />
            </svg>
          )}
        </ControlButton>

        {/* Screen Share Toggle */}
        <ControlButton
          onClick={onToggleScreenShare}
          isActive={isScreenSharing}
          title={isScreenSharing ? 'Stop sharing screen' : 'Share screen'}
          tooltip={isScreenSharing ? 'Click to stop' : 'Click to share'}
        >
          <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 20 20">
            <path d="M4 4a2 2 0 012-2h8a2 2 0 012 2v12a1 1 0 110 2h-3.5a1 1 0 01-1-1v-2a1 1 0 00-1-1H9.5a1 1 0 00-1 1v2a1 1 0 01-1 1H4a1 1 0 110-2V4z" />
          </svg>
        </ControlButton>

        {/* Participants List */}
        <ControlButton
          onClick={onToggleParticipantsList}
          title="Show participants"
          tooltip={`${participantCount} participants`}
        >
          <div className="flex items-center gap-1">
            <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 20 20">
              <path d="M13 6a3 3 0 11-6 0 3 3 0 016 0zM18 8a2 2 0 11-4 0 2 2 0 014 0zM14 15a4 4 0 00-8 0v2h8v-2zM16 11a1 1 0 100-2 1 1 0 000 2zM18 14a1 1 0 100-2 1 1 0 000 2z" />
            </svg>
            <span className="text-xs font-semibold">{participantCount}</span>
          </div>
        </ControlButton>

        {/* Leave Call - Separator */}
        <div className="h-6 border-l border-gray-600"></div>

        {/* Leave Call Button */}
        <ControlButton
          onClick={onLeaveCall}
          isDanger={true}
          title="Leave call"
          tooltip="End call"
        >
          <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 20 20">
            <path fillRule="evenodd" d="M3 10a1 1 0 011-1h12a1 1 0 110 2H4a1 1 0 01-1-1z" clipRule="evenodd" />
          </svg>
        </ControlButton>
      </div>

      {/* Status bar */}
      <div className="text-center text-gray-400 text-xs">
        {participantCount > 1 ? (
          <span>{participantCount} people in this call</span>
        ) : (
          <span>Waiting for others to join...</span>
        )}
      </div>
    </div>
  );
};

export default CallControls;
