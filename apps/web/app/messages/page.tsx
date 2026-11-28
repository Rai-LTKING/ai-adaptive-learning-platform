'use client';

import AuthGate from '../../components/AuthGate';
import React, { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useAuth } from '../../lib/auth-context';
import { useSocket } from '../../lib/socket-context';
import { useModal } from '../../lib/modal-context';
import { fetchCollabApi, uploadFileApi } from '../../lib/api';
import MediaLightbox, { LightboxMedia } from '../../components/MediaLightbox';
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
  Info,
  CheckCheck,
  Smile,
  FileText,
  User,
  X,
  ChevronLeft,
  Users,
  BarChart2,
  ExternalLink,
  CornerUpLeft,
  Copy,
  Check,
  CheckSquare,
  PlusCircle,
  FolderPlus,
  Shield,
  MessageSquare,
  Crown,
  UserMinus,
  LogOut,
  UserCheck,
  UserX,
  Settings,
  Bell,
  Film,
  Link as LinkIcon,
  Forward,
  EyeOff,
  Pencil,
} from 'lucide-react';
import ForwardMessageModal from '../../components/ForwardMessageModal';
import { useEscapeClose } from '../../components/ui/Overlay';

const EMOJI_LIST = ['👍', '❤️', '😂', '😮', '😢', '🔥'];

