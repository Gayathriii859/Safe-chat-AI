import { Link, useNavigate } from 'react-router-dom';
import { Shield, MessageSquare, BarChart3, Users, User, ArrowRight, Zap, Target, Lock } from 'lucide-react';
import { Button } from '../components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/card';
import { useAuth } from '../hooks/useAuth';

const Landing = () => {
  const { user } = useAuth();
  const navigate = useNavigate();

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex flex-col">
      {/* Header */}
      <header className="border-b bg-white/80 dark:bg-slate-900/80 backdrop-blur-md sticky top-0 z-50">
        <div className="container mx-auto px-4 py-4 flex items-center justify-between">
          <div className="flex items-center gap-2 group cursor-pointer" onClick={() => navigate('/')}>
            <div className="bg-primary/10 p-2 rounded-xl group-hover:scale-110 transition-transform">
              <Shield className="w-6 h-6 sm:w-7 sm:h-7 text-primary" />
            </div>
            <h1 className="text-xl sm:text-2xl font-black bg-clip-text text-transparent bg-gradient-to-r from-primary via-blue-600 to-indigo-600">Safe Chat AI</h1>
          </div>
          <nav className="flex items-center gap-2 sm:gap-4">
            {user ? (
              <div className="flex items-center gap-2">
                <Link to="/chat">
                  <Button variant="ghost" size="sm" className="font-semibold text-slate-600 hover:text-primary transition-colors">Chat</Button>
                </Link>
                <div className="hidden md:flex items-center gap-2">
                  <Link to="/dashboard">
                    <Button variant="ghost" size="sm" className="font-semibold text-slate-600 hover:text-primary transition-colors">Dashboard</Button>
                  </Link>
                </div>
                <Link to="/profile" className="flex items-center gap-2 ml-2 bg-slate-100 dark:bg-slate-800 py-1.5 px-3 rounded-full hover:ring-2 hover:ring-primary/20 transition-all group">
                  <div className="w-6 h-6 rounded-full bg-primary/20 flex items-center justify-center">
                    <User className="w-3.5 h-3.5 text-primary" />
                  </div>
                  <span className="text-xs font-bold text-slate-700 dark:text-slate-200 group-hover:text-primary truncate max-w-[80px]">
                    {user.username || user.email?.split('@')[0] || 'User'}
                  </span>
                </Link>
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <Link to="/auth">
                  <Button variant="ghost" size="sm" className="font-semibold text-slate-600 hover:text-primary transition-colors">Sign In</Button>
                </Link>
                <Link to="/auth">
                  <Button size="sm" className="bg-primary hover:bg-primary/90 shadow-sm font-bold px-4">Get Started</Button>
                </Link>
              </div>
            )}
          </nav>
        </div>
      </header>

      {/* Hero Section */}
      <main className="flex-grow">
        <section className="relative overflow-hidden py-16 sm:py-32">
          {/* Background Decorative Blobs */}
          <div className="absolute top-0 left-1/2 -translate-x-1/2 w-full h-full -z-10 opacity-30 dark:opacity-20 pointer-events-none">
            <div className="absolute top-[-10%] left-[-10%] w-[40%] h-[40%] bg-primary/20 rounded-full blur-[120px]" />
            <div className="absolute bottom-[-10%] right-[-10%] w-[40%] h-[40%] bg-indigo-500/20 rounded-full blur-[120px]" />
          </div>

          <div className="container mx-auto px-4 text-center">
            <div className="inline-flex items-center gap-2 bg-primary/10 text-primary px-4 py-1.5 rounded-full text-xs font-bold mb-8 animate-fade-in border border-primary/20">
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-primary opacity-75"></span>
                <span className="relative inline-flex rounded-full h-2 w-2 bg-primary"></span>
              </span>
              Production Ready AI Moderation v3.0
            </div>
            <h2 className="text-5xl sm:text-7xl font-black text-slate-900 dark:text-white mb-6 tracking-tight leading-[1.1]">
              Connect <span className="text-primary italic">Safely</span> with<br />AI-Powered Trust
            </h2>
            <p className="text-lg sm:text-xl text-slate-600 dark:text-slate-400 max-w-2xl mx-auto mb-10 leading-relaxed font-medium">
              Join the future of communication. Our ensemble ML models monitor conversations in real-time, ensuring harmful content is intercepted before it reaches you.
            </p>
            <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
              <Button 
                size="lg" 
                className="h-14 px-8 text-lg font-bold bg-primary hover:bg-primary/90 shadow-xl shadow-primary/20 transition-all hover:-translate-y-1 w-full sm:w-auto"
                onClick={() => navigate(user ? "/chat" : "/auth")}
              >
                Start Chatting Now
                <ArrowRight className="ml-2 w-5 h-5" />
              </Button>
              <Button 
                variant="outline" 
                size="lg" 
                className="h-14 px-8 text-lg font-bold border-2 hover:bg-slate-50 transition-all dark:hover:bg-slate-900 w-full sm:w-auto"
                onClick={() => navigate("/analyze")}
              >
                Interactive Demo
              </Button>
            </div>
          </div>
        </section>

        {/* Features Section */}
        <section className="py-24 bg-white dark:bg-slate-950/50">
          <div className="container mx-auto px-4">
            <div className="text-center mb-16">
              <h3 className="text-3xl sm:text-4xl font-black text-slate-900 dark:text-white mb-4">Uncompromising Security</h3>
              <p className="text-slate-500 dark:text-slate-400 font-medium">Next-generation features built to protect every interaction</p>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-8">
              {[
                { 
                  icon: <Target className="w-8 h-8 text-primary" />, 
                  title: '90.2% Accuracy', 
                  desc: 'State-of-the-art ensemble models trained on millions of data points for precise toxicity detection.',
                  color: 'bg-primary/5'
                },
                { 
                  icon: <Lock className="w-8 h-8 text-emerald-500" />, 
                  title: 'E2E Encryption', 
                  desc: 'Secure your messages with client-side encryption. No one—not even us—can read your private chats.',
                  color: 'bg-emerald-500/5'
                },
                { 
                  icon: <Zap className="w-8 h-8 text-indigo-500" />, 
                  title: 'Real-time Analysis', 
                  desc: 'Milliseconds latency. Get instant feedback on the sentiment and safety of your messages as you type.',
                  color: 'bg-indigo-500/5'
                },
                { 
                  icon: <Shield className="w-8 h-8 text-amber-500" />, 
                  title: 'Privacy First', 
                  desc: 'Asymmetric alerts. Receivers see score warnings while senders are gently prompted to reflect.',
                  color: 'bg-amber-500/5'
                },
              ].map((feature, i) => (
                <Card key={i} className="group border-none shadow-md hover:shadow-xl transition-all duration-300 hover:-translate-y-2 overflow-hidden bg-slate-50 dark:bg-slate-900">
                  <div className={`h-1.5 w-full ${feature.color.replace('/5', '')} opacity-20`} />
                  <CardHeader>
                    <div className={`${feature.color} w-16 h-16 rounded-2xl flex items-center justify-center mb-4 group-hover:scale-110 transition-transform`}>
                      {feature.icon}
                    </div>
                    <CardTitle className="text-xl font-bold">{feature.title}</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <p className="text-slate-600 dark:text-slate-400 font-medium leading-relaxed">{feature.desc}</p>
                  </CardContent>
                </Card>
              ))}
            </div>
          </div>
        </section>

        {/* Stats Summary */}
        <section className="container mx-auto px-4 py-16">
          <div className="bg-slate-900 dark:bg-slate-900 rounded-[2rem] p-8 sm:p-12 shadow-2xl relative overflow-hidden">
             <div className="absolute top-0 right-0 w-64 h-64 bg-primary/10 rounded-full blur-3xl -mr-32 -mt-32" />
             <div className="grid grid-cols-2 md:grid-cols-4 gap-8 text-center relative z-10">
                {[
                  { label: 'Latency', val: '< 100ms' },
                  { label: 'Data Points', val: '2M+' },
                  { label: 'Uptime', val: '99.99%' },
                  { label: 'Safety Score', val: '9.8/10' },
                ].map((stat, i) => (
                  <div key={i} className="space-y-2">
                    <div className="text-3xl sm:text-4xl font-black text-white">{stat.val}</div>
                    <div className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">{stat.label}</div>
                  </div>
                ))}
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="bg-white dark:bg-slate-950 border-t border-slate-100 dark:border-slate-800 py-12">
        <div className="container mx-auto px-4">
          <div className="flex flex-col md:flex-row items-center justify-between gap-8">
            <div className="flex items-center gap-2">
              <Shield className="w-8 h-8 text-primary" />
              <span className="text-xl font-black text-slate-900 dark:text-white">Safe Chat AI</span>
            </div>
            <div className="flex gap-8 text-sm font-bold text-slate-500 uppercase tracking-wider">
              <Link to="/chat" className="hover:text-primary transition-colors">Chat</Link>
              <Link to="/analyze" className="hover:text-primary transition-colors">Analyzer</Link>
              <Link to="/dashboard" className="hover:text-primary transition-colors">Dashboard</Link>
              <Link to="/profile" className="hover:text-primary transition-colors">Profile</Link>
            </div>
            <div className="text-xs font-bold text-slate-400 uppercase">
              © {new Date().getFullYear()} Safe Chat AI
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
};

export default Landing;
      <section className="container mx-auto px-4 py-20 text-center">
        <div className="max-w-2xl mx-auto space-y-6">
          <h3 className="text-3xl font-bold">Ready to Protect Your Community?</h3>
          <p className="text-lg text-muted-foreground">
            Join thousands of communities using AI-powered moderation to keep their spaces safe and welcoming.
          </p>
          {!user && (
            <Link to="/auth">
              <Button size="lg" className="shadow-glow">
                Start Free Trial
              </Button>
            </Link>
          )}
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-border mt-20">
        <div className="container mx-auto px-4 py-8 text-center text-muted-foreground">
          <p>&copy; 2024 Safe Chat AI. All rights reserved.</p>
        </div>
      </footer>
    </div>
  );
};

export default Landing;
