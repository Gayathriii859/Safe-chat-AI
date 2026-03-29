import { useState, useEffect, useCallback } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import { Badge } from './ui/badge';
import {
  Activity,
  UserPlus,
  UserMinus,
  Crown,
  Shield,
  LogOut,
  Loader2,
} from 'lucide-react';

interface ActivityLog {
  id: string;
  type: 'member_added' | 'member_removed' | 'role_changed' | 'group_created' | 'group_updated';
  actor: {
    id: string;
    username: string;
  };
  target?: {
    id: string;
    username: string;
  };
  details: Record<string, any>;
  createdAt: string;
}

interface GroupActivitiesLogProps {
  groupId: string;
  maxHeight?: string;
}

const BACKEND_URL = (import.meta as any).env?.VITE_BACKEND_URL || 'http://localhost:4000';

export default function GroupActivitiesLog({ groupId, maxHeight = 'max-h-96' }: GroupActivitiesLogProps) {
  const [activities, setActivities] = useState<ActivityLog[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchActivities();
    const interval = setInterval(fetchActivities, 15000); // Refresh every 15 seconds
    return () => clearInterval(interval);
  }, [groupId]);

  const fetchActivities = useCallback(async () => {
    try {
      let token: string | null = null;
      try {
        token = window.storage ? await window.storage.getItem('token') : null;
      } catch {
        token = localStorage.getItem('token');
      }

      const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};
      const res = await fetch(`${BACKEND_URL}/api/groups/${groupId}/activities`, { headers });

      if (res.ok) {
        const json = await res.json();
        setActivities(json.data || []);
      }
      setLoading(false);
    } catch (err) {
      console.error('Error fetching activities:', err);
      setLoading(false);
    }
  }, [groupId]);

  const getActivityIcon = (type: string) => {
    switch (type) {
      case 'member_added':
        return <UserPlus className="w-4 h-4" />;
      case 'member_removed':
        return <UserMinus className="w-4 h-4" />;
      case 'role_changed':
        return <Shield className="w-4 h-4" />;
      case 'group_created':
        return <Activity className="w-4 h-4" />;
      case 'group_updated':
        return <Activity className="w-4 h-4" />;
      default:
        return <Activity className="w-4 h-4" />;
    }
  };

  const getActivityMessage = (activity: ActivityLog) => {
    switch (activity.type) {
      case 'member_added':
        return `${activity.actor.username} added ${activity.target?.username}`;
      case 'member_removed':
        return `${activity.actor.username} removed ${activity.target?.username}`;
      case 'role_changed':
        return `${activity.actor.username} changed ${activity.target?.username}'s role to ${activity.details.new_role}`;
      case 'group_created':
        return `${activity.actor.username} created the group`;
      case 'group_updated':
        return `${activity.actor.username} updated group settings`;
      default:
        return 'Activity occurred';
    }
  };

  const getActivityColor = (type: string) => {
    switch (type) {
      case 'member_added':
        return 'bg-green-50 dark:bg-green-900/20';
      case 'member_removed':
        return 'bg-red-50 dark:bg-red-900/20';
      case 'role_changed':
        return 'bg-blue-50 dark:bg-blue-900/20';
      case 'group_created':
      case 'group_updated':
        return 'bg-purple-50 dark:bg-purple-900/20';
      default:
        return 'bg-slate-50 dark:bg-slate-900/20';
    }
  };

  const formatTime = (dateString: string) => {
    const date = new Date(dateString);
    const now = new Date();
    const diff = now.getTime() - date.getTime();

    // Less than a minute
    if (diff < 60000) return 'just now';

    // Less than an hour
    if (diff < 3600000) {
      const mins = Math.floor(diff / 60000);
      return `${mins}m ago`;
    }

    // Less than a day
    if (diff < 86400000) {
      const hours = Math.floor(diff / 3600000);
      return `${hours}h ago`;
    }

    // Less than a week
    if (diff < 604800000) {
      const days = Math.floor(diff / 86400000);
      return `${days}d ago`;
    }

    // Otherwise show the date
    return date.toLocaleDateString();
  };

  return (
    <Card className="h-full flex flex-col">
      <CardHeader className="flex-shrink-0">
        <CardTitle className="flex items-center gap-2">
          <Activity className="w-5 h-5" />
          Group Activity
        </CardTitle>
      </CardHeader>

      <CardContent className="flex-1 flex flex-col min-w-0">
        <div className={`flex-1 overflow-y-auto space-y-2 ${maxHeight}`}>
          {loading ? (
            <div className="flex items-center justify-center py-8">
              <Loader2 className="w-4 h-4 animate-spin" />
            </div>
          ) : activities.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground text-sm">
              No activities yet
            </div>
          ) : (
            activities.map((activity) => (
              <div
                key={activity.id}
                className={`p-3 rounded-lg border transition-colors ${getActivityColor(activity.type)}`}
              >
                <div className="flex items-start gap-3">
                  {/* Icon */}
                  <div className="mt-1 flex-shrink-0 text-muted-foreground">
                    {getActivityIcon(activity.type)}
                  </div>

                  {/* Content */}
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-foreground">
                      {getActivityMessage(activity)}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {formatTime(activity.createdAt)}
                    </p>
                  </div>

                  {/* Badge */}
                  {activity.details.new_role && (
                    <Badge variant="outline" className="flex-shrink-0">
                      {activity.details.new_role === 'admin' ? (
                        <Shield className="w-3 h-3 mr-1" />
                      ) : (
                        <Crown className="w-3 h-3 mr-1" />
                      )}
                      {activity.details.new_role}
                    </Badge>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </CardContent>
    </Card>
  );
}
