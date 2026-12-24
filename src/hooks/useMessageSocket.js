import { useEffect, useRef, useCallback } from 'react';
import io from 'socket.io-client';
import { SOCKET_URL } from '../config/api';

const readStoredUserId = () => {
  try {
    const storedUser = sessionStorage.getItem('ochi_user') || localStorage.getItem('ochi_user');
    return storedUser ? JSON.parse(storedUser)?.id || null : null;
  } catch {
    return null;
  }
};

export const useMessageSocket = (conversationId, callbacks = {}) => {
  const socketRef = useRef(null);
  const connectedRef = useRef(false);
  const callbacksRef = useRef(callbacks);
  callbacksRef.current = callbacks;

  useEffect(() => {
    if (!conversationId) return;

    const token = sessionStorage.getItem('ochi_token') || localStorage.getItem('ochi_token');
    if (!token) return;

    // Connect if not already connected
    if (!socketRef.current) {
      socketRef.current = io(SOCKET_URL, {
        auth: { token },
        reconnection: true,
        reconnectionDelay: 1000,
        reconnectionDelayMax: 5000,
        reconnectionAttempts: 5,
      });
    }

    const socket = socketRef.current;

    const onConnect = () => {
      connectedRef.current = true;
      socket.emit('message:join-conversation', { conversationId });
    };
    const onDisconnect = () => {
      connectedRef.current = false;
    };
    const onMessageReceived = (data) => callbacksRef.current.onMessageReceived?.(data?.message ?? data);
    const onTyping = (data) => callbacksRef.current.onTypingIndicator?.(data);
    const onReaction = (data) => callbacksRef.current.onReactionAdded?.(data);
    const onRead = (data) => callbacksRef.current.onMessageRead?.(data);

    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('message:received', onMessageReceived);
    socket.on('message:user-typing', onTyping);
    socket.on('message:reaction-added', onReaction);
    socket.on('message:marked-read', onRead);

    if (socket.connected) onConnect();

    return () => {
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('message:received', onMessageReceived);
      socket.off('message:user-typing', onTyping);
      socket.off('message:reaction-added', onReaction);
      socket.off('message:marked-read', onRead);
      socket.emit('message:leave-conversation', { conversationId });
    };
  }, [conversationId]);

  // Send typing indicator
  const sendTypingIndicator = useCallback((isTyping) => {
    if (socketRef.current && connectedRef.current) {
      socketRef.current.emit('message:typing', {
        conversationId,
        userId: readStoredUserId(),
        isTyping,
      });
    }
  }, [conversationId]);

  // Send message via socket
  const sendMessageViaSocket = useCallback((message) => {
    if (socketRef.current && connectedRef.current) {
      socketRef.current.emit('message:new-message', {
        conversationId,
        message,
      });
    }
  }, [conversationId]);

  // Send reaction
  const sendReaction = useCallback((messageId, emoji) => {
    if (socketRef.current && connectedRef.current) {
      socketRef.current.emit('message:reaction', {
        conversationId,
        messageId,
        emoji,
        userId: readStoredUserId(),
      });
    }
  }, [conversationId]);

  // Send read receipt
  const sendReadReceipt = useCallback((messageId) => {
    if (socketRef.current && connectedRef.current) {
      socketRef.current.emit('message:read', {
        conversationId,
        messageId,
        userId: readStoredUserId(),
      });
    }
  }, [conversationId]);

  return {
    socket: socketRef.current,
    isConnected: connectedRef.current,
    sendTypingIndicator,
    sendMessageViaSocket,
    sendReaction,
    sendReadReceipt,
  };
};

export default useMessageSocket;
