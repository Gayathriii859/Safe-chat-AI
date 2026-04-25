/**
 * IncomingCallPopup Component
 * Displays incoming call notification with accept/reject options
 */

import React, { useEffect, useState } from 'react';
import { Card } from './ui/card';
import { Button } from './ui/button';
import { Phone, PhoneOff, Loader2 } from 'lucide-react';

interface IncomingCallPopupProps {
  callId: string;
  callerUsername: string;
  onAccept: () => Promise<void>;
  onReject: () => Promise<void>;
  autoRejectAfter?: number; // milliseconds
}

export const IncomingCallPopup: React.FC<IncomingCallPopupProps> = ({
  callId,
  callerUsername,
  onAccept,
  onReject,
  autoRejectAfter = 60000, // 60 seconds
}) => {
  const [isLoading, setIsLoading] = useState(false);
  const [timeLeft, setTimeLeft] = useState(Math.floor(autoRejectAfter / 1000));
  const [action, setAction] = useState<'accept' | 'reject' | null>(null);

  // Auto-reject timer
  useEffect(() => {
    const timer = setTimeout(() => {
      handleReject();
    }, autoRejectAfter);

    const countdownInterval = setInterval(() => {
      setTimeLeft((prev) => Math.max(0, prev - 1));
    }, 1000);

    return () => {
      clearTimeout(timer);
      clearInterval(countdownInterval);
    };
  }, [autoRejectAfter, callId]);

  const handleAccept = async () => {
    try {
      setIsLoading(true);
      setAction('accept');
      await onAccept();
    } catch (err) {
      console.error('Failed to accept call:', err);
      setAction(null);
      setIsLoading(false);
    }
  };

  const handleReject = async () => {
    try {
      setIsLoading(true);
      setAction('reject');
      await onReject();
    } catch (err) {
      console.error('Failed to reject call:', err);
      setAction(null);
      setIsLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 flex items-center justify-center bg-black/60 z-50 p-4 backdrop-blur-sm">
      <Card className="w-full max-w-sm bg-white rounded-2xl shadow-2xl overflow-hidden border-0">
        <div className="p-8 text-center">
          {/* Caller avatar */}
          <div className="mb-8 animate-in fade-in slide-in-from-top-4">
            <div className="w-20 h-20 mx-auto mb-6 bg-gradient-to-br from-green-400 via-blue-500 to-purple-600 rounded-full flex items-center justify-center shadow-lg relative">
              <span className="text-white text-3xl font-bold">
                {(callerUsername || 'U').charAt(0).toUpperCase()}
              </span>
              {/* Pulsing ring animation */}
              <div className="absolute inset-0 rounded-full border-4 border-white/30 animate-pulse" />
            </div>

            {/* Caller name */}
            <h2 className="text-3xl font-bold text-gray-900 mb-2">{callerUsername}</h2>
            <div className="flex items-center justify-center gap-2 mb-4">
              <div className="w-3 h-3 rounded-full bg-green-500 animate-pulse" />
              <p className="text-sm font-medium text-gray-600">Incoming video call...</p>
            </div>
          </div>

          {/* Timer section */}
          <div className="mb-8 pt-6 border-t border-gray-200">
            <p className="text-sm text-gray-600 mb-3">Auto-reject in:</p>
            <div className="flex items-center justify-center gap-2">
              <div className="text-4xl font-bold text-red-600 tabular-nums">
                {String(timeLeft).padStart(2, '0')}
              </div>
              <div className="text-lg text-gray-500">seconds</div>
            </div>
            {/* Progress bar */}
            <div className="mt-4 w-full bg-gray-200 rounded-full h-1 overflow-hidden">
              <div
                className="bg-red-500 h-full transition-all duration-1000 ease-linear"
                style={{ width: `${(timeLeft / Math.floor(autoRejectAfter / 1000)) * 100}%` }}
              />
            </div>
          </div>

          {/* Action buttons */}
          <div className="flex gap-4">
            <Button
              onClick={handleReject}
              disabled={isLoading}
              className="flex-1 bg-red-600 hover:bg-red-700 active:bg-red-800 disabled:bg-gray-400 text-white rounded-full py-3 font-semibold flex items-center justify-center gap-2 transition-all shadow-md"
            >
              {action === 'reject' && isLoading ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : (
                <PhoneOff className="w-5 h-5" />
              )}
              {action === 'reject' && isLoading ? 'Rejecting...' : 'Reject'}
            </Button>

            <Button
              onClick={handleAccept}
              disabled={isLoading}
              className="flex-1 bg-green-600 hover:bg-green-700 active:bg-green-800 disabled:bg-gray-400 text-white rounded-full py-3 font-semibold flex items-center justify-center gap-2 transition-all shadow-md"
            >
              {action === 'accept' && isLoading ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : (
                <Phone className="w-5 h-5" />
              )}
              {action === 'accept' && isLoading ? 'Accepting...' : 'Accept'}
            </Button>
          </div>

          {/* Info text */}
          <p className="mt-6 text-xs text-gray-500">
            Your device's camera and microphone will be activated on accept
          </p>
        </div>
      </Card>
    </div>
  );
};
