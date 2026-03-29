/**
 * GROUP VIDEO CALL CONTEXT
 * ========================
 * Global state management for WebRTC group video calls
 * Handles: room joining, participant tracking, media state, screen sharing
 */

import React, { createContext, useContext, useCallback, useRef, useEffect, useState, ReactNode } from 'react';

// Types
export interface Participant {
  userId: string;
  displayName: string;
  isScreenSharing: boolean;
  audioEnabled: boolean;
  videoEnabled: boolean;
  connectionStatus: 'connecting' | 'connected' | 'failed' | 'disconnected';
  joinedAt?: number;
}

export interface Room {
  id: string;
  name: string;
  createdBy: string;
  createdAt: number;
  maxParticipants: number;
  participantCount: number;
  participants: Participant[];
}

export interface ActiveRoom {
  roomId: string;
  roomName: string;
  participants: Participant[];
  localParticipant: Participant | null;
  me: { userId: string; displayName: string };
  iceServers: any;
  startedAt: number;
  joinedAt: number;
}

interface VideoCallContextType {
  // State
  activeRoom: ActiveRoom | null;
  participants: Map<string, Participant>;
  screenSharingUserId: string | null;
  callError: string | null;
  isJoiningRoom: boolean;
  isLeavingRoom: boolean;
  
  // Actions
  createRoom: (roomName: string, maxParticipants?: number) => Promise<{ roomId: string }>;
  joinRoom: (roomId: string, displayName: string) => Promise<void>;
  leaveRoom: () => Promise<void>;
  updateParticipant: (userId: string, updates: Partial<Participant>) => void;
  toggleAudio: (enabled: boolean) => Promise<void>;
  toggleVideo: (enabled: boolean) => Promise<void>;
  startScreenShare: () => Promise<void>;
  stopScreenShare: () => Promise<void>;
  
  // Socket handlers
  registerSocketHandlers: (socket: any) => void;
  sendOffer: (toUserId: string, offer: RTCSessionDescriptionInit) => Promise<void>;
  sendAnswer: (toUserId: string, answer: RTCSessionDescriptionInit) => Promise<void>;
  sendIceCandidate: (toUserId: string, candidate: RTCIceCandidate) => Promise<void>;
  getRoomParticipants: (roomId: string) => Promise<Participant[]>;
}

const VideoCallContext = createContext<VideoCallContextType | undefined>(undefined);

interface VideoCallProviderProps {
  children: React.ReactNode;
  socket: any;
  userId?: string;
  userName?: string;
}

