/**
 * Centralized configuration for frontend environment variables and constants
 */

// Get backend URL from environment or use default
const BACKEND_URL = (import.meta.env.VITE_BACKEND_URL as string) || 'http://localhost:4000';
const FRONTEND_URL = (import.meta.env.VITE_FRONTEND_URL as string) || 'http://localhost:5173';
const GOOGLE_CLIENT_ID = (import.meta.env.VITE_GOOGLE_CLIENT_ID as string) || '';

// API endpoints
export const API_ENDPOINTS = {
  // Auth
  AUTH: {
    LOGIN: `${BACKEND_URL}/api/auth/login`,
    SIGNUP: `${BACKEND_URL}/api/auth/signup`,
    LOGOUT: `${BACKEND_URL}/api/auth/logout`,
    SESSION: `${BACKEND_URL}/api/auth/session`,
    GOOGLE: `${BACKEND_URL}/api/auth/google`,
  },
  // Profiles
  PROFILES: {
    GET: (id: string) => `${BACKEND_URL}/api/profiles/${id}`,
    SEARCH: `${BACKEND_URL}/api/profiles`,
    UPDATE: (id: string) => `${BACKEND_URL}/api/profiles/${id}`,
  },
  // Conversations
  CONVERSATIONS: {
    LIST: `${BACKEND_URL}/api/conversations`,
    CREATE: `${BACKEND_URL}/api/conversations`,
    GET: (id: string) => `${BACKEND_URL}/api/conversations/${id}`,
    UPDATE: (id: string) => `${BACKEND_URL}/api/conversations/${id}`,
    DELETE: (id: string) => `${BACKEND_URL}/api/conversations/${id}`,
  },
  // Messages
  MESSAGES: {
    LIST: (id: string) => `${BACKEND_URL}/api/messages?conversation_id=${id}`,
    SEND: `${BACKEND_URL}/api/messages`,
    DELETE: (id: string) => `${BACKEND_URL}/api/messages/${id}`,
  },
  // Groups
  GROUPS: {
    LIST: `${BACKEND_URL}/api/groups`,
    CREATE: `${BACKEND_URL}/api/groups`,
    GET: (id: string) => `${BACKEND_URL}/api/groups/${id}`,
    UPDATE: (id: string) => `${BACKEND_URL}/api/groups/${id}`,
    DELETE: (id: string) => `${BACKEND_URL}/api/groups/${id}`,
  },
  // Analysis
  ANALYSIS: {
    TEXT: `${BACKEND_URL}/api/analyze/text`,
    UPLOAD: `${BACKEND_URL}/api/analyze/upload`,
    HISTORY: `${BACKEND_URL}/api/analyze/history`,
  },
  // Toxicity
  TOXICITY: {
    ALERTS: `${BACKEND_URL}/api/toxicity-alerts`,
    FLAGGED_MESSAGES: `${BACKEND_URL}/api/toxicity-alerts/flagged-messages`,
  },
  // ML
  ML: {
    METRICS: `${BACKEND_URL}/api/ml/metrics`,
  },
  // Notifications
  NOTIFICATIONS: {
    LIST: `${BACKEND_URL}/api/notifications`,
    MARK_READ: (id: string) => `${BACKEND_URL}/api/notifications/${id}/read`,
    DELETE: (id: string) => `${BACKEND_URL}/api/notifications/${id}`,
  },
};

// Socket.IO configuration
export const SOCKET_CONFIG = {
  url: BACKEND_URL,
  reconnection: true,
  reconnectionDelay: 1000,
  reconnectionDelayMax: 5000,
  reconnectionAttempts: 5,
  transports: ['websocket'],
};

// UI Constants
export const UI_CONSTANTS = {
  MAX_FILE_SIZE: 10 * 1024 * 1024, // 10MB
  MAX_IMAGE_SIZE: 5 * 1024 * 1024, // 5MB
  MAX_AUDIO_DURATION: 60 * 1000, // 60 seconds
  DEBOUNCE_DELAY: 400,
  SEARCH_LIMIT: 50,
  MESSAGE_PAGINATE_SIZE: 50,
  NOTIFICATION_PAGINATE_SIZE: 20,
};

// Authentication configuration
export const AUTH_CONFIG = {
  TOKEN_KEY: 'auth_token',
  USER_KEY: 'user_data',
  TOKEN_EXPIRY_KEY: 'token_expiry',
  GOOGLE_CLIENT_ID,
};

// Log configuration
export const LOG_CONFIG = {
  ENABLE_CONSOLE_LOGS: (import.meta.env.MODE as string) !== 'production',
  ENABLE_FILE_LOGS: true,
};

export { BACKEND_URL, FRONTEND_URL, GOOGLE_CLIENT_ID };
