import React, { useState, useEffect } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Card } from './ui/card';
import { useAuth } from '../hooks/useAuth';
import { useToast } from '../hooks/use-toast';
import { Settings, Users, Edit2, Trash2, Save, X, Crown, Shield, LogOut, ChevronDown, ChevronUp } from 'lucide-react';

interface Group {
  id: string;
  name: string;
  description?: string;
  member_count?: number;
  created_at?: string;
  ownerId?: string;
  owner_id?: string;
}

interface GroupMember {
  user_id: string;
  username: string;
  role: 'Owner' | 'Admin' | 'Member';
  joinedAt?: string;
}

interface GroupSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  group: Group | null;
  onUpdateSuccess?: () => void;
}

const BACKEND_URL = (import.meta as any).env?.VITE_BACKEND_URL || 'http://localhost:4000';

export default function GroupSettingsModal({ isOpen, onClose, group, onUpdateSuccess }: GroupSettingsModalProps) {
  const { user } = useAuth();
  const { toast } = useToast();
  const [isEditing, setIsEditing] = useState(false);
  const [loading, setLoading] = useState(false);
  const [formData, setFormData] = useState({
    name: '',
    description: ''
  });
  const [members, setMembers] = useState<GroupMember[]>([]);
  const [loadingMembers, setLoadingMembers] = useState(false);

  // Role management modals
  const [showTransferOwnershipModal, setShowTransferOwnershipModal] = useState(false);
  const [showPromoteModal, setShowPromoteModal] = useState(false);
  const [showDemoteModal, setShowDemoteModal] = useState(false);
  const [showAddMemberModal, setShowAddMemberModal] = useState(false);
  const [selectedMemberForAction, setSelectedMemberForAction] = useState<GroupMember | null>(null);
  const [transferToMember, setTransferToMember] = useState<GroupMember | null>(null);
  const [newMemberEmail, setNewMemberEmail] = useState('');

  const isOwner = user?.id === (group?.ownerId || group?.owner_id);
  const userRole = members.find(m => m.user_id === user?.id)?.role;
  const isAdminOrOwner = userRole === 'Admin' || userRole === 'Owner';

  useEffect(() => {
    if (isOpen && group) {
      setFormData({
        name: group.name || '',
        description: group.description || ''
      });
      setIsEditing(false);
      fetchGroupMembers();
    }
  }, [isOpen, group]);

  const fetchGroupMembers = async () => {
    if (!group?.id) return;
    try {
      setLoadingMembers(true);
      const token = await window.storage.getItem('token');
      const res = await fetch(`${BACKEND_URL}/api/groups/${group.id}/members`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });

      if (res.ok) {
        const data = await res.json();
        setMembers(data.data || []);
      }
    } catch (err) {
      console.error('Failed to fetch group members:', err);
    } finally {
      setLoadingMembers(false);
    }
  };

  const handleUpdateGroup = async () => {
    if (!group?.id) {
      console.error('Group ID is missing');
      toast({ title: 'Error', description: 'Group information missing', variant: 'destructive' });
      return;
    }
    if (!formData.name.trim()) {
      toast({ title: 'Error', description: 'Group name is required', variant: 'destructive' });
      return;
    }

    try {
      setLoading(true);
      const token = await window.storage.getItem('token');
      const res = await fetch(`${BACKEND_URL}/api/groups/${group.id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          name: formData.name.trim(),
          description: formData.description.trim()
        })
      });

      const data = await res.json();
      if (res.ok) {
        toast({ title: 'Success', description: 'Group updated successfully' });
        setIsEditing(false);
        onUpdateSuccess?.();
      } else {
        console.error('Update group error:', data);
        toast({ title: 'Error', description: data.message || data.error || 'Failed to update group', variant: 'destructive' });
      }
    } catch (err) {
      console.error('Update group exception:', err);
      toast({ title: 'Error', description: 'Failed to update group', variant: 'destructive' });
    } finally {
      setLoading(false);
    }
  };

  const handlePromoteToAdmin = async (memberId: string) => {
    if (!group?.id) {
      console.error('Group ID is missing');
      return;
    }
    try {
      setLoading(true);
      const token = await window.storage.getItem('token');
      const res = await fetch(`${BACKEND_URL}/api/groups/${group.id}/make-admin`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ userId: memberId })
      });

      const data = await res.json();
      if (res.ok) {
        toast({ title: 'Success', description: 'Member promoted to Admin' });
        setShowPromoteModal(false);
        setSelectedMemberForAction(null);
        await fetchGroupMembers();
      } else {
        console.error('Promote error:', data);
        toast({ title: 'Error', description: data.message || data.error || 'Failed to promote member', variant: 'destructive' });
      }
    } catch (err) {
      console.error('Promote exception:', err);
      toast({ title: 'Error', description: 'Failed to promote member', variant: 'destructive' });
    } finally {
      setLoading(false);
    }
  };

  const handleDemoteFromAdmin = async (memberId: string) => {
    if (!group?.id) {
      console.error('Group ID is missing');
      return;
    }
    try {
      setLoading(true);
      const token = await window.storage.getItem('token');
      const res = await fetch(`${BACKEND_URL}/api/groups/${group.id}/remove-admin`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ userId: memberId })
      });

      const data = await res.json();
      if (res.ok) {
        toast({ title: 'Success', description: 'Admin demoted to Member' });
        setShowDemoteModal(false);
        setSelectedMemberForAction(null);
        await fetchGroupMembers();
      } else {
        console.error('Demote error:', data);
        toast({ title: 'Error', description: data.message || data.error || 'Failed to demote member', variant: 'destructive' });
      }
    } catch (err) {
      console.error('Demote exception:', err);
      toast({ title: 'Error', description: 'Failed to demote member', variant: 'destructive' });
    } finally {
      setLoading(false);
    }
  };

  const handleRemoveMember = async (memberId: string) => {
    if (!group?.id) {
      console.error('Group ID is missing');
      toast({ title: 'Error', description: 'Group information missing', variant: 'destructive' });
      return;
    }
    if (!confirm('Are you sure you want to remove this member from the group?')) return;

    try {
      setLoading(true);
      const token = await window.storage.getItem('token');
      const res = await fetch(`${BACKEND_URL}/api/groups/${group.id}/remove-member`, {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ userId: memberId })
      });

      const data = await res.json();
      if (res.ok) {
        toast({ title: 'Success', description: 'Member removed from group' });
        await fetchGroupMembers();
      } else {
        console.error('Remove member error:', data);
        toast({ title: 'Error', description: data.message || data.error || 'Failed to remove member', variant: 'destructive' });
      }
    } catch (err) {
      console.error('Remove member exception:', err);
      toast({ title: 'Error', description: 'Failed to remove member', variant: 'destructive' });
    } finally {
      setLoading(false);
    }
  };

  const handleTransferOwnership = async () => {
    if (!group?.id || !transferToMember) {
      console.error('Group ID or transfer member missing');
      return;
    }
    if (!confirm('Are you sure you want to transfer group ownership? This action cannot be undone.')) return;

    try {
      setLoading(true);
      const token = await window.storage.getItem('token');
      const res = await fetch(`${BACKEND_URL}/api/groups/${group.id}/transfer-ownership`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ 
          userId: transferToMember.user_id,
          roleAfterTransfer: 'Admin'
        })
      });

      const data = await res.json();
      if (res.ok) {
        toast({ title: 'Success', description: 'Ownership transferred successfully' });
        setShowTransferOwnershipModal(false);
        setTransferToMember(null);
        await fetchGroupMembers();
        onUpdateSuccess?.();
      } else {
        console.error('Transfer ownership error:', data);
        toast({ title: 'Error', description: data.message || data.error || 'Failed to transfer ownership', variant: 'destructive' });
      }
    } catch (err) {
      console.error('Transfer ownership exception:', err);
      toast({ title: 'Error', description: 'Failed to transfer ownership', variant: 'destructive' });
    } finally {
      setLoading(false);
    }
  };

  const handleLeaveGroup = async () => {
    if (!group?.id) {
      console.error('Group ID is missing');
      toast({ title: 'Error', description: 'Group information missing', variant: 'destructive' });
      return;
    }
    if (isOwner) {
      toast({
        title: 'Cannot Leave',
        description: 'As the owner, you must transfer ownership first before leaving the group.',
        variant: 'destructive'
      });
      return;
    }

    if (!confirm('Are you sure you want to leave this group?')) return;

    try {
      setLoading(true);
      const token = await window.storage.getItem('token');
      const res = await fetch(`${BACKEND_URL}/api/groups/${group.id}/leave`, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${token}` }
      });

      const data = await res.json();
      if (res.ok) {
        toast({ title: 'Success', description: 'You have left the group' });
        onUpdateSuccess?.();
        onClose();
      } else {
        console.error('Leave group error:', data);
        toast({ title: 'Error', description: data.message || data.error || 'Failed to leave group', variant: 'destructive' });
      }
    } catch (err) {
      console.error('Leave group exception:', err);
      toast({ title: 'Error', description: 'Failed to leave group', variant: 'destructive' });
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteGroup = async () => {
    if (!group?.id) {
      console.error('Group ID is missing');
      toast({ title: 'Error', description: 'Group information missing', variant: 'destructive' });
      return;
    }
    if (!confirm('Are you sure you want to delete this group? This cannot be undone.')) return;

    try {
      setLoading(true);
      const token = await window.storage.getItem('token');
      const res = await fetch(`${BACKEND_URL}/api/groups/${group.id}`, {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${token}` }
      });

      const data = await res.json();
      if (res.ok) {
        toast({ title: 'Success', description: 'Group deleted successfully' });
        onUpdateSuccess?.();
        onClose();
      } else {
        console.error('Delete group error:', data);
        toast({ title: 'Error', description: data.message || data.error || 'Failed to delete group', variant: 'destructive' });
      }
    } catch (err) {
      console.error('Delete group exception:', err);
      toast({ title: 'Error', description: 'Failed to delete group', variant: 'destructive' });
    } finally {
      setLoading(false);
    }
  };

  const handleAddMember = async () => {
    if (!group?.id) {
      console.error('Group ID is missing');
      toast({ title: 'Error', description: 'Group information missing', variant: 'destructive' });
      return;
    }
    if (!newMemberEmail.trim()) {
      toast({ title: 'Error', description: 'Please enter a user email or ID', variant: 'destructive' });
      return;
    }

    try {
      setLoading(true);
      const token = await window.storage.getItem('token');
      const res = await fetch(`${BACKEND_URL}/api/groups/${group.id}/add-member`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ userId: newMemberEmail })
      });

      const data = await res.json();
      if (res.ok) {
        toast({ title: 'Success', description: 'Member added to group' });
        setNewMemberEmail('');
        setShowAddMemberModal(false);
        await fetchGroupMembers();
      } else {
        console.error('Add member error:', data);
        toast({ title: 'Error', description: data.message || data.error || 'Failed to add member', variant: 'destructive' });
      }
    } catch (err) {
      console.error('Add member exception:', err);
      toast({ title: 'Error', description: 'Failed to add member', variant: 'destructive' });
    } finally {
      setLoading(false);
    }
  };

  if (!group) return null;

  return (
    <>
      <Dialog open={isOpen} onOpenChange={onClose}>
        <DialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Settings className="w-5 h-5" />
              Group Settings
            </DialogTitle>
            <DialogDescription>Manage group information and members</DialogDescription>
          </DialogHeader>

          <div className="space-y-6 py-4">
            {/* Group Stats Section */}
            <Card className="p-4 bg-primary/5">
              <div className="grid grid-cols-3 gap-4">
                <div className="text-center">
                  <p className="text-xs text-slate-500 dark:text-slate-400 uppercase">Members</p>
                  <p className="text-lg font-semibold text-primary">{members.length}</p>
                </div>
                <div className="text-center">
                  <p className="text-xs text-slate-500 dark:text-slate-400 uppercase">Role</p>
                  <p className="text-lg font-semibold text-blue-600 capitalize">{userRole || 'N/A'}</p>
                </div>
                <div className="text-center">
                  <p className="text-xs text-slate-500 dark:text-slate-400 uppercase">Created</p>
                  <p className="text-sm font-semibold text-slate-900 dark:text-white">
                    {group?.created_at ? new Date(group.created_at).toLocaleDateString() : 'N/A'}
                  </p>
                </div>
              </div>
            </Card>

            {/* Group Info Section */}
            <Card className="p-4">
              <div className="flex items-center justify-between mb-4">
                <h3 className="font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                  <Edit2 className="w-4 h-4" />
                  Group Information
                </h3>
                {!isEditing && (isOwner || isAdminOrOwner) && (
                  <Button size="sm" variant="outline" onClick={() => setIsEditing(true)}>
                    Edit
                  </Button>
                )}
              </div>

              {isEditing ? (
                <div className="space-y-4">
                  <div>
                    <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-2">
                      Group Name
                    </label>
                    <Input
                      value={formData.name}
                      onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                      placeholder="Enter group name"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-2">
                      Description
                    </label>
                    <Input
                      value={formData.description}
                      onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                      placeholder="Enter group description"
                    />
                  </div>
                  <div className="flex gap-2">
                    <Button size="sm" onClick={handleUpdateGroup} disabled={loading}>
                      <Save className="w-4 h-4 mr-2" />
                      Save Changes
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => setIsEditing(false)} disabled={loading}>
                      Cancel
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  <div>
                    <p className="text-sm text-slate-500 dark:text-slate-400">Group Name</p>
                    <p className="font-medium text-slate-900 dark:text-white">{formData.name}</p>
                  </div>
                  <div>
                    <p className="text-sm text-slate-500 dark:text-slate-400">Description</p>
                    <p className="text-slate-900 dark:text-white">{formData.description || 'No description'}</p>
                  </div>
                </div>
              )}
            </Card>

            {/* Members Section */}
            <Card className="p-4">
              <div className="flex items-center justify-between mb-4">
                <h3 className="font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                  <Users className="w-4 h-4" />
                  Members ({members.length})
                </h3>
                {(isOwner || isAdminOrOwner) && (
                  <Button 
                    size="sm" 
                    variant="outline" 
                    onClick={() => setShowAddMemberModal(true)}
                    disabled={loading}
                  >
                    + Add Member
                  </Button>
                )}
              </div>

              {loadingMembers ? (
                <p className="text-sm text-slate-500">Loading members...</p>
              ) : members.length === 0 ? (
                <p className="text-sm text-slate-500">No members found</p>
              ) : (
                <div className="space-y-2">
                  {members.map((member) => (
                    <div key={member.user_id} className="flex items-center justify-between p-3 bg-slate-50 dark:bg-slate-900 rounded">
                      <div className="flex items-center gap-3 flex-1 min-w-0">
                        <div className="w-8 h-8 rounded-full bg-primary/20 flex items-center justify-center flex-shrink-0">
                          <span className="text-xs font-bold text-primary">
                            {((member.username || member.name) || 'U').charAt(0).toUpperCase()}
                          </span>
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-medium text-slate-900 dark:text-white truncate">
                            {member.username}
                            {member.user_id === user?.id && <span className="text-xs text-primary ml-2">(You)</span>}
                          </p>
                          <div className="flex items-center gap-2">
                            {member.role === 'Owner' && <Crown className="w-3 h-3 text-yellow-500" />}
                            {member.role === 'Admin' && <Shield className="w-3 h-3 text-blue-500" />}
                            <span className="text-xs text-slate-500 capitalize">{member.role}</span>
                          </div>
                        </div>
                      </div>

                      {/* Action Buttons - For Owner and Admin */}
                      {(isOwner || (isAdminOrOwner && member.role !== 'Owner')) && member.user_id !== user?.id && (
                        <div className="flex gap-1 flex-wrap justify-end">
                          {member.role === 'Member' && (
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => {
                                setSelectedMemberForAction(member);
                                setShowPromoteModal(true);
                              }}
                              disabled={loading}
                              title="Promote to Admin"
                            >
                              <ChevronUp className="w-3 h-3" />
                            </Button>
                          )}
                          {member.role === 'Admin' && isOwner && (
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => {
                                setSelectedMemberForAction(member);
                                setShowDemoteModal(true);
                              }}
                              disabled={loading}
                              title="Demote to Member"
                            >
                              <ChevronDown className="w-3 h-3" />
                            </Button>
                          )}
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => handleRemoveMember(member.user_id)}
                            disabled={loading}
                            title="Remove member"
                          >
                            <X className="w-3 h-3 text-destructive" />
                          </Button>
                          {isOwner && member.role !== 'Owner' && (
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => {
                                setTransferToMember(member);
                                setShowTransferOwnershipModal(true);
                              }}
                              disabled={loading}
                              title="Transfer ownership"
                            >
                              <Crown className="w-3 h-3 text-yellow-500" />
                            </Button>
                          )}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </Card>

            {/* Action Buttons */}
            <div className="border-t pt-4 space-y-2">
              <div className="flex gap-2 flex-wrap">
                {!isOwner && (
                  <Button variant="destructive" size="sm" onClick={handleLeaveGroup} disabled={loading}>
                    <LogOut className="w-4 h-4 mr-2" />
                    Leave Group
                  </Button>
                )}
                {isOwner && (
                  <Button variant="destructive" size="sm" onClick={handleDeleteGroup} disabled={loading}>
                    <Trash2 className="w-4 h-4 mr-2" />
                    Delete Group
                  </Button>
                )}
              </div>
              <p className="text-xs text-slate-500">
                {isOwner ? 'As owner, you can delete the group or transfer ownership to another member.' : 'As a member, you can leave the group at any time.'}
              </p>
            </div>

            {/* Footer Buttons */}
            <div className="flex gap-2 justify-end">
              <Button variant="outline" onClick={onClose}>
                Close
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Promote Modal */}
      {selectedMemberForAction && (
        <Dialog open={showPromoteModal} onOpenChange={setShowPromoteModal}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Promote to Admin</DialogTitle>
            </DialogHeader>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Are you sure you want to promote <strong>{selectedMemberForAction.username}</strong> to Admin? They will be able to add/remove members and manage the group.
            </p>
            <div className="flex gap-2 justify-end">
              <Button variant="outline" onClick={() => setShowPromoteModal(false)}>
                Cancel
              </Button>
              <Button
                onClick={() => handlePromoteToAdmin(selectedMemberForAction.user_id)}
                disabled={loading}
              >
                Promote
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      )}

      {/* Demote Modal */}
      {selectedMemberForAction && (
        <Dialog open={showDemoteModal} onOpenChange={setShowDemoteModal}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Demote from Admin</DialogTitle>
            </DialogHeader>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Are you sure you want to demote <strong>{selectedMemberForAction.username}</strong> from Admin to Member? They will lose their admin permissions.
            </p>
            <div className="flex gap-2 justify-end">
              <Button variant="outline" onClick={() => setShowDemoteModal(false)}>
                Cancel
              </Button>
              <Button
                onClick={() => handleDemoteFromAdmin(selectedMemberForAction.user_id)}
                disabled={loading}
              >
                Demote
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      )}

      {/* Transfer Ownership Modal */}
      {transferToMember && (
        <Dialog open={showTransferOwnershipModal} onOpenChange={setShowTransferOwnershipModal}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Transfer Ownership</DialogTitle>
            </DialogHeader>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Are you sure you want to transfer group ownership to <strong>{transferToMember.username}</strong>? You will become an Admin and can no longer delete or transfer the group.
            </p>
            <div className="flex gap-2 justify-end">
              <Button variant="outline" onClick={() => setShowTransferOwnershipModal(false)}>
                Cancel
              </Button>
              <Button
                onClick={handleTransferOwnership}
                disabled={loading}
              >
                Transfer
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      )}

      {/* Add Member Modal */}
      <Dialog open={showAddMemberModal} onOpenChange={setShowAddMemberModal}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add Member to Group</DialogTitle>
            <DialogDescription>Enter the email address of the user you want to add</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <Input
              placeholder="Enter user email or ID"
              value={newMemberEmail}
              onChange={(e) => setNewMemberEmail(e.target.value)}
              disabled={loading}
            />
            <div className="flex gap-2 justify-end">
              <Button 
                variant="outline" 
                onClick={() => {
                  setShowAddMemberModal(false);
                  setNewMemberEmail('');
                }}
                disabled={loading}
              >
                Cancel
              </Button>
              <Button
                onClick={handleAddMember}
                disabled={loading || !newMemberEmail.trim()}
              >
                Add Member
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
