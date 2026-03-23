/**
 * CallStatusModal Component
 * Shows connection progress and status during video call setup
 */

import React from 'react';
import { Loader2, Wifi, WifiOff, AlertCircle } from 'lucide-react';

interface CallStatusModalProps {
  status: 'connecting' | 'connected' | 'error' | null;
  message: string;
  error?: string;
  peerUsername?: string;
}

export const CallStatusModal: React.FC<CallStatusModalProps> = ({
  status,
  message,
  error,
  peerUsername,
}) => {
  if (!status) return null;

  return (
    <div className="fixed inset-0 flex items-center justify-center bg-black/70 z-40 backdrop-blur-sm">
      <div className="bg-gray-900 border border-gray-700 rounded-2xl p-8 max-w-sm w-full mx-4 shadow-2xl">
        {/* Icon based on status */}
        <div className="flex justify-center mb-6">
          {status === 'connecting' && (
            <Loader2 className="w-12 h-12 text-blue-500 animate-spin" />
          )}
          {status === 'connected' && (
            <Wifi className="w-12 h-12 text-green-500 animate-in fade-in" />
          )}
          {status === 'error' && (
            <AlertCircle className="w-12 h-12 text-red-500" />
          )}
        </div>

        {/* Main message */}
        <h3 className="text-center text-lg font-semibold text-white mb-2">
          {peerUsername ? `Calling ${peerUsername}...` : message}
        </h3>

        {/* Status details */}
        <p className={`text-center text-sm ${
          status === 'error' ? 'text-red-400' : 'text-gray-400'
        } mb-4`}>
          {message}
        </p>

        {/* Error message if present */}
        {error && status === 'error' && (
          <div className="bg-red-900/20 border border-red-700 rounded-lg p-3 mb-4">
            <p className="text-red-300 text-sm">
              <strong>Error:</strong> {error}
            </p>
          </div>
        )}

        {/* Progress indicator */}
        {status === 'connecting' && (
          <div className="space-y-2">
            <div className="h-1 bg-gray-700 rounded-full overflow-hidden">
              <div className="h-full bg-gradient-to-r from-blue-500 to-blue-600 animate-pulse" />
            </div>
            <p className="text-xs text-gray-500 text-center">
              Initializing WebRTC connection...
            </p>
          </div>
        )}

        {status === 'connected' && (
          <div className="text-center">
            <p className="text-green-400 text-sm font-semibold">
              ✓ Connection established
            </p>
          </div>
        )}
      </div>
    </div>
  );
};
