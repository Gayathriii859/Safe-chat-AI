/**
 * Incoming Call Modal
 * WhatsApp-style incoming call screen showing caller info with accept/reject buttons
 */

import React, { useEffect } from 'react';
import { useVideoCall } from '../contexts/VideoCallContext';
import { Phone, PhoneOff } from 'lucide-react';
import './IncomingCallModal.css';

export const IncomingCallModal: React.FC = () => {
  const { incomingCall, acceptCall, rejectCall } = useVideoCall();

  useEffect(() => {
    // Play sound effect or visual notification
    if (incomingCall) {
      // Flash window title
      const originalTitle = document.title;
      const interval = setInterval(() => {
        document.title = document.title === originalTitle 
          ? '📞 Incoming Call!' 
          : originalTitle;
      }, 1000);

      return () => {
        clearInterval(interval);
        document.title = originalTitle;
      };
    }
  }, [incomingCall]);

  if (!incomingCall) return null;

  const handleAccept = async () => {
    try {
      await acceptCall();
    } catch (error) {
      console.error('Failed to accept call');
    }
  };

  const handleReject = () => {
    rejectCall();
  };

  return (
    <div className="incoming-call-modal-overlay">
      <div className="incoming-call-modal">
        <div className="call-info">
          {/* Caller Avatar */}
          <div className="caller-avatar">
            {incomingCall.fromUser?.avatar ? (
              <img 
                src={incomingCall.fromUser.avatar} 
                alt={incomingCall.fromUser?.username || 'Caller'} 
              />
            ) : (
              <div className="avatar-placeholder">
                {(incomingCall.caller_username?.[0] || 'U').toUpperCase()}
              </div>
            )}
          </div>

          {/* Caller Name */}
          <h2 className="caller-name">
            {incomingCall.caller_username || incomingCall.from || 'Unknown Caller'}
          </h2>

          {/* Call Type */}
          <p className="call-type">
            {incomingCall.callType === 'video' ? '📹 Video Call' : '☎️ Audio Call'}
          </p>

          {/* Ringing Animation */}
          <div className="ringing-animation">
            <div className="pulse pulse-1"></div>
            <div className="pulse pulse-2"></div>
            <div className="pulse pulse-3"></div>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="call-actions">
          <button 
            className="call-button reject-button"
            onClick={handleReject}
            title="Reject call"
          >
            <PhoneOff size={28} />
            <span>Reject</span>
          </button>

          <button 
            className="call-button accept-button"
            onClick={handleAccept}
            title="Accept call"
          >
            <Phone size={28} />
            <span>Accept</span>
          </button>
        </div>
      </div>
    </div>
  );
};

export default IncomingCallModal;
