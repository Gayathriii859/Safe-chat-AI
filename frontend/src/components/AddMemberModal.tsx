import { useState, useEffect, useCallback } from 'react';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import { X, Search, UserPlus, Loader2, CheckCircle2, Circle } from 'lucide-react';
import { useToast } from '../hooks/use-toast';

interface User {
  id: string;
  username: string;
  email?: string;
  status?: 'online' | 'offline';
}

interface AddMemberModalProps {
  groupId: string;
  isOpen: boolean;
  onClose: () => void;
  onMemberAdded?: () => void;
  currentMembers?: string[];
}

const BACKEND_URL = (import.meta as any).env?.VITE_BACKEND_URL || 'http://localhost:4000';

export default function AddMemberModal({
  groupId,
  isOpen,
  onClose,
  onMemberAdded,
  currentMembers = [],
}: AddMemberModalProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<User[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [selectedUsers, setSelectedUsers] = useState<string[]>([]);
  const [isAdding, setIsAdding] = useState(false);
  const { toast } = useToast();

  const searchUsers = useCallback(async (query: string) => {
    if (!query.trim()) {
      setSearchResults([]);
      return;
    }

    try {
      setIsSearching(true);

      let token: string | null = null;
      try {
        token = window.storage ? await window.storage.getItem('token') : null;
      } catch {
        token = localStorage.getItem('token');
      }

      const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};
      const res = await fetch(
        `${BACKEND_URL}/api/users/search?q=${encodeURIComponent(query)}`,
        { headers }
      );

      if (!res.ok) throw new Error('Search failed');

      const json = await res.json();
      const users = (json.data || []).filter(
        (u: User) => !currentMembers.includes(u.id)
      );
      setSearchResults(users);
    } catch (err) {
      console.error('Search error:', err);
      setSearchResults([]);
    } finally {
      setIsSearching(false);
    }
  }, [currentMembers]);

  useEffect(() => {
    const timer = setTimeout(() => {
      searchUsers(searchQuery);
    }, 300);

    return () => clearTimeout(timer);
  }, [searchQuery, searchUsers]);

  const handleAddMembers = async () => {
    if (selectedUsers.length === 0) {
      toast({
        title: 'Error',
        description: 'Please select at least one user',
        variant: 'destructive',
      });
      return;
    }

    try {
      setIsAdding(true);

      let token: string | null = null;
      try {
        token = window.storage ? await window.storage.getItem('token') : null;
      } catch {
        token = localStorage.getItem('token');
      }

      if (!token) {
        throw new Error('Not authenticated');
      }

      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      };

      for (const userId of selectedUsers) {
        const res = await fetch(`${BACKEND_URL}/api/groups/${groupId}/add-member`, {
          method: 'POST',
          headers,
          body: JSON.stringify({ userId: userId }),
        });

        if (!res.ok) {
          const error = await res.json();
          throw new Error(error.message || 'Failed to add member');
        }
      }

      toast({
        title: 'Success',
        description: `Added ${selectedUsers.length} member${selectedUsers.length !== 1 ? 's' : ''} to group`,
      });

      setSelectedUsers([]);
      setSearchQuery('');
      onMemberAdded?.();
      onClose();
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : 'Failed to add members';
      toast({
        title: 'Error',
        description: errorMsg,
        variant: 'destructive',
      });
    } finally {
      setIsAdding(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
      <Card className="w-full max-w-2xl max-h-[90vh] overflow-hidden flex flex-col">
        {/* Header */}
        <CardHeader className="flex flex-row items-start justify-between pb-4 border-b bg-gradient-to-r from-blue-50 to-indigo-50 dark:from-slate-900 dark:to-slate-800">
          <div className="flex-1">
            <CardTitle className="flex items-center gap-2 text-lg">
              <UserPlus className="w-5 h-5 text-primary" />
              Add Members
            </CardTitle>
            <p className="text-sm text-muted-foreground mt-1">Select users from the list below to add to your group</p>
          </div>
          <Button
            variant="ghost"
            size="sm"
            className="h-8 w-8 p-0 flex-shrink-0"
            onClick={onClose}
          >
            <X className="w-4 h-4" />
          </Button>
        </CardHeader>

        {/* Content */}
        <CardContent className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* Search Input */}
          <div className="sticky top-0 bg-card pb-2 z-10">
            <div className="relative">
              <Search className="absolute left-3 top-3 w-4 h-4 text-muted-foreground pointer-events-none" />
              <Input
                placeholder="Search users by name or email..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-10 bg-muted/50 border-muted"
              />
            </div>
          </div>

          {/* Results */}
          {isSearching ? (
            <div className="flex flex-col items-center justify-center py-12">
              <Loader2 className="w-6 h-6 animate-spin text-primary mb-2" />
              <p className="text-sm text-muted-foreground">Searching users...</p>
            </div>
          ) : searchResults.length === 0 && !searchQuery ? (
            <div className="text-center py-12">
              <Search className="w-8 h-8 text-muted-foreground/50 mx-auto mb-3" />
              <p className="text-sm text-muted-foreground">Start typing to search for users...</p>
            </div>
          ) : searchResults.length === 0 ? (
            <div className="text-center py-12">
              <X className="w-8 h-8 text-muted-foreground/50 mx-auto mb-3" />
              <p className="text-sm text-muted-foreground">No users found</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {searchResults.map((user) => {
                const isSelected = selectedUsers.includes(user.id);
                return (
                  <div
                    key={user.id}
                    onClick={() => {
                      setSelectedUsers(
                        isSelected
                          ? selectedUsers.filter((id) => id !== user.id)
                          : [...selectedUsers, user.id]
                      );
                    }}
                    className={`relative p-4 rounded-lg border-2 cursor-pointer transition-all duration-200 group
                      ${isSelected
                        ? 'border-primary bg-primary/5 shadow-md'
                        : 'border-border hover:border-primary/50 hover:bg-accent/50'
                      }
                    `}
                  >
                    {/* Selection Indicator */}
                    <div className="absolute top-3 right-3">
                      {isSelected ? (
                        <CheckCircle2 className="w-5 h-5 text-primary" />
                      ) : (
                        <Circle className="w-5 h-5 text-muted-foreground/30 group-hover:text-muted-foreground/50" />
                      )}
                    </div>

                    {/* Profile Content */}
                    <div className="flex items-start gap-3">
                      {/* Avatar */}
                      <div className="relative flex-shrink-0">
                        <div className="w-12 h-12 rounded-full bg-gradient-to-br from-blue-500 via-blue-400 to-indigo-500 flex items-center justify-center text-base font-bold text-white shadow-sm">
                          {user.username?.charAt(0).toUpperCase() || 'U'}
                        </div>
                        {/* Online Status */}
                        {user.status === 'online' && (
                          <div className="absolute bottom-0 right-0 w-3 h-3 bg-green-500 rounded-full border-2 border-card shadow-sm"></div>
                        )}
                      </div>

                      {/* User Info */}
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2">
                          <h3 className="font-semibold text-foreground truncate">{user.username}</h3>
                          <div
                            className={`w-2 h-2 rounded-full flex-shrink-0 ${
                              user.status === 'online' ? 'bg-green-500' : 'bg-slate-400'
                            }`}
                          />
                        </div>
                        {user.email && (
                          <p className="text-xs text-muted-foreground truncate mt-0.5">{user.email}</p>
                        )}
                        <div className="flex items-center gap-1 mt-1">
                          <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${
                            user.status === 'online'
                              ? 'bg-green-100/50 text-green-700 dark:bg-green-900/30 dark:text-green-400'
                              : 'bg-slate-100/50 text-slate-600 dark:bg-slate-900/30 dark:text-slate-400'
                          }`}>
                            {user.status === 'online' ? 'Online' : 'Offline'}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>

        {/* Footer */}
        <div className="border-t bg-muted/30 p-4 sticky bottom-0">
          <div className="flex items-center justify-between">
            <div className="text-sm text-muted-foreground">
              {selectedUsers.length === 0 ? (
                'Select users to add'
              ) : (
                <span className="font-medium">
                  {selectedUsers.length} user{selectedUsers.length !== 1 ? 's' : ''} selected
                </span>
              )}
            </div>
            <div className="flex gap-2">
              <Button
                variant="outline"
                onClick={onClose}
                disabled={isAdding}
              >
                Cancel
              </Button>
              <Button
                onClick={handleAddMembers}
                className="bg-primary hover:bg-primary/90"
                disabled={isAdding || selectedUsers.length === 0}
              >
                {isAdding ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    Adding...
                  </>
                ) : (
                  <>
                    <UserPlus className="w-4 h-4 mr-2" />
                    Add {selectedUsers.length > 0 ? selectedUsers.length : 0} Member{selectedUsers.length !== 1 ? 's' : ''}
                  </>
                )}
              </Button>
            </div>
          </div>
        </div>
      </Card>
    </div>
  );
}
