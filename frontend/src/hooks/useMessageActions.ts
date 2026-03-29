import { useState } from 'react';

export interface Message {
  id: string;
  content: string;
  user_id: string;
  sender_id?: string;
  conversation_id?: string;
  group_id?: string;
  created_at: string;
  updated_at?: string;
  attachment_url?: string;
  is_abusive?: boolean;
  abuse_score?: number;
  severity?: 'safe' | 'low' | 'medium' | 'high';
  abuse_type?: string;
  is_quarantined?: boolean;
  status?: 'sending' | 'delivered' | 'read' | 'failed';
  message_type?: 'text' | 'audio' | 'image' | 'file' | 'video';
  profiles?: {
    username?: string;
    avatar_url?: string;
  };
  read_by?: string[];
}

export interface MessageActionHandlers {
  onDelete: (messageId: string, userId: string) => Promise<void>;
  onFlag: (messageId: string, reason: string) => Promise<void>;
  onDownload: (attachmentUrl: string, filename: string) => Promise<void>;
  onEdit?: (messageId: string, newContent: string) => Promise<void>;
  onReact?: (messageId: string, emoji: string) => Promise<void>;
}

export const useMessageActions = (handlers: MessageActionHandlers) => {
  const [loading, setLoading] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleDelete = async (messageId: string, userId: string) => {
    try {
      setLoading(messageId);
      setError(null);
      await handlers.onDelete(messageId, userId);
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Failed to delete message';
      setError(errorMessage);
      console.error('Delete error:', err);
    } finally {
      setLoading(null);
    }
  };

  const handleFlag = async (messageId: string, reason: string = 'Inappropriate content') => {
    try {
      setLoading(messageId);
      setError(null);
      await handlers.onFlag(messageId, reason);
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Failed to flag message';
      setError(errorMessage);
      console.error('Flag error:', err);
    } finally {
      setLoading(null);
    }
  };

  const handleDownload = async (attachmentUrl: string, filename: string) => {
    try {
      setLoading('download');
      setError(null);
      await handlers.onDownload(attachmentUrl, filename);
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Failed to download file';
      setError(errorMessage);
      console.error('Download error:', err);
    } finally {
      setLoading(null);
    }
  };

  const handleEdit = async (messageId: string, newContent: string) => {
    if (!handlers.onEdit) {
      console.warn('Edit handler not provided');
      return;
    }
    try {
      setLoading(messageId);
      setError(null);
      await handlers.onEdit(messageId, newContent);
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Failed to edit message';
      setError(errorMessage);
      console.error('Edit error:', err);
    } finally {
      setLoading(null);
    }
  };

  const handleReact = async (messageId: string, emoji: string) => {
    if (!handlers.onReact) {
      console.warn('React handler not provided');
      return;
    }
    try {
      setLoading(`react-${messageId}`);
      setError(null);
      await handlers.onReact(messageId, emoji);
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Failed to add reaction';
      setError(errorMessage);
      console.error('React error:', err);
    } finally {
      setLoading(null);
    }
  };

  return {
    handleDelete,
    handleFlag,
    handleDownload,
    handleEdit,
    handleReact,
    loading,
    error,
    clearError: () => setError(null),
  };
};

/**
 * Hook to format message display information
 */
export const useMessageFormatting = () => {
  const formatTime = (timestamp: string) => {
    const date = new Date(timestamp);
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffMins = Math.floor(diffMs / 60000);
    const diffHours = Math.floor(diffMs / 3600000);
    const diffDays = Math.floor(diffMs / 86400000);

    if (diffMins < 1) return 'now';
    if (diffMins < 60) return `${diffMins}m ago`;
    if (diffHours < 24) return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    if (diffDays < 7) return date.toLocaleDateString([], { weekday: 'short' });
    return date.toLocaleDateString();
  };

  const formatFileSize = (bytes: number) => {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return Math.round(bytes / Math.pow(k, i) * 100) / 100 + ' ' + sizes[i];
  };

  const getSenderInitials = (username?: string) => {
    if (!username) return '?';
    return username
      .split(' ')
      .map(n => n[0])
      .join('')
      .toUpperCase()
      .slice(0, 2);
  };

  const isSameDay = (d1: Date, d2: Date) => {
    return d1.getFullYear() === d2.getFullYear() &&
           d1.getMonth() === d2.getMonth() &&
           d1.getDate() === d2.getDate();
  };

  return {
    formatTime,
    formatFileSize,
    getSenderInitials,
    isSameDay,
  };
};

/**
 * Hook for message selection and bulk operations
 */
export const useMessageSelection = () => {
  const [selectedMessageIds, setSelectedMessageIds] = useState<Set<string>>(new Set());

  const toggleSelection = (messageId: string) => {
    const newSelection = new Set(selectedMessageIds);
    if (newSelection.has(messageId)) {
      newSelection.delete(messageId);
    } else {
      newSelection.add(messageId);
    }
    setSelectedMessageIds(newSelection);
  };

  const selectAll = (messageIds: string[]) => {
    setSelectedMessageIds(new Set(messageIds));
  };

  const clearSelection = () => {
    setSelectedMessageIds(new Set());
  };

  const isSelected = (messageId: string) => {
    return selectedMessageIds.has(messageId);
  };

  return {
    selectedMessageIds,
    toggleSelection,
    selectAll,
    clearSelection,
    isSelected,
    selectedCount: selectedMessageIds.size,
  };
};

/**
 * Hook for search and filtering messages
 */
export const useMessageSearch = (messages: Message[]) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [filterOptions, setFilterOptions] = useState({
    hasAttachment: false,
    fromUser: null as string | null,
    isToxic: false,
    dateFrom: null as Date | null,
    dateTo: null as Date | null,
  });

  const filteredMessages = messages.filter(msg => {
    // Search query filter
    if (searchQuery.trim()) {
      const query = searchQuery.toLowerCase();
      const matchesContent = msg.content.toLowerCase().includes(query);
      const matchesUsername = msg.profiles?.username?.toLowerCase().includes(query);
      if (!matchesContent && !matchesUsername) return false;
    }

    // Attachment filter
    if (filterOptions.hasAttachment && !msg.attachment_url) return false;

    // User filter
    if (filterOptions.fromUser && msg.user_id !== filterOptions.fromUser) return false;

    // Toxicity filter
    if (filterOptions.isToxic && !msg.is_abusive) return false;

    // Date range filter
    const msgDate = new Date(msg.created_at);
    if (filterOptions.dateFrom && msgDate < filterOptions.dateFrom) return false;
    if (filterOptions.dateTo && msgDate > filterOptions.dateTo) return false;

    return true;
  });

  return {
    searchQuery,
    setSearchQuery,
    filterOptions,
    setFilterOptions,
    filteredMessages,
    resultCount: filteredMessages.length,
  };
};
