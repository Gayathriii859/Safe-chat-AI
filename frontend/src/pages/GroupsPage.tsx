import { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { Button } from '../components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/card';
import { Users, ArrowLeft, Loader2, Plus, MessageSquare, Settings, Trash2, Edit2, Share2, Lock, Globe } from 'lucide-react';
import GroupSettingsModal from '../components/GroupSettingsModal';

const BACKEND_URL = (import.meta as any).env?.VITE_BACKEND_URL || 'http://localhost:4000';
const GROUPS_CACHE_TTL = 30000; // 30 seconds

interface Group {
  id: string;
  name: string;
  description?: string;
  member_count?: number;
  created_at?: string;
  ownerId?: string;
  owner_id?: string;
}

export default function GroupsPage() {
  const { user, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const [groups, setGroups] = useState<Group[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const lastFetchRef = useRef<number>(0);
  const fetchInProgressRef = useRef<boolean>(false);
  const [showGroupSettings, setShowGroupSettings] = useState(false);
  const [selectedGroupForSettings, setSelectedGroupForSettings] = useState<Group | null>(null);

  const fetchUserGroups = useCallback(async () => {
    // Prevent rapid successive requests (debounce)
    const now = Date.now();
    if (now - lastFetchRef.current < GROUPS_CACHE_TTL && groups.length > 0) {
      setLoading(false);
      return;
    }

    // Prevent duplicate concurrent requests
    if (fetchInProgressRef.current) {
      return;
    }

    try {
      fetchInProgressRef.current = true;
      setLoading(true);
      setError(null);

      let token: string | null = null;
      try {
        token = window.storage ? await window.storage.getItem('token') : null;
      } catch (storageErr) {
        token = localStorage.getItem('token');
      }

      if (!token) {
        throw new Error('Authentication token not found');
      }

      const res = await fetch(`${BACKEND_URL}/api/groups/user/my-groups`, {
        headers: {
          'Authorization': `Bearer ${token}`,
        },
      });

      if (!res.ok) {
        throw new Error('Failed to fetch groups');
      }

      const json = await res.json();
      const groupsData = json.data || [];
      setGroups(Array.isArray(groupsData) ? groupsData : []);
      lastFetchRef.current = now;
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : 'Failed to load groups';
      setError(errorMsg);
      console.error('Error fetching groups:', err);
    } finally {
      setLoading(false);
      fetchInProgressRef.current = false;
    }
  }, [groups.length]);

  const handleGroupClick = useCallback((groupId: string) => {
    navigate(`/chat/group/${groupId}`);
  }, [navigate]);

  useEffect(() => {
    if (authLoading) return; // Still loading auth
    if (!user) {
      navigate('/auth');
      return;
    }

    fetchUserGroups();
  }, [user, authLoading, navigate]);

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950">
      {/* Header */}
      <header className="border-b bg-white/80 dark:bg-slate-900/80 backdrop-blur-md sticky top-0 z-50">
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
                <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Groups</h1>
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  Manage and browse your groups
                </p>
              </div>
            </div>
            <Link to="/chat">
              <Button className="bg-primary hover:bg-primary/90">
                <Plus className="w-4 h-4 mr-2" />
                New Group
              </Button>
            </Link>
          </div>
        </div>
      </header>

      {/* Content */}
      <main className="container mx-auto px-4 py-8">
        {loading ? (
          <div className="flex items-center justify-center py-12">
            <Loader2 className="w-8 h-8 animate-spin text-primary" />
          </div>
        ) : error ? (
          <Card className="border-destructive/50 bg-destructive/5">
            <CardContent className="pt-6">
              <p className="text-destructive font-medium">{error}</p>
              <Button
                variant="outline"
                size="sm"
                onClick={fetchUserGroups}
                className="mt-4"
              >
                Retry
              </Button>
            </CardContent>
          </Card>
        ) : groups.length === 0 ? (
          <Card>
            <CardContent className="pt-12 pb-12 text-center">
              <Users className="w-12 h-12 text-slate-300 dark:text-slate-700 mx-auto mb-4" />
              <h3 className="text-lg font-semibold text-slate-900 dark:text-white mb-2">
                No groups yet
              </h3>
              <p className="text-slate-500 dark:text-slate-400 mb-6">
                Create a group to get started with team communication
              </p>
              <Link to="/chat">
                <Button className="bg-primary hover:bg-primary/90">
                  <Plus className="w-4 h-4 mr-2" />
                  Create First Group
                </Button>
              </Link>
            </CardContent>
          </Card>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {groups.map((group, index) => (
              <Card
                key={`${group.id}-${index}`}
                className="hover:shadow-lg hover:border-primary/50 transition-all group overflow-hidden"
              >
                {/* Group Header with Icon */}
                <CardHeader className="pb-3">
                  <div className="flex items-start gap-3">
                    {/* Group Icon */}
                    <div className="w-12 h-12 rounded-lg bg-primary/20 flex items-center justify-center flex-shrink-0">
                      <Users className="w-6 h-6 text-primary" />
                    </div>
                    
                    {/* Group Info */}
                    <div className="flex-1 min-w-0">
                      <CardTitle className="text-base text-slate-900 dark:text-white group-hover:text-primary transition-colors truncate">
                        {group.name}
                      </CardTitle>
                      {group.description && (
                        <CardDescription className="mt-1 line-clamp-1 text-xs">
                          {group.description}
                        </CardDescription>
                      )}
                    </div>
                  </div>
                </CardHeader>

                {/* Group Stats */}
                <CardContent className="space-y-3">
                  {/* Members */}
                  <div className="flex items-center gap-2 text-sm">
                    <Users className="w-4 h-4 text-slate-400" />
                    <span className="text-slate-600 dark:text-slate-400">
                      {group.member_count || 1} member{(group.member_count || 1) !== 1 ? 's' : ''}
                    </span>
                  </div>

                  {/* Created Date */}
                  {group.created_at && (
                    <div className="flex items-center gap-2 text-sm">
                      <span className="text-slate-400">📅</span>
                      <span className="text-slate-600 dark:text-slate-400 text-xs">
                        Created {new Date(group.created_at).toLocaleDateString()}
                      </span>
                    </div>
                  )}

                  {/* Action Buttons */}
                  <div className="flex gap-2 pt-2">
                    <Button
                      size="sm"
                      variant="default"
                      className="flex-1"
                      onClick={() => handleGroupClick(group.id)}
                    >
                      <MessageSquare className="w-4 h-4 mr-1" />
                      <span className="hidden sm:inline">Open</span>
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="flex-shrink-0"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedGroupForSettings(group);
                        setShowGroupSettings(true);
                      }}
                      title="Group settings"
                    >
                      <Settings className="w-4 h-4" />
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </main>

      {/* Group Settings Modal */}
      <GroupSettingsModal
        isOpen={showGroupSettings}
        onClose={() => {
          setShowGroupSettings(false);
          setSelectedGroupForSettings(null);
        }}
        group={selectedGroupForSettings}
        onUpdateSuccess={() => {
          setShowGroupSettings(false);
          setSelectedGroupForSettings(null);
          fetchUserGroups();
        }}
      />
    </div>
  );
}
