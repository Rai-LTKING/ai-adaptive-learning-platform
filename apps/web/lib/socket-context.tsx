'use client';

import React, { createContext, useContext, useEffect, useState, useRef, useCallback } from 'react';
import { io, Socket } from 'socket.io-client';
import { COLLAB_BASE_URL } from './api';
import { useAuth } from './auth-context';

interface SocketContextValue {
  socket: Socket | null;
  isConnected: boolean;
  activeWorkspaceId: string | null;
  activeConversationId: string | null;
  joinWorkspace: (workspaceId: string) => void;
  leaveWorkspace: (workspaceId: string) => void;
  joinConversation: (conversationId: string) => void;
  leaveConversation: (conversationId: string) => void;
  sendMessage: (payload: {
    workspaceId?: string;
    channelId?: string;
    conversationId?: string;
    message: string;
    type?: string;
    fileUrl?: string;
    fileName?: string;
    fileSize?: number;
    mimeType?: string;
    replyToId?: string;
  }) => Promise<any>;
  sendTyping: (params: { workspaceId?: string; conversationId?: string; isTyping: boolean }) => void;
  sendCursor: (workspaceId: string, x: number, y: number) => void;
  sendWhiteboardStroke: (workspaceId: string, stroke: any) => void;
  saveWhiteboardSnapshot: (workspaceId: string, canvasData: any) => Promise<any>;
}

const SocketContext = createContext<SocketContextValue | null>(null);

export function SocketProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const [socket, setSocket] = useState<Socket | null>(null);
  const [isConnected, setIsConnected] = useState(false);
  const [activeWorkspaceId, setActiveWorkspaceId] = useState<string | null>(null);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const socketRef = useRef<Socket | null>(null);

  useEffect(() => {
    if (!user) {
      if (socketRef.current) {
        socketRef.current.disconnect();
        socketRef.current = null;
        setSocket(null);
        setIsConnected(false);
      }
      return;
    }

    const token = typeof window !== 'undefined' ? localStorage.getItem('lms_token') : null;
    if (!token) return;

    const newSocket = io(COLLAB_BASE_URL, {
      auth: { token },
      transports: ['websocket', 'polling'],
      reconnectionAttempts: 5,
      reconnectionDelay: 2000,
    });

    newSocket.on('connect', () => {
      console.log('⚡ [Collab Realtime] Connected to Socket.IO Server');
      setIsConnected(true);
    });

    newSocket.on('disconnect', () => {
      console.log('🔌 [Collab Realtime] Disconnected from Socket.IO Server');
      setIsConnected(false);
    });

    newSocket.on('connect_error', (err) => {
      console.warn('⚠️ [Collab Realtime] Connection error:', err.message);
      setIsConnected(false);
    });

    socketRef.current = newSocket;
    setSocket(newSocket);

    return () => {
      newSocket.disconnect();
      socketRef.current = null;
    };
  }, [user]);

  const joinWorkspace = useCallback((workspaceId: string) => {
    if (socketRef.current && workspaceId) {
      socketRef.current.emit('join_workspace', { workspaceId });
      setActiveWorkspaceId(workspaceId);
    }
  }, []);

  const leaveWorkspace = useCallback((workspaceId: string) => {
    if (socketRef.current && workspaceId) {
      socketRef.current.emit('leave_workspace', { workspaceId });
      if (activeWorkspaceId === workspaceId) {
        setActiveWorkspaceId(null);
      }
    }
  }, [activeWorkspaceId]);

  const joinConversation = useCallback((conversationId: string) => {
    if (socketRef.current && conversationId) {
      socketRef.current.emit('join_conversation', { conversationId });
      setActiveConversationId(conversationId);
    }
  }, []);

  const leaveConversation = useCallback((conversationId: string) => {
    if (socketRef.current && conversationId) {
      socketRef.current.emit('leave_conversation', { conversationId });
      if (activeConversationId === conversationId) {
        setActiveConversationId(null);
      }
    }
  }, [activeConversationId]);

  const sendMessage = useCallback((payload: {
    workspaceId?: string;
    channelId?: string;
    conversationId?: string;
    message: string;
    type?: string;
    fileUrl?: string;
    fileName?: string;
    fileSize?: number;
    mimeType?: string;
    replyToId?: string;
  }) => {
    return new Promise((resolve, reject) => {
      if (!socketRef.current) {
        return reject(new Error('Socket chưa kết nối'));
      }
      socketRef.current.emit('send_message', payload, (response: any) => {
        if (response?.success) {
          resolve(response.data);
        } else {
          reject(new Error(response?.error || 'Lỗi gửi tin nhắn'));
        }
      });
    });
  }, []);

  const sendTyping = useCallback((params: { workspaceId?: string; conversationId?: string; isTyping: boolean }) => {
    if (!socketRef.current) return;
    if (params.isTyping) {
      socketRef.current.emit('typing_start', { workspaceId: params.workspaceId, conversationId: params.conversationId });
    } else {
      socketRef.current.emit('typing_stop', { workspaceId: params.workspaceId, conversationId: params.conversationId });
    }
  }, []);

  const sendCursor = useCallback((workspaceId: string, x: number, y: number) => {
    if (!socketRef.current || !workspaceId) return;
    socketRef.current.emit('cursor_move', { workspaceId, x, y });
  }, []);

  const sendWhiteboardStroke = useCallback((workspaceId: string, stroke: any) => {
    if (!socketRef.current || !workspaceId) return;
    socketRef.current.emit('wb_draw_stroke', { workspaceId, stroke });
  }, []);

  const saveWhiteboardSnapshot = useCallback((workspaceId: string, canvasData: any) => {
    return new Promise((resolve, reject) => {
      if (!socketRef.current || !workspaceId) return reject(new Error('Socket chưa kết nối'));
      socketRef.current.emit('wb_save_snapshot', { workspaceId, canvasData }, (res: any) => {
        if (res?.success) resolve(res.data);
        else reject(new Error(res?.error || 'Lỗi lưu bảng trắng'));
      });
    });
  }, []);

  return (
    <SocketContext.Provider
      value={{
        socket,
        isConnected,
        activeWorkspaceId,
        activeConversationId,
        joinWorkspace,
        leaveWorkspace,
        joinConversation,
        leaveConversation,
        sendMessage,
        sendTyping,
        sendCursor,
        sendWhiteboardStroke,
        saveWhiteboardSnapshot,
      }}
    >
      {children}
    </SocketContext.Provider>
  );
}

export function useSocket() {
  const context = useContext(SocketContext);
  if (!context) {
    throw new Error('useSocket must be used within a SocketProvider');
  }
  return context;
}
