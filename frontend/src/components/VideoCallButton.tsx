/**
 * VideoCallButton Component
 * Displays in chat header to initiate a video call
 */

import React, { useState } from 'react';
import { Video, Loader2, AlertCircle } from 'lucide-react';
import { useVideoCall } from '../contexts/VideoCallContext';
import { Button } from './ui/button';

interface VideoCallButtonProps {
  peerId: string;
  peerUsername?: string;
  conversationId: string;
  disabled?: boolean;
}

export const VideoCallButton: React.FC<VideoCallButtonProps> = ({
  peerId,
  peerUsername = 'User',
  conversationId,
  disabled = false,
}) => {
  const { initiateCall, activeCall, incomingCall, callError } = useVideoCall();
  const [isLoading, setIsLoading] = useState(false);
  const [showError, setShowError] = useState<string | null>(null);

  const isInCall = activeCall !== null || incomingCall !== null;
  const isThisConversation = activeCall?.conversationId === conversationId;

  const handleStartCall = async () => {
    if (!peerId) {
      setShowError('Please select a user to call');
      setTimeout(() => setShowError(null), 4000);
      return;
    }

    try {
      setIsLoading(true);
      setShowError(null);
      await initiateCall(peerId, conversationId, peerUsername);
    } catch (err) {
      const error = (err as Error).message || 'Failed to initiate call';
      setShowError(error);
      console.error('[VideoCall] Initiate Call Error:', error);
      setTimeout(() => setShowError(null), 5000);
    } finally {
      setIsLoading(false);
    }
  };

  const getButtonTooltip = () => {
    if (disabled) return 'Video call not available';
    if (isLoading) return 'Calling...';
    if (isInCall && !isThisConversation) return 'You are already in a call';
    if (isInCall && isThisConversation) return 'You are in a call';
    return 'Start a video call';
  };

  const isDisabled = disabled || isLoading || (isInCall && !isThisConversation);

  return (
    <div className="relative inline-block">
      <Button
        onClick={handleStartCall}
        disabled={isDisabled}
        className={`gap-2 transition-all ${
          isDisabled
            ? 'bg-gray-400 cursor-not-allowed'
            : 'bg-green-600 hover:bg-green-700 active:bg-green-800'
        } text-white font-semibold shadow-md hover:shadow-lg`}
        title={getButtonTooltip()}
      >
        {isLoading ? (
          <>
            <Loader2 className="w-4 h-4 animate-spin" />
            <span className="hidden sm:inline">Calling...</span>
          </>
        ) : isInCall ? (
          <>
            <Video className="w-4 h-4" />
            <span className="hidden sm:inline">In Call</span>
          </>
        ) : (
          <>
            <Video className="w-4 h-4" />
            <span className="hidden sm:inline">Video Call</span>
          </>
        )}
      </Button>

      {/* Error message with icon */}
      {showError && (
        <div className="absolute top-full mt-2 right-0 w-max bg-red-50 border-2 border-red-400 text-red-700 px-4 py-3 rounded-lg text-sm shadow-lg z-50 flex items-center gap-2 animate-in slide-in-from-top-2">
          <AlertCircle className="w-4 h-4 flex-shrink-0" />
          <span>{showError}</span>
        </div>
      )}

      {/* Loading indicator */}
      {isLoading && (
        <div className="absolute -bottom-1 left-0 right-0 h-1 bg-gradient-to-r from-green-400 to-blue-500 rounded-full animate-pulse" />
      )}
    </div>
  );
};
