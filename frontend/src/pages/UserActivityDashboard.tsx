import { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { useToast } from '../hooks/use-toast';
import { Button } from '../components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../components/ui/tabs';
import UserListCard from '../components/UserListCard';
import UserSearchPanel from '../components/UserSearchPanel';
import NotificationPanel from '../components/NotificationPanel';
import UserProfileModal from '../components/UserProfileModal';
import {
  Plus,
  MessageSquare,
  Users,
  TrendingUp,
  Calendar,
  Activity,
} from 'lucide-react';

interface DashboardStats {
  totalGroups: number;
  totalContacts: number;
  onlineUsers: number;
  unreadMessages: number;
}

const BACKEND_URL = (import.meta as any).env?.VITE_BACKEND_URL || 'http://localhost:4000';

export default function UserActivityDashboard() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { toast } = useToast();
  const [stats, setStats] = useState<DashboardStats>({
    totalGroups: 0,
    totalContacts: 0,
    onlineUsers: 0,
    unreadMessages: 0,
  });
  const [loading, setLoading] = useState(true);
  const [selectedUser, setSelectedUser] = useState<any>(null);
  const [showUserProfile, setShowUserProfile] = useState(false);

  useEffect(() => {
    loadDashboardStats();
  }, []);

  const loadDashboardStats = useCallback(async () => {
    try {
      let token: string | null = null;
      try {
        token = window.storage ? await window.storage.getItem('token') : null;
      } catch {
        token = localStorage.getItem('token');
      }

      const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};

      // Load stats from multiple endpoints
      const [groupsRes, usersRes, messagesRes] = await Promise.all([
        fetch(`${BACKEND_URL}/api/groups/user/my-groups`, { headers }),
        fetch(`${BACKEND_URL}/api/conversations`, { headers }),
        fetch(`${BACKEND_URL}/api/conversations/unread-count`, { headers }),
      ]);

      let totalGroups = 0;
      let totalContacts = 0;
      let unreadMessages = 0;

      if (groupsRes.ok) {
        const json = await groupsRes.json();
        totalGroups = json.data?.length || 0;
      }

      if (usersRes.ok) {
        const json = await usersRes.json();
        totalContacts = json.data?.length || 0;
      }

      if (messagesRes.ok) {
        const json = await messagesRes.json();
        unreadMessages = json.data?.total || 0;
      }

      // Get online users count
      const onlineRes = await fetch(`${BACKEND_URL}/api/users?status=online`, { headers });
      let onlineUsers = 0;
      if (onlineRes.ok) {
        const json = await onlineRes.json();
        onlineUsers = json.data?.length || 0;
      }

      setStats({
        totalGroups,
        totalContacts,
        onlineUsers,
        unreadMessages,
      });
      setLoading(false);
    } catch (err) {
      console.error('Error loading dashboard stats:', err);
      setLoading(false);
    }
  }, []);

  const handleStartConversation = useCallback((userId: string) => {
    navigate(`/chat/conversation/${userId}`);
  }, [navigate]);

  const handleNavigateToGroups = () => {
    navigate('/groups');
  };

  const handleCreateNewGroup = () => {
    navigate('/groups/create');
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-slate-100 dark:from-slate-950 dark:to-slate-900 p-4">
      {/* Header */}
      <div className="max-w-7xl mx-auto mb-8">
        <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-4">
          <div>
            <h1 className="text-4xl font-bold text-foreground">Welcome back, {user?.username}</h1>
            <p className="text-muted-foreground mt-2">Manage your conversations and groups</p>
          </div>
          <div className="flex gap-2">
            <Button onClick={handleNavigateToGroups} variant="outline">
              <Users className="w-4 h-4 mr-2" />
              My Groups
            </Button>
            <Button onClick={handleCreateNewGroup}>
              <Plus className="w-4 h-4 mr-2" />
              New Group
            </Button>
          </div>
        </div>
      </div>

      {/* Stats Grid */}
      <div className="max-w-7xl mx-auto mb-8">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {/* Total Groups */}
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground flex items-center gap-2">
                <Users className="w-4 h-4" />
                Groups
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{stats.totalGroups}</div>
              <p className="text-xs text-muted-foreground">Active groups</p>
            </CardContent>
          </Card>

          {/* Total Contacts */}
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground flex items-center gap-2">
                <MessageSquare className="w-4 h-4" />
                Conversations
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{stats.totalContacts}</div>
              <p className="text-xs text-muted-foreground">Active chats</p>
            </CardContent>
          </Card>

          {/* Online Users */}
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground flex items-center gap-2">
                <TrendingUp className="w-4 h-4" />
                Online
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{stats.onlineUsers}</div>
              <p className="text-xs text-muted-foreground">Users online</p>
            </CardContent>
          </Card>

          {/* Unread Messages */}
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground flex items-center gap-2">
                <Activity className="w-4 h-4" />
                Unread
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{stats.unreadMessages}</div>
              <p className="text-xs text-muted-foreground">New messages</p>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Main Content - Tabs */}
      <div className="max-w-7xl mx-auto">
        <Tabs defaultValue="overview" className="w-full">
          <TabsList className="grid w-full grid-cols-3">
            <TabsTrigger value="overview">Overview</TabsTrigger>
            <TabsTrigger value="search">Search</TabsTrigger>
            <TabsTrigger value="notifications">Notifications</TabsTrigger>
          </TabsList>

          {/* Overview Tab */}
          <TabsContent value="overview" className="space-y-4">
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              {/* User List */}
              <div className="lg:col-span-2">
                <UserListCard
                  onUserClick={(userId: string) => {
                    setSelectedUser({ id: userId });
                    setShowUserProfile(true);
                  }}
                  showOnlineOnly={true}
                />
              </div>

              {/* Quick Stats Card */}
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Quick Actions</CardTitle>
                </CardHeader>
                <CardContent className="space-y-2">
                  <Button onClick={handleNavigateToGroups} className="w-full justify-start">
                    <Users className="w-4 h-4 mr-2" />
                    View All Groups
                  </Button>
                  <Button onClick={handleCreateNewGroup} variant="outline" className="w-full justify-start">
                    <Plus className="w-4 h-4 mr-2" />
                    Create New Group
                  </Button>
                  <Button variant="outline" className="w-full justify-start">
                    <MessageSquare className="w-4 h-4 mr-2" />
                    Start Conversation
                  </Button>
                  <Button variant="outline" className="w-full justify-start">
                    <Calendar className="w-4 h-4 mr-2" />
                    Schedule Meeting
                  </Button>
                </CardContent>
              </Card>
            </div>
          </TabsContent>

          {/* Search Tab */}
          <TabsContent value="search" className="space-y-4">
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              <div className="lg:col-span-2">
                <UserSearchPanel
                  onUserSelect={(user: any) => {
                    setSelectedUser(user);
                    setShowUserProfile(true);
                  }}
                  onStartConversation={handleStartConversation}
                />
              </div>

              {/* Search Tips */}
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Search Tips</CardTitle>
                </CardHeader>
                <CardContent className="space-y-3 text-sm">
                  <div>
                    <p className="font-medium text-foreground">Find People</p>
                    <p className="text-muted-foreground">Search by username or email to find users</p>
                  </div>
                  <div>
                    <p className="font-medium text-foreground">Start Chatting</p>
                    <p className="text-muted-foreground">Click the message icon to start a 1:1 conversation</p>
                  </div>
                  <div>
                    <p className="font-medium text-foreground">View Profiles</p>
                    <p className="text-muted-foreground">Click on a user to view their full profile</p>
                  </div>
                </CardContent>
              </Card>
            </div>
          </TabsContent>

          {/* Notifications Tab */}
          <TabsContent value="notifications" className="space-y-4">
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              <div className="lg:col-span-2">
                <NotificationPanel
                  onNotificationClick={(notification: any) => {
                    // Handle notification click - navigate to relevant page
                    if (notification.data?.groupId) {
                      navigate(`/chat/group/${notification.data.groupId}`);
                    } else if (notification.data?.userId) {
                      navigate(`/chat/conversation/${notification.data.userId}`);
                    }
                  }}
                />
              </div>

              {/* Notification Info */}
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">About Notifications</CardTitle>
                </CardHeader>
                <CardContent className="space-y-3 text-sm">
                  <div>
                    <p className="font-medium text-foreground">Group Events</p>
                    <p className="text-muted-foreground">Get notified when you're added to groups</p>
                  </div>
                  <div>
                    <p className="font-medium text-foreground">Role Changes</p>
                    <p className="text-muted-foreground">Be informed when your role changes</p>
                  </div>
                  <div>
                    <p className="font-medium text-foreground">Messages</p>
                    <p className="text-muted-foreground">Receive alerts for mentions and direct messages</p>
                  </div>
                </CardContent>
              </Card>
            </div>
          </TabsContent>
        </Tabs>
      </div>

      {/* User Profile Modal */}
      {selectedUser && (
        <UserProfileModal
          userId={selectedUser.id}
          isOpen={showUserProfile}
          onClose={() => setShowUserProfile(false)}
          onMessage={() => {
            handleStartConversation(selectedUser.id);
            setShowUserProfile(false);
          }}
        />
      )}
    </div>
  );
}
