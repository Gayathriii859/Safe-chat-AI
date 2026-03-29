/// <reference types="vite/client" />

// Allow importing CSS files as side-effect modules in TypeScript
declare module '*.css';

// Module augmentation for Vite environment variables
declare global {
  interface ImportMetaEnv {
    readonly VITE_BACKEND_URL: string;
    readonly VITE_FRONTEND_URL: string;
    readonly VITE_GOOGLE_CLIENT_ID: string;
    readonly VITE_ENABLE_CONSOLE_LOGS: string;
    readonly DEV: boolean;
    readonly MODE: string;
    readonly PROD: boolean;
  }

  interface ImportMeta {
    readonly env: ImportMetaEnv;
  }
}
