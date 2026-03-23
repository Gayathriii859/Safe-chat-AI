import { useState, useRef, useEffect } from 'react';
import ChatInterface from '../components/ChatInterface';
import { VideoCallProvider } from '../contexts/VideoCallContext';
import { VideoCallContainer } from '../components/VideoCallContainer';

const Chat = () => {
  const [socket, setSocket] = useState<any>(null);

  return (
    <VideoCallProvider socket={socket}>
      <div>
        <ChatInterface onSocketReady={setSocket} />
        <VideoCallContainer socket={socket} />
      </div>
    </VideoCallProvider>
  );
};

export default Chat;
