import { useState, useEffect, useCallback } from 'react';
import { Button } from './ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from './ui/card';
import { Input } from './ui/input';
import { Users, Search, Loader2 } from 'lucide-react';

interface User {
  id: string;
  username: string;
  email?: string;
  status: 'online' | 'offline';
  avatar?: string;
}

interface UserListCardProps {
  onUserClick?: (userId: string) => void;
  maxHeight?: string;
  showOnlineOnly?: boolean;
}

const BACKEND_URL = (import.meta as any).env?.VITE_BACKEND_URL || 'http://localhost:4000';

export default function UserListCard({
  onUserClick,
  maxHeight = 'max-h-96',
  showOnlineOnly = true,
}: UserListCardProps) {
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [filteredUsers, setFilteredUsers] = useState<User[]>([]);

  useEffect(() => {
    fetchUsers();
    const interval = setInterval(fetchUsers, 10000); // Refresh every 10 seconds
    return () => clearInterval(interval);
  }, []);

  const fetchUsers = useCallback(async () => {
    try {
      let token: string | null = null;
      try {
        token = window.storage ? await window.storage.getItem('token') : null;
      } catch {
        token = localStorage.getItem('token');
      }

      const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};
      const res = await fetch(`${BACKEND_URL}/api/users`, { headers });

      if (!res.ok) throw new Error('Failed to fetch users');

      const json = await res.json();
      let userData = json.data || [];

      // Sort by online status first, then alphabetically
      userData.sort((a: User, b: User) => {
        if (a.status !== b.status) {
          return a.status === 'online' ? -1 : 1;
        }
        return (a.username || '').localeCompare(b.username || '');
      });

      setUsers(userData);
      setLoading(false);
    } catch (err) {
      console.error('Error fetching users:', err);
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let filtered = users;

    if (showOnlineOnly) {
      filtered = filtered.filter((u) => u.status === 'online');
    }

    if (searchQuery.trim()) {
      filtered = filtered.filter(
        (u) =>
          u.username.toLowerCase().includes(searchQuery.toLowerCase()) ||
          u.email?.toLowerCase().includes(searchQuery.toLowerCase())
      );
    }

    setFilteredUsers(filtered);
  }, [users, searchQuery, showOnlineOnly]);

  const onlineCount = users.filter((u) => u.status === 'online').length;

  return (
    <Card className="h-full flex flex-col">
      <CardHeader className="flex-shrink-0">
        <div className="flex items-center justify-between">
          <div>
            <CardTitle className="flex items-center gap-2">
              <Users className="w-5 h-5" />
              Users
            </CardTitle>
            <CardDescription>
              {onlineCount} online • {users.length} total
            </CardDescription>
          </div>
        </div>
      </CardHeader>

      <CardContent className="flex-1 flex flex-col min-w-0">
        {/* Search */}
        <div className="mb-4 flex-shrink-0">
          <div className="relative">
            <Search className="absolute left-3 top-3 w-4 h-4 text-muted-foreground pointer-events-none" />
            <Input
              placeholder="Search users..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-10"
            />
          </div>
        </div>

        {/* User List */}
        <div className={`flex-1 overflow-y-auto space-y-1 ${maxHeight}`}>
          {loading ? (
            <div className="flex items-center justify-center py-8">
              <Loader2 className="w-4 h-4 animate-spin" />
            </div>
          ) : filteredUsers.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground text-sm">
              {searchQuery ? 'No users found' : showOnlineOnly ? 'No online users' : 'No users'}
            </div>
          ) : (
            filteredUsers.map((user) => (
              <div
                key={user.id}
                onClick={() => onUserClick?.(user.id)}
                className="flex items-center gap-3 p-2 hover:bg-accent rounded cursor-pointer transition-colors group"
              >
                <div className="w-8 h-8 rounded-full bg-gradient-primary flex items-center justify-center text-xs font-bold text-white flex-shrink-0">
                  {user.username?.charAt(0).toUpperCase() || 'U'}
                </div>

                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium truncate group-hover:text-primary transition-colors">
                    {user.username}
                  </p>
                  <div className="flex items-center gap-1">
                    <div
                      className={`w-2 h-2 rounded-full ${
                        user.status === 'online' ? 'bg-green-500' : 'bg-slate-400'
                      }`}
                    />
                    <p className="text-xs text-muted-foreground">
                      {user.status === 'online' ? 'Online' : 'Offline'}
                    </p>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      </CardContent>
    </Card>
  );
}
