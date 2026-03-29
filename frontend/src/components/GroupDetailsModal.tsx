import { useState, useEffect } from 'react';
import { Button } from './ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from './ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from './ui/tabs';
import { X, Users, Settings, Lock, Loader2, Edit2 } from 'lucide-react';
import { Input } from './ui/input';
import { useToast } from '../hooks/use-toast';
import GroupMembersCard from './GroupMembersCard';
import AddMemberModal from './AddMemberModal';

interface GroupMember {
  user_id: string;
  username: string;
  email?: string;
  role: 'owner' | 'admin' | 'member';
  status?: 'online' | 'offline';
  joined_at?: string;
}

interface GroupDetails {
  id: string;
  name: string;
  description?: string;
  ownerId: string;
  owner?: { username: string };
  members: GroupMember[];
  member_count?: number;
  created_at?: string;
}

interface GroupDetailsModalProps {
  groupId: string;
  isOpen: boolean;
  onClose: () => void;
  currentUserRole?: 'owner' | 'admin' | 'member';
}

const BACKEND_URL = (import.meta as any).env?.VITE_BACKEND_URL || 'http://localhost:4000';

export default function GroupDetailsModal({
  groupId,
  isOpen,
  onClose,
  currentUserRole = 'member',
}: GroupDetailsModalProps) {
  const [group, setGroup] = useState<GroupDetails | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showAddMember, setShowAddMember] = useState(false);
  const [isEditingGroup, setIsEditingGroup] = useState(false);
  const [editFormData, setEditFormData] = useState({ name: '', description: '' });
  const [isSaving, setIsSaving] = useState(false);
  const { toast } = useToast();

  useEffect(() => {
    if (!isOpen || !groupId) return;
    fetchGroupDetails();
  }, [isOpen, groupId]);

  const fetchGroupDetails = async () => {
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
      const res = await fetch(`${BACKEND_URL}/api/groups/${groupId}`, { headers });

      if (!res.ok) {
        throw new Error('Failed to fetch group details');
      }

      const json = await res.json();
      setGroup(json.data || json);
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : 'Failed to load group';
      setError(errorMsg);
      console.error('Error fetching group details:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleEditGroupClick = () => {
    if (group) {
      setEditFormData({
        name: group.name,
        description: group.description || '',
      });
      setIsEditingGroup(true);
    }
  };

  const handleSaveGroupEdit = async () => {
    if (!editFormData.name.trim()) {
      toast({
        title: 'Error',
        description: 'Group name is required',
        variant: 'destructive',
      });
      return;
    }

    try {
      setIsSaving(true);
      let token: string | null = null;
      try {
        token = window.storage ? await window.storage.getItem('token') : null;
      } catch {
        token = localStorage.getItem('token');
      }

      if (!token) throw new Error('Not authenticated');

      const res = await fetch(`${BACKEND_URL}/api/groups/${groupId}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          name: editFormData.name.trim(),
          description: editFormData.description.trim(),
        }),
      });

      if (!res.ok) {
        throw new Error('Failed to update group');
      }

      toast({
        title: 'Success',
        description: 'Group updated successfully',
      });

      setIsEditingGroup(false);
      await fetchGroupDetails();
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : 'Failed to update group';
      toast({
        title: 'Error',
        description: errorMsg,
        variant: 'destructive',
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleRemoveMember = async (userId: string) => {
    try {
      let token: string | null = null;
      try {
        token = window.storage ? await window.storage.getItem('token') : null;
      } catch {
        token = localStorage.getItem('token');
      }

      if (!token) throw new Error('Not authenticated');

      const res = await fetch(`${BACKEND_URL}/api/groups/${groupId}/remove-member`, {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ userId }),
      });

      if (!res.ok) {
        throw new Error('Failed to remove member');
      }

      toast({
        title: 'Success',
        description: 'Member removed from group',
      });

      await fetchGroupDetails();
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : 'Failed to remove member';
      toast({
        title: 'Error',
        description: errorMsg,
        variant: 'destructive',
      });
    }
  };

  const handlePromoteAdmin = async (userId: string) => {
    try {
      let token: string | null = null;
      try {
        token = window.storage ? await window.storage.getItem('token') : null;
      } catch {
        token = localStorage.getItem('token');
      }

      if (!token) throw new Error('Not authenticated');

      const res = await fetch(`${BACKEND_URL}/api/groups/${groupId}/make-admin`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ userId }),
      });

      if (!res.ok) {
        throw new Error('Failed to promote member');
      }

      toast({
        title: 'Success',
        description: 'Member promoted to Admin',
      });

      await fetchGroupDetails();
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : 'Failed to promote member';
      toast({
        title: 'Error',
        description: errorMsg,
        variant: 'destructive',
      });
    }
  };

  const handleDemoteAdmin = async (userId: string) => {
    try {
      let token: string | null = null;
      try {
        token = window.storage ? await window.storage.getItem('token') : null;
      } catch {
        token = localStorage.getItem('token');
      }

      if (!token) throw new Error('Not authenticated');

      const res = await fetch(`${BACKEND_URL}/api/groups/${groupId}/remove-admin`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ userId }),
      });

      if (!res.ok) {
        throw new Error('Failed to demote admin');
      }

      toast({
        title: 'Success',
        description: 'Admin demoted to Member',
      });

      await fetchGroupDetails();
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : 'Failed to demote admin';
      toast({
        title: 'Error',
        description: errorMsg,
        variant: 'destructive',
      });
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
      <Card className="w-full max-w-2xl max-h-[90vh] overflow-y-auto">
        <CardHeader className="flex flex-row items-start justify-between pb-3 sticky top-0 bg-card border-b">
          <div>
            <CardTitle>{loading ? 'Loading...' : group?.name || 'Group Details'}</CardTitle>
            <CardDescription>Manage group and members</CardDescription>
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

        <CardContent className="pt-6">
          {loading ? (
            <div className="flex items-center justify-center py-12">
              <Loader2 className="w-8 h-8 animate-spin" />
            </div>
          ) : error ? (
            <div className="p-4 bg-destructive/10 border border-destructive/30 text-destructive rounded">
              {error}
            </div>
          ) : group ? (
            <Tabs defaultValue="details" className="w-full">
              <TabsList className="grid w-full grid-cols-3">
                <TabsTrigger value="details">Details</TabsTrigger>
                <TabsTrigger value="members">
                  <Users className="w-4 h-4 mr-2" />
                  Members
                </TabsTrigger>
                {currentUserRole === 'owner' && (
                  <TabsTrigger value="settings">
                    <Settings className="w-4 h-4 mr-2" />
                    Settings
                  </TabsTrigger>
                )}
              </TabsList>

              {/* Details Tab */}
              <TabsContent value="details" className="space-y-4">
                <div className="space-y-3">
                  <div>
                    <p className="text-sm text-muted-foreground">Group Name</p>
                    <p className="font-semibold">{group.name}</p>
                  </div>

                  {group.description && (
                    <div>
                      <p className="text-sm text-muted-foreground">Description</p>
                      <p className="text-sm">{group.description}</p>
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <p className="text-sm text-muted-foreground">Owner</p>
                      <p className="font-semibold">{group.owner?.username || 'Unknown'}</p>
                    </div>
                    <div>
                      <p className="text-sm text-muted-foreground">Members</p>
                      <p className="font-semibold">{group.member_count || group.members?.length || 0}</p>
                    </div>
                  </div>

                  {group.created_at && (
                    <div>
                      <p className="text-sm text-muted-foreground">Created</p>
                      <p className="font-semibold">
                        {new Date(group.created_at).toLocaleDateString()}
                      </p>
                    </div>
                  )}
                </div>
              </TabsContent>

              {/* Members Tab */}
              <TabsContent value="members">
                <GroupMembersCard
                  groupId={groupId}
                  members={group.members || []}
                  currentUserRole={currentUserRole}
                  onAddMember={() => setShowAddMember(true)}
                  onRemoveMember={handleRemoveMember}
                  onPromoteAdmin={handlePromoteAdmin}
                  onDemoteAdmin={handleDemoteAdmin}
                />
              </TabsContent>

              {/* Settings Tab (Owner Only) */}
              {currentUserRole === 'owner' && (
                <TabsContent value="settings" className="space-y-4">
                  {!isEditingGroup ? (
                    <Card>
                      <CardHeader>
                        <CardTitle className="flex items-center justify-between">
                          <span className="flex items-center gap-2">
                            <Settings className="w-4 h-4" />
                            Group Settings
                          </span>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={handleEditGroupClick}
                            disabled={loading}
                          >
                            <Edit2 className="w-4 h-4 mr-2" />
                            Edit
                          </Button>
                        </CardTitle>
                      </CardHeader>
                      <CardContent className="space-y-4">
                        <div>
                          <p className="text-sm text-muted-foreground mb-1">Group Name</p>
                          <p className="font-semibold">{group.name}</p>
                        </div>
                        {group.description && (
                          <div>
                            <p className="text-sm text-muted-foreground mb-1">Description</p>
                            <p className="text-sm">{group.description}</p>
                          </div>
                        )}
                      </CardContent>
                    </Card>
                  ) : (
                    <Card>
                      <CardHeader>
                        <CardTitle className="flex items-center gap-2">
                          <Edit2 className="w-4 h-4" />
                          Edit Group Details
                        </CardTitle>
                      </CardHeader>
                      <CardContent className="space-y-4">
                        <div className="space-y-2">
                          <label className="text-sm font-medium">Group Name</label>
                          <Input
                            value={editFormData.name}
                            onChange={(e) =>
                              setEditFormData({ ...editFormData, name: e.target.value })
                            }
                            placeholder="Enter group name"
                            disabled={isSaving}
                          />
                        </div>

                        <div className="space-y-2">
                          <label className="text-sm font-medium">Description</label>
                          <Input
                            value={editFormData.description}
                            onChange={(e) =>
                              setEditFormData({ ...editFormData, description: e.target.value })
                            }
                            placeholder="Enter group description (optional)"
                            disabled={isSaving}
                          />
                        </div>

                        <div className="flex gap-2 justify-end pt-4">
                          <Button
                            variant="outline"
                            onClick={() => setIsEditingGroup(false)}
                            disabled={isSaving}
                          >
                            Cancel
                          </Button>
                          <Button
                            onClick={handleSaveGroupEdit}
                            disabled={isSaving}
                          >
                            {isSaving && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
                            {isSaving ? 'Saving...' : 'Save Changes'}
                          </Button>
                        </div>
                      </CardContent>
                    </Card>
                  )}
                </TabsContent>
              )}
            </Tabs>
          ) : null}
        </CardContent>
      </Card>

      {/* Add Member Modal */}
      <AddMemberModal
        groupId={groupId}
        isOpen={showAddMember}
        onClose={() => setShowAddMember(false)}
        onMemberAdded={fetchGroupDetails}
        currentMembers={group?.members?.map((m) => m.user_id) || []}
      />
    </div>
  );
}