// Vietnamese names/searches are usually typed without tone marks ("Bui" for "Bùi") — strip
// diacritics on both sides before comparing so search doesn't require exact accents.
const normalizeSearchText = (s: string) =>
  (s || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase();

function MessagesPageContent() {
  const { user } = useAuth();
  const { showConfirm } = useModal();
  const searchParams = useSearchParams();
  const {
    socket,
    isConnected,
    sendMessage,
    sendTyping,
    pinMessage,
    deleteMessage,
    deleteMessageForMe,
    reactMessage,
    castVote,
    joinConversation,
    reconnectCount,
  } = useSocket();

  // Conversation states
  const [conversations, setConversations] = useState<any[]>([]);
  const [selectedConv, setSelectedConv] = useState<any | null>(null);
  const [filterTab, setFilterTab] = useState<'ALL' | 'DIRECT' | 'GROUP'>('ALL');
  const [messages, setMessages] = useState<any[]>([]);
  const [inputText, setInputText] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [showRightDrawer, setShowRightDrawer] = useState(false);
  useEscapeClose(showRightDrawer, () => setShowRightDrawer(false));
  const [typingUser, setTypingUser] = useState<string | null>(null);
  const [typingUserAvatar, setTypingUserAvatar] = useState<string | null>(null);
  const [openQuickMenuId, setOpenQuickMenuId] = useState<string | null>(null);

  // Group management (roles, approval, danger zone)
  const [pendingMembers, setPendingMembers] = useState<any[]>([]);
  const [memberActionBusy, setMemberActionBusy] = useState<string | null>(null);
  const [pinnedMessagesList, setPinnedMessagesList] = useState<any[]>([]);
  const [highlightedMsgId, setHighlightedMsgId] = useState<string | null>(null);

  // Scroll a message into view (from the pinned banner/list) and briefly highlight it so the
  // user can actually find it in a long feed, instead of just landing on the right spot blind.
  const scrollToMessage = (msgId: string) => {
    const el = document.getElementById(`msg-${msgId}`);
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setHighlightedMsgId(msgId);
    setTimeout(() => setHighlightedMsgId((prev) => (prev === msgId ? null : prev)), 2000);
  };

  // In-app lightbox for image/video/file attachments (instead of navigating to the raw URL)
  const [viewerMedia, setViewerMedia] = useState<LightboxMedia | null>(null);

  // Media/Files/Links tab in the info drawer
  const [mediaTab, setMediaTab] = useState<'images' | 'videos' | 'files' | 'links' | null>(null);
  const [mediaItems, setMediaItems] = useState<any[]>([]);
  const [mediaCursor, setMediaCursor] = useState<string | null>(null);
  const [loadingMedia, setLoadingMedia] = useState(false);

  // Search user live
  const [liveUserResults, setLiveUserResults] = useState<any[]>([]);
  const [isSearchingLive, setIsSearchingLive] = useState(false);

  // Audio / File
  const [isRecording, setIsRecording] = useState(false);
  const [uploadingFile, setUploadingFile] = useState(false);
  const messagesContainerRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const conversationsRef = useRef<any[]>([]);
  useEffect(() => {
    conversationsRef.current = conversations;
  }, [conversations]);

  // Short notification beep via the Web Audio API — no external asset needed.
  const playNotificationSound = () => {
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      const ctx = new AudioCtx();
      const oscillator = ctx.createOscillator();
      const gain = ctx.createGain();
      oscillator.type = 'sine';
      oscillator.frequency.value = 880;
      gain.gain.setValueAtTime(0.08, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.25);
      oscillator.connect(gain);
      gain.connect(ctx.destination);
      oscillator.start();
      oscillator.stop(ctx.currentTime + 0.25);
    } catch {
      // Audio not available (e.g. autoplay policy) — silently skip.
    }
  };
  const typingTimeoutRef = useRef<any>(null);

  // Modals & Sub-features
  const [showNewChatModal, setShowNewChatModal] = useState(false);
  useEscapeClose(showNewChatModal, () => setShowNewChatModal(false));
  const [newChatTab, setNewChatTab] = useState<'DIRECT' | 'GROUP'>('DIRECT');
  const [userSearchText, setUserSearchText] = useState('');
  const [userSearchResults, setUserSearchResults] = useState<any[]>([]);
  const [isSearchingUser, setIsSearchingUser] = useState(false);

  // Group creation state
  const [groupTitle, setGroupTitle] = useState('');
  const [selectedGroupMembers, setSelectedGroupMembers] = useState<any[]>([]);
  const [isCreatingGroup, setIsCreatingGroup] = useState(false);

  // Reply message
  const [replyingToMessage, setReplyingToMessage] = useState<any | null>(null);

  // Action Menu dropdown on messages
  const [activeActionMenuMsgId, setActiveActionMenuMsgId] = useState<string | null>(null);
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);

  // Poll creation modal & state
  const [showCreatePollModal, setShowCreatePollModal] = useState(false);
  useEscapeClose(showCreatePollModal, () => setShowCreatePollModal(false));
  const [pollQuestion, setPollQuestion] = useState('');
  const [pollOptions, setPollOptions] = useState<string[]>(['', '']);
  const [pollIsMultiple, setPollIsMultiple] = useState(false);
  const [isSubmittingPoll, setIsSubmittingPoll] = useState(false);

  // Add Member to existing group modal
  const [showAddMemberModal, setShowAddMemberModal] = useState(false);
  useEscapeClose(showAddMemberModal, () => setShowAddMemberModal(false));
  const [addMemberSearchText, setAddMemberSearchText] = useState('');
  const [addMemberResults, setAddMemberResults] = useState<any[]>([]);
  const [selectedMembersToAdd, setSelectedMembersToAdd] = useState<any[]>([]);

  // Prevent outer window scrolling on messages page
  useEffect(() => {
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = originalOverflow;
    };
  }, []);

  // Load conversations — prefer the ?conversation= id (deep link from a notification or the
  // profile page's "Nhắn tin" button) over defaulting to the first one in the list.
  useEffect(() => {
    if (!user) return;
    loadConversations(searchParams.get('conversation') || undefined);
  }, [user]);

  const loadConversations = async (preferredConvId?: string) => {
    try {
      const res = await fetchCollabApi('/api/conversations');
      if (res.success) {
        setConversations(res.data);
        if (!selectedConv && res.data.length > 0) {
          const preferred = preferredConvId ? res.data.find((c: any) => c.id === preferredConvId) : null;
          selectConversation(preferred || res.data[0]);
        }
      }
    } catch (err) {
      console.error(err);
    }
  };

  // Kết nối lại sau khi rớt mạng: tải bù danh sách và tin của cuộc trò chuyện đang mở.
  useEffect(() => {
    if (!reconnectCount) return;
    void loadConversations();
    if (selectedConv) {
      fetchCollabApi(`/api/conversations/${selectedConv.id}/messages`)
        .then((res) => res.success && setMessages(res.data))
        .catch(() => {});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reconnectCount]);

  const selectConversation = async (conv: any) => {
    setSelectedConv(conv);
    setMessages([]);
    setReplyingToMessage(null);
    setActiveActionMenuMsgId(null);
    setPendingMembers([]);
    setPinnedMessagesList([]);
    setMediaTab(null);
    setMediaItems([]);
    socket?.emit('join_conversation', { conversationId: conv.id });
    try {
      const res = await fetchCollabApi(`/api/conversations/${conv.id}/messages`);
      if (res.success) {
        setMessages(res.data);
      }
    } catch (err) {
      console.error(err);
    }
    fetchCollabApi(`/api/conversations/${conv.id}/pinned-messages`)
      .then((res) => res.success && setPinnedMessagesList(res.data || []))
      .catch(() => {});
    if (conv.type === 'GROUP' && isConvManager(conv)) {
      loadPendingConvMembers(conv.id);
    }
  };

  const loadConversationMedia = async (category: 'images' | 'videos' | 'files' | 'links', reset = true) => {
    if (!selectedConv) return;
    setLoadingMedia(true);
    try {
      const cursor = reset ? '' : mediaCursor ? `&before=${encodeURIComponent(mediaCursor)}` : '';
      const res = await fetchCollabApi(`/api/conversations/${selectedConv.id}/media?category=${category}${cursor}`);
      if (res.success) {
        setMediaItems((prev) => (reset ? res.data : [...prev, ...res.data]));
        setMediaCursor(res.nextCursor);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoadingMedia(false);
    }
  };

  const handleOpenMediaTab = (category: 'images' | 'videos' | 'files' | 'links') => {
    setMediaTab(category);
    setMediaItems([]);
    setMediaCursor(null);
    loadConversationMedia(category, true);
  };

  // Socket event listeners
  useEffect(() => {
    if (!socket) return;

    const handleNewMessage = (msg: any) => {
      if (selectedConv && msg.conversation_id === selectedConv.id) {
        setMessages((prev) => {
          if (prev.some((m) => m.id === msg.id)) return prev;
          return [...prev, msg];
        });
      }

      // Notification sound — skip our own messages and muted conversations.
      if (msg.user_id !== user?.id) {
        const conv = conversationsRef.current.find((c) => c.id === msg.conversation_id);
        if (!conv?.is_muted) {
          playNotificationSound();
        }
      }

      // Refresh sidebar to update last message preview
      loadConversations();
    };

    // FIX: Server now sends conversationId in payload (was missing before)
    const handleTyping = (data: {
      userId: string;
      userName: string;
      avatarUrl?: string | null;
      isTyping: boolean;
      conversationId: string | null;
    }) => {
      if (selectedConv && data.conversationId === selectedConv.id) {
        if (data.isTyping && data.userId !== user?.id) {
          setTypingUser(data.userName);
          setTypingUserAvatar(data.avatarUrl || null);
        } else {
          setTypingUser(null);
          setTypingUserAvatar(null);
        }
      }
    };

    // Group membership/role changes and deletion — keep the open conversation + sidebar in sync live.
    const handleMembersAdded = async (data: { conversationId: string }) => {
      const res = await fetchCollabApi('/api/conversations').catch(() => null);
      if (res?.success) {
        setConversations(res.data);
        if (selectedConv && data.conversationId === selectedConv.id) {
          const refreshed = res.data.find((c: any) => c.id === selectedConv.id);
          if (refreshed) setSelectedConv(refreshed);
        }
      }
    };

    const handleMemberRemoved = (data: { conversationId: string; userId: string }) => {
      if (selectedConv && data.conversationId === selectedConv.id) {
        setSelectedConv((prev: any) =>
          prev ? { ...prev, members: (prev.members || []).filter((m: any) => m.user_id !== data.userId) } : prev
        );
      }
      loadConversations();
    };

    const handleMemberRoleChanged = (member: any) => {
      if (!selectedConv) return;
      setSelectedConv((prev: any) =>
        prev
          ? {
              ...prev,
              members: (prev.members || []).map((m: any) =>
                m.user_id === member.user_id ? { ...m, role: member.role } : m
              ),
            }
          : prev
      );
    };

    // A new 1-1 or group conversation was just created with me as a member (someone searched
    // me and sent a first message, or added me to a new group). The server already joined my
    // live sockets to its room server-side, but my sidebar still needs to learn it exists —
    // without this, it only shows up after a manual refresh.
    const handleConversationCreated = () => {
      loadConversations();
    };

    const handleConversationDeleted = (data: { conversationId: string }) => {
      if (selectedConv?.id === data.conversationId) {
        setSelectedConv(null);
      }
      setConversations((prev) => prev.filter((c) => c.id !== data.conversationId));
    };

    // Group title/avatar/approval-required changed (by a manager, possibly in another tab) —
    // sync it live for every other member currently viewing this conversation.
    const handleConversationUpdated = (updated: any) => {
      setConversations((prev) => prev.map((c) => (c.id === updated.id ? { ...c, ...updated } : c)));
      if (selectedConv?.id === updated.id) {
        setSelectedConv((prev: any) => (prev ? { ...prev, ...updated } : prev));
      }
    };

    // Pin/mute/hide are per-user settings — this syncs them live across this user's other
    // open tabs/devices (the tab that made the change already updates itself optimistically).
    const handleConversationSettingUpdated = (data: {
      conversationId: string;
      is_pinned?: boolean;
      is_muted?: boolean;
      is_hidden?: boolean;
    }) => {
      if (data.is_hidden) {
        setConversations((prev) => prev.filter((c) => c.id !== data.conversationId));
        if (selectedConv?.id === data.conversationId) setSelectedConv(null);
        return;
      }
      setConversations((prev) => {
        const next = prev.map((c) => (c.id === data.conversationId ? { ...c, ...data } : c));
        return sortConversations(next);
      });
      if (selectedConv?.id === data.conversationId) {
        setSelectedConv((prev: any) => (prev ? { ...prev, ...data } : prev));
      }
    };

    // FIX: Server now sends { messageId, conversationId } (conversationId was missing)
    const handleMessageDeleted = (data: { messageId: string; conversationId: string | null }) => {
      if (selectedConv && data.conversationId === selectedConv.id) {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === data.messageId
              ? { ...m, is_deleted: true, message: 'Tin nhắn đã bị thu hồi' }
              : m
          )
        );
      }
    };

    // FIX: Server now sends full message + conversationId spread into payload
    const handleMessagePinnedBanner = (data: any) => {
      if (selectedConv && data.conversationId === selectedConv.id) {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === data.id
              ? { ...m, is_pinned: data.is_pinned, pinned_at: data.pinned_at, pinned_by: data.pinned_by }
              : m
          )
        );
        setPinnedMessagesList((prev) => {
          if (data.is_pinned) {
            if (prev.some((p) => p.id === data.id)) return prev.map((p) => (p.id === data.id ? data : p));
            return [data, ...prev];
          }
          return prev.filter((p) => p.id !== data.id);
        });
      }
    };

    // FIX: Server now sends { messageId, reactions, conversationId }
    const handleReactionUpdated = (data: {
      messageId: string;
      reactions: any;
      conversationId: string | null;
    }) => {
      if (selectedConv && data.conversationId === selectedConv.id) {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === data.messageId ? { ...m, reactions: data.reactions } : m
          )
        );
      }
    };

    // FIX: Server now emits { poll } wrapper correctly
    const handlePollUpdated = (data: { poll: any }) => {
      if (!data.poll) return;
      setMessages((prev) =>
        prev.map((m) =>
          m.poll && m.poll.id === data.poll.id ? { ...m, poll: data.poll } : m
        )
      );
    };

    socket.on('new_message', handleNewMessage);
    socket.on('user_typing_status', handleTyping);
    socket.on('message_deleted', handleMessageDeleted);
    socket.on('message_pinned_banner', handleMessagePinnedBanner);
    socket.on('message_reaction_updated', handleReactionUpdated);
    socket.on('poll_results_updated', handlePollUpdated);
    socket.on('conversation_members_added', handleMembersAdded);
    socket.on('conversation_member_removed', handleMemberRemoved);
    socket.on('conversation_member_role_changed', handleMemberRoleChanged);
    socket.on('conversation_deleted', handleConversationDeleted);
    socket.on('conversation_created', handleConversationCreated);
    socket.on('conversation_updated', handleConversationUpdated);
    socket.on('conversation_setting_updated', handleConversationSettingUpdated);

    return () => {
      socket.off('new_message', handleNewMessage);
      socket.off('user_typing_status', handleTyping);
      socket.off('message_deleted', handleMessageDeleted);
      socket.off('message_pinned_banner', handleMessagePinnedBanner);
      socket.off('message_reaction_updated', handleReactionUpdated);
      socket.off('poll_results_updated', handlePollUpdated);
      socket.off('conversation_members_added', handleMembersAdded);
      socket.off('conversation_member_removed', handleMemberRemoved);
      socket.off('conversation_member_role_changed', handleMemberRoleChanged);
      socket.off('conversation_deleted', handleConversationDeleted);
      socket.off('conversation_created', handleConversationCreated);
      socket.off('conversation_updated', handleConversationUpdated);
      socket.off('conversation_setting_updated', handleConversationSettingUpdated);
    };
  }, [socket, selectedConv, user]);

  // Robust scroll to bottom on message updates or conversation switch
  const scrollToBottom = () => {
    if (messagesContainerRef.current) {
      messagesContainerRef.current.scrollTop = messagesContainerRef.current.scrollHeight;
    }
  };

  useEffect(() => {
    scrollToBottom();
    const raf = requestAnimationFrame(scrollToBottom);
    const timer1 = setTimeout(scrollToBottom, 60);
    const timer2 = setTimeout(scrollToBottom, 200);
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(timer1);
      clearTimeout(timer2);
    };
  }, [messages, selectedConv?.id]);

  // Handle Send text message (with optional replyToId)
  const handleSend = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!inputText.trim() || !selectedConv) return;

    const text = inputText.trim();
    const replyId = replyingToMessage?.id || undefined;
    setInputText('');
    setReplyingToMessage(null);
    sendTyping({ conversationId: selectedConv.id, isTyping: false });

    try {
      await sendMessage({
        conversationId: selectedConv.id,
        message: text,
        replyToId: replyId,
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
        replyToId: replyingToMessage?.id,
      });
      setReplyingToMessage(null);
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

  // Live search users for sidebar search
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

  // Load recommended users when opening new chat modal
  useEffect(() => {
    if (showNewChatModal) {
      handleSearchUsers('');
    }
  }, [showNewChatModal]);

  // Start direct chat with single user
  const startChatWithUser = async (targetUser: any) => {
    try {
      const res = await fetchCollabApi('/api/conversations', {
        method: 'POST',
        body: JSON.stringify({ targetUserId: targetUser.id }),
      });
      if (res.success) {
        setShowNewChatModal(false);
        await loadConversations();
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

  // Create Group Chat (with optional Workspace auto-creation)
  const handleCreateGroupChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!groupTitle.trim()) {
      alert('Vui lòng nhập tên nhóm chat.');
      return;
    }
    if (selectedGroupMembers.length === 0) {
      alert('Vui lòng chọn ít nhất 1 thành viên cho nhóm.');
      return;
    }

    setIsCreatingGroup(true);
    try {
      const res = await fetchCollabApi('/api/conversations/group', {
        method: 'POST',
        body: JSON.stringify({
          title: groupTitle.trim(),
          memberIds: selectedGroupMembers.map((m) => m.id),
        }),
      });

      if (res.success) {
        setShowNewChatModal(false);
        setGroupTitle('');
        setSelectedGroupMembers([]);
        await loadConversations();
        selectConversation(res.data);
      } else {
        alert(res.message || 'Không thể tạo nhóm.');
      }
    } catch (err: any) {
      alert(err.message || 'Lỗi khi tạo nhóm.');
    } finally {
      setIsCreatingGroup(false);
    }
  };

  // Message Actions: React Emoji — use socket-context helper
  const handleReactMessage = async (msgId: string, emoji: string) => {
    try {
      reactMessage({ messageId: msgId, emoji, conversationId: selectedConv?.id });
    } catch (err) {
      console.error(err);
    }
  };

  // Message Actions: Pin / Unpin — use socket-context helper
  const handlePinMessage = async (msgId: string) => {
    setActiveActionMenuMsgId(null);
    const msg = messages.find((m) => m.id === msgId);
    pinMessage({
      messageId: msgId,
      isPinned: !msg?.is_pinned,
      conversationId: selectedConv?.id,
    });
  };

  // Message Actions: Delete / Revoke — use socket-context helper
  const handleDeleteMessage = async (msgId: string) => {
    if (!(await showConfirm({ message: 'Bạn có chắc chắn muốn thu hồi tin nhắn này không?', type: 'danger' }))) return;
    setActiveActionMenuMsgId(null);
    deleteMessage({ messageId: msgId, conversationId: selectedConv?.id });
  };

  // Delete for me only — unlike recall above, this never touches other members' view, so it's
  // available on any message (not just my own) and applies instantly since there's no broadcast
  // to wait on.
  const handleDeleteMessageForMe = async (msgId: string) => {
    if (!(await showConfirm({ message: 'Xóa tin nhắn này chỉ ở phía bạn? Người khác vẫn thấy bình thường.', type: 'warning' }))) return;
    setActiveActionMenuMsgId(null);
    deleteMessageForMe({ messageId: msgId });
    setMessages((prev) => prev.filter((m) => m.id !== msgId));
  };

  // Forward message
  const [forwardingMessage, setForwardingMessage] = useState<any | null>(null);
  const handleForwardToConversation = async (targetConversationId: string) => {
    if (!forwardingMessage) return;
    try {
      await sendMessage({
        conversationId: targetConversationId,
        message: forwardingMessage.message,
        type: forwardingMessage.type,
        fileUrl: forwardingMessage.file_url,
        fileName: forwardingMessage.file_name,
        fileSize: forwardingMessage.file_size,
        mimeType: forwardingMessage.mime_type,
      });
    } catch (err) {
      console.error(err);
    }
  };

  // Message Actions: Copy Text
  const handleCopyMessage = (msgId: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedMsgId(msgId);
    setActiveActionMenuMsgId(null);
    setTimeout(() => setCopiedMsgId(null), 2000);
  };

  // Poll: Add / remove option
  const handleAddPollOption = () => {
    if (pollOptions.length < 6) {
      setPollOptions([...pollOptions, '']);
    }
  };

  const handlePollOptionChange = (index: number, value: string) => {
    const updated = [...pollOptions];
    updated[index] = value;
    setPollOptions(updated);
  };

  const handleRemovePollOption = (index: number) => {
    if (pollOptions.length > 2) {
      setPollOptions(pollOptions.filter((_, i) => i !== index));
    }
  };

  // Create Poll Submit
  const handleCreatePollSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pollQuestion.trim()) {
      alert('Vui lòng nhập câu hỏi bình chọn.');
      return;
    }
    const cleanOptions = pollOptions.map((o) => o.trim()).filter((o) => o.length > 0);
    if (cleanOptions.length < 2) {
      alert('Vui lòng nhập ít nhất 2 phương án bình chọn.');
      return;
    }

    setIsSubmittingPoll(true);
    try {
      const res = await fetchCollabApi(`/api/conversations/${selectedConv.id}/polls`, {
        method: 'POST',
        body: JSON.stringify({
          question: pollQuestion.trim(),
          options: cleanOptions,
          is_multiple_choice: pollIsMultiple,
        }),
      });

      if (res.success) {
        setShowCreatePollModal(false);
        setPollQuestion('');
        setPollOptions(['', '']);
        setPollIsMultiple(false);
      } else {
        alert(res.message || 'Không thể tạo cuộc bình chọn.');
      }
    } catch (err: any) {
      alert(err.message || 'Lỗi khi tạo bình chọn.');
    } finally {
      setIsSubmittingPoll(false);
    }
  };

  // Vote on Poll Option — pass optionId (not optionIndex) to match server schema
  const handleVotePoll = async (pollId: string, optionId: string) => {
    castVote({ pollId, optionId, conversationId: selectedConv?.id });
  };

  // Pin Conversation toggle
  // Keep sidebar ordering consistent with the server (pinned first, then most recently active).
  const sortConversations = (list: any[]) =>
    [...list].sort((a, b) => {
      if (!!a.is_pinned !== !!b.is_pinned) return a.is_pinned ? -1 : 1;
      return new Date(b.lastActivityAt || 0).getTime() - new Date(a.lastActivityAt || 0).getTime();
    });

  // Pin/unpin works on any conversation — the open one (drawer) or any list item (quick menu).
  const handleTogglePinConversation = async (conv?: any) => {
    const target = conv || selectedConv;
    if (!target) return;
    try {
      const res = await fetchCollabApi(`/api/conversations/${target.id}/pin`, { method: 'POST' });
      if (res.success) {
        setConversations((prev) =>
          sortConversations(prev.map((c) => (c.id === target.id ? { ...c, is_pinned: res.is_pinned } : c)))
        );
        if (selectedConv?.id === target.id) {
          setSelectedConv((prev: any) => (prev ? { ...prev, is_pinned: res.is_pinned } : prev));
        }
      }
    } catch (err) {
      console.error(err);
    }
  };

  // Mute notifications toggle
  const handleToggleMuteConversation = async (conv?: any) => {
    const target = conv || selectedConv;
    if (!target) return;
    try {
      const res = await fetchCollabApi(`/api/conversations/${target.id}/mute`, { method: 'POST' });
      if (res.success) {
        setConversations((prev) => prev.map((c) => (c.id === target.id ? { ...c, is_muted: res.is_muted } : c)));
        if (selectedConv?.id === target.id) {
          setSelectedConv((prev: any) => (prev ? { ...prev, is_muted: res.is_muted } : prev));
        }
      }
    } catch (err) {
      console.error(err);
    }
  };

  // Hide ("delete") conversation from my list — recoverable by messaging them again
  const handleHideConversation = async (conv?: any) => {
    const target = conv || selectedConv;
    if (!target) return;
    if (!(await showConfirm({ message: 'Xóa cuộc trò chuyện này khỏi danh sách? Bạn vẫn có thể nhắn tin lại để mở lại cuộc trò chuyện.', type: 'warning' }))) return;
    try {
      const res = await fetchCollabApi(`/api/conversations/${target.id}/hide`, { method: 'POST' });
      if (res.success && res.is_hidden) {
        setConversations((prev) => prev.filter((c) => c.id !== target.id));
        if (selectedConv?.id === target.id) setSelectedConv(null);
      }
    } catch (err) {
      console.error(err);
    }
  };

  // Hidden chats drawer
  const [showHiddenChats, setShowHiddenChats] = useState(false);
  useEscapeClose(showHiddenChats, () => setShowHiddenChats(false));
  const [hiddenChats, setHiddenChats] = useState<any[]>([]);
  const [hiddenChatSearch, setHiddenChatSearch] = useState('');
  const loadHiddenChats = async () => {
    try {
      const res = await fetchCollabApi('/api/conversations/hidden/list');
      if (res.success) setHiddenChats(res.data || []);
    } catch (err) {
      console.error(err);
    }
  };
  const handleReopenHiddenChat = async (conv: any) => {
    try {
      const res = await fetchCollabApi(`/api/conversations/${conv.id}/hide`, { method: 'POST' });
      if (res.success) {
        setHiddenChats((prev) => prev.filter((c) => c.id !== conv.id));
        setShowHiddenChats(false);
        await loadConversations();
      }
    } catch (err) {
      console.error(err);
    }
  };

  // Search users to add into existing group
  const handleSearchUsersToAdd = async (query: string) => {
    setAddMemberSearchText(query);
    try {
      const res = await fetchCollabApi(`/api/conversations/users/search?q=${encodeURIComponent(query.trim())}`);
      if (res.success && res.data) {
        const existingIds = selectedConv?.members?.map((m: any) => m.user_id) || [];
        setAddMemberResults(res.data.filter((u: any) => !existingIds.includes(u.id)));
      }
    } catch (err) {
      setAddMemberResults([]);
    }
  };

  // Submit Add Members
  const handleAddMembersSubmit = async () => {
    if (selectedMembersToAdd.length === 0 || !selectedConv) return;
    try {
      const res = await fetchCollabApi(`/api/conversations/${selectedConv.id}/members`, {
        method: 'POST',
        body: JSON.stringify({
          userIds: selectedMembersToAdd.map((m) => m.id),
        }),
      });
      if (res.success) {
        if (res.data) setSelectedConv(res.data);
        setShowAddMemberModal(false);
        setSelectedMembersToAdd([]);
        loadConversations();
        if (res.pendingApproval) {
          alert('Yêu cầu thêm thành viên đang chờ Nhóm trưởng/Nhóm phó duyệt.');
        }
      }
    } catch (err: any) {
      alert(err.message || 'Không thể thêm thành viên.');
    }
  };

  const isConvManager = (conv: any) =>
    conv?.members?.some((m: any) => m.user_id === user?.id && (m.role === 'OWNER' || m.role === 'DEPUTY'));
  const isConvOwner = (conv: any) => conv?.members?.some((m: any) => m.user_id === user?.id && m.role === 'OWNER');

  // A chat synced to a COURSE_GROUP workspace mirrors that workspace's identity — its name
  // should only ever come from the course (edited on the workspace side, not here), so renaming
  // it via chat settings would silently desync the two. Chats linked to a self-created
  // workspace (ASSIGNMENT_TEAM/STUDY_POD) or not linked to any workspace can still be edited.
  const canEditGroupIdentity = (conv: any) =>
    conv?.type === 'GROUP' && isConvManager(conv) && conv?.workspace?.workspace_type !== 'COURSE_GROUP';

  const loadPendingConvMembers = async (convId: string) => {
    try {
      const res = await fetchCollabApi(`/api/conversations/${convId}/members/pending`);
      if (res.success) setPendingMembers(res.data || []);
    } catch (err) {
      // Manager-only panel: non-critical
    }
  };

  const handleApproveConvMember = async (targetUserId: string) => {
    if (!selectedConv) return;
    setMemberActionBusy(targetUserId);
    try {
      const res = await fetchCollabApi(`/api/conversations/${selectedConv.id}/members/${targetUserId}/approve`, { method: 'POST' });
      if (res.success) {
        setPendingMembers((prev) => prev.filter((m) => m.user_id !== targetUserId));
        loadConversations();
      }
    } catch (err: any) {
      alert(err.message || 'Không thể duyệt thành viên.');
    } finally {
      setMemberActionBusy(null);
    }
  };

  const handleRejectConvMember = async (targetUserId: string) => {
    if (!selectedConv) return;
    setMemberActionBusy(targetUserId);
    try {
      const res = await fetchCollabApi(`/api/conversations/${selectedConv.id}/members/${targetUserId}/reject`, { method: 'POST' });
      if (res.success) {
        setPendingMembers((prev) => prev.filter((m) => m.user_id !== targetUserId));
      }
    } catch (err: any) {
      alert(err.message || 'Không thể từ chối thành viên.');
    } finally {
      setMemberActionBusy(null);
    }
  };

  // Group rename (#4) — manager-only, matches the backend's PUT /api/conversations/:id check.
  const [isEditingGroupName, setIsEditingGroupName] = useState(false);
  const [groupNameInput, setGroupNameInput] = useState('');
  const [uploadingGroupAvatar, setUploadingGroupAvatar] = useState(false);
  const groupAvatarInputRef = useRef<HTMLInputElement>(null);

  const handleSaveGroupTitle = async () => {
    if (!selectedConv || !groupNameInput.trim()) return;
    try {
      const res = await fetchCollabApi(`/api/conversations/${selectedConv.id}`, {
        method: 'PUT',
        body: JSON.stringify({ title: groupNameInput.trim() }),
      });
      if (res.success) {
        setSelectedConv((prev: any) => (prev ? { ...prev, title: groupNameInput.trim() } : prev));
        setConversations((prev) => prev.map((c) => (c.id === selectedConv.id ? { ...c, title: groupNameInput.trim() } : c)));
      }
    } catch (err: any) {
      alert(err.message || 'Không thể đổi tên nhóm.');
    } finally {
      setIsEditingGroupName(false);
    }
  };

  const handleGroupAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !selectedConv) return;
    setUploadingGroupAvatar(true);
    try {
      const uploadRes = await uploadFileApi(file);
      const avatarUrl = uploadRes.secure_url || uploadRes.url;
      const res = await fetchCollabApi(`/api/conversations/${selectedConv.id}`, {
        method: 'PUT',
        body: JSON.stringify({ avatar_url: avatarUrl }),
      });
      if (res.success) {
        setSelectedConv((prev: any) => (prev ? { ...prev, avatar_url: avatarUrl } : prev));
        setConversations((prev) => prev.map((c) => (c.id === selectedConv.id ? { ...c, avatar_url: avatarUrl } : c)));
      }
    } catch (err: any) {
      alert(err.message || 'Không thể đổi ảnh đại diện nhóm.');
    } finally {
      setUploadingGroupAvatar(false);
      if (groupAvatarInputRef.current) groupAvatarInputRef.current.value = '';
    }
  };

  const handleToggleConvApprovalRequired = async (checked: boolean) => {
    if (!selectedConv) return;
    try {
      const res = await fetchCollabApi(`/api/conversations/${selectedConv.id}`, {
        method: 'PUT',
        body: JSON.stringify({ isApprovalRequired: checked }),
      });
      if (res.success) {
        setSelectedConv((prev: any) => (prev ? { ...prev, is_approval_required: checked } : prev));
      }
    } catch (err: any) {
      alert(err.message || 'Không thể cập nhật cài đặt nhóm.');
    }
  };

  const handleChangeConvMemberRole = async (targetUserId: string, role: string) => {
    if (!selectedConv) return;
    setMemberActionBusy(targetUserId);
    try {
      const res = await fetchCollabApi(`/api/conversations/${selectedConv.id}/members/${targetUserId}/role`, {
        method: 'PUT',
        body: JSON.stringify({ role }),
      });
      if (res.success) {
        setSelectedConv((prev: any) =>
          prev
            ? { ...prev, members: (prev.members || []).map((m: any) => (m.user_id === targetUserId ? { ...m, role } : m)) }
            : prev
        );
      }
    } catch (err: any) {
      alert(err.message || 'Không thể thay đổi vai trò.');
    } finally {
      setMemberActionBusy(null);
    }
  };

  const handleRemoveConvMember = async (targetUserId: string) => {
    if (!selectedConv) return;
    if (!(await showConfirm({ message: 'Xóa thành viên này khỏi nhóm?', type: 'warning' }))) return;
    setMemberActionBusy(targetUserId);
    try {
      const res = await fetchCollabApi(`/api/conversations/${selectedConv.id}/members/${targetUserId}`, { method: 'DELETE' });
      if (res.success) {
        setSelectedConv((prev: any) =>
          prev ? { ...prev, members: (prev.members || []).filter((m: any) => m.user_id !== targetUserId) } : prev
        );
        loadConversations();
      }
    } catch (err: any) {
      alert(err.message || 'Không thể xóa thành viên.');
    } finally {
      setMemberActionBusy(null);
    }
  };

  const handleLeaveGroup = async (conv?: any) => {
    const target = conv || selectedConv;
    if (!target || !user) return;
    if (!(await showConfirm({ message: 'Bạn có chắc muốn rời khỏi nhóm này?', type: 'warning' }))) return;
    try {
      const res = await fetchCollabApi(`/api/conversations/${target.id}/members/${user.id}`, { method: 'DELETE' });
      if (res.success) {
        if (selectedConv?.id === target.id) setSelectedConv(null);
        setConversations((prev) => prev.filter((c) => c.id !== target.id));
      }
    } catch (err: any) {
      alert(err.message || 'Không thể rời nhóm.');
    }
  };

  const handleDeleteGroup = async (conv?: any) => {
    const target = conv || selectedConv;
    if (!target) return;
    if (!(await showConfirm({ message: 'Xóa vĩnh viễn nhóm chat này? Toàn bộ lịch sử tin nhắn sẽ bị xóa và không thể khôi phục.', type: 'danger' }))) return;
    try {
      const res = await fetchCollabApi(`/api/conversations/${target.id}`, { method: 'DELETE' });
      if (res.success) {
        if (selectedConv?.id === target.id) setSelectedConv(null);
        setConversations((prev) => prev.filter((c) => c.id !== target.id));
      }
    } catch (err: any) {
      alert(err.message || 'Không thể xóa nhóm chat.');
    }
  };

  // Filtering conversations
  const filteredConversations = conversations.filter((c) => {
    const matchesSearch = normalizeSearchText(c.title).includes(normalizeSearchText(searchQuery));
    if (!matchesSearch) return false;
    if (filterTab === 'DIRECT') return c.type === 'DIRECT';
    if (filterTab === 'GROUP') return c.type === 'GROUP';
    return true;
  });

  // Pinned message for top banner — always the most recently pinned (pinned_at desc),
  // fetched from the dedicated endpoint so it's accurate even if older pins scrolled out of view.
  const pinnedMessage = pinnedMessagesList.find((m) => !m.is_deleted) || null;

  return (
    <div className="flex-1 flex h-[calc(100dvh-65px)] max-h-[calc(100dvh-65px)] overflow-hidden bg-slate-100 font-sans">
      {/* 1. LEFT SIDEBAR: Conversation list */}
      <div className={`${selectedConv ? 'hidden md:flex' : 'flex'} w-full md:w-80 lg:w-96 bg-white border-r border-slate-200 flex-col flex-shrink-0 overflow-hidden`}>
        {/* Header */}
        <div className="p-4 border-b border-slate-100 flex items-center justify-between flex-shrink-0">
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold text-slate-800">Đoạn chat</h1>
            <span
              className={`w-2.5 h-2.5 rounded-full ${isConnected ? 'bg-emerald-500 shadow-xs shadow-emerald-500/50' : 'bg-amber-500'}`}
              title={isConnected ? 'Đã kết nối máy chủ realtime' : 'Ngoại tuyến'}
            />
          </div>
          <button
            onClick={() => {
              setShowHiddenChats(true);
              setHiddenChatSearch('');
              loadHiddenChats();
            }}
            className="w-9 h-9 rounded-xl bg-slate-100 text-slate-500 hover:bg-slate-200 flex items-center justify-center transition shadow-xs"
            title="Các đoạn chat đã ẩn"
          >
            <Trash2 className="w-4 h-4" />
          </button>
          <button
            onClick={() => {
              setNewChatTab('DIRECT');
              setShowNewChatModal(true);
            }}
            className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 hover:bg-indigo-600 hover:text-white flex items-center justify-center transition shadow-xs"
            title="Tạo đoạn chat hoặc nhóm mới"
          >
            <Plus className="w-4 h-4" />
          </button>
        </div>

        {/* Filter Tabs */}
        <div className="flex border-b border-slate-100 px-3 pt-2 gap-1 flex-shrink-0 bg-slate-50/50">
          <button
            onClick={() => setFilterTab('ALL')}
            className={`pb-2 px-3 text-xs font-semibold border-b-2 transition ${
              filterTab === 'ALL'
                ? 'border-indigo-600 text-indigo-600'
                : 'border-transparent text-slate-500 hover:text-slate-700'
            }`}
          >
            Tất cả
          </button>
          <button
            onClick={() => setFilterTab('DIRECT')}
            className={`pb-2 px-3 text-xs font-semibold border-b-2 transition ${
              filterTab === 'DIRECT'
                ? 'border-indigo-600 text-indigo-600'
                : 'border-transparent text-slate-500 hover:text-slate-700'
            }`}
          >
            Cá nhân
          </button>
          <button
            onClick={() => setFilterTab('GROUP')}
            className={`pb-2 px-3 text-xs font-semibold border-b-2 transition flex items-center gap-1.5 ${
              filterTab === 'GROUP'
                ? 'border-indigo-600 text-indigo-600'
                : 'border-transparent text-slate-500 hover:text-slate-700'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            <span>Nhóm & Workspace</span>
          </button>
        </div>

        {/* Search */}
        <div className="px-4 py-2 border-b border-slate-100 flex-shrink-0">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-500 absolute left-3 top-2.5" />
            <input
              type="text"
              placeholder="Tìm kiếm bạn bè, nhóm..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-8 py-2 bg-slate-100 border-none rounded-xl text-xs focus:ring-2 focus:ring-indigo-500 focus:bg-white transition"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-2.5 text-slate-500 hover:text-slate-600"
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
              <span className="text-xs font-bold text-indigo-700 flex items-center gap-1">
                <User className="w-3 h-3" />
                <span>Mọi người ({liveUserResults.length})</span>
              </span>
              {isSearchingLive && (
                <span className="text-xs text-slate-500 animate-pulse">Đang tìm...</span>
              )}
            </div>

            {liveUserResults.length === 0 && !isSearchingLive ? (
              <p className="text-xs text-slate-500 italic px-2 py-1">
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
                        <span className="text-xs font-bold px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-700 group-hover:bg-white/20 group-hover:text-white">
                          {u.role === 'INSTRUCTOR' ? 'Giảng Viên' : u.role === 'ADMIN' ? 'Admin' : 'Sinh Viên'}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 group-hover:text-indigo-100 truncate">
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
            <div className="p-8 text-center text-slate-500">
              <p className="text-xs">Không có cuộc trò chuyện nào trong mục này.</p>
              <button
                onClick={() => {
                  setNewChatTab('DIRECT');
                  setShowNewChatModal(true);
                }}
                className="mt-3 inline-flex items-center gap-1.5 px-3 py-1.5 bg-indigo-600 text-white rounded-lg text-xs font-semibold hover:bg-indigo-700 transition shadow-xs"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Bắt đầu trò chuyện</span>
              </button>
            </div>
          ) : (
            filteredConversations.map((conv) => {
              const isSelected = selectedConv?.id === conv.id;
              const isGroup = conv.type === 'GROUP';
              const isSynced = isGroup && !!conv.workspace_id;
              return (
                <div
                  key={conv.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => selectConversation(conv)}
                  onKeyDown={(e) => e.key === 'Enter' && selectConversation(conv)}
                  className={`group relative w-full p-3.5 flex items-center gap-3 transition text-left cursor-pointer ${
                    isSelected ? 'bg-indigo-50/80 border-r-4 border-indigo-600' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="relative flex-shrink-0">
                    <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-indigo-500 to-purple-600 text-white flex items-center justify-center font-bold text-sm shadow-xs overflow-hidden">
                      {conv.avatar_url ? (
                        <img src={conv.avatar_url} alt="" className="w-full h-full object-cover" />
                      ) : isGroup ? (
                        <Users className="w-5 h-5 text-white" />
                      ) : (
                        conv.title?.charAt(0) || 'U'
                      )}
                    </div>
                    {conv.is_pinned && (
                      <span className="w-4 h-4 rounded-full bg-amber-400 text-slate-900 absolute -top-1 -right-1 flex items-center justify-center shadow-xs">
                        <Pin className="w-2.5 h-2.5 fill-current" />
                      </span>
                    )}
                    {isSynced && (
                      <span
                        className="w-4 h-4 rounded-full bg-emerald-500 text-white absolute -bottom-1 -right-1 flex items-center justify-center text-xs font-bold shadow-xs"
                        title="Nhóm chat đồng bộ với Không gian cộng tác"
                      >
                        W
                      </span>
                    )}
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <h3 className="font-semibold text-xs text-slate-900 truncate">{conv.title}</h3>
                        {isGroup && (
                          <span
                            className={`text-xs font-bold px-1.5 py-0.5 rounded flex-shrink-0 ${
                              isSynced ? 'bg-emerald-50 text-emerald-700' : 'bg-indigo-50 text-indigo-700'
                            }`}
                          >
                            {isSynced ? 'Nhóm • Workspace' : 'Nhóm chat'}
                          </span>
                        )}
                        {conv.is_muted && <BellOff className="w-3 h-3 text-slate-500 flex-shrink-0" />}
                      </div>
                      {conv.lastMessage && !isSelected && (
                        <span className="text-xs text-slate-500 flex-shrink-0 group-hover:hidden">
                          {new Date(conv.lastMessage.sent_at).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 truncate mt-0.5">
                      {conv.lastMessage ? (
                        conv.lastMessage.type === 'POLL' ? (
                          '📊 [Cuộc bình chọn mới]'
                        ) : conv.lastMessage.type === 'IMAGE' ? (
                          '📷 [Hình ảnh]'
                        ) : conv.lastMessage.type === 'AUDIO' ? (
                          '🎤 [Tin nhắn thoại]'
                        ) : conv.lastMessage.type === 'FILE' ? (
                          '📎 [Tệp đính kèm]'
                        ) : (
                          conv.lastMessage.message
                        )
                      ) : (
                        'Bấm để trò chuyện'
                      )}
                    </p>
                  </div>

                  {/* Quick actions "..." menu */}
                  <div className="relative flex-shrink-0">
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        setOpenQuickMenuId(openQuickMenuId === conv.id ? null : conv.id);
                      }}
                      className={`p-1.5 rounded-lg text-slate-500 hover:bg-slate-200 hover:text-slate-700 transition ${
                        openQuickMenuId === conv.id ? 'bg-slate-200 text-slate-700' : 'opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100'
                      }`}
                      title="Tùy chọn"
                    >
                      <MoreVertical className="w-4 h-4" />
                    </button>

                    {openQuickMenuId === conv.id && (
                      <>
                        <div className="fixed inset-0 z-20" onClick={(e) => { e.stopPropagation(); setOpenQuickMenuId(null); }} />
                        <div
                          onClick={(e) => e.stopPropagation()}
                          className="absolute right-0 top-full mt-1 w-48 bg-white rounded-xl shadow-xl border border-slate-200 py-1.5 text-xs z-30 animate-pop"
                        >
                          <button
                            onClick={() => { handleTogglePinConversation(conv); setOpenQuickMenuId(null); }}
                            className="w-full px-3 py-1.5 text-left flex items-center gap-2 hover:bg-slate-50 text-slate-700 transition"
                          >
                            <Pin className="w-3.5 h-3.5 text-amber-500" />
                            <span>{conv.is_pinned ? 'Bỏ ghim' : 'Ghim cuộc trò chuyện'}</span>
                          </button>
                          <button
                            onClick={() => { handleToggleMuteConversation(conv); setOpenQuickMenuId(null); }}
                            className="w-full px-3 py-1.5 text-left flex items-center gap-2 hover:bg-slate-50 text-slate-700 transition"
                          >
                            {conv.is_muted ? <Bell className="w-3.5 h-3.5 text-slate-500" /> : <BellOff className="w-3.5 h-3.5 text-slate-500" />}
                            <span>{conv.is_muted ? 'Bật lại thông báo' : 'Tắt thông báo'}</span>
                          </button>
                          <button
                            onClick={() => { setOpenQuickMenuId(null); handleHideConversation(conv); }}
                            className="w-full px-3 py-1.5 text-left flex items-center gap-2 hover:bg-slate-50 text-slate-700 transition"
                          >
                            <Trash2 className="w-3.5 h-3.5 text-slate-500" />
                            <span>Xóa cuộc trò chuyện</span>
                          </button>
                          {isGroup && (
                            <>
                              <div className="my-1 border-t border-slate-100" />
                              <button
                                onClick={() => { setOpenQuickMenuId(null); handleLeaveGroup(conv); }}
                                className="w-full px-3 py-1.5 text-left flex items-center gap-2 hover:bg-rose-50 text-rose-600 transition"
                              >
                                <LogOut className="w-3.5 h-3.5" />
                                <span>Rời khỏi nhóm</span>
                              </button>
                              {conv.members?.some((m: any) => m.user_id === user?.id && m.role === 'OWNER') && (
                                <button
                                  onClick={() => { setOpenQuickMenuId(null); handleDeleteGroup(conv); }}
                                  className="w-full px-3 py-1.5 text-left flex items-center gap-2 hover:bg-rose-50 text-rose-600 transition"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                  <span>Xóa nhóm chat</span>
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      </>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* 2. MIDDLE COLUMN: Active conversation */}
      {selectedConv ? (
                <div className="flex-1 min-w-0 flex flex-col bg-white overflow-hidden relative">
          {/* Header */}
          <div className="p-3.5 border-b border-slate-200 flex items-center justify-between gap-2 bg-white shadow-xs flex-shrink-0 z-10">
            <div className="flex min-w-0 items-center gap-3">
              {/* Màn hẹp: danh sách và khung chat thay phiên nhau, nút này quay lại danh sách */}
              <button type="button" onClick={() => setSelectedConv(null)} aria-label="Quay lại danh sách trò chuyện" className="md:hidden -ml-1 inline-grid h-9 w-9 shrink-0 place-items-center rounded-xl text-slate-600 hover:bg-slate-100">
                <ChevronLeft className="h-5 w-5" />
              </button>
              {selectedConv.type !== 'GROUP' && selectedConv.otherUser?.id ? (
                <Link
                  href={`/profile/${selectedConv.otherUser.id}`}
                  className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-indigo-500 to-purple-600 text-white flex items-center justify-center font-bold text-sm flex-shrink-0 overflow-hidden shadow-xs hover:ring-2 hover:ring-indigo-300 transition"
                  title={`Xem hồ sơ ${selectedConv.title || ''}`}
                >
                  {selectedConv.avatar_url ? (
                    <img src={selectedConv.avatar_url} alt="" className="w-full h-full object-cover" />
                  ) : (
                    selectedConv.title?.charAt(0) || 'U'
                  )}
                </Link>
              ) : (
                <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-indigo-500 to-purple-600 text-white flex items-center justify-center font-bold text-sm flex-shrink-0 overflow-hidden shadow-xs">
                  {selectedConv.avatar_url ? (
                    <img src={selectedConv.avatar_url} alt="" className="w-full h-full object-cover" />
                  ) : selectedConv.type === 'GROUP' ? (
                    <Users className="w-5 h-5 text-white" />
                  ) : (
                    selectedConv.title?.charAt(0) || 'U'
                  )}
                </div>
              )}
              <div>
                <div className="flex items-center gap-2">
                  {selectedConv.type !== 'GROUP' && selectedConv.otherUser?.id ? (
                    <Link href={`/profile/${selectedConv.otherUser.id}`} className="font-bold text-sm text-slate-900 hover:text-indigo-600 hover:underline">
                      {selectedConv.title}
                    </Link>
                  ) : (
                    <h2 className="font-bold text-sm text-slate-900">{selectedConv.title}</h2>
                  )}
                  {selectedConv.type === 'GROUP' ? (
                    <span className="px-1.5 py-0.5 text-xs font-bold rounded-md bg-indigo-50 text-indigo-700">
                      {selectedConv.membersCount || selectedConv.members?.length || 2} thành viên
                    </span>
                  ) : selectedConv.otherUser?.role ? (
                    <span className="px-1.5 py-0.5 text-xs font-bold rounded-md bg-indigo-50 text-indigo-700">
                      {selectedConv.otherUser.role === 'INSTRUCTOR' ? 'Giảng Viên' : 'Sinh Viên'}
                    </span>
                  ) : null}
                </div>
                <p className="text-xs text-slate-500">
                  {selectedConv.type === 'GROUP'
                    ? 'Nhóm thảo luận & học tập'
                    : isConnected
                    ? 'Đang hoạt động'
                    : 'Ngoại tuyến'}
                </p>
              </div>
            </div>

            {/* Action buttons on header */}
            <div className="flex items-center gap-2 text-slate-600">
              {/* Workspace link (only ever present when the group was created FROM a Workspace) */}
              {(selectedConv.workspace_id || selectedConv.workspace?.id) && (
                <Link
                  href={`/workspaces/${selectedConv.workspace_id || selectedConv.workspace?.id}`}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 text-white text-xs font-semibold hover:opacity-90 shadow-sm transition"
                  title="Mở Không gian cộng tác (Whiteboard, Live Docs, Kanban)"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Mở Không Gian Cộng Tác</span>
                </Link>
              )}

              <button
                onClick={() => setShowRightDrawer(!showRightDrawer)}
                className={`p-2 rounded-xl transition ${
                  showRightDrawer ? 'bg-indigo-50 text-indigo-600' : 'hover:bg-slate-100 text-slate-500'
                }`}
                title="Thông tin cuộc trò chuyện & Nhóm"
              >
                <Info className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Pinned Message Banner */}
          {pinnedMessage && (
            <div className="bg-amber-50/90 border-b border-amber-200 px-4 py-2 flex items-center justify-between text-xs text-amber-900 z-10 flex-shrink-0">
              <button
                onClick={() => scrollToMessage(pinnedMessage.id)}
                className="flex items-center gap-2 overflow-hidden mr-2 min-w-0 hover:underline text-left"
                title="Nhảy đến tin nhắn đã ghim"
              >
                <Pin className="w-3.5 h-3.5 text-amber-600 fill-amber-600 flex-shrink-0" />
                <span className="font-semibold text-amber-800 flex-shrink-0">Tin nhắn đã ghim:</span>
                <span className="truncate text-amber-900 font-medium">
                  {pinnedMessage.user?.full_name}: {pinnedMessage.message}
                </span>
              </button>
              <button
                onClick={() => handlePinMessage(pinnedMessage.id)}
                className="text-xs text-amber-700 hover:text-amber-900 underline font-semibold flex-shrink-0 ml-2"
              >
                Bỏ ghim
              </button>
            </div>
          )}

          {/* Messages Feed */}
          {/* pt-10 (instead of a plain p-4 top) reserves room for the hover toolbar of the
              first message, which sits -top-9 above its row — without it, that toolbar
              renders past this container's top edge and gets clipped/hidden behind the
              pinned banner above. */}
          <div ref={messagesContainerRef} className="flex-1 px-4 pb-4 pt-10 overflow-y-auto overflow-x-hidden space-y-3 bg-slate-50/50">
            {messages.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-slate-500">
                <div className="w-12 h-12 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center mb-2 shadow-xs">
                  <MessageSquare className="w-6 h-6" />
                </div>
                <p className="text-sm font-semibold text-slate-700">Chưa có tin nhắn nào</p>
                <p className="text-xs text-slate-500">Gửi tin nhắn hoặc tạo cuộc bình chọn để bắt đầu!</p>
              </div>
            ) : (
              messages.map((m) => {
                // System events (member added/removed, group created, etc.) are not chat
                // messages from a person — render them as a centered notice line instead of
                // a normal bubble attributed to whoever triggered the event.
                if (m.type === 'SYSTEM') {
                  return (
                    <div key={m.id} id={`msg-${m.id}`} className="flex justify-center py-1">
                      <span className="text-xs text-slate-500 bg-slate-100 px-3 py-1 rounded-full text-center">
                        {m.message}
                      </span>
                    </div>
                  );
                }

                const isMe = m.user_id === user?.id;
                const isDeleted = m.is_deleted;
                const reactions = m.reactions || {};
                const reactionKeys = Object.keys(reactions);

                return (
                  <div
                    key={m.id}
                    id={`msg-${m.id}`}
                    className={`group flex gap-2.5 relative min-w-0 rounded-xl transition-colors duration-300 ${
                      isMe ? 'justify-end' : 'justify-start'
                    } ${highlightedMsgId === m.id ? 'bg-amber-100/80 ring-2 ring-amber-300' : ''}`}
                  >
                    {!isMe && (
                      <Link
                        href={`/profile/${m.user_id}`}
                        className="w-8 h-8 rounded-xl bg-gradient-to-tr from-indigo-500 to-purple-600 text-white flex items-center justify-center text-xs font-bold flex-shrink-0 shadow-xs overflow-hidden hover:ring-2 hover:ring-indigo-300 transition"
                        title={`Xem hồ sơ ${m.user?.full_name || ''}`}
                      >
                        {m.user?.avatar_url ? (
                          <img src={m.user.avatar_url} alt="" className="w-full h-full object-cover" />
                        ) : (
                          m.user?.full_name?.charAt(0) || 'U'
                        )}
                      </Link>
                    )}

                    <div className={`min-w-0 max-w-[75%] sm:max-w-[65%] flex flex-col ${isMe ? 'items-end' : 'items-start'}`}>
                      {!isMe && (
                        <span className="flex items-center gap-1 mb-1 ml-1">
                          <Link href={`/profile/${m.user_id}`} className="text-xs font-semibold text-slate-600 hover:text-indigo-600 hover:underline">
                            {m.user?.full_name}
                          </Link>
                          {selectedConv.type === 'GROUP' &&
                            (() => {
                              const role = selectedConv.members?.find((mem: any) => mem.user_id === m.user_id)?.role;
                              if (role === 'OWNER') return <Crown className="w-3 h-3 text-amber-500" aria-label="Nhóm trưởng" />;
                              if (role === 'DEPUTY') return <Shield className="w-3 h-3 text-sky-500" aria-label="Nhóm phó" />;
                              return null;
                            })()}
                        </span>
                      )}

                      {/* Reply quote block if replying to another message */}
                      {m.reply_to && !isDeleted && (
                        <div
                          className={`mb-1 px-3 py-1.5 rounded-lg border-l-4 text-xs max-w-full ${
                            isMe
                              ? 'bg-indigo-100/70 border-indigo-500 text-indigo-900'
                              : 'bg-slate-200/80 border-slate-400 text-slate-700'
                          }`}
                        >
                          <p className="font-semibold text-xs">{m.reply_to.user?.full_name || 'Người dùng'}</p>
                          <p className="truncate opacity-85">{m.reply_to.message}</p>
                        </div>
                      )}

                      {/* Message Content Bubble or Poll Card */}
                      {m.type === 'POLL' && m.poll ? (
                        /* Interactive Poll Card */
                        <div className="w-full bg-white border border-slate-200 rounded-2xl p-4 shadow-sm text-slate-800">
                          <div className="flex items-center gap-2 mb-2">
                            <span className="p-1.5 rounded-lg bg-indigo-50 text-indigo-600">
                              <BarChart2 className="w-4 h-4" />
                            </span>
                            <span className="text-xs font-bold text-indigo-600">
                              Cuộc bình chọn
                            </span>
                            {m.poll.is_multiple_choice && (
                              <span className="text-xs text-slate-500 ml-auto">Chọn nhiều</span>
                            )}
                          </div>
                          <h4 className="font-bold text-sm text-slate-900 mb-3">{m.poll.question}</h4>

                          <div className="space-y-2">
                            {(() => {
                              const totalVotes = m.poll.options.reduce(
                                (acc: number, opt: any) => acc + (opt.votes?.length || 0),
                                0
                              );
                              return m.poll.options.map((opt: any, idx: number) => {
                                const voteCount = opt.votes?.length || 0;
                                const percent = totalVotes > 0 ? Math.round((voteCount / totalVotes) * 100) : 0;
                                const hasVoted = opt.votes?.some((v: any) => v.user_id === user?.id);

                                return (
                                  <button
                                    key={idx}
                                    onClick={() => handleVotePoll(m.poll.id, opt.id)}
                                    className={`w-full text-left p-2.5 rounded-xl border transition relative overflow-hidden group/opt ${
                                      hasVoted
                                        ? 'border-indigo-500 bg-indigo-50/50'
                                        : 'border-slate-200 hover:border-indigo-300 bg-slate-50/50'
                                    }`}
                                  >
                                    <div
                                      className="absolute left-0 top-0 bottom-0 bg-indigo-100/60 transition-ui duration-300"
                                      style={{ width: `${percent}%` }}
                                    />
                                    <div className="relative z-10 flex items-center justify-between text-xs">
                                      <div className="flex items-center gap-2">
                                        <div
                                          className={`w-4 h-4 rounded flex items-center justify-center border ${
                                            hasVoted
                                              ? 'bg-indigo-600 border-indigo-600 text-white'
                                              : 'border-slate-300 bg-white'
                                          }`}
                                        >
                                          {hasVoted && <Check className="w-3 h-3" />}
                                        </div>
                                        <span className="font-medium text-slate-800">{opt.text}</span>
                                      </div>
                                      <span className="text-xs font-semibold text-slate-500">
                                        {voteCount} ({percent}%)
                                      </span>
                                    </div>
                                  </button>
                                );
                              });
                            })()}
                          </div>
                        </div>
                      ) : (
                        /* Standard Message Bubble */
                        <div
                          className={`rounded-2xl px-4 py-2.5 shadow-xs text-xs leading-relaxed break-words relative ${
                            isDeleted
                              ? 'bg-slate-100 text-slate-500 italic border border-slate-200'
                              : isMe
                              ? 'bg-gradient-to-r from-indigo-600 to-indigo-700 text-white rounded-tr-none'
                              : 'bg-white text-slate-800 border border-slate-200 rounded-tl-none'
                          }`}
                        >
                          {isDeleted ? (
                            // A recalled message must never still render its image/audio/file —
                            // is_deleted only flips a flag, file_url stays populated, so the
                            // type-specific branches below would otherwise keep showing/playing
                            // the attachment as if nothing happened.
                            <p className="whitespace-pre-wrap">Tin nhắn đã bị thu hồi</p>
                          ) : m.type === 'IMAGE' && m.file_url ? (
                            <button
                              type="button"
                              onClick={() => setViewerMedia({ url: m.file_url, type: 'image', name: m.file_name })}
                              className="mb-1 rounded-xl overflow-hidden max-w-sm block cursor-zoom-in"
                            >
                              <img src={m.file_url} alt="Attachment" className="w-full object-cover rounded-xl" />
                            </button>
                          ) : m.type === 'AUDIO' && m.file_url ? (
                            <div className="py-1">
                              <audio controls src={m.file_url} className="h-8 max-w-[240px]" />
                            </div>
                          ) : m.type === 'FILE' && m.file_url && m.mime_type?.startsWith('video/') ? (
                            <button
                              type="button"
                              onClick={() => setViewerMedia({ url: m.file_url, type: 'video', name: m.file_name })}
                              className="mb-1 rounded-xl overflow-hidden max-w-sm block relative cursor-pointer group/video"
                            >
                              <video src={m.file_url} className="w-full rounded-xl pointer-events-none" />
                              <span className="absolute inset-0 flex items-center justify-center bg-black/20 group-hover/video:bg-black/30 transition">
                                <span className="w-10 h-10 rounded-full bg-white/90 flex items-center justify-center">
                                  <Film className="w-5 h-5 text-slate-800" />
                                </span>
                              </span>
                            </button>
                          ) : m.type === 'FILE' && m.file_url ? (
                            <button
                              type="button"
                              onClick={() => setViewerMedia({ url: m.file_url, type: 'file', name: m.file_name })}
                              className="flex items-center gap-2 p-2 bg-black/10 rounded-xl hover:underline text-left w-full"
                            >
                              <FileText className="w-5 h-5" />
                              <div className="text-left">
                                <p className="font-semibold text-xs truncate max-w-[200px]">{m.file_name || 'Tệp đính kèm'}</p>
                                {m.file_size && <p className="text-xs opacity-75">{(m.file_size / 1024).toFixed(1)} KB</p>}
                              </div>
                            </button>
                          ) : (
                            <p className="whitespace-pre-wrap">{m.message}</p>
                          )}
                        </div>
                      )}

                      {/* Reactions display badge */}
                      {reactionKeys.length > 0 && !isDeleted && (
                        <div className="flex flex-wrap gap-1 mt-1 px-1">
                          {reactionKeys.map((emoji) => {
                            const count = reactions[emoji]?.length || 0;
                            const didReact = reactions[emoji]?.includes(user?.id);
                            return (
                              <button
                                key={emoji}
                                onClick={() => handleReactMessage(m.id, emoji)}
                                className={`text-xs px-2 py-0.5 rounded-full border flex items-center gap-1 transition ${
                                  didReact
                                    ? 'bg-indigo-50 border-indigo-400 text-indigo-700 font-bold'
                                    : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                                }`}
                              >
                                <span>{emoji}</span>
                                <span>{count}</span>
                              </button>
                            );
                          })}
                        </div>
                      )}

                      {/* Timestamp & Pin indicator */}
                      <div className="flex items-center gap-1 text-xs text-slate-500 mt-1 px-1">
                        {m.is_pinned && <Pin className="w-3 h-3 text-amber-500 fill-amber-500" />}
                        <span>
                          {new Date(m.sent_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </span>
                      </div>
                    </div>

                    {/* Hover action toolbar ("..." & reactions) — positioned above the bubble
                        rather than beside it, since positioning outside the row's own
                        horizontal bounds gets clipped by this feed's overflow-x-hidden
                        whenever the chat column isn't wide enough (narrow window, right
                        drawer open, etc). */}
                    {!isDeleted && (
                      <div
                        className={`absolute -top-9 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100 transition-opacity flex items-center gap-1 bg-white border border-slate-200 rounded-full px-1.5 py-0.5 shadow-md z-20 ${
                          isMe ? 'right-0' : 'left-10'
                        }`}
                      >
                        {/* Quick reaction emojis */}
                        <div className="flex items-center gap-0.5">
                          {EMOJI_LIST.map((emoji) => (
                            <button
                              key={emoji}
                              onClick={() => handleReactMessage(m.id, emoji)}
                              className="p-1 hover:scale-110 transition-transform text-xs"
                              title={`Thả cảm xúc ${emoji}`}
                            >
                              {emoji}
                            </button>
                          ))}
                        </div>

                        <div className="w-[1px] h-3.5 bg-slate-200 mx-0.5" />

                        {/* Reply Button */}
                        <button
                          onClick={() => setReplyingToMessage(m)}
                          className="p-1 text-slate-500 hover:text-indigo-600 hover:bg-slate-100 rounded-full transition"
                          title="Trả lời tin nhắn"
                        >
                          <CornerUpLeft className="w-3.5 h-3.5" />
                        </button>

                        {/* "..." Action menu button */}
                        <div className="relative">
                          <button
                            onClick={() =>
                              setActiveActionMenuMsgId(activeActionMenuMsgId === m.id ? null : m.id)
                            }
                            className="p-1 text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-full transition"
                            title="Tùy chọn khác"
                          >
                            <MoreVertical className="w-3.5 h-3.5" />
                          </button>

                          {/* Action Dropdown */}
                          {activeActionMenuMsgId === m.id && (
                            <div className="absolute right-0 top-full mt-1 w-44 bg-white rounded-xl shadow-xl border border-slate-200 py-1.5 text-xs z-30 animate-pop">
                              <button
                                onClick={() => handlePinMessage(m.id)}
                                className="w-full px-3 py-1.5 text-left flex items-center gap-2 hover:bg-slate-50 text-slate-700 transition"
                              >
                                <Pin className="w-3.5 h-3.5 text-amber-500" />
                                <span>{m.is_pinned ? 'Bỏ ghim tin nhắn' : 'Ghim tin nhắn'}</span>
                              </button>
                              <button
                                onClick={() => handleCopyMessage(m.id, m.message)}
                                className="w-full px-3 py-1.5 text-left flex items-center gap-2 hover:bg-slate-50 text-slate-700 transition"
                              >
                                {copiedMsgId === m.id ? (
                                  <>
                                    <Check className="w-3.5 h-3.5 text-emerald-500" />
                                    <span className="text-emerald-600">Đã sao chép</span>
                                  </>
                                ) : (
                                  <>
                                    <Copy className="w-3.5 h-3.5 text-slate-500" />
                                    <span>Sao chép nội dung</span>
                                  </>
                                )}
                              </button>
                              <button
                                onClick={() => {
                                  setActiveActionMenuMsgId(null);
                                  setForwardingMessage(m);
                                }}
                                className="w-full px-3 py-1.5 text-left flex items-center gap-2 hover:bg-slate-50 text-slate-700 transition"
                              >
                                <Forward className="w-3.5 h-3.5 text-slate-500" />
                                <span>Chuyển tiếp</span>
                              </button>
                              <button
                                onClick={() => handleDeleteMessageForMe(m.id)}
                                className="w-full px-3 py-1.5 text-left flex items-center gap-2 hover:bg-slate-50 text-slate-700 transition"
                              >
                                <EyeOff className="w-3.5 h-3.5 text-slate-500" />
                                <span>Xóa (chỉ phía tôi)</span>
                              </button>
                              {isMe && (
                                <button
                                  onClick={() => handleDeleteMessage(m.id)}
                                  className="w-full px-3 py-1.5 text-left flex items-center gap-2 hover:bg-rose-50 text-rose-600 transition"
                                >
                                  <Trash2 className="w-3.5 h-3.5 text-rose-500" />
                                  <span>Thu hồi tin nhắn</span>
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>

          {/* Typing Indicator */}
          {typingUser && (
            <div className="px-4 py-1.5 text-xs text-slate-500 italic bg-white border-t border-slate-100 flex items-center gap-2 flex-shrink-0">
              <div className="w-4 h-4 rounded-full bg-indigo-100 text-indigo-700 flex items-center justify-center text-xs font-bold overflow-hidden flex-shrink-0">
                {typingUserAvatar ? (
                  <img src={typingUserAvatar} alt="" className="w-full h-full object-cover" />
                ) : (
                  typingUser.charAt(0)
                )}
              </div>
              <span>{typingUser} đang soạn tin nhắn...</span>
            </div>
          )}

          {/* Reply Quote Preview Bar */}
          {replyingToMessage && (
            <div className="px-4 py-2 bg-indigo-50/80 border-t border-indigo-100 flex items-center justify-between text-xs flex-shrink-0">
              <div className="flex items-center gap-2 overflow-hidden mr-2">
                <CornerUpLeft className="w-3.5 h-3.5 text-indigo-600 flex-shrink-0" />
                <span className="font-semibold text-indigo-900 flex-shrink-0">
                  Đang trả lời {replyingToMessage.user?.full_name}:
                </span>
                <span className="truncate text-slate-600">{replyingToMessage.message}</span>
              </div>
              <button
                onClick={() => setReplyingToMessage(null)}
                className="text-slate-500 hover:text-slate-700 p-1"
                title="Hủy trả lời"
              >
                <X className="w-4 h-4" />
              </button>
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
                className="p-2 text-slate-500 hover:text-indigo-600 hover:bg-slate-100 rounded-xl transition"
                title="Đính kèm tệp / hình ảnh"
              >
                <Paperclip className="w-5 h-5" />
              </button>

              {/* Poll Button */}
              <button
                type="button"
                onClick={() => setShowCreatePollModal(true)}
                className="p-2 text-slate-500 hover:text-indigo-600 hover:bg-slate-100 rounded-xl transition"
                title="Tạo cuộc bình chọn"
              >
                <BarChart2 className="w-5 h-5" />
              </button>

              {/* Voice Record Button */}
              <button
                type="button"
                onMouseDown={startRecording}
                onMouseUp={stopRecording}
                onTouchStart={startRecording}
                onTouchEnd={stopRecording}
                className={`p-2 rounded-xl transition ${
                  isRecording ? 'bg-rose-500 text-white animate-pulse' : 'text-slate-500 hover:text-indigo-600 hover:bg-slate-100'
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
                className="flex-1 px-4 py-2.5 bg-slate-100 border-none rounded-2xl text-xs focus:ring-2 focus:ring-indigo-500 focus:bg-white transition"
              />

              <button
                type="submit"
                disabled={!inputText.trim()}
                aria-label="Gửi tin nhắn"
                className="w-10 h-10 rounded-2xl bg-indigo-600 text-white flex items-center justify-center hover:bg-indigo-700 disabled:opacity-40 transition shadow-sm"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </div>
        </div>
            ) : (
        <div className="hidden md:flex flex-1 flex-col items-center justify-center bg-slate-50 text-slate-500 p-8 text-center">
          <div className="w-16 h-16 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center mb-4 shadow-sm">
            <CheckCheck className="w-8 h-8" />
          </div>
          <h2 className="text-base font-bold text-slate-700 mb-1">Chào mừng bạn đến với Tin Nhắn & Cộng Tác</h2>
          <p className="text-xs text-slate-500 max-w-sm">
            Chọn một cuộc trò chuyện hoặc bấm (+) để bắt đầu.
          </p>
        </div>
      )}

      {/* 3. RIGHT DRAWER: Details, Members & Tools */}
      {showRightDrawer && selectedConv && (
        <div aria-hidden className="fixed inset-0 z-30 bg-slate-900/40 lg:hidden animate-fade-in" onClick={() => setShowRightDrawer(false)} />
      )}
      {showRightDrawer && selectedConv && (
        <div className="fixed inset-y-0 right-0 z-40 w-[85%] max-w-sm shadow-pop lg:static lg:z-auto lg:w-[22rem] lg:max-w-none lg:shadow-none bg-white border-l border-slate-200 p-5 flex flex-col overflow-y-auto animate-slide-in-right-sm">
          <div className="text-center pb-5 border-b border-slate-100">
            {selectedConv.type !== 'GROUP' && selectedConv.otherUser?.id ? (
              <Link href={`/profile/${selectedConv.otherUser.id}`} className="group/profile block">
                <div className="w-20 h-20 mx-auto rounded-2xl bg-gradient-to-tr from-indigo-500 to-purple-600 text-white flex items-center justify-center font-bold text-2xl shadow-md mb-3 overflow-hidden group-hover/profile:ring-4 group-hover/profile:ring-indigo-200 transition">
                  {selectedConv.avatar_url ? (
                    <img src={selectedConv.avatar_url} alt="" className="w-full h-full object-cover" />
                  ) : (
                    selectedConv.title?.charAt(0) || 'U'
                  )}
                </div>
                <h3 className="font-bold text-sm text-slate-800 group-hover/profile:text-indigo-600 group-hover/profile:underline">
                  {selectedConv.title}
                </h3>
              </Link>
            ) : (
              <>
                <input
                  type="file"
                  ref={groupAvatarInputRef}
                  onChange={handleGroupAvatarUpload}
                  accept="image/*"
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={!canEditGroupIdentity(selectedConv) || uploadingGroupAvatar}
                  onClick={() => groupAvatarInputRef.current?.click()}
                  className={`relative w-20 h-20 mx-auto rounded-2xl bg-gradient-to-tr from-indigo-500 to-purple-600 text-white flex items-center justify-center font-bold text-2xl shadow-md mb-3 overflow-hidden group/avatar ${
                    canEditGroupIdentity(selectedConv) ? 'cursor-pointer' : 'cursor-default'
                  }`}
                  title={canEditGroupIdentity(selectedConv) ? 'Đổi ảnh đại diện nhóm' : undefined}
                >
                  {selectedConv.avatar_url ? (
                    <img src={selectedConv.avatar_url} alt="" className="w-full h-full object-cover" />
                  ) : selectedConv.type === 'GROUP' ? (
                    <Users className="w-8 h-8 text-white" />
                  ) : (
                    selectedConv.title?.charAt(0) || 'U'
                  )}
                  {canEditGroupIdentity(selectedConv) && (
                    <span className="absolute inset-0 bg-black/50 opacity-0 group-hover/avatar:opacity-100 group-focus-within/avatar:opacity-100 [@media(hover:none)]:opacity-100 transition flex items-center justify-center">
                      <Pencil className="w-5 h-5 text-white" />
                    </span>
                  )}
                </button>

                {canEditGroupIdentity(selectedConv) ? (
                  isEditingGroupName ? (
                    <div className="flex items-center gap-1.5 justify-center">
                      <input
                        type="text"
                        value={groupNameInput}
                        onChange={(e) => setGroupNameInput(e.target.value)}
                        onKeyDown={(e) => e.key === 'Enter' && handleSaveGroupTitle()}
                        autoFocus
                        className="text-sm font-bold text-slate-800 border-b border-indigo-400 focus:outline-none text-center max-w-[180px]"
                      />
                      <button onClick={handleSaveGroupTitle} className="text-emerald-600 hover:text-emerald-700">
                        <Check className="w-4 h-4" />
                      </button>
                      <button onClick={() => setIsEditingGroupName(false)} className="text-slate-500 hover:text-slate-600">
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  ) : (
                    <button
                      onClick={() => {
                        setGroupNameInput(selectedConv.title || '');
                        setIsEditingGroupName(true);
                      }}
                      className="flex items-center gap-1.5 justify-center mx-auto hover:text-indigo-600 transition"
                      title="Đổi tên nhóm"
                    >
                      <h3 className="font-bold text-sm text-slate-800">{selectedConv.title}</h3>
                      <Pencil className="w-3 h-3 text-slate-500" />
                    </button>
                  )
                ) : (
                  <h3 className="font-bold text-sm text-slate-800">{selectedConv.title}</h3>
                )}
              </>
            )}
            {selectedConv.type === 'GROUP' ? (
              <p className="text-xs text-slate-500 mt-1">
                Nhóm chat • {selectedConv.members?.length || 2} thành viên
              </p>
            ) : (
              <>
                {selectedConv.otherUser?.email && (
                  <p className="text-xs text-slate-500 mt-0.5">{selectedConv.otherUser.email}</p>
                )}
                {selectedConv.otherUser?.student_code && (
                  <p className="text-xs font-mono text-indigo-600 mt-1">
                    MSSV: {selectedConv.otherUser.student_code}
                  </p>
                )}
              </>
            )}
          </div>

          {/* Linked Workspace Section */}
          <div className="py-4 border-b border-slate-100">
            <h4 className="font-bold text-slate-700 text-xs mb-2 flex items-center gap-1.5">
              <FolderPlus className="w-3.5 h-3.5 text-indigo-600" />
              <span>Không gian cộng tác (Workspace)</span>
            </h4>

            {selectedConv.workspace_id || selectedConv.workspace?.id ? (
              <div className="p-3 bg-gradient-to-br from-indigo-50 to-purple-50 rounded-2xl border border-indigo-100">
                <p className="text-xs font-bold text-indigo-900">
                  {selectedConv.workspace?.title || selectedConv.title}
                </p>
                <p className="text-xs text-indigo-700 mt-1">
                  Đã kết nối Whiteboard, Tài liệu trực tuyến, Bảng Kanban.
                </p>
                <Link
                  href={`/workspaces/${selectedConv.workspace_id || selectedConv.workspace?.id}`}
                  className="mt-3 flex items-center justify-center gap-1.5 w-full py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-semibold shadow-sm transition"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Truy cập Workspace</span>
                </Link>
              </div>
            ) : selectedConv.type === 'GROUP' ? (
              <div className="p-3 bg-slate-50 rounded-2xl border border-slate-200">
                <p className="text-xs text-slate-600">
                  Nhóm chat thường. Cần Whiteboard, Live Docs, Kanban? Tạo nhóm từ trang{' '}
                  <Link href="/workspaces" className="text-indigo-600 font-semibold hover:underline">
                    Không gian học tập
                  </Link>
                  .
                </p>
              </div>
            ) : (
              <p className="text-xs text-slate-500 italic">
                Chỉ áp dụng cho nhóm học tập để làm đồ án chung.
              </p>
            )}
          </div>

          {/* Pinned Messages Section */}
          {pinnedMessagesList.length > 0 && (
            <div className="py-4 border-b border-slate-100">
              <h4 className="font-bold text-slate-700 text-xs mb-2 flex items-center gap-1.5">
                <Pin className="w-3.5 h-3.5 text-indigo-600" />
                <span>Tin nhắn đã ghim ({pinnedMessagesList.length})</span>
              </h4>
              <div className="space-y-1.5 max-h-36 overflow-y-auto pr-1">
                {pinnedMessagesList.map((pm) => (
                  <button
                    key={pm.id}
                    type="button"
                    onClick={() => scrollToMessage(pm.id)}
                    className="w-full text-left p-2 bg-slate-50 hover:bg-slate-100 rounded-lg text-xs text-slate-600 transition"
                  >
                    <span className="font-semibold text-slate-700">{pm.user?.full_name}: </span>
                    {pm.message}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Media / Files / Links Section */}
          <div className="py-4 border-b border-slate-100">
            <h4 className="font-bold text-slate-700 text-xs mb-2">
              File phương tiện, ảnh, liên kết
            </h4>
            <div className="grid grid-cols-4 gap-1.5">
              <button
                onClick={() => handleOpenMediaTab('images')}
                className="flex flex-col items-center gap-1 p-2 rounded-xl hover:bg-slate-50 text-slate-500 transition"
              >
                <ImageIcon className="w-4 h-4" />
                <span className="text-xs font-semibold">Ảnh</span>
              </button>
              <button
                onClick={() => handleOpenMediaTab('videos')}
                className="flex flex-col items-center gap-1 p-2 rounded-xl hover:bg-slate-50 text-slate-500 transition"
              >
                <Film className="w-4 h-4" />
                <span className="text-xs font-semibold">Video</span>
              </button>
              <button
                onClick={() => handleOpenMediaTab('files')}
                className="flex flex-col items-center gap-1 p-2 rounded-xl hover:bg-slate-50 text-slate-500 transition"
              >
                <FileText className="w-4 h-4" />
                <span className="text-xs font-semibold">Tệp</span>
              </button>
              <button
                onClick={() => handleOpenMediaTab('links')}
                className="flex flex-col items-center gap-1 p-2 rounded-xl hover:bg-slate-50 text-slate-500 transition"
              >
                <LinkIcon className="w-4 h-4" />
                <span className="text-xs font-semibold">Liên kết</span>
              </button>
            </div>

            {mediaTab && (
              <div className="mt-3">
                {mediaTab === 'images' ? (
                  <div className="grid grid-cols-3 gap-1.5">
                    {mediaItems.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setViewerMedia({ url: m.file_url, type: 'image', name: m.file_name })}
                        className="aspect-square rounded-lg overflow-hidden bg-slate-100"
                      >
                        <img src={m.file_url} alt="" className="w-full h-full object-cover hover:scale-[1.03] transition-transform" />
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                    {mediaItems.length === 0 && !loadingMedia && (
                      <p className="text-xs text-slate-500 text-center py-4">Chưa có nội dung.</p>
                    )}
                    {mediaItems.map((m) =>
                      mediaTab === 'links' ? (
                        <a
                          key={m.id}
                          href={m.message}
                          target="_blank"
                          rel="noreferrer"
                          className="flex items-center gap-2 p-2 rounded-lg hover:bg-slate-50 text-xs text-slate-600 truncate"
                        >
                          <LinkIcon className="w-3.5 h-3.5 flex-shrink-0 text-slate-500" />
                          <span className="truncate">{m.message}</span>
                        </a>
                      ) : (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() =>
                            setViewerMedia({
                              url: m.file_url,
                              type: mediaTab === 'videos' ? 'video' : 'file',
                              name: m.file_name,
                            })
                          }
                          className="flex items-center gap-2 p-2 rounded-lg hover:bg-slate-50 text-xs text-slate-600 truncate w-full text-left"
                        >
                          {mediaTab === 'videos' ? <Film className="w-3.5 h-3.5 flex-shrink-0 text-slate-500" /> : <FileText className="w-3.5 h-3.5 flex-shrink-0 text-slate-500" />}
                          <span className="truncate">{m.file_name || m.message}</span>
                        </button>
                      )
                    )}
                  </div>
                )}
                {mediaCursor && (
                  <button
                    onClick={() => loadConversationMedia(mediaTab, false)}
                    disabled={loadingMedia}
                    className="mt-2 w-full py-1.5 text-xs font-semibold text-indigo-600 hover:bg-indigo-50 rounded-lg transition disabled:opacity-50"
                  >
                    {loadingMedia ? 'Đang tải...' : 'Xem thêm'}
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Pending join requests (managers only) */}
          {selectedConv.type === 'GROUP' && pendingMembers.length > 0 && (
            <div className="py-4 border-b border-slate-100">
              <h4 className="font-bold text-amber-600 text-xs mb-2">
                Chờ duyệt ({pendingMembers.length})
              </h4>
              <div className="space-y-2 max-h-40 overflow-y-auto pr-1">
                {pendingMembers.map((m: any) => (
                  <div key={m.id} className="flex items-center justify-between gap-1.5 bg-amber-50/70 border border-amber-100 rounded-lg px-2 py-1.5">
                    <span className="text-xs font-medium text-slate-700 truncate flex-1">{m.user?.full_name}</span>
                    <button
                      onClick={() => handleApproveConvMember(m.user_id)}
                      disabled={memberActionBusy === m.user_id}
                      title="Duyệt"
                      className="text-emerald-600 hover:text-emerald-700 disabled:opacity-40"
                    >
                      <UserCheck className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => handleRejectConvMember(m.user_id)}
                      disabled={memberActionBusy === m.user_id}
                      title="Từ chối"
                      className="text-rose-500 hover:text-rose-600 disabled:opacity-40"
                    >
                      <UserX className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Group Members List (for GROUP conversations) */}
          {selectedConv.type === 'GROUP' && (
            <div className="py-4 border-b border-slate-100">
              <div className="flex items-center justify-between mb-2">
                <h4 className="font-bold text-slate-700 text-xs">
                  Thành viên nhóm ({selectedConv.members?.length || 0})
                </h4>
                <button
                  onClick={() => {
                    setShowAddMemberModal(true);
                    handleSearchUsersToAdd('');
                  }}
                  className="text-xs text-indigo-600 font-semibold hover:underline flex items-center gap-1"
                >
                  <Plus className="w-3 h-3" />
                  <span>Thêm</span>
                </button>
              </div>

              <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                {selectedConv.members?.map((m: any) => {
                  const canManageThis = isConvOwner(selectedConv) && m.user_id !== user?.id;
                  const canRemoveThis = isConvManager(selectedConv) && m.user_id !== user?.id && m.role !== 'OWNER';
                  return (
                    <div key={m.id} className="flex items-center justify-between p-1.5 rounded-lg hover:bg-slate-50 group">
                      <Link href={`/profile/${m.user_id}`} className="flex items-center gap-2 min-w-0 hover:opacity-80">
                        <div className="w-7 h-7 rounded-full bg-indigo-100 text-indigo-700 flex items-center justify-center text-xs font-bold flex-shrink-0">
                          {m.user?.avatar_url ? (
                            <img src={m.user.avatar_url} alt="" className="w-full h-full rounded-full object-cover" />
                          ) : (
                            m.user?.full_name?.charAt(0) || 'U'
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-slate-800 truncate hover:text-indigo-600 hover:underline">{m.user?.full_name}</p>
                          <p className="text-xs text-slate-500 truncate">{m.user?.email}</p>
                        </div>
                      </Link>

                      <div className="flex items-center gap-1.5 flex-shrink-0">
                        {m.role === 'OWNER' && (
                          <span title="Nhóm trưởng" className="flex items-center gap-0.5 text-xs font-bold px-1.5 py-0.5 rounded bg-amber-50 text-amber-700">
                            <Crown className="w-3 h-3" /> Trưởng nhóm
                          </span>
                        )}
                        {m.role === 'DEPUTY' && (
                          <span title="Nhóm phó" className="flex items-center gap-0.5 text-xs font-bold px-1.5 py-0.5 rounded bg-sky-50 text-sky-700">
                            <Shield className="w-3 h-3" /> Nhóm phó
                          </span>
                        )}
                        {m.role === 'MENTOR' && (
                          <span className="text-xs font-bold px-1.5 py-0.5 rounded bg-purple-50 text-purple-700">
                            Cố vấn
                          </span>
                        )}

                        {canManageThis && (
                          <select
                            value={m.role}
                            disabled={memberActionBusy === m.user_id}
                            onChange={(e) => handleChangeConvMemberRole(m.user_id, e.target.value)}
                            className="opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus:opacity-100 [@media(hover:none)]:opacity-100 transition-opacity text-xs border border-slate-200 rounded px-1 py-0.5 bg-white"
                            title="Cấp quyền"
                          >
                            <option value="MEMBER">Thành viên</option>
                            <option value="DEPUTY">Nhóm phó</option>
                            <option value="MENTOR">Cố vấn</option>
                          </select>
                        )}
                        {canRemoveThis && (
                          <button
                            onClick={() => handleRemoveConvMember(m.user_id)}
                            disabled={memberActionBusy === m.user_id}
                            title="Xóa khỏi nhóm"
                            className="opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus:opacity-100 [@media(hover:none)]:opacity-100 transition-opacity text-slate-500 hover:text-rose-600 disabled:opacity-40"
                          >
                            <UserMinus className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {isConvManager(selectedConv) && (
                <label className="mt-3 flex items-start gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={!!selectedConv.is_approval_required}
                    onChange={(e) => handleToggleConvApprovalRequired(e.target.checked)}
                    className="mt-0.5 w-3.5 h-3.5 accent-amber-500"
                  />
                  <span className="text-xs text-slate-500 leading-snug">
                    Yêu cầu Nhóm trưởng/Nhóm phó duyệt khi có thành viên mới
                  </span>
                </label>
              )}
            </div>
          )}

          {/* Options */}
          <div className="py-4 space-y-1.5 text-xs">
            <h4 className="font-bold text-slate-700 text-xs mb-2">Cài đặt</h4>
            <button
              onClick={() => handleTogglePinConversation()}
              className="w-full flex items-center gap-3 p-2.5 rounded-xl hover:bg-slate-50 text-slate-700 transition"
            >
              <Pin className="w-4 h-4 text-slate-500" />
              <span>{selectedConv.is_pinned ? 'Bỏ ghim cuộc trò chuyện' : 'Ghim cuộc trò chuyện'}</span>
            </button>
            <button
              onClick={() => handleToggleMuteConversation()}
              className="w-full flex items-center gap-3 p-2.5 rounded-xl hover:bg-slate-50 text-slate-700 transition"
            >
              {selectedConv.is_muted ? <Bell className="w-4 h-4 text-slate-500" /> : <BellOff className="w-4 h-4 text-slate-500" />}
              <span>{selectedConv.is_muted ? 'Bật lại thông báo' : 'Tắt thông báo'}</span>
            </button>
            <button
              onClick={() => handleHideConversation()}
              className="w-full flex items-center gap-3 p-2.5 rounded-xl hover:bg-slate-50 text-slate-700 transition"
            >
              <Trash2 className="w-4 h-4 text-slate-500" />
              <span>Xóa cuộc trò chuyện</span>
            </button>

            {selectedConv.type === 'GROUP' && (
              <>
                <div className="pt-2 mt-2 border-t border-slate-100" />
                <button
                  onClick={() => handleLeaveGroup()}
                  className="w-full flex items-center gap-3 p-2.5 rounded-xl hover:bg-rose-50 text-rose-600 transition"
                >
                  <LogOut className="w-4 h-4 text-rose-500" />
                  <span>Rời khỏi nhóm</span>
                </button>
                {isConvOwner(selectedConv) && (
                  <button
                    onClick={() => handleDeleteGroup()}
                    className="w-full flex items-center gap-3 p-2.5 rounded-xl hover:bg-rose-50 text-rose-600 transition"
                  >
                    <Trash2 className="w-4 h-4 text-rose-500" />
                    <span>Xóa nhóm chat (vĩnh viễn)</span>
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {/* MODAL 1: NEW CHAT / NEW GROUP MODAL */}
      {showNewChatModal && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-slate-100 animate-pop duration-150">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="font-bold text-base text-slate-900">
                {newChatTab === 'DIRECT' ? 'Soạn tin nhắn mới' : 'Tạo nhóm chat & Không gian cộng tác'}
              </h3>
              <button
                onClick={() => setShowNewChatModal(false)}
                className="p-1 text-slate-500 hover:text-slate-600 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Tab switch */}
            <div className="flex bg-slate-100 p-1 rounded-xl mt-4">
              <button
                onClick={() => setNewChatTab('DIRECT')}
                className={`flex-1 py-1.5 text-xs font-semibold rounded-lg transition ${
                  newChatTab === 'DIRECT' ? 'bg-white text-indigo-600 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Cá nhân (1 - 1)
              </button>
              <button
                onClick={() => setNewChatTab('GROUP')}
                className={`flex-1 py-1.5 text-xs font-semibold rounded-lg transition flex items-center justify-center gap-1.5 ${
                  newChatTab === 'GROUP' ? 'bg-white text-indigo-600 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Users className="w-3.5 h-3.5" />
                <span>Không gian học tập</span>
              </button>
            </div>

            {/* Content for DIRECT */}
            {newChatTab === 'DIRECT' ? (
              <div className="mt-4">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Tìm kiếm người nhận (Tên, Email, MSSV)
                </label>
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-500 absolute left-3 top-2.5" />
                  <input
                    type="text"
                    placeholder="Nhập tên, email hoặc MSSV..."
                    value={userSearchText}
                    onChange={(e) => handleSearchUsers(e.target.value)}
                    className="w-full pl-9 pr-3 py-2 text-xs bg-slate-100 rounded-xl border-none focus:ring-2 focus:ring-indigo-500 focus:bg-white transition"
                  />
                </div>

                <div className="mt-3 max-h-64 overflow-y-auto space-y-1.5 divide-y divide-slate-100">
                  <p className="text-xs font-bold text-slate-500 mb-1 px-1">
                    {userSearchText ? 'Kết quả tìm kiếm' : 'Người dùng đề xuất'}
                  </p>
                  {isSearchingUser ? (
                    <div className="py-6 text-center text-xs text-slate-500">Đang tìm kiếm...</div>
                  ) : userSearchResults.length === 0 ? (
                    <div className="py-6 text-center text-xs text-slate-500">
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
                            <span className="text-xs font-bold px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-700">
                              {u.role === 'INSTRUCTOR' ? 'Giảng Viên' : u.role === 'ADMIN' ? 'Admin' : 'Sinh Viên'}
                            </span>
                          </div>
                          <p className="text-xs text-slate-500 truncate mt-0.5">
                            {u.student_code ? `MSSV: ${u.student_code}` : u.instructor_code ? `Mã GV: ${u.instructor_code}` : u.email}
                          </p>
                        </div>
                      </button>
                    ))
                  )}
                </div>
              </div>
            ) : (
              /* Content for GROUP */
              <form onSubmit={handleCreateGroupChat} className="mt-4 space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Tên nhóm học tập / đề tài *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="VD: Nhóm Đồ Án Chuyên Ngành - Nhóm 4..."
                    value={groupTitle}
                    onChange={(e) => setGroupTitle(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-slate-100 rounded-xl border-none focus:ring-2 focus:ring-indigo-500 focus:bg-white transition"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Chọn thành viên ({selectedGroupMembers.length} đã chọn)
                  </label>
                  <div className="relative mb-2">
                    <Search className="w-4 h-4 text-slate-500 absolute left-3 top-2.5" />
                    <input
                      type="text"
                      placeholder="Tìm bạn bè thêm vào nhóm..."
                      value={userSearchText}
                      onChange={(e) => handleSearchUsers(e.target.value)}
                      className="w-full pl-9 pr-3 py-2 text-xs bg-slate-100 rounded-xl border-none focus:ring-2 focus:ring-indigo-500 focus:bg-white transition"
                    />
                  </div>

                  {/* Selected members chips */}
                  {selectedGroupMembers.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 mb-2 max-h-20 overflow-y-auto p-1 bg-slate-50 rounded-xl">
                      {selectedGroupMembers.map((m) => (
                        <span
                          key={m.id}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-700 text-xs font-semibold"
                        >
                          <span>{m.full_name}</span>
                          <button
                            type="button"
                            onClick={() =>
                              setSelectedGroupMembers(selectedGroupMembers.filter((sm) => sm.id !== m.id))
                            }
                            className="hover:text-rose-600"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}

                  {/* Candidate list */}
                  <div className="max-h-40 overflow-y-auto space-y-1 divide-y divide-slate-100 border border-slate-100 rounded-xl p-1">
                    {userSearchResults.map((u) => {
                      const isChecked = selectedGroupMembers.some((sm) => sm.id === u.id);
                      return (
                        <div
                          key={u.id}
                          onClick={() => {
                            if (isChecked) {
                              setSelectedGroupMembers(selectedGroupMembers.filter((sm) => sm.id !== u.id));
                            } else {
                              setSelectedGroupMembers([...selectedGroupMembers, u]);
                            }
                          }}
                          className={`p-2 rounded-lg flex items-center justify-between cursor-pointer transition ${
                            isChecked ? 'bg-indigo-50' : 'hover:bg-slate-50'
                          }`}
                        >
                          <div className="flex items-center gap-2">
                            <div className="w-7 h-7 rounded-full bg-indigo-100 text-indigo-700 flex items-center justify-center text-xs font-bold">
                              {u.full_name?.charAt(0) || 'U'}
                            </div>
                            <div>
                              <p className="text-xs font-semibold text-slate-800">{u.full_name}</p>
                              <p className="text-xs text-slate-500">{u.email}</p>
                            </div>
                          </div>
                          <div
                            className={`w-4 h-4 rounded flex items-center justify-center border ${
                              isChecked
                                ? 'bg-indigo-600 border-indigo-600 text-white'
                                : 'border-slate-300 bg-white'
                            }`}
                          >
                            {isChecked && <Check className="w-3 h-3" />}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <p className="px-1 text-xs text-slate-500 leading-relaxed">
                  Cần Whiteboard, Live Docs, Kanban? Tạo nhóm từ trang{' '}
                  <Link href="/workspaces" className="text-indigo-600 font-semibold hover:underline">
                    Không gian học tập
                  </Link>{' '}
                  và bật "Đồng bộ với Nhóm chat".
                </p>

                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowNewChatModal(false)}
                    className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-xl transition"
                  >
                    Hủy
                  </button>
                  <button
                    type="submit"
                    disabled={isCreatingGroup}
                    className="px-5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-xl transition shadow-sm disabled:opacity-50"
                  >
                    {isCreatingGroup ? 'Đang tạo...' : 'Tạo nhóm ngay'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* MODAL 2: CREATE POLL MODAL */}
      {showCreatePollModal && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-slate-100 animate-pop duration-150">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <div className="p-1.5 rounded-lg bg-indigo-50 text-indigo-600">
                  <BarChart2 className="w-4 h-4" />
                </div>
                <h3 className="font-bold text-base text-slate-900">Tạo cuộc bình chọn mới</h3>
              </div>
              <button
                onClick={() => setShowCreatePollModal(false)}
                className="p-1 text-slate-500 hover:text-slate-600 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreatePollSubmit} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Câu hỏi bình chọn *
                </label>
                <input
                  type="text"
                  required
                  placeholder="VD: Chúng ta nên chọn chủ đề nào cho đồ án?"
                  value={pollQuestion}
                  onChange={(e) => setPollQuestion(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-slate-100 rounded-xl border-none focus:ring-2 focus:ring-indigo-500 focus:bg-white transition"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Các lựa chọn (Tối đa 6)
                </label>
                <div className="space-y-2">
                  {pollOptions.map((opt, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <input
                        type="text"
                        required
                        placeholder={`Lựa chọn ${idx + 1}`}
                        value={opt}
                        onChange={(e) => handlePollOptionChange(idx, e.target.value)}
                        className="flex-1 px-3 py-2 text-xs bg-slate-100 rounded-xl border-none focus:ring-2 focus:ring-indigo-500 focus:bg-white transition"
                      />
                      {pollOptions.length > 2 && (
                        <button
                          type="button"
                          onClick={() => handleRemovePollOption(idx)}
                          className="p-1.5 text-slate-500 hover:text-rose-500"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>

                {pollOptions.length < 6 && (
                  <button
                    type="button"
                    onClick={handleAddPollOption}
                    className="mt-2 text-xs text-indigo-600 font-semibold hover:underline flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Thêm lựa chọn</span>
                  </button>
                )}
              </div>

              {/* Multiple choice toggle */}
              <div className="pt-2 border-t border-slate-100">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={pollIsMultiple}
                    onChange={(e) => setPollIsMultiple(e.target.checked)}
                    className="rounded text-indigo-600 focus:ring-indigo-500"
                  />
                  <span className="text-xs font-medium text-slate-700">Cho phép chọn nhiều phương án</span>
                </label>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreatePollModal(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-xl transition"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingPoll}
                  className="px-5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-xl transition shadow-sm disabled:opacity-50"
                >
                  {isSubmittingPoll ? 'Đang tạo...' : 'Tạo bình chọn'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 3: ADD MEMBERS TO EXISTING GROUP */}
      {showAddMemberModal && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-slate-100 animate-pop duration-150">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="font-bold text-base text-slate-900">Thêm thành viên vào nhóm</h3>
              <button
                onClick={() => setShowAddMemberModal(false)}
                className="p-1 text-slate-500 hover:text-slate-600 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="mt-4 space-y-3">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-500 absolute left-3 top-2.5" />
                <input
                  type="text"
                  placeholder="Tìm kiếm người dùng để thêm..."
                  value={addMemberSearchText}
                  onChange={(e) => handleSearchUsersToAdd(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 text-xs bg-slate-100 rounded-xl border-none focus:ring-2 focus:ring-indigo-500 focus:bg-white transition"
                />
              </div>

              {selectedMembersToAdd.length > 0 && (
                <div className="flex flex-wrap gap-1.5 p-1 bg-slate-50 rounded-xl">
                  {selectedMembersToAdd.map((m) => (
                    <span
                      key={m.id}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-700 text-xs font-semibold"
                    >
                      <span>{m.full_name}</span>
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedMembersToAdd(selectedMembersToAdd.filter((sm) => sm.id !== m.id))
                        }
                        className="hover:text-rose-600"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}

              <div className="max-h-56 overflow-y-auto space-y-1 divide-y divide-slate-100 border border-slate-100 rounded-xl p-1">
                {addMemberResults.length === 0 ? (
                  <p className="text-xs text-slate-500 text-center py-4">Không tìm thấy người dùng khả dụng.</p>
                ) : (
                  addMemberResults.map((u) => {
                    const isChecked = selectedMembersToAdd.some((sm) => sm.id === u.id);
                    return (
                      <div
                        key={u.id}
                        onClick={() => {
                          if (isChecked) {
                            setSelectedMembersToAdd(selectedMembersToAdd.filter((sm) => sm.id !== u.id));
                          } else {
                            setSelectedMembersToAdd([...selectedMembersToAdd, u]);
                          }
                        }}
                        className={`p-2 rounded-lg flex items-center justify-between cursor-pointer transition ${
                          isChecked ? 'bg-indigo-50' : 'hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <div className="w-7 h-7 rounded-full bg-indigo-100 text-indigo-700 flex items-center justify-center text-xs font-bold">
                            {u.full_name?.charAt(0) || 'U'}
                          </div>
                          <div>
                            <p className="text-xs font-semibold text-slate-800">{u.full_name}</p>
                            <p className="text-xs text-slate-500">{u.email}</p>
                          </div>
                        </div>
                        <div
                          className={`w-4 h-4 rounded flex items-center justify-center border ${
                            isChecked
                              ? 'bg-indigo-600 border-indigo-600 text-white'
                              : 'border-slate-300 bg-white'
                          }`}
                        >
                          {isChecked && <Check className="w-3 h-3" />}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddMemberModal(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-xl transition"
                >
                  Hủy
                </button>
                <button
                  type="button"
                  onClick={handleAddMembersSubmit}
                  disabled={selectedMembersToAdd.length === 0}
                  className="px-5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-xl transition shadow-sm disabled:opacity-50"
                >
                  Thêm vào nhóm
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <MediaLightbox media={viewerMedia} onClose={() => setViewerMedia(null)} />

      <ForwardMessageModal
        open={!!forwardingMessage}
        onClose={() => setForwardingMessage(null)}
        onForward={handleForwardToConversation}
      />

      {/* MODAL: HIDDEN CHATS */}
      {showHiddenChats && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-sm w-full p-6 shadow-2xl border border-slate-100 animate-pop duration-150">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="font-bold text-base text-slate-900">Đoạn chat đã ẩn</h3>
              <button
                onClick={() => setShowHiddenChats(false)}
                className="p-1 text-slate-500 hover:text-slate-600 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {hiddenChats.length > 0 && (
              <div className="relative mt-3">
                <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={hiddenChatSearch}
                  onChange={(e) => setHiddenChatSearch(e.target.value)}
                  placeholder="Tìm theo tên người dùng hoặc tên chat..."
                  className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  autoFocus
                />
              </div>
            )}

            <div className="mt-3 max-h-80 overflow-y-auto space-y-1.5">
              {hiddenChats.length === 0 ? (
                <p className="text-xs text-slate-500 text-center py-8">Không có đoạn chat nào đã ẩn.</p>
              ) : (
                (() => {
                  const filtered = hiddenChats.filter((c) =>
                    normalizeSearchText(c.title).includes(normalizeSearchText(hiddenChatSearch.trim()))
                  );
                  return filtered.length === 0 ? (
                    <p className="text-xs text-slate-500 text-center py-8">Không tìm thấy đoạn chat phù hợp.</p>
                  ) : (
                    filtered.map((c) => (
                      <button
                        key={c.id}
                        onClick={() => handleReopenHiddenChat(c)}
                        className="w-full flex items-center gap-2.5 p-2 rounded-xl hover:bg-indigo-50 transition text-left"
                      >
                        <div className="w-8 h-8 rounded-full bg-slate-100 text-slate-600 flex items-center justify-center text-xs font-bold flex-shrink-0 overflow-hidden">
                          {c.avatar_url ? <img src={c.avatar_url} alt="" className="w-full h-full object-cover" /> : c.title?.charAt(0) || 'U'}
                        </div>
                        <span className="text-xs font-semibold text-slate-700 truncate">{c.title}</span>
                      </button>
                    ))
                  );
                })()
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function MessagesPage() {
  return (
    <React.Suspense fallback={<div className="min-h-screen flex items-center justify-center text-sm text-slate-500">Đang tải tin nhắn...</div>}>
      <MessagesPageContent />
    </React.Suspense>
  );
}

/** Chặn theo đăng nhập/vai trò bằng AuthGate dùng chung. */
export default function GuardedMessagesPage(props: any) {
  return (
    <AuthGate>
      <MessagesPage {...props} />
    </AuthGate>
  );
}
