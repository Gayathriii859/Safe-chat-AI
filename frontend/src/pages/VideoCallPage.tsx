/**
 * INTEGRATION EXAMPLE
 * ===================
 * Complete working example of how to use the video calling system
 * Copy this pattern into your actual pages/components
 */

import React, { useState, useEffect } from 'react';
import { VideoCallProvider, useVideoCall } from '../contexts/GroupVideoCallContext';
import GroupVideoCall from '../components/GroupVideoCall';
import { validateRoomId, parseRoomIdFromUrl, createRoomShareLink } from '../utils/videoCallHelpers';

/**
 * MAIN VIDEO CALL PAGE
 * Handles room creation, joining, and navigation
 */
export const VideoCallPage: React.FC<{
  socket: any;
  userId: string;
  username: string;
}> = ({ socket, userId, username }) => {
  const [roomId, setRoomId] = useState<string | null>(null);
  const [isLoadingRoom, setIsLoadingRoom] = useState(false);

  // Check URL for roomId on mount
  useEffect(() => {
    const urlRoomId = parseRoomIdFromUrl();
    if (urlRoomId && validateRoomId(urlRoomId)) {
      setRoomId(urlRoomId);
    }
  }, []);

  // Wait for socket connection before rendering the call
  if (!socket?.connected) {
    return (
      <div className="w-full h-screen bg-gray-900 flex items-center justify-center">
        <div className="text-center">
          <div className="w-16 h-16 border-4 border-blue-500 border-t-transparent rounded-full animate-spin mx-auto mb-4" />
          <p className="text-white text-lg">Connecting to video service...</p>
        </div>
      </div>
    );
  }

  return (
    <VideoCallProvider socket={socket} userId={userId} username={username}>
      {roomId ? (
        <GroupVideoCall
          roomId={roomId}
          displayName={username}
          socket={socket}
          userId={userId}
          onLeaveCall={() => {
            setRoomId(null);
            // Navigate back or show lobby
            window.history.replaceState({}, document.title, window.location.pathname);
          }}
        />
      ) : (
        <VideoCallLobby
          username={username}
          onCreateRoom={setRoomId}
          onJoinRoom={setRoomId}
          isLoading={isLoadingRoom}
        />
      )}
    </VideoCallProvider>
  );
};

/**
 * LOBBY COMPONENT
 * Shows options to create or join a room
 */
const VideoCallLobby: React.FC<{
  username: string;
  onCreateRoom: (roomId: string) => void;
  onJoinRoom: (roomId: string) => void;
  isLoading: boolean;
}> = ({ username, onCreateRoom, onJoinRoom, isLoading }) => {
  const videoCall = useVideoCall();
  const [joinRoomId, setJoinRoomId] = useState('');
  const [action, setAction] = useState<'create' | 'join' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleCreateRoom = async () => {
    try {
      setError(null);
      const { roomId } = await videoCall.createRoom('Video Meeting', 20);
      
      // Show share link
      const shareLink = createRoomShareLink(roomId);
      console.log('Share this link:', shareLink);
      
      // Copy to clipboard
      await navigator.clipboard.writeText(shareLink);
      
      onCreateRoom(roomId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create room');
    }
  };

  const handleJoinRoom = async () => {
    if (!joinRoomId.trim()) {
      setError('Please enter a room ID');
      return;
    }

    if (!validateRoomId(joinRoomId)) {
      setError('Invalid room ID');
      return;
    }

    try {
      setError(null);
      await videoCall.joinRoom(joinRoomId, userName);
      onJoinRoom(joinRoomId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to join room');
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-600 via-blue-700 to-purple-800 flex items-center justify-center p-4">
      <div className="max-w-md w-full">
        {/* Logo/Title */}
        <div className="text-center mb-8">
          <div className="text-5xl mb-4">📹</div>
          <h1 className="text-4xl font-bold text-white mb-2">Video Calls</h1>
          <p className="text-blue-100">Connect with your team instantly</p>
        </div>

        {/* User Info */}
        <div className="bg-white/10 backdrop-blur-md rounded-lg p-6 mb-6 border border-white/20">
          <p className="text-blue-100">Joining as:</p>
          <p className="text-2xl font-bold text-white">{userName}</p>
        </div>

        {/* Error Message */}
        {error && (
          <div className="bg-red-500/20 border border-red-500 text-red-200 rounded-lg p-4 mb-6">
            {error}
          </div>
        )}

        {/* Action Buttons */}
        <div className="space-y-4 mb-6">
          {action === null && (
            <>
              <button
                onClick={() => setAction('create')}
                className="w-full bg-white text-blue-600 font-bold py-3 px-4 rounded-lg hover:bg-blue-50 transition-colors shadow-lg"
              >
                ✨ Create New Room
              </button>
              <button
                onClick={() => setAction('join')}
                className="w-full bg-blue-500 text-white font-bold py-3 px-4 rounded-lg hover:bg-blue-600 transition-colors shadow-lg"
              >
                🔗 Join Existing Room
              </button>
            </>
          )}

          {action === 'create' && (
            <button
              onClick={handleCreateRoom}
              disabled={isLoading}
              className="w-full bg-white text-blue-600 font-bold py-3 px-4 rounded-lg hover:bg-blue-50 disabled:opacity-50 transition-colors shadow-lg"
            >
              {isLoading ? 'Creating...' : 'Create Room'}
            </button>
          )}

          {action === 'join' && (
            <>
              <input
                type="text"
                value={joinRoomId}
                onChange={(e) => setJoinRoomId(e.target.value)}
                placeholder="Enter Room ID"
                className="w-full px-4 py-3 rounded-lg bg-white/20 text-white placeholder:text-blue-100 border border-white/30 focus:outline-none focus:border-white"
              />
              <button
                onClick={handleJoinRoom}
                disabled={isLoading || !joinRoomId.trim()}
                className="w-full bg-blue-500 text-white font-bold py-3 px-4 rounded-lg hover:bg-blue-600 disabled:opacity-50 transition-colors shadow-lg"
              >
                {isLoading ? 'Joining...' : 'Join Room'}
              </button>
            </>
          )}
        </div>

        {/* Back Button */}
        {action !== null && (
          <button
            onClick={() => setAction(null)}
            className="w-full text-blue-100 hover:text-white transition-colors py-2"
          >
            ← Back
          </button>
        )}

        {/* Footer */}
        <div className="text-center text-blue-100 text-sm mt-8">
          <p>💡 Tip: Share the room link with others to invite them</p>
        </div>
      </div>
    </div>
  );
};

export default VideoCallPage;
