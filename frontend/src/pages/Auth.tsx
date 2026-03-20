import { useState, useEffect, type ChangeEvent } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { useGoogleLogin } from '@react-oauth/google';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Card } from '../components/ui/card';
import { Label } from '../components/ui/label';
import { Shield, Mail, Lock, User, ArrowLeft, RefreshCw, CheckCircle2 } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { useToast } from '../hooks/use-toast';

const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID || "";

const Auth = () => {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const [isLogin, setIsLogin] = useState(true);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [username, setUsername] = useState('');
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const { signIn, signUp, signInWithGoogle } = useAuth();
  const { toast } = useToast();

  // Only initialize Google login if Client ID is configured
  let googleLogin: (() => void) | null = null;
  try {
    if (GOOGLE_CLIENT_ID) {
      // eslint-disable-next-line react-hooks/rules-of-hooks
      const googleLoginHook = useGoogleLogin({
        onSuccess: async (codeResponse) => {
          setGoogleLoading(true);
          try {
            // With auth-code flow, codeResponse.code is the authorization code
            const { error } = await signInWithGoogle(codeResponse.code);
            if (error) {
              toast({
                variant: 'destructive',
                title: 'Google Sign-In Failed',
                description: error,
              });
            } else {
              toast({ 
                title: 'Welcome!', 
                description: 'Signed in with Google successfully. Redirecting...',
              });
            }
          } catch (err) {
            toast({
              variant: 'destructive',
              title: 'System Error',
              description: err instanceof Error ? err.message : String(err),
            });
          } finally {
            setGoogleLoading(false);
          }
        },
        onError: () => {
          toast({
            variant: 'destructive',
            title: 'Google Sign-In Error',
            description: 'Failed to sign in with Google. Please try again.',
          });
          setGoogleLoading(false);
        },
        flow: 'auth-code',
      });
      googleLogin = googleLoginHook;
    }
  } catch (err) {
    console.warn('Google OAuth not available:', err);
  }

  useEffect(() => {
    const mode = searchParams.get('mode');
    if (mode === 'signup') setIsLogin(false);
    else if (mode === 'login') setIsLogin(true);
  }, [searchParams]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    try {
      // ===== VALIDATION: Prevent Duplicates =====
      // Trim inputs to prevent duplicate accounts with just whitespace
      const trimmedEmail = email.trim().toLowerCase();
      const trimmedUsername = username.trim();
      const trimmedPassword = password.trim();

      if (!isLogin) {
        // Validate username format
        if (!/^[a-zA-Z0-9_-]+$/.test(trimmedUsername)) {
          toast({
            variant: 'destructive',
            title: 'Invalid Username',
            description: 'Username can only contain letters, numbers, underscore, and hyphen',
          });
          setLoading(false);
          return;
        }

        // Validate username length
        if (trimmedUsername.length < 3 || trimmedUsername.length > 30) {
          toast({
            variant: 'destructive',
            title: 'Invalid Username',
            description: 'Username must be between 3 and 30 characters',
          });
          setLoading(false);
          return;
        }

        // Email validation
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
          toast({
            variant: 'destructive',
            title: 'Invalid Email',
            description: 'Please enter a valid email address',
          });
          setLoading(false);
          return;
        }
      }

      const { error } = isLogin
        ? await signIn(trimmedEmail, trimmedPassword)
        : await signUp(trimmedEmail, trimmedPassword, trimmedUsername);

      if (error) {
        toast({
          variant: 'destructive',
          title: 'Authentication Failed',
          description: typeof error === 'string' ? error : String(error),
        });
      } else {
        if (isLogin) {
          toast({ 
            title: 'Welcome Back!', 
            description: 'Signed in successfully. Redirecting...',
          });
        } else {
          toast({ 
            title: 'Account Created', 
            description: 'Please sign in with your new credentials.',
          });
          setIsLogin(true);
          setPassword('');
        }
      }
    } catch (error: unknown) {
      toast({
        variant: 'destructive',
        title: 'System Error',
        description: error instanceof Error ? error.message : String(error),
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 p-4 relative overflow-hidden">
      {/* Background blobs */}
      <div className="absolute top-0 left-0 w-full h-full pointer-events-none -z-10">
        <div className="absolute top-[-10%] left-[-10%] w-[40%] h-[40%] bg-primary/10 rounded-full blur-[100px]" />
        <div className="absolute bottom-[-10%] right-[-10%] w-[40%] h-[40%] bg-blue-500/10 rounded-full blur-[100px]" />
      </div>

      <div className="w-full max-w-md space-y-8 animate-in fade-in zoom-in duration-500">
        <div className="flex flex-col items-center space-y-4">
          <Button 
            variant="ghost" 
            size="sm" 
            className="absolute top-8 left-4 sm:left-8 text-slate-500 hover:text-primary transition-colors hover:bg-transparent"
            onClick={() => navigate('/')}
          >
            <ArrowLeft className="w-4 h-4 mr-2" />
            Back to Home
          </Button>

          <div className="bg-white dark:bg-slate-900 p-4 rounded-3xl shadow-xl shadow-primary/5 border border-slate-100 dark:border-slate-800">
            <Shield className="w-10 h-10 text-primary" />
          </div>
          
          <div className="text-center space-y-1">
            <h1 className="text-3xl font-black tracking-tight text-slate-900 dark:text-white">
              Safe Chat AI
            </h1>
            <p className="text-slate-500 dark:text-slate-400 font-medium">
              {isLogin ? 'Sign in to continue your secure conversations' : 'Join the safest communication platform'}
            </p>
          </div>
        </div>

        <Card className="border-none shadow-2xl shadow-slate-200 dark:shadow-none bg-white/80 dark:bg-slate-900/80 backdrop-blur-xl p-8 rounded-[2rem] border border-white dark:border-slate-800">
          <form onSubmit={handleSubmit} className="space-y-5">
            {!isLogin && (
              <div className="space-y-2">
                <Label htmlFor="username" className="text-xs font-black uppercase tracking-widest ml-1 text-slate-500">Username</Label>
                <div className="relative group">
                  <User className="absolute left-3.5 top-3 w-4 h-4 text-slate-400 group-focus-within:text-primary transition-colors" />
                  <Input
                    id="username"
                    type="text"
                    placeholder="alex_safe"
                    value={username}
                    onChange={(e: ChangeEvent<HTMLInputElement>) => setUsername(e.target.value)}
                    className="pl-11 h-12 bg-slate-50/50 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-primary/20 transition-all font-medium"
                    autoComplete="username"
                    required={!isLogin}
                  />
                </div>
              </div>
            )}

            <div className="space-y-2">
              <Label htmlFor="email" className="text-xs font-black uppercase tracking-widest ml-1 text-slate-500">Email Address</Label>
              <div className="relative group">
                <Mail className="absolute left-3.5 top-3 w-4 h-4 text-slate-400 group-focus-within:text-primary transition-colors" />
                <Input
                  id="email"
                  type="email"
                  placeholder="name@example.com"
                  value={email}
                  onChange={(e: ChangeEvent<HTMLInputElement>) => setEmail(e.target.value)}
                  className="pl-11 h-12 bg-slate-50/50 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-primary/20 transition-all font-medium"
                  autoComplete="email"
                  required
                />
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex justify-between items-center ml-1">
                <Label htmlFor="password" className="text-xs font-black uppercase tracking-widest text-slate-500">Password</Label>
                {isLogin && <button type="button" className="text-[10px] font-bold text-primary hover:underline">Forgot?</button>}
              </div>
              <div className="relative group">
                <Lock className="absolute left-3.5 top-3 w-4 h-4 text-slate-400 group-focus-within:text-primary transition-colors" />
                <Input
                  id="password"
                  type="password"
                  placeholder="••••••••"
                  value={password}
                  onChange={(e: ChangeEvent<HTMLInputElement>) => setPassword(e.target.value)}
                  className="pl-11 h-12 bg-slate-50/50 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-primary/20 transition-all font-medium"
                  autoComplete="current-password"
                  required
                />
              </div>
            </div>

            {!isLogin && (
              <div className="flex items-start gap-3 p-3 bg-primary/5 rounded-xl border border-primary/10">
                <CheckCircle2 className="w-4 h-4 text-primary mt-0.5" />
                <p className="text-[10px] font-medium text-slate-600 dark:text-slate-400 leading-normal">
                  By signing up, you agree to our safety guidelines and the interception of harmful content.
                </p>
              </div>
            )}

            <Button 
              type="submit" 
              className="w-full h-12 rounded-xl bg-primary hover:bg-primary/90 text-white font-bold shadow-lg shadow-primary/20 transition-all active:scale-[0.98] disabled:opacity-70"
              disabled={loading}
            >
              {loading ? (
                <RefreshCw className="w-5 h-5 animate-spin" />
              ) : (
                isLogin ? 'Sign In Now' : 'Create My Account'
              )}
            </Button>

            {googleLogin && (
              <>
                <div className="relative">
                  <div className="absolute inset-0 flex items-center">
                    <div className="w-full border-t border-slate-200 dark:border-slate-700"></div>
                  </div>
                  <div className="relative flex justify-center text-xs uppercase">
                    <span className="px-2 bg-white dark:bg-slate-900 text-slate-500 font-medium">Or continue with</span>
                  </div>
                </div>

                <Button 
                  type="button"
                  onClick={() => googleLogin()}
                  className="w-full h-12 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-900 dark:text-white font-bold shadow-sm transition-all active:scale-[0.98] disabled:opacity-70 flex items-center justify-center gap-2"
                  disabled={googleLoading}
                >
                  {googleLoading ? (
                    <RefreshCw className="w-5 h-5 animate-spin" />
                  ) : (
                    <>
                      <svg className="w-5 h-5" viewBox="0 0 24 24">
                        <path
                          fill="currentColor"
                          d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                        />
                        <path
                          fill="currentColor"
                          d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                        />
                        <path
                          fill="currentColor"
                          d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                        />
                        <path
                          fill="currentColor"
                          d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                        />
                      </svg>
                      {isLogin ? 'Sign in with Google' : 'Sign up with Google'}
                    </>
                  )}
                </Button>
              </>
            )}
          </form>

          <div className="mt-8 text-center">
            <p className="text-sm font-medium text-slate-500">
              {isLogin ? "Don't have an account?" : "Already have an account?"}
              <button
                type="button"
                onClick={() => {
                  const queryParams = new URLSearchParams(searchParams);
                  queryParams.set('mode', isLogin ? 'signup' : 'login');
                  setIsLogin(!isLogin);
                  navigate({ search: queryParams.toString() });
                }}
                className="ml-2 text-primary font-bold hover:underline transition-all"
              >
                {isLogin ? 'Create one' : 'Sign in'}
              </button>
            </p>
          </div>
        </Card>

        <p className="text-center text-[10px] font-bold text-slate-400 uppercase tracking-[0.2em]">
          End-to-End Encrypted & AI Moderated
        </p>
      </div>
    </div>
  );
};

export default Auth;
