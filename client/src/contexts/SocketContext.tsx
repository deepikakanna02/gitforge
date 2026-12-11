import React, { createContext, useContext, useEffect, useState } from 'react';
import { io, Socket } from 'socket.io-client';
import { useAuthStore } from '@store/authStore';
import { useNotificationStore } from '@store/notificationStore';
import { refreshSession } from '@services/api';
import { Notification } from '@/types';

interface SocketContextValue {
  socket: Socket | null;
  isConnected: boolean;
}

const SocketContext = createContext<SocketContextValue>({ socket: null, isConnected: false });

/**
 * One socket per session. Anonymous visitors connect too, so public repository pages get
 * live updates; signed-in users additionally receive their notifications.
 */
export const SocketProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [socket, setSocket] = useState<Socket | null>(null);
  const [isConnected, setIsConnected] = useState(false);
  const { accessToken, status } = useAuthStore();
  const { addNotification, setUnreadCount } = useNotificationStore();

  useEffect(() => {
    if (status === 'restoring') return;

    // Same origin by default (the dev server and nginx forward /socket.io). On Vercel, which
    // can't forward WebSockets, VITE_SOCKET_URL points straight at the API server.
    const socketInstance = io(import.meta.env.VITE_SOCKET_URL || '/', {
      auth: accessToken ? { token: accessToken } : {},
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionAttempts: 10,
      reconnectionDelay: 1000,
    });

    socketInstance.on('connect', () => setIsConnected(true));
    socketInstance.on('disconnect', () => setIsConnected(false));
    socketInstance.on('connect_error', (err) => {
      // An expired access token: refresh once; the new token reconnects via the effect.
      if (err.message === 'Invalid token' && accessToken) refreshSession().catch(() => undefined);
    });
    socketInstance.on('notification:new', (notification: Notification) => addNotification(notification));
    socketInstance.on('notification:unread_count', ({ count }: { count: number }) => setUnreadCount(count));

    setSocket(socketInstance);
    return () => {
      socketInstance.disconnect();
      setSocket(null);
      setIsConnected(false);
    };
  }, [accessToken, status, addNotification, setUnreadCount]);

  return <SocketContext.Provider value={{ socket, isConnected }}>{children}</SocketContext.Provider>;
};

export const useSocket = () => useContext(SocketContext);
