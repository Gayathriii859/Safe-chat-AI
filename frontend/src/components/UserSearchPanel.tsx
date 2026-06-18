import { useState, useCallback, useEffect, useRef } from 'react';
import { Button } from './ui/button';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import { Input } from './ui/input';
import { Search, X, MessageSquare, UserPlus, AlertCircle, Clock } from 'lucide-react';

interface User {
  id: string;
  username: string;
  email?: string;
  status: 'online' | 'offline';
  avatar?: string;
  role?: string;
}

interface UserSearchPanelProps {
  onUserSelect?: (user: User) => void;
  onStartConversation?: (userId: string) => void;
  excludeUsers?: string[]; // User IDs to exclude from results
}

const BACKEND_URL = (import.meta as any).env?.VITE_BACKEND_URL || 'http://localhost:4000';

/** Reliably retrieve the auth token, with localStorage fallback */
async function getToken(): Promise<string | null> {
  try {
    if (window.storage) {
      const t = await window.storage.getItem('token');
      if (t) return t;
    }
  } catch {
    // ignore
  }
  return localStorage.getItem('token');
}

export default function UserSearchPanel({
  onUserSelect,
  onStartConversation,
  excludeUsers = [],
}: UserSearchPanelProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [results, setResults] = useState<User[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [recentUsers, setRecentUsers] = useState<User[]>([]);
  const [recentLoading, setRecentLoading] = useState(true);

  // Debounce ref — avoids firing a request on every keystroke
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    loadRecentUsers();
  }, []);

  const loadRecentUsers = useCallback(async () => {
    setRecentLoading(true);
    try {
      const token = await getToken();
      const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};
      const res = await fetch(`${BACKEND_URL}/api/conversations/recent-users`, { headers });

      if (res.ok) {
        const json = await res.json();
        setRecentUsers(json.data || []);
      }
    } catch (err) {
      console.error('Error loading recent users:', err);
    } finally {
      setRecentLoading(false);
    }
  }, []);

  const performSearch = useCallback(
    async (query: string) => {
      if (!query.trim()) {
        setResults([]);
        setError(null);
        setLoading(false);
        return;
      }

      setLoading(true);
      setError(null);
      try {
        const token = await getToken();

        if (!token) {
          setError('You must be signed in to search users.');
          setLoading(false);
          return;
        }

        const res = await fetch(
          `${BACKEND_URL}/api/users/search?q=${encodeURIComponent(query)}`,
          { headers: { Authorization: `Bearer ${token}` } }
        );

        if (res.status === 401) {
          setError('Session expired. Please sign in again.');
          setLoading(false);
          return;
        }

        if (!res.ok) {
          const json = await res.json().catch(() => ({}));
          setError(json.message || json.error || 'Search failed. Please try again.');
          setLoading(false);
          return;
        }

        const json = await res.json();
        let users: User[] = json.data || [];

        // Filter out excluded user IDs (e.g. already-added group members)
        if (excludeUsers.length > 0) {
          users = users.filter((u) => !excludeUsers.includes(u.id));
        }

        setResults(users);
      } catch (err) {
        console.error('Error searching users:', err);
        setError('Network error. Check your connection and try again.');
      } finally {
        setLoading(false);
      }
    },
    [excludeUsers]
  );

  const handleInputChange = useCallback(
    (value: string) => {
      setSearchQuery(value);

      // Clear pending debounce
      if (debounceRef.current) clearTimeout(debounceRef.current);

      if (!value.trim()) {
        setResults([]);
        setError(null);
        setLoading(false);
        return;
      }

      // Show loading immediately for responsive feel
      setLoading(true);

      // Debounce the actual API call by 300ms
      debounceRef.current = setTimeout(() => {
        performSearch(value);
      }, 300);
    },
    [performSearch]
  );

  const clearSearch = useCallback(() => {
    setSearchQuery('');
    setResults([]);
    setError(null);
    setLoading(false);
    if (debounceRef.current) clearTimeout(debounceRef.current);
  }, []);

  // Cleanup debounce on unmount
  useEffect(() => {
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, []);

  const isSearching = searchQuery.trim().length > 0;
  const displayUsers = isSearching ? results : recentUsers;
  const showRecentHeader = !isSearching && recentUsers.length > 0;

  return (
    <Card className="h-full flex flex-col overflow-hidden">
      <CardHeader className="flex-shrink-0 pb-3">
        <CardTitle className="text-base font-semibold">Search Users</CardTitle>
      </CardHeader>

      <CardContent className="flex-1 flex flex-col min-w-0 overflow-hidden pt-0">
        {/* Search Input */}
        <div className="mb-3 flex-shrink-0">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" />
            <Input
              placeholder="Search by username or email…"
              value={searchQuery}
              onChange={(e) => handleInputChange(e.target.value)}
              className="pl-9 pr-9 h-10 text-sm"
              aria-label="Search users"
            />
            {searchQuery && (
              <button
                onClick={clearSearch}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
                aria-label="Clear search"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Section label */}
        {showRecentHeader && (
          <p className="text-xs text-muted-foreground mb-2 flex-shrink-0 flex items-center gap-1">
            <Clock className="w-3 h-3" />
            Recent Conversations
          </p>
        )}

        {/* Results List */}
        <div className="flex-1 overflow-y-auto space-y-1 min-h-0">
          {/* Loading state */}
          {loading && (
            <div className="space-y-2 pt-2">
              {[1, 2, 3].map((i) => (
                <div key={i} className="flex items-center gap-3 p-2 rounded-lg">
                  <div className="w-8 h-8 rounded-full bg-muted animate-pulse flex-shrink-0" />
                  <div className="flex-1 space-y-1">
                    <div className="h-3 bg-muted animate-pulse rounded w-2/3" />
                    <div className="h-2.5 bg-muted animate-pulse rounded w-1/2" />
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Error state */}
          {!loading && error && (
            <div className="flex items-start gap-2 p-3 rounded-lg bg-destructive/10 border border-destructive/20 text-destructive text-sm mt-2">
              <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {/* Empty states */}
          {!loading && !error && displayUsers.length === 0 && (
            <div className="text-center py-10 text-muted-foreground text-sm">
              {isSearching ? (
                <>
                  <Search className="w-8 h-8 mx-auto mb-2 opacity-30" />
                  <p>No users found for "<span className="font-medium text-foreground">{searchQuery}</span>"</p>
                  <p className="text-xs mt-1 opacity-70">Try a different username or email</p>
                </>
              ) : recentLoading ? null : (
                <>
                  <MessageSquare className="w-8 h-8 mx-auto mb-2 opacity-30" />
                  <p>No recent conversations</p>
                  <p className="text-xs mt-1 opacity-70">Search for a user to start chatting</p>
                </>
              )}
            </div>
          )}

          {/* User list */}
          {!loading && !error && displayUsers.map((user) => (
            <div
              key={user.id}
              className="flex items-center justify-between p-2 hover:bg-muted/60 rounded-lg transition-colors group cursor-pointer"
            >
              <div
                onClick={() => onUserSelect?.(user)}
                className="flex-1 flex items-center gap-3 min-w-0"
              >
                {/* Avatar */}
                <div className="w-8 h-8 rounded-full bg-gradient-primary flex items-center justify-center text-xs font-bold text-white flex-shrink-0 select-none">
                  {user.username?.charAt(0).toUpperCase() || 'U'}
                </div>

                {/* User info */}
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium truncate group-hover:text-primary transition-colors">
                    {user.username}
                  </p>
                  <div className="flex items-center gap-1.5">
                    <span
                      className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${
                        user.status === 'online' ? 'bg-green-500' : 'bg-muted-foreground/40'
                      }`}
                    />
                    <p className="text-xs text-muted-foreground truncate">
                      {user.status === 'online' ? 'Online' : user.email || 'Offline'}
                    </p>
                  </div>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex gap-1 flex-shrink-0 opacity-0 group-hover:opacity-100 transition-opacity">
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => onStartConversation?.(user.id)}
                  title="Start conversation"
                  className="h-7 w-7 p-0 hover:bg-primary/10 hover:text-primary"
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => onUserSelect?.(user)}
                  title="Select user"
                  className="h-7 w-7 p-0 hover:bg-primary/10 hover:text-primary"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                </Button>
              </div>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
