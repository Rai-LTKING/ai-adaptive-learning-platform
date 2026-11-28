'use client';

import React, { useState, useEffect, useRef } from 'react';
import { useAuth } from '../lib/auth-context';
import { useSocket } from '../lib/socket-context';
import { fetchCollabApi } from '../lib/api';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  MessageSquare,
  X,
  Send,
  Users,
  Maximize2,
  ExternalLink,
  ChevronLeft,
  Circle,
  Paperclip,
  Search,
  User,
} from 'lucide-react';

export default function FloatingChatBubble() {
  const pathname = usePathname();
  const { user } = useAuth();
  const { socket, isConnected, sendMessage, sendTyping } = useSocket();

  const [isOpen, setIsOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<'direct' | 'workspaces'>('direct');
  const [conversations, setConversations] = useState<any[]>([]);
  const [workspaces, setWorkspaces] = useState<any[]>([]);
  const [activeChat, setActiveChat] = useState<any | null>(null);
  const [messages, setMessages] = useState<any[]>([]);
  const [inputText, setInputText] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const [typingUser, setTypingUser] = useState<string | null>(null);
  const [unreadCount, setUnreadCount] = useState(0);
  // Panel AI Tutor chiếm cạnh phải trang học: ẩn bong bóng để không che ô nhập câu hỏi.
  const [aiTutorOpen, setAiTutorOpen] = useState(false);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const typingTimeoutRef = useRef<any>(null);

  // Chỉ tải hội thoại/nhóm khi mở khung chat: hai API này nặng (collab) và trước đây bị gọi trên mọi trang.
  // Số tin chưa đọc vẫn cập nhật qua socket nên không cần danh sách khi khung đang đóng.
  useEffect(() => {
    if (!user || !isOpen) return;
    loadConversations();
    loadWorkspaces();
  }, [user, isOpen]);

  const loadConversations = async () => {
    try {
      const res = await fetchCollabApi('/api/conversations');
      if (res.success) {
        setConversations(res.data);
      }
    } catch (err) {
      // Graceful fallback
    }
  };

  const [searchQuery, setSearchQuery] = useState('');
  const [liveUsers, setLiveUsers] = useState<any[]>([]);
  const [isSearchingUsers, setIsSearchingUsers] = useState(false);

  // Search users live when user types in search input
  useEffect(() => {
    if (!searchQuery.trim()) {
      setLiveUsers([]);
      return;
    }
    const timer = setTimeout(async () => {
      setIsSearchingUsers(true);
      try {
        const res = await fetchCollabApi(`/api/conversations/users/search?q=${encodeURIComponent(searchQuery.trim())}`);
        if (res.success && res.data) {
          setLiveUsers(res.data);
        }
      } catch (err) {
        setLiveUsers([]);
      } finally {
        setIsSearchingUsers(false);
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const startChatWithUser = async (targetUser: any) => {
    try {
      const res = await fetchCollabApi('/api/conversations', {
        method: 'POST',
        body: JSON.stringify({ targetUserId: targetUser.id }),
      });
      if (res.success) {
        setSearchQuery('');
        setLiveUsers([]);
        await loadConversations();
        openChat(
          {
            id: res.data.id,
            type: 'DIRECT',
            title: targetUser.full_name,
            avatar_url: targetUser.avatar_url,
            otherUser: targetUser,
          },
          'direct'
        );
      }
    } catch (err) {
      console.error(err);
    }
  };

  const loadWorkspaces = async () => {
    try {
      const res = await fetchCollabApi('/api/workspaces');
      if (res.success) {
        setWorkspaces(res.data);
      }
    } catch (err) {
      // Graceful fallback
    }
  };

  // Listen to incoming messages in real-time
  useEffect(() => {
    if (!socket) return;

    const handleNewMessage = (msg: any) => {
      if (activeChat && (msg.conversation_id === activeChat.id || msg.workspace_id === activeChat.id)) {
        setMessages((prev) => [...prev, msg]);
      } else {
        setUnreadCount((c) => c + 1);
      }
    };

    const handleTyping = (data: any) => {
      if (activeChat && (data.conversationId === activeChat.id || data.workspaceId === activeChat.id)) {
        if (data.isTyping && data.userId !== user?.id) {
          setTypingUser(data.userName);
        } else {
          setTypingUser(null);
        }
      }
    };

    socket.on('new_message', handleNewMessage);
    socket.on('user_typing_status', handleTyping);

    return () => {
      socket.off('new_message', handleNewMessage);
      socket.off('user_typing_status', handleTyping);
    };
  }, [socket, activeChat, user]);

  // Scroll to bottom on new message
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  // Open specific chat
  const openChat = async (item: any, type: 'direct' | 'workspace') => {
    setActiveChat({ ...item, chatType: type });
    setMessages([]);
    try {
      if (type === 'direct') {
        socket?.emit('join_conversation', { conversationId: item.id });
        const res = await fetchCollabApi(`/api/conversations/${item.id}/messages`);
        if (res.success) setMessages(res.data);
      } else {
        socket?.emit('join_workspace', { workspaceId: item.id });
        const defaultChannel = item.channels?.[0]?.id;
        if (defaultChannel) {
          const res = await fetchCollabApi(`/api/workspaces/${item.id}/channels/${defaultChannel}/messages`);
          if (res.success) setMessages(res.data);
        }
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputText.trim() || !activeChat) return;

    const text = inputText.trim();
    setInputText('');
    sendTyping({
      conversationId: activeChat.chatType === 'direct' ? activeChat.id : undefined,
      workspaceId: activeChat.chatType === 'workspace' ? activeChat.id : undefined,
      isTyping: false,
    });

    try {
      await sendMessage({
        conversationId: activeChat.chatType === 'direct' ? activeChat.id : undefined,
        workspaceId: activeChat.chatType === 'workspace' ? activeChat.id : undefined,
        channelId: activeChat.chatType === 'workspace' ? activeChat.channels?.[0]?.id : undefined,
        message: text,
      });
    } catch (err) {
      console.error(err);
    }
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setInputText(e.target.value);
    if (!isTyping && activeChat) {
      setIsTyping(true);
      sendTyping({
        conversationId: activeChat.chatType === 'direct' ? activeChat.id : undefined,
        workspaceId: activeChat.chatType === 'workspace' ? activeChat.id : undefined,
        isTyping: true,
      });
    }

    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    typingTimeoutRef.current = setTimeout(() => {
      setIsTyping(false);
      if (activeChat) {
        sendTyping({
          conversationId: activeChat.chatType === 'direct' ? activeChat.id : undefined,
          workspaceId: activeChat.chatType === 'workspace' ? activeChat.id : undefined,
          isTyping: false,
        });
      }
    }, 1500);
  };

  // Hide the floating bubble on /messages (dedicated chat page) and on a specific
  // workspace's detail page (/workspaces/:id) — that page already has its own full
  // chat/collaboration UI, so the bubble would just overlap it. The workspace list
  // page (/workspaces) has no chat of its own, so the bubble stays there.
  // Checked after all hooks have run, so hook call order stays stable across route
  // changes while this component remains mounted in the root layout.
  useEffect(() => {
    const onTutor = (event: Event) => setAiTutorOpen(Boolean((event as CustomEvent<boolean>).detail));
    window.addEventListener('lms:ai-tutor-open', onTutor);
    return () => window.removeEventListener('lms:ai-tutor-open', onTutor);
  }, []);

  const isOnMessagesPage = pathname?.startsWith('/messages');
  const isOnWorkspaceDetailPage = /^\/workspaces\/[^/]+/.test(pathname || '');
  if (!user || isOnMessagesPage || isOnWorkspaceDetailPage) return null;

  // Panel AI chiếm cạnh phải (420px từ màn ≥ 1024px): bong bóng dịch sang trái cạnh panel thay vì biến mất,
  // để vẫn mở được tin nhắn. Màn hẹp: panel AI phủ toàn màn nên tạm ẩn bong bóng.
  return (
    <div className={`fixed bottom-6 z-40 flex-col items-end transition-[right] duration-200 ${aiTutorOpen ? 'hidden lg:flex lg:right-[444px]' : 'flex right-6'}`}>
      {/* Mini Messenger Popover */}
      {isOpen && (
        <div className="mb-4 w-96 max-w-[calc(100vw-2rem)] h-[520px] bg-white rounded-2xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden animate-fade-up duration-200">
          {/* Header */}
          <div className="bg-gradient-to-r from-indigo-600 via-indigo-700 to-purple-700 text-white p-3.5 flex items-center justify-between shadow-sm">
            <div className="flex items-center gap-2">
              {activeChat ? (
                <button
                  onClick={() => setActiveChat(null)}
                  className="p-1 hover:bg-white/10 rounded-full transition"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
              ) : (
                <div className="w-8 h-8 rounded-full bg-white/15 flex items-center justify-center">
                  <MessageSquare className="w-4 h-4" />
                </div>
              )}
              <div>
                <h3 className="font-semibold text-sm leading-tight truncate max-w-[180px]">
                  {activeChat ? activeChat.title || activeChat.name : 'Trao đổi & cộng tác'}
                </h3>
                <div className="flex items-center gap-1.5 text-xs text-indigo-100">
                  <Circle className={`w-2 h-2 fill-current ${isConnected ? 'text-emerald-400' : 'text-amber-400'}`} />
                  <span>{isConnected ? 'Trực tuyến' : 'Đang kết nối...'}</span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1">
              <Link
                href="/messages"
                className="p-1.5 hover:bg-white/10 rounded-lg transition text-indigo-100 hover:text-white"
                title="Mở toàn màn hình"
              >
                <Maximize2 className="w-4 h-4" />
              </Link>
              <button
                onClick={() => setIsOpen(false)}
                className="p-1.5 hover:bg-white/10 rounded-lg transition text-indigo-100 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Body */}
          {activeChat ? (
            // Chat conversation view
            <div className="flex-1 flex flex-col bg-slate-50 overflow-hidden">
              {/* Messages list */}
              <div className="flex-1 p-3 overflow-y-auto space-y-2.5 text-xs">
                {messages.length === 0 ? (
                  <div className="h-full flex flex-col items-center justify-center text-slate-500 text-center p-4">
                    <MessageSquare className="w-8 h-8 stroke-1 text-slate-300 mb-1" />
                    <p className="text-xs">Chưa có tin nhắn nào.</p>
                    <p className="text-xs text-slate-500">Hãy gửi lời chào để bắt đầu cuộc trò chuyện!</p>
                  </div>
                ) : (
                  messages.map((m) => {
                    const isMe = m.user_id === user.id;
                    return (
                      <div key={m.id} className={`flex gap-2 ${isMe ? 'justify-end' : 'justify-start'}`}>
                        {!isMe && (
                          <div className="w-6 h-6 rounded-full bg-indigo-100 text-indigo-700 flex items-center justify-center text-xs font-bold flex-shrink-0">
                            {m.user?.avatar_url ? (
                              <img src={m.user.avatar_url} alt="" className="w-full h-full rounded-full object-cover" />
                            ) : (
                              m.user?.full_name?.charAt(0) || 'U'
                            )}
                          </div>
                        )}
                        <div className={`max-w-[75%] rounded-2xl px-3 py-2 ${isMe ? 'bg-indigo-600 text-white' : 'bg-white text-slate-800 border border-slate-200'}`}>
                          {!isMe && (
                            <p className="text-xs font-semibold text-indigo-600 mb-0.5">{m.user?.full_name}</p>
                          )}
                          <p className="whitespace-pre-wrap break-words">{m.message}</p>
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={messagesEndRef} />
              </div>

              {/* Typing indicator */}
              {typingUser && (
                <div className="px-3 py-1 text-xs text-slate-500 italic bg-white border-t border-slate-100 flex items-center gap-1.5">
                  <span className="inline-block w-1.5 h-1.5 rounded-full bg-indigo-500 animate-pulse" />
                  {typingUser} đang soạn tin...
                </div>
              )}

              {/* Input bar */}
              <form onSubmit={handleSend} className="p-2 bg-white border-t border-slate-200 flex items-center gap-1.5">
                <input
                  type="text"
                  value={inputText}
                  onChange={handleInputChange}
                  placeholder="Nhập tin nhắn..."
                  className="flex-1 px-3 py-2 text-xs bg-slate-100 border border-slate-200 rounded-full focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
                <button
                  type="submit"
                  disabled={!inputText.trim()}
                  className="w-8 h-8 rounded-full bg-indigo-600 text-white flex items-center justify-center hover:bg-indigo-700 disabled:opacity-40 transition flex-shrink-0"
                >
                  <Send className="w-3.5 h-3.5" />
                </button>
              </form>
            </div>
          ) : (
            // Tabs view: Direct vs Workspaces
            <div className="flex-1 flex flex-col overflow-hidden">
              {/* Tab Selector */}
              <div className="grid grid-cols-2 border-b border-slate-200 bg-slate-50/50 p-1 text-xs">
                <button
                  onClick={() => setActiveTab('direct')}
                  className={`py-1.5 font-medium rounded-lg transition flex items-center justify-center gap-1.5 ${
                    activeTab === 'direct' ? 'bg-white text-indigo-700 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  <span>Tin nhắn</span>
                </button>
                <button
                  onClick={() => setActiveTab('workspaces')}
                  className={`py-1.5 font-medium rounded-lg transition flex items-center justify-center gap-1.5 ${
                    activeTab === 'workspaces' ? 'bg-white text-indigo-700 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Users className="w-3.5 h-3.5" />
                  <span>Không gian học tập</span>
                </button>
              </div>

              {/* Direct Tab Search Bar */}
              {activeTab === 'direct' && (
                <div className="p-2 border-b border-slate-100 bg-slate-50/60">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-2" />
                    <input
                      type="text"
                      placeholder="Tìm người hoặc cuộc trò chuyện..."
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="w-full pl-8 pr-7 py-1.5 bg-white border border-slate-200 rounded-lg text-xs focus:ring-1 focus:ring-indigo-500 focus:outline-none"
                    />
                    {searchQuery && (
                      <button
                        onClick={() => setSearchQuery('')}
                        className="absolute right-2 top-2 text-slate-500 hover:text-slate-600"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </div>

                  {/* Live Users Search Result dropdown */}
                  {searchQuery.trim() && (
                    <div className="mt-1.5 max-h-48 overflow-y-auto bg-white rounded-lg border border-indigo-100 shadow-sm p-1.5 space-y-1">
                      <div className="flex items-center justify-between px-1 py-0.5 text-xs font-bold text-indigo-700">
                        <span className="flex items-center gap-1">
                          <User className="w-3 h-3" />
                          <span>Mọi người ({liveUsers.length})</span>
                        </span>
                        {isSearchingUsers && <span className="animate-pulse">Đang tìm...</span>}
                      </div>

                      {liveUsers.length === 0 && !isSearchingUsers ? (
                        <p className="text-xs text-slate-500 italic px-1 py-0.5">Không tìm thấy người dùng phù hợp</p>
                      ) : (
                        liveUsers.map((u) => (
                          <button
                            key={u.id}
                            onClick={() => startChatWithUser(u)}
                            className="w-full p-1.5 hover:bg-indigo-50 rounded-md flex items-center gap-2 text-left transition"
                          >
                            <div className="w-6 h-6 rounded-full bg-indigo-100 text-indigo-700 flex items-center justify-center font-bold text-xs flex-shrink-0">
                              {u.avatar_url ? (
                                <img src={u.avatar_url} alt="" className="w-full h-full rounded-full object-cover" />
                              ) : (
                                u.full_name?.charAt(0) || 'U'
                              )}
                            </div>
                            <div className="flex-1 min-w-0">
                              <p className="text-xs font-semibold text-slate-800 truncate">{u.full_name}</p>
                              <span className="text-xs px-1 py-0.5 rounded bg-indigo-100/70 text-indigo-700">
                                {u.role === 'INSTRUCTOR' ? 'Giảng viên' : u.student_code ? `MSSV: ${u.student_code}` : 'Sinh viên'}
                              </span>
                            </div>
                          </button>
                        ))
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Content */}
              <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
                {activeTab === 'direct' ? (
                  conversations.filter((c) => !searchQuery.trim() || c.title?.toLowerCase().includes(searchQuery.toLowerCase())).length === 0 && !searchQuery.trim() ? (
                    <div className="p-6 text-center text-slate-500">
                      <p className="text-xs">Chưa có cuộc trò chuyện nào.</p>
                      <Link href="/messages" className="mt-2 inline-block text-xs font-semibold text-indigo-600 hover:underline">
                        Bắt đầu cuộc trò chuyện mới →
                      </Link>
                    </div>
                  ) : (
                    conversations
                      .filter((c) => !searchQuery.trim() || c.title?.toLowerCase().includes(searchQuery.toLowerCase()))
                      .map((conv) => (
                      <button
                        key={conv.id}
                        onClick={() => openChat(conv, 'direct')}
                        className="w-full p-3 flex items-center gap-3 hover:bg-slate-50 transition text-left"
                      >
                        <div className="relative w-10 h-10 flex-shrink-0">
                          <div className="w-10 h-10 rounded-full bg-gradient-to-tr from-indigo-500 to-purple-500 text-white flex items-center justify-center font-bold text-xs overflow-hidden">
                            {conv.avatar_url ? (
                              <img src={conv.avatar_url} alt="" className="w-full h-full object-cover" />
                            ) : conv.type === 'GROUP' ? (
                              <Users className="w-4 h-4" />
                            ) : (
                              conv.title?.charAt(0) || 'U'
                            )}
                          </div>
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between">
                            <h4 className="font-semibold text-xs text-slate-800 truncate">{conv.title}</h4>
                            {conv.lastMessage && (
                              <span className="text-xs text-slate-500">
                                {new Date(conv.lastMessage.sent_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-slate-500 truncate mt-0.5">
                            {conv.lastMessage?.message || 'Bấm để mở cuộc trò chuyện'}
                          </p>
                        </div>
                      </button>
                    ))
                  )
                ) : workspaces.length === 0 ? (
                  <div className="p-6 text-center text-slate-500">
                    <p className="text-xs">Bạn chưa tham gia nhóm học tập nào.</p>
                    <Link href="/workspaces" className="mt-2 inline-block text-xs font-semibold text-indigo-600 hover:underline">
                      Xem danh sách Không gian học tập →
                    </Link>
                  </div>
                ) : (
                  workspaces.map((ws) => (
                    <div key={ws.id} className="p-3 hover:bg-slate-50 transition flex items-center justify-between gap-2">
                      <button
                        onClick={() => openChat(ws, 'workspace')}
                        className="flex items-center gap-3 flex-1 min-w-0 text-left"
                      >
                        <div className="w-10 h-10 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-700 flex items-center justify-center font-bold text-xs flex-shrink-0">
                          <Users className="w-5 h-5" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <h4 className="font-semibold text-xs text-slate-800 truncate">{ws.name}</h4>
                          <p className="text-xs text-slate-500 truncate">
                            {ws.course?.title || `${ws._count?.members || 1} thành viên`}
                          </p>
                        </div>
                      </button>

                      <Link
                        href={`/workspaces/${ws.id}`}
                        className="p-1.5 text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg transition"
                        title="Vào không gian làm việc đầy đủ"
                      >
                        <ExternalLink className="w-4 h-4" />
                      </Link>
                    </div>
                  ))
                )}
              </div>

              {/* Bottom Quick Bar */}
              <div className="p-2.5 bg-slate-50 border-t border-slate-200 text-center">
                <Link
                  href="/workspaces"
                  className="text-xs font-semibold text-indigo-600 hover:text-indigo-700 hover:underline"
                >
                  Xem tất cả Không gian cộng tác & đồ án →
                </Link>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Floating Trigger Button */}
      <button
        onClick={() => {
          setIsOpen(!isOpen);
          setUnreadCount(0);
        }}
        className="w-14 h-14 rounded-full bg-gradient-to-r from-indigo-600 via-indigo-700 to-purple-700 text-white flex items-center justify-center shadow-lg hover:shadow-indigo-500/40 hover:-translate-y-0.5 active:scale-95 transition-ui relative group"
        aria-label="Mở khung chat cộng tác"
      >
        <MessageSquare className="w-6 h-6 group-hover:rotate-6 transition-transform" />
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 bg-rose-500 text-white text-xs font-bold rounded-full w-5 h-5 flex items-center justify-center border-2 border-white">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>
    </div>
  );
}
