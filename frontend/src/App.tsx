import { Toaster } from "./components/ui/toaster";
import { Toaster as Sonner } from "./components/ui/sonner";
import { TooltipProvider } from "./components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createBrowserRouter, RouterProvider, Outlet } from "react-router-dom";
import { AuthProvider } from "./hooks/useAuth";
import { ThemeProvider } from "./hooks/useTheme";
import Landing from "./pages/Landing";
import Chat from "./pages/Chat";
import Auth from "./pages/Auth";
import Dashboard from "./pages/Dashboard";
import MLMetrics from "./pages/MLMetrics";
import AnalyzePage from "./pages/AnalyzePage";
import ContentAnalyzer from "./components/ContentAnalyzer";
import ModeratorPanel from "./pages/ModeratorPanel";
import AdminPanel from "./pages/AdminPanel";
import Profile from "./pages/Profile";
import NotFound from "./pages/NotFound";

const queryClient = new QueryClient();

const routes = [
  {
    element: <AuthProvider><Outlet /></AuthProvider>,
    children: [
      { path: '/', element: <Landing /> },
      { path: '/chat', element: <Chat /> },
      { path: '/chat/:conversationId', element: <Chat /> },
      { path: '/auth', element: <Auth /> },
      { path: '/dashboard', element: <Dashboard /> },
      { path: '/ml-metrics', element: <MLMetrics /> },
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
);

export default App;
