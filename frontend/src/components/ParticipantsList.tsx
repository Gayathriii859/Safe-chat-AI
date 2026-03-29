/**
 * PARTICIPANTS LIST COMPONENT
 * ===========================
 * Displays list of all participants in the call with their status
 */

import React from 'react';
import { Participant } from '../contexts/GroupVideoCallContext';

interface ParticipantsListProps {
  participants: Participant[];
  onClose: () => void;
}

const ParticipantsList: React.FC<ParticipantsListProps> = ({
  participants,
  onClose
}) => {
  return (
    <div className="absolute right-0 top-0 bottom-0 w-64 bg-gray-800 border-l border-gray-700 shadow-lg z-50 flex flex-col">
      {/* Header */}
      <div className="flex items-center justify-between p-4 border-b border-gray-700">
        <h2 className="text-white font-bold">Participants ({participants.length})</h2>
        <button
          onClick={onClose}
          className="text-gray-400 hover:text-white transition-colors"
          title="Close"
        >
          <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 20 20">
            <path fillRule="evenodd" d="M4.293 4.293a1 1 0 011.414 0L10 8.586l4.293-4.293a1 1 0 111.414 1.414L11.414 10l4.293 4.293a1 1 0 01-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 01-1.414-1.414L8.586 10 4.293 5.707a1 1 0 010-1.414z" clipRule="evenodd" />
          </svg>
        </button>
      </div>

      {/* Participants list */}
      <div className="flex-1 overflow-y-auto">
        {participants.length === 0 ? (
          <div className="p-4 text-center text-gray-400">
            <p>No other participants yet</p>
          </div>
        ) : (
          <div className="divide-y divide-gray-700">
            {participants.map((participant) => (
              <div
                key={participant.userId}
                className="p-4 hover:bg-gray-700 transition-colors"
              >
                {/* Participant info */}
                <div className="flex items-start justify-between mb-2">
                  <div className="flex-1">
                    <p className="text-white font-semibold truncate">
                      {participant.displayName}
                    </p>
                    <p className="text-gray-400 text-xs">
                      Joined {new Date(participant.joinedAt || 0).toLocaleTimeString()}
                    </p>
                  </div>
                  
                  {/* Status badge */}
                  <div className="ml-2">
                    <span className={`inline-block w-2 h-2 rounded-full ${
                      participant.connectionStatus === 'connected'
                        ? 'bg-green-500'
                        : participant.connectionStatus === 'connecting'
                        ? 'bg-yellow-500'
                        : 'bg-red-500'
                    }`} />
                  </div>
                </div>

                {/* Media status */}
                <div className="flex gap-2 flex-wrap">
                  {/* Audio status */}
                  <div
                    title={participant.audioEnabled ? 'Audio enabled' : 'Audio disabled'}
                    className={`flex items-center gap-1 px-2 py-1 rounded text-xs ${
                      participant.audioEnabled
                        ? 'bg-green-500/20 text-green-300'
                        : 'bg-red-500/20 text-red-300'
                    }`}
                  >
                    <svg className="w-3 h-3" fill="currentColor" viewBox="0 0 20 20">
                      <path d="M10 3a2 2 0 00-2 2v6a2 2 0 104 0V5a2 2 0 00-2-2z" />
                    </svg>
                    {participant.audioEnabled ? 'On' : 'Off'}
                  </div>

                  {/* Video status */}
                  <div
                    title={participant.videoEnabled ? 'Video enabled' : 'Video disabled'}
                    className={`flex items-center gap-1 px-2 py-1 rounded text-xs ${
                      participant.videoEnabled
                        ? 'bg-green-500/20 text-green-300'
                        : 'bg-red-500/20 text-red-300'
                    }`}
                  >
                    <svg className="w-3 h-3" fill="currentColor" viewBox="0 0 20 20">
                      <path d="M4 3a2 2 0 00-2 2v10a2 2 0 002 2h12a2 2 0 002-2V5a2 2 0 00-2-2H4zm12 12H4l4-8 3 6 2-4 3 6z" />
                    </svg>
                    {participant.videoEnabled ? 'On' : 'Off'}
                  </div>

                  {/* Screen share status */}
                  {participant.isScreenSharing && (
                    <div className="flex items-center gap-1 px-2 py-1 rounded text-xs bg-blue-500/20 text-blue-300">
                      <svg className="w-3 h-3" fill="currentColor" viewBox="0 0 20 20">
                        <path d="M4 4a2 2 0 012-2h8a2 2 0 012 2v12a1 1 0 110 2h-3.5a1 1 0 01-1-1v-2a1 1 0 00-1-1H9.5a1 1 0 00-1 1v2a1 1 0 01-1 1H4a1 1 0 110-2V4z" />
                      </svg>
                      Screen
                    </div>
                  )}
                </div>

                {/* Connection status text */}
                <p className="text-gray-500 text-xs mt-2 capitalize">
                  {participant.connectionStatus}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Footer */}
      <div className="p-4 border-t border-gray-700 bg-gray-900">
        <p className="text-gray-400 text-xs text-center">
          {participants.length} of 20 participants
        </p>
      </div>
    </div>
  );
};

export default ParticipantsList;
