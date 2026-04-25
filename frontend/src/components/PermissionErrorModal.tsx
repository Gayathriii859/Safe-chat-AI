/**
 * PermissionErrorModal Component
 * Displays detailed error messages with recovery steps
 * Similar to WhatsApp's error handling
 */

import React, { useState } from 'react';
import { X, AlertCircle, Copy, Check, ExternalLink } from 'lucide-react';
import type { PermissionError } from '../utils/mediaPermissions';
import { getErrorTitle } from '../utils/mediaPermissions';

interface PermissionErrorModalProps {
  error: PermissionError | null;
  onClose: () => void;
  onRetry?: () => void;
}

export const PermissionErrorModal: React.FC<PermissionErrorModalProps> = ({
  error,
  onClose,
  onRetry,
}) => {
  const [copiedStep, setCopiedStep] = useState<number | null>(null);

  if (!error) return null;

  const handleCopyStep = (index: number, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedStep(index);
    setTimeout(() => setCopiedStep(null), 2000);
  };

  const getErrorColor = (code: string) => {
    switch (code) {
      case 'PERMISSION_DENIED':
        return 'text-orange-600 bg-orange-50 border-orange-200';
      case 'NO_DEVICE':
        return 'text-blue-600 bg-blue-50 border-blue-200';
      case 'DEVICE_IN_USE':
        return 'text-purple-600 bg-purple-50 border-purple-200';
      case 'HTTPS_REQUIRED':
        return 'text-red-600 bg-red-50 border-red-200';
      case 'CONSTRAINTS_ERROR':
        return 'text-yellow-600 bg-yellow-50 border-yellow-200';
      default:
        return 'text-gray-600 bg-gray-50 border-gray-200';
    }
  };

  const getErrorIcon = (code: string) => {
    switch (code) {
      case 'PERMISSION_DENIED':
        return '⛔';
      case 'NO_DEVICE':
        return '📷';
      case 'DEVICE_IN_USE':
        return '⚠️';
      case 'HTTPS_REQUIRED':
        return '🔒';
      case 'CONSTRAINTS_ERROR':
        return '⚙️';
      default:
        return '❌';
    }
  };

  return (
    <div className="fixed inset-0 flex items-center justify-center bg-black/50 backdrop-blur-sm z-50 p-4">
      <div className="bg-white rounded-xl shadow-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto">
        {/* Header with close button */}
        <div className="sticky top-0 bg-gradient-to-r from-red-50 to-orange-50 border-b border-gray-200 px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <span className="text-3xl">{getErrorIcon(error.code)}</span>
            <div>
              <h2 className="text-xl font-bold text-gray-900">
                {getErrorTitle(error.code)}
              </h2>
              <p className="text-sm text-gray-600">Error Code: {error.code}</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1 hover:bg-gray-200 rounded-full transition-colors"
            title="Close"
          >
            <X size={24} className="text-gray-600" />
          </button>
        </div>

        {/* Content */}
        <div className="p-6 space-y-6">
          {/* Main error message */}
          <div className={`border-2 rounded-lg p-4 ${getErrorColor(error.code)}`}>
            <div className="flex gap-3">
              <AlertCircle className="flex-shrink-0 mt-0.5" size={20} />
              <div>
                <p className="font-semibold text-sm">{error.userMessage}</p>
                <p className="text-xs mt-1 opacity-75">
                  {error.message}
                </p>
              </div>
            </div>
          </div>

          {/* Recovery steps */}
          {error.recoverySteps.length > 0 && (
            <div>
              <h3 className="font-bold text-lg text-gray-900 mb-4 flex items-center gap-2">
                <span className="bg-blue-100 text-blue-700 rounded-full w-6 h-6 flex items-center justify-center text-sm font-bold">
                  ✓
                </span>
                How to Fix This
              </h3>

              <div className="space-y-3">
                {error.recoverySteps.map((step, index) => (
                  <div
                    key={index}
                    className="bg-gray-50 border border-gray-200 rounded-lg p-4 hover:bg-gray-100 transition-colors"
                  >
                    <div className="flex items-start gap-4">
                      <div className="bg-blue-500 text-white rounded-full w-8 h-8 flex items-center justify-center flex-shrink-0 font-bold text-sm">
                        {index + 1}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-gray-800 text-sm leading-relaxed break-words">
                          {step}
                        </p>
                      </div>
                      <button
                        onClick={() =>
                          handleCopyStep(index, (step || '').replace(/^\d+\.\s/, ''))
                        }
                        className="flex-shrink-0 p-2 hover:bg-gray-200 rounded-lg transition-colors"
                        title="Copy step"
                      >
                        {copiedStep === index ? (
                          <Check size={16} className="text-green-600" />
                        ) : (
                          <Copy size={16} className="text-gray-400" />
                        )}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Quick tips */}
          <div className="bg-blue-50 border border-blue-200 rounded-lg p-4">
            <h4 className="font-semibold text-sm text-blue-900 mb-2 flex items-center gap-2">
              <span>💡</span> Quick Tips
            </h4>
            <ul className="text-sm text-blue-800 space-y-1">
              <li>• Make sure your camera and microphone are working properly</li>
              <li>• Try restarting your browser completely</li>
              <li>• If using Chrome/Edge, try Firefox or Safari</li>
              <li>• Check that you have a stable internet connection</li>
            </ul>
          </div>

          {/* Browser support info */}
          <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-4">
            <h4 className="font-semibold text-sm text-yellow-900 mb-2 flex items-center gap-2">
              <span>🌐</span> Supported Browsers
            </h4>
            <div className="flex flex-wrap gap-2">
              {['Chrome', 'Firefox', 'Safari', 'Edge'].map((browser) => (
                <span
                  key={browser}
                  className="inline-block bg-white border border-yellow-200 rounded-full px-3 py-1 text-xs font-medium text-yellow-900"
                >
                  ✓ {browser}
                </span>
              ))}
            </div>
          </div>

          {/* Help section */}
          <div className="bg-green-50 border border-green-200 rounded-lg p-4">
            <h4 className="font-semibold text-sm text-green-900 mb-2">
              Still Having Issues?
            </h4>
            <p className="text-sm text-green-800 mb-3">
              If the steps above don't help, try these additional options:
            </p>
            <ul className="text-sm text-green-800 space-y-2">
              <li className="flex items-start gap-2">
                <span>•</span>
                <span>
                  <strong>Clear browser data:</strong> Settings → Privacy → Clear browsing data
                </span>
              </li>
              <li className="flex items-start gap-2">
                <span>•</span>
                <span>
                  <strong>Disable extensions:</strong> Try an incognito window (Ctrl+Shift+N)
                </span>
              </li>
              <li className="flex items-start gap-2">
                <span>•</span>
                <span>
                  <strong>Update drivers:</strong> Check for camera/microphone driver updates
                </span>
              </li>
              <li className="flex items-start gap-2">
                <span>•</span>
                <span>
                  <strong>Test hardware:</strong> Try video call with another app (Zoom, Teams)
                </span>
              </li>
            </ul>
          </div>
        </div>

        {/* Footer with actions */}
        <div className="sticky bottom-0 bg-gray-50 border-t border-gray-200 px-6 py-4 flex gap-3">
          <button
            onClick={onClose}
            className="flex-1 px-4 py-2 bg-gray-200 hover:bg-gray-300 text-gray-900 font-semibold rounded-lg transition-colors"
          >
            Dismiss
          </button>
          {onRetry && (
            <button
              onClick={onRetry}
              className="flex-1 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-lg transition-colors"
            >
              Try Again
            </button>
          )}
          <a
            href="https://support.google.com/chrome/answer/2693767"
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-2 px-4 py-2 bg-gray-200 hover:bg-gray-300 text-gray-900 font-semibold rounded-lg transition-colors"
            title="Learn more about camera permissions"
          >
            <span>Learn More</span>
            <ExternalLink size={16} />
          </a>
        </div>
      </div>
    </div>
  );
};
