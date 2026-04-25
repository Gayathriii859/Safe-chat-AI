import React, { useState, useMemo } from 'react';
import { Download, Trash2, Flag, AlertCircle } from 'lucide-react';
import { Button } from './ui/button';
import AudioPlayer from './AudioPlayer';
import ToxicityDisplay from './ToxicityDisplay';

interface MessageBubbleProps {
  message: any;
  currentUserId: string;
  onDelete: (id: string) => void;
  onFlag: (id: string) => void;
  onDownload: (url: string, filename: string) => void;
  showUserHeader: boolean;
  isFirstInGroup: boolean;
}

export const MessageBubble = React.memo(({
  message,
  currentUserId,
  onDelete,
  onFlag,
  onDownload,
  showUserHeader,
  isFirstInGroup,
}: MessageBubbleProps) => {
  const [showActions, setShowActions] = useState(false);
  const isSender = message.user_id === currentUserId;
  
  const username = message.profiles?.username || (isSender ? 'You' : `User ${message.user_id?.substring(0, 8) || 'Unknown'}`);
  const timeStr = message.created_at ? new Date(message.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '';
  
  // Get toxicity badge color
  const getToxicityColor = () => {
    if (!message.is_abusive) return null;
    switch (message.severity) {
      case 'high': return 'bg-red-500/20 border-red-500';
      case 'medium': return 'bg-orange-500/20 border-orange-500';
      case 'low': return 'bg-yellow-500/20 border-yellow-500';
      default: return null;
    }
  };
  
  const toxicityColor = getToxicityColor();
  const avatarLetter = ((username && username.charAt(0)) || '?').toUpperCase();
  
  return (
    <div
      className={`flex gap-2 md:gap-3 mb-1.5 group ${isSender ? 'justify-end' : 'justify-start'}`}
      onMouseEnter={() => setShowActions(true)}
      onMouseLeave={() => setShowActions(false)}
    >
      {/* Avatar - only show for left-aligned messages and first in group */}
      {!isSender && showUserHeader && (
        <div className="w-8 h-8 md:w-9 md:h-9 rounded-full bg-gradient-primary flex items-center justify-center text-xs font-semibold text-white flex-shrink-0">
          {avatarLetter}
        </div>
      )}
      {!isSender && !showUserHeader && <div className="w-8 md:w-9 flex-shrink-0" />}
      
      {/* Message bubble */}
      <div className={`flex flex-col ${isSender ? 'items-end' : 'items-start'} max-w-xs md:max-w-md lg:max-w-lg`}>
        {/* Username - only show for left-aligned and first in group */}
        {showUserHeader && !isSender && (
          <span className="text-xs font-semibold text-foreground mb-1 px-3">{username}</span>
        )}
        
        {/* Main message bubble */}
        <div
          className={`
            rounded-2xl px-3 md:px-4 py-2 md:py-2.5 transition-all break-words
            ${isSender
              ? 'bg-primary text-primary-foreground rounded-br-none'
              : 'bg-secondary text-secondary-foreground rounded-bl-none'
            }
            ${toxicityColor ? `border-2 ${toxicityColor}` : ''}
            ${message.is_quarantined ? 'opacity-60' : ''}
            ${message.delivery === 'sending' ? 'opacity-70' : ''}
            ${message.delivery === 'failed' ? 'opacity-50' : ''}
          `}
        >
          {/* Toxicity warning badge */}
          {message.is_abusive && (
            <div className="flex items-center gap-1 mb-2 text-xs font-semibold">
              <AlertCircle className="w-3 h-3" />
              <span>Flagged</span>
            </div>
          )}
          
          {/* Text content */}
          {message.content && (
            <p className="text-sm md:text-base leading-relaxed">{message.content}</p>
          )}
          
          {/* Audio Message */}
          {message.messageType === 'audio' && message.file_url && (
            <div className="mb-2 mt-2">
              <AudioPlayer
                src={message.file_url}
                duration={message.audio_duration || 0}
                waveform={message.audio_waveform}
                fileName={message.file_name}
              />
            </div>
          )}
          
          {/* Image Message */}
          {message.messageType === 'image' && message.file_url && (
            <a href={message.file_url} target="_blank" rel="noopener noreferrer" className="inline-block mt-2">
              <img
                src={message.file_url}
                alt={message.file_name || 'Image'}
                className="max-w-xs rounded-lg border border-current/20 hover:opacity-90 transition-opacity"
              />
            </a>
          )}
          
          {/* File Message */}
          {message.messageType === 'file' && message.file_url && (
            <a
              href={message.file_url}
              download={message.file_name}
              className="inline-flex items-center gap-2 px-3 py-2 bg-current/10 rounded-lg hover:bg-current/20 transition-colors mt-2"
            >
              <div className="w-4 h-4 flex-shrink-0">📄</div>
              <div className="flex-1 min-w-0">
                <p className="text-xs font-medium truncate">{message.file_name || 'Document'}</p>
                {message.file_size && (
                  <p className="text-xs opacity-75">
                    {(message.file_size / 1024 / 1024).toFixed(2)} MB
                  </p>
                )}
              </div>
            </a>
          )}
          
          {/* Timestamp and status */}
          <div className={`text-xs mt-1 opacity-70 flex items-center gap-1 ${isSender ? 'justify-end' : 'justify-start'}`}>
            <span>{timeStr}</span>
            {isSender && message.delivery === 'sending' && <span>↻</span>}
            {isSender && message.delivery === 'delivered' && <span>✓</span>}
            {isSender && message.delivery === 'failed' && <span className="text-destructive">✕</span>}
          </div>
        </div>
        
        {/* Read receipts */}
        {isSender && Array.isArray(message.read_by) && message.read_by.length > 0 && (
          <div className="text-xs text-muted-foreground mt-1 px-3">
            Read by {message.read_by.filter((r: any) => r.user_id !== currentUserId).length > 0 ? 'others' : ''}
          </div>
        )}
      </div>
      
      {/* Action buttons - show on hover */}
      {showActions && (
        <div className="flex gap-1 items-start pt-2 opacity-0 group-hover:opacity-100 transition-opacity">
          {/* Download button */}
          {(message.messageType === 'audio' || message.messageType === 'file' || message.messageType === 'image' || message.file_url) && (
            <Button
              size="sm"
              variant="ghost"
              className="h-7 w-7 p-0 hover:bg-accent"
              title="Download"
              onClick={() => onDownload(message.file_url, message.file_name)}
            >
              <Download className="w-3.5 h-3.5" />
            </Button>
          )}
          
          {/* Delete button - only for sender */}
          {message.user_id === currentUserId && (
            <Button
              size="sm"
              variant="ghost"
              className="h-7 w-7 p-0 hover:bg-destructive/20 hover:text-destructive"
              title="Delete"
              onClick={() => {
                if (confirm('Delete this message?')) {
                  onDelete(message.id);
                }
              }}
            >
              <Trash2 className="w-3.5 h-3.5" />
            </Button>
          )}
          
          {/* Flag button */}
          {!(message.flagged || message.is_flagged || (message.user_reports || 0) > 0) && (
            <Button
              size="sm"
              variant="ghost"
              className="h-7 w-7 p-0 hover:bg-orange-500/20 hover:text-orange-600"
              title="Flag"
              onClick={() => onFlag(message.id)}
            >
              <Flag className="w-3.5 h-3.5" />
            </Button>
          )}
          
          {/* Flagged indicator */}
          {(message.flagged || message.is_flagged || (message.user_reports || 0) > 0) && (
            <div className="h-7 px-2 py-1 rounded text-xs font-medium text-orange-600 bg-orange-500/20">
              Flagged
            </div>
          )}
        </div>
      )}
      
      {/* Toxicity display below bubble */}
      {(message.is_abusive || message.is_quarantined) && (
        <div className={`mt-1.5 ${isSender ? 'mr-0' : 'ml-10'}`}>
          <ToxicityDisplay
            isAbusive={message.is_abusive}
            score={message.abuse_score}
            severity={message.severity}
            abuseType={message.abuse_type}
            emotions={message.emotions}
            isSender={message.user_id === currentUserId}
            messageContent={message.content}
          />
        </div>
      )}
    </div>
  );
});

MessageBubble.displayName = 'MessageBubble';
