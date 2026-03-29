import { useState, useEffect } from 'react';
import { Button } from './ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from './ui/card';
import { X, Mail, Calendar, Badge, UserCheck, MessageSquare } from 'lucide-react';

interface UserProfile {
  id: string;
  username: string;
  email: string;
  avatar?: string;
  status?: 'online' | 'offline';
  created_at?: string;
  role?: string;
}

interface UserProfileModalProps {
  userId: string;
  isOpen: boolean;
  onClose: () => void;
  currentUserRole?: string;
  onMessage?: (userId: string) => void;
  onAddToGroup?: (userId: string) => void;
  onRemoveFromGroup?: (userId: string) => void;
  canRemove?: boolean;
}

const BACKEND_URL = (import.meta as any).env?.VITE_BACKEND_URL || 'http://localhost:4000';

export default function UserProfileModal({
  userId,
  isOpen,
  onClose,
  currentUserRole,
  onMessage,
  onAddToGroup,
  onRemoveFromGroup,
  canRemove = false,
}: UserProfileModalProps) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen || !userId) return;
    fetchUserProfile();
  }, [isOpen, userId]);

  const fetchUserProfile = async () => {
    try {
      setLoading(true);
      setError(null);

      let token: string | null = null;
      try {
        token = window.storage ? await window.storage.getItem('token') : null;
      } catch {
        token = localStorage.getItem('token');
      }

      const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};
      const res = await fetch(`${BACKEND_URL}/api/profiles/${userId}`, { headers });

      if (!res.ok) {
        throw new Error('Failed to fetch user profile');
      }

      const json = await res.json();
      setUser(json.profile || json);
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : 'Failed to load profile';
      setError(errorMsg);
      console.error('Error fetching user profile:', err);
    } finally {
      setLoading(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
      <Card className="w-full max-w-md">
        <CardHeader className="flex flex-row items-start justify-between pb-3">
          <div>
            <CardTitle>User Profile</CardTitle>
            <CardDescription>View user details</CardDescription>
          </div>
          <Button
            variant="ghost"
            size="sm"
            className="h-6 w-6 p-0"
            onClick={onClose}
          >
            <X className="w-4 h-4" />
          </Button>
        </CardHeader>

        <CardContent className="space-y-6">
          {loading ? (
            <div className="flex items-center justify-center py-8">
              <div className="w-8 h-8 border-2 border-primary border-t-transparent rounded-full animate-spin" />
            </div>
          ) : error ? (
            <div className="p-4 bg-destructive/10 border border-destructive/30 text-destructive rounded">
              {error}
            </div>
          ) : user ? (
            <>
              {/* Avatar & Basic Info */}
              <div className="text-center space-y-3">
                <div className="w-16 h-16 rounded-full bg-gradient-primary flex items-center justify-center text-lg font-bold text-white mx-auto">
                  {user.username?.charAt(0).toUpperCase() || 'U'}
                </div>
                <div>
                  <h3 className="text-lg font-semibold">{user.username}</h3>
                  <div className="flex items-center justify-center gap-2 mt-1">
                    <div
                      className={`w-2 h-2 rounded-full ${
                        user.status === 'online' ? 'bg-green-500' : 'bg-slate-400'
                      }`}
                    />
                    <span className="text-xs text-muted-foreground">
                      {user.status === 'online' ? 'Online' : 'Offline'}
                    </span>
                  </div>
                </div>
              </div>

              {/* Details */}
              <div className="space-y-3 border-t border-b border-border py-4">
                <div className="flex items-center gap-3">
                  <Mail className="w-4 h-4 text-muted-foreground" />
                  <div>
                    <p className="text-xs text-muted-foreground">Email</p>
                    <p className="text-sm font-medium break-all">{user.email}</p>
                  </div>
                </div>

                {user.role && (
                  <div className="flex items-center gap-3">
                    <Badge className="w-4 h-4 text-muted-foreground" />
                    <div>
                      <p className="text-xs text-muted-foreground">Role</p>
                      <p className="text-sm font-medium capitalize">{user.role}</p>
                    </div>
                  </div>
                )}

                {user.created_at && (
                  <div className="flex items-center gap-3">
                    <Calendar className="w-4 h-4 text-muted-foreground" />
                    <div>
                      <p className="text-xs text-muted-foreground">Joined</p>
                      <p className="text-sm font-medium">
                        {new Date(user.created_at).toLocaleDateString()}
                      </p>
                    </div>
                  </div>
                )}
              </div>

              {/* Actions */}
              <div className="flex flex-col gap-2">
                {onMessage && (
                  <Button
                    onClick={() => {
                      onMessage(userId);
                      onClose();
                    }}
                    className="w-full bg-primary hover:bg-primary/90"
                  >
                    <MessageSquare className="w-4 h-4 mr-2" />
                    Message User
                  </Button>
                )}

                {onAddToGroup && (
                  <Button
                    onClick={() => {
                      onAddToGroup(userId);
                      onClose();
                    }}
                    variant="outline"
                  >
                    <UserCheck className="w-4 h-4 mr-2" />
                    Add to Group
                  </Button>
                )}

                {onRemoveFromGroup && canRemove && (
                  <Button
                    onClick={() => {
                      if (confirm('Remove this user from the group?')) {
                        onRemoveFromGroup(userId);
                        onClose();
                      }
                    }}
                    variant="destructive"
                  >
                    Remove from Group
                  </Button>
                )}
              </div>
            </>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}
