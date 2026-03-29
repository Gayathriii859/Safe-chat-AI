import React, { useState, useRef, useEffect, useCallback, type ChangeEvent, type KeyboardEvent } from 'react';
import '../lib/windowStorage';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { ScrollArea } from './ui/scroll-area';
import { Card } from './ui/card';
import { Send, Shield, LogOut, LayoutDashboard, Home, User, Flag, DownloadCloud, ArrowLeft, Menu, X, BarChart3, Zap, Paperclip, Image as ImageIcon, FileText, X as CloseIcon, Mic, Download, Trash2, Phone, Video, Plus, Users, Search } from 'lucide-react';
import MessageAnalysis from './MessageAnalysis';
import AudioPlayer from './AudioPlayer';
import VoiceRecorder from './VoiceRecorder';
import ToxicityDisplay from './ToxicityDisplay';
import UserProfileModal from './UserProfileModal';
import { VideoCallButton } from './VideoCallButton';
import { analyzeMessage } from '../lib/ml-analyzer';
import { profileSearchCache, normalizeSearchQuery } from '../lib/searchCache';
import { deleteMessage, downloadFile, getFileNameFromUrl } from '../lib/securityUtils';
import nacl from 'tweetnacl';
import { decodeBase64 } from 'tweetnacl-util';
import { useAuth } from '../hooks/useAuth';
import { useToast } from '../hooks/use-toast';
import { useNavigate, Link, useParams } from 'react-router-dom';
// E2EE removed: messages are plain text now

interface Message {
  id: string;
  content: string;
  user_id: string;
  conversation_id?: string;
  group_id?: string;
  recipient_id?: string;
  created_at: string;
  is_abusive: boolean;
  abuse_score: number;
  abuse_type?: string;
  severity: 'safe' | 'low' | 'medium' | 'high';
  emotions: Array<{ label: string; score: number }>;
  classification?: string;
  moderation_status?: string;
  review_status?: string;
  recommended_action?: string;
  is_quarantined?: boolean;
  quarantine_reason?: string | null;
  is_flagged?: boolean;
  user_reports?: number;
  read_by?: Array<{ user_id: string; read_at: string }>;
  ciphertext?: string;
  nonce?: string;
  sender_pubkey?: string;
  // Message type and content
  messageType?: 'text' | 'image' | 'file' | 'audio';
  // File attachment fields
  file_url?: string;
  file_name?: string;
  file_size?: number;
  file_type?: string;
  // Audio-specific fields
  audio_duration?: number;
  audio_waveform?: string;
  profiles: {
    username: string;
    avatar_url?: string;
  };
  // optional client-side helpers
  client_temp_id?: string;
  delivery?: 'sending' | 'delivered' | 'failed' | 'blocked';
  flagged?: boolean;
}

interface Profile {
  user_id: string;
  username: string;
  avatar_url?: string;
}

interface Conversation {
  conversation: {
    id: string;
    participant_ids: string[];
  };
  participants?: Array<{ username: string; user_id: string }>;
  last_message?: Message | null;
  unread: number;
}

interface ChatInterfaceProps {
  onSocketReady?: (socket: any) => void;
}

