'use client';

import React, { createContext, useContext, useEffect, useState, useRef, useCallback } from 'react';
import { clearTokens, getAccessToken, refreshAccessToken } from './session';
import { io, Socket } from 'socket.io-client';
import { COLLAB_BASE_URL } from './api';
import { useAuth } from './auth-context';

// ─────────────────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────────────────
interface SendMessagePayload {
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
}

interface SocketContextValue {
  socket: Socket | null;
  isConnected: boolean;
  /** Tăng mỗi lần kết nối lại sau khi rớt mạng; trang chat/nhóm dùng để tải bù tin bị lỡ. */
  reconnectCount: number;
  activeWorkspaceId: string | null;
  activeConversationId: string | null;

  // Room management
  joinWorkspace: (workspaceId: string) => void;
  leaveWorkspace: (workspaceId: string) => void;
  joinConversation: (conversationId: string) => void;
  leaveConversation: (conversationId: string) => void;

  // Messaging
  sendMessage: (payload: SendMessagePayload) => Promise<any>;
  sendTyping: (params: { workspaceId?: string; conversationId?: string; isTyping: boolean }) => void;

  // Message actions
  pinMessage: (params: { messageId: string; isPinned: boolean; workspaceId?: string; conversationId?: string }) => void;
  deleteMessage: (params: { messageId: string; workspaceId?: string; conversationId?: string }) => void;
  deleteMessageForMe: (params: { messageId: string }) => void;
  reactMessage: (params: { messageId: string; emoji: string; workspaceId?: string; conversationId?: string }) => void;

  // Whiteboard
  sendCursor: (workspaceId: string, x: number, y: number) => void;
  sendWhiteboardStroke: (workspaceId: string, stroke: any) => void;
  sendWhiteboardObjectChange: (workspaceId: string, object: any, action: 'add' | 'update' | 'delete') => void;
  saveWhiteboardSnapshot: (workspaceId: string, canvasData: any) => Promise<any>;

  // Kanban
  sendTaskStatusChange: (workspaceId: string, taskId: string, newStatus: string) => Promise<any>;
  sendCreateTask: (params: { workspaceId: string; title: string; description?: string; status?: string; priority?: string; assigneeId?: string; dueDate?: string }) => Promise<any>;
  sendUpdateTask: (params: { workspaceId: string; taskId: string; title?: string; description?: string; priority?: string; assigneeId?: string | null; dueDate?: string | null }) => Promise<any>;
  deleteTask: (params: { workspaceId: string; taskId: string }) => Promise<any>;

  // Polls
  castVote: (params: { pollId: string; optionId: string; workspaceId?: string; conversationId?: string }) => void;

  // Jitsi
  sendMeetingInitiate: (workspaceId: string, roomCode: string) => void;
}

const SocketContext = createContext<SocketContextValue | null>(null);

