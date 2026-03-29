/**
 * MEDIA PERMISSIONS UTILITY
 * ========================
 * Handles camera/microphone permission requests and checks
 * Provides user-friendly error messages and recovery options
 */

export interface PermissionStatus {
  camera: 'granted' | 'denied' | 'prompt' | 'unknown';
  microphone: 'granted' | 'denied' | 'prompt' | 'unknown';
}

export interface PermissionError {
  code: string;
  message: string;
  userMessage: string;
  recoverySteps: string[];
}

/**
 * Check browser support for WebRTC
 */
export const checkBrowserSupport = (): {
  supported: boolean;
  message?: string;
  issues: string[];
} => {
  const issues: string[] = [];

  // Check getUserMedia support
  const hasGetUserMedia =
    !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
  if (!hasGetUserMedia) {
    issues.push('getUserMedia not supported');
  }

  // Check RTCPeerConnection support
  const hasRTC = !!(
    window.RTCPeerConnection ||
    // @ts-ignore
    window.webkitRTCPeerConnection ||
    // @ts-ignore
    window.mozRTCPeerConnection
  );
  if (!hasRTC) {
    issues.push('RTCPeerConnection not supported');
  }

  // Check getDisplayMedia for screen sharing
  const hasScreenShare = !!(
    navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia
  );

  return {
    supported: hasGetUserMedia && hasRTC,
    message: !hasScreenShare
      ? 'Screen sharing not available in your browser'
      : undefined,
    issues,
  };
};

/**
 * Check if browser is HTTPS (required for WebRTC)
 */
export const checkHTTPSupport = (): {
  supported: boolean;
  message: string;
} => {
  const isHTTPS = window.location.protocol === 'https:';
  const isLocalhost =
    window.location.hostname === 'localhost' ||
    window.location.hostname === '127.0.0.1';

  // HTTPS or localhost (dev) is required
  const supported = isHTTPS || isLocalhost;

  return {
    supported,
    message: !supported
      ? 'HTTPS is required for video calls. Please use a secure connection.'
      : '',
  };
};

/**
 * Request permission to access camera and microphone
 */
export const requestMediaPermissions = async (options?: {
  audio?: boolean;
  video?: boolean;
}): Promise<{
  success: boolean;
  stream?: MediaStream;
  error?: PermissionError;
}> => {
  const audioEnabled = options?.audio !== false;
  const videoEnabled = options?.video !== false;

  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: audioEnabled,
      video: videoEnabled ? { width: 1280, height: 720 } : false,
    });

    console.log('[MediaPermissions] Permissions granted');
    return { success: true, stream };
  } catch (err) {
    const error = err as any;
    const permissionError = parseMediaError(error);

    console.error('[MediaPermissions] Permission error:', error);
    return {
      success: false,
      error: permissionError,
    };
  }
};

/**
 * Check current permissions using Permissions API
 */
export const checkMediaPermissions = async (): Promise<PermissionStatus> => {
  const status: PermissionStatus = {
    camera: 'unknown',
    microphone: 'unknown',
  };

  try {
    // Check camera permission
    const cameraResult = await navigator.permissions.query({
      name: 'camera' as PermissionName,
    });
    status.camera = cameraResult.state as any;

    // Check microphone permission
    const micResult = await navigator.permissions.query({
      name: 'microphone' as PermissionName,
    });
    status.microphone = micResult.state as any;

    console.log('[MediaPermissions] Permission status:', status);
  } catch (err) {
    console.warn('[MediaPermissions] Cannot query permissions:', err);
    // Some browsers don't support permissions API, return 'unknown'
  }

  return status;
};

/**
 * Parse getUserMedia error and return user-friendly message
 */
