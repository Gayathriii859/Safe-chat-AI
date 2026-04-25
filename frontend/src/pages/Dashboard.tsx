import { useEffect, useState } from 'react';
import { Card } from '../components/ui/card';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { ScrollArea } from '../components/ui/scroll-area';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../components/ui/tabs';
// Use backend API instead of Supabase
import { AlertTriangle, Shield, MessageSquare, TrendingUp, Home, User, Flag, Loader2 } from 'lucide-react';

const BACKEND_URL = (import.meta as any).env?.VITE_BACKEND_URL || 'http://localhost:4000';
import { useAuth } from '../hooks/useAuth';
import { useToast } from '../hooks/use-toast';
import { useNavigate, Link } from 'react-router-dom';

interface Message {
  id: string;
  content: string;
  is_abusive: boolean;
  is_flagged?: boolean;
  moderation_status?: string;
  review_status?: string;
  user_reports?: number;
  abuse_score: number;
  abuse_type: string | null;
  severity: string;
  created_at: string;
  profiles: {
    username: string;
  };
}

const Dashboard = () => {
  const [messages, setMessages] = useState<Message[]>([]);
  const [stats, setStats] = useState({ total: 0, flagged: 0, high: 0, medium: 0 });
  const [filter, setFilter] = useState<string>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [accessDenied, setAccessDenied] = useState(false);
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const { user, signOut, loading: authLoading } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();

  useEffect(() => {
    if (authLoading) return; // Still loading auth
    if (!user) {
      navigate('/auth');
      return;
    }
    initDashboard();
  }, [user, authLoading, navigate]);

  const initDashboard = async () => {
    setLoading(true);
    setError(null);
    setAccessDenied(false);
    try {
      const token = await window.storage.getItem('token');
      const rolesRes = await fetch(`${BACKEND_URL}/api/user_roles/${user?.id}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      });
      const rolesJson = (await rolesRes.json()) as { roles?: string[] };

      // All authenticated users can now access the dashboard
      await fetchData();
    } catch (err) {
      setError('Failed to initialize dashboard');
      setLoading(false);
    }
  };

  const fetchData = async () => {
    setLoading(true);
    setError(null);
    try {
      await Promise.all([fetchMessages(), fetchStats()]);
    } catch (err) {
      setError('Failed to load dashboard data');
      toast({
        title: 'Error',
        description: 'Failed to load dashboard data',
        variant: 'destructive',
      });
    } finally {
      setLoading(false);
    }
  };

  const fetchMessages = async () => {
    try {
      const token = await window.storage.getItem('token');
      const res = await fetch(`${BACKEND_URL}/api/messages/dashboard`, { 
        headers: token ? { Authorization: `Bearer ${token}` } : undefined 
      });
      if (!res.ok) throw new Error('Failed to fetch messages');
      const json = (await res.json()) as { data?: Message[] };
      setMessages(json.data || []);
    } catch (err) {
      console.error('Error fetching messages:', err);
      throw err;
    }
  };

  const fetchStats = async () => {
    try {
      const token = await window.storage.getItem('token');
      const res = await fetch(`${BACKEND_URL}/api/messages/dashboard`, { 
        headers: token ? { Authorization: `Bearer ${token}` } : undefined 
      });
      if (!res.ok) throw new Error('Failed to fetch stats');
      const json = (await res.json()) as { data?: Message[] };
      const data = json.data || [];
      const total = data.length;
      const flagged = data.filter((m) => m.is_abusive || m.is_flagged || m.moderation_status === 'flagged' || (m.user_reports || 0) > 0 || m.review_status === 'pending_review').length;
      const high = data.filter((m) => m.severity === 'high').length;
      const medium = data.filter((m) => m.severity === 'medium').length;
      setStats({ total, flagged, high, medium });
    } catch (err) {
      console.error('Error fetching stats:', err);
      throw err;
    }
  };

  const toggleFlag = async (messageId: string, currentStatus: boolean) => {
    setActionLoading(messageId);
    try {
      const token = await window.storage.getItem('token');
      const res = await fetch(`${BACKEND_URL}/api/messages/${messageId}/flag`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          is_abusive: !currentStatus,
          is_flagged: !currentStatus,
          severity: !currentStatus ? 'medium' : 'safe',
        }),
      });
      
      if (!res.ok) throw new Error('Failed to update flag');
      
      toast({
        title: 'Success',
        description: `Message ${!currentStatus ? 'flagged' : 'unflagged'} successfully`,
      });
      
      await initDashboard();
    } catch (err) {
      toast({
        title: 'Error',
        description: 'Failed to update flag status',
        variant: 'destructive',
      });
    } finally {
      setActionLoading(null);
    }
  };

  const filteredMessages = messages.filter(msg => {
    if (filter === 'all') return true;
    if (filter === 'flagged') return msg.is_abusive || msg.is_flagged || msg.moderation_status === 'flagged' || (msg.user_reports || 0) > 0 || msg.review_status === 'pending_review';
    return msg.severity === filter;
  });

  const getSeverityColor = (severity: string) => {
    switch (severity) {
      case 'high': return 'bg-destructive';
      case 'medium': return 'bg-warning';
      case 'low': return 'bg-accent';
      default: return 'bg-success';
    }
  };

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <div className="border-b border-border bg-card p-4">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-center gap-2 sm:gap-3">
            <div className="p-2 rounded-lg bg-gradient-primary shadow-glow">
              <Shield className="w-5 h-5 sm:w-6 sm:h-6 text-primary-foreground" />
            </div>
            <div>
              <h1 className="text-xl sm:text-2xl font-bold">Moderation Dashboard</h1>
              <p className="text-xs sm:text-sm text-muted-foreground">Monitor and manage content</p>
            </div>
          </div>
          <div className="flex items-center gap-2 sm:gap-4 flex-wrap">
            <Button variant="outline" size="sm" onClick={fetchData} disabled={loading}>
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : '🔄'}
              <span className="ml-2 hidden sm:inline">Refresh</span>
            </Button>
            <Link to="/">
              <Button variant="outline" size="sm">
                <Home className="w-4 h-4 sm:mr-2" />
                <span className="hidden sm:inline">Home</span>
              </Button>
            </Link>
            <Link to="/chat">
              <Button variant="outline" size="sm">
                <MessageSquare className="w-4 h-4 sm:mr-2" />
                <span className="hidden sm:inline">Chat</span>
              </Button>
            </Link>
            <Link to="/profile">
              <Button variant="outline" size="sm">
                <User className="w-4 h-4 sm:mr-2" />
                <span className="hidden sm:inline">Profile</span>
              </Button>
            </Link>
          </div>
        </div>
      </div>

      {loading && messages.length === 0 ? (
        <div className="flex items-center justify-center min-h-[60vh]">
          <div className="text-center">
            <Loader2 className="w-8 h-8 animate-spin mx-auto mb-4 text-primary" />
            <p className="text-muted-foreground">Loading dashboard...</p>
          </div>
        </div>
      ) : accessDenied ? (
        <div className="flex items-center justify-center min-h-[60vh]">
          <div className="text-center">
            <Shield className="w-8 h-8 mx-auto mb-4 text-warning" />
            <p className="text-warning font-semibold mb-2">Moderator/Admin access required</p>
            <p className="text-sm text-muted-foreground mb-4">Your account does not have permission to view the moderation dashboard.</p>
            <Link to="/chat">
              <Button variant="outline" size="sm">Go to Chat</Button>
            </Link>
          </div>
        </div>
      ) : error ? (
        <div className="flex items-center justify-center min-h-[60vh]">
          <div className="text-center">
            <AlertTriangle className="w-8 h-8 mx-auto mb-4 text-destructive" />
            <p className="text-destructive font-semibold mb-2">Error loading dashboard</p>
            <Button onClick={initDashboard} variant="outline" size="sm">
              Try Again
            </Button>
          </div>
        </div>
      ) : (
        <div className="max-w-7xl mx-auto p-3 sm:p-6 space-y-4 sm:space-y-6">
        {/* Stats Cards */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4">
          <Card className="p-3 sm:p-3 sm:p-6">
            <div className="flex flex-col sm:flex-row items-start sm:items-center gap-2 sm:gap-3">
              <MessageSquare className="w-6 h-6 sm:w-8 sm:h-8 text-primary" />
              <div>
                <p className="text-xs sm:text-sm text-muted-foreground">Total Messages</p>
                <p className="text-xl sm:text-2xl font-bold">{stats.total}</p>
              </div>
            </div>
          </Card>
          <Card className="p-3 sm:p-6">
            <div className="flex flex-col sm:flex-row items-start sm:items-center gap-2 sm:gap-3">
              <AlertTriangle className="w-6 h-6 sm:w-8 sm:h-8 text-warning" />
              <div>
                <p className="text-xs sm:text-sm text-muted-foreground">Flagged</p>
                <p className="text-xl sm:text-2xl font-bold">{stats.flagged}</p>
              </div>
            </div>
          </Card>
          <Card className="p-3 sm:p-6">
            <div className="flex flex-col sm:flex-row items-start sm:items-center gap-2 sm:gap-3">
              <Shield className="w-6 h-6 sm:w-8 sm:h-8 text-destructive" />
              <div>
                <p className="text-xs sm:text-sm text-muted-foreground">High Risk</p>
                <p className="text-xl sm:text-2xl font-bold">{stats.high}</p>
              </div>
            </div>
          </Card>
          <Card className="p-3 sm:p-6">
            <div className="flex flex-col sm:flex-row items-start sm:items-center gap-2 sm:gap-3">
              <TrendingUp className="w-6 h-6 sm:w-8 sm:h-8 text-accent" />
              <div>
                <p className="text-xs sm:text-sm text-muted-foreground">Medium Risk</p>
                <p className="text-xl sm:text-2xl font-bold">{stats.medium}</p>
              </div>
            </div>
          </Card>
        </div>

        {/* Messages List */}
        <Card className="p-3 sm:p-6">
          <Tabs defaultValue="all" onValueChange={setFilter}>
            <TabsList className="flex-wrap">
              <TabsTrigger value="all">All</TabsTrigger>
              <TabsTrigger value="flagged">Flagged</TabsTrigger>
              <TabsTrigger value="high">High Risk</TabsTrigger>
              <TabsTrigger value="medium">Medium Risk</TabsTrigger>
              <TabsTrigger value="low">Low Risk</TabsTrigger>
            </TabsList>

            <TabsContent value={filter} className="mt-4">
              <ScrollArea className="h-[400px] sm:h-[600px]">
                <div className="space-y-3 sm:space-y-4">
                  {filteredMessages.map((message) => (
                    <Card key={message.id} className="p-3 sm:p-4">
                      <div className="flex items-start justify-between gap-2 sm:gap-4">
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 mb-2 flex-wrap">
                            <span className="font-semibold text-sm sm:text-base truncate">{message.profiles.username}</span>
                            <Badge className={getSeverityColor(message.severity)}>
                              {message.severity}
                            </Badge>
                            {message.abuse_type && (
                              <Badge variant="destructive">{message.abuse_type}</Badge>
                            )}
                            {message.is_abusive && (
                              <Badge variant="outline" className="gap-1">
                                <Flag className="w-3 h-3" />
                                Flagged
                              </Badge>
                            )}
                          </div>
                          <p className="text-xs sm:text-sm mb-2 break-words">{message.content}</p>
                          <div className="flex items-center gap-2 sm:gap-4 text-xs text-muted-foreground flex-wrap">
                            <span>Toxicity: {Math.round(message.abuse_score * 100)}%</span>
                            <span>{message.created_at ? new Date(message.created_at).toLocaleString() : 'N/A'}</span>
                          </div>
                        </div>
                        <div className="flex-shrink-0">
                          <Button
                            variant={(message.is_abusive || message.is_flagged || message.moderation_status === 'flagged' || (message.user_reports || 0) > 0 || message.review_status === 'pending_review') ? 'outline' : 'destructive'}
                            size="sm"
                            onClick={() => toggleFlag(message.id, message.is_abusive || message.is_flagged || message.moderation_status === 'flagged' || (message.user_reports || 0) > 0 || message.review_status === 'pending_review')}
                            disabled={actionLoading === message.id}
                          >
                            {actionLoading === message.id ? (
                              <Loader2 className="w-4 h-4 animate-spin" />
                            ) : (message.is_abusive || message.is_flagged || message.moderation_status === 'flagged' || (message.user_reports || 0) > 0 || message.review_status === 'pending_review') ? (
                              <>
                                <Flag className="w-4 h-4 sm:mr-1" />
                                <span className="hidden sm:inline">Unflag</span>
                              </>
                            ) : (
                              <>
                                <Flag className="w-4 h-4 sm:mr-1" />
                                <span className="hidden sm:inline">Flag</span>
                              </>
                            )}
                          </Button>
                        </div>
                      </div>
                    </Card>
                  ))}
                  {filteredMessages.length === 0 && (
                    <div className="text-center py-12 text-muted-foreground">
                      No messages found
                    </div>
                  )}
                </div>
              </ScrollArea>
            </TabsContent>
          </Tabs>
        </Card>
        </div>
      )}
    </div>
  );
};

export default Dashboard;
