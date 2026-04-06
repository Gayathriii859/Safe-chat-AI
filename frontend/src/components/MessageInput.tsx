import React, { useState, useRef, useEffect } from 'react';
import { Send, Paperclip, Image, Mic, X } from 'lucide-react';
import './MessageInput.tsx';

interface MessageInputProps {
  onSendMessage: (message: {
    content: string;
    messageType: 'text' | 'image' | 'video' | 'audio' | 'file';
    fileUrl?: string;
    fileName?: string;
    fileSize?: number;
    replyToId?: string;
  }) => void;
  onTyping: () => void;
  onStopTyping: () => void;
  isLoading?: boolean;
  replyingToMessage?: {
    id: string;
    content: string;
    senderName: string;
  };
  onCancelReply?: () => void;
  conversationId?: string;
  groupId?: string;
  currentUserId: string;
}

interface UploadedFile {
  file: File;
  preview: string;
  type: 'image' | 'video' | 'audio' | 'file';
}

/**
 * Message Input Component
 * Handles text input, file uploads, voice messages, and sending
 */
const MessageInput: React.FC<MessageInputProps> = ({
  onSendMessage,
  onTyping,
  onStopTyping,
  isLoading = false,
  replyingToMessage,
  onCancelReply,
  conversationId,
  groupId,
  currentUserId
}) => {
  const [message, setMessage] = useState('');
  const [uploadedFile, setUploadedFile] = useState<UploadedFile | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [recordingTime, setRecordingTime] = useState(0);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const typingTimeoutRef = useRef<NodeJS.Timeout>();

  // Handle typing indicator
  const handleInputChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setMessage(e.target.value);
    onTyping();

    // Clear previous timeout
    if (typingTimeoutRef.current) {
      clearTimeout(typingTimeoutRef.current);
    }

    // Set new timeout to emit stop_typing after 2 seconds
    typingTimeoutRef.current = setTimeout(() => {
      onStopTyping();
    }, 2000);
  };

  // Handle send message
  const handleSendMessage = () => {
    if (!message.trim() && !uploadedFile) {
      return;
    }

    onStopTyping();

    if (uploadedFile) {
      // Handle file upload
      const reader = new FileReader();
      reader.onload = (e) => {
        onSendMessage({
          content: message.trim() || `Shared: ${uploadedFile.file.name}`,
          messageType: uploadedFile.type,
          fileUrl: e.target?.result as string,
          fileName: uploadedFile.file.name,
          fileSize: uploadedFile.file.size,
          replyToId: replyingToMessage?.id
        });

        // Clear state
        setMessage('');
        setUploadedFile(null);
        if (fileInputRef.current) {
          fileInputRef.current.value = '';
        }
      };
      reader.readAsDataURL(uploadedFile.file);
    } else {
      // Send text message
      onSendMessage({
        content: message.trim(),
        messageType: 'text',
        replyToId: replyingToMessage?.id
      });

      setMessage('');
    }
  };

  // Handle file selection
  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>, fileType: 'image' | 'video' | 'audio' | 'file') => {
    const file = e.target.files?.[0];
    if (file) {
      const preview = fileType === 'image' || fileType === 'video'
        ? URL.createObjectURL(file)
        : '';

      setUploadedFile({
        file,
        preview,
        type: fileType === 'audio' && file.type.startsWith('audio')
          ? 'audio'
          : fileType === 'video' && file.type.startsWith('video')
          ? 'video'
          : fileType === 'image' && file.type.startsWith('image')
          ? 'image'
          : 'file'
      });
    }
  };

  // Start voice recording
  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaRecorderRef.current = new MediaRecorder(stream);
      audioChunksRef.current = [];
      let recordTime = 0;

      mediaRecorderRef.current.ondataavailable = (e) => {
        audioChunksRef.current.push(e.data);
      };

      mediaRecorderRef.current.onstop = () => {
        const audioBlob = new Blob(audioChunksRef.current, { type: 'audio/webm' });
        const preview = URL.createObjectURL(audioBlob);

        setUploadedFile({
          file: new File([audioBlob], `recording_${Date.now()}.webm`, { type: 'audio/webm' }),
          preview,
          type: 'audio'
        });

        // Stop all tracks
        stream.getTracks().forEach((track) => track.stop());
      };

      mediaRecorderRef.current.start();
      setIsRecording(true);
      setRecordingTime(0);

      // Update recording time every second
      const timer = setInterval(() => {
        recordTime++;
        setRecordingTime(recordTime);
      }, 1000);

      // Store timer to clear later
      (mediaRecorderRef.current as any).timerInterval = timer;
    } catch (error) {
      console.error('Error accessing microphone:', error);
      alert('Could not access microphone. Please check permissions.');
    }
  };

  // Stop voice recording
  const stopRecording = () => {
    if (mediaRecorderRef.current) {
      const timerInterval = (mediaRecorderRef.current as any).timerInterval;
      if (timerInterval) {
        clearInterval(timerInterval);
      }
      mediaRecorderRef.current.stop();
      setIsRecording(false);
      setRecordingTime(0);
    }
  };

  // Format recording time
  const formatRecordingTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  // Handle keyboard shortcuts
  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSendMessage();
    }
  };

  return (
    <div className="border-t bg-white p-4">
      {/* Reply preview */}
      {replyingToMessage && (
        <div className="flex items-center gap-2 mb-3 p-2 bg-blue-50 border-l-4 border-blue-500 rounded">
          <div className="flex-1">
            <p className="text-xs text-gray-500">Replying to {replyingToMessage.senderName}</p>
            <p className="text-sm text-gray-700 truncate">{replyingToMessage.content}</p>
          </div>
          <button
            onClick={onCancelReply}
            className="p-1 hover:bg-blue-100 rounded"
            title="Cancel reply"
          >
            <X size={18} className="text-gray-500" />
          </button>
        </div>
      )}

      {/* Uploaded file preview */}
      {uploadedFile && (
        <div className="flex items-center gap-2 mb-3 p-2 bg-gray-100 rounded">
          {uploadedFile.type === 'image' && uploadedFile.preview && (
            <img
              src={uploadedFile.preview}
              alt="Upload preview"
              className="w-12 h-12 object-cover rounded"
            />
          )}
          {uploadedFile.type === 'video' && uploadedFile.preview && (
            <video
              src={uploadedFile.preview}
              className="w-12 h-12 object-cover rounded"
            />
          )}
          {uploadedFile.type === 'audio' && (
            <Mic size={20} className="text-blue-500 flex-shrink-0" />
          )}
          {uploadedFile.type === 'file' && (
            <Paperclip size={20} className="text-gray-600 flex-shrink-0" />
          )}

          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium truncate">{uploadedFile.file.name}</p>
            <p className="text-xs text-gray-500">
              {(uploadedFile.file.size / 1024 / 1024).toFixed(2)} MB
            </p>
          </div>

          <button
            onClick={() => setUploadedFile(null)}
            className="p-1 hover:bg-gray-200 rounded flex-shrink-0"
          >
            <X size={18} className="text-gray-500" />
          </button>
        </div>
      )}

      {/* Recording indicator */}
      {isRecording && (
        <div className="flex items-center gap-2 mb-3 p-2 bg-red-50 border-l-4 border-red-500 rounded">
          <div className="w-3 h-3 bg-red-500 rounded-full animate-pulse" />
          <span className="text-sm font-medium text-red-700">
            Recording: {formatRecordingTime(recordingTime)}
          </span>
          <button
            onClick={stopRecording}
            className="ml-auto px-3 py-1 bg-red-500 text-white text-sm rounded hover:bg-red-600"
          >
            Stop
          </button>
        </div>
      )}

      {/* Message input area */}
      <div className="flex gap-2 items-end">
        {/* File upload buttons */}
        <div className="flex gap-2">
          {/* Image upload */}
          <input
            type="file"
            accept="image/*"
            onChange={(e) => handleFileSelect(e, 'image')}
            ref={fileInputRef}
            className="hidden"
            id="image-input"
          />
          <label htmlFor="image-input" className="p-2 hover:bg-gray-200 rounded cursor-pointer">
            <Image size={20} className="text-gray-600" />
          </label>

          {/* File upload */}
          <input
            type="file"
            onChange={(e) => handleFileSelect(e, 'file')}
            className="hidden"
            id="file-input"
          />
          <label htmlFor="file-input" className="p-2 hover:bg-gray-200 rounded cursor-pointer">
            <Paperclip size={20} className="text-gray-600" />
          </label>

          {/* Voice recording */}
          <button
            onClick={isRecording ? stopRecording : startRecording}
            className={`p-2 rounded hover:opacity-70 ${
              isRecording ? 'bg-red-100 text-red-600' : 'hover:bg-gray-200'
            }`}
            title={isRecording ? 'Stop recording' : 'Start voice message'}
          >
            <Mic size={20} className={isRecording ? 'text-red-600' : 'text-gray-600'} />
          </button>
        </div>

        {/* Message input */}
        <textarea
          value={message}
          onChange={handleInputChange}
          onKeyDown={handleKeyDown}
          placeholder="Type a message... (Shift+Enter for new line)"
          className="flex-1 px-3 py-2 border border-gray-300 rounded-md resize-none max-h-32 focus:outline-none focus:ring-2 focus:ring-blue-500"
          rows={1}
          disabled={isLoading || isRecording}
        />

        {/* Send button */}
        <button
          onClick={handleSendMessage}
          disabled={(!message.trim() && !uploadedFile) || isLoading}
          className="p-2 bg-blue-500 text-white rounded-md hover:bg-blue-600 disabled:bg-gray-300 disabled:cursor-not-allowed transition-colors"
          title="Send message (Enter)"
        >
          <Send size={20} />
        </button>
      </div>

      {/* Helper text */}
      <p className="text-xs text-gray-500 mt-2">
        💡 Press Enter to send, Shift+Enter for new line
      </p>
    </div>
  );
};

export default MessageInput;
