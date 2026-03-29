import React, { useState, useRef, useEffect } from 'react';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Send, AlertCircle, Paperclip, Mic, X } from 'lucide-react';
import {
  checkMessageToxicity,
  getToxicityWarningClass,
  type ToxicityCheckResult,
} from '../lib/toxicityChecker';
import VoiceRecorder from './VoiceRecorder';

interface ToxicityWarningModalProps {
  isOpen: boolean;
  warning: string;
  severity: 'low' | 'medium' | 'high';
  onSendAnyway: () => void;
  onCancel: () => void;
  isLoading?: boolean;
}

/**
 * Modal dialog for toxicity warning - allows user to review and send anyway
 */
const ToxicityWarningModal: React.FC<ToxicityWarningModalProps> = ({
  isOpen,
  warning,
  severity,
  onSendAnyway,
  onCancel,
  isLoading = false,
}) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div className={`bg-card border-2 rounded-lg shadow-2xl max-w-sm w-full p-6 ${getToxicityWarningClass(severity)}`}>
        <div className="flex items-start gap-3 mb-4">
          <AlertCircle className="w-6 h-6 flex-shrink-0 mt-1" />
          <div className="flex-1 min-w-0">
            <h3 className="font-bold text-lg mb-2">Content Warning</h3>
            <p className="text-sm mb-4 break-words">{warning}</p>
            <p className="text-xs opacity-75 mb-4">
              This message may violate community guidelines. You can still send it, but it may be flagged for review.
            </p>
          </div>
        </div>

        <div className="flex gap-2 justify-end">
          <Button
            variant="outline"
            onClick={onCancel}
            disabled={isLoading}
            className="min-w-[100px]"
          >
            Cancel
          </Button>
          <Button
            variant="destructive"
            onClick={onSendAnyway}
            disabled={isLoading}
            className="min-w-[100px]"
          >
            {isLoading ? 'Sending...' : 'Send Anyway'}
          </Button>
        </div>
      </div>
    </div>
  );
};

interface ImprovedMessageInputProps {
  onSendMessage: (message: {
    content: string;
    file?: File;
    isToxic?: boolean;
  }) => Promise<void>;
  isLoading?: boolean;
  placeholder?: string;
  backendUrl: string;
  token?: string;
  onVoiceRecord?: (blob: Blob) => void;
}

/**
 * Improved Message Input with toxicity pre-checking
 * Shows warning dialog for potentially harmful content before sending
 */
export const ImprovedMessageInput = React.memo(({
  onSendMessage,
  isLoading = false,
  placeholder = 'Type a message...',
  backendUrl,
  token,
  onVoiceRecord,
}: ImprovedMessageInputProps) => {
  const [messageText, setMessageText] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [showToxicityWarning, setShowToxicityWarning] = useState(false);
  const [toxicityCheckResult, setToxicityCheckResult] = useState<ToxicityCheckResult | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [showVoiceRecorder, setShowVoiceRecorder] = useState(false);

  /**
   * Check message toxicity before sending
   */
  const handleCheckAndSend = async () => {
    const trimmedMessage = messageText.trim();
    
    if (!trimmedMessage && !selectedFile) {
      return;
    }

    // Only check toxicity for text content
    if (trimmedMessage) {
      setIsSending(true);
      const result = await checkMessageToxicity(trimmedMessage, backendUrl, token);
      setToxicityCheckResult(result);

      if (result.isToxic && result.severity !== 'safe') {
        // Show warning for toxic messages
        setShowToxicityWarning(true);
        setIsSending(false);
        return;
      }
    }

    // Message is safe or user already confirmed, send it
    await handleSendMessage(false);
  };

  /**
   * Send message (confirmed or non-toxic)
   */
  const handleSendMessage = async (afterWarning = false) => {
    try {
      setIsSending(true);
      const trimmedMessage = messageText.trim();

      await onSendMessage({
        content: trimmedMessage,
        file: selectedFile || undefined,
        isToxic: afterWarning && toxicityCheckResult?.isToxic ? true : undefined,
      });

      // Clear after sending
      setMessageText('');
      setSelectedFile(null);
      setShowToxicityWarning(false);
      setToxicityCheckResult(null);
    } catch (error) {
      console.error('Error sending message:', error);
    } finally {
      setIsSending(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleCheckAndSend();
    }
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setSelectedFile(file);
    }
  };

  return (
    <div className="space-y-2">
      {/* Selected file preview */}
      {selectedFile && (
        <div className="flex items-center gap-2 px-3 py-2 bg-accent/10 rounded-lg border border-accent/30">
          <span className="text-sm font-medium text-foreground flex-1 truncate">
            📎 {selectedFile.name}
          </span>
          <Button
            size="sm"
            variant="ghost"
            className="h-6 w-6 p-0"
            onClick={() => setSelectedFile(null)}
          >
            <X className="w-4 h-4" />
          </Button>
        </div>
      )}

      {/* Message input area */}
      <div className="flex gap-2 items-end">
        {/* Attachment button */}
        <Button
          size="sm"
          variant="ghost"
          className="h-10 w-10 p-0 hover:bg-accent"
          onClick={() => fileInputRef.current?.click()}
          disabled={isLoading || isSending}
          title="Attach file"
        >
          <Paperclip className="w-4 h-4" />
        </Button>
        <input
          ref={fileInputRef}
          type="file"
          onChange={handleFileSelect}
          className="hidden"
          disabled={isLoading || isSending}
        />

        {/* Voice recorder button */}
        <Button
          size="sm"
          variant="ghost"
          className="h-10 w-10 p-0 hover:bg-accent"
          onClick={() => setShowVoiceRecorder(!showVoiceRecorder)}
          disabled={isLoading || isSending}
          title="Record voice message"
        >
          <Mic className={`w-4 h-4 ${showVoiceRecorder ? 'text-red-500' : ''}`} />
        </Button>

        {/* Text input */}
        <Input
          value={messageText}
          onChange={(e) => setMessageText(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          disabled={isLoading || isSending}
          className="flex-1 h-10 resize-none"
        />

        {/* Send button */}
        <Button
          size="sm"
          onClick={handleCheckAndSend}
          disabled={!messageText.trim() && !selectedFile || isLoading || isSending}
          className="h-10 w-10 p-0"
          title="Send message"
        >
          {isSending ? (
            <div className="w-4 h-4 rounded-full border-2 border-transparent border-t-current animate-spin" />
          ) : (
            <Send className="w-4 h-4" />
          )}
        </Button>
      </div>

      {/* Voice recorder component */}
      {showVoiceRecorder && onVoiceRecord && (
        <div className="px-3 py-2 bg-accent/10 rounded-lg border border-accent/30">
          <VoiceRecorder
            onRecordingComplete={(blob) => {
              onVoiceRecord(blob);
              setShowVoiceRecorder(false);
            }}
            onCancel={() => setShowVoiceRecorder(false)}
          />
        </div>
      )}

      {/* Toxicity warning modal */}
      <ToxicityWarningModal
        isOpen={showToxicityWarning}
        warning={toxicityCheckResult?.warning || 'This message may be harmful'}
        severity={(toxicityCheckResult?.severity as 'low' | 'medium' | 'high') || 'low'}
        onSendAnyway={() => handleSendMessage(true)}
        onCancel={() => {
          setShowToxicityWarning(false);
          setIsSending(false);
        }}
        isLoading={isSending}
      />
    </div>
  );
});

ImprovedMessageInput.displayName = 'ImprovedMessageInput';
