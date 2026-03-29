import { useEffect, useState, useCallback, type ChangeEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { Button } from '../components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/card';
import { Input } from '../components/ui/input';
import { useToast } from '../hooks/use-toast';
import { User, Home, Shield, MessageSquare, Key, Save, X, Copy, RefreshCw, LogOut, Check, AlertTriangle } from 'lucide-react';

import nacl from 'tweetnacl';
import { encodeBase64, decodeBase64 } from 'tweetnacl-util';

const Profile = () => {
  const { user, signOut, updateUser, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const { toast } = useToast();
  
  const [username, setUsername] = useState('');
  const [initialUsername, setInitialUsername] = useState('');
  const [roles, setRoles] = useState<string[]>([]);
  const [messageStats, setMessageStats] = useState({ total: 0, flagged: 0 });
  const [loading, setLoading] = useState(true);
  const [updating, setUpdating] = useState(false);
  const [refreshingStats, setRefreshingStats] = useState(false);
  
  const [publicKey, setPublicKey] = useState<string | null>(null);
  const [hasSecret, setHasSecret] = useState<boolean>(false);
  const [showImportForm, setShowImportForm] = useState(false);
  const [secretInput, setSecretInput] = useState('');
  const [importError, setImportError] = useState<string | null>(null);

  const fetchProfileData = useCallback(async () => {
    if (!user) return;
    try {
      const token = await window.storage.getItem('token');
      const headers = token ? { Authorization: `Bearer ${token}` } : undefined;
      const base = ((import.meta as any).env?.VITE_BACKEND_URL as string) || 'http://localhost:4000';
      
      // Fetch Profile & Roles in parallel
      const [profileRes, rolesRes] = await Promise.all([
        fetch(`${base}/api/profiles/${user.id}`, { headers }),
        fetch(`${base}/api/user_roles/${user.id}`, { headers })
      ]);

      const profileJson = await profileRes.json();
      if (profileJson.profile) {
        const fetchedUsername = profileJson.profile.username || '';
        setUsername(fetchedUsername);
        setInitialUsername(fetchedUsername);
        setPublicKey(profileJson.profile?.public_key || null);
        // Sync to Auth context
        updateUser({ username: fetchedUsername });
      }

      const rolesJson = await rolesRes.json();
      setRoles(rolesJson.roles || ['user']);

    } catch (err) {
      console.error('Profile fetch error', err);
      toast({
        title: 'Error',
        description: 'Failed to load profile data.',
        variant: 'destructive',
      });
    } finally {
      setLoading(false);
    }
  }, [user, toast, updateUser]);

  const fetchMessageStats = useCallback(async (isSilent = false) => {
    if (!user) return;
    if (!isSilent) setRefreshingStats(true);
    try {
      const token = await window.storage.getItem('token');
      const headers = token ? { Authorization: `Bearer ${token}` } : undefined;
      const base = ((import.meta as any).env?.VITE_BACKEND_URL as string) || 'http://localhost:4000';
      
      const msgsRes = await fetch(`${base}/api/messages?user_id=${user.id}`, { headers });
      const msgsJson = await msgsRes.json();
      const all = msgsJson.data || [];
      const flagged = all.filter((m: any) => m.is_abusive).length;
      setMessageStats({ total: all.length, flagged });
    } catch (err) {
      console.error('Stats fetch error', err);
    } finally {
      setRefreshingStats(false);
    }
  }, [user]);

  useEffect(() => {
    if (authLoading) return; // Still loading auth
    if (!user) {
      navigate('/auth');
      return;
    }
    
    fetchProfileData();
    fetchMessageStats(true);
    
    (async () => {
      try {
        const sec = await window.storage.getItem('e2ee_secret');
        setHasSecret(!!sec);
      } catch (e) {
        console.debug('could not read e2ee_secret', e);
      }
    })();
  }, [user, authLoading, navigate, fetchProfileData, fetchMessageStats]);

  const handleUpdateProfile = async () => {
    if (!user || !username.trim()) return;
    const newUsername = username.trim();
    if (newUsername === initialUsername) return;

    setUpdating(true);
    try {
      const token = await window.storage.getItem('token');
      const base = ((import.meta as any).env?.VITE_BACKEND_URL as string) || 'http://localhost:4000';
      const res = await fetch(`${base}/api/profiles/${user.id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ username: newUsername }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed');
      
      setInitialUsername(newUsername);
      updateUser({ username: newUsername });
      
      toast({
        title: 'Profile Updated',
        description: 'Your username has been updated successfully.',
      });
    } catch (error) {
      toast({
        title: 'Error',
        description: error instanceof Error ? error.message : 'Failed to update profile.',
        variant: 'destructive',
      });
    } finally {
      setUpdating(false);
    }
  };

  const handleSignOut = async () => {
    await signOut();
    navigate('/');
  };

  const handleGenerateAndUploadKey = async () => {
    if (!user) return;
    try {
      const kp = nacl.box.keyPair();
      const pub = encodeBase64(kp.publicKey);
      const sec = encodeBase64(kp.secretKey);
      
      await window.storage.setItem('e2ee_pub', pub);
      await window.storage.setItem('e2ee_secret', sec);
      
      const token = await window.storage.getItem('token');
      const base = ((import.meta as any).env?.VITE_BACKEND_URL as string) || 'http://localhost:4000';
      const res = await fetch(`${base}/api/keys`, { 
        method: 'POST', 
        headers: { 
          'Content-Type': 'application/json', 
          ...(token ? { Authorization: `Bearer ${token}` } : {}) 
        }, 
        body: JSON.stringify({ public_key: pub }) 
      });
      
      if (!res.ok) throw new Error('upload failed');
      
      setPublicKey(pub);
      setHasSecret(true);
      toast({ title: 'E2EE Enabled', description: 'Your public key was uploaded and keys saved locally.' });
    } catch (err) {
      console.error('upload key failed', err);
      toast({ title: 'Error', description: 'Failed to upload public key', variant: 'destructive' });
    }
  };

  const exportSecret = async () => {
    const sec = await window.storage.getItem('e2ee_secret');
    if (!sec) { 
      toast({ title: 'No secret', description: 'No secret key found', variant: 'destructive' }); 
      return; 
    }
    await navigator.clipboard?.writeText(sec);
    toast({ title: 'Copied', description: 'Private key copied to clipboard. Keep it safe!' });
  };

  const clearSecret = async () => {
    if (confirm('Are you sure you want to remove your private key from this browser? You will not be able to decrypt your messages without it.')) {
      await window.storage.removeItem('e2ee_secret');
      setHasSecret(false);
      toast({ title: 'Cleared', description: 'Private key removed from this browser' });
    }
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen gap-4">
        <RefreshCw className="w-8 h-8 text-primary animate-spin" />
        <div className="text-muted-foreground animate-pulse">Loading profile...</div>
      </div>
    );
  }

  const isUsernameChanged = username !== initialUsername && username.trim().length > 0;

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950">
      <header className="border-b bg-white dark:bg-slate-900 sticky top-0 z-10 shadow-sm">
        <div className="container mx-auto px-4 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="bg-primary/10 p-2 rounded-lg">
              <User className="w-6 h-6 text-primary" />
            </div>
            <h1 className="text-xl font-bold bg-clip-text text-transparent bg-gradient-to-r from-primary to-blue-600">User Profile</h1>
          </div>
          <Button variant="ghost" size="sm" onClick={() => navigate('/')} className="hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors">
            <Home className="w-4 h-4 mr-2" />
            Home
          </Button>
        </div>
      </header>

      <div className="container mx-auto px-4 py-8 max-w-4xl">
        <div className="grid gap-6">
          {/* Profile Details */}
          <Card className="overflow-hidden border-none shadow-md">
            <div className="h-2 bg-gradient-to-r from-primary via-blue-500 to-indigo-600" />
            <CardHeader className="bg-white dark:bg-slate-900">
              <CardTitle>Profile Detail</CardTitle>
              <CardDescription>Manage your account identity and security</CardDescription>
            </CardHeader>
            <CardContent className="space-y-6 pt-6">
              <div className="grid sm:grid-cols-2 gap-6">
                <div className="space-y-2">
                  <label className="text-sm font-semibold text-slate-700 dark:text-slate-300">Email Address</label>
                  <div className="relative group">
                    <Input value={user?.email || ''} disabled className="bg-slate-50 dark:bg-slate-800 border-slate-200 cursor-not-allowed opacity-80" />
                    <div className="absolute right-3 top-2.5">
                      <Shield className="w-4 h-4 text-slate-400" />
                    </div>
                  </div>
                  <p className="text-[10px] text-slate-500">Your email is used for account recovery and notifications</p>
                </div>
                
                <div className="space-y-2">
                  <label className="text-sm font-semibold text-slate-700 dark:text-slate-300">Display Name</label>
                  <div className="flex gap-2">
                    <Input
                      value={username}
                      onChange={(e: ChangeEvent<HTMLInputElement>) => setUsername(e.target.value)}
                      placeholder="e.g. Alex"
                      className={`transition-all duration-200 ${isUsernameChanged ? 'border-primary ring-1 ring-primary' : ''}`}
                    />
                    <Button 
                      onClick={handleUpdateProfile} 
                      disabled={!isUsernameChanged || updating}
                      className="bg-primary hover:bg-primary/90 transition-all active:scale-95"
                    >
                      {updating ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                      <span className="ml-2 hidden sm:inline">Save</span>
                    </Button>
                  </div>
                </div>
              </div>

              {/* Encryption Section */}
              <div className="border-t border-slate-100 dark:border-slate-800 pt-6">
                <div className="flex items-center gap-2 mb-4">
                  <Key className="w-4 h-4 text-primary" />
                  <h3 className="font-semibold">Security & Encryption</h3>
                </div>
                
                <div className="bg-slate-50 dark:bg-slate-900/50 rounded-xl p-5 space-y-4 border border-slate-100 dark:border-slate-800">
                  <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-4">
                    <div>
                      <p className="text-sm font-medium">Public Encryption Key</p>
                      <p className="text-xs text-slate-500 max-w-md">Required for others to send you encrypted messages that only you can read.</p>
                    </div>
                    
                    {!publicKey ? (
                      <Button onClick={handleGenerateAndUploadKey} size="sm" className="bg-indigo-600 hover:bg-indigo-700">
                        <RefreshCw className="w-3 h-3 mr-2" />
                        Generate Keys
                      </Button>
                    ) : (
                      <div className="flex gap-2">
                        <Badge className="bg-green-100 text-green-700 border-green-200 font-normal">
                          <Check className="w-3 h-3 mr-1" /> Active
                        </Badge>
                        <Button 
                          variant="outline" 
                          size="sm" 
                          className="h-8 text-xs font-normal" 
                          onClick={() => { 
                            navigator.clipboard?.writeText(publicKey); 
                            toast({ title: 'Copied', description: 'Public key copied to clipboard' }); 
                          }}
                        >
                          <Copy className="w-3 h-3 mr-1.5" /> Copy
                        </Button>
                      </div>
                    )}
                  </div>

                  {/* Secret Key Management */}
                  <div className="pt-4 border-t border-slate-200 dark:border-slate-800">
                    {hasSecret ? (
                      <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-4">
                        <div className="flex items-center gap-2">
                          <div className="w-2 h-2 rounded-full bg-green-500 animate-pulse" />
                          <p className="text-sm font-medium">Private Key (Browser Secure Storage)</p>
                        </div>
                        <div className="flex items-center gap-2">
                          <Button variant="outline" size="sm" className="h-8 text-xs" onClick={exportSecret}>Export Secret</Button>
                          <Button variant="ghost" size="sm" className="h-8 text-xs text-destructive hover:text-destructive hover:bg-destructive/10" onClick={clearSecret}>Clear</Button>
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-4">
                        <div className="flex items-center gap-2 text-amber-600 dark:text-amber-400">
                          <AlertTriangle className="w-4 h-4" />
                          <p className="text-xs font-semibold">Missing Private Key - You cannot read encrypted messages on this device</p>
                        </div>
                        
                        {!showImportForm ? (
                          <Button variant="secondary" size="sm" className="w-full sm:w-auto h-8 text-xs" onClick={() => setShowImportForm(true)}>Import Existing Secret</Button>
                        ) : (
                          <div className="space-y-3 bg-white dark:bg-slate-800 p-4 rounded-lg border border-slate-200">
                            <textarea
                              className="w-full text-xs font-mono p-3 bg-slate-50 dark:bg-slate-900 border rounded-md focus:ring-1 focus:ring-primary outline-none"
                              placeholder="Enter your Base64 encoded secret key..."
                              rows={3}
                              value={secretInput}
                              onChange={(e) => { setSecretInput(e.target.value); setImportError(null); }}
                            />
                            <div className="flex justify-end gap-2">
                              <Button variant="ghost" size="sm" className="h-8 text-xs" onClick={() => { setShowImportForm(false); setSecretInput(''); setImportError(null); }}>Cancel</Button>
                              <Button size="sm" className="h-8 text-xs" onClick={async () => {
                                try {
                                  const val = secretInput.trim();
                                  if (!val) { setImportError('Please paste a Base64 private key'); return; }
                                  let decoded: Uint8Array;
                                  try { decoded = decodeBase64(val); } catch (e) { setImportError('Invalid Base64 format'); return; }
                                  if (!(decoded && decoded.length === 32)) { setImportError('Incorrect key size (32 bytes required)'); return; }
                                  await window.storage.setItem('e2ee_secret', val);
                                  setHasSecret(true);
                                  setShowImportForm(false);
                                  setSecretInput('');
                                  toast({ title: 'Success', description: 'Private key restored successfully' });
                                } catch (err) {
                                  setImportError('Failed to save key to storage');
                                }
                              }}>Save & Unlock</Button>
                            </div>
                            {importError && <p className="text-[10px] text-destructive font-medium italic">{importError}</p>}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>

          <div className="grid sm:grid-cols-2 gap-6">
            {/* Roles Card */}
            <Card className="border-none shadow-md overflow-hidden hover:shadow-lg transition-shadow">
              <CardHeader className="bg-white dark:bg-slate-900 pb-2">
                <CardTitle className="text-sm font-bold flex items-center gap-2">
                  <Shield className="w-4 h-4 text-primary" /> Authority
                </CardTitle>
              </CardHeader>
              <CardContent className="pt-4">
                <div className="flex gap-2 flex-wrap">
                  {roles.map((role) => (
                    <Badge
                      key={role}
                      className={`capitalize py-1 px-3 rounded-full text-[10px] border shadow-sm ${
                        role === 'admin'
                          ? 'bg-amber-100 text-amber-700 border-amber-200'
                          : role === 'moderator'
                          ? 'bg-blue-100 text-blue-700 border-blue-200'
                          : 'bg-slate-100 text-slate-700 border-slate-200'
                      }`}
                    >
                      {role}
                    </Badge>
                  ))}
                </div>
                <p className="mt-4 text-[11px] text-slate-500 italic">Roles determine your application-wide permissions.</p>
              </CardContent>
            </Card>

            {/* Engagement Card */}
            <Card className="border-none shadow-md overflow-hidden hover:shadow-lg transition-shadow">
              <CardHeader className="bg-white dark:bg-slate-900 pb-2 flex flex-row items-center justify-between">
                <CardTitle className="text-sm font-bold flex items-center gap-2">
                  <MessageSquare className="w-4 h-4 text-emerald-500" /> Activity
                </CardTitle>
                <Button 
                  variant="ghost" 
                  size="icon" 
                  className={`h-6 w-6 rounded-full hover:bg-emerald-50 ${refreshingStats ? 'animate-spin' : ''}`}
                  onClick={() => fetchMessageStats()}
                  disabled={refreshingStats}
                >
                  <RefreshCw className="h-3 w-3 text-emerald-600" />
                </Button>
              </CardHeader>
              <CardContent className="pt-4 space-y-4">
                <div className="flex items-center justify-between">
                  <div className="space-y-0.5">
                    <p className="text-[10px] text-slate-500 uppercase font-bold tracking-wider">Total Output</p>
                    <p className="text-xl font-black text-slate-900 dark:text-white">{messageStats.total}</p>
                  </div>
                  <div className="h-10 w-10 flex items-center justify-center bg-emerald-50 dark:bg-emerald-950/30 rounded-full">
                    <MessageSquare className="w-5 h-5 text-emerald-500" />
                  </div>
                </div>
                <div className="flex items-center justify-between group">
                  <div className="space-y-0.5">
                    <p className="text-[10px] text-slate-500 uppercase font-bold tracking-wider">Toxicity Flags</p>
                    <p className={`text-xl font-black transition-colors ${messageStats.flagged > 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
                      {messageStats.flagged}
                    </p>
                  </div>
                  <div className={`h-10 w-10 flex items-center justify-center rounded-full transition-colors ${messageStats.flagged > 0 ? 'bg-rose-50 dark:bg-rose-950/30' : 'bg-emerald-50 dark:bg-emerald-950/30 group-hover:bg-emerald-100'}`}>
                    <AlertTriangle className={`w-5 h-5 ${messageStats.flagged > 0 ? 'text-rose-500' : 'text-emerald-500'}`} />
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Destructive Actions */}
          <Card className="border-rose-100 dark:border-rose-950 bg-rose-50/30 dark:bg-rose-950/10 shadow-sm overflow-hidden border-2">
            <CardHeader className="pb-3 bg-white dark:bg-slate-900">
              <CardTitle className="text-rose-600 flex items-center gap-2">
                <LogOut className="w-5 h-5" /> Account Actions
              </CardTitle>
            </CardHeader>
            <CardContent className="pt-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-semibold text-slate-900 dark:text-white">Session Control</p>
                  <p className="text-xs text-slate-500">Log out of your current browser session.</p>
                </div>
                <Button 
                  variant="destructive" 
                  onClick={handleSignOut}
                  className="bg-rose-600 hover:bg-rose-700 shadow-sm transition-all active:scale-95"
                >
                  Sign Out
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
};

// Simple Badge component if not imported
const Badge = ({ children, className = '' }: { children: React.ReactNode, className?: string }) => (
  <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${className}`}>
    {children}
  </span>
);

export default Profile;