export const parseMediaError = (error: any): PermissionError => {
  console.error('[MediaPermissions] Error name:', error.name);
  console.error('[MediaPermissions] Error message:', error.message);

  // Permission denied
  if (
    error.name === 'NotAllowedError' ||
    error.message?.includes('Permission denied')
  ) {
    return {
      code: 'PERMISSION_DENIED',
      message: error.message || 'User denied permission',
      userMessage:
        'Camera and microphone access denied. Please enable them in your browser settings to use video calls.',
      recoverySteps: [
        '1. Click the lock icon in your browser address bar',
        '2. Find "Camera" and "Microphone" permissions',
        '3. Change them from "Block" to "Allow"',
        '4. Refresh the page and try again',
      ],
    };
  }

  // No camera/microphone device found
  if (error.name === 'NotFoundError') {
    return {
      code: 'DEVICE_NOT_FOUND',
      message: error.message || 'No media devices found',
      userMessage:
        'No camera or microphone found. Please check that your device has a working camera and microphone.',
      recoverySteps: [
        '1. Check that your camera is physically connected',
        '2. Check that other apps are not using your camera',
        '3. Restart your browser and try again',
        '4. Restart your computer if the issue persists',
      ],
    };
  }

  // Device already in use
  if (error.name === 'NotReadableError') {
    return {
      code: 'DEVICE_IN_USE',
      message: error.message || 'Device already in use',
      userMessage:
        'Your camera or microphone is currently in use by another application. Please close other apps using your camera and try again.',
      recoverySteps: [
        '1. Check for other browser tabs using the camera',
        '2. Close other apps that might use the camera (Zoom, Skype, etc.)',
        '3. Check browser extensions that might access the camera',
        '4. Refresh the page and try again',
      ],
    };
  }

  // Constraints not met
  if (error.name === 'OverconstrainedError') {
    return {
      code: 'OVERCONSTRAINED',
      message: error.message || 'Device does not meet requirements',
      userMessage:
        'Your camera does not meet the required specifications. Your camera may need to support HD resolution.',
      recoverySteps: [
        '1. Try using a different camera if available',
        '2. Check that your camera driver is up to date',
        '3. Try lowering the video quality settings',
        '4. Contact support if the issue persists',
      ],
    };
  }

  // Browser security issue (HTTPS required)
  if (error.message?.includes('secure context')) {
    return {
      code: 'HTTPS_REQUIRED',
      message: error.message || 'HTTPS required',
      userMessage:
        'HTTPS is required to access your camera. Please use a secure connection.',
      recoverySteps: [
        '1. Ensure the URL starts with "https://"',
        '2. If using localhost, this should work in development',
        '3. For production, deploy with HTTPS enabled',
      ],
    };
  }

  // Unknown error
  return {
    code: 'UNKNOWN_ERROR',
    message: error.message || 'Unknown error accessing media devices',
    userMessage:
      'An unexpected error occurred while accessing your camera. Please try refreshing the page.',
    recoverySteps: [
      '1. Refresh the page',
      '2. Check your browser console for more details',
      '3. Try a different browser',
      '4. Contact support if the issue persists',
    ],
  };
};

/**
 * Stop media stream
 */
export const stopMediaStream = (stream: MediaStream) => {
  stream.getTracks().forEach((track) => {
    track.stop();
  });
};

/**
 * Get a detailed error message for display to user
 */
export const getDetailedErrorMessage = (error: PermissionError): string => {
  let message = error.userMessage;

  if (error.recoverySteps.length > 0) {
    message += '\n\n' + error.recoverySteps.join('\n');
  }

  return message;
};

/**
 * Get user-friendly error title for display
 */
export const getErrorTitle = (code: string): string => {
  const titles: Record<string, string> = {
    PERMISSION_DENIED: '⛔ Permission Denied',
    NO_DEVICE: '📷 No Camera/Microphone Found',
    DEVICE_IN_USE: '⚠️ Device Already in Use',
    HTTPS_REQUIRED: '🔒 Secure Connection Required',
    CONSTRAINTS_ERROR: '⚙️ Camera Configuration Error',
    DEVICE_NOT_FOUND: '📷 No Device Found',
    OVERCONSTRAINED: '⚙️ Device Not Compatible',
    UNKNOWN_ERROR: '❌ Error',
  };
  return titles[code] || 'Error';
};
