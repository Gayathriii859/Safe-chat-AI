import { useEffect, useState, type ChangeEvent } from 'react';
import { useNavigate } from 'react-router-dom';
// using backend APIs
import { useAuth } from '../hooks/useAuth';

const BACKEND_URL = (import.meta as any).env?.VITE_BACKEND_URL || 'http://localhost:4000';
import { Button } from '../components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../components/ui/select';
import { Textarea } from '../components/ui/textarea';
import { useToast } from '../hooks/use-toast';
import { Shield, AlertTriangle, Ban, Clock, Home, Loader2, RefreshCcw } from 'lucide-react';

interface Message {
  id: string;
  content: string;
  user_id: string;
  abuse_type: string;
  severity: string;
  abuse_score: number;
  created_at: string;
  profiles: {
    username: string;
  };
}

const ModeratorPanel = () => {
  const { user, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const { toast } = useToast();
  const [messages, setMessages] = useState<Message[]>([]);
  const [isModerator, setIsModerator] = useState(false);
  const [loading, setLoading] = useState(true);
  const [fetchingMessages, setFetchingMessages] = useState(false);
  const [actionSubmitting, setActionSubmitting] = useState(false);
  const [selectedMessage, setSelectedMessage] = useState<Message | null>(null);
  const [actionType, setActionType] = useState<string>('');
  const [reason, setReason] = useState('');

  useEffect(() => {
    checkModeratorStatus();
  }, [user, authLoading]);

  const checkModeratorStatus = async () => {
    if (authLoading) return; // Still loading auth
    if (!user) {
      navigate('/auth');
      return;
    }
    try {
  const token = await window.storage.getItem('token');
  const res = await fetch(`${BACKEND_URL}/api/admin/has_role?_user_id=${user.id}&_role=moderator`, { headers: token ? { Authorization: `Bearer ${token}` } : undefined });
  const json = await res.json();
  const res2 = await fetch(`${BACKEND_URL}/api/admin/has_role?_user_id=${user.id}&_role=admin`, { headers: token ? { Authorization: `Bearer ${token}` } : undefined });
      const json2 = await res2.json();
      if (json.has || json2.has) {
        setIsModerator(true);
        fetchFlaggedMessages();
      } else {
      toast({
        title: 'Access Denied',
        description: 'You need moderator privileges to access this page.',
        variant: 'destructive',
      });
      navigate('/');
    }
    } catch (err) {
      console.error('Error checking moderator status:', err);
      setLoading(false);
      return;
    }
    setLoading(false);
  };

  const fetchFlaggedMessages = async () => {
    setFetchingMessages(true);
    try {
      const token = await window.storage.getItem('token');
      const res = await fetch(`${BACKEND_URL}/api/messages/flagged`, { 
        headers: token ? { Authorization: `Bearer ${token}` } : undefined 
      });
      
      if (!res.ok) {
        throw new Error('Failed to fetch flagged messages');
      }
      
      const json = await res.json();
      setMessages(json.data || []);
    } catch (err) {
      console.error('Error fetching messages:', err);
      toast({
        title: 'Error',
        description: 'Failed to load flagged messages',
        variant: 'destructive',
      });
    } finally {
      setFetchingMessages(false);
    }
  };

  const handleModeratorAction = async () => {
    if (!selectedMessage || !actionType || !reason.trim()) {
      toast({
        title: 'Missing Information',
        description: 'Please select an action and provide a reason.',
        variant: 'destructive',
      });
      return;
    }

    const expiresAt = actionType === 'temp_ban' 
      ? new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString()
      : null;

    setActionSubmitting(true);
    try {
      const token = await window.storage.getItem('token');
      const res = await fetch(`${BACKEND_URL}/api/moderation_actions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          message_id: selectedMessage.id,
          user_id: selectedMessage.user_id,
          moderator_id: user?.id,
          action_type: actionType,
          reason,
          expires_at: expiresAt,
        }),
      });
      
      if (!res.ok) {
        const json = await res.json();
        throw new Error(json.error || 'Failed to record action');
      }

      toast({
        title: 'Action Recorded',
        description: `Moderation action "${actionType}" has been applied successfully.`,
      });

      // Reset form
      setSelectedMessage(null);
      setActionType('');
      setReason('');
      
      // Refresh the list
      await fetchFlaggedMessages();
    } catch (error: any) {
      toast({
        title: 'Error',
        description: error.message || 'Failed to record moderation action.',
        variant: 'destructive',
      });
    } finally {
      setActionSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="text-muted-foreground">Loading...</div>
      </div>
    );
  }

  if (!isModerator) {
    return null;
  }

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border">
        <div className="container mx-auto px-4 py-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Shield className="w-6 h-6 sm:w-8 sm:h-8 text-primary" />
            <h1 className="text-xl sm:text-2xl font-bold">Moderator Panel</h1>
          </div>
          <div className="flex items-center gap-2">
            <Button 
              variant="outline" 
              size="sm" 
              onClick={fetchFlaggedMessages}
              disabled={fetchingMessages}
            >
              {fetchingMessages ? (
                <Loader2 className="w-4 h-4 animate-spin sm:mr-2" />
              ) : (
                <RefreshCcw className="w-4 h-4 sm:mr-2" />
              )}
              <span className="hidden sm:inline">Refresh</span>
            </Button>
            <Button variant="outline" size="sm" onClick={() => navigate('/')}>
              <Home className="w-4 h-4 sm:mr-2" />
              <span className="hidden sm:inline">Home</span>
            </Button>
          </div>
        </div>
      </header>

      <div className="container mx-auto px-3 sm:px-4 py-4 sm:py-8">
        <div className="grid grid-cols-1 gap-4 sm:gap-6">
          {/* Flagged Messages List */}
          <Card>
            <CardHeader>
              <CardTitle className="text-lg sm:text-xl">Flagged Messages</CardTitle>
              <CardDescription className="text-sm">
                Messages detected as potentially abusive
                {messages.length > 0 && (
                  <span className="ml-2 font-semibold text-primary">({messages.length} flagged)</span>
                )}
              </CardDescription>
            </CardHeader>
            <CardContent>
              {fetchingMessages && messages.length === 0 ? (
                <div className="flex items-center justify-center py-12">
                  <div className="text-center">
                    <Loader2 className="w-8 h-8 animate-spin mx-auto mb-4 text-primary" />
                    <p className="text-muted-foreground">Loading flagged messages...</p>
                  </div>
                </div>
              ) : (
                <div className="space-y-3 sm:space-y-4 max-h-[400px] sm:max-h-[600px] overflow-y-auto">
                  {messages.length === 0 ? (
                    <div className="text-center text-muted-foreground py-8">
                      No flagged messages at this time
                    </div>
                  ) : (
                    messages.map((message) => (
                      <div
                        key={message.id}
                        className={`p-3 sm:p-4 border rounded-lg cursor-pointer transition-all ${
                          selectedMessage?.id === message.id
                            ? 'border-primary bg-primary/5'
                            : 'border-border hover:border-primary/50'
                        }`}
                        onClick={() => setSelectedMessage(message)}
                      >
                        <div className="flex items-start justify-between mb-2 gap-2">
                          <span className="font-semibold text-sm sm:text-base truncate">{message.profiles?.username}</span>
                          <span
                            className={`px-2 py-1 rounded text-xs flex-shrink-0 ${
                              message.severity === 'high'
                                ? 'bg-destructive/20 text-destructive'
                                : message.severity === 'medium'
                                ? 'bg-warning/20 text-warning'
                                : 'bg-muted text-muted-foreground'
                            }`}
                          >
                            {message.severity}
                          </span>
                        </div>
                        <p className="text-xs sm:text-sm mb-2 break-words">{message.content}</p>
                        <div className="flex gap-2 text-xs text-muted-foreground flex-wrap">
                          <span>{message.abuse_type}</span>
                          <span>•</span>
                          <span>Score: {(message.abuse_score * 100).toFixed(0)}%</span>
                          <span>•</span>
                          <span>{message.created_at ? new Date(message.created_at).toLocaleString() : 'N/A'}</span>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Moderation Actions */}
          <Card>
            <CardHeader>
              <CardTitle className="text-lg sm:text-xl">Take Action</CardTitle>
              <CardDescription className="text-sm">
                {selectedMessage
                  ? 'Select an action and provide a reason'
                  : 'Select a message to take action'}
              </CardDescription>
            </CardHeader>
            <CardContent>
              {selectedMessage ? (
                <div className="space-y-3 sm:space-y-4">
                  <div className="p-3 sm:p-4 border border-border rounded-lg bg-card">
                    <div className="font-semibold mb-2 text-sm sm:text-base">Selected Message:</div>
                    <p className="text-xs sm:text-sm mb-2 break-words">{selectedMessage.content}</p>
                    <div className="text-xs text-muted-foreground">
                      By: {selectedMessage.profiles?.username}
                    </div>
                  </div>

                  <div className="space-y-2">
                    <label className="text-sm font-medium">Action Type</label>
                    <Select value={actionType} onValueChange={setActionType}>
                      <SelectTrigger>
                        <SelectValue placeholder="Select action type" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="warning">
                          <div className="flex items-center gap-2">
                            <AlertTriangle className="w-4 h-4 text-warning" />
                            Warning
                          </div>
                        </SelectItem>
                        <SelectItem value="temp_ban">
                          <div className="flex items-center gap-2">
                            <Clock className="w-4 h-4 text-warning" />
                            Temporary Ban (7 days)
                          </div>
                        </SelectItem>
                        <SelectItem value="permanent_ban">
                          <div className="flex items-center gap-2">
                            <Ban className="w-4 h-4 text-destructive" />
                            Permanent Ban
                          </div>
                        </SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-2">
                    <label className="text-sm font-medium">Reason</label>
                    <Textarea
                      placeholder="Explain the reason for this action..."
                      value={reason}
                      onChange={(e: ChangeEvent<HTMLTextAreaElement>) => setReason(e.target.value)}
                      rows={4}
                    />
                  </div>

                  <div className="flex flex-col sm:flex-row gap-2">
                    <Button
                      onClick={handleModeratorAction}
                      disabled={!actionType || !reason.trim() || actionSubmitting}
                      className="flex-1"
                      size="sm"
                    >
                      {actionSubmitting ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin mr-2" />
                          Applying...
                        </>
                      ) : (
                        'Apply Action'
                      )}
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setSelectedMessage(null);
                        setActionType('');
                        setReason('');
                      }}
                      disabled={actionSubmitting}
                    >
                      Cancel
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="text-center text-muted-foreground py-12">
                  Select a message from the list to take moderation action
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
};

export default ModeratorPanel;
