import { useState, useEffect, type ChangeEvent } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Card } from '../components/ui/card';
import { Label } from '../components/ui/label';
import { Shield, Mail, Lock, User, ArrowLeft, RefreshCw, CheckCircle2 } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { useToast } from '../hooks/use-toast';

const Auth = () => {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const [isLogin, setIsLogin] = useState(true);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [username, setUsername] = useState('');
  const [loading, setLoading] = useState(false);
  const { signIn, signUp } = useAuth();
  const { toast } = useToast();

  useEffect(() => {
    const mode = searchParams.get('mode');
    if (mode === 'signup') setIsLogin(false);
    else if (mode === 'login') setIsLogin(true);
  }, [searchParams]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    try {
      const { error } = isLogin
        ? await signIn(email, password)
        : await signUp(email, password, username);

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

export default Auth;
