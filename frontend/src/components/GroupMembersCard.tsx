import { useState, useEffect } from 'react';
import { Button } from './ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from './ui/card';
import { Crown, Shield, Users, Trash2, UserPlus, Loader2 } from 'lucide-react';
import { useToast } from '../hooks/use-toast';

interface GroupMember {
  user_id: string;
  username: string;
  email?: string;
  role: 'owner' | 'admin' | 'member';
  status?: 'online' | 'offline';
  joined_at?: string;
}

interface GroupMembersCardProps {
  groupId: string;
  members: GroupMember[];
  currentUserRole?: 'owner' | 'admin' | 'member';
  loading?: boolean;
  onAddMember?: () => void;
  onRemoveMember?: (userId: string) => void;
  onPromoteAdmin?: (userId: string) => void;
  onDemoteAdmin?: (userId: string) => void;
  onMemberClick?: (userId: string) => void;
}

interface ConfirmAction {
  type: 'promote' | 'demote' | 'remove' | null;
  userId: string;
  username: string;
}

export default function GroupMembersCard({
  groupId,
  members,
  currentUserRole = 'member',
  loading = false,
  onAddMember,
  onRemoveMember,
  onPromoteAdmin,
  onDemoteAdmin,
  onMemberClick,
}: GroupMembersCardProps) {
  const { toast } = useToast();
  const [inProgress, setInProgress] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<ConfirmAction>({ type: null, userId: '', username: '' });

  const getRoleIcon = (role: string) => {
    switch (role) {
      case 'owner':
        return <Crown className="w-4 h-4 text-yellow-500" />;
      case 'admin':
        return <Shield className="w-4 h-4 text-blue-500" />;
      default:
        return <Users className="w-4 h-4 text-slate-400" />;
    }
  };

  const getRoleBadgeColor = (role: string) => {
    switch (role) {
      case 'owner':
        return 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-100';
      case 'admin':
        return 'bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-100';
      default:
        return 'bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-100';
    }
  };

  const canManage = currentUserRole === 'owner' || currentUserRole === 'admin';
  const canPromote = currentUserRole === 'owner';

  const handleRemove = (userId: string, username: string) => {
    setConfirmAction({ type: 'remove', userId, username });
  };

  const handlePromote = (userId: string, username: string) => {
    setConfirmAction({ type: 'promote', userId, username });
  };

  const handleDemote = (userId: string, username: string) => {
    setConfirmAction({ type: 'demote', userId, username });
  };

  const handleConfirm = async () => {
    if (!confirmAction.type) return;

    try {
      setInProgress(confirmAction.userId);

      switch (confirmAction.type) {
        case 'promote':
          onPromoteAdmin?.(confirmAction.userId);
          break;
        case 'demote':
          onDemoteAdmin?.(confirmAction.userId);
          break;
        case 'remove':
          onRemoveMember?.(confirmAction.userId);
          break;
      }
    } finally {
      setInProgress(null);
      setConfirmAction({ type: null, userId: '', username: '' });
    }
  };

  const getConfirmMessage = () => {
    switch (confirmAction.type) {
      case 'promote':
        return `Make ${confirmAction.username} an Admin? They will have moderation privileges.`;
      case 'demote':
        return `Demote ${confirmAction.username} from Admin? They will become a regular member.`;
      case 'remove':
        return `Remove ${confirmAction.username} from the group? This action cannot be undone.`;
      default:
        return '';
    }
  };

  if (loading) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Group Members</CardTitle>
        </CardHeader>
        <CardContent className="flex items-center justify-center py-8">
          <Loader2 className="w-6 h-6 animate-spin" />
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <div>
          <CardTitle>Group Members</CardTitle>
          <CardDescription>{members.length} member{members.length !== 1 ? 's' : ''}</CardDescription>
        </div>
        {canManage && (
          <Button
            size="sm"
            onClick={onAddMember}
            className="bg-primary hover:bg-primary/90"
          >
            <UserPlus className="w-4 h-4 mr-2" />
            Add Member
          </Button>
        )}
      </CardHeader>

      <CardContent>
        <div className="space-y-2">
          {members.map((member) => (
            <div
              key={member.user_id}
              className="flex items-center justify-between p-3 hover:bg-accent rounded-lg transition-colors group"
            >
              <div
                className="flex-1 flex items-center gap-3 cursor-pointer min-w-0"
                onClick={() => onMemberClick?.(member.user_id)}
              >
                <div className="w-10 h-10 rounded-full bg-gradient-primary flex items-center justify-center text-sm font-bold text-white flex-shrink-0">
                  {member.username?.charAt(0).toUpperCase() || 'U'}
                </div>

                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <p className="font-medium truncate">{member.username}</p>
                    <div className="flex items-center gap-2 flex-shrink-0">
                      {getRoleIcon(member.role)}
                      <span
                        className={`text-xs px-2 py-1 rounded-full font-medium ${getRoleBadgeColor(
                          member.role
                        )}`}
                      >
                        {member.role ? member.role.charAt(0).toUpperCase() + member.role.slice(1) : 'Member'}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 text-xs text-muted-foreground">
                    <div
                      className={`w-2 h-2 rounded-full ${
                        member.status === 'online' ? 'bg-green-500' : 'bg-slate-400'
                      }`}
                    />
                    <span>{member.status === 'online' ? 'Online' : 'Offline'}</span>
                  </div>
                </div>
              </div>

              {/* Actions */}
              {canManage && member.role !== 'owner' && (
                <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity flex-shrink-0">
                  {canPromote && member.role === 'member' && (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => handlePromote(member.user_id, member.username)}
                      disabled={inProgress === member.user_id}
                      title="Make Admin"
                    >
                      <Shield className="w-4 h-4" />
                    </Button>
                  )}

                  {canPromote && member.role === 'admin' && (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => handleDemote(member.user_id, member.username)}
                      disabled={inProgress === member.user_id}
                      title="Demote Admin"
                    >
                      <Users className="w-4 h-4" />
                    </Button>
                  )}

                  {(currentUserRole === 'owner' ||
                    (currentUserRole === 'admin' && member.role === 'member')) && (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="text-destructive hover:text-destructive"
                      onClick={() => handleRemove(member.user_id, member.username)}
                      disabled={inProgress === member.user_id}
                      title="Remove Member"
                    >
                      {inProgress === member.user_id ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Trash2 className="w-4 h-4" />
                      )}
                    </Button>
                  )}
                </div>
              )}
            </div>
          ))}

          {members.length === 0 && (
            <div className="text-center py-8 text-muted-foreground">
              No members yet
            </div>
          )}
        </div>
      </CardContent>

      {/* Confirmation Dialog */}
      {confirmAction.type && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <Card className="w-full max-w-sm">
            <CardHeader>
              <CardTitle>Confirm Action</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <p className="text-sm text-muted-foreground">{getConfirmMessage()}</p>
              <div className="flex gap-2 justify-end">
                <Button
                  variant="outline"
                  onClick={() => setConfirmAction({ type: null, userId: '', username: '' })}
                >
                  Cancel
                </Button>
                <Button
                  onClick={handleConfirm}
                  disabled={inProgress === confirmAction.userId}
                  className={confirmAction.type === 'remove' ? 'bg-destructive hover:bg-destructive/90' : ''}
                >
                  {inProgress === confirmAction.userId ? (
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  ) : null}
                  {confirmAction.type === 'promote' && 'Make Admin'}
                  {confirmAction.type === 'demote' && 'Demote'}
                  {confirmAction.type === 'remove' && 'Remove'}
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      )}
    </Card>
  );
}