export const VideoCallProvider: React.FC<VideoCallProviderProps> = ({
  children,
  socket,
  userId,
  userName = 'User'
}) => {
  const [activeRoom, setActiveRoom] = useState<ActiveRoom | null>(null);
  const [participants, setParticipants] = useState<Map<string, Participant>>(new Map());
  const [screenSharingUserId, setScreenSharingUserId] = useState<string | null>(null);
  const [callError, setCallError] = useState<string | null>(null);
  const [isJoiningRoom, setIsJoiningRoom] = useState(false);
  const [isLeavingRoom, setIsLeavingRoom] = useState(false);

  const socketRef = useRef(socket);
  const participantsRef = useRef(participants);
  const activeRoomRef = useRef(activeRoom);

  useEffect(() => {
    socketRef.current = socket;
  }, [socket]);

  useEffect(() => {
    participantsRef.current = participants;
  }, [participants]);

  useEffect(() => {
    activeRoomRef.current = activeRoom;
  }, [activeRoom]);

  // ============================================================
  // ROOM MANAGEMENT
  // ============================================================

  /**
   * CREATE A NEW ROOM
   */
  const createRoom = useCallback<(roomName: string, maxParticipants?: number) => Promise<{ roomId: string }>>(
    async (roomName: string, maxParticipants: number = 20) => {
      try {
        return new Promise<{ roomId: string }>((resolve, reject) => {
          socketRef.current.emit('create-room', { roomName, maxParticipants }, (response: any) => {
            if (response.success) {
              resolve({ roomId: response.room.id });
            } else {
              reject(new Error(response.error || 'Failed to create room'));
            }
          });
        });
      } catch (error) {
        setCallError(error instanceof Error ? error.message : 'Failed to create room');
        throw error;
      }
    },
    []
  );

  /**
   * JOIN A ROOM
   */
  const joinRoom = useCallback<(roomId: string, displayName: string) => Promise<void>>(
    async (roomId: string, displayName: string) => {
      try {
        setIsJoiningRoom(true);
        setCallError(null);

        return new Promise<void>((resolve, reject) => {
          socketRef.current.emit(
            'join-room',
            { roomId, displayName: displayName || userName },
            (response: any) => {
              if (!response.success) {
                const error = response.error || 'Failed to join room';
                setCallError(error);
                reject(new Error(error));
                return;
              }

              // Update local state
              const participantsMap = new Map<string, Participant>();
              response.participants?.forEach((p: Participant) => {
                participantsMap.set(p.userId, p);
              });

              setParticipants(participantsMap);
              setActiveRoom({
                roomId,
                roomName: roomId,
                participants: response.participants || [],
                localParticipant: {
                  userId: response.me.userId,
                  displayName: response.me.displayName,
                  isScreenSharing: false,
                  audioEnabled: true,
                  videoEnabled: true,
                  connectionStatus: 'connecting'
                },
                me: response.me,
                iceServers: response.iceServers,
                startedAt: Date.now(),
                joinedAt: Date.now()
              });

              setIsJoiningRoom(false);
              resolve();
            }
          );
        });
      } catch (error) {
        setIsJoiningRoom(false);
        throw error;
      }
    },
    [userName]
  );

  /**
   * LEAVE ROOM
   */
  const leaveRoom = useCallback<() => Promise<void>>(async () => {
    try {
      setIsLeavingRoom(true);

      return new Promise<void>((resolve) => {
        socketRef.current.emit('leave-room', {}, (response: any) => {
          setActiveRoom(null);
          setParticipants(new Map());
          setScreenSharingUserId(null);
          setCallError(null);
          setIsLeavingRoom(false);
          resolve();
        });
      });
    } catch (error) {
      setIsLeavingRoom(false);
      console.error('Error leaving room:', error);
    }
  }, []);

  // ============================================================
  // PARTICIPANT MANAGEMENT
  // ============================================================

  /**
   * UPDATE PARTICIPANT STATE
   */
  const updateParticipant = useCallback((userId: string, updates: Partial<Participant>) => {
    setParticipants((prev) => {
      const updated = new Map(prev);
      const participant = updated.get(userId);

      if (participant) {
        updated.set(userId, { ...participant, ...updates });
      }

      return updated;
    });

    if (activeRoom) {
      setActiveRoom((prev) =>
        prev
          ? {
              ...prev,
              participants: prev.participants.map((p) =>
                p.userId === userId ? { ...p, ...updates } : p
              )
            }
          : null
      );
    }
  }, [activeRoom]);

  // ============================================================
  // MEDIA CONTROL
  // ============================================================

  /**
   * TOGGLE AUDIO
   */
  const toggleAudio = useCallback<(enabled: boolean) => Promise<void>>(
    async (enabled: boolean) => {
      try {
        return new Promise<void>((resolve, reject) => {
          socketRef.current.emit('toggle-audio', { enabled }, (response: any) => {
            if (response?.success) {
              if (userId) {
                updateParticipant(userId, { audioEnabled: enabled });
              }
              resolve();
            } else {
              reject(new Error(response?.error || 'Failed to toggle audio'));
            }
          });
        });
      } catch (error) {
        console.error('Error toggling audio:', error);
        throw error;
      }
    },
    [userId, updateParticipant]
  );

  /**
   * TOGGLE VIDEO
   */
  const toggleVideo = useCallback<(enabled: boolean) => Promise<void>>(
    async (enabled: boolean) => {
      try {
        return new Promise<void>((resolve, reject) => {
          socketRef.current.emit('toggle-video', { enabled }, (response: any) => {
            if (response?.success) {
              if (userId) {
                updateParticipant(userId, { videoEnabled: enabled });
              }
              resolve();
            } else {
              reject(new Error(response?.error || 'Failed to toggle video'));
            }
          });
        });
      } catch (error) {
        console.error('Error toggling video:', error);
        throw error;
      }
    },
    [userId, updateParticipant]
  );

  // ============================================================
  // SCREEN SHARING
  // ============================================================

  /**
   * START SCREEN SHARE
   */
  const startScreenShare = useCallback<() => Promise<void>>(async () => {
    try {
      return new Promise<void>((resolve, reject) => {
        socketRef.current.emit('start-screen-share', {}, (response: any) => {
          if (response?.success) {
            if (userId) {
              updateParticipant(userId, { isScreenSharing: true });
              setScreenSharingUserId(userId);
            }
            resolve();
          } else {
            reject(new Error(response?.error || 'Failed to start screen share'));
          }
        });
      });
    } catch (error) {
      console.error('Error starting screen share:', error);
      throw error;
    }
  }, [userId, updateParticipant]);

  /**
   * STOP SCREEN SHARE
   */
  const stopScreenShare = useCallback<() => Promise<void>>(async () => {
    try {
      return new Promise<void>((resolve, reject) => {
        socketRef.current.emit('stop-screen-share', {}, (response: any) => {
          if (response?.success) {
            if (userId) {
              updateParticipant(userId, { isScreenSharing: false });
              setScreenSharingUserId(null);
            }
            resolve();
          } else {
            reject(new Error(response?.error || 'Failed to stop screen share'));
          }
        });
      });
    } catch (error) {
      console.error('Error stopping screen share:', error);
      throw error;
    }
  }, [userId, updateParticipant]);

  // ============================================================
  // WEBRTC SIGNALING
  // ============================================================

  /**
   * SEND OFFER
   */
  const sendOffer = useCallback<(toUserId: string, offer: RTCSessionDescriptionInit) => Promise<void>>(
    async (toUserId: string, offer: RTCSessionDescriptionInit) => {
      return new Promise<void>((resolve, reject) => {
        socketRef.current.emit(
          'send-offer',
          {
            roomId: activeRoomRef.current?.roomId,
            toUserId,
            offer
          },
          (response: any) => {
            if (response?.success) {
              resolve();
            } else {
              reject(new Error(response?.error || 'Failed to send offer'));
            }
          }
        );
      });
    },
    []
  );

  /**
   * SEND ANSWER
   */
  const sendAnswer = useCallback<(toUserId: string, answer: RTCSessionDescriptionInit) => Promise<void>>(
    async (toUserId: string, answer: RTCSessionDescriptionInit) => {
      return new Promise<void>((resolve, reject) => {
        socketRef.current.emit(
          'send-answer',
          {
            roomId: activeRoomRef.current?.roomId,
            toUserId,
            answer
          },
          (response: any) => {
            if (response?.success) {
              resolve();
            } else {
              reject(new Error(response?.error || 'Failed to send answer'));
            }
          }
        );
      });
    },
    []
  );

  /**
   * SEND ICE CANDIDATE
   */
  const sendIceCandidate = useCallback<(toUserId: string, candidate: RTCIceCandidate) => Promise<void>>(
    async (toUserId: string, candidate: RTCIceCandidate) => {
      try {
        return new Promise<void>((resolve, reject) => {
          socketRef.current.emit(
            'send-ice-candidate',
            {
              roomId: activeRoomRef.current?.roomId,
              toUserId,
              candidate: candidate.toJSON()
            },
            (response: any) => {
              if (response?.success) {
                resolve();
              } else {
                reject(new Error('Failed to send ICE candidate'));
              }
            }
          );
        });
      } catch (error) {
        console.error('Error sending ICE candidate:', error);
      }
    },
    []
  );

  /**
   * GET ROOM PARTICIPANTS
   */
  const getRoomParticipants = useCallback(
    async (roomId: string) => {
      return new Promise<Participant[]>((resolve, reject) => {
        socketRef.current.emit('get-room-participants', { roomId }, (response: any) => {
          if (response?.success) {
            resolve(response.participants || []);
          } else {
            reject(new Error(response?.error || 'Failed to get participants'));
          }
        });
      });
    },
    []
  );

  // ============================================================
  // SOCKET EVENT HANDLERS
  // ============================================================

  /**
   * REGISTER SOCKET HANDLERS
   */
  const registerSocketHandlers = useCallback((socket: any) => {
    socketRef.current = socket;

    // Participant joined
    socket.on('participant-joined', (data: any) => {
      console.log('[VideoCall] Participant joined:', data);
      const newParticipant: Participant = {
        userId: data.userId,
        displayName: data.displayName,
        isScreenSharing: false,
        audioEnabled: true,
        videoEnabled: true,
        connectionStatus: 'connecting'
      };

      setParticipants((prev) => new Map(prev).set(data.userId, newParticipant));

      if (activeRoom) {
        setActiveRoom({
          ...activeRoom,
          participants: [...activeRoom.participants, newParticipant]
        });
      }
    });

    // Participant left
    socket.on('participant-left', (data: any) => {
      console.log('[VideoCall] Participant left:', data.userId);
      
      setParticipants((prev) => {
        const updated = new Map(prev);
        updated.delete(data.userId);
        return updated;
      });

      setActiveRoom((prev) =>
        prev
          ? {
              ...prev,
              participants: prev.participants.filter((p) => p.userId !== data.userId)
            }
          : null
      );

      if (screenSharingUserId === data.userId) {
        setScreenSharingUserId(null);
      }
    });

    // Receive offer
    socket.on('receive-offer', (data: any) => {
      console.log('[VideoCall] Received offer from:', data.fromUserId);
      // This is handled by WebRTC hook
      socket.emit('webrtc-offer-received', data);
    });

    // Receive answer
    socket.on('receive-answer', (data: any) => {
      console.log('[VideoCall] Received answer from:', data.fromUserId);
      // This is handled by WebRTC hook
      socket.emit('webrtc-answer-received', data);
    });

    // Receive ICE candidate
    socket.on('receive-ice-candidate', (data: any) => {
      // This is handled by WebRTC hook
      socket.emit('webrtc-ice-candidate-received', data);
    });

    // Media state changed
    socket.on('media-state-changed', (data: any) => {
      console.log('[VideoCall] Media state changed:', data.userId, data.mediaType, data.enabled);
      updateParticipant(data.userId, {
        [data.mediaType === 'audio' ? 'audioEnabled' : 'videoEnabled']: data.enabled
      });
    });

    // Screen share started
    socket.on('screen-share-started', (data: any) => {
      console.log('[VideoCall] Screen share started:', data.userId);
      updateParticipant(data.userId, { isScreenSharing: true });
      setScreenSharingUserId(data.userId);
    });

    // Screen share stopped
    socket.on('screen-share-stopped', (data: any) => {
      console.log('[VideoCall] Screen share stopped:', data.userId);
      updateParticipant(data.userId, { isScreenSharing: false });
      if (screenSharingUserId === data.userId) {
        setScreenSharingUserId(null);
      }
    });

  }, [activeRoom, screenSharingUserId, updateParticipant]);

  const value: VideoCallContextType = {
    activeRoom,
    participants,
    screenSharingUserId,
    callError,
    isJoiningRoom,
    isLeavingRoom,
    createRoom,
    joinRoom,
    leaveRoom,
    updateParticipant,
    toggleAudio,
    toggleVideo,
    startScreenShare,
    stopScreenShare,
    registerSocketHandlers,
    sendOffer,
    sendAnswer,
    sendIceCandidate,
    getRoomParticipants
  };

  return (
    <VideoCallContext.Provider value={value}>
      {children}
    </VideoCallContext.Provider>
  );
};

/**
 * USE VIDEO CALL HOOK
 */
export const useVideoCall = (): VideoCallContextType => {
  const context = useContext(VideoCallContext);
  if (!context) {
    throw new Error('useVideoCall must be used within VideoCallProvider');
  }
  return context;
};
