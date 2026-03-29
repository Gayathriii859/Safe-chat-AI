import { Toaster } from "./components/ui/toaster";
import { Toaster as Sonner } from "./components/ui/sonner";
import { TooltipProvider } from "./components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createBrowserRouter, RouterProvider, Outlet } from "react-router-dom";
import { AuthProvider, useAuth } from "./hooks/useAuth";
import { ThemeProvider } from "./hooks/useTheme";
import ErrorBoundary from "./components/ErrorBoundary";
import { errorHandler } from "./lib/errorHandler";
import { useState, useEffect, useRef } from "react";
import Landing from "./pages/Landing";
import Chat from "./pages/Chat";
import Auth from "./pages/Auth";
import UserActivityDashboard from "./pages/UserActivityDashboard";
import AnalyzePage from "./pages/AnalyzePage";
import ContentAnalyzer from "./components/ContentAnalyzer";
import ModeratorPanel from "./pages/ModeratorPanel";
import AdminPanel from "./pages/AdminPanel";
import Profile from "./pages/Profile";
import GroupsPage from "./pages/GroupsPage";
import { VideoCallPage } from "./pages/VideoCallPage";
import NotFound from "./pages/NotFound";

const queryClient = new QueryClient();

/**
 * VIDEO CALL PAGE WRAPPER
 * Initializes socket connection and user data, then renders VideoCallPage
 */
function VideoCallPageWrapper() {
  const { user } = useAuth();
  const [socket, setSocket] = useState<any>(null);
  const socketRef = useRef<any>(null);

  useEffect(() => {
    if (!user?.id || socketRef.current?.connected) return;

    const initSocket = async () => {
      try {
        const token = await window.storage.getItem('token');
        if (!token) {
          errorHandler.debug('VideoCall - No auth token found');
          return;
        }

        let create: any;
        try {
          const mod = await import('socket.io-client');
          create = mod.io || mod.default;
        } catch {
          // Fallback to CDN
          const mod = await import('https://cdn.jsdelivr.net/npm/socket.io-client@4.7.2/dist/socket.io.esm.min.js');
          create = mod.io || mod.default;
        }

        const BACKEND_URL = import.meta.env.VITE_BACKEND_URL || 'http://localhost:4000';
        socketRef.current = create(BACKEND_URL, {
          auth: { token },
          reconnection: true,
          reconnectionDelay: 1000,
          reconnectionDelayMax: 5000,
          reconnectionAttempts: 10,
          transports: ['websocket', 'polling']
        });

        socketRef.current.on('connect', () => {
          setSocket(socketRef.current);
          errorHandler.debug('VideoCall - Socket connected');
        });

        socketRef.current.on('disconnect', () => {
          setSocket(null);
        });

        socketRef.current.on('connect_error', (error: any) => {
          errorHandler.error('VideoCall socket connection error', { error: error.message });
        });
      } catch (error) {
        errorHandler.error('VideoCall failed to initialize socket', { error: (error as any)?.message });
      }
    };

    initSocket();

    return () => {
      if (socketRef.current?.connected) {
        socketRef.current.disconnect();
      }
    };
  }, [user?.id]);

  if (!user) {
    return <div className="w-full h-screen bg-gray-900 flex items-center justify-center text-white">Loading...</div>;
  }

  return (
    <VideoCallPage
      socket={socket}
      userId={user.id}
      userName={user.username || user.email || 'User'}
    />
  );
}

const routes = [
  {
    element: <AuthProvider><Outlet /></AuthProvider>,
    children: [
      { path: '/', element: <Landing /> },
      { path: '/chat', element: <Chat /> },
      { path: '/chat/group/:groupId', element: <Chat /> },
      { path: '/chat/:conversationId', element: <Chat /> },
      { path: '/groups', element: <GroupsPage /> },
      { path: '/activity', element: <UserActivityDashboard /> },
      { path: '/video-call', element: <VideoCallPageWrapper /> },
      { path: '/video-call/:roomId', element: <VideoCallPageWrapper /> },
      { path: '/auth', element: <Auth /> },
      { path: '/analyze', element: <AnalyzePage /> },
      { path: '/content-analyzer', element: <ContentAnalyzer /> },
      { path: '/moderator', element: <ModeratorPanel /> },
      { path: '/admin', element: <AdminPanel /> },
      { path: '/profile', element: <Profile /> },
      { path: '*', element: <NotFound /> },
    ],
  },
];

const router = createBrowserRouter(routes, {
  future: {
    v7_startTransition: true,
    v7_relativeSplatPath: true,
  },
});

const App = () => (
  <ErrorBoundary>
    <ThemeProvider>
      <QueryClientProvider client={queryClient}>
        <TooltipProvider>
          <Toaster />
          <Sonner />
          <RouterProvider
            router={router}
            future={{
              v7_startTransition: true,
              v7_relativeSplatPath: true,
            }}
          />
        </TooltipProvider>
      </QueryClientProvider>
    </ThemeProvider>
  </ErrorBoundary>
);

export default App;
