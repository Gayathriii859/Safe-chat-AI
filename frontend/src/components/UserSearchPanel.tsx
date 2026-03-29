import { useState, useCallback, useEffect } from 'react';
import { Button } from './ui/button';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import { Input } from './ui/input';
import { Search, X, MessageSquare, UserPlus, UserCheck } from 'lucide-react';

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

export default function UserSearchPanel({
  onUserSelect,
  onStartConversation,
  excludeUsers = [],
}: UserSearchPanelProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [results, setResults] = useState<User[]>([]);
  const [loading, setLoading] = useState(false);
  const [recentUsers, setRecentUsers] = useState<User[]>([]);

  useEffect(() => {
    loadRecentUsers();
  }, []);

  const loadRecentUsers = useCallback(async () => {
    try {
      let token: string | null = null;
      try {
        token = window.storage ? await window.storage.getItem('token') : null;
      } catch {
        token = localStorage.getItem('token');
      }

      const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};
      const res = await fetch(`${BACKEND_URL}/api/conversations/recent-users`, { headers });

      if (res.ok) {
        const json = await res.json();
        setRecentUsers(json.data || []);
      }
    } catch (err) {
      console.error('Error loading recent users:', err);
    }
  }, []);

  const handleSearch = useCallback(
    async (query: string) => {
      setSearchQuery(query);

      if (!query.trim()) {
        setResults([]);
        return;
      }

      setLoading(true);
      try {
        let token: string | null = null;
        try {
          token = window.storage ? await window.storage.getItem('token') : null;
        } catch {
          token = localStorage.getItem('token');
        }

        const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};
        const res = await fetch(`${BACKEND_URL}/api/users/search?q=${encodeURIComponent(query)}`, {
          headers,
        });

        if (res.ok) {
          const json = await res.json();
          let users = json.data || [];

          // Filter out excluded users
          users = users.filter((u: User) => !excludeUsers.includes(u.id));

          setResults(users);
        }
      } catch (err) {
        console.error('Error searching users:', err);
        setResults([]);
      } finally {
        setLoading(false);
      }
    },
    [excludeUsers]
  );

  const displayUsers = searchQuery.trim() ? results : recentUsers;

  return (
    <Card className="h-full flex flex-col">
      <CardHeader className="flex-shrink-0">
        <CardTitle>Search Users</CardTitle>
      </CardHeader>

      <CardContent className="flex-1 flex flex-col min-w-0">
        {/* Search Input */}
        <div className="mb-4 flex-shrink-0">
          <div className="relative">
            <Search className="absolute left-3 top-3 w-4 h-4 text-muted-foreground pointer-events-none" />
            <Input
              placeholder="Search by username or email..."
              value={searchQuery}
              onChange={(e) => handleSearch(e.target.value)}
              className="pl-10 pr-10"
            />
            {searchQuery && (
              <button
                onClick={() => handleSearch('')}
                className="absolute right-3 top-3 text-muted-foreground hover:text-foreground"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Results Header */}
        {!searchQuery && recentUsers.length > 0 && (
          <p className="text-xs text-muted-foreground mb-2 flex-shrink-0">Recent Conversations</p>
        )}

        {/* Results List */}
        <div className="flex-1 overflow-y-auto space-y-1">
          {loading ? (
            <div className="flex items-center justify-center py-8">
              <div className="w-4 h-4 border-2 border-primary border-t-transparent rounded-full animate-spin" />
            </div>
          ) : displayUsers.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground text-sm">
              {searchQuery ? 'No users found' : recentUsers.length === 0 ? 'No recent conversations' : 'Start typing to search'}
            </div>
          ) : (
            displayUsers.map((user) => (
              <div
                key={user.id}
                className="flex items-center justify-between p-2 hover:bg-accent rounded transition-colors group"
              >
                <div
                  onClick={() => onUserSelect?.(user)}
                  className="flex-1 flex items-center gap-3 cursor-pointer min-w-0"
                >
                  <div className="w-8 h-8 rounded-full bg-gradient-primary flex items-center justify-center text-xs font-bold text-white flex-shrink-0">
                    {user.username?.charAt(0).toUpperCase() || 'U'}
                  </div>

                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium truncate group-hover:text-primary transition-colors">
                      {user.username}
                    </p>
                    <div className="flex items-center gap-2">
                      <div
                        className={`w-2 h-2 rounded-full ${
                          user.status === 'online' ? 'bg-green-500' : 'bg-slate-400'
                        }`}
                      />
                      <p className="text-xs text-muted-foreground truncate">
                        {user.email}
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
                    title="Message"
                    className="h-8 w-8 p-0"
                  >
                    <MessageSquare className="w-4 h-4" />
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => onUserSelect?.(user)}
                    title="Add"
                    className="h-8 w-8 p-0"
                  >
                    <UserPlus className="w-4 h-4" />
                  </Button>
                </div>
              </div>
            ))
          )}
        </div>
      </CardContent>
    </Card>
  );
}
