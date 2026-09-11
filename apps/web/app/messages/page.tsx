'use client';

import React, { useState, useEffect, useRef } from 'react';
import { useAuth } from '../../lib/auth-context';
import { useSocket } from '../../lib/socket-context';
import { fetchCollabApi, fetchApi, uploadFileApi } from '../../lib/api';
import {
  Search,
  Plus,
  Send,
  Paperclip,
  Image as ImageIcon,
  Mic,
  MoreVertical,
  Pin,
  BellOff,
  Trash2,
  Phone,
  Video,
  Info,
  CheckCheck,
  Smile,
  FileText,
  User,
  ArrowLeft,
  X,
} from 'lucide-react';

export default function MessagesPage() {
  const { user } = useAuth();
  const { socket, isConnected, sendMessage, sendTyping } = useSocket();

  const [conversations, setConversations] = useState<any[]>([]);
  const [selectedConv, setSelectedConv] = useState<any | null>(null);
  const [messages, setMessages] = useState<any[]>([]);
  const [inputText, setInputText] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [showRightDrawer, setShowRightDrawer] = useState(false);
  const [typingUser, setTypingUser] = useState<string | null>(null);
  const [showNewChatModal, setShowNewChatModal] = useState(false);
  const [userSearchText, setUserSearchText] = useState('');
  const [userSearchResults, setUserSearchResults] = useState<any[]>([]);
  const [isSearchingUser, setIsSearchingUser] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [uploadingFile, setUploadingFile] = useState(false);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const messagesContainerRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const typingTimeoutRef = useRef<any>(null);

  // Prevent outer window scrolling on messages page to keep navbar and layout stable
  useEffect(() => {
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = originalOverflow;
    };
  }, []);

  // Load conversations
  useEffect(() => {
    if (!user) return;
    loadConversations();
  }, [user]);

  const loadConversations = async () => {
    try {
      const res = await fetchCollabApi('/api/conversations');
      if (res.success) {
        setConversations(res.data);
        if (!selectedConv && res.data.length > 0) {
          selectConversation(res.data[0]);
        }
      }
    } catch (err) {
      console.error(err);
    }
  };

  const selectConversation = async (conv: any) => {
    setSelectedConv(conv);
    setMessages([]);
    socket?.emit('join_conversation', { conversationId: conv.id });
    try {
      const res = await fetchCollabApi(`/api/conversations/${conv.id}/messages`);
      if (res.success) {
        setMessages(res.data);
      }
    } catch (err) {
      console.error(err);
    }
  };

  // Listen to socket messages
  useEffect(() => {
    if (!socket) return;

    const handleNewMessage = (msg: any) => {
      if (selectedConv && msg.conversation_id === selectedConv.id) {
        setMessages((prev) => [...prev, msg]);
      }
      loadConversations();
    };

    const handleTyping = (data: any) => {
      if (selectedConv && data.conversationId === selectedConv.id) {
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
  }, [socket, selectedConv, user]);

  useEffect(() => {
    if (messagesContainerRef.current) {
      messagesContainerRef.current.scrollTop = messagesContainerRef.current.scrollHeight;
    }
  }, [messages]);

  const handleSend = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!inputText.trim() || !selectedConv) return;

    const text = inputText.trim();
    setInputText('');
    sendTyping({ conversationId: selectedConv.id, isTyping: false });

    try {
      await sendMessage({
        conversationId: selectedConv.id,
        message: text,
      });
    } catch (err) {
      console.error(err);
    }
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setInputText(e.target.value);
    if (selectedConv) {
      sendTyping({ conversationId: selectedConv.id, isTyping: true });
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
      typingTimeoutRef.current = setTimeout(() => {
        sendTyping({ conversationId: selectedConv.id, isTyping: false });
      }, 1500);
    }
  };

  // Upload attachment file
  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !selectedConv) return;

    setUploadingFile(true);
    try {
      const uploadRes = await uploadFileApi(file);
      await sendMessage({
        conversationId: selectedConv.id,
        message: file.name,
        type: file.type.startsWith('image/') ? 'IMAGE' : 'FILE',
        fileUrl: uploadRes.secure_url || uploadRes.url,
        fileName: file.name,
        fileSize: file.size,
        mimeType: file.type,
      });
    } catch (err) {
      console.error(err);
      alert('Không thể tải tệp tin lên. Vui lòng thử lại.');
    } finally {
      setUploadingFile(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  // Voice recording
  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mediaRecorder = new MediaRecorder(stream);
      mediaRecorderRef.current = mediaRecorder;
      audioChunksRef.current = [];

      mediaRecorder.ondataavailable = (event) => {
        if (event.data.size > 0) audioChunksRef.current.push(event.data);
      };

      mediaRecorder.onstop = async () => {
        const audioBlob = new Blob(audioChunksRef.current, { type: 'audio/webm' });
        const audioFile = new File([audioBlob], `voice-note-${Date.now()}.webm`, { type: 'audio/webm' });

        setUploadingFile(true);
        try {
          const uploadRes = await uploadFileApi(audioFile);
          await sendMessage({
            conversationId: selectedConv.id,
            message: 'Tin nhắn thoại (Voice Note)',
            type: 'AUDIO',
            fileUrl: uploadRes.secure_url || uploadRes.url,
            fileName: audioFile.name,
            mimeType: 'audio/webm',
          });
        } catch (err) {
          console.error(err);
        } finally {
          setUploadingFile(false);
        }
      };

      mediaRecorder.start();
      setIsRecording(true);
    } catch (err) {
      alert('Không thể truy cập microphone của bạn.');
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && isRecording) {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
      mediaRecorderRef.current.stream.getTracks().forEach((t) => t.stop());
    }
  };

  const [liveUserResults, setLiveUserResults] = useState<any[]>([]);
  const [isSearchingLive, setIsSearchingLive] = useState(false);

  // Live search users when searchQuery changes
  useEffect(() => {
    if (!searchQuery.trim()) {
      setLiveUserResults([]);
      return;
    }

    const timer = setTimeout(async () => {
      setIsSearchingLive(true);
      try {
        const res = await fetchCollabApi(`/api/conversations/users/search?q=${encodeURIComponent(searchQuery.trim())}`);
        if (res.success && res.data) {
          setLiveUserResults(res.data);
        }
      } catch (err) {
        setLiveUserResults([]);
      } finally {
        setIsSearchingLive(false);
      }
    }, 250);

    return () => clearTimeout(timer);
  }, [searchQuery]);

  // Search user to start new chat in modal
  const handleSearchUsers = async (query: string) => {
    setUserSearchText(query);
    setIsSearchingUser(true);
    try {
      const res = await fetchCollabApi(`/api/conversations/users/search?q=${encodeURIComponent(query.trim())}`);
      if (res.success && res.data) {
        setUserSearchResults(res.data);
      } else {
        setUserSearchResults([]);
      }
    } catch (err) {
      setUserSearchResults([]);
    } finally {
      setIsSearchingUser(false);
    }
  };

  // Load initial recommended users when opening new chat modal
  useEffect(() => {
    if (showNewChatModal) {
      handleSearchUsers('');
    }
  }, [showNewChatModal]);

  const startChatWithUser = async (targetUser: any) => {
    try {
      const res = await fetchCollabApi('/api/conversations', {
        method: 'POST',
        body: JSON.stringify({ targetUserId: targetUser.id }),
      });
      if (res.success) {
        setShowNewChatModal(false);
        loadConversations();
        selectConversation({
          id: res.data.id,
          type: 'DIRECT',
          title: targetUser.full_name,
          avatar_url: targetUser.avatar_url,
          otherUser: targetUser,
        });
      }
    } catch (err) {
      console.error(err);
    }
  };

  const filteredConversations = conversations.filter((c) =>
    c.title?.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <div className="flex-1 flex h-[calc(100vh-4rem)] max-h-[calc(100vh-4rem)] overflow-hidden bg-slate-100">
      {/* 1. LEFT SIDEBAR: Conversation list */}
      <div className="w-80 md:w-96 bg-white border-r border-slate-200 flex flex-col flex-shrink-0 overflow-hidden">
        {/* Header */}
        <div className="p-4 border-b border-slate-100 flex items-center justify-between flex-shrink-0">
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold text-slate-800">Đoạn chat</h1>
            <span className={`w-2 h-2 rounded-full ${isConnected ? 'bg-emerald-500' : 'bg-amber-500'}`} />
          </div>
          <button
            onClick={() => setShowNewChatModal(true)}
            className="w-8 h-8 rounded-full bg-indigo-50 text-indigo-600 hover:bg-indigo-100 flex items-center justify-center transition"
            title="Soạn tin nhắn mới"
          >
            <Plus className="w-4 h-4" />
          </button>
        </div>

        {/* Search */}
        <div className="px-4 py-2 border-b border-slate-100 flex-shrink-0">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              placeholder="Tìm kiếm người dùng hoặc cuộc trò chuyện..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-8 py-2 bg-slate-100 border-none rounded-xl text-xs focus:ring-2 focus:ring-indigo-500 focus:bg-white transition"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-600"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Live Search User Results Dropdown/Box when typing */}
        {searchQuery.trim() && (
          <div className="max-h-64 overflow-y-auto bg-indigo-50/40 border-b border-indigo-100 p-2.5">
            <div className="flex items-center justify-between mb-1.5 px-1">
              <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-700 flex items-center gap-1">
                <User className="w-3 h-3" />
                <span>Mọi người ({liveUserResults.length})</span>
              </span>
              {isSearchingLive && (
                <span className="text-[10px] text-slate-400 animate-pulse">Đang tìm...</span>
              )}
            </div>

            {liveUserResults.length === 0 && !isSearchingLive ? (
              <p className="text-[11px] text-slate-500 italic px-2 py-1">
                Không tìm thấy người dùng phù hợp với &quot;{searchQuery}&quot;
              </p>
            ) : (
              <div className="space-y-1">
                {liveUserResults.map((u) => (
                  <button
                    key={u.id}
                    onClick={() => {
                      startChatWithUser(u);
                      setSearchQuery('');
                    }}
                    className="w-full p-2 bg-white hover:bg-indigo-600 hover:text-white rounded-xl border border-indigo-100/80 shadow-xs flex items-center gap-2.5 transition text-left group"
                  >
                    <div className="w-8 h-8 rounded-full bg-gradient-to-tr from-indigo-500 to-purple-600 text-white flex items-center justify-center font-bold text-xs flex-shrink-0">
                      {u.avatar_url ? (
                        <img src={u.avatar_url} alt="" className="w-full h-full rounded-full object-cover" />
                      ) : (
                        u.full_name?.charAt(0) || 'U'
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between">
                        <h4 className="font-bold text-xs text-slate-800 group-hover:text-white truncate">
                          {u.full_name}
                        </h4>
                        <span className="text-[9px] font-bold px-1.5 py-0.2 rounded bg-indigo-100 text-indigo-700 group-hover:bg-white/20 group-hover:text-white">
                          {u.role === 'INSTRUCTOR' ? 'Giảng Viên' : u.role === 'ADMIN' ? 'Admin' : 'Sinh Viên'}
                        </span>
                      </div>
                      <p className="text-[10px] text-slate-400 group-hover:text-indigo-100 truncate">
                        {u.student_code ? `MSSV: ${u.student_code}` : u.instructor_code ? `Mã GV: ${u.instructor_code}` : u.email}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Conversation list */}
        <div className="flex-1 overflow-y-auto divide-y divide-slate-50">
          {filteredConversations.length === 0 ? (
            <div className="p-8 text-center text-slate-400">
              <p className="text-xs">Chưa có cuộc trò chuyện nào.</p>
              <button
                onClick={() => setShowNewChatModal(true)}
                className="mt-3 inline-flex items-center gap-1.5 px-3 py-1.5 bg-indigo-600 text-white rounded-lg text-xs font-semibold hover:bg-indigo-700 transition"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Nhắn tin ngay</span>
              </button>
            </div>
          ) : (
            filteredConversations.map((conv) => {
              const isSelected = selectedConv?.id === conv.id;
              return (
                <button
                  key={conv.id}
                  onClick={() => selectConversation(conv)}
                  className={`w-full p-3.5 flex items-center gap-3 transition text-left ${
                    isSelected ? 'bg-indigo-50/70 border-r-2 border-indigo-600' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="w-12 h-12 rounded-full bg-gradient-to-tr from-indigo-500 to-purple-600 text-white flex items-center justify-center font-bold text-sm flex-shrink-0 relative">
                    {conv.avatar_url ? (
                      <img src={conv.avatar_url} alt="" className="w-full h-full rounded-full object-cover" />
                    ) : (
                      conv.title?.charAt(0) || 'U'
                    )}
                    {conv.is_pinned && (
                      <Pin className="w-3 h-3 text-amber-500 fill-amber-500 absolute -top-1 -right-1" />
                    )}
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between">
                      <h3 className="font-semibold text-xs text-slate-800 truncate">{conv.title}</h3>
                      {conv.lastMessage && (
                        <span className="text-[10px] text-slate-400">
                          {new Date(conv.lastMessage.sent_at).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-500 truncate mt-0.5">
                      {conv.lastMessage?.message || 'Bấm để trò chuyện'}
                    </p>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>

      {/* 2. MIDDLE COLUMN: Active conversation */}
      {selectedConv ? (
        <div className="flex-1 flex flex-col bg-white overflow-hidden">
          {/* Header */}
          <div className="p-3.5 border-b border-slate-200 flex items-center justify-between bg-white shadow-xs flex-shrink-0">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-gradient-to-tr from-indigo-500 to-purple-600 text-white flex items-center justify-center font-bold text-sm flex-shrink-0">
                {selectedConv.avatar_url ? (
                  <img src={selectedConv.avatar_url} alt="" className="w-full h-full rounded-full object-cover" />
                ) : (
                  selectedConv.title?.charAt(0) || 'U'
                )}
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="font-bold text-sm text-slate-900">{selectedConv.title}</h2>
                  {selectedConv.otherUser?.role && (
                    <span className="px-1.5 py-0.5 text-[10px] font-bold rounded bg-indigo-100 text-indigo-700">
                      {selectedConv.otherUser.role === 'INSTRUCTOR' ? 'Giảng Viên' : 'Sinh Viên'}
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-slate-400">
                  {isConnected ? 'Đang hoạt động' : 'Ngoại tuyến'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1 text-slate-500">
              <button
                onClick={() => setShowRightDrawer(!showRightDrawer)}
                className="p-2 hover:bg-slate-100 rounded-full transition"
                title="Thông tin cuộc trò chuyện"
              >
                <Info className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Messages Feed */}
          <div ref={messagesContainerRef} className="flex-1 p-4 overflow-y-auto space-y-3 bg-slate-50/50">
            {messages.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-slate-400">
                <div className="w-12 h-12 rounded-full bg-indigo-50 text-indigo-600 flex items-center justify-center mb-2">
                  <CheckCheck className="w-6 h-6" />
                </div>
                <p className="text-sm font-semibold text-slate-700">Chưa có tin nhắn nào</p>
                <p className="text-xs text-slate-400">Gửi lời chào để bắt đầu kết nối với bạn bè!</p>
              </div>
            ) : (
              messages.map((m) => {
                const isMe = m.user_id === user?.id;
                return (
                  <div key={m.id} className={`flex gap-2.5 ${isMe ? 'justify-end' : 'justify-start'}`}>
                    {!isMe && (
                      <div className="w-8 h-8 rounded-full bg-indigo-100 text-indigo-700 flex items-center justify-center text-xs font-bold flex-shrink-0">
                        {m.user?.avatar_url ? (
                          <img src={m.user.avatar_url} alt="" className="w-full h-full rounded-full object-cover" />
                        ) : (
                          m.user?.full_name?.charAt(0) || 'U'
                        )}
                      </div>
                    )}
                    <div className={`max-w-[70%] flex flex-col ${isMe ? 'items-end' : 'items-start'}`}>
                      {!isMe && (
                        <span className="text-[11px] font-semibold text-slate-600 mb-1 ml-1">
                          {m.user?.full_name}
                        </span>
                      )}

                      <div
                        className={`rounded-2xl px-4 py-2.5 shadow-sm text-xs leading-relaxed break-words ${
                          isMe
                            ? 'bg-gradient-to-r from-indigo-600 to-indigo-700 text-white rounded-tr-none'
                            : 'bg-white text-slate-800 border border-slate-200 rounded-tl-none'
                        }`}
                      >
                        {m.type === 'IMAGE' && m.file_url ? (
                          <div className="mb-1 rounded-lg overflow-hidden max-w-sm">
                            <img src={m.file_url} alt="Attachment" className="w-full object-cover rounded-lg" />
                          </div>
                        ) : m.type === 'AUDIO' && m.file_url ? (
                          <div className="py-1">
                            <audio controls src={m.file_url} className="h-8 max-w-[240px]" />
                          </div>
                        ) : m.type === 'FILE' && m.file_url ? (
                          <a
                            href={m.file_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex items-center gap-2 p-2 bg-black/10 rounded-lg hover:underline"
                          >
                            <FileText className="w-5 h-5" />
                            <div className="text-left">
                              <p className="font-semibold text-xs truncate max-w-[200px]">{m.file_name || 'Tệp đính kèm'}</p>
                              {m.file_size && <p className="text-[10px] opacity-75">{(m.file_size / 1024).toFixed(1)} KB</p>}
                            </div>
                          </a>
                        ) : (
                          <p className="whitespace-pre-wrap">{m.message}</p>
                        )}
                      </div>

                      <span className="text-[10px] text-slate-400 mt-1 px-1">
                        {new Date(m.sent_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </span>
                    </div>
                  </div>
                );
              })
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* Typing Indicator */}
          {typingUser && (
            <div className="px-4 py-1.5 text-xs text-slate-500 italic bg-white border-t border-slate-100 flex items-center gap-2 flex-shrink-0">
              <span className="w-2 h-2 rounded-full bg-indigo-600 animate-pulse" />
              <span>{typingUser} đang soạn tin nhắn...</span>
            </div>
          )}

          {/* Input Bar */}
          <div className="p-3 bg-white border-t border-slate-200 flex-shrink-0">
            <form onSubmit={handleSend} className="flex items-center gap-2">
              <input
                type="file"
                ref={fileInputRef}
                onChange={handleFileUpload}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={uploadingFile}
                className="p-2 text-slate-400 hover:text-indigo-600 hover:bg-slate-100 rounded-full transition"
                title="Đính kèm tệp / hình ảnh"
              >
                <Paperclip className="w-5 h-5" />
              </button>

              <button
                type="button"
                onMouseDown={startRecording}
                onMouseUp={stopRecording}
                onTouchStart={startRecording}
                onTouchEnd={stopRecording}
                className={`p-2 rounded-full transition ${
                  isRecording ? 'bg-rose-500 text-white animate-pulse' : 'text-slate-400 hover:text-indigo-600 hover:bg-slate-100'
                }`}
                title="Nhấn và giữ để ghi âm voice note"
              >
                <Mic className="w-5 h-5" />
              </button>

              <input
                type="text"
                placeholder={isRecording ? 'Đang ghi âm giọng nói...' : 'Nhập tin nhắn... (Nhấn Enter để gửi)'}
                value={inputText}
                onChange={handleInputChange}
                disabled={isRecording}
                className="flex-1 px-4 py-2.5 bg-slate-100 border-none rounded-full text-xs focus:ring-2 focus:ring-indigo-500 focus:bg-white transition"
              />

              <button
                type="submit"
                disabled={!inputText.trim()}
                className="w-10 h-10 rounded-full bg-indigo-600 text-white flex items-center justify-center hover:bg-indigo-700 disabled:opacity-40 transition shadow-sm"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </div>
        </div>
      ) : (
        <div className="flex-1 flex flex-col items-center justify-center bg-slate-50 text-slate-400 p-8 text-center">
          <div className="w-16 h-16 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center mb-4">
            <CheckCheck className="w-8 h-8" />
          </div>
          <h2 className="text-base font-bold text-slate-700 mb-1">Chào mừng bạn đến với Tin Nhắn</h2>
          <p className="text-xs text-slate-500 max-w-sm">
            Chọn một cuộc trò chuyện ở cột bên trái hoặc bấm dấu (+) để bắt đầu trò chuyện với bạn cùng lớp và giảng viên.
          </p>
        </div>
      )}

      {/* 3. RIGHT DRAWER: Details */}
      {showRightDrawer && selectedConv && (
        <div className="w-80 bg-white border-l border-slate-200 p-5 flex flex-col overflow-y-auto animate-in slide-in-from-right-10 duration-200">
          <div className="text-center pb-5 border-b border-slate-100">
            <div className="w-20 h-20 mx-auto rounded-full bg-gradient-to-tr from-indigo-500 to-purple-600 text-white flex items-center justify-center font-bold text-2xl shadow-md mb-3">
              {selectedConv.avatar_url ? (
                <img src={selectedConv.avatar_url} alt="" className="w-full h-full rounded-full object-cover" />
              ) : (
                selectedConv.title?.charAt(0) || 'U'
              )}
            </div>
            <h3 className="font-bold text-sm text-slate-800">{selectedConv.title}</h3>
            {selectedConv.otherUser?.email && (
              <p className="text-xs text-slate-400 mt-0.5">{selectedConv.otherUser.email}</p>
            )}
            {selectedConv.otherUser?.student_code && (
              <p className="text-xs font-mono text-indigo-600 mt-1">
                MSSV: {selectedConv.otherUser.student_code}
              </p>
            )}
          </div>

          <div className="py-4 space-y-2 text-xs">
            <h4 className="font-bold text-slate-700 uppercase tracking-wider text-[10px]">Tùy chọn</h4>
            <button className="w-full flex items-center gap-3 p-2.5 rounded-lg hover:bg-slate-50 text-slate-700 transition">
              <Pin className="w-4 h-4 text-slate-400" />
              <span>Ghim cuộc trò chuyện</span>
            </button>
            <button className="w-full flex items-center gap-3 p-2.5 rounded-lg hover:bg-slate-50 text-slate-700 transition">
              <BellOff className="w-4 h-4 text-slate-400" />
              <span>Tắt thông báo</span>
            </button>
            <button className="w-full flex items-center gap-3 p-2.5 rounded-lg hover:bg-rose-50 text-rose-600 transition">
              <Trash2 className="w-4 h-4 text-rose-500" />
              <span>Xóa lịch sử chat</span>
            </button>
          </div>
        </div>
      )}

      {/* NEW CHAT MODAL */}
      {showNewChatModal && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-5 shadow-2xl border border-slate-200">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="font-bold text-sm text-slate-800">Soạn tin nhắn mới</h3>
              <button onClick={() => setShowNewChatModal(false)} className="p-1 text-slate-400 hover:text-slate-600 rounded-lg">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="mt-4">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Tìm kiếm theo Tên, Email hoặc Mã số sinh viên
              </label>
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  placeholder="Nhập tên, email hoặc MSSV..."
                  value={userSearchText}
                  onChange={(e) => handleSearchUsers(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 text-xs bg-slate-100 rounded-xl border-none focus:ring-2 focus:ring-indigo-500 focus:bg-white transition"
                />
              </div>

              {/* Live search results inside modal */}
              <div className="mt-3 max-h-64 overflow-y-auto space-y-1.5 divide-y divide-slate-100">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1 px-1">
                  {userSearchText ? 'Kết quả tìm kiếm' : 'Người dùng đề xuất'}
                </p>
                {isSearchingUser ? (
                  <div className="py-6 text-center text-xs text-slate-400">Đang tìm kiếm...</div>
                ) : userSearchResults.length === 0 ? (
                  <div className="py-6 text-center text-xs text-slate-400">
                    {userSearchText ? 'Không tìm thấy người dùng phù hợp.' : 'Chưa có người dùng nào.'}
                  </div>
                ) : (
                  userSearchResults.map((u) => (
                    <button
                      key={u.id}
                      onClick={() => startChatWithUser(u)}
                      className="w-full p-2.5 hover:bg-indigo-50/80 rounded-xl flex items-center gap-3 transition text-left group"
                    >
                      <div className="w-10 h-10 rounded-full bg-gradient-to-tr from-indigo-500 to-purple-600 text-white flex items-center justify-center font-bold text-xs flex-shrink-0">
                        {u.avatar_url ? (
                          <img src={u.avatar_url} alt="" className="w-full h-full rounded-full object-cover" />
                        ) : (
                          u.full_name?.charAt(0) || 'U'
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between">
                          <h4 className="font-bold text-xs text-slate-800 group-hover:text-indigo-700 truncate">
                            {u.full_name}
                          </h4>
                          <span className="text-[10px] font-bold px-1.5 py-0.2 rounded bg-indigo-100 text-indigo-700">
                            {u.role === 'INSTRUCTOR' ? 'Giảng Viên' : u.role === 'ADMIN' ? 'Admin' : 'Sinh Viên'}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500 truncate mt-0.5">
                          {u.student_code ? `MSSV: ${u.student_code}` : u.instructor_code ? `Mã GV: ${u.instructor_code}` : u.email}
                        </p>
                      </div>
                    </button>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
