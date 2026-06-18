import { createContext, useContext, useEffect, useState, ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';

// This Auth provider now talks to the new backend API (./backend) over /api/auth/*

const BACKEND_URL = (import.meta as any).env?.VITE_BACKEND_URL || 'http://localhost:4000';

interface AuthContextType {
  user: { id: string; email?: string; username?: string } | null;
  session: { token?: string } | null;
  signIn: (email: string, password: string) => Promise<{ error?: string | null }>;
  signUp: (email: string, password: string, username: string) => Promise<{ error?: string | null }>;
  signInWithGoogle: (googleToken: string) => Promise<{ error?: string | null }>;
  signOut: () => Promise<void>;
  updateUser: (data: Partial<{ username: string; email: string }>) => void;
  loading: boolean;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider = ({ children }: { children: ReactNode }) => {
  const [user, setUser] = useState<{ id: string; email?: string; username?: string } | null>(null);
  const [session, setSession] = useState<{ token?: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();

  const updateUser = (data: Partial<{ username: string; email: string }>) => {
    setUser(prev => prev ? { ...prev, ...data } : null);
  };

  useEffect(() => {
    // Load session from window.storage token (backend JWT)
    (async () => {
      try {
        const token = await window.storage.getItem('token');
        const cachedUser = await window.storage.getItem('user');
        
        if (token) {
          // Token exists - set as authenticated
          setSession({ token });
          
          // Restore cached user data immediately to prevent redirect to auth
          if (cachedUser) {
            try {
              const parsedUser = typeof cachedUser === 'string' ? JSON.parse(cachedUser) : cachedUser;
              setUser(parsedUser);
            } catch (e) {
              console.debug('Failed to parse cached user:', e);
            }
          }
          
          // Fetch fresh user info in the background
          try {
            const controller = new AbortController();
            const timeoutId = setTimeout(() => controller.abort(), 5000);
            
            const res = await fetch(`${BACKEND_URL}/api/auth/session`, { 
              headers: { Authorization: `Bearer ${token}` },
              signal: controller.signal
            });
            clearTimeout(timeoutId);
            
            if (res.ok) {
              const data = await res.json();
              if (data?.user) {
                setUser(data.user);
                // Update cached user data
                try {
                  await window.storage.setItem('user', JSON.stringify(data.user));
                } catch (e) {
                  console.debug('Failed to cache user data:', e);
                }
              }
            } else if (res.status === 401) {
              // Token is invalid - clear everything
              await window.storage.removeItem('token');
              await window.storage.removeItem('user');
              setUser(null);
              setSession(null);
            }
          } catch (e) {
            // Session call failed but we have cached data, don't logout
            console.debug('Session fetch failed (cached data ok):', e);
          }
        }
      } catch (e) {
        console.debug('Auth initialization failed:', e);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const signIn = async (email: string, password: string) => {
    try {
      const res = await fetch(`${BACKEND_URL}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json();
      // Backend returns 'accessToken', not 'token'
      if (data?.accessToken) {
        await window.storage.setItem('token', data.accessToken);
        // Cache user data for persistence across page refreshes
        if (data.user) {
          await window.storage.setItem('user', JSON.stringify(data.user));
        }
        setUser(data.user);
        navigate('/');
        return { error: null };
      }
      return { error: data?.error || 'Sign in failed' };
    } catch (err) {
      return { error: err instanceof Error ? err.message : String(err) };
    }
  };

  const signUp = async (email: string, password: string, username: string) => {
    try {
      const payload = { email, password, username };
      console.log('Signup payload:', payload);
      const res = await fetch(`${BACKEND_URL}/api/auth/signup`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      console.log('Signup response:', data, 'Status:', res.status);
      
      // Check if response was successful
      if (!res.ok) {
        // Handle detailed validation errors from backend
        if (data?.errors && Array.isArray(data.errors)) {
          const errorMessages = data.errors.map((e: any) => `${e.field}: ${e.message}`).join(', ');
          console.error('Signup validation errors:', errorMessages);
          return { error: errorMessages };
        }
        const errorMsg = data?.error || data?.message || `Signup failed (${res.status})`;
        console.error('Signup error:', errorMsg);
        return { error: errorMsg };
      }
      
      // Do NOT auto-sign-in the user after signup. Require explicit sign-in for better UX/security.
      // Return success if the backend accepted the signup (even if it returned a token).
      if (data?.token || data?.user || data?.success) {
        return { error: null };
      }
      
      return { error: data?.error || 'Sign up failed' };
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : String(err);
      console.error('Signup exception:', errMsg);
      return { error: errMsg };
    }
  };

  const signInWithGoogle = async (googleToken: string) => {
    try {
      console.log('Attempting Google sign-in with token:', googleToken?.substring(0, 20) + '...');
      const res = await fetch(`${BACKEND_URL}/api/auth/google`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ googleToken }),
      });
      const data = await res.json();
      console.log('Google sign-in response status:', res.status, 'Data:', data);
      
      if (!res.ok) {
        const errorMsg = data?.error || data?.message || `Google sign-in failed (${res.status})`;
        console.error('Google sign-in error:', errorMsg);
        return { error: errorMsg };
      }
      
      if (data?.token || data?.accessToken) {
        const token = data.token || data.accessToken;
        await window.storage.setItem('token', token);
        // Cache user data for persistence across page refreshes
        if (data.user) {
          await window.storage.setItem('user', JSON.stringify(data.user));
        }
        setUser(data.user);
        setSession({ token });
        navigate('/');
        return { error: null };
      }
      return { error: data?.error || 'Google sign in failed' };
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : String(err);
      console.error('Google sign-in exception:', errMsg);
      return { error: errMsg };
    }
  };

  const signOut = async () => {
    try {
      await window.storage.removeItem('token');
      await window.storage.removeItem('user');
    } catch (e) {
      console.debug('Failed to remove auth data from storage', e);
    }
    setUser(null);
    setSession(null);
    navigate('/auth');
  };

  return (
    <AuthContext.Provider value={{ user, session, signIn, signUp, signInWithGoogle, signOut, updateUser, loading }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
