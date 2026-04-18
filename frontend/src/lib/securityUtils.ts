/**
 * Frontend Security Utilities
 * Handles token management, auto-logout, and secure API calls
 */

// Backend URL
const BACKEND_URL = (import.meta.env.VITE_BACKEND_URL as string) || 'http://localhost:4000';

// Token Storage - Use memory + secure session storage
const tokenStore: { accessToken: string | null; refreshToken: string | null } = {
  accessToken: null,
  refreshToken: null
};

/**
 * Set Tokens (after login)
 */
export const setTokens = (accessToken: string | null, refreshToken: string | null): void => {
  // Access token in memory (cleared on page refresh)
  tokenStore.accessToken = accessToken;

  // Refresh token automatically managed by server in HTTP-only cookie
  // Don't store in frontend
};

/**
 * Get Access Token from memory
 */
export const getAccessToken = (): string | null => {
  return tokenStore.accessToken;
};

/**
 * Clear Tokens (on logout)
 */
export const clearTokens = (): void => {
  tokenStore.accessToken = null;
  tokenStore.refreshToken = null;
};

/**
 * Secure API Call with Auto-Refresh
 */
export const secureApiCall = async (url: string, options: RequestInit = {}): Promise<any> => {
  // Try to get token from memory first, then from window.storage (IndexedDB)
  let token = getAccessToken();
  
  if (!token && typeof window !== 'undefined' && window.storage) {
    try {
      token = await window.storage.getItem('token');
      // If found in storage, also cache in memory for faster access
      if (token) {
        setTokens(token, null);
      }
    } catch (e) {
      console.debug('Failed to fetch token from storage:', e);
    }
  }

  if (!token) {
    throw new Error('Not authenticated');
  }

  // Add authorization header
  const headers = {
    ...(options.headers || {}),
    'Authorization': `Bearer ${token}`,
    'Content-Type': 'application/json'
  };

  let response = await fetch(url, {
    ...options,
    headers,
    credentials: 'include' // Include cookies (refreshToken)
  });

  // Handle 401 - Try to refresh token
  if (response.status === 401) {
    try {
      // Refresh token endpoint will use cookie automatically
      const refreshResponse = await fetch(`${BACKEND_URL}/api/auth/refresh-token`, {
        method: 'POST',
        credentials: 'include'
      });

      if (refreshResponse.ok) {
        const data = await refreshResponse.json();
        setTokens(data.accessToken, null); // null for refresh token (auto-managed)
        // Also update window.storage
        if (typeof window !== 'undefined' && window.storage) {
          try {
            await window.storage.setItem('token', data.accessToken);
          } catch (e) {
            console.debug('Failed to update token in storage:', e);
          }
        }

        // Retry original request with new token
        return secureApiCall(url, options);
      } else {
        // Refresh failed, logout
        clearTokens();
        if (typeof window !== 'undefined' && window.storage) {
          try {
            await window.storage.removeItem('token');
          } catch (e) {
            console.debug('Failed to clear token from storage:', e);
          }
        }
        window.location.href = '/login';
        throw new Error('Session expired');
      }
    } catch (error) {
      clearTokens();
      if (typeof window !== 'undefined' && window.storage) {
        try {
          await window.storage.removeItem('token');
        } catch (e) {
          console.debug('Failed to clear token from storage:', e);
        }
      }
      window.location.href = '/login';
      throw new Error('Authentication failed');
    }
  }

  if (!response.ok) {
    const error = await response.json();
    throw new Error(error.message || 'API call failed');
  }

  return response.json();
};

/**
 * Login User
 */
export const login = async (email: string, password: string): Promise<any> => {
  const response = await fetch(`${BACKEND_URL}/api/auth/login`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json'
    },
    credentials: 'include',
    body: JSON.stringify({ email, password })
  });

  if (!response.ok) {
    const error = await response.json();
    throw new Error(error.error || 'Login failed');
  }

  const data = await response.json();
  setTokens(data.accessToken, null); // null - refresh token in cookie
  return data;
};

/**
 * Register User
 */
export const register = async (email: string, password: string, name: string): Promise<any> => {
  const response = await fetch(`${BACKEND_URL}/api/auth/register`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ email, password, name })
  });

  if (!response.ok) {
    const error = await response.json();
    throw new Error(error.error || 'Registration failed');
  }

  return response.json();
};

/**
 * Logout User
 */
export const logout = async (): Promise<void> => {
  try {
    await secureApiCall('/api/auth/logout', {
      method: 'POST'
    });
  } catch (error) {
    console.error('Logout error:', error);
  } finally {
    clearTokens();
    window.location.href = '/login';
  }
};

