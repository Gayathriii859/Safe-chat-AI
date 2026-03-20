// Ensure our IndexedDB-backed async storage is initialized on startup so
// AuthProvider and other modules can access `window.storage` immediately.
import "./lib/windowStorage";

import { createRoot } from "react-dom/client";
import { GoogleOAuthProvider } from "@react-oauth/google";
import App from "./App.tsx";
import "./index.css";

const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID || "";

const root = createRoot(document.getElementById("root")!);

// Only wrap with GoogleOAuthProvider if we have a valid client ID
if (GOOGLE_CLIENT_ID) {
  root.render(
    <GoogleOAuthProvider clientId={GOOGLE_CLIENT_ID}>
      <App />
    </GoogleOAuthProvider>
  );
} else {
  root.render(<App />);
}
