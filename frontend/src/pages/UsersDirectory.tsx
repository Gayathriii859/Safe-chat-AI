import { useState, useEffect, useCallback } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { Button } from '../components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/card';
import { Input } from '../components/ui/input';
import { Users, ArrowLeft, Loader2, Search, Mail, UserCheck, UserX, MessageSquare } from 'lucide-react';
import UserProfileModal from '../components/UserProfileModal';

const BACKEND_URL = (import.meta as any).env?.VITE_BACKEND_URL || 'http://localhost:4000';

interface User {
  user_id: string;
  username: string;
  email?: string;
  status?: 'online' | 'offline';
  created_at?: string;
  role?: string;
  avatar?: string;
}

export default function UsersDirectory() {
  const { user: currentUser, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [showUserProfile, setShowUserProfile] = useState(false);
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');

  // Fetch all users
  const fetchUsers = useCallback(async (query?: string) => {
    try {
      setLoading(true);
      const token = await window.storage?.getItem('token') || localStorage.getItem('token');
      if (!token) return;

      const url = query
        ? `${BACKEND_URL}/api/profiles?search=${encodeURIComponent(query)}&limit=100`
        : `${BACKEND_URL}/api/profiles?limit=100`;

      const res = await fetch(url, {
        headers: { Authorization: `Bearer ${token}` },
      });

      if (res.ok) {
        const json = await res.json();
        const usersData = Array.isArray(json.data) ? json.data : [];
        // Filter out current user
        setUsers(usersData.filter((u: User) => u.user_id !== currentUser?.id));
      }
    } catch (err) {
      console.error('Error fetching users:', err);
    } finally {
      setLoading(false);
    }
  }, [currentUser?.id]);

  useEffect(() => {
    if (authLoading) return; // Still loading auth
    if (!currentUser) {
      navigate('/auth');
      return;
    }
    fetchUsers();
  }, [currentUser, authLoading, navigate, fetchUsers]);

  const handleSearch = useCallback(
    (value: string) => {
      setSearchQuery(value);
      if (value.trim()) {
        fetchUsers(value);
      } else {
        fetchUsers();
      }
    },
    [fetchUsers]
  );

  const handleStartConversation = async (userId: string) => {
    try {
      const token = await window.storage?.getItem('token') || localStorage.getItem('token');
      if (!token || !currentUser?.id) return;

      const res = await fetch(`${BACKEND_URL}/api/conversations`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          participant_ids: [currentUser.id, userId],
        }),
      });

      if (res.ok) {
        const json = await res.json();
        navigate(`/chat/${json.data.id}`);
      }
    } catch (err) {
      console.error('Error starting conversation:', err);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950">
      {/* Header */}
      <header className="border-b bg-white/80 dark:bg-slate-900/80 backdrop-blur-md sticky top-0 z-40">
        <div className="container mx-auto px-4 py-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-4">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => navigate('/chat')}
                className="text-slate-500 hover:text-primary"
              >
                <ArrowLeft className="w-4 h-4" />
              </Button>
              <div>
                <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Users Directory</h1>
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  Browse and connect with other users
                </p>
              </div>
            </div>
            <div className="flex gap-2">
              <Button
                variant={viewMode === 'grid' ? 'default' : 'outline'}
                size="sm"
                onClick={() => setViewMode('grid')}
              >
                Grid
              </Button>
              <Button
                variant={viewMode === 'list' ? 'default' : 'outline'}
                size="sm"
                onClick={() => setViewMode('list')}
              >
                List
              </Button>
            </div>
          </div>

          {/* Search */}
          <div className="mt-4 flex gap-2">
            <div className="relative flex-1 max-w-md">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <Input
                placeholder="Search users by name or email..."
                value={searchQuery}
                onChange={(e) => handleSearch(e.target.value)}
                className="pl-10"
              />
            </div>
          </div>
        </div>
      </header>

      {/* Content */}
      <main className="container mx-auto px-4 py-8">
        {loading ? (
          <div className="flex items-center justify-center py-12">
            <Loader2 className="w-8 h-8 animate-spin text-primary" />
          </div>
        ) : users.length === 0 ? (
          <Card>
            <CardContent className="pt-12 pb-12 text-center">
              <Users className="w-12 h-12 text-slate-300 dark:text-slate-700 mx-auto mb-4" />
              <h3 className="text-lg font-semibold text-slate-900 dark:text-white mb-2">
                No users found
              </h3>
              <p className="text-slate-500 dark:text-slate-400">
                {searchQuery ? 'Try adjusting your search' : 'No users available'}
              </p>
            </CardContent>
          </Card>
        ) : viewMode === 'grid' ? (
          // Grid View
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {users.map((u) => (
              <Card key={u.user_id} className="hover:shadow-lg transition-shadow">
                <CardContent className="pt-6">
                  <div className="text-center space-y-4">
                    {/* Avatar */}
                    <div className="flex justify-center">
                      <div className="w-16 h-16 rounded-full bg-gradient-to-br from-blue-500 to-purple-500 flex items-center justify-center text-2xl font-bold text-white">
                        {u.username?.charAt(0).toUpperCase() || 'U'}
                      </div>
                    </div>

                    {/* Username & Status */}
                    <div>
                      <h3 className="text-lg font-semibold text-slate-900 dark:text-white">
                        {u.username}
                      </h3>
                      <div className="flex items-center justify-center gap-2 mt-1">
                        <div
                          className={`w-2 h-2 rounded-full ${
                            u.status === 'online' ? 'bg-green-500' : 'bg-slate-400'
                          }`}
                        />
                        <span className="text-xs text-muted-foreground">
                          {u.status === 'online' ? 'Online' : 'Offline'}
                        </span>
                      </div>
                    </div>

                    {/* Email */}
                    {u.email && (
                      <div className="flex items-center justify-center gap-2 text-sm text-muted-foreground">
                        <Mail className="w-4 h-4" />
                        <span className="truncate">{u.email}</span>
                      </div>
                    )}

                    {/* Role Badge */}
                    {u.role && (
                      <div className="inline-block px-3 py-1 bg-blue-100 dark:bg-blue-900 text-blue-700 dark:text-blue-200 text-xs font-semibold rounded-full">
                        {u.role}
                      </div>
                    )}

                    {/* Actions */}
                    <div className="flex gap-2 justify-center pt-2">
                      <Button
                        size="sm"
                        variant="outline"
                        className="hover:bg-blue-50 dark:hover:bg-blue-900/50 cursor-pointer transition-all"
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          setSelectedUserId(u.user_id);
                          setShowUserProfile(true);
                        }}
                        title="View user profile"
                      >
                        <UserCheck className="w-4 h-4 mr-1" />
                        Profile
                      </Button>
                      <Button
                        size="sm"
                        className="hover:bg-green-600 dark:hover:bg-green-700 cursor-pointer transition-all"
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          handleStartConversation(u.user_id);
                        }}
                        title="Start a conversation"
                      >
                        <MessageSquare className="w-4 h-4 mr-1" />
                        Message
                      </Button>
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        ) : (
          // List View
          <Card>
            <CardHeader>
              <CardTitle>All Users</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-1 overflow-x-auto">
                <div className="inline-block min-w-full align-middle">
                  <table className="min-w-full divide-y divide-border">
                    <thead className="bg-muted/50">
                      <tr>
                        <th className="px-6 py-3 text-left text-xs font-medium text-muted-foreground uppercase">
                          User
                        </th>
                        <th className="px-6 py-3 text-left text-xs font-medium text-muted-foreground uppercase">
                          Email
                        </th>
                        <th className="px-6 py-3 text-left text-xs font-medium text-muted-foreground uppercase">
                          Status
                        </th>
                        <th className="px-6 py-3 text-left text-xs font-medium text-muted-foreground uppercase">
                          Role
                        </th>
                        <th className="px-6 py-3 text-right text-xs font-medium text-muted-foreground uppercase">
                          Actions
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {users.map((u) => (
                        <tr key={u.user_id} className="hover:bg-muted/30 transition-colors">
                          <td className="px-6 py-4 whitespace-nowrap">
                            <div className="flex items-center gap-3">
                              <div className="w-10 h-10 rounded-full bg-gradient-to-br from-blue-500 to-purple-500 flex items-center justify-center text-sm font-bold text-white">
                                {u.username?.charAt(0).toUpperCase() || 'U'}
                              </div>
                              <div className="font-medium text-slate-900 dark:text-white">
                                {u.username}
                              </div>
                            </div>
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap text-sm text-muted-foreground">
                            {u.email || '—'}
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap">
                            <div className="flex items-center gap-2">
                              <div
                                className={`w-2 h-2 rounded-full ${
                                  u.status === 'online' ? 'bg-green-500' : 'bg-slate-400'
                                }`}
                              />
                              <span className="text-sm">
                                {u.status === 'online' ? 'Online' : 'Offline'}
                              </span>
                            </div>
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap text-sm">
                            {u.role ? (
                              <span className="inline-block px-2 py-1 bg-blue-100 dark:bg-blue-900 text-blue-700 dark:text-blue-200 text-xs font-semibold rounded">
                                {u.role}
                              </span>
                            ) : (
                              '—'
                            )}
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap text-right">
                            <div className="flex gap-2 justify-end">
                              <Button
                                size="sm"
                                variant="ghost"
                                className="hover:bg-blue-100 dark:hover:bg-blue-900 cursor-pointer transition-all"
                                onClick={(e) => {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  setSelectedUserId(u.user_id);
                                  setShowUserProfile(true);
                                }}
                                title="View user profile"
                              >
                                <UserCheck className="w-4 h-4" />
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                className="hover:bg-green-100 dark:hover:bg-green-900 cursor-pointer transition-all"
                                onClick={(e) => {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  handleStartConversation(u.user_id);
                                }}
                                title="Start conversation"
                              >
                                <MessageSquare className="w-4 h-4" />
                              </Button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </CardContent>
          </Card>
        )}
      </main>

      {/* User Profile Modal */}
      {selectedUserId && (
        <UserProfileModal
          userId={selectedUserId}
          isOpen={showUserProfile}
          onClose={() => {
            setShowUserProfile(false);
            setSelectedUserId(null);
          }}
          onMessage={(userId) => {
            setShowUserProfile(false);
            setSelectedUserId(null);
            handleStartConversation(userId);
          }}
        />
      )}
    </div>
  );
}