/**
 * Verify Email
 */
export const verifyEmail = async (email: string, token: string): Promise<any> => {
  const response = await fetch(`${BACKEND_URL}/api/auth/verify-email`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ email, token })
  });

  if (!response.ok) {
    const error = await response.json();
    throw new Error(error.error || 'Verification failed');
  }

  return response.json();
};

/**
 * Change Password
 */
export const changePassword = async (oldPassword: string, newPassword: string): Promise<any> => {
  return secureApiCall('/api/auth/change-password', {
    method: 'POST',
    body: JSON.stringify({ oldPassword, newPassword })
  });
};

/**
 * Sanitize HTML/Scripts (Frontend)
 */
export const sanitizeHtml = (html: string): string => {
  const div = document.createElement('div');
  div.textContent = html;
  return div.innerHTML;
};

/**
 * Check Password Strength
 */
export const checkPasswordStrength = (password: string): any => {
  const strength = {
    hasUppercase: /[A-Z]/.test(password),
    hasLowercase: /[a-z]/.test(password),
    hasNumber: /\d/.test(password),
    hasSpecial: /[@$!%*?&]/.test(password),
    isLongEnough: password.length >= 8
  };

  const score = Object.values(strength).filter(Boolean).length;
  
  return {
    strength,
    score,
    isValid: score === 5,
    message: score < 2 ? 'Weak' : score < 4 ? 'Medium' : 'Strong'
  };
};

/**
 * Inactivity Timer Hook Setup
 */
export const setupInactivityLogout = (timeoutMs: number = 3600000): (() => void) => {
  let timeoutId: NodeJS.Timeout | null = null;

  const resetInactivityTimer = (): void => {
    if (timeoutId) clearTimeout(timeoutId);
    
    timeoutId = setTimeout(() => {
      console.warn('Session expired due to inactivity');
      logout();
    }, timeoutMs);
  };

  // Reset on user activity
  window.addEventListener('mousemove', resetInactivityTimer);
  window.addEventListener('keypress', resetInactivityTimer);
  window.addEventListener('click', resetInactivityTimer);
  window.addEventListener('scroll', resetInactivityTimer);

  // Initial timer
  resetInactivityTimer();

  // Cleanup
  return (): void => {
    if (timeoutId) clearTimeout(timeoutId);
    window.removeEventListener('mousemove', resetInactivityTimer);
    window.removeEventListener('keypress', resetInactivityTimer);
    window.removeEventListener('click', resetInactivityTimer);
    window.removeEventListener('scroll', resetInactivityTimer);
  };
};

// Delete a message
export const deleteMessage = async (messageId: string): Promise<{ ok: boolean; message_id?: string; error?: string }> => {
  try {
    const accessToken = await getAccessToken();
    if (!accessToken) {
      return { ok: false, error: 'Not authenticated' };
    }

    const response = await secureApiCall(`/api/messages/${messageId}`, {
      method: 'DELETE',
    });

    // Backend returns { ok: true, message_id, success: true } on successful deletion
    if (response?.ok || response?.success) {
      return { ok: true, message_id: messageId };
    }

    return { ok: false, error: response?.error || 'Failed to delete message' };
  } catch (error: any) {
    // Silent error - don't log to console, just return error object
    const errorMessage = error?.message || error?.toString() || 'Failed to delete message';
    return { ok: false, error: errorMessage };
  }
};

// Download a file or voice message
export const downloadFile = (url: string, fileName: string): void => {
  try {
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName || url.split('/').pop() || 'download';
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  } catch (error) {
    console.error('Download error:', error);
  }
};

// Open file in new tab
export const openFile = (url: string): void => {
  if (url) {
    window.open(url, '_blank');
  }
};

// Get file name from URL or use default
export const getFileNameFromUrl = (url: string): string => {
  try {
    const urlObj = new URL(url);
    const pathname = urlObj.pathname;
    const fileName = pathname.substring(pathname.lastIndexOf('/') + 1);
    return decodeURIComponent(fileName) || 'file';
  } catch {
    return 'file';
  }
};

export default {
  getAccessToken,
  setTokens,
  clearTokens,
  secureApiCall,
  login,
  register,
  logout,
  verifyEmail,
  changePassword,
  sanitizeHtml,
  checkPasswordStrength,
  setupInactivityLogout,
  deleteMessage,
  downloadFile,
  openFile,
  getFileNameFromUrl
};