export default function ChatInterface({ onSocketReady }: ChatInterfaceProps): JSX.Element {
  const { user, session, signOut, loading: authLoading } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const { conversationId, groupId } = useParams<{ conversationId?: string; groupId?: string }>();

  const [messages, setMessages] = useState<Message[]>([]);
  const [loadingMessages, setLoadingMessages] = useState<boolean>(true);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [groups, setGroups] = useState<any[]>([]); // User's groups - displayed in sidebar
  const [loadingGroups, setLoadingGroups] = useState(false);
  const [selectedConversationId, setSelectedConversationId] = useState<string | null>(conversationId || groupId || null);
  const [input, setInput] = useState('');
  const [lastSentMessage, setLastSentMessage] = useState<{ content: string; timestamp: number } | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isModelLoaded, setIsModelLoaded] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<(Profile | any)[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [selectedSearchIndex, setSelectedSearchIndex] = useState(-1);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const [searchFocused, setSearchFocused] = useState(false);
  const [onlineUsers, setOnlineUsers] = useState<Record<string, boolean>>({});
  const [typingUsers, setTypingUsers] = useState<Record<string, Set<string>>>({}); // conversationId -> Set of userIds
  const [isConnected, setIsConnected] = useState(false);
  const [connectionError, setConnectionError] = useState<string | null>(null);
  const [showMobileChat, setShowMobileChat] = useState(false); // Toggle between list and chat on mobile
  const [showMobileMenu, setShowMobileMenu] = useState(false); // Mobile navigation menu
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [uploadProgress, setUploadProgress] = useState<Record<string, number>>({});
  const [isUploadingFile, setIsUploadingFile] = useState(false);
  const [showVoiceRecorder, setShowVoiceRecorder] = useState(false);
  const [showGroupModal, setShowGroupModal] = useState(false);
  const [groupForm, setGroupForm] = useState({
    name: '',
    description: '',
    error: '',
    loading: false
  });
  const [showUserProfile, setShowUserProfile] = useState(false);
  const [selectedUserProfile, setSelectedUserProfile] = useState<Profile | null>(null);
  const [showGroupDetailsModal, setShowGroupDetailsModal] = useState(false);
  const [selectedGroupDetails, setSelectedGroupDetails] = useState<any | null>(null);
  const [groupMembers, setGroupMembers] = useState<any[]>([]);
  const [loadingGroupMembers, setLoadingGroupMembers] = useState(false);
  const [isEditingGroup, setIsEditingGroup] = useState(false);
  const [groupEditForm, setGroupEditForm] = useState({ name: '', description: '' });
  const [savingGroupEdit, setSavingGroupEdit] = useState(false);
  const [showAddMemberModal, setShowAddMemberModal] = useState(false);

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const socketRef = useRef<any>(null);
  const e2eeReadyRef = useRef<boolean>(false);
  const e2eeSecretRef = useRef<string | null>(null);
  const tokenRef = useRef<string | null>(null);
  const messageReadEmittedRef = useRef<Set<string>>(new Set());
  const typingTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const reconnectAttempts = useRef<number>(0);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const MAX_CHARS = 2000;
  const [remainingChars, setRemainingChars] = useState<number>(MAX_CHARS);

  const BACKEND_URL = (import.meta as any).env?.VITE_BACKEND_URL || 'http://localhost:4000';

  // Scroll to bottom helper
  const scrollToBottom = useCallback(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, []);

  // E2EE helpers
  const getOrCreateKeyPair = useCallback(async () => {
    // E2EE disabled — no keypair management required.
    return null;
  }, []);

  const uploadPublicKey = useCallback(async (pub: string) => {
    try {
      const token = await window.storage.getItem('token');
      if (!token) return;
      await fetch(`${BACKEND_URL}/api/keys`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ public_key: pub }),
      });
    } catch (err) {
      console.error('Upload public key failed:', err);
    }
  }, [BACKEND_URL]);

  const fetchPublicKey = useCallback(async (userId: string): Promise<string | null> => {
    try {
      const res = await fetch(`${BACKEND_URL}/api/keys/${userId}`);
      if (!res.ok) return null;
      const json = await res.json();
      return json.public_key || null;
    } catch (err) {
      console.error('Fetch public key error:', err);
      return null;
    }
  }, [BACKEND_URL]);

  const decryptIncoming = useCallback((m: any): any => {
    // If server provided plaintext, use it. Otherwise, if ciphertext is present
    // attempt client-side decryption using the user's secret key stored in `window.storage`.
    try {
      if (!m) return m;
      if (m.content) return { ...m, content: m.content };

      // Attempt decryption only if ciphertext, nonce and sender_pubkey are present
      if (m.ciphertext && m.nonce && m.sender_pubkey) {
        try {
          const mySecretBase64 = e2eeSecretRef.current;
          if (mySecretBase64) {
            const secretKey = decodeBase64(mySecretBase64);
            const senderPub = decodeBase64(m.sender_pubkey);
            const nonce = decodeBase64(m.nonce);
            const cipher = decodeBase64(m.ciphertext);
            const opened = nacl.box.open(new Uint8Array(cipher), new Uint8Array(nonce), new Uint8Array(senderPub), new Uint8Array(secretKey));
            if (opened) {
              const text = new TextDecoder().decode(opened);
              return { ...m, content: text };
            }
          }
        } catch (e) {
          // decryption failed; fall through to encrypted placeholder
          console.debug('E2EE decrypt failed for message', m.id, e);
        }
      }

  // no plaintext available — show an explicit encrypted placeholder so users
  // understand the message is encrypted and they don't have the key locally.
  return { ...m, content: '(encrypted message)' };
    } catch (err) {
      return { ...m, content: m.content ?? '' };
    }
  }, []);

  // Fetch messages for a specific conversation
  const fetchMessages = useCallback(async (convId?: string) => {
    const token = await window.storage.getItem('token');
      tokenRef.current = token;
      const cid = convId || selectedConversationId || conversationId;

      if (!cid) {
        setMessages([]);
        return;
      }

      setLoadingMessages(true);

      // Load cached messages for this conversation/group first
      try {
        const cached = await window.storage.getMessagesByConversation(cid);
        if (Array.isArray(cached) && cached.length > 0) {
          setMessages(cached.map((m) => decryptIncoming(m)));
        }
      } catch (e) {
        // No cached messages available
      }

      // Determine API endpoint based on URL params or fallback to conversations
      // Check if this is a group by looking at the current route params or from convId pattern
      const currentGroupId = groupId;
      
      // Safety check: if no groupId but trying to access group, skip fetch
      // Also check for string "undefined" which can happen from URL params
      if (!currentGroupId || currentGroupId === "undefined") {
        // Default to conversation endpoint
        const url = `${BACKEND_URL}/api/conversations/${cid}/messages`;
        const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};

        try {
          const res = await fetch(url, { headers });
          if (!res.ok) {
            if (res.status === 404) {
              // Conversation doesn't exist yet - this is normal for new 1:1 chats
              // It will be created when first message is sent
              console.info('Conversation not found (will be created on first message):', cid);
              setMessages([]);
              setLoadingMessages(false);
              return;
            } else if (res.status === 403) {
              console.error('No permission to access conversation:', cid);
              toast({ title: 'Error', description: 'You do not have permission to access this conversation.', variant: 'destructive' });
            } else {
              console.error('Failed to fetch messages:', res.statusText);
              toast({ title: 'Error', description: 'Failed to load messages. Please try again.', variant: 'destructive' });
            }
            setLoadingMessages(false);
            return;
          }

          const json = await res.json();
          // Conversation messages API returns { data: [...] }
          const msgsArray = Array.isArray(json.data) ? json.data : [];
          const msgs = msgsArray.map((m: any) => decryptIncoming(m));

          // persist
          for (const m of msgs) {
            try {
              await window.storage.saveMessage(m);
            } catch (e) {
              console.debug('Message save failed (non-critical):', e);
            }
          }

          setMessages((cur) => {
            const merged = [...cur];
            for (const m of msgs) {
              if (!merged.some((x) => x.id === m.id)) merged.push(m);
            }
            merged.sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());
            return merged;
          });

          // Mark conversation as read
          if (cid) {
            setConversations((cur) =>
              cur.map((c) => ({
                ...c,
                unread: c.conversation.id === cid ? 0 : c.unread,
              }))
            );
          }

          setLoadingMessages(false);
        } catch (err) {
          console.error('Error fetching messages:', err);
          toast({ title: 'Error', description: 'Failed to load messages', variant: 'destructive' });
          setLoadingMessages(false);
        }
        return;
      }

      try {
        const url = `${BACKEND_URL}/api/groups/${currentGroupId}/messages`;
        const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};

        const res = await fetch(url, { headers });
        if (!res.ok) {
          if (res.status === 404) {
            toast({ title: 'Error', description: 'Group not found. It may have been deleted.', variant: 'destructive' });
          } else if (res.status === 403) {
            toast({ title: 'Error', description: 'You do not have permission to access this group.', variant: 'destructive' });
          } else {
            toast({ title: 'Error', description: 'Failed to load group messages. Please try again.', variant: 'destructive' });
          }
          setLoadingMessages(false);
          return;
        }

        const json = await res.json();
        // Handle both group and conversation response formats
        let msgsArray = [];
        if (currentGroupId && json.data?.messages) {
          // Group messages API returns { data: { messages: [...], pagination: {...} } }
          msgsArray = Array.isArray(json.data.messages) ? json.data.messages : [];
        } else if (json.data) {
          // Conversation messages API returns { data: [...] }
          msgsArray = Array.isArray(json.data) ? json.data : [];
        }
        const msgs = msgsArray.map((m: any) => decryptIncoming(m));

        // persist
        for (const m of msgs) {
          try {
            await window.storage.saveMessage(m);
          } catch (e) {
            console.debug('Message save failed (non-critical):', e);
          }
        }

        setMessages((cur) => {
          const merged = [...cur];
          for (const m of msgs) {
            if (!merged.some((x) => x.id === m.id)) merged.push(m);
          }
          merged.sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());
          return merged;
        });

        // Mark conversation as read
        if (cid) {
          setConversations((cur) =>
            cur.map((c) => ({
              ...c,
              unread: c.conversation.id === cid ? 0 : c.unread,
            }))
          );
        }

        setLoadingMessages(false);
      } catch (err) {
        console.error('Error fetching group messages:', err);
        toast({ title: 'Error', description: 'Failed to load group messages. Please try again.', variant: 'destructive' });
        setLoadingMessages(false);
      }
  }, [selectedConversationId, conversationId, groupId, decryptIncoming, BACKEND_URL]);

  // Fetch all conversations
  const fetchConversations = useCallback(async () => {
    try {
      const token = await window.storage.getItem('token');
      tokenRef.current = token;
      const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};

      const res = await fetch(`${BACKEND_URL}/api/conversations`, { headers });
      if (!res.ok) {
        console.error('Failed to fetch conversations:', res.statusText);
        // Only show toast for unexpected errors, not normal auth failures
        if (res.status !== 401) {
          toast({ title: 'Error', description: 'Failed to load conversations. Please refresh.', variant: 'destructive' });
        }
        return;
      }
      
      const json = await res.json();
      const rows = (json.data || []).map((r: any) => {
        const last = r.last_message ? decryptIncoming(r.last_message) : null;
        return { ...r, last_message: last, unread: r.unread || 0 };
      });

      // Sort by last_message.created_at desc
      rows.sort((a: any, b: any) => {
        const ta = a.last_message?.created_at ? new Date(a.last_message.created_at).getTime() : 0;
        const tb = b.last_message?.created_at ? new Date(b.last_message.created_at).getTime() : 0;
        return tb - ta;
      });

      setConversations(rows);
    } catch (err) {
      console.error('Error fetching conversations:', err);
      toast({ title: 'Error', description: 'Failed to load conversations. Please check your connection.', variant: 'destructive' });
    }
  }, [decryptIncoming, BACKEND_URL]);

  // Fetch user's groups for sidebar display
  const fetchUserGroups = useCallback(async () => {
    try {
      setLoadingGroups(true);
      const token = await window.storage.getItem('token');
      const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};

      const res = await fetch(`${BACKEND_URL}/api/groups/user/my-groups`, { headers });
      if (!res.ok) {
        console.error('Failed to fetch groups:', res.statusText);
        if (res.status !== 401) {
          toast({ title: 'Error', description: 'Failed to load groups.', variant: 'destructive' });
        }
        setLoadingGroups(false);
        return;
      }
      
      const json = await res.json();
      const groupsData = Array.isArray(json.data) ? json.data : [];
      
      // Sort groups by creation date (newest first)
      groupsData.sort((a: any, b: any) => {
        const ta = a.created_at ? new Date(a.created_at).getTime() : 0;
        const tb = b.created_at ? new Date(b.created_at).getTime() : 0;
        return tb - ta;
      });
      
      setGroups(groupsData);
    } catch (err) {
      console.error('Error fetching user groups:', err);
      toast({ title: 'Error', description: 'Failed to load groups. Please check your connection.', variant: 'destructive' });
    } finally {
      setLoadingGroups(false);
    }
  }, [BACKEND_URL]);

  // Fetch group details and members
  const fetchGroupDetails = useCallback(async (groupId: string) => {
    try {
      setLoadingGroupMembers(true);
      const token = await window.storage.getItem('token');
      const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};

      const res = await fetch(`${BACKEND_URL}/api/groups/${groupId}`, { headers });
      if (!res.ok) {
        setLoadingGroupMembers(false);
        return;
      }

      const json = await res.json();
      const groupData = json.data || {};
      
      setSelectedGroupDetails(groupData);
      setGroupMembers(groupData.members || []);
    } catch (err) {
      console.error('Error fetching group details:', err);
    } finally {
      setLoadingGroupMembers(false);
    }
  }, [BACKEND_URL]);

  // Member Management Handlers
  const handleRemoveMember = useCallback(async (groupId: string, userId: string) => {
    try {
      const token = await window.storage.getItem('token');
      const res = await fetch(`${BACKEND_URL}/api/groups/${groupId}/remove-member`, {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ userId }),
      });

      if (!res.ok) {
        const errorData = await res.json();
        throw new Error(errorData.message || 'Failed to remove member');
      }

      toast({ title: 'Success', description: 'Member removed from group' });
      await fetchGroupDetails(groupId);
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : 'Failed to remove member';
      toast({ title: 'Error', description: errorMsg, variant: 'destructive' });
    }
  }, [BACKEND_URL, toast, fetchGroupDetails]);

  const handlePromoteAdmin = useCallback(async (groupId: string, userId: string) => {
    try {
      const token = await window.storage.getItem('token');
      const res = await fetch(`${BACKEND_URL}/api/groups/${groupId}/make-admin`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ userId }),
      });

      if (!res.ok) {
        const errorData = await res.json();
        throw new Error(errorData.message || 'Failed to promote member');
      }

      toast({ title: 'Success', description: 'Member promoted to Admin' });
      await fetchGroupDetails(groupId);
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : 'Failed to promote member';
      toast({ title: 'Error', description: errorMsg, variant: 'destructive' });
    }
  }, [BACKEND_URL, toast, fetchGroupDetails]);

  const handleDemoteAdmin = useCallback(async (groupId: string, userId: string) => {
    try {
      const token = await window.storage.getItem('token');
      const res = await fetch(`${BACKEND_URL}/api/groups/${groupId}/remove-admin`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ userId }),
      });

      if (!res.ok) {
        const errorData = await res.json();
        throw new Error(errorData.message || 'Failed to demote admin');
      }

      toast({ title: 'Success', description: 'Admin demoted to Member' });
      await fetchGroupDetails(groupId);
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : 'Failed to demote admin';
      toast({ title: 'Error', description: errorMsg, variant: 'destructive' });
    }
  }, [BACKEND_URL, toast, fetchGroupDetails]);

  const handleEditGroupClick = (group: any) => {
    setGroupEditForm({
      name: group.name || '',
      description: group.description || ''
    });
    setIsEditingGroup(true);
  };

  const handleSaveGroupEdit = useCallback(async () => {
    if (!selectedGroupDetails?.id || !groupEditForm.name.trim()) {
      toast({ title: 'Error', description: 'Group name is required', variant: 'destructive' });
      return;
    }

    try {
      setSavingGroupEdit(true);
      const token = await window.storage.getItem('token');
      const res = await fetch(`${BACKEND_URL}/api/groups/${selectedGroupDetails.id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          name: groupEditForm.name.trim(),
          description: groupEditForm.description.trim()
        }),
      });

      if (!res.ok) {
        const errorData = await res.json();
        throw new Error(errorData.message || 'Failed to update group');
      }

      toast({ title: 'Success', description: 'Group updated successfully' });
      setIsEditingGroup(false);
      await fetchGroupDetails(selectedGroupDetails.id);
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : 'Failed to update group';
      toast({ title: 'Error', description: errorMsg, variant: 'destructive' });
    } finally {
      setSavingGroupEdit(false);
    }
  }, [selectedGroupDetails, groupEditForm, BACKEND_URL, toast, fetchGroupDetails]);

  // Start conversation with a user
  const startConversationWith = useCallback(async (profile: Profile) => {
    if (!user) {
      navigate('/auth');
      return;
    }
    
    if (profile.user_id === user.id) {
      toast({ title: 'Notice', description: 'This is your profile.' });
      navigate('/profile');
      return;
    }

    try {
      const token = await window.storage.getItem('token');
      const res = await fetch(`${BACKEND_URL}/api/conversations`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ participant_ids: [user.id, profile.user_id] }),
      });

      const json = await res.json();
      const convo = json.data;
      
      if (convo && convo.id) {
        setSearchQuery('');
        setSearchResults([]);
        navigate(`/chat/${convo.id}`);
      }
    } catch (err) {
      console.error('Conversation create error:', err);
      toast({ title: 'Error', description: 'Could not start conversation' });
    }
  }, [user, navigate, toast, BACKEND_URL]);

  // Create Group Handler
  const handleCreateGroup = useCallback(async () => {
    // Frontend validation
    const trimmedName = groupForm.name.trim();
    const trimmedDesc = groupForm.description.trim();

    // Validate group name
    if (!trimmedName) {
      setGroupForm({ ...groupForm, error: 'Group name is required' });
      return;
    }

    if (trimmedName.length < 1) {
      setGroupForm({ ...groupForm, error: 'Group name must be at least 1 character' });
      return;
    }

    if (trimmedName.length > 100) {
      setGroupForm({ ...groupForm, error: 'Group name must be 100 characters or less' });
      return;
    }

    // Validate description
    if (trimmedDesc.length > 500) {
      setGroupForm({ ...groupForm, error: 'Description must be 500 characters or less' });
      return;
    }

    setGroupForm({ ...groupForm, loading: true, error: '' });

    try {
      // Get token from IndexedDB-backed storage
      let token: string | null = null;
      try {
        token = window.storage ? await window.storage.getItem('token') : null;
      } catch (storageErr) {
        console.warn('Failed to get token from storage, trying fallback:', storageErr);
        // Fallback: try localStorage
        token = localStorage.getItem('token');
      }

      if (!token) {
        throw new Error('Authentication token not found. Please sign in first.');
      }

      console.log('Creating group:', trimmedName);

      const res = await fetch(`${BACKEND_URL}/api/groups/create`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
        },
        body: JSON.stringify({
          groupName: trimmedName,
          description: trimmedDesc,
        }),
      });

      const json = await res.json();

      if (!res.ok) {
        const errorMsg = json.message || json.error?.message || json.error || 'Failed to create group';
        throw new Error(errorMsg);
      }

      if (!json.success || !json.data?.group?.id) {
        throw new Error('Invalid response from server. Group creation may have failed.');
      }

      toast({
        title: 'Success',
        description: `Group "${trimmedName}" created successfully!`,
      });

      setShowGroupModal(false);
      setGroupForm({ name: '', description: '', error: '', loading: false });
      
      // Navigate to group
      navigate(`/chat/group/${json.data.group.id}`);
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Failed to create group';
      console.error('Group creation error:', err);
      
      // Handle specific error cases
      let displayError = errorMessage;
      if (errorMessage.includes('UNAUTHORIZED') || errorMessage.includes('sign in')) {
        displayError = 'Please sign in to create a group.';
      } else if (errorMessage.includes('DUPLICATE')) {
        displayError = 'You already have a group with this name. Please use a different name.';
      }

      setGroupForm({ ...groupForm, error: displayError, loading: false });
    }
  }, [groupForm, navigate, toast, BACKEND_URL]);

  // Typing indicator handlers
  const handleTypingStart = useCallback(() => {
    const socket = socketRef.current;
    const convId = selectedConversationId || conversationId;
    const currentGroupId = groupId;
    
    if (!socket?.connected || (!convId && !currentGroupId)) return;
    
    if (currentGroupId && currentGroupId !== "undefined") {
      socket.emit('group_typing_start', { group_id: currentGroupId });
    } else {
      socket.emit('typing_start', { conversation_id: convId });
    }
    
    // Clear and set new timeout
    if (typingTimeoutRef.current) {
      clearTimeout(typingTimeoutRef.current);
    }
    
    typingTimeoutRef.current = setTimeout(() => {
      handleTypingStop();
    }, 3000);
  }, [selectedConversationId, conversationId, groupId]);

  const handleTypingStop = useCallback(() => {
    const socket = socketRef.current;
    const convId = selectedConversationId || conversationId;
    const currentGroupId = groupId;
    
    if (!socket?.connected || (!convId && !currentGroupId)) return;
    
    if (currentGroupId && currentGroupId !== "undefined") {
      socket.emit('group_typing_stop', { group_id: currentGroupId });
    } else {
      socket.emit('typing_stop', { conversation_id: convId });
    }
    
    if (typingTimeoutRef.current) {
      clearTimeout(typingTimeoutRef.current);
      typingTimeoutRef.current = null;
    }
  }, [selectedConversationId, conversationId, groupId]);

  // Improved debounced search with caching
  useEffect(() => {
    const q = normalizeSearchQuery(searchQuery);
    
    // Clear results if search is empty
    if (!q) {
      setSearchResults([]);
      setSelectedSearchIndex(-1);
      setSearchError(null);
      return;
    }

    // Check cache first
    const cached = profileSearchCache.get(q);
    if (cached) {
      setSearchResults(cached);
      setSelectedSearchIndex(-1);
      setIsSearching(false);
      setSearchError(null);
      return;
    }

    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        setIsSearching(true);
        setSearchError(null);
        const token = await window.storage.getItem('token');
        
        // If no token, show error
        if (!token) {
          setSearchError('Please log in to search');
          setIsSearching(false);
          return;
        }
        
        // Fetch both users and groups in parallel
        const [usersRes, groupsRes] = await Promise.all([
          fetch(
            `${BACKEND_URL}/api/profiles?search=${encodeURIComponent(q)}&limit=10`,
            { headers: { Authorization: `Bearer ${token}` } }
          ).catch(() => ({ ok: false })),
          fetch(
            `${BACKEND_URL}/api/groups/search?search=${encodeURIComponent(q)}&limit=10`,
            { headers: { Authorization: `Bearer ${token}` } }
          ).catch(() => ({ ok: false }))
        ]);
        
        if (!cancelled) {
          let userResults = [];
          let groupResults = [];
          
          // Process user results
          if (usersRes.ok) {
            const userData = await usersRes.json();
            userResults = (userData.data || []).map((u: any) => ({ 
              ...u, 
              type: 'user',
              id: u.user_id || u.id,
              name: u.username 
            }));
          } else if (usersRes.status === 401) {
            setSearchError('Session expired. Please log in again.');
            setIsSearching(false);
            return;
          }
          
          // Process group results
          if (groupsRes.ok) {
            const groupData = await groupsRes.json();
            groupResults = (groupData.data || []).map((g: any) => ({ ...g, type: 'group' }));
          }
          
          // Combine results - users first, then groups
          const combined = [...userResults, ...groupResults];
          
          // Cache the results
          profileSearchCache.set(q, combined);
          
          setSearchResults(combined);
          setSelectedSearchIndex(-1);
          setSearchError(null);
        }
      } catch (err) {
        console.error('Search error:', err);
        if (!cancelled) {
          setSearchError('Unable to search. Check your connection.');
          setSearchResults([]);
        }
      } finally {
        if (!cancelled) setIsSearching(false);
      }
    }, 400); // Increased debounce for better performance

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [searchQuery, BACKEND_URL]);

  // Initialize component
  useEffect(() => {
    if (!user && !session?.token) {
      navigate('/auth');
      return;
    }

    let mounted = true;

    // Load cached token and e2ee secret from storage
    (async () => {
      try {
        const t = await window.storage.getItem('token');
        tokenRef.current = t;
        const secret = await window.storage.getItem('e2ee_secret');
        e2eeSecretRef.current = secret;
      } catch (e) {
        console.debug('Could not read window.storage keys', e);
      }
    })();

    // Preload ML analyzer
    (async () => {
      try {
        await analyzeMessage('test');
        if (mounted) setIsModelLoaded(true);
      } catch (e) {
        console.error('ML analyzer load error:', e);
        if (mounted) setIsModelLoaded(true);
      }
    })();

    // Initial data fetch
    fetchConversations();
    fetchUserGroups();
    if ((conversationId && conversationId !== "undefined") || (groupId && groupId !== "undefined")) {
      fetchMessages(conversationId || groupId);
    }

    // Polling fallback - reduced to prevent rate limiting
    // NOTE: Socket.IO should be primary; polling is fallback only
    const pollInterval = setInterval(() => {
      fetchConversations();
      fetchUserGroups();
      if (selectedConversationId || conversationId) {
        fetchMessages();
      }
    }, 30000); // Increased from 5000ms to 30000ms (30 seconds) to reduce API load

    // Setup Socket.IO
    (async () => {
      if (socketRef.current) return;

      try {
        const token = await window.storage.getItem('token');
        tokenRef.current = token;
        let mod: any;
        
        try {
          mod = await import('socket.io-client');
        } catch (err) {
          // Fallback to CDN (dev only)
          // @ts-ignore -- dynamic CDN import
          mod = await import('https://cdn.jsdelivr.net/npm/socket.io-client@4.7.2/dist/socket.io.esm.min.js');
        }

        const create = mod?.io || mod?.default || mod;
        socketRef.current = create(BACKEND_URL, { 
          auth: { token },
          reconnection: true,
          reconnectionDelay: 1000,
          reconnectionDelayMax: 5000,
          reconnectionAttempts: 10,
          transports: ['websocket', 'polling']
        });

        // Notify parent component that socket is ready
        if (onSocketReady && socketRef.current) {
          onSocketReady(socketRef.current);
        }

        // Connection events
        socketRef.current.on('connect', () => {
          setIsConnected(true);
          setConnectionError(null);
          reconnectAttempts.current = 0;
          
          // Rejoin all conversation rooms
          const convId = selectedConversationId || conversationId;
          if (convId && socketRef.current?.connected) {
            socketRef.current.emit('join_conversation', convId);
          }
        });

        socketRef.current.on('connected', (data: any) => {
          // Connection confirmed
        });

        socketRef.current.on('disconnect', (reason: string) => {
          setIsConnected(false);
          
          if (reason === 'io server disconnect' && socketRef.current) {
            // Server disconnected, reconnect manually
            socketRef.current.connect();
          }
        });

        socketRef.current.on('connect_error', (error: any) => {
          console.error('Socket connection error:', error);
          reconnectAttempts.current++;
          setConnectionError(`Connection error (attempt ${reconnectAttempts.current})`);
          
          if (reconnectAttempts.current >= 10) {
            setConnectionError('Unable to connect. Please check your connection and refresh.');
          }
        });

        socketRef.current.on('error', (error: any) => {
          console.error('Socket error:', error);
          toast({ 
            title: 'Error', 
            description: error.error || error.message || 'Socket error occurred',
            variant: 'destructive'
          });
        });

        // Ping/pong for connection health
        const pingInterval = setInterval(() => {
          try {
            if (socketRef.current?.connected) {
              socketRef.current.emit('ping');
            }
          } catch (err) {
            console.error('Ping error:', err);
          }
        }, 30000);

        socketRef.current.on('pong', (data: any) => {
          // Pong received
        });

        // Handle incoming messages
        socketRef.current.on('message', (raw: any) => {
          const msg = decryptIncoming(raw);
          
          setMessages((cur) => {
            if (!msg) return cur;

            // If a message with the server id already exists, update it
            if (msg.id && cur.some((m) => m.id === msg.id)) {
              const idxExist = cur.findIndex((m) => m.id === msg.id);
              const next = [...cur];
              next[idxExist] = { ...msg, delivery: 'delivered' };
              window.storage.saveMessage(next[idxExist]).catch(() => {});
              return next;
            }

            // Try to find optimistic entry by client_temp_id
            if (msg.client_temp_id) {
              const idx = cur.findIndex((m) => m.client_temp_id === msg.client_temp_id || m.id === msg.client_temp_id);
              if (idx !== -1) {
                const oldId = cur[idx].id;
                const next = [...cur];
                next[idx] = { ...msg, delivery: 'delivered' };
                window.storage.saveMessage(next[idx]).catch(() => {});
                // remove optimistic record if it had a different id
                if (oldId && oldId !== msg.id) {
                  window.storage.removeMessage(oldId).catch(() => {});
                }
                return next;
              }
            }

            // Fuzzy fallback: match by same user_id + content + sending status within a small time window
            const fuzzyIdx = cur.findIndex((m) => m.delivery === 'sending' && m.user_id === msg.user_id && m.content === msg.content && Math.abs(new Date(m.created_at).getTime() - new Date(msg.created_at).getTime()) < 5000);
            if (fuzzyIdx !== -1) {
              const oldId = cur[fuzzyIdx].id;
              const next = [...cur];
              next[fuzzyIdx] = { ...msg, delivery: 'delivered' };
              window.storage.saveMessage(next[fuzzyIdx]).catch(() => {});
              if (oldId && oldId !== msg.id) window.storage.removeMessage(oldId).catch(() => {});
              return next;
            }

            // Append new message (dedupe by id just in case)
            if (msg.id && cur.some((m) => m.id === msg.id)) return cur;
            window.storage.saveMessage({ ...msg, delivery: 'delivered' }).catch(() => {});
            return [...cur, { ...msg, delivery: 'delivered' }];
          });

          // Update conversations list
          if (msg.conversation_id) {
            setConversations((cs) => {
              const copy = [...cs];
              const idx = copy.findIndex(
                (x) => x.conversation && x.conversation.id === msg.conversation_id
              );

              if (idx !== -1) {
                copy[idx] = { ...copy[idx], last_message: msg };
                
                // Increment unread if not active conversation
                if ((selectedConversationId || conversationId) !== msg.conversation_id) {
                  copy[idx].unread = (copy[idx].unread || 0) + 1;
                }

                // Move to top
                const [item] = copy.splice(idx, 1);
                copy.unshift(item);
              } else {
                // New conversation
                copy.unshift({
                  conversation: { id: msg.conversation_id, participant_ids: [] },
                  last_message: msg,
                  unread: 1,
                });
              }

              return copy;
            });
          }

          // Auto-mark as read if it's from someone else
          if (msg.id && msg.user_id !== user?.id) {
            const s = socketRef.current;
            if (s?.connected && !messageReadEmittedRef.current.has(msg.id)) {
              s.emit('message_read', { message_id: msg.id });
              messageReadEmittedRef.current.add(msg.id);
            }
          }
        });

        // Acknowledgement for optimistic messages -> includes client_temp_id
        socketRef.current.on('message_sent', (ack: any) => {
          if (!ack) return;

          // Server may send the ack under different shapes. Support { data } and { message }.
          const clientTempId = ack.client_temp_id || ack.clientTempId || (ack.data && ack.data.client_temp_id) || (ack.message && ack.message.client_temp_id) || null;
          const rawMessage = ack.message || ack.data || ack;

          if (!rawMessage) return;

          const msg = decryptIncoming(rawMessage);

          setMessages((cur) => {
            // If message already exists by real id, update it
            if (msg.id && cur.some((m) => m.id === msg.id)) {
              const idxExist = cur.findIndex((m) => m.id === msg.id);
              const next = [...cur];
              next[idxExist] = { ...msg, delivery: 'delivered' };
              window.storage.saveMessage(next[idxExist]).catch(() => {});
              return next;
            }

            // Try to find optimistic entry by clientTempId
            if (clientTempId) {
              const idx = cur.findIndex((m) => m.client_temp_id === clientTempId || m.id === clientTempId);
              if (idx !== -1) {
                const oldId = cur[idx].id;
                const next = [...cur];
                next[idx] = { ...msg, delivery: 'delivered' };
                window.storage.saveMessage(next[idx]).catch(() => {});
                if (oldId && oldId !== msg.id) window.storage.removeMessage(oldId).catch(() => {});
                return next;
              }
            }

            // If no optimistic found, and no duplicate by id, append
            if (msg.id && cur.some((m) => m.id === msg.id)) return cur;
            window.storage.saveMessage({ ...msg, delivery: 'delivered' }).catch(() => {});
            return [...cur, { ...msg, delivery: 'delivered' }];
          });
        });

        socketRef.current.on('message_blocked', (ack: any) => {
          if (!ack) return;

          const clientTempId = ack.client_temp_id || ack.clientTempId || (ack.data && ack.data.client_temp_id) || null;
          const rawMessage = ack.data || ack.message || ack;
          const msg = decryptIncoming(rawMessage);

          setMessages((cur) => {
            const idx = clientTempId
              ? cur.findIndex((m) => m.client_temp_id === clientTempId || m.id === clientTempId)
              : -1;

            if (idx !== -1) {
              const next = [...cur];
              next[idx] = { ...msg, delivery: 'blocked' };
              window.storage.saveMessage(next[idx]).catch(() => {});
              return next;
            }

            window.storage.saveMessage({ ...msg, delivery: 'blocked' }).catch(() => {});
            return [...cur, { ...msg, delivery: 'blocked' }];
          });

          toast({
            title: 'Message held for review',
            description: ack.reason || msg.quarantine_reason || 'This message was not delivered because it triggered severe safety checks.',
            variant: 'destructive',
          });
        });

        // Handle message deletion
        socketRef.current.on('message_deleted', (data: any) => {
          const { message_id, conversation_id } = data;
          if (!message_id) return;

          // Remove from local messages state
          setMessages((cur) => cur.filter((m) => m.id !== message_id));

          // Remove from local storage
          try {
            window.storage.removeMessage(message_id).catch(() => {});
          } catch (e) {
            // Ignore storage error
          }

          // If it was from another user, show a notification
          if (data.user_id !== user?.id) {
            toast({
              title: 'Message deleted',
              description: 'A message in this conversation was deleted',
              duration: 3000
            });
          }
        });

        // Handle presence updates
        socketRef.current.on('presence', (p: any) => {
          setOnlineUsers((cur) => ({ ...cur, [p.user_id]: !!p.online }));
          
          // Show toast for important status changes
          if (p.username && p.online !== undefined) {
            const status = p.online ? 'online' : 'offline';
            toast({
              title: 'Status Update',
              description: `${p.username} is now ${status}`,
              duration: 2000
            });
          }
        });

        // Typing indicators
        socketRef.current.on('user_typing', (data: any) => {
          const { user_id, conversation_id } = data;
          if (!conversation_id || user_id === user?.id) return;
          
          setTypingUsers((cur) => {
            const copy = { ...cur };
            if (!copy[conversation_id]) copy[conversation_id] = new Set();
            copy[conversation_id].add(user_id);
            return copy;
          });
        });

        socketRef.current.on('user_stopped_typing', (data: any) => {
          const { user_id, conversation_id } = data;
          if (!conversation_id) return;
          
          setTypingUsers((cur) => {
            const copy = { ...cur };
            if (copy[conversation_id]) {
              copy[conversation_id].delete(user_id);
              if (copy[conversation_id].size === 0) {
                delete copy[conversation_id];
              }
            }
            return copy;
          });
        });

        // Group message received
        socketRef.current.on('group_message', (raw: any) => {
          if (!raw || !raw.group_id) return;
          const currentGroupId = groupId;
          if (!currentGroupId || currentGroupId === "undefined" || currentGroupId !== raw.group_id) return;

          const msg = decryptIncoming(raw);
          
          // Mark group message as read if from another user
          if (msg.id && msg.user_id !== user?.id) {
            if (socketRef.current?.connected && !messageReadEmittedRef.current.has(msg.id)) {
              socketRef.current.emit('message_read', { message_id: msg.id });
              messageReadEmittedRef.current.add(msg.id);
            }
          }
          
          setMessages((cur) => {
            if (cur.some((m) => m.id === msg.id)) return cur;
            return [...cur, msg];
          });
          try {
            window.storage.saveMessage(msg).catch(() => {});
          } catch (e) {
            // Non-critical
          }
        });

        // Group typing indicators
        socketRef.current.on('group_user_typing', (data: any) => {
          const { user_id, group_id } = data;
          if (!group_id || user_id === user?.id) return;
          
          const typingKey = `group:${group_id}`;
          setTypingUsers((cur) => {
            const copy = { ...cur };
            if (!copy[typingKey]) copy[typingKey] = new Set();
            copy[typingKey].add(user_id);
            return copy;
          });
        });

        socketRef.current.on('group_user_stopped_typing', (data: any) => {
          const { user_id, group_id } = data;
          if (!group_id) return;
          
          const typingKey = `group:${group_id}`;
          setTypingUsers((cur) => {
            const copy = { ...cur };
            if (copy[typingKey]) {
              copy[typingKey].delete(user_id);
              if (copy[typingKey].size === 0) {
                delete copy[typingKey];
              }
            }
            return copy;
          });
        });

        // Notification for messages when not in the conversation
        socketRef.current.on('new_message_notification', (data: any) => {
          const { message, sender, conversation_id } = data;
          const currentConvId = selectedConversationId || conversationId;
          
          // Only show notification if not already in this conversation
          if (currentConvId !== conversation_id) {
            toast({
              title: `New message from ${sender?.username || 'Unknown'}`,
              description: message?.content || 'You have a new message',
              duration: 5000
            });
          }
        });

        socketRef.current.on('moderation_alert', (event: any) => {
          const alert = event?.data;
          if (!alert) return;
          toast({
            title: 'Moderation alert',
            description: alert.content_preview || 'A harmful message has been flagged for review.',
            duration: 5000,
          });
        });

        // Conversation cleared handler
        socketRef.current.on('conversation_cleared', async (payload: any) => {
          try {
            const conversation_id = payload && payload.conversation_id;
            if (!conversation_id) return;
            // Remove from local storage
            await window.storage.clearConversation(conversation_id);
            // If currently viewing this conversation, clear messages from UI
            const cid = selectedConversationId || conversationId;
            if (cid === conversation_id) {
              setMessages([]);
            }
            // Update conversations list
            setConversations((prev) => prev.map((c) => (c.conversation && c.conversation.id === conversation_id ? { ...c, last_message: null, unread: 0 } : c)));
          } catch (err) {
            console.debug('conversation_cleared handler error', err);
          }
        });

      } catch (err) {
        console.error('Socket.io setup error:', err);
      }
    })();

    return () => {
      mounted = false;
      clearInterval(pollInterval);
      
      // Clear typing timeout
      if (typingTimeoutRef.current) {
        clearTimeout(typingTimeoutRef.current);
      }
      
      if (socketRef.current) {
        try {
          // Stop typing before disconnect
          handleTypingStop();
          socketRef.current.disconnect();
        } catch (e) {
          console.error('Socket disconnect error:', e);
        }
        socketRef.current = null;
      }
      
      setIsConnected(false);
    };
  }, [user, navigate, fetchConversations, fetchUserGroups, fetchMessages, conversationId, groupId, selectedConversationId, decryptIncoming, BACKEND_URL, handleTypingStop]);

  // Scroll to bottom when messages change
  useEffect(() => {
    scrollToBottom();
  }, [messages, scrollToBottom]);

  // Join/leave conversation or group room
  useEffect(() => {
    const socket = socketRef.current;
    if (!socket || (!conversationId && !groupId)) return;

    // Join appropriate room based on type
    if (groupId) {
      socket.emit('join_group', groupId);
    } else if (conversationId) {
      socket.emit('join_conversation', conversationId);
    }

    return () => {
      if (socket) {
        if (groupId) {
          socket.emit('leave_group', groupId);
        } else if (conversationId) {
          socket.emit('leave_conversation', conversationId);
        }
      }
    };
  }, [conversationId, groupId]);

  // Update selected conversation when route changes
  useEffect(() => {
    if ((conversationId || groupId) && (conversationId || groupId) !== selectedConversationId) {
      setSelectedConversationId(conversationId || groupId || null);
      if (conversationId || groupId) {
        fetchMessages(conversationId || groupId);
      }
    }
  }, [conversationId, groupId, selectedConversationId, fetchMessages]);

  // Handle send message (plain text + files)
  const handleSend = async () => {
    const hasContent = input.trim();
    const hasFiles = selectedFiles.length > 0;

    if ((!hasContent && !hasFiles) || !user || !isModelLoaded) return;

    const text = input.trim();

    // ===== DUPLICATE MESSAGE PREVENTION =====
    // Check if same message was sent within the last 2 seconds
    if (text && lastSentMessage && lastSentMessage.content === text) {
      const timeSinceLastSent = Date.now() - lastSentMessage.timestamp;
      if (timeSinceLastSent < 2000) {
        toast({
          variant: 'destructive',
          title: 'Duplicate Message',
          description: 'Please wait before sending the same message again.',
        });
        return;
      }
    }

    // ===== IMMEDIATE UI FEEDBACK =====
    // Clear input and set state synchronously for fast feedback
    setInput('');
    setIsAnalyzing(true);
    
    // Stop typing indicator
    handleTypingStop();

    // Defer the heavy work to next tick to avoid blocking the click handler
    // Analysis and uploads happen asynchronously after UI is updated
    Promise.resolve().then(async () => {
      try {
        // Toxicity warning for sender (only if there's text content)
        let analysis: any = { isAbusive: false, abuseScore: 0, severity: 'safe', emotions: [], abuseType: '' };
        if (text) {
          analysis = await analyzeMessage(text);
          if (analysis.isAbusive) {
            toast({
              title: '⚠️ Content Warning',
              description: 'Warning: Your message may contain toxic or harmful language. Please review it.',
              variant: 'destructive',
              duration: 5000,
            });
          }
        }

        const currentConvId = selectedConversationId || conversationId;
        const currentGroupId = groupId; // For group messages

        // Try to resolve recipient from local conversations state (1:1 expected)
        let recipientId: string | null = null;
        if (currentConvId && (!currentGroupId || currentGroupId === "undefined")) {
          const found = conversations.find((c: any) => c.conversation && c.conversation.id === currentConvId);
          if (found && Array.isArray(found.conversation.participant_ids)) {
            const others = found.conversation.participant_ids.filter((id: string) => id !== user.id);
            if (others.length === 1) recipientId = others[0];
          }
        }

        // Upload files if any
        let uploadedFilesData: any[] = [];
        if (selectedFiles.length > 0) {
          uploadedFilesData = await handleUploadFiles(selectedFiles);
        }

        // If we have uploaded files, send one message per file or group them
        // For simplicity, we'll send grouped messages if both text and files exist
        const filesToSend = uploadedFilesData;

        // Prepare payload with plaintext content and moderation metadata
        const payload: any = {
          conversation_id: currentConvId || null,
          recipient_id: recipientId || null,
          content: text || null,
          is_abusive: analysis.isAbusive,
          abuse_score: analysis.abuseScore,
          abuse_type: analysis.abuseType,
          severity: analysis.severity,
          emotions: analysis.emotions,
        };

        // Add first file to the message payload if exists
        if (filesToSend.length > 0) {
          const firstFile = filesToSend[0];
          payload.file_url = firstFile.file_url;
          payload.file_name = firstFile.file_name;
          payload.file_size = firstFile.file_size;
          payload.file_type = firstFile.file_type;
          // Include messageType from upload response (auto-detected as image/audio/file)
          payload.messageType = (firstFile as any).messageType || 'file';
        }

        // Create client_temp_id for optimistic reconciliation
        const clientTempId = `ct-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;

        // Record this message to prevent duplicates
        if (text) {
          setLastSentMessage({ content: text, timestamp: Date.now() });
        }

        // For group messages, emit via socket instead of HTTP
        if (currentGroupId) {
          const groupPayload = {
            group_id: currentGroupId,
            content: text || '',
            file_url: payload.file_url || undefined,
            file_name: payload.file_name || undefined,
            file_size: payload.file_size || undefined,
            file_type: payload.file_type || undefined,
            messageType: payload.messageType,
            client_temp_id: clientTempId,
          };
          if (socketRef.current?.connected) {
            socketRef.current.emit('send_group_message', groupPayload);
          } else {
            toast({ title: 'Error', description: 'Not connected to server. Please reconnect.' });
            setIsAnalyzing(false);
            return;
          }
        }

        // Optimistic UI update
        const localMsg: Message = {
          id: clientTempId,
          client_temp_id: clientTempId,
          delivery: 'sending',
          content: text || '',
          user_id: user.id,
          recipient_id: recipientId || undefined,
          conversation_id: currentConvId || undefined,
          group_id: currentGroupId || undefined,
          created_at: new Date().toISOString(),
          is_abusive: analysis.isAbusive,
          abuse_score: analysis.abuseScore,
          abuse_type: analysis.abuseType,
          severity: analysis.severity,
          emotions: analysis.emotions,
          file_url: payload.file_url,
          file_name: payload.file_name,
          file_size: payload.file_size,
          file_type: payload.file_type,
          messageType: payload.messageType,  // Include detected message type
          profiles: { username: (user as any)?.username || 'You' },
          read_by: [],
        };
        setMessages((cur) => [...cur, localMsg]);
        // persist optimistic message
        try {
          await window.storage.saveMessage(localMsg);
        } catch (e) {
          // Failed to save optimistic message
        }

        // Send via socket or HTTP (group messages only via socket)
        if (currentGroupId) {
          // Group messages sent via socket only (already emitted above)
          setIsAnalyzing(false);
          return;
        }

        const socket = socketRef.current;
        // add client_temp_id to payload so server can acknowledge and map
        payload.client_temp_id = clientTempId;

        if (socket?.connected) {
          socket.emit('send_message', payload);
        } else {
          const token = await window.storage.getItem('token');
          const url = currentConvId
            ? `${BACKEND_URL}/api/conversations/${currentConvId}/messages`
            : `${BACKEND_URL}/api/messages`;

          const res = await fetch(url, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              ...(token ? { Authorization: `Bearer ${token}` } : {}),
            },
            body: JSON.stringify(payload),
          });

          if (!res.ok) {
            toast({ title: 'Error', description: 'Failed to send message' });
          } else {
            const json = await res.json();
            if (json?.blocked && json?.data) {
              setMessages((cur) => cur.map((m) => (
                m.client_temp_id === clientTempId || m.id === clientTempId
                  ? { ...json.data, delivery: 'blocked' }
                  : m
              )));
              await window.storage.saveMessage({ ...json.data, delivery: 'blocked' });
              toast({
                title: 'Message held for review',
                description: json.data?.quarantine_reason || 'This message was not delivered because it triggered severe safety checks.',
                variant: 'destructive',
              });
            } else {
              await fetchMessages();
            }
          }
        }
      } catch (err) {
        console.error('Send error:', err);
        toast({ title: 'Error', description: 'Failed to send message' });
      } finally {
        setIsAnalyzing(false);
      }
    }).catch((err) => {
      console.error('Deferred send error:', err);
      setIsAnalyzing(false);
    });
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void handleSend();
    }
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    setSelectedFiles((prev) => [...prev, ...files]);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleUploadFiles = async (filesToUpload: File[]): Promise<Array<{ file_url: string; file_name: string; file_size: number; file_type: string; messageType?: string }>> => {
    const uploadedFiles = [];
    setIsUploadingFile(true);

    for (const file of filesToUpload) {
      try {
        const formData = new FormData();
        formData.append('file', file);

        const token = await window.storage.getItem('token');
        const res = await fetch(`${BACKEND_URL}/api/upload`, {
          method: 'POST',
          headers: token ? { Authorization: `Bearer ${token}` } : {},
          body: formData,
        });

        if (!res.ok) {
          toast({ title: 'Error', description: `Failed to upload ${file.name}` });
          continue;
        }

        const json = await res.json();
        if (json.success && json.data) {
          uploadedFiles.push(json.data);
          setUploadProgress((prev) => ({ ...prev, [file.name]: 100 }));
        }
      } catch (err) {
        console.error('File upload error:', err);
        toast({ title: 'Error', description: `Failed to upload ${file.name}` });
      }
    }

    setIsUploadingFile(false);
    setSelectedFiles([]);
    setUploadProgress({});
    return uploadedFiles;
  };

  const removeSelectedFile = (index: number) => {
    setSelectedFiles((prev) => prev.filter((_, i) => i !== index));
  };

  const handleVoiceRecordingComplete = async (audioBlob: Blob, duration: number) => {
    if (!user || !isModelLoaded) return;

    const currentConvId = selectedConversationId || conversationId;
    if (!currentConvId) {
      toast({ title: 'Error', description: 'Please select a conversation first' });
      return;
    }

    setShowVoiceRecorder(false);
    setIsAnalyzing(true);

    try {
      // Find recipient
      let recipientId: string | null = null;
      const found = conversations.find((c: any) => c.conversation && c.conversation.id === currentConvId);
      if (found && Array.isArray(found.conversation.participant_ids)) {
        const others = found.conversation.participant_ids.filter((id: string) => id !== user.id);
        if (others.length === 1) recipientId = others[0];
      }

      // Upload audio file
      const formData = new FormData();
      formData.append('file', audioBlob, 'voice-message.webm');

      const token = await window.storage.getItem('token');
      const uploadRes = await fetch(`${BACKEND_URL}/api/upload`, {
        method: 'POST',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: formData,
      });

      if (!uploadRes.ok) {
        toast({ title: 'Error', description: 'Failed to upload voice message' });
        setIsAnalyzing(false);
        return;
      }

      const uploadJson = await uploadRes.json();
      if (!uploadJson.success || !uploadJson.data) {
        toast({ title: 'Error', description: 'Failed to upload voice message' });
        setIsAnalyzing(false);
        return;
      }

      const audioData = uploadJson.data;
      
      // Validate audio data has required fields
      if (!audioData.file_url) {
        toast({ title: 'Error', description: 'Voice message upload incomplete: missing file URL' });
        setIsAnalyzing(false);
        return;
      }

      // Create message payload
      const clientTempId = `ct-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
      const payload: any = {
        conversation_id: currentConvId,
        recipient_id: recipientId,
        messageType: 'audio',
        file_url: audioData.file_url,
        file_name: audioData.file_name,
        file_size: audioData.file_size,
        file_type: audioData.file_type,
        audio_duration: duration,
        client_temp_id: clientTempId,
      };

      // Create optimistic local message
      const localMsg: Message = {
        id: clientTempId,
        client_temp_id: clientTempId,
        delivery: 'sending',
        content: '🎙️ Voice Message',
        user_id: user.id,
        recipient_id: recipientId,
        conversation_id: currentConvId,
        created_at: new Date().toISOString(),
        is_abusive: false,
        abuse_score: 0,
        abuse_type: '',
        severity: 'safe',
        emotions: [],
        messageType: 'audio',
        file_url: audioData.file_url,
        file_name: audioData.file_name,
        file_size: audioData.file_size,
        file_type: audioData.file_type,
        audio_duration: duration,
        profiles: { username: (user as any)?.username || 'You' },
        read_by: [],
      };

      setMessages((cur) => [...cur, localMsg]);

      try {
        await window.storage.saveMessage(localMsg);
      } catch (e) {
        // Failed to save optimistic message
      }

      // Send via socket or HTTP
      const socket = socketRef.current;
      if (socket?.connected) {
        socket.emit('send_message', payload);
      } else {
        const url = `${BACKEND_URL}/api/conversations/${currentConvId}/messages`;
        const res = await fetch(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify(payload),
        });

        if (!res.ok) {
          toast({ title: 'Error', description: 'Failed to send voice message' });
        }
      }
    } catch (err) {
      console.error('Voice message error:', err);
      toast({ title: 'Error', description: 'Failed to send voice message' });
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleConversationClick = async (convId: string, isGroup?: boolean) => {
    // Update UI immediately
    setSelectedConversationId(convId);
    setShowMobileChat(true); // Show chat on mobile
    
    // Navigate immediately for fast feedback
    if (isGroup) {
      navigate(`/chat/group/${convId}`);
    } else {
      navigate(`/chat/${convId}`);
      
      // For regular conversations, ensure it exists in backend
      // If it's a direct message, the conversation might not exist yet
      try {
        const token = await window.storage.getItem('token');
        const url = `${BACKEND_URL}/api/conversations/${convId}`;
        const res = await fetch(url, {
          headers: token ? { Authorization: `Bearer ${token}` } : {}
        });
        
        if (!res.ok) {
          // Conversation doesn't exist, try to create it
          // This will be handled when first message is sent
          console.warn('Conversation not found, will be created on first message');
        }
      } catch (err) {
        console.warn('Failed to verify conversation:', err);
      }
    }
    
    // Defer heavy message fetching to next tick
    Promise.resolve().then(() => fetchMessages(convId)).catch((err) => {
      console.error('Error fetching messages:', err);
    });
  };

  return (
    <div className="flex h-screen bg-background overflow-hidden">
      {/* Show loading state while auth is initializing */}
      {authLoading && !user && (
        <div className="w-full h-screen flex items-center justify-center bg-background">
          <div className="flex flex-col items-center gap-4">
            <div className="w-8 h-8 border-4 border-primary border-t-transparent rounded-full animate-spin" />
            <p className="text-muted-foreground">Loading your conversation...</p>
          </div>
        </div>
      )}
      
      {/* Main content - only show after user is loaded */}
      {!authLoading && (
        <>
      <div className="flex-1 flex flex-col max-w-full">
        {/* Header */}
        <div className="border-b border-border bg-card p-3 md:p-4 flex-shrink-0">
          <div className="flex items-center justify-between gap-2">
            {/* Left side - Logo and back button */}
            <div className="flex items-center gap-2 sm:gap-3 flex-shrink-0 min-w-0">
              {/* Back button on mobile when in chat view */}
              {showMobileChat && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="md:hidden p-2"
                  onClick={() => setShowMobileChat(false)}
                >
                  <ArrowLeft className="w-5 h-5" />
                </Button>
              )}
              
              <div className="p-1.5 md:p-2 rounded-lg bg-gradient-primary shadow-glow flex-shrink-0">
                <Shield className="w-5 h-5 md:w-6 md:h-6 text-primary-foreground" />
              </div>
              
              <div className="min-w-0 flex-1">
                <h1 className="text-base md:text-xl lg:text-2xl font-bold text-foreground truncate">
                  Safe Chat AI
                </h1>
                <p className="text-xs text-muted-foreground hidden lg:block">
                  {isModelLoaded ? 'Real-time moderation active' : 'Loading...'}
                </p>
              </div>
            </div>

            {/* Right side - Navigation */}
            <div className="flex items-center gap-1 sm:gap-2 flex-shrink-0">
              {/* Mobile menu button */}
              <Button
                variant="ghost"
                size="sm"
                className="md:hidden p-2"
                onClick={() => setShowMobileMenu(!showMobileMenu)}
              >
                {showMobileMenu ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
              </Button>

              {/* Desktop navigation */}
              <div className="hidden md:flex items-center gap-2">
                <Link to="/">
                  <Button variant="ghost" size="sm">
                    <Home className="w-4 h-4 mr-1" />
                    <span className="hidden lg:inline">Home</span>
                  </Button>
                </Link>
                <Link to="/dashboard">
                  <Button variant="ghost" size="sm">
                    <LayoutDashboard className="w-4 h-4 mr-1" />
                    <span className="hidden lg:inline">Dashboard</span>
                  </Button>
                </Link>
                <Link to="/ml-metrics">
                  <Button variant="ghost" size="sm">
                    <BarChart3 className="w-4 h-4 mr-1" />
                    <span className="hidden lg:inline">ML Metrics</span>
                  </Button>
                </Link>
                <Link to="/analyze">
                  <Button variant="ghost" size="sm">
                    <Zap className="w-4 h-4 mr-1" />
                    <span className="hidden lg:inline">Analyze</span>
                  </Button>
                </Link>
                <Button 
                  variant="ghost" 
                  size="sm"
                  onClick={() => {
                    if (user?.id) {
                      setSelectedUserProfile({ user_id: user.id, username: user.username || 'User' });
                      setShowUserProfile(true);
                    }
                  }}
                >
                  <User className="w-4 h-4 mr-1" />
                  <span className="hidden lg:inline">Profile</span>
                </Button>
                <Button variant="ghost" size="sm" onClick={signOut}>
                  <LogOut className="w-4 h-4 mr-1" />
                  <span className="hidden lg:inline">Sign Out</span>
                </Button>
              </div>
            </div>
          </div>

          {/* Mobile menu dropdown */}
          {showMobileMenu && (
            <div className="md:hidden mt-3 flex flex-col gap-2 border-t border-border pt-3">
              <Link to="/" onClick={() => setShowMobileMenu(false)}>
                <Button variant="ghost" size="sm" className="w-full justify-start">
                  <Home className="w-4 h-4 mr-2" />
                  Home
                </Button>
              </Link>
              <Link to="/dashboard" onClick={() => setShowMobileMenu(false)}>
                <Button variant="ghost" size="sm" className="w-full justify-start">
                  <LayoutDashboard className="w-4 h-4 mr-2" />
                  Dashboard
                </Button>
              </Link>
              <Link to="/ml-metrics" onClick={() => setShowMobileMenu(false)}>
                <Button variant="ghost" size="sm" className="w-full justify-start">
                  <BarChart3 className="w-4 h-4 mr-2" />
                  ML Metrics
                </Button>
              </Link>
              <Link to="/analyze" onClick={() => setShowMobileMenu(false)}>
                <Button variant="ghost" size="sm" className="w-full justify-start">
                  <Zap className="w-4 h-4 mr-2" />
                  Analyze
                </Button>
              </Link>
              <Link to="/profile" onClick={() => setShowMobileMenu(false)}>
                <Button variant="ghost" size="sm" className="w-full justify-start">
                  <User className="w-4 h-4 mr-2" />
                  Profile
                </Button>
              </Link>
              <Button
                variant="ghost"
                size="sm"
                className="w-full justify-start"
                onClick={() => {
                  setShowMobileMenu(false);
                  signOut();
                }}
              >
                <LogOut className="w-4 h-4 mr-2" />
                Sign Out
              </Button>
            </div>
          )}

          {/* Search - only show on conversation list view or desktop */}
          {(!showMobileChat || window.innerWidth >= 768) && (
            <div className="mt-3 flex gap-2">
              {/* Create Group Button */}
              <Button
                onClick={() => setShowGroupModal(true)}
                className="flex-shrink-0 bg-primary hover:bg-primary/90"
                title="Create a new group"
              >
                <Plus className="w-4 h-4 mr-2" />
                Group
              </Button>
              
              {/* View All Groups Button */}
              <Link to="/groups">
                <Button
                  variant="outline"
                  className="flex-shrink-0"
                  title="View all groups"
                >
                  <Users className="w-4 h-4 mr-2" />
                  Groups
                </Button>
              </Link>
              
              <div className="relative flex-1">
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" />
                  <Input
                    ref={searchInputRef}
                    placeholder="Search users or groups..."
                    aria-label="Search for users or groups"
                    aria-expanded={searchFocused && (searchResults.length > 0 || isSearching || searchError)}
                    aria-describedby={searchFocused ? 'search-hint' : undefined}
                    aria-autocomplete="list"
                    role="searchbox"
                    value={searchQuery}
                    onChange={(e: ChangeEvent<HTMLInputElement>) => {
                      setSearchQuery(e.target.value);
                      setSelectedSearchIndex(-1);
                    }}
                    onKeyDown={(e: React.KeyboardEvent<HTMLInputElement>) => {
                      if (e.key === 'Escape') {
                        e.preventDefault();
                        setSearchQuery('');
                        setSelectedSearchIndex(-1);
                        setSearchFocused(false);
                        return;
                      }

                      if (!searchFocused || searchResults.length === 0) return;

                      switch (e.key) {
                        case 'ArrowDown':
                          e.preventDefault();
                          setSelectedSearchIndex((prev) =>
                            prev < searchResults.length - 1 ? prev + 1 : 0
                          );
                          break;
                        case 'ArrowUp':
                          e.preventDefault();
                          setSelectedSearchIndex((prev) =>
                            prev > 0 ? prev - 1 : searchResults.length - 1
                          );
                          break;
                        case 'Enter':
                          e.preventDefault();
                          if (selectedSearchIndex >= 0 && searchResults[selectedSearchIndex]) {
                            const result = searchResults[selectedSearchIndex];
                            if (result.type === 'user') {
                              startConversationWith({
                                user_id: result.id,
                                username: result.name,
                                avatar_url: result.avatar_url
                              });
                            } else {
                              handleConversationClick(result.id, true);
                            }
                            setSearchQuery('');
                            setSelectedSearchIndex(-1);
                            setSearchFocused(false);
                          }
                          break;
                        case 'Tab':
                          setSearchFocused(false);
                          break;
                      }
                    }}
                    onFocus={() => setSearchFocused(true)}
                    onBlur={() => setTimeout(() => setSearchFocused(false), 100)}
                    className="w-full text-sm pl-10 pr-10 py-2.5 bg-background border border-input transition-all focus:border-primary focus:ring-1 focus:ring-primary/30"
                    autoComplete="off"
                  />
                  {isSearching && (
                    <div className="absolute right-3 top-1/2 -translate-y-1/2 flex items-center gap-1" aria-hidden="true">
                      <div className="w-4 h-4 border-2 border-primary border-t-transparent rounded-full animate-spin" />
                    </div>
                  )}
                  {searchQuery && !isSearching && (
                    <button
                      onClick={() => {
                        setSearchQuery('');
                        setSelectedSearchIndex(-1);
                        searchInputRef.current?.focus();
                      }}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
                      aria-label="Clear search"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>

              {/* Search Results Dropdown */}
              {searchFocused && (searchResults.length > 0 || isSearching || searchError) && (
                <div 
                  className="absolute z-50 mt-2 w-full left-0 right-0 bg-card border border-border rounded-lg shadow-2xl max-h-96 overflow-y-auto"
                  role="listbox"
                  aria-label="Search results"
                >
                  {isSearching ? (
                    <div className="p-6 text-center">
                      <div className="flex items-center justify-center gap-2">
                        <div className="w-5 h-5 border-2 border-primary border-t-transparent rounded-full animate-spin" />
                        <span className="text-sm text-muted-foreground">Searching...</span>
                      </div>
                    </div>
                  ) : searchError ? (
                    <div className="p-4 text-sm text-destructive text-center bg-destructive/10">
                      {searchError}
                    </div>
                  ) : searchResults.length > 0 ? (
                    <div className="py-2">
                      {(() => {
                        const users = searchResults.filter(r => r.type === 'user');
                        const groups = searchResults.filter(r => r.type === 'group');
                        
                        return (
                          <>
                            {/* Users Section */}
                            {users.length > 0 && (
                              <>
                                <div className="px-4 py-2 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                                  Users
                                </div>
                                {users.map((result, idx) => {
                                  const actualIndex = searchResults.indexOf(result);
                                  return (
                                    <div
                                      key={`${result.type}-${result.id}`}
                                      className={`px-3 py-2 cursor-pointer transition-colors border-l-4 ${
                                        selectedSearchIndex === actualIndex
                                          ? 'bg-emerald-50 dark:bg-emerald-950/40 border-l-emerald-500 bg-opacity-100'
                                          : 'hover:bg-accent/50 border-l-transparent'
                                      }`.trim()}
                                      onClick={() => {
                                        startConversationWith({
                                          user_id: result.id,
                                          username: result.name,
                                          avatar_url: result.avatar_url
                                        });
                                        setSearchQuery('');
                                        setSelectedSearchIndex(-1);
                                        setSearchFocused(false);
                                      }}
                                      onMouseEnter={() => setSelectedSearchIndex(actualIndex)}
                                      role="option"
                                      aria-selected={selectedSearchIndex === actualIndex}
                                      tabIndex={-1}
                                    >
                                      <div className="flex items-center justify-between gap-3 min-w-0">
                                        <div className="flex items-center gap-3 flex-1 min-w-0">
                                          <div className="w-9 h-9 rounded-full bg-gradient-to-br from-emerald-400 to-emerald-600 flex items-center justify-center text-sm font-bold text-white flex-shrink-0">
                                            {result.name?.[0]?.toUpperCase() || '?'}
                                          </div>
                                          <div className="flex-1 min-w-0">
                                            <div className="text-sm font-semibold text-foreground truncate">
                                              {result.name}
                                            </div>
                                            <div className="text-xs text-muted-foreground truncate">
                                              {result.email}
                                            </div>
                                          </div>
                                        </div>
                                        <span className="text-xs font-medium bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300 px-2.5 py-1 rounded-full whitespace-nowrap flex-shrink-0">
                                          User
                                        </span>
                                      </div>
                                    </div>
                                  );
                                })}
                              </>
                            )}

                            {/* Groups Section */}
                            {groups.length > 0 && (
                              <>
                                {users.length > 0 && <div className="my-1 border-t border-border/50" />}
                                <div className="px-4 py-2 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                                  Groups
                                </div>
                                {groups.map((result, idx) => {
                                  const actualIndex = searchResults.indexOf(result);
                                  return (
                                    <div
                                      key={`${result.type}-${result.id}`}
                                      className={`px-3 py-2 cursor-pointer transition-colors border-l-4 ${
                                        selectedSearchIndex === actualIndex
                                          ? 'bg-blue-50 dark:bg-blue-950/40 border-l-blue-500 bg-opacity-100'
                                          : 'hover:bg-accent/50 border-l-transparent'
                                      }`.trim()}
                                      onClick={() => {
                                        handleConversationClick(result.id, true);
                                        setSearchQuery('');
                                        setSelectedSearchIndex(-1);
                                        setSearchFocused(false);
                                      }}
                                      onMouseEnter={() => setSelectedSearchIndex(actualIndex)}
                                      role="option"
                                      aria-selected={selectedSearchIndex === actualIndex}
                                      tabIndex={-1}
                                    >
                                      <div className="flex items-center justify-between gap-3 min-w-0">
                                        <div className="flex items-center gap-3 flex-1 min-w-0">
                                          <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-blue-400 to-blue-600 flex items-center justify-center flex-shrink-0">
                                            <Users className="w-5 h-5 text-white" />
                                          </div>
                                          <div className="flex-1 min-w-0">
                                            <div className="text-sm font-semibold text-foreground truncate">
                                              {result.name}
                                            </div>
                                            <div className="flex items-center justify-between gap-2">
                                              {result.description ? (
                                                <div className="text-xs text-muted-foreground truncate">
                                                  {result.description}
                                                </div>
                                              ) : (
                                                <div className="text-xs text-muted-foreground/70">
                                                  No description
                                                </div>
                                              )}
                                              <div className="text-xs text-muted-foreground whitespace-nowrap">
                                                {result.member_count || 0} members
                                              </div>
                                            </div>
                                          </div>
                                        </div>
                                        <span className="text-xs font-medium bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300 px-2.5 py-1 rounded-full whitespace-nowrap flex-shrink-0">
                                          Group
                                        </span>
                                      </div>
                                    </div>
                                  );
                                })}
                              </>
                            )}
                          </>
                        );
                      })()}
                    </div>
                  ) : searchQuery ? (
                    <div className="p-6 text-center">
                      <div className="w-12 h-12 rounded-full bg-muted/50 flex items-center justify-center mx-auto mb-3">
                        <Search className="w-6 h-6 text-muted-foreground" />
                      </div>
                      <p className="text-sm font-medium text-foreground">No results found</p>
                      <p className="text-xs text-muted-foreground mt-1">
                        Try searching with a different username, email, or group name
                      </p>
                    </div>
                  ) : null}
                  {searchResults.length > 0 && !isSearching && (
                    <div className="px-3 py-2 border-t border-border/50 text-xs text-muted-foreground bg-muted/30 flex items-center justify-between">
                      <span>
                        {searchResults.length} result{searchResults.length !== 1 ? 's' : ''} found
                      </span>
                      <span className="text-xs text-muted-foreground/70">↓↑ to navigate • ⏎ to select</span>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Create Group Modal */}
          {showGroupModal && (
            <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
              <div className="bg-card border border-border rounded-lg shadow-xl max-w-md w-full">
                <div className="p-6">
                  <h2 className="text-xl font-bold mb-4">Create New Group</h2>
                  
                  {!user ? (
                    <div className="p-3 bg-yellow-500/10 border border-yellow-500/30 text-yellow-600 dark:text-yellow-400 rounded text-sm">
                      ⚠️ Please sign in first before creating a group.
                    </div>
                  ) : (
                    <>
                      {/* Group Name Input */}
                      <div className="mb-4">
                        <label className="block text-sm font-medium mb-2">
                          Group Name <span className="text-destructive">*</span>
                        </label>
                        <Input
                          placeholder="Enter group name (1-100 characters)"
                          value={groupForm.name}
                          onChange={(e) => {
                            const newName = e.target.value;
                            // Clear error when user starts typing
                            setGroupForm({ 
                              ...groupForm, 
                              name: newName,
                              error: groupForm.error && newName.trim().length === 0 ? groupForm.error : ''
                            });
                          }}
                          onBlur={() => {
                            const trimmedName = groupForm.name.trim();
                            if (trimmedName.length > 100) {
                              setGroupForm({ ...groupForm, error: 'Group name must be 100 characters or less' });
                            }
                          }}
                          maxLength={100}
                          className="w-full"
                          aria-label="Group name input"
                          aria-describedby="group-name-length"
                        />
                        <p className="text-xs text-muted-foreground mt-1" id="group-name-length">
                          {groupForm.name.length}/100
                        </p>
                      </div>
                      
                      {/* Group Description Input */}
                      <div className="mb-4">
                        <label className="block text-sm font-medium mb-2">
                          Description <span className="text-muted-foreground text-xs">(Optional)</span>
                        </label>
                        <textarea
                          placeholder="Enter group description (max 500 characters)"
                          value={groupForm.description}
                          onChange={(e) => {
                            const newDesc = e.target.value;
                            setGroupForm({ 
                              ...groupForm, 
                              description: newDesc,
                              error: groupForm.error && newDesc.trim().length === 500 && newDesc.length > 500 ? groupForm.error : ''
                            });
                          }}
                          onBlur={() => {
                            const trimmedDesc = groupForm.description.trim();
                            if (trimmedDesc.length > 500) {
                              setGroupForm({ ...groupForm, error: 'Description must be 500 characters or less' });
                            }
                          }}
                          maxLength={500}
                          className="w-full min-h-24 p-2 border border-border rounded-md bg-background text-foreground text-sm resize-none"
                          aria-label="Group description input"
                          aria-describedby="group-description-length"
                        />
                        <p className="text-xs text-muted-foreground mt-1" id="group-description-length">
                          {groupForm.description.length}/500
                        </p>
                      </div>
                      
                      {/* Error Message */}
                      {groupForm.error && (
                        <div className="mb-4 p-3 bg-destructive/10 border border-destructive/30 text-destructive rounded text-sm flex items-start gap-2">
                          <span className="flex-shrink-0 mt-0.5">⚠️</span>
                          <span>{groupForm.error}</span>
                        </div>
                      )}
                    </>
                  )}
                  
                  {/* Action Buttons */}
                  <div className="flex gap-2 justify-end mt-6">
                    <Button
                      variant="outline"
                      onClick={() => {
                        setShowGroupModal(false);
                        setGroupForm({ name: '', description: '', error: '', loading: false });
                      }}
                      disabled={groupForm.loading}
                    >
                      Close
                    </Button>
                    {user && (
                      <Button
                        onClick={handleCreateGroup}
                        disabled={!groupForm.name.trim() || groupForm.name.length > 100 || groupForm.description.length > 500 || groupForm.loading}
                        className="bg-primary hover:bg-primary/90"
                        aria-busy={groupForm.loading}
                      >
                        {groupForm.loading ? (
                          <>
                            <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin mr-2" />
                            Creating...
                          </>
                        ) : (
                          'Create Group'
                        )}
                      </Button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="flex flex-1 overflow-hidden">
          {/* Sidebar - Conversations List */}
          <div className={`
            w-full md:w-80 lg:w-96 
            border-r border-border 
            flex-shrink-0
            ${showMobileChat ? 'hidden md:flex' : 'flex'}
            flex-col
          `}>
            <div className="p-2 md:p-3 overflow-y-auto flex-1">
              {conversations.length === 0 && groups.length === 0 ? (
                <div className="p-6 md:p-8 text-center text-muted-foreground">
                  <p className="text-sm">No conversations or groups yet</p>
                  <p className="text-xs mt-2">Search for a user to start chatting or create a group</p>
                </div>
              ) : (
                <div className="space-y-2">
                  {/* Conversations Section */}
                  {conversations.length > 0 && (
                    <>
                      <div className="px-2 py-1.5">
                        <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Direct Messages</h3>
                      </div>
                      {conversations.map((c) => {
                        const conv = (c.conversation || {}) as any;
                        const last = c.last_message || null;
                        const others = (conv.participant_ids || []).filter((id: string) => id !== user?.id);
                        const otherUserId = others[0];
                        const isOnline = otherUserId && onlineUsers[otherUserId];
                        const name =
                          (c.participants?.[0]?.username) ||
                          (last?.profiles?.username) ||
                          (others[0] ? `User ${others[0].substring(0, 8)}` : 'Unknown');
                        const preview = last?.content ?? 'No messages yet';
                        const time = last?.created_at ? new Date(last.created_at).toLocaleTimeString() : '';
                        const isActive = selectedConversationId === conv.id;

                        return (
                          <div
                            key={conv.id}
                            className={`
                              p-3 md:p-4 rounded-lg cursor-pointer transition-all
                              touch-manipulation active:scale-98
                              ${isActive
                                ? 'bg-accent/30 border-2 border-primary shadow-sm'
                                : 'border border-border hover:bg-accent/10 active:bg-accent/20'
                              }
                            `}
                            onClick={() => handleConversationClick(conv.id)}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-3 flex-1 min-w-0">
                                <div className="relative flex-shrink-0">
                                  <div className="w-11 h-11 md:w-12 md:h-12 rounded-full bg-primary/20 flex items-center justify-center text-sm md:text-base font-semibold text-primary-foreground">
                                    {name.charAt(0).toUpperCase()}
                                  </div>
                                  {isOnline && (
                                    <div className="absolute bottom-0 right-0 w-3 h-3 md:w-3.5 md:h-3.5 bg-green-500 rounded-full border-2 border-card"></div>
                                  )}
                                </div>
                                <div className="flex-1 min-w-0">
                                  <div className="flex items-center gap-2 mb-0.5">
                                    <span className="font-semibold text-sm md:text-base truncate">{name}</span>
                                    {isOnline && (
                                      <span className="text-xs text-green-500 flex-shrink-0">●</span>
                                    )}
                                  </div>
                                  <div className="text-xs md:text-sm text-muted-foreground truncate">{preview}</div>
                                </div>
                              </div>
                              <div className="text-right flex-shrink-0 ml-2">
                                <div className="text-xs text-muted-foreground whitespace-nowrap">{time}</div>
                                {c.unread > 0 && (
                                  <div className="mt-1 inline-flex items-center justify-center bg-primary text-primary-foreground text-xs font-semibold px-2 py-0.5 rounded-full min-w-[20px]">
                                    {c.unread}
                                  </div>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </>
                  )}

                  {/* Groups Section */}
                  {groups.length > 0 && (
                    <>
                      {conversations.length > 0 && <div className="h-1" />}
                      <div className="px-2 py-1.5">
                        <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Groups</h3>
                      </div>
                      {groups.map((group) => {
                        const isActive = selectedConversationId === group.id && groupId === group.id;
                        const memberCount = group.member_count || 1;
                        const desc = group.description ? group.description.substring(0, 80) : 'No description';

                        return (
                          <div
                            key={group.id}
                            className={`
                              p-3 md:p-4 rounded-lg cursor-pointer transition-all
                              touch-manipulation active:scale-98
                              ${isActive
                                ? 'bg-accent/30 border-2 border-blue-500 shadow-sm'
                                : 'border border-border hover:bg-accent/10 active:bg-accent/20'
                              }
                            `}
                            onClick={() => handleConversationClick(group.id, true)}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-3 flex-1 min-w-0">
                                <div className="flex-shrink-0">
                                  <div className="w-11 h-11 md:w-12 md:h-12 rounded-full bg-blue-500/20 flex items-center justify-center">
                                    <Users className="w-6 h-6 text-blue-500" />
                                  </div>
                                </div>
                                <div className="flex-1 min-w-0">
                                  <div className="font-semibold text-sm md:text-base truncate text-blue-600 dark:text-blue-400">
                                    {group.name}
                                  </div>
                                  <div className="text-xs md:text-sm text-muted-foreground truncate">{desc}</div>
                                  <div className="text-xs text-muted-foreground mt-0.5">
                                    👥 {memberCount} member{memberCount !== 1 ? 's' : ''}
                                  </div>
                                </div>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Chat Area */}
          <div className={`
            flex-1 flex flex-col min-w-0
            ${showMobileChat ? 'flex' : 'hidden md:flex'}
          `}>
            {/* Chat header with actions */}
            <div className="flex items-center justify-between px-3 md:px-4 py-2 md:py-3 border-b border-border bg-card/50 flex-shrink-0">
              <div className="flex items-center gap-3 text-xs md:text-sm text-muted-foreground truncate">
                {selectedConversationId || conversationId ? (
                  (() => {
                    const currentConvId = selectedConversationId || conversationId;
                    const conv = conversations.find((c) => c.conversation?.id === currentConvId);
                    const conv_obj = conv?.conversation || {};
                    const otherUserIds = (conv_obj.participant_ids || []).filter((id: string) => id !== user?.id);
                    const peerId = otherUserIds[0] || '';
                    const peerUsername = conv?.participants?.[0]?.username || 'User';
                    
                    return peerId ? (
                      <button
                        onClick={() => {
                          setSelectedUserProfile({ user_id: peerId, username: peerUsername });
                          setShowUserProfile(true);
                        }}
                        className="flex items-center gap-2 hover:bg-accent/30 px-2 py-1 rounded transition-colors"
                      >
                        <div className="w-8 h-8 rounded-full bg-gradient-to-br from-blue-500 to-purple-500 flex items-center justify-center text-xs font-bold text-white flex-shrink-0">
                          {peerUsername?.charAt(0).toUpperCase() || 'U'}
                        </div>
                        <span className="font-medium text-foreground truncate">{peerUsername}</span>
                      </button>
                    ) : (
                      (() => {
                        const groupId = selectedConversationId || conversationId;
                        const currentGroup = groups.find((g) => g.id === groupId);
                        
                        return (
                          <button
                            onClick={() => {
                              setSelectedGroupDetails(currentGroup);
                              setShowGroupDetailsModal(true);
                              if (groupId) {
                                fetchGroupDetails(groupId);
                              }
                            }}
                            className="flex items-center gap-2 hover:bg-accent/30 px-2 py-1 rounded transition-colors"
                            title="View group details and members"
                          >
                            <div className="w-8 h-8 rounded-full bg-blue-500/20 flex items-center justify-center flex-shrink-0">
                              <Users className="w-5 h-5 text-blue-500" />
                            </div>
                            <span className="font-medium text-foreground truncate">{currentGroup?.name || 'Group Chat'}</span>
                          </button>
                        );
                      })()
                    );
                  })()
                ) : (
                  'No conversation selected'
                )}
              </div>
              {(selectedConversationId || conversationId) && (
                <div className="flex items-center gap-1 md:gap-2">
                  {(() => {
                    // Get the peer user ID and username from the current conversation
                    const currentConvId = selectedConversationId || conversationId;
                    const conv = conversations.find((c) => c.conversation?.id === currentConvId);
                    const conv_obj = conv?.conversation || {};
                    const otherUserIds = (conv_obj.participant_ids || []).filter((id: string) => id !== user?.id);
                    const peerId =otherUserIds[0] || '';
                    const peerUsername = conv?.participants?.[0]?.username || 'User';

                    return (
                      <VideoCallButton
                        peerId={peerId}
                        peerUsername={peerUsername}
                        conversationId={currentConvId || ''}
                        disabled={!peerId}
                      />
                    );
                  })()}

                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      // Audio call feature to be implemented
                      console.log('Audio call initiated');
                    }}
                    className="bg-green-600 hover:bg-green-700 text-white"
                    title="Start audio call"
                    disabled
                  >
                    <Phone className="w-4 h-4" />
                    <span className="hidden md:inline md:ml-1">Audio</span>
                  </Button>

                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={async () => {
                      const cid = selectedConversationId || conversationId;
                      if (!cid) return;
                      if (!confirm('Clear chat messages for this conversation? This cannot be undone.')) return;
                      try {
                        // Clear local DB entries for this conversation
                        await window.storage.clearConversation(cid);

                        // Clear UI messages for this conversation
                        setMessages([]);

                        // Update conversations list: clear last_message and unread count
                        setConversations((prev) =>
                          prev.map((c) =>
                            c.conversation && c.conversation.id === cid
                              ? { ...c, last_message: null, unread: 0 }
                              : c
                          )
                        );

                        // Notify backend to remove messages server-side (best-effort)
                        try {
                          const token = await window.storage.getItem('token');
                          const res = await fetch(`${BACKEND_URL}/api/conversations/${cid}/messages`, {
                            method: 'DELETE',
                            headers: {
                              'Content-Type': 'application/json',
                              ...(token ? { Authorization: `Bearer ${token}` } : {}),
                            },
                          });
                          if (!res.ok) {
                            // Backend delete failed (non-blocking)
                          }
                        } catch (err) {
                          // Backend delete failed (non-blocking)
                        }

                        // Emit socket event so other connected clients can react (best-effort)
                        try {
                          const s = socketRef.current;
                          if (s && s.connected) s.emit('clear_conversation', { conversation_id: cid });
                        } catch (err) {
                          // Socket emit failed (non-blocking)
                        }
                      } catch (e) {
                        console.error('Failed to clear conversation', e);
                        toast({ title: 'Error', description: 'Could not clear conversation' });
                      }
                    }}
                  >
                    <span className="hidden md:inline">Clear chat</span>
                    <span className="md:hidden">Clear</span>
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="ml-1 md:ml-2"
                    onClick={async () => {
                      const cid = selectedConversationId || conversationId;
                      if (!cid) return;
                      try {
                        // load messages from window.storage
                        const rows = await window.storage.getMessagesByConversation(cid);
                        if (!Array.isArray(rows) || rows.length === 0) {
                          toast({ title: 'Export', description: 'No messages to export for this conversation.' });
                          return;
                        }

                        // CSV header
                        const header = ['id', 'created_at', 'user_id', 'content', 'is_abusive', 'abuse_score', 'severity', 'emotions'];
                        const lines = [header.join(',')];
                        for (const m of rows) {
                          const em = (m.emotions && Array.isArray(m.emotions)) ? JSON.stringify(m.emotions).replace(/"/g, '""') : '';
                          const content = (m.content || '').replace(/"/g, '""');
                          const line = [`"${m.id}"`, `"${m.created_at || ''}"`, `"${m.user_id || ''}"`, `"${content}"`, `${m.is_abusive ? 1 : 0}`, `${m.abuse_score ?? ''}`, `"${m.severity ?? ''}"`, `"${em}"`].join(',');
                          lines.push(line);
                        }

                        const csv = lines.join('\n');
                        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
                        const url = URL.createObjectURL(blob);
                        const a = document.createElement('a');
                        a.href = url;
                        const filename = `conversation-${cid}.csv`;
                        a.download = filename;
                        document.body.appendChild(a);
                        a.click();
                        a.remove();
                        URL.revokeObjectURL(url);
                        toast({ title: 'Export', description: `Downloaded ${rows.length} messages to ${filename}` });
                      } catch (err) {
                        console.error('Export failed', err);
                        toast({ title: 'Export failed', description: String(err) });
                      }
                    }}
                  >
                    <DownloadCloud className="w-4 h-4 md:mr-2" />
                    <span className="hidden md:inline">Export</span>
                  </Button>
                </div>
              )}
            </div>

            {/* Messages ScrollArea */}
            <ScrollArea className="flex-1 p-2 md:p-4" ref={scrollRef}>
              <div className="space-y-3 md:space-y-4 max-w-4xl mx-auto">
                {messages.length === 0 ? (
                  <Card className="p-6 md:p-8 text-center border-dashed">
                    {groupId ? (
                      <>
                        <Users className="w-12 h-12 md:w-16 md:h-16 mx-auto mb-3 md:mb-4 text-primary opacity-50" />
                        <h2 className="text-base md:text-xl font-semibold mb-2">Start Group Conversation</h2>
                        <p className="text-xs md:text-sm text-muted-foreground">
                          Be the first to message in this group!
                        </p>
                      </>
                    ) : (
                      <>
                        <Shield className="w-12 h-12 md:w-16 md:h-16 mx-auto mb-3 md:mb-4 text-primary opacity-50" />
                        <h2 className="text-base md:text-xl font-semibold mb-2">Start a Safe Conversation</h2>
                        <p className="text-xs md:text-sm text-muted-foreground">
                          Messages will be analyzed in real-time for abuse detection and emotion recognition.
                        </p>
                      </>
                    )}
                  </Card>
                ) : (
                  messages.map((message) => (
                    <div key={message.id} className="animate-slide-up">
                      <Card className="p-3 md:p-4 bg-card border-border">
                        <div className="flex items-start gap-2 md:gap-3">
                          <div className="w-9 h-9 md:w-10 md:h-10 rounded-full bg-gradient-primary flex items-center justify-center text-xs md:text-sm font-semibold text-primary-foreground flex-shrink-0">
                            {(((message.profiles && message.profiles.username) || (message.user_id === user?.id ? 'You' : (message.user_id ? `User ${message.user_id.substring(0, 8)}` : 'Unknown'))).charAt && ((message.profiles && message.profiles.username) || (message.user_id === user?.id ? 'You' : (message.user_id ? `User ${message.user_id.substring(0, 8)}` : 'Unknown'))).charAt(0).toUpperCase()) || '?'}
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 mb-1">
                              <span className="font-semibold text-sm md:text-base text-foreground truncate">
                                {(message.profiles && message.profiles.username) || (message.user_id === user?.id ? 'You' : (message.user_id ? `User ${message.user_id.substring(0, 8)}` : 'Unknown'))}
                              </span>
                              <span className="text-xs text-muted-foreground flex-shrink-0">
                                {new Date(message.created_at).toLocaleTimeString()}
                              </span>
                            </div>
                            {message.content && (
                              <p className="text-sm md:text-base text-foreground mb-2 md:mb-3 break-words leading-relaxed">{message.content}</p>
                            )}
                            {/* Audio Message Player */}
                            {message.messageType === 'audio' && message.file_url && (
                              <div className="mb-2 md:mb-3">
                                <AudioPlayer
                                  src={message.file_url}
                                  duration={message.audio_duration || 0}
                                  waveform={message.audio_waveform}
                                  fileName={message.file_name}
                                />
                              </div>
                            )}
                            {/* Image Message */}
                            {message.messageType === 'image' && message.file_url && (
                              <div className="mb-2 md:mb-3">
                                <a
                                  href={message.file_url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-block"
                                >
                                  <img
                                    src={message.file_url}
                                    alt={message.file_name || 'Attachment'}
                                    className="max-w-xs md:max-w-sm rounded-md border border-border hover:opacity-80 transition-opacity"
                                  />
                                </a>
                              </div>
                            )}
                            {/* File/Document Message */}
                            {message.messageType === 'file' && message.file_url && (
                              <div className="mb-2 md:mb-3">
                                <a
                                  href={message.file_url}
                                  download={message.file_name}
                                  className="inline-flex items-center gap-2 px-3 py-2 bg-accent/10 border border-border rounded-md hover:bg-accent/20 transition-colors"
                                >
                                  <FileText className="w-4 h-4 text-muted-foreground" />
                                  <div className="flex flex-col gap-0.5">
                                    <span className="text-xs md:text-sm font-medium text-foreground truncate max-w-[200px]">
                                      {message.file_name || 'Document'}
                                    </span>
                                    {message.file_size && (
                                      <span className="text-xs text-muted-foreground">
                                        {(message.file_size / 1024 / 1024).toFixed(2)} MB
                                      </span>
                                    )}
                                  </div>
                                </a>
                              </div>
                            )}
                            {/* Legacy file_url support (backward compatibility) */}
                            {!message.messageType && message.file_url && (
                              <div className="mb-2 md:mb-3">
                                {message.file_type && message.file_type.startsWith('image/') ? (
                                  <a
                                    href={message.file_url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-block"
                                  >
                                    <img
                                      src={message.file_url}
                                      alt={message.file_name || 'Attachment'}
                                      className="max-w-xs md:max-w-sm rounded-md border border-border hover:opacity-80 transition-opacity"
                                    />
                                  </a>
                                ) : (
                                  <a
                                    href={message.file_url}
                                    download={message.file_name}
                                    className="inline-flex items-center gap-2 px-3 py-2 bg-accent/10 border border-border rounded-md hover:bg-accent/20 transition-colors"
                                  >
                                    <FileText className="w-4 h-4 text-muted-foreground" />
                                    <div className="flex flex-col gap-0.5">
                                      <span className="text-xs md:text-sm font-medium text-foreground truncate max-w-[200px]">
                                        {message.file_name || 'Document'}
                                      </span>
                                      {message.file_size && (
                                        <span className="text-xs text-muted-foreground">
                                          {(message.file_size / 1024 / 1024).toFixed(2)} MB
                                        </span>
                                      )}
                                    </div>
                                  </a>
                                )}
                              </div>
                            )}
                            <div className="mt-2 flex flex-wrap gap-2">
                              {/* Download button for files and voice messages */}
                              {(message.messageType === 'audio' || message.messageType === 'file' || message.messageType === 'image' || message.file_url) && (
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  className="h-8 text-xs"
                                  onClick={() => {
                                    downloadFile(message.file_url, message.file_name || getFileNameFromUrl(message.file_url));
                                  }}
                                >
                                  <Download className="w-3 h-3 md:mr-1.5" />
                                  <span className="hidden sm:inline">Download</span>
                                </Button>
                              )}
                              
                              {/* Delete button for message creator only */}
                              {message.user_id === user?.id && (
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  className="h-8 text-xs hover:text-destructive"
                                  onClick={async () => {
                                    if (!confirm('Delete this message? This cannot be undone.')) return;
                                    try {
                                      const result = await deleteMessage(message.id);
                                      if (result.ok) {
                                        // Remove from local UI
                                        setMessages((cur) => cur.filter((m) => m.id !== message.id));
                                        // Remove from local storage
                                        try {
                                          await window.storage.removeMessage(message.id);
                                        } catch (e) {
                                          // Ignore storage error
                                        }
                                        toast({ title: 'Deleted', description: 'Message deleted successfully' });
                                      } else {
                                        toast({ 
                                          title: 'Error', 
                                          description: result.error || 'Could not delete message',
                                          variant: 'destructive'
                                        });
                                      }
                                    } catch (err) {
                                      console.error('Delete error', err);
                                      toast({ 
                                        title: 'Error', 
                                        description: 'Could not delete message',
                                        variant: 'destructive'
                                      });
                                    }
                                  }}
                                >
                                  <Trash2 className="w-3 h-3 md:mr-1.5" />
                                  <span className="hidden sm:inline">Delete</span>
                                </Button>
                              )}
                              
                              {!(message.flagged || message.is_flagged || (message.user_reports || 0) > 0) && (
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  className="h-8 text-xs"
                                  onClick={async () => {
                                    try {
                                      const token = await window.storage.getItem('token');
                                      const res = await fetch(`${BACKEND_URL}/api/messages/${message.id}/flag`, {
                                        method: 'POST',
                                        headers: {
                                          'Content-Type': 'application/json',
                                          ...(token ? { Authorization: `Bearer ${token}` } : {}),
                                        },
                                        body: JSON.stringify({ reason: 'user_report' }),
                                      });
                                      if (res.ok) {
                                        const json = await res.json();
                                        toast({ title: 'Flagged', description: 'Message sent to moderation' });
                                        setMessages((cur) => cur.map((m) => (m.id === message.id ? {
                                          ...m,
                                          ...(json?.data || {}),
                                          flagged: true,
                                          is_flagged: true,
                                          moderation_status: 'flagged',
                                          review_status: 'pending_review',
                                          user_reports: (m.user_reports || 0) + 1,
                                        } : m)));
                                      } else {
                                        toast({ title: 'Error', description: 'Could not flag message' });
                                      }
                                    } catch (err) {
                                      console.error('Flag error', err);
                                      toast({ title: 'Error', description: 'Could not flag message' });
                                    }
                                  }}
                                >
                                  <Flag className="w-3 h-3 md:mr-1.5" />
                                  <span className="hidden sm:inline">Flag</span>
                                </Button>
                              )}
                              {(message.flagged || message.is_flagged || (message.user_reports || 0) > 0) && (
                                <div className="text-xs text-muted-foreground px-2 py-1">Flagged</div>
                              )}
                            </div>
                            {message.delivery === 'sending' && (
                              <div className="text-xs text-muted-foreground mb-2">Sending…</div>
                            )}
                            {message.delivery === 'blocked' && (
                              <div className="text-xs text-destructive mb-2">
                                Blocked for review: {message.quarantine_reason || 'This message was not delivered.'}
                              </div>
                            )}
                            {message.content === '(encrypted message)' && (
                              <div className="text-xs text-muted-foreground mt-1">
                                This message is encrypted. If you have your private key, import it in your <a href="/profile" className="underline">Profile</a> to decrypt it locally.
                              </div>
                            )}
                            <ToxicityDisplay
                              isAbusive={message.is_abusive}
                              score={message.abuse_score}
                              severity={message.severity}
                              abuseType={message.abuse_type}
                              emotions={message.emotions}
                              isSender={message.user_id === user?.id}
                              messageContent={message.content}
                            />
                            {Array.isArray(message.read_by) && message.read_by.length > 0 && (
                              <div className="text-xs text-muted-foreground mt-2">
                                Read by:{' '}
                                {message.read_by
                                  .map((r) => (r.user_id === user?.id ? 'You' : r.user_id.substring(0, 8)))
                                  .join(', ')}
                              </div>
                            )}
                          </div>
                        </div>
                      </Card>
                    </div>
                  ))
                )}
                {isAnalyzing && (
                  <Card className="p-4 bg-card/50 border-dashed animate-pulse">
                    <div className="flex items-center gap-2 text-muted-foreground">
                      <div className="w-2 h-2 rounded-full bg-accent animate-pulse" />
                      <span className="text-sm">Analyzing message...</span>
                    </div>
                  </Card>
                )}
              </div>
            </ScrollArea>

            {/* Message Input */}
            <div className="border-t border-border bg-card p-2 md:p-4 flex-shrink-0">
              {/* Selected files preview */}
              {selectedFiles.length > 0 && (
                <div className="max-w-4xl mx-auto mb-2 p-2 bg-accent/10 rounded-lg border border-border">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-semibold text-foreground">
                      {selectedFiles.length} file(s) selected
                    </span>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-6 w-6 p-0"
                      onClick={() => setSelectedFiles([])}
                    >
                      <CloseIcon className="w-3 h-3" />
                    </Button>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {selectedFiles.map((file, index) => (
                      <div key={index} className="flex items-center gap-1 bg-card px-2 py-1 rounded text-xs">
                        <FileText className="w-3 h-3 text-muted-foreground" />
                        <span className="truncate max-w-[150px]" title={file.name}>
                          {file.name}
                        </span>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-4 w-4 p-0 ml-1"
                          onClick={() => removeSelectedFile(index)}
                        >
                          <CloseIcon className="w-3 h-3" />
                        </Button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
              <div className="max-w-4xl mx-auto flex gap-1.5 md:gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  onChange={handleFileSelect}
                  className="hidden"
                  accept="image/*,.pdf,.doc,.docx,.txt,.csv,.xlsx,.xls"
                />
                <Button
                  size="sm"
                  variant="outline"
                  className="h-10 w-10 md:w-10 p-0 flex-shrink-0"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={!isModelLoaded || !(selectedConversationId || conversationId) || isUploadingFile}
                  title="Attach files (images, documents)"
                >
                  <Paperclip className="w-4 h-4 md:w-5 md:h-5" />
                </Button>
                  <Input
                  value={input}
                  onChange={(e: ChangeEvent<HTMLInputElement>) => {
                    const v = e.target.value.slice(0, MAX_CHARS);
                    setInput(v);
                    setRemainingChars(MAX_CHARS - v.length);
                    
                    // Trigger typing indicator
                    if (v.length > 0) {
                      handleTypingStart();
                    } else {
                      handleTypingStop();
                    }
                  }}
                  onKeyDown={handleKeyDown}
                  onBlur={() => {
                    // Stop typing when user leaves input
                    handleTypingStop();
                  }}
                  placeholder={
                    selectedConversationId || conversationId
                      ? 'Type a message...'
                      : 'Select a conversation'
                  }
                  className="flex-1 bg-background border-border text-foreground text-sm md:text-base h-10 md:h-10"
                  disabled={!isModelLoaded || !(selectedConversationId || conversationId)}
                />
                <Button
                  size="sm"
                  variant="outline"
                  className="h-10 w-10 md:w-10 p-0 flex-shrink-0"
                  onClick={() => setShowVoiceRecorder(true)}
                  disabled={!isModelLoaded || !(selectedConversationId || conversationId) || isAnalyzing}
                  title="Record voice message"
                >
                  <Mic className="w-4 h-4 md:w-5 md:h-5" />
                </Button>
                <Button
                  onClick={handleSend}
                  disabled={
                    (!input.trim() && selectedFiles.length === 0) ||
                    isAnalyzing ||
                    !isModelLoaded ||
                    !(selectedConversationId || conversationId || groupId) ||
                    isUploadingFile
                  }
                  className="bg-gradient-primary text-primary-foreground shadow-glow hover:shadow-none transition-all h-10 w-10 md:h-10 md:w-10 p-0 flex-shrink-0"
                >
                  <Send className="w-4 h-4 md:w-5 md:h-5" />
                </Button>
              </div>
              <div className="max-w-4xl mx-auto flex items-center justify-between mt-1.5 md:mt-2 text-xs">
                <div className="text-muted-foreground truncate">{remainingChars} chars</div>
                <div className="flex items-center gap-2 flex-shrink-0">
                  {!isConnected && (
                    <div className="flex items-center gap-1 text-red-500">
                      <div className="w-1.5 h-1.5 md:w-2 md:h-2 rounded-full bg-red-500 animate-pulse" />
                      <span className="hidden sm:inline">{connectionError || 'Disconnected'}</span>
                    </div>
                  )}
                  {isConnected && (
                    <div className="flex items-center gap-1 text-green-500">
                      <div className="w-1.5 h-1.5 md:w-2 md:h-2 rounded-full bg-green-500" />
                      <span className="hidden sm:inline">Connected</span>
                    </div>
                  )}
                </div>
              </div>
              
              {/* Typing indicator */}
              {(() => {
                const convId = selectedConversationId || conversationId;
                const currentGroupId = groupId;
                const typingKey = (currentGroupId && currentGroupId !== "undefined") ? `group:${currentGroupId}` : convId;
                const typingInConv = typingKey && typingUsers[typingKey];
                if (typingInConv && typingInConv.size > 0) {
                  const names = Array.from(typingInConv).map(id => {
                    if (currentGroupId && currentGroupId !== "undefined") {
                      return `User ${id.substring(0, 8)}`;
                    } else {
                      const conv = conversations.find(c => c.conversation.id === convId);
                      const participant = conv?.participants?.find(p => p.user_id === id);
                      return participant?.username || `User ${id.substring(0, 8)}`;
                    }
                  }).join(', ');
                  
                  return (
                    <div className="max-w-4xl mx-auto text-xs text-muted-foreground mt-2 flex items-center gap-2">
                      <div className="flex gap-1">
                        <div className="w-2 h-2 rounded-full bg-primary animate-bounce" style={{ animationDelay: '0ms' }} />
                        <div className="w-2 h-2 rounded-full bg-primary animate-bounce" style={{ animationDelay: '150ms' }} />
                        <div className="w-2 h-2 rounded-full bg-primary animate-bounce" style={{ animationDelay: '300ms' }} />
                      </div>
                      <span>{names} {typingInConv.size === 1 ? 'is' : 'are'} typing...</span>
                    </div>
                  );
                }
                return null;
              })()}
            </div>
          </div>
        </div>
      </div>

      {/* Voice Recorder Modal */}
      {showVoiceRecorder && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <Card className="w-full max-w-md p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-semibold">Record Voice Message</h2>
              <Button
                variant="ghost"
                size="sm"
                className="h-6 w-6 p-0"
                onClick={() => setShowVoiceRecorder(false)}
              >
                <X className="w-4 h-4" />
              </Button>
            </div>
            <VoiceRecorder
              onRecordingComplete={handleVoiceRecordingComplete}
              onCancel={() => setShowVoiceRecorder(false)}
            />
          </Card>
        </div>
      )}
      
      {/* User Profile Modal */}
      {selectedUserProfile?.user_id && (
        <UserProfileModal
          userId={selectedUserProfile.user_id}
          isOpen={showUserProfile}
          onClose={() => {
            setShowUserProfile(false);
            setSelectedUserProfile(null);
          }}
        />
      )}

      {/* Group Details Modal */}
      {showGroupDetailsModal && selectedGroupDetails && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-card border border-border rounded-lg shadow-xl max-w-2xl w-full max-h-[80vh] overflow-y-auto">
            {/* Modal Header */}
            <div className="sticky top-0 flex items-center justify-between p-6 border-b border-border bg-card">
              <h2 className="text-xl font-bold">Group Details</h2>
              <button
                onClick={() => setShowGroupDetailsModal(false)}
                className="text-muted-foreground hover:text-foreground transition-colors"
              >
                ✕
              </button>
            </div>

            {/* Modal Content */}
            <div className="p-6">
              {loadingGroupMembers ? (
                <div className="flex items-center justify-center py-8">
                  <div className="w-5 h-5 border-2 border-primary border-t-transparent rounded-full animate-spin" />
                </div>
              ) : (
                <>
                  {/* Group Info Section */}
                  {!isEditingGroup ? (
                    <div className="mb-6">
                      <div className="flex items-start gap-4">
                        <div className="w-16 h-16 rounded-full bg-blue-500/20 flex items-center justify-center flex-shrink-0">
                          <Users className="w-8 h-8 text-blue-500" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <h3 className="text-2xl font-bold text-foreground">{selectedGroupDetails.name}</h3>
                              <p className="text-sm text-muted-foreground mt-1">
                                {selectedGroupDetails.description || 'No description'}
                              </p>
                            </div>

                            {/* Check if current user is owner */}
                            {groupMembers.find((m: any) => (m.user_id === user?.id || m.userId === user?.id) && m.role?.toLowerCase() === 'owner') && (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => handleEditGroupClick(selectedGroupDetails)}
                              >
                                Edit
                              </Button>
                            )}
                          </div>

                          <div className="flex items-center gap-4 mt-3 text-sm text-muted-foreground">
                            <span>👥 {groupMembers.length} member{groupMembers.length !== 1 ? 's' : ''}</span>
                            {selectedGroupDetails.created_at && (
                              <span>
                                📅 Created {new Date(selectedGroupDetails.created_at).toLocaleDateString()}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="mb-6 p-4 border border-border rounded-lg bg-accent/5">
                      <h4 className="font-semibold mb-4">Edit Group Details</h4>
                      <div className="space-y-3">
                        <div>
                          <label className="text-sm font-medium mb-1 block">Group Name</label>
                          <Input
                            value={groupEditForm.name}
                            onChange={(e) => setGroupEditForm({ ...groupEditForm, name: e.target.value })}
                            placeholder="Enter group name"
                            disabled={savingGroupEdit}
                          />
                        </div>
                        <div>
                          <label className="text-sm font-medium mb-1 block">Description</label>
                          <Input
                            value={groupEditForm.description}
                            onChange={(e) => setGroupEditForm({ ...groupEditForm, description: e.target.value })}
                            placeholder="Enter group description (optional)"
                            disabled={savingGroupEdit}
                          />
                        </div>
                        <div className="flex gap-2 justify-end pt-2">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => setIsEditingGroup(false)}
                            disabled={savingGroupEdit}
                          >
                            Cancel
                          </Button>
                          <Button
                            size="sm"
                            onClick={handleSaveGroupEdit}
                            disabled={savingGroupEdit}
                          >
                            {savingGroupEdit ? 'Saving...' : 'Save'} 
                          </Button>
                        </div>
                      </div>
                    </div>
                  )}

                  <div className="border-t border-border pt-6">
                    <div className="flex items-center justify-between mb-4">
                      <h4 className="font-semibold">Members</h4>
                      {(groupMembers.find((m: any) => (m.user_id === user?.id || m.userId === user?.id) && m.role?.toLowerCase() === 'owner') ||
                        groupMembers.find((m: any) => (m.user_id === user?.id || m.userId === user?.id) && m.role?.toLowerCase() === 'admin')) && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => setShowAddMemberModal(true)}
                        >
                          <Plus className="w-4 h-4 mr-1" />
                          Add Member
                        </Button>
                      )}
                    </div>
                    {groupMembers.length > 0 ? (
                      <div className="space-y-2">
                        {groupMembers.map((member: any) => {
                          const roleBgColor = 
                            member.role === 'Owner' ? 'bg-red-100 dark:bg-red-900 text-red-700 dark:text-red-200' :
                            member.role === 'Admin' ? 'bg-yellow-100 dark:bg-yellow-900 text-yellow-700 dark:text-yellow-200' :
                            'bg-blue-100 dark:bg-blue-900 text-blue-700 dark:text-blue-200';

                          // Determine current user's role in this group
                          const currentUserMember = groupMembers.find((m: any) => m.user_id === user?.id || m.userId === user?.id);
                          const currentUserRole = currentUserMember?.role?.toLowerCase() || 'member';
                          
                          // Check if we can show action buttons
                          const isOwner = currentUserRole === 'owner';
                          const isAdmin = currentUserRole === 'admin';
                          const isMyself = member.user_id === user?.id || member.userId === user?.id;
                          const memberIsOwner = member.role?.toLowerCase() === 'owner';
                          const memberIsAdmin = member.role?.toLowerCase() === 'admin';
                          
                          // Determine which actions are available
                          const canRemove = !isMyself && !memberIsOwner && (isOwner || (isAdmin && !memberIsAdmin));
                          const canPromote = !isMyself && !memberIsOwner && !memberIsAdmin && isOwner;
                          const canDemote = !isMyself && memberIsAdmin && isOwner;
                          
                          return (
                            <div
                              key={member.user_id || member.id}
                              className="flex items-center justify-between p-3 rounded-lg bg-accent/5 border border-accent/10 hover:bg-accent/10 transition-colors"
                            >
                              <div className="flex items-center gap-3 flex-1 min-w-0">
                                <div className="w-8 h-8 rounded-full bg-gradient-to-br from-blue-400 to-purple-400 flex items-center justify-center text-xs font-bold text-white flex-shrink-0">
                                  {(member.username || member.name)?.charAt(0).toUpperCase() || 'U'}
                                </div>
                                <div className="flex-1 min-w-0">
                                  <p className="font-medium text-sm truncate text-foreground">
                                    {member.username || member.name}
                                    {isMyself && <span className="text-xs text-muted-foreground ml-1">(You)</span>}
                                  </p>
                                  <p className="text-xs text-muted-foreground truncate">
                                    {member.email || 'No email'}
                                  </p>
                                </div>
                              </div>
                              
                              <div className="flex items-center gap-2 flex-shrink-0 ml-2">
                                <span className={`text-xs font-semibold px-3 py-1 rounded whitespace-nowrap ${roleBgColor}`}>
                                  {member.role}
                                </span>
                                
                                {/* Action Buttons */}
                                {(canRemove || canPromote || canDemote) && (
                                  <div className="flex gap-1">
                                    {canPromote && (
                                      <Button
                                        size="sm"
                                        variant="outline"
                                        className="h-7 px-2 text-xs"
                                        onClick={() => handlePromoteAdmin(selectedGroupDetails?.id, member.user_id || member.userId)}
                                      >
                                        Promote
                                      </Button>
                                    )}
                                    {canDemote && (
                                      <Button
                                        size="sm"
                                        variant="outline"
                                        className="h-7 px-2 text-xs"
                                        onClick={() => handleDemoteAdmin(selectedGroupDetails?.id, member.user_id || member.userId)}
                                      >
                                        Demote
                                      </Button>
                                    )}
                                    {canRemove && (
                                      <Button
                                        size="sm"
                                        variant="destructive"
                                        className="h-7 px-2 text-xs"
                                        onClick={() => handleRemoveMember(selectedGroupDetails?.id, member.user_id || member.userId)}
                                      >
                                        Remove
                                      </Button>
                                    )}
                                  </div>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <p className="text-sm text-muted-foreground text-center py-4">No members found</p>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Add Member Modal */}
      {showAddMemberModal && selectedGroupDetails && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-card border border-border rounded-lg shadow-xl max-w-md w-full">
            <div className="p-6">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-xl font-bold">Add Member</h2>
                <button
                  onClick={() => setShowAddMemberModal(false)}
                  className="text-muted-foreground hover:text-foreground"
                >
                  ✕
                </button>
              </div>
              
              <div className="bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 p-3 rounded text-sm text-blue-800 dark:text-blue-200 mb-4">
                Use the Group Details modal member list. Search for existing members and add them individually.
              </div>
              
              <div className="flex gap-2 justify-end">
                <Button
                  variant="outline"
                  onClick={() => setShowAddMemberModal(false)}
                >
                  Close
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}
        </>
      )}
    </div>
  );
}