// ─────────────────────────────────────────────────────────
// Provider
// ─────────────────────────────────────────────────────────
export function SocketProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const [socket, setSocket] = useState<Socket | null>(null);
  const [isConnected, setIsConnected] = useState(false);
  const [reconnectCount, setReconnectCount] = useState(0);
  const userId = user?.id ?? null;
  const [activeWorkspaceId, setActiveWorkspaceId] = useState<string | null>(null);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const socketRef = useRef<Socket | null>(null);

  // Mirrors the active room ids into refs so the `connect` handler below
  // (registered once per socket instance) can always read the latest value
  // instead of the value captured when the listener was created.
  const activeWorkspaceIdRef = useRef<string | null>(null);
  const activeConversationIdRef = useRef<string | null>(null);
  useEffect(() => {
    activeWorkspaceIdRef.current = activeWorkspaceId;
  }, [activeWorkspaceId]);
  useEffect(() => {
    activeConversationIdRef.current = activeConversationId;
  }, [activeConversationId]);

  // ── Connect / Disconnect on auth state change ──────────
  useEffect(() => {
    if (!userId) {
      if (socketRef.current) {
        socketRef.current.disconnect();
        socketRef.current = null;
        setSocket(null);
        setIsConnected(false);
      }
      return;
    }

    if (!getAccessToken()) return;

    // Avoid duplicate connections
    if (socketRef.current?.connected) return;

    // `auth` dạng callback: mỗi lần (kết nối lại) đều đọc access token mới nhất sau khi đã refresh.
    // Thử lại không giới hạn với backoff tới 30s; mạng/tab quay lại thì kết nối ngay (xem listener bên dưới).
    const newSocket = io(COLLAB_BASE_URL, {
      auth: (cb) => cb({ token: getAccessToken() }),
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 30_000,
      randomizationFactor: 0.5,
    });
    let connectedBefore = false;

    newSocket.on('connect', () => {
      setIsConnected(true);
      if (connectedBefore) setReconnectCount((count) => count + 1);
      connectedBefore = true;

      // Rejoin whatever workspace/conversation room was active before this
      // (re)connect — e.g. after a network blip or a server restart. Without
      // this, a client that was mid-session silently stops receiving
      // realtime updates for its open workspace/conversation until it
      // navigates away and back.
      if (activeWorkspaceIdRef.current) {
        newSocket.emit('join_workspace', { workspaceId: activeWorkspaceIdRef.current });
      }
      if (activeConversationIdRef.current) {
        newSocket.emit('join_conversation', { conversationId: activeConversationIdRef.current });
      }
    });

    newSocket.on('disconnect', (reason) => {
      setIsConnected(false);
      // Server chủ động ngắt (thu hồi phiên, khởi động lại) thì socket.io không tự nối lại.
      if (reason === 'io server disconnect' && getAccessToken()) newSocket.connect();
    });

    newSocket.on('connect_error', (err) => {
      setIsConnected(false);
      // The socket auth middleware rejects an expired/invalid token with this exact message —
      // route it through the same forced-re-login flow as an expired REST call, instead of
      // just retrying the handshake forever with a token that will never become valid again.
      // Access token hết hạn: thử đổi refresh token rồi kết nối lại; không đổi được thì refreshAccessToken đã báo hết phiên.
      if ((err.message === 'Invalid or expired token' || err.message === 'Session revoked') && typeof window !== 'undefined') {
        void refreshAccessToken().then((renewed) => {
          if (renewed) {
            newSocket.connect();
          } else {
            clearTokens();
            window.dispatchEvent(new CustomEvent('lms:session_expired'));
          }
        });
      }
    });

    // lms-api thu hồi phiên (đặt lại mật khẩu, khóa, xóa tài khoản): đăng xuất ngay thay vì chờ request kế tiếp lỗi.
    newSocket.on('session_revoked', (data: { reason?: string }) => {
      if (typeof window === 'undefined') return;
      clearTokens();
      window.dispatchEvent(data?.reason === 'ACCOUNT_LOCKED' ? new CustomEvent('lms:account_locked', { detail: {} }) : new CustomEvent('lms:session_expired'));
    });

    newSocket.on('workspace_error', (data: { message: string }) => {
      console.warn('⚠️ [Workspace] Error:', data.message);
    });

    socketRef.current = newSocket;
    setSocket(newSocket);

    const reconnectNow = () => {
      if (!newSocket.connected && getAccessToken()) newSocket.connect();
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') reconnectNow();
    };
    window.addEventListener('online', reconnectNow);
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      window.removeEventListener('online', reconnectNow);
      document.removeEventListener('visibilitychange', onVisibility);
      newSocket.disconnect();
      socketRef.current = null;
      setSocket(null);
      setIsConnected(false);
    };
  }, [userId]);

  // ── Room Management ────────────────────────────────────
  // Always record the intended active workspace/conversation, even if the socket hasn't
  // finished connecting yet — a page's "join on mount" effect can run before the provider's own
  // connection effect (child effects fire before parent effects in React), so socketRef.current
  // is often still null on a fresh full-page load. Recording it in the ref regardless means the
  // 'connect' handler's own rejoin-on-connect logic (which reads this same ref) picks it up as
  // soon as the socket actually connects, instead of the join silently never happening.
  const joinWorkspace = useCallback((workspaceId: string) => {
    if (!workspaceId) return;
    setActiveWorkspaceId(workspaceId);
    if (socketRef.current?.connected) {
      socketRef.current.emit('join_workspace', { workspaceId });
    }
  }, []);

  const leaveWorkspace = useCallback((workspaceId: string) => {
    setActiveWorkspaceId((prev) => (prev === workspaceId ? null : prev));
    if (socketRef.current?.connected && workspaceId) {
      socketRef.current.emit('leave_workspace', { workspaceId });
    }
  }, []);

  const joinConversation = useCallback((conversationId: string) => {
    if (!conversationId) return;
    setActiveConversationId(conversationId);
    if (socketRef.current?.connected) {
      socketRef.current.emit('join_conversation', { conversationId });
    }
  }, []);

  const leaveConversation = useCallback((conversationId: string) => {
    setActiveConversationId((prev) => (prev === conversationId ? null : prev));
    if (socketRef.current?.connected && conversationId) {
      socketRef.current.emit('leave_conversation', { conversationId });
    }
  }, []);

  // ── Messaging ──────────────────────────────────────────
  const sendMessage = useCallback((payload: SendMessagePayload): Promise<any> => {
    return new Promise((resolve, reject) => {
      if (!socketRef.current) return reject(new Error('Socket chưa kết nối'));
      socketRef.current.emit('send_message', payload, (response: any) => {
        if (response?.success) resolve(response.data);
        else reject(new Error(response?.error || 'Lỗi gửi tin nhắn'));
      });
    });
  }, []);

  const sendTyping = useCallback(
    (params: { workspaceId?: string; conversationId?: string; isTyping: boolean }) => {
      if (!socketRef.current) return;
      const event = params.isTyping ? 'typing_start' : 'typing_stop';
      socketRef.current.emit(event, {
        workspaceId: params.workspaceId,
        conversationId: params.conversationId,
      });
    },
    []
  );

  // ── Message Actions ────────────────────────────────────
  const pinMessage = useCallback(
    (params: { messageId: string; isPinned: boolean; workspaceId?: string; conversationId?: string }) => {
      socketRef.current?.emit('pin_message', params);
    },
    []
  );

  const deleteMessage = useCallback(
    (params: { messageId: string; workspaceId?: string; conversationId?: string }) => {
      socketRef.current?.emit('delete_message', params);
    },
    []
  );

  const deleteMessageForMe = useCallback((params: { messageId: string }) => {
    socketRef.current?.emit('delete_message_for_me', params);
  }, []);

  const reactMessage = useCallback(
    (params: { messageId: string; emoji: string; workspaceId?: string; conversationId?: string }) => {
      socketRef.current?.emit('react_message', params);
    },
    []
  );

  // ── Whiteboard ─────────────────────────────────────────
  const sendCursor = useCallback((workspaceId: string, x: number, y: number) => {
    socketRef.current?.emit('cursor_move', { workspaceId, x, y });
  }, []);

  const sendWhiteboardStroke = useCallback((workspaceId: string, stroke: any) => {
    socketRef.current?.emit('wb_draw_stroke', { workspaceId, stroke });
  }, []);

  const sendWhiteboardObjectChange = useCallback(
    (workspaceId: string, object: any, action: 'add' | 'update' | 'delete') => {
      socketRef.current?.emit('wb_object_change', { workspaceId, object, action });
    },
    []
  );

  const saveWhiteboardSnapshot = useCallback((workspaceId: string, canvasData: any): Promise<any> => {
    return new Promise((resolve, reject) => {
      if (!socketRef.current || !workspaceId) return reject(new Error('Socket chưa kết nối'));
      socketRef.current.emit('wb_save_snapshot', { workspaceId, canvasData }, (res: any) => {
        if (res?.success) resolve(res.data);
        else reject(new Error(res?.error || 'Lỗi lưu bảng trắng'));
      });
    });
  }, []);

  // ── Kanban ─────────────────────────────────────────────
  const sendTaskStatusChange = useCallback(
    (workspaceId: string, taskId: string, newStatus: string): Promise<any> => {
      return new Promise((resolve, reject) => {
        if (!socketRef.current) return reject(new Error('Socket chưa kết nối'));
        socketRef.current.emit('task_status_change', { workspaceId, taskId, newStatus }, (res: any) => {
          if (res?.success) resolve(res.data);
          else reject(new Error(res?.error || 'Lỗi cập nhật trạng thái công việc'));
        });
      });
    },
    []
  );

  const sendCreateTask = useCallback(
    (params: {
      workspaceId: string;
      title: string;
      description?: string;
      status?: string;
      priority?: string;
      assigneeId?: string;
      dueDate?: string;
    }): Promise<any> => {
      return new Promise((resolve, reject) => {
        if (!socketRef.current) return reject(new Error('Socket chưa kết nối'));
        socketRef.current.emit('create_task', params, (res: any) => {
          if (res?.success) resolve(res.data);
          else reject(new Error(res?.error || 'Lỗi tạo công việc'));
        });
      });
    },
    []
  );

  const sendUpdateTask = useCallback(
    (params: {
      workspaceId: string;
      taskId: string;
      title?: string;
      description?: string;
      priority?: string;
      assigneeId?: string | null;
      dueDate?: string | null;
    }): Promise<any> => {
      return new Promise((resolve, reject) => {
        if (!socketRef.current) return reject(new Error('Socket chưa kết nối'));
        socketRef.current.emit('update_task', params, (res: any) => {
          if (res?.success) resolve(res.data);
          else reject(new Error(res?.error || 'Lỗi cập nhật công việc'));
        });
      });
    },
    []
  );

  const deleteTask = useCallback((params: { workspaceId: string; taskId: string }): Promise<any> => {
    return new Promise((resolve, reject) => {
      if (!socketRef.current) return reject(new Error('Socket chưa kết nối'));
      socketRef.current.emit('delete_task', params, (res: any) => {
        if (res?.success) resolve(res);
        else reject(new Error(res?.error || 'Lỗi xóa công việc'));
      });
    });
  }, []);

  // ── Polls ──────────────────────────────────────────────
  const castVote = useCallback(
    (params: { pollId: string; optionId: string; workspaceId?: string; conversationId?: string }) => {
      socketRef.current?.emit('cast_vote', params);
    },
    []
  );

  // ── Jitsi ──────────────────────────────────────────────
  const sendMeetingInitiate = useCallback((workspaceId: string, roomCode: string) => {
    socketRef.current?.emit('meeting_call_initiate', { workspaceId, roomCode });
  }, []);

  // ─────────────────────────────────────────────────────────
  return (
    <SocketContext.Provider
      value={{
        socket,
        isConnected,
        reconnectCount,
        activeWorkspaceId,
        activeConversationId,
        joinWorkspace,
        leaveWorkspace,
        joinConversation,
        leaveConversation,
        sendMessage,
        sendTyping,
        pinMessage,
        deleteMessage,
        deleteMessageForMe,
        reactMessage,
        sendCursor,
        sendWhiteboardStroke,
        sendWhiteboardObjectChange,
        saveWhiteboardSnapshot,
        sendTaskStatusChange,
        sendCreateTask,
        sendUpdateTask,
        deleteTask,
        castVote,
        sendMeetingInitiate,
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
