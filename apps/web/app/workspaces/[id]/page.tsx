'use client';

import './workspace-light.css';
import AuthGate from '../../../components/AuthGate';
import React, { useState, useEffect, useRef } from 'react';
import AiTutorPanel from '../../../components/ai/AiTutorPanel';
import { safeHref } from '../../../lib/safe-href';
import { useParams, useRouter } from 'next/navigation';
import { useAuth } from '../../../lib/auth-context';
import { useSocket } from '../../../lib/socket-context';
import { useModal } from '../../../lib/modal-context';
import { fetchCollabApi, uploadFileApi } from '../../../lib/api';
import MediaLightbox, { LightboxMedia } from '../../../components/MediaLightbox';
import Link from 'next/link';
import { notify } from '../../../lib/notify';
import {
  MessageSquare,
  Layout,
  FileText,
  CheckSquare,
  Users,
  Video,
  Link2,
  Phone,
  Sparkles,
  Send,
  Plus,
  Pin,
  Circle,
  Paperclip,
  Mic,
  Palette,
  Eraser,
  Square,
  Download,
  Share2,
  Trash2,
  CheckCircle2,
  Clock,
  AlertCircle,
  Award,
  BookOpen,
  ArrowLeft,
  X,
  Maximize2,
  Save,
  BarChart3,
  Image as ImageIcon,
  Film,
  Link as LinkIcon,
  ExternalLink,
  FolderOpen,
  MoreVertical,
  Copy,
  Check,
  CornerUpLeft,
  Forward,
  EyeOff,
  Pencil,
  Layers,
  UserPlus2,
  UserMinus,
  Shield,
} from 'lucide-react';
import ForwardMessageModal from '../../../components/ForwardMessageModal';
import { useEscapeClose } from '../../../components/ui/Overlay';
import { jitsiEmbedUrl } from '../../../lib/class-attendance';

const CHAT_EMOJI_LIST = ['👍', '❤️', '😂', '😮', '😢', '🔥'];

function WorkspaceDetailPage() {
  const params = useParams();
  const router = useRouter();
  const workspaceId = params.id as string;
  const { user } = useAuth();
  const { showConfirm, showAlert } = useModal();
  const {
    socket,
    isConnected,
    joinWorkspace,
    leaveWorkspace,
    sendMessage,
    sendTyping,
    pinMessage,
    deleteMessage,
    deleteMessageForMe,
    reactMessage,
    sendWhiteboardStroke,
    saveWhiteboardSnapshot,
    sendTaskStatusChange,
    sendCreateTask,
    sendUpdateTask,
    deleteTask,
    sendMeetingInitiate,
    castVote,
    reconnectCount,
  } = useSocket();

  const [workspace, setWorkspace] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [accessDenied, setAccessDenied] = useState(false);
  const [joinRequestSent, setJoinRequestSent] = useState(false);
  const [requestingJoin, setRequestingJoin] = useState(false);
  const [pendingMembers, setPendingMembers] = useState<any[]>([]);
  const [isManager, setIsManager] = useState(false);
  const [memberActionBusy, setMemberActionBusy] = useState<string | null>(null);
  const [showAddMemberModal, setShowAddMemberModal] = useState(false);
  useEscapeClose(showAddMemberModal, () => setShowAddMemberModal(false));
  const [addMemberIdentifier, setAddMemberIdentifier] = useState('');
  const [addingMember, setAddingMember] = useState(false);
  const [isSavingApprovalSetting, setIsSavingApprovalSetting] = useState(false);
  const [activeTab, setActiveTab] = useState<'chat' | 'whiteboard' | 'docs' | 'kanban' | 'polls' | 'media' | 'subgroups'>('chat');

  // Subgroups (#24)
  const [subgroups, setSubgroups] = useState<any[]>([]);
  const [loadingSubgroups, setLoadingSubgroups] = useState(false);
  const [showGenerateSubgroupsModal, setShowGenerateSubgroupsModal] = useState(false);
  useEscapeClose(showGenerateSubgroupsModal, () => setShowGenerateSubgroupsModal(false));
  const [generateGroupCount, setGenerateGroupCount] = useState('2');
  const [generateMaxSize, setGenerateMaxSize] = useState('4');
  const [generateMode, setGenerateMode] = useState<'auto' | 'manual'>('auto');
  const [generatingSubgroups, setGeneratingSubgroups] = useState(false);
  const [joiningSubgroupId, setJoiningSubgroupId] = useState<string | null>(null);
  const [showAddSubgroupModal, setShowAddSubgroupModal] = useState(false);
  useEscapeClose(showAddSubgroupModal, () => setShowAddSubgroupModal(false));
  const [addSubgroupSize, setAddSubgroupSize] = useState('4');
  const [addingSubgroup, setAddingSubgroup] = useState(false);

  // Chat states
  const [activeChannelId, setActiveChannelId] = useState<string | null>(null);
  const [messages, setMessages] = useState<any[]>([]);
  const [inputText, setInputText] = useState('');
  const [onlineMembers, setOnlineMembers] = useState<any[]>([]);
  const [replyingToMessage, setReplyingToMessage] = useState<any | null>(null);
  const [activeActionMenuMsgId, setActiveActionMenuMsgId] = useState<string | null>(null);
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);
  const [uploadingFile, setUploadingFile] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [pinnedMessagesList, setPinnedMessagesList] = useState<any[]>([]);
  const [showPinnedPanel, setShowPinnedPanel] = useState(false);
  useEscapeClose(showPinnedPanel, () => setShowPinnedPanel(false));
  const [viewerMedia, setViewerMedia] = useState<LightboxMedia | null>(null);
  const [highlightedMsgId, setHighlightedMsgId] = useState<string | null>(null);

  // Scroll a message into view (from the pinned banner/panel) and briefly highlight it so the
  // user can actually find it in a long feed, instead of just landing on the right spot blind.
  const scrollToMessage = (msgId: string) => {
    const el = document.getElementById(`msg-${msgId}`);
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setHighlightedMsgId(msgId);
    setTimeout(() => setHighlightedMsgId((prev) => (prev === msgId ? null : prev)), 2000);
  };
  const fileInputRef = useRef<HTMLInputElement>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);

  // Whiteboard states
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [isDrawing, setIsDrawing] = useState(false);
  const [wbTool, setWbTool] = useState<'pen' | 'eraser' | 'rect' | 'circle'>('pen');
  const [wbColor, setWbColor] = useState('#4f46e5');
  const [wbSize, setWbSize] = useState(3);
  const [wbSnapshotSaved, setWbSnapshotSaved] = useState(false);
  const wbAutoSaveTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wbImageInputRef = useRef<HTMLInputElement | null>(null);
  // Tracks which saved snapshot is currently painted on the canvas, so we don't redundantly
  // repaint (and lose in-progress local strokes) when our own save round-trips back to us.
  const wbLoadedSnapshotAtRef = useRef<string | null>(null);

  // Live Docs — a pasted Google Docs/Sheets/Slides link, not a custom text editor.
  // Google already handles realtime co-editing; we just embed it.
  const [activeNote, setActiveNote] = useState<any | null>(null);
  const [noteTitle, setNoteTitle] = useState('');
  const [docUrlInput, setDocUrlInput] = useState('');
  const [isEditingDocUrl, setIsEditingDocUrl] = useState(false);
  const [isSavingDoc, setIsSavingDoc] = useState(false);
  // Multiple linked documents (#9) — null selectedDocLinkId means "the primary doc_url".
  const [selectedDocLinkId, setSelectedDocLinkId] = useState<string | null>(null);
  const [showAddLinkForm, setShowAddLinkForm] = useState(false);
  const [newLinkTitle, setNewLinkTitle] = useState('');
  const [newLinkUrl, setNewLinkUrl] = useState('');
  const [addingLink, setAddingLink] = useState(false);

  // Media / files / links tab
  const [mediaTab, setMediaTab] = useState<'images' | 'videos' | 'files' | 'links' | null>(null);
  const [mediaItems, setMediaItems] = useState<any[]>([]);
  const [mediaCursor, setMediaCursor] = useState<string | null>(null);
  const [loadingMedia, setLoadingMedia] = useState(false);

  // Kanban states
  const [tasks, setTasks] = useState<any[]>([]);
  const [showAddTaskModal, setShowAddTaskModal] = useState(false);
  useEscapeClose(showAddTaskModal, () => setShowAddTaskModal(false));
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskPriority, setNewTaskPriority] = useState('MEDIUM');
  const [newTaskAssignee, setNewTaskAssignee] = useState('');
  const [editingTask, setEditingTask] = useState<any | null>(null);
  useEscapeClose(Boolean(editingTask), () => setEditingTask(null));
  const [editTaskTitle, setEditTaskTitle] = useState('');
  const [editTaskPriority, setEditTaskPriority] = useState('MEDIUM');
  const [editTaskAssignee, setEditTaskAssignee] = useState('');

  // Polls states
  const [polls, setPolls] = useState<any[]>([]);
  const [showCreatePollModal, setShowCreatePollModal] = useState(false);
  useEscapeClose(showCreatePollModal, () => setShowCreatePollModal(false));
  const [pollQuestion, setPollQuestion] = useState('');
  const [pollOptions, setPollOptions] = useState<string[]>(['', '']);
  const [pollIsMultiple, setPollIsMultiple] = useState(false);
  const [isSubmittingPoll, setIsSubmittingPoll] = useState(false);

  // Jitsi Meet modal
  const [showJitsiModal, setShowJitsiModal] = useState(false);
  // Màn < xl: panel đóng góp mở dạng ngăn kéo để Kanban/bảng trắng có đủ chỗ.
  const [showContribution, setShowContribution] = useState(false);
  useEscapeClose(showJitsiModal, () => setShowJitsiModal(false));

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const messagesContainerRef = useRef<HTMLDivElement>(null);

  // Typing indicator state for chat
  const [typingUser, setTypingUser] = useState<string | null>(null);
  const typingTimeoutRef = useRef<any>(null);

  // Prevent window scroll on workspace page
  useEffect(() => {
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = originalOverflow;
    };
  }, []);

  // 1. Fetch Workspace data
  useEffect(() => {
    if (!workspaceId || !user) return;

    loadWorkspace();
    joinWorkspace(workspaceId);

    return () => {
      leaveWorkspace(workspaceId);
    };
  }, [workspaceId, user]);

  const loadWorkspace = async () => {
    setLoading(true);
    setAccessDenied(false);
    try {
      const res = await fetchCollabApi(`/api/workspaces/${workspaceId}`);
      if (res.success && res.data) {
        setWorkspace(res.data);
        setTasks(res.data.tasks || []);

        const defaultChannel = res.data.channels?.[0]?.id;
        if (defaultChannel) {
          setActiveChannelId(defaultChannel);
          loadChannelMessages(defaultChannel);
        }

        const initialNote = res.data.notes?.[0];
        if (initialNote) {
          setActiveNote(initialNote);
          setNoteTitle(initialNote.title);
          setDocUrlInput(initialNote.doc_url || '');
        }

        const managerFlag =
          user?.role === 'ADMIN' ||
          res.data.created_by === user?.id ||
          res.data.course?.instructor_id === user?.id ||
          res.data.members?.some((m: any) => m.user_id === user?.id && (m.role === 'OWNER' || m.role === 'DEPUTY'));
        setIsManager(!!managerFlag);
        if (managerFlag) {
          loadPendingMembers();
        }

        loadPolls();
      }
    } catch (err: any) {
      const denied = err?.message?.includes('không có quyền') || err?.message?.toLowerCase().includes('access denied');
      // Chưa là thành viên là trạng thái bình thường (hiện màn "Yêu cầu tham gia"), không ghi lỗi ra console.
      if (!denied) console.error(err);
      if (denied) {
        setAccessDenied(true);
        // Đã gửi yêu cầu trước đó: hiện trạng thái chờ duyệt thay vì nút gửi lại.
        if (err?.message?.includes('chờ duyệt')) setJoinRequestSent(true);
      }
    } finally {
      setLoading(false);
    }
  };

  const loadPendingMembers = async () => {
    try {
      const res = await fetchCollabApi(`/api/workspaces/${workspaceId}/members/pending`);
      if (res.success) setPendingMembers(res.data || []);
    } catch (err) {
      // Non-critical: manager-only panel
    }
  };

  const handleRequestToJoin = async () => {
    setRequestingJoin(true);
    try {
      const res = await fetchCollabApi(`/api/workspaces/${workspaceId}/join-requests`, { method: 'POST' });
      if (res.success) {
        setJoinRequestSent(true);
        if (!res.pendingApproval) {
          // Auto-approved (workspace doesn't require approval) — reload to enter directly
          loadWorkspace();
        }
      }
    } catch (err: any) {
      alert(err.message || 'Không thể gửi yêu cầu tham gia.');
    } finally {
      setRequestingJoin(false);
    }
  };

  const handleAddMemberSubmit = async () => {
    if (!addMemberIdentifier.trim()) return;
    setAddingMember(true);
    try {
      const res = await fetchCollabApi(`/api/workspaces/${workspaceId}/members`, {
        method: 'POST',
        body: JSON.stringify({ identifier: addMemberIdentifier.trim() }),
      });
      if (res.success) {
        setAddMemberIdentifier('');
        setShowAddMemberModal(false);
        if (res.pendingApproval) {
          showAlert({ message: 'Đã gửi yêu cầu — đang chờ Nhóm trưởng/Nhóm phó duyệt.', type: 'info' });
        } else {
          loadWorkspace();
        }
      }
    } catch (err: any) {
      showAlert({ message: err.message || 'Không thể thêm thành viên.', type: 'error' });
    } finally {
      setAddingMember(false);
    }
  };

  const loadSubgroups = async () => {
    setLoadingSubgroups(true);
    try {
      const res = await fetchCollabApi(`/api/workspaces/${workspaceId}/subgroups`);
      if (res.success) setSubgroups(res.data || []);
    } catch (err) {
      console.error(err);
    } finally {
      setLoadingSubgroups(false);
    }
  };

  const handleGenerateSubgroups = async () => {
    const groupCount = parseInt(generateGroupCount, 10);
    const size = parseInt(generateMaxSize, 10);
    if (!groupCount || groupCount < 1 || !size || size < 1) return;
    setGeneratingSubgroups(true);
    try {
      const res = await fetchCollabApi(`/api/workspaces/${workspaceId}/subgroups/generate`, {
        method: 'POST',
        body: JSON.stringify({ groupCount, maxMembersPerGroup: size, mode: generateMode }),
      });
      if (res.success) {
        setSubgroups(res.data || []);
        setShowGenerateSubgroupsModal(false);
      } else {
        showAlert({ message: res.message || 'Không thể chia nhóm nhỏ.', type: 'error' });
      }
    } catch (err: any) {
      showAlert({ message: err.message || 'Không thể chia nhóm nhỏ.', type: 'error' });
    } finally {
      setGeneratingSubgroups(false);
    }
  };

  const handleAddSubgroup = async () => {
    const size = parseInt(addSubgroupSize, 10);
    if (!size || size < 1) return;
    setAddingSubgroup(true);
    try {
      const res = await fetchCollabApi(`/api/workspaces/${workspaceId}/subgroups`, {
        method: 'POST',
        body: JSON.stringify({ maxMembersPerGroup: size }),
      });
      if (res.success) {
        setSubgroups(res.data || []);
        setShowAddSubgroupModal(false);
      } else {
        showAlert({ message: res.message || 'Không thể thêm nhóm nhỏ.', type: 'error' });
      }
    } catch (err: any) {
      showAlert({ message: err.message || 'Không thể thêm nhóm nhỏ.', type: 'error' });
    } finally {
      setAddingSubgroup(false);
    }
  };

  const handleDeleteAllSubgroups = async () => {
    if (!(await showConfirm({ message: 'Xóa toàn bộ nhóm nhỏ? Thành viên sẽ được đưa về Không gian chung.', type: 'danger' }))) return;
    try {
      const res = await fetchCollabApi(`/api/workspaces/${workspaceId}/subgroups`, { method: 'DELETE' });
      if (res.success) setSubgroups([]);
    } catch (err: any) {
      showAlert({ message: err.message || 'Không thể xóa nhóm nhỏ.', type: 'error' });
    }
  };

  const handleJoinSubgroup = async (subgroupId: string, subgroupName: string) => {
    // Switching away from a subgroup you're already in auto-leaves it server-side — confirm
    // first so it's never a silent accident.
    const currentGroup = subgroups.find((sg) => sg.id !== subgroupId && sg.members?.some((m: any) => m.user_id === user?.id));
    if (currentGroup) {
      const confirmed = await showConfirm({
        message: `Bạn đang ở nhóm "${currentGroup.name}". Chuyển sang nhóm "${subgroupName}" sẽ tự động rời khỏi nhóm hiện tại. Bạn có chắc muốn chuyển nhóm?`,
        type: 'warning',
      });
      if (!confirmed) return;
    }

    setJoiningSubgroupId(subgroupId);
    try {
      const res = await fetchCollabApi(`/api/workspaces/${workspaceId}/subgroups/${subgroupId}/join`, { method: 'POST' });
      if (res.success) {
        loadSubgroups();
      } else {
        showAlert({ message: res.message || 'Không thể tham gia nhóm nhỏ.', type: 'error' });
      }
    } catch (err: any) {
      showAlert({ message: err.message || 'Không thể tham gia nhóm nhỏ.', type: 'error' });
    } finally {
      setJoiningSubgroupId(null);
    }
  };

  const handleLeaveSubgroup = async (subgroupId: string, subgroupName: string) => {
    const confirmed = await showConfirm({
      message: `Bạn có chắc muốn rời khỏi nhóm "${subgroupName}"?`,
      type: 'warning',
    });
    if (!confirmed) return;

    try {
      const res = await fetchCollabApi(`/api/workspaces/${workspaceId}/subgroups/${subgroupId}/leave`, { method: 'POST' });
      if (res.success) loadSubgroups();
    } catch (err: any) {
      showAlert({ message: err.message || 'Không thể rời nhóm nhỏ.', type: 'error' });
    }
  };

  const handleApproveMember = async (targetUserId: string) => {
    try {
      const res = await fetchCollabApi(`/api/workspaces/${workspaceId}/members/${targetUserId}/approve`, { method: 'POST' });
      if (res.success) {
        setPendingMembers((prev) => prev.filter((m) => m.user_id !== targetUserId));
        loadWorkspace();
      }
    } catch (err: any) {
      alert(err.message || 'Không thể duyệt thành viên.');
    }
  };

  const handleToggleApprovalRequired = async (checked: boolean) => {
    setIsSavingApprovalSetting(true);
    try {
      const res = await fetchCollabApi(`/api/workspaces/${workspaceId}/settings`, {
        method: 'PUT',
        body: JSON.stringify({ isApprovalRequired: checked }),
      });
      if (res.success) {
        setWorkspace((prev: any) => (prev ? { ...prev, is_approval_required: checked } : prev));
      }
    } catch (err: any) {
      alert(err.message || 'Không thể cập nhật cài đặt nhóm.');
    } finally {
      setIsSavingApprovalSetting(false);
    }
  };

  const handleRejectMember = async (targetUserId: string) => {
    try {
      const res = await fetchCollabApi(`/api/workspaces/${workspaceId}/members/${targetUserId}/reject`, { method: 'POST' });
      if (res.success) {
        setPendingMembers((prev) => prev.filter((m) => m.user_id !== targetUserId));
      }
    } catch (err: any) {
      alert(err.message || 'Không thể từ chối thành viên.');
    }
  };

  const handleChangeMemberRole = async (targetUserId: string, role: string) => {
    setMemberActionBusy(targetUserId);
    try {
      const res = await fetchCollabApi(`/api/workspaces/${workspaceId}/members/${targetUserId}/role`, {
        method: 'PUT',
        body: JSON.stringify({ role }),
      });
      if (res.success) {
        setWorkspace((prev: any) =>
          prev
            ? { ...prev, members: (prev.members || []).map((m: any) => (m.user_id === targetUserId ? { ...m, role } : m)) }
            : prev
        );
      } else {
        showAlert({ message: res.message || 'Không thể thay đổi vai trò.', type: 'error' });
      }
    } catch (err: any) {
      showAlert({ message: err.message || 'Không thể thay đổi vai trò.', type: 'error' });
    } finally {
      setMemberActionBusy(null);
    }
  };

  const handleRemoveWorkspaceMember = async (targetUserId: string) => {
    if (!(await showConfirm({ message: 'Xóa thành viên này khỏi Không gian học tập?', type: 'warning' }))) return;
    setMemberActionBusy(targetUserId);
    try {
      const res = await fetchCollabApi(`/api/workspaces/${workspaceId}/members/${targetUserId}`, { method: 'DELETE' });
      if (res.success) {
        setWorkspace((prev: any) =>
          prev ? { ...prev, members: (prev.members || []).filter((m: any) => m.user_id !== targetUserId) } : prev
        );
      } else {
        showAlert({ message: res.message || 'Không thể xóa thành viên.', type: 'error' });
      }
    } catch (err: any) {
      showAlert({ message: err.message || 'Không thể xóa thành viên.', type: 'error' });
    } finally {
      setMemberActionBusy(null);
    }
  };

  const loadPolls = async () => {
    try {
      const res = await fetchCollabApi(`/api/workspaces/${workspaceId}/polls`);
      if (res.success) setPolls(res.data || []);
    } catch (err) {
      // Non-critical
    }
  };

  const handleAddPollOption = () => {
    if (pollOptions.length < 6) setPollOptions([...pollOptions, '']);
  };

  const handlePollOptionChange = (index: number, value: string) => {
    const updated = [...pollOptions];
    updated[index] = value;
    setPollOptions(updated);
  };

  const handleRemovePollOption = (index: number) => {
    if (pollOptions.length > 2) setPollOptions(pollOptions.filter((_, i) => i !== index));
  };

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
      const res = await fetchCollabApi(`/api/workspaces/${workspaceId}/polls`, {
        method: 'POST',
        body: JSON.stringify({
          question: pollQuestion.trim(),
          options: cleanOptions,
          is_multiple_choice: pollIsMultiple,
        }),
      });

      if (res.success) {
        setPolls((prev) => [res.data, ...prev]);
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

  const handleVotePoll = (pollId: string, optionId: string) => {
    castVote({ pollId, optionId, workspaceId });
  };

  // Kết nối lại sau khi rớt mạng: tải bù nhóm (task, ghi chú) và tin của kênh đang mở.
  useEffect(() => {
    if (!reconnectCount) return;
    void loadWorkspace();
    if (activeChannelId) void loadChannelMessages(activeChannelId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reconnectCount]);

  const loadChannelMessages = async (channelId: string) => {
    try {
      const res = await fetchCollabApi(`/api/workspaces/${workspaceId}/channels/${channelId}/messages`);
      if (res.success) {
        setMessages(res.data);
      }
    } catch (err) {
      console.error(err);
    }
    fetchCollabApi(`/api/workspaces/${workspaceId}/channels/${channelId}/pinned-messages`)
      .then((res) => res.success && setPinnedMessagesList(res.data || []))
      .catch(() => {});
  };

  // Pinned message for the top banner — always the most recently pinned (pinned_at desc).
  const pinnedMessage = pinnedMessagesList.find((m) => !m.is_deleted) || null;

  // Chat message actions (mirrors apps/web/app/messages/page.tsx)
  const handlePinMessage = (msgId: string) => {
    setActiveActionMenuMsgId(null);
    const msg = messages.find((m) => m.id === msgId);
    pinMessage({ messageId: msgId, isPinned: !msg?.is_pinned, workspaceId });
  };

  const handleDeleteMessage = async (msgId: string) => {
    setActiveActionMenuMsgId(null);
    if (!(await showConfirm({ message: 'Bạn có chắc chắn muốn thu hồi tin nhắn này không?', type: 'danger' }))) return;
    deleteMessage({ messageId: msgId, workspaceId });
  };

  // Delete for me only — unlike recall above, this never touches other members' view, so it's
  // available on any message (not just my own) and applies instantly since there's no broadcast
  // to wait on.
  const handleDeleteMessageForMe = async (msgId: string) => {
    setActiveActionMenuMsgId(null);
    if (!(await showConfirm({ message: 'Xóa tin nhắn này chỉ ở phía bạn? Người khác vẫn thấy bình thường.', type: 'warning' }))) return;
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

  const handleReactMessage = (msgId: string, emoji: string) => {
    reactMessage({ messageId: msgId, emoji, workspaceId });
  };

  const handleCopyMessage = (msgId: string, text: string) => {
    navigator.clipboard.writeText(text).then(() => {
      setCopiedMsgId(msgId);
      setTimeout(() => setCopiedMsgId(null), 1500);
    });
  };

  // Upload attachment (image/file)
  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !activeChannelId) return;

    setUploadingFile(true);
    try {
      const uploadRes = await uploadFileApi(file);
      await sendMessage({
        workspaceId,
        channelId: activeChannelId,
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
            workspaceId,
            channelId: activeChannelId!,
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

  // 2. Realtime Socket listeners
  useEffect(() => {
    if (!socket || !workspaceId) return;

    const handleNewMessage = (msg: any) => {
      if (msg.workspace_id !== workspaceId) return;
      setMessages((prev) => {
        if (prev.some((m) => m.id === msg.id)) return prev;
        // Tin của chính mình đang hiện tạm (pending) → thay bằng bản thật thay vì thêm dòng trùng.
        const pendingIndex = prev.findIndex((m) => m.pending && m.user_id === msg.user_id && m.message === msg.message);
        if (pendingIndex >= 0) {
          const next = [...prev];
          next[pendingIndex] = msg;
          return next;
        }
        return [...prev, msg];
      });
    };

    const handleMessagePinnedBanner = (data: any) => {
      if (data.workspaceId !== workspaceId) return;
      setMessages((prev) =>
        prev.map((m) => (m.id === data.id ? { ...m, is_pinned: data.is_pinned, pinned_at: data.pinned_at, pinned_by: data.pinned_by } : m))
      );
      setPinnedMessagesList((prev) => {
        if (data.is_pinned) {
          if (prev.some((p) => p.id === data.id)) return prev.map((p) => (p.id === data.id ? data : p));
          return [data, ...prev];
        }
        return prev.filter((p) => p.id !== data.id);
      });
    };

    const handleMessageDeleted = (data: { messageId: string; workspaceId: string | null }) => {
      if (data.workspaceId !== workspaceId) return;
      setMessages((prev) =>
        prev.map((m) => (m.id === data.messageId ? { ...m, is_deleted: true, message: 'Tin nhắn đã bị thu hồi' } : m))
      );
      setPinnedMessagesList((prev) => prev.filter((p) => p.id !== data.messageId));
    };

    const handleReactionUpdated = (data: { messageId: string; reactions: any; workspaceId: string | null }) => {
      if (data.workspaceId !== workspaceId) return;
      setMessages((prev) => prev.map((m) => (m.id === data.messageId ? { ...m, reactions: data.reactions } : m)));
    };

    const handleStrokeBroadcast = (data: any) => {
      if (data.userId !== user?.id && canvasRef.current) {
        drawRemoteStroke(data.stroke);
      }
    };

    // Someone else saved the whiteboard while we're both looking at it — pick up their
    // snapshot live instead of only seeing it on next reload. The server broadcasts this via
    // socket.to() (not io.to()), which already excludes the saving socket itself, so no need
    // to filter by user here — doing so would wrongly suppress the update if the same account
    // has the board open in a second tab, since that's a different socket.
    const handleSnapshotPersisted = (updatedCanvas: any) => {
      const image = updatedCanvas?.canvas_data?.image;
      if (!image) return;
      wbLoadedSnapshotAtRef.current = updatedCanvas?.canvas_data?.savedAt || null;
      loadImageOntoCanvas(image);
    };

    const handleTaskMoved = (task: any) => {
      setTasks((prev) => prev.map((t) => (t.id === task.id ? task : t)));
    };

    const handleTaskCreated = (task: any) => {
      setTasks((prev) => {
        if (prev.some((t) => t.id === task.id)) return prev.map((t) => (t.id === task.id ? task : t));
        // Bản broadcast của chính mình có thể tới trước phản hồi: thay thẻ tạm cùng tiêu đề.
        const pendingIndex = prev.findIndex((t) => t.pending && t.title === task.title);
        if (pendingIndex >= 0) return prev.map((t, index) => (index === pendingIndex ? task : t));
        return [...prev, task];
      });
    };

    const handleTaskUpdated = (task: any) => {
      setTasks((prev) => prev.map((t) => (t.id === task.id ? task : t)));
    };

    const handleTaskDeleted = (data: { taskId: string }) => {
      setTasks((prev) => prev.filter((t) => t.id !== data.taskId));
    };

    const handlePresence = (data: any) => {
      if (data.status === 'ONLINE') {
        setOnlineMembers((prev) => {
          if (!prev.some((m) => m.id === data.user.id)) return [...prev, data.user];
          return prev;
        });
      } else {
        setOnlineMembers((prev) => prev.filter((m) => m.id !== data.userId));
      }
    };

    // FIX: conversationId now included in typing payload
    const handleTypingStatus = (data: any) => {
      if (data.workspaceId === workspaceId) {
        if (data.isTyping && data.userId !== user?.id) {
          setTypingUser(data.userName);
          if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
          typingTimeoutRef.current = setTimeout(() => setTypingUser(null), 3000);
        } else if (!data.isTyping && data.userId !== user?.id) {
          setTypingUser(null);
        }
      }
    };

    const handleMemberAdded = (member: any) => {
      setWorkspace((prev: any) => {
        if (!prev || prev.id !== (member.workspace_id || workspaceId)) return prev;
        if (prev.members?.some((m: any) => m.user_id === member.user_id)) return prev;
        return { ...prev, members: [...(prev.members || []), member] };
      });
      setPendingMembers((prev) => prev.filter((m) => m.user_id !== member.user_id));
    };

    const handleMemberRemoved = (data: { workspaceId: string; userId: string }) => {
      if (data.workspaceId !== workspaceId) return;
      setWorkspace((prev: any) =>
        prev ? { ...prev, members: (prev.members || []).filter((m: any) => m.user_id !== data.userId) } : prev
      );
    };

    // Role changes made from either this page or the linked group chat on /messages both
    // emit here, so the two stay in sync live regardless of which side triggered the change.
    const handleMemberRoleChanged = (member: any) => {
      const memberWorkspaceId = member.workspace_id || workspaceId;
      if (memberWorkspaceId !== workspaceId) return;
      setWorkspace((prev: any) =>
        prev
          ? { ...prev, members: (prev.members || []).map((m: any) => (m.user_id === member.user_id ? { ...m, role: member.role } : m)) }
          : prev
      );
    };

    const handlePollCreated = (poll: any) => {
      setPolls((prev) => (prev.some((p) => p.id === poll.id) ? prev : [poll, ...prev]));
    };

    const handlePollResultsUpdated = (data: { poll: any }) => {
      if (!data?.poll) return;
      setPolls((prev) => prev.map((p) => (p.id === data.poll.id ? data.poll : p)));
    };

    // Live Docs link changes from other members — keep the embed in sync without a refresh.
    const handleNoteUpdated = (note: any) => {
      setActiveNote((prev: any) => {
        if (!prev || prev.id !== note.id) return prev;
        setNoteTitle(note.title);
        setDocUrlInput(note.doc_url || '');
        return note;
      });
    };

    const handleNoteLinkAdded = (data: { noteId: string; link: any }) => {
      setActiveNote((prev: any) =>
        prev && prev.id === data.noteId ? { ...prev, links: [...(prev.links || []), data.link] } : prev
      );
    };

    const handleNoteLinkRemoved = (data: { noteId: string; linkId: string }) => {
      setActiveNote((prev: any) =>
        prev && prev.id === data.noteId ? { ...prev, links: (prev.links || []).filter((l: any) => l.id !== data.linkId) } : prev
      );
      setSelectedDocLinkId((prev) => (prev === data.linkId ? null : prev));
    };

    const handleSubgroupsGenerated = (data: any[]) => setSubgroups(data || []);
    const handleSubgroupsCleared = () => setSubgroups([]);
    const handleSubgroupMembershipChanged = () => loadSubgroups();

    socket.on('new_message', handleNewMessage);
    socket.on('message_pinned_banner', handleMessagePinnedBanner);
    socket.on('message_deleted', handleMessageDeleted);
    socket.on('message_reaction_updated', handleReactionUpdated);
    socket.on('wb_stroke_broadcast', handleStrokeBroadcast);
    socket.on('wb_snapshot_persisted', handleSnapshotPersisted);
    socket.on('task_moved_column', handleTaskMoved);
    socket.on('task_created_sync', handleTaskCreated);
    socket.on('task_updated', handleTaskUpdated);
    socket.on('task_deleted', handleTaskDeleted);
    socket.on('member_presence_update', handlePresence);
    socket.on('user_typing_status', handleTypingStatus);
    socket.on('member_added', handleMemberAdded);
    socket.on('member_removed', handleMemberRemoved);
    socket.on('member_role_changed', handleMemberRoleChanged);
    socket.on('poll_created', handlePollCreated);
    socket.on('poll_results_updated', handlePollResultsUpdated);
    socket.on('note_updated', handleNoteUpdated);
    socket.on('note_link_added', handleNoteLinkAdded);
    socket.on('note_link_removed', handleNoteLinkRemoved);
    socket.on('subgroups_generated', handleSubgroupsGenerated);
    socket.on('subgroups_cleared', handleSubgroupsCleared);
    socket.on('subgroup_membership_changed', handleSubgroupMembershipChanged);

    return () => {
      socket.off('new_message', handleNewMessage);
      socket.off('message_pinned_banner', handleMessagePinnedBanner);
      socket.off('message_deleted', handleMessageDeleted);
      socket.off('message_reaction_updated', handleReactionUpdated);
      socket.off('wb_stroke_broadcast', handleStrokeBroadcast);
      socket.off('wb_snapshot_persisted', handleSnapshotPersisted);
      socket.off('task_moved_column', handleTaskMoved);
      socket.off('task_created_sync', handleTaskCreated);
      socket.off('task_updated', handleTaskUpdated);
      socket.off('task_deleted', handleTaskDeleted);
      socket.off('member_presence_update', handlePresence);
      socket.off('user_typing_status', handleTypingStatus);
      socket.off('member_added', handleMemberAdded);
      socket.off('member_removed', handleMemberRemoved);
      socket.off('member_role_changed', handleMemberRoleChanged);
      socket.off('poll_created', handlePollCreated);
      socket.off('poll_results_updated', handlePollResultsUpdated);
      socket.off('note_updated', handleNoteUpdated);
      socket.off('note_link_added', handleNoteLinkAdded);
      socket.off('note_link_removed', handleNoteLinkRemoved);
      socket.off('subgroups_generated', handleSubgroupsGenerated);
      socket.off('subgroups_cleared', handleSubgroupsCleared);
      socket.off('subgroup_membership_changed', handleSubgroupMembershipChanged);
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    };
  }, [socket, workspaceId, user]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  // 3. Chat Actions
  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputText.trim() || !activeChannelId) return;

    const text = inputText.trim();
    setInputText('');
    sendTyping({ workspaceId, isTyping: false });

    // Hiện tin ngay (mờ, "Đang gửi…") thay vì chờ server phát lại 2–3 giây; xác nhận xong thì thay bằng tin thật.
    const tempId = `tmp-${Date.now()}`;
    setMessages((prev) => [
      ...prev,
      {
        id: tempId,
        pending: true,
        type: 'TEXT',
        workspace_id: workspaceId,
        channel_id: activeChannelId,
        message: text,
        user_id: user?.id,
        user: { id: user?.id, full_name: user?.full_name, avatar_url: user?.avatar_url, role: user?.role },
        reactions: {},
        created_at: new Date().toISOString(),
      },
    ]);

    try {
      const saved = await sendMessage({
        workspaceId,
        channelId: activeChannelId,
        message: text,
        replyToId: replyingToMessage?.id,
      });
      setMessages((prev) =>
        saved?.id && !prev.some((m) => m.id === saved.id)
          ? prev.map((m) => (m.id === tempId ? saved : m))
          : prev.filter((m) => m.id !== tempId)
      );
      setReplyingToMessage(null);
    } catch (err: any) {
      console.error(err);
      setMessages((prev) => prev.filter((m) => m.id !== tempId));
      setInputText(text);
      notify.error(err?.message || 'Không gửi được tin nhắn.');
    }
  };

  const handleChatInputChange = (val: string) => {
    setInputText(val);
    sendTyping({ workspaceId, isTyping: true });
    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    typingTimeoutRef.current = setTimeout(() => {
      sendTyping({ workspaceId, isTyping: false });
    }, 2000);
  };

  // 4. Whiteboard Canvas Drawing Logic
  // The canvas's drawing buffer (width/height attrs, 1600x1000) is almost never the same size
  // as its on-screen CSS box (it's stretched/shrunk to fill the container) — a raw
  // clientX/clientY offset from getBoundingClientRect() is in CSS pixels, so it has to be
  // rescaled into buffer-pixel space or the stroke lands somewhere else entirely from the
  // cursor, worse the further the two sizes diverge.
  const getCanvasPoint = (e: React.MouseEvent<HTMLCanvasElement>, canvas: HTMLCanvasElement) => {
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  };

  const startDrawing = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const { x, y } = getCanvasPoint(e, canvas);

    ctx.beginPath();
    ctx.moveTo(x, y);
    setIsDrawing(true);

    sendWhiteboardStroke(workspaceId, { type: 'start', x, y, color: wbColor, size: wbSize, tool: wbTool });
  };

  const draw = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!isDrawing) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const { x, y } = getCanvasPoint(e, canvas);

    ctx.lineWidth = wbTool === 'eraser' ? wbSize * 3 : wbSize;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = wbTool === 'eraser' ? '#ffffff' : wbColor;

    ctx.lineTo(x, y);
    ctx.stroke();

    sendWhiteboardStroke(workspaceId, { type: 'draw', x, y, color: wbColor, size: wbSize, tool: wbTool });
  };

  const stopDrawing = () => {
    if (!isDrawing) return;
    setIsDrawing(false);
    sendWhiteboardStroke(workspaceId, { type: 'end' });
    scheduleWhiteboardAutoSave();
  };

  const drawRemoteStroke = (stroke: any) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    if (stroke.type === 'start') {
      ctx.beginPath();
      ctx.moveTo(stroke.x, stroke.y);
    } else if (stroke.type === 'draw') {
      ctx.lineWidth = stroke.tool === 'eraser' ? stroke.size * 3 : stroke.size;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = stroke.tool === 'eraser' ? '#ffffff' : stroke.color;
      ctx.lineTo(stroke.x, stroke.y);
      ctx.stroke();
    }
  };

  const clearCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    // Clearing is a discrete action, not a mid-stroke event — persist it immediately (not
    // debounced) so it doesn't come back for the next person who opens the tab.
    handleSaveWhiteboard();
  };

  // Paints a saved snapshot (data URL) onto the canvas. Used both to restore the last save when
  // opening the tab and to pick up a snapshot someone else just saved while we're both looking
  // at it live.
  const loadImageOntoCanvas = (dataUrl: string) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const img = new Image();
    img.onload = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    };
    img.src = dataUrl;
  };

  const handleSaveWhiteboard = async (silent = false) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dataUrl = canvas.toDataURL();
    try {
      const savedAt = new Date().toISOString();
      await saveWhiteboardSnapshot(workspaceId, { image: dataUrl, savedAt });
      wbLoadedSnapshotAtRef.current = savedAt;
      if (!silent) {
        setWbSnapshotSaved(true);
        setTimeout(() => setWbSnapshotSaved(false), 2500);
      }
    } catch (err) {
      console.error(err);
    }
  };

  // Debounced auto-save — fires ~1s after the last stroke ends, so work survives navigating
  // away or another member opening the board without anyone remembering to click "Lưu".
  const scheduleWhiteboardAutoSave = () => {
    if (wbAutoSaveTimeoutRef.current) clearTimeout(wbAutoSaveTimeoutRef.current);
    wbAutoSaveTimeoutRef.current = setTimeout(() => {
      handleSaveWhiteboard(true);
    }, 1000);
  };

  const handleInsertWhiteboardImage = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        // Fit within a reasonable box, centered, without stretching the aspect ratio.
        const maxW = canvas.width * 0.5;
        const maxH = canvas.height * 0.5;
        const scale = Math.min(maxW / img.width, maxH / img.height, 1);
        const w = img.width * scale;
        const h = img.height * scale;
        const x = (canvas.width - w) / 2;
        const y = (canvas.height - h) / 2;
        ctx.drawImage(img, x, y, w, h);
        scheduleWhiteboardAutoSave();
      };
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  };

  // Restore the last saved drawing when opening the Whiteboard tab (or when the workspace's
  // canvas data first loads) — without this the canvas always starts blank, so a save from a
  // previous session (or from someone else) never actually shows up.
  useEffect(() => {
    if (activeTab !== 'whiteboard') return;
    const savedAt = workspace?.canvas?.canvas_data?.savedAt || null;
    const image = workspace?.canvas?.canvas_data?.image;
    if (!image || wbLoadedSnapshotAtRef.current === savedAt) return;
    wbLoadedSnapshotAtRef.current = savedAt;
    loadImageOntoCanvas(image);
  }, [activeTab, workspace?.canvas?.canvas_data]);

  // Switch tabs through here (instead of calling setActiveTab directly) so leaving the
  // Whiteboard tab always flushes a pending debounced auto-save first — a useEffect cleanup
  // would run too late, after the <canvas> has already been unmounted by the tab switch.
  const changeTab = (tab: typeof activeTab) => {
    if (activeTab === 'whiteboard' && tab !== 'whiteboard' && wbAutoSaveTimeoutRef.current) {
      clearTimeout(wbAutoSaveTimeoutRef.current);
      wbAutoSaveTimeoutRef.current = null;
      handleSaveWhiteboard(true);
    }
    setActiveTab(tab);
  };

  // Live Docs — save the note title and/or the pasted Google Docs/Sheets/Slides link.
  const handleSaveDocTitle = async () => {
    if (!activeNote) return;
    try {
      const res = await fetchCollabApi(`/api/workspaces/${workspaceId}/notes/${activeNote.id}`, {
        method: 'PUT',
        body: JSON.stringify({ title: noteTitle }),
      });
      if (res.success) setActiveNote((prev: any) => (prev ? { ...prev, title: res.data.title } : prev));
    } catch (err) {
      console.error(err);
    }
  };

  const handleSaveDocUrl = async () => {
    if (!activeNote) return;
    setIsSavingDoc(true);
    try {
      const res = await fetchCollabApi(`/api/workspaces/${workspaceId}/notes/${activeNote.id}`, {
        method: 'PUT',
        body: JSON.stringify({ doc_url: docUrlInput.trim() }),
      });
      if (res.success) {
        setActiveNote(res.data);
        setIsEditingDocUrl(false);
      } else {
        alert(res.message || 'Không thể lưu liên kết tài liệu.');
      }
    } catch (err: any) {
      alert(err.message || 'Không thể lưu liên kết tài liệu.');
    } finally {
      setIsSavingDoc(false);
    }
  };

  const handleAddDocLink = async () => {
    if (!activeNote || !newLinkUrl.trim()) return;
    setAddingLink(true);
    try {
      const res = await fetchCollabApi(`/api/workspaces/${workspaceId}/notes/${activeNote.id}/links`, {
        method: 'POST',
        body: JSON.stringify({ title: newLinkTitle.trim(), docUrl: newLinkUrl.trim() }),
      });
      if (res.success) {
        // Don't append res.data here — the server also broadcasts note_link_added to this
        // same workspace room (handleNoteLinkAdded), which would double the entry since this
        // client is in that room too. Just track the id so it gets auto-selected once the
        // broadcast lands.
        setSelectedDocLinkId(res.data.id);
        setNewLinkTitle('');
        setNewLinkUrl('');
        setShowAddLinkForm(false);
      }
    } catch (err: any) {
      showAlert({ message: err.message || 'Không thể thêm liên kết.', type: 'error' });
    } finally {
      setAddingLink(false);
    }
  };

  const handleDeleteDocLink = async (linkId: string) => {
    if (!activeNote) return;
    if (!(await showConfirm({ message: 'Xóa liên kết tài liệu này?', type: 'danger' }))) return;
    try {
      const res = await fetchCollabApi(`/api/workspaces/${workspaceId}/notes/${activeNote.id}/links/${linkId}`, { method: 'DELETE' });
      if (res.success) {
        setActiveNote((prev: any) => (prev ? { ...prev, links: (prev.links || []).filter((l: any) => l.id !== linkId) } : prev));
        if (selectedDocLinkId === linkId) setSelectedDocLinkId(null);
      }
    } catch (err: any) {
      showAlert({ message: err.message || 'Không thể xóa liên kết.', type: 'error' });
    }
  };

  // Turn a normal Google Docs/Sheets/Slides "edit" link into its embeddable preview URL.
  const getDocEmbedUrl = (url: string, docType?: string) => {
    const idMatch = url.match(/\/d\/([a-zA-Z0-9_-]+)/);
    const docId = idMatch?.[1];
    if (!docId) return null;
    if (docType === 'google_docs') return `https://docs.google.com/document/d/${docId}/preview`;
    if (docType === 'google_sheets') return `https://docs.google.com/spreadsheets/d/${docId}/preview`;
    if (docType === 'google_slides') return `https://docs.google.com/presentation/d/${docId}/embed`;
    return null;
  };

  const docTypeLabel = (docType?: string) =>
    docType === 'google_docs'
      ? 'Google Docs'
      : docType === 'google_sheets'
      ? 'Google Sheets'
      : docType === 'google_slides'
      ? 'Google Slides'
      : 'Liên kết ngoài';

  // Media / files / links tab
  const loadWorkspaceMedia = async (category: 'images' | 'videos' | 'files' | 'links', reset = true) => {
    setLoadingMedia(true);
    try {
      const cursor = reset ? '' : mediaCursor ? `&before=${encodeURIComponent(mediaCursor)}` : '';
      const res = await fetchCollabApi(`/api/workspaces/${workspaceId}/media?category=${category}${cursor}`);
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
    changeTab('media');
    setMediaTab(category);
    setMediaItems([]);
    setMediaCursor(null);
    loadWorkspaceMedia(category, true);
  };

  // 6. Kanban Tasks Logic — use socket-context helpers
  // Chuyển cột hiện ngay, lỗi thì trả về cột cũ.
  const handleMoveTask = (taskId: string, newStatus: string) => {
    const previous = tasks.find((t) => t.id === taskId)?.status;
    setTasks((prev) => prev.map((t) => (t.id === taskId ? { ...t, status: newStatus } : t)));
    sendTaskStatusChange(workspaceId, taskId, newStatus).catch(() => {
      setTasks((prev) => prev.map((t) => (t.id === taskId && previous ? { ...t, status: previous } : t)));
      notify.error('Không chuyển được công việc, thử lại nhé.');
    });
  };

  // Thẻ mới hiện ngay ở trạng thái "Đang lưu…", thay bằng bản của server khi có phản hồi.
  const handleCreateTask = (e: React.FormEvent) => {
    e.preventDefault();
    const title = newTaskTitle.trim();
    if (!title) return;

    const tempId = `temp-${Date.now()}`;
    const assignee = newTaskAssignee
      ? workspace?.members?.find((m: any) => (m.user?.id || m.user_id) === newTaskAssignee)?.user || null
      : null;
    setTasks((prev) => [
      ...prev,
      { id: tempId, title, priority: newTaskPriority, status: 'TODO', assignee_id: newTaskAssignee || null, assignee, pending: true },
    ]);

    sendCreateTask({
      workspaceId,
      title,
      priority: newTaskPriority,
      assigneeId: newTaskAssignee || undefined,
    })
      .then((task: any) => {
        setTasks((prev) => {
          const rest = prev.filter((t) => t.id !== tempId);
          if (!task?.id) return rest;
          return rest.some((t) => t.id === task.id) ? rest : [...rest, task];
        });
      })
      .catch(() => {
        setTasks((prev) => prev.filter((t) => t.id !== tempId));
        notify.error('Không tạo được công việc, thử lại nhé.');
      });

    setNewTaskTitle('');
    setShowAddTaskModal(false);
  };

  const openEditTask = (task: any) => {
    setEditingTask(task);
    setEditTaskTitle(task.title);
    setEditTaskPriority(task.priority);
    setEditTaskAssignee(task.assignee_id || '');
  };

  const handleUpdateTask = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTask || !editTaskTitle.trim()) return;

    sendUpdateTask({
      workspaceId,
      taskId: editingTask.id,
      title: editTaskTitle.trim(),
      priority: editTaskPriority,
      assigneeId: editTaskAssignee || null,
    }).catch(console.error);

    setEditingTask(null);
  };

  const handleDeleteTask = async (taskId: string) => {
    if (!(await showConfirm({ message: 'Xóa công việc này khỏi bảng Kanban?', type: 'danger' }))) return;
    deleteTask({ workspaceId, taskId }).catch(console.error);
  };

  if (loading) {
    return (
      <div className="flex-1 flex items-center justify-center min-h-[60vh] text-slate-500">
        <div className="flex flex-col items-center gap-2">
          <div className="w-8 h-8 border-4 border-indigo-600 border-t-transparent rounded-full animate-spin" />
          <p className="text-xs font-semibold">Đang tải Không gian Cộng tác...</p>
        </div>
      </div>
    );
  }

  if (!workspace && accessDenied) {
    return (
      <div className="flex-1 flex items-center justify-center min-h-[60vh] text-slate-500 text-center p-6">
        <div>
          <Users className="w-12 h-12 text-indigo-500 mx-auto mb-2" />
          <h2 className="text-base font-bold text-slate-800">Bạn chưa phải là thành viên nhóm này</h2>
          <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
            Gửi yêu cầu để Nhóm trưởng hoặc Giảng viên duyệt.
          </p>
          {joinRequestSent ? (
            <p className="mt-4 text-xs font-semibold text-emerald-600">✓ Đã gửi yêu cầu tham gia. Vui lòng chờ được duyệt.</p>
          ) : (
            <button
              onClick={handleRequestToJoin}
              disabled={requestingJoin}
              className="mt-4 px-4 py-2 bg-indigo-600 text-white rounded-xl text-xs font-semibold hover:bg-indigo-700 disabled:opacity-50 transition"
            >
              {requestingJoin ? 'Đang gửi...' : 'Yêu cầu tham gia nhóm'}
            </button>
          )}
          <Link href="/workspaces" className="mt-4 block text-xs font-semibold text-indigo-600 hover:underline">
            Quay lại danh sách Không gian học tập →
          </Link>
        </div>
      </div>
    );
  }

  if (!workspace) {
    return (
      <div className="flex-1 flex items-center justify-center min-h-[60vh] text-slate-500 text-center p-6">
        <div>
          <AlertCircle className="w-12 h-12 text-rose-500 mx-auto mb-2" />
          <h2 className="text-base font-bold text-slate-800">Không tìm thấy Không gian làm việc</h2>
          <Link href="/workspaces" className="mt-3 inline-block text-xs font-semibold text-indigo-600 hover:underline">
            Quay lại danh sách Không gian học tập →
          </Link>
        </div>
      </div>
    );
  }

  // Only the OWNER (or admin) can change roles/remove members — mirrors the backend's own
  // check on PUT/DELETE /:id/members/:targetUserId, which doesn't extend this to DEPUTY.
  const isOwner = user?.role === 'ADMIN' || workspace.members?.some((m: any) => m.user_id === user?.id && m.role === 'OWNER');

  return (
    <div className="flex-1 flex flex-col h-[calc(100dvh-65px)] max-h-[calc(100dvh-65px)] overflow-hidden workspace-light">
      {/* 1. TOP NAVIGATION BAR */}
      <header className="h-14 bg-slate-800/90 backdrop-blur border-b border-slate-700/60 px-4 flex items-center justify-between flex-shrink-0">
        <div className="flex items-center gap-3">
          <Link
            href={workspace.parent ? `/workspaces/${workspace.parent.id}` : '/workspaces'}
            className="p-1.5 hover:bg-slate-700 text-slate-500 hover:text-white rounded-lg transition"
            title={workspace.parent ? `Về ${workspace.parent.name}` : 'Trở về danh sách'}
          >
            <ArrowLeft className="w-4 h-4" />
          </Link>
          <div className="w-8 h-8 rounded-lg bg-gradient-to-tr from-indigo-500 to-purple-600 flex items-center justify-center font-bold text-sm shadow">
            {workspace.name.charAt(0)}
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="font-bold text-sm text-white leading-tight truncate max-w-xs md:max-w-md">
                {workspace.name}
              </h1>
              <span className="px-2 py-0.5 bg-indigo-500/20 text-indigo-300 border border-indigo-500/30 rounded text-xs font-bold">
                {workspace.workspace_type === 'ASSIGNMENT_TEAM'
                  ? 'Nhóm đồ án'
                  : workspace.workspace_type === 'SUBGROUP'
                  ? 'Nhóm nhỏ'
                  : workspace.workspace_type === 'STUDY_POD'
                  ? 'Nhóm tự học'
                  : 'Nhóm học tập'}
              </span>
            </div>
            {workspace.parent ? (
              <Link
                href={`/workspaces/${workspace.parent.id}`}
                className="text-xs text-indigo-400 hover:text-indigo-300 hover:underline leading-none mt-0.5 flex items-center gap-1"
              >
                <ArrowLeft className="w-3 h-3" />
                <span>{workspace.parent.name}</span>
              </Link>
            ) : (
              workspace.course && (
                <p className="text-xs text-slate-500 leading-none mt-0.5">
                  Môn học: {workspace.course.title}
                </p>
              )
            )}
          </div>
        </div>

        {/* Action Controls */}
        <div className="flex items-center gap-2">
          {/* Online status indicator */}
          <div className="hidden md:flex items-center gap-1.5 px-2.5 py-1 bg-slate-700/50 rounded-full text-xs text-slate-300 border border-slate-600/40">
            <Circle className={`w-2 h-2 fill-current ${isConnected ? 'text-emerald-400' : 'text-amber-400'}`} />
            <span>{isConnected ? 'Realtime kết nối' : 'Ngoại tuyến'}</span>
          </div>

          {/* Link mời: người chưa là thành viên mở link sẽ thấy nút "Yêu cầu tham gia nhóm". */}
          <button
            type="button"
            onClick={async () => {
              const url = `${window.location.origin}/workspaces/${workspaceId}`;
              try {
                await navigator.clipboard.writeText(url);
                notify.success(
                  workspace?.is_approval_required
                    ? 'Đã sao chép link mời. Người nhận cần gửi yêu cầu và chờ duyệt.'
                    : 'Đã sao chép link mời.'
                );
              } catch {
                notify.error('Không sao chép được, hãy chép link trên thanh địa chỉ.');
              }
            }}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-700/70 hover:bg-slate-700 text-white rounded-lg text-xs font-semibold shadow transition"
            title="Sao chép link mời vào nhóm"
            aria-label="Sao chép link mời vào nhóm"
          >
            <Link2 className="w-4 h-4" />
            <span className="hidden sm:inline">Mời</span>
          </button>

          <button
            type="button"
            onClick={() => setShowContribution(true)}
            className="xl:hidden flex items-center gap-1.5 px-3 py-1.5 bg-slate-700/70 hover:bg-slate-700 text-white rounded-lg text-xs font-semibold shadow transition"
            title="Xem đóng góp của thành viên"
            aria-label="Xem đóng góp của thành viên"
          >
            <Award className="w-4 h-4 text-amber-400" />
            <span className="hidden sm:inline">Đóng góp</span>
          </button>

          {/* Messages link button */}
          <Link
            href="/messages"
            className="flex items-center gap-1.5 px-3 py-1.5 bg-indigo-600/80 hover:bg-indigo-600 text-white rounded-lg text-xs font-semibold shadow transition"
            title="Mở tin nhắn & đoạn chat"
          >
            <MessageSquare className="w-4 h-4" />
            <span className="hidden sm:inline">Tin nhắn</span>
          </Link>

          {/* Jitsi Meet Button */}
          <button
            onClick={() => {
              setShowJitsiModal(true);
              if (workspace?.jitsi_room_code) {
                sendMeetingInitiate(workspaceId, workspace.jitsi_room_code);
              }
            }}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-semibold shadow transition"
          >
            <Video className="w-4 h-4" />
            <span className="hidden sm:inline">Họp video</span>
          </button>
        </div>
      </header>

      {/* 2. MAIN WORKSPACE BODY */}
      <div className="flex-1 flex overflow-hidden">
        {/* Left Sub-Navigation: Tabs */}
        <aside className="w-16 lg:w-56 bg-slate-800/50 border-r border-slate-700/50 flex flex-col justify-between flex-shrink-0">
          <div className="p-2 space-y-1">
            <button
              aria-label="Thảo luận"
              title="Thảo luận"
              onClick={() => changeTab('chat')}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-semibold transition ${
                activeTab === 'chat'
                  ? 'bg-indigo-600 text-white shadow'
                  : 'text-slate-500 hover:bg-slate-700/50 hover:text-slate-200'
              }`}
            >
              <MessageSquare className="w-4 h-4 flex-shrink-0" />
              <span className="hidden lg:inline">Thảo luận</span>
            </button>

            <button
              aria-label="Bảng trắng"
              title="Bảng trắng"
              onClick={() => changeTab('whiteboard')}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-semibold transition ${
                activeTab === 'whiteboard'
                  ? 'bg-indigo-600 text-white shadow'
                  : 'text-slate-500 hover:bg-slate-700/50 hover:text-slate-200'
              }`}
            >
              <Layout className="w-4 h-4 flex-shrink-0" />
              <span className="hidden lg:inline">Bảng trắng</span>
            </button>

            <button
              aria-label="Tài liệu sống"
              title="Tài liệu sống"
              onClick={() => changeTab('docs')}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-semibold transition ${
                activeTab === 'docs'
                  ? 'bg-indigo-600 text-white shadow'
                  : 'text-slate-500 hover:bg-slate-700/50 hover:text-slate-200'
              }`}
            >
              <FileText className="w-4 h-4 flex-shrink-0" />
              <span className="hidden lg:inline">Tài liệu sống</span>
            </button>

            <button
              aria-label="Kanban"
              title="Kanban"
              onClick={() => changeTab('kanban')}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-semibold transition ${
                activeTab === 'kanban'
                  ? 'bg-indigo-600 text-white shadow'
                  : 'text-slate-500 hover:bg-slate-700/50 hover:text-slate-200'
              }`}
            >
              <CheckSquare className="w-4 h-4 flex-shrink-0" />
              <span className="hidden lg:inline">Kanban</span>
            </button>

            <button
              aria-label="Bình chọn"
              title="Bình chọn"
              onClick={() => changeTab('polls')}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-semibold transition ${
                activeTab === 'polls'
                  ? 'bg-indigo-600 text-white shadow'
                  : 'text-slate-500 hover:bg-slate-700/50 hover:text-slate-200'
              }`}
            >
              <BarChart3 className="w-4 h-4 flex-shrink-0" />
              <span className="hidden lg:inline">Bình chọn</span>
            </button>

            <button
              aria-label="File & ảnh"
              title="File & ảnh"
              onClick={() => handleOpenMediaTab('images')}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-semibold transition ${
                activeTab === 'media'
                  ? 'bg-indigo-600 text-white shadow'
                  : 'text-slate-500 hover:bg-slate-700/50 hover:text-slate-200'
              }`}
            >
              <ImageIcon className="w-4 h-4 flex-shrink-0" />
              <span className="hidden lg:inline">File & ảnh</span>
            </button>

            {workspace?.workspace_type === 'COURSE_GROUP' && !workspace?.parent_workspace_id && (
              <button
              aria-label="Nhóm nhỏ"
              title="Nhóm nhỏ"
                onClick={() => { changeTab('subgroups'); loadSubgroups(); }}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-semibold transition ${
                  activeTab === 'subgroups'
                    ? 'bg-indigo-600 text-white shadow'
                    : 'text-slate-500 hover:bg-slate-700/50 hover:text-slate-200'
                }`}
              >
                <Layers className="w-4 h-4 flex-shrink-0" />
                <span className="hidden lg:inline">Nhóm nhỏ</span>
              </button>
            )}
          </div>

          {/* Pending join requests (managers only) */}
          {pendingMembers.length > 0 && (
            <div className="p-3 border-t border-slate-700/50 hidden lg:block">
              <h4 className="text-xs font-bold text-amber-400 mb-2">
                Chờ duyệt ({pendingMembers.length})
              </h4>
              <div className="space-y-2 max-h-40 overflow-y-auto">
                {pendingMembers.map((m: any) => (
                  <div key={m.id} className="flex items-center justify-between gap-1.5 bg-slate-800/60 rounded-lg px-2 py-1.5">
                    <span className="text-xs text-slate-300 truncate flex-1">{m.user?.full_name}</span>
                    <button
                      onClick={() => handleApproveMember(m.user_id)}
                      title="Duyệt"
                      className="text-emerald-400 hover:text-emerald-300 text-xs font-bold px-1.5"
                    >
                      ✓
                    </button>
                    <button
                      onClick={() => handleRejectMember(m.user_id)}
                      title="Từ chối"
                      className="text-rose-400 hover:text-rose-300 text-xs font-bold px-1.5"
                    >
                      ✕
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Approval setting (managers only) */}
          {isManager && (
            <div className="p-3 border-t border-slate-700/50 hidden lg:block">
              <label className="flex items-start gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={!!workspace.is_approval_required}
                  disabled={isSavingApprovalSetting}
                  onChange={(e) => handleToggleApprovalRequired(e.target.checked)}
                  className="mt-0.5 w-3.5 h-3.5 accent-amber-500"
                />
                <span className="text-xs text-slate-300 leading-snug">
                  Yêu cầu duyệt thành viên mới
                </span>
              </label>
            </div>
          )}

          {/* Members quick list */}
          <div className="p-3 border-t border-slate-700/50 hidden lg:block">
            <div className="flex items-center justify-between mb-2">
              <h4 className="text-xs font-bold text-slate-500">
                Thành viên ({workspace.members?.length || 0})
              </h4>
              {isManager && (
                <button
                  onClick={() => setShowAddMemberModal(true)}
                  className="p-1 text-slate-500 hover:text-indigo-400 hover:bg-slate-700 rounded-lg transition"
                  title="Thêm thành viên"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <div className="space-y-1.5 max-h-44 overflow-y-auto">
              {workspace.members?.map((m: any) => {
                const canManageThis = isOwner && m.user_id !== user?.id;
                const canRemoveThis = isManager && m.user_id !== user?.id && m.role !== 'OWNER';
                return (
                  <div key={m.id} className="flex items-center justify-between gap-1 group">
                    <Link
                      href={`/profile/${m.user_id}`}
                      className="flex items-center gap-2 text-xs text-slate-300 hover:text-indigo-400 transition min-w-0 flex-1"
                    >
                      <div className="w-5 h-5 rounded-full bg-slate-700 text-white flex items-center justify-center text-xs font-bold overflow-hidden flex-shrink-0">
                        {m.user?.avatar_url ? (
                          <img src={m.user.avatar_url} alt="" className="w-full h-full rounded-full object-cover" />
                        ) : (
                          m.user?.full_name?.charAt(0) || 'U'
                        )}
                      </div>
                      <span className="truncate">{m.user?.full_name}</span>
                    </Link>
                    <div className="flex items-center gap-1 flex-shrink-0">
                      {m.role === 'OWNER' && <span className="text-xs text-amber-400 font-bold" title="Nhóm trưởng">👑</span>}
                      {m.role === 'DEPUTY' && <Shield className="w-3 h-3 text-sky-400" aria-label="Nhóm phó" />}
                      {m.role === 'MENTOR' && <span className="text-xs font-bold text-purple-400" title="Cố vấn">CV</span>}
                      {canManageThis && (
                        <select
                          value={m.role}
                          disabled={memberActionBusy === m.user_id}
                          onClick={(e) => e.preventDefault()}
                          onChange={(e) => handleChangeMemberRole(m.user_id, e.target.value)}
                          className="opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus:opacity-100 [@media(hover:none)]:opacity-100 transition-opacity text-xs border border-slate-600 rounded px-0.5 py-0.5 bg-slate-800 text-slate-200 max-w-[58px] disabled:opacity-40"
                          title="Cấp quyền"
                        >
                          <option value="MEMBER">Thành viên</option>
                          <option value="DEPUTY">Nhóm phó</option>
                          <option value="MENTOR">Cố vấn</option>
                        </select>
                      )}
                      {canRemoveThis && (
                        <button
                          onClick={(e) => {
                            e.preventDefault();
                            handleRemoveWorkspaceMember(m.user_id);
                          }}
                          disabled={memberActionBusy === m.user_id}
                          title="Xóa khỏi nhóm"
                          className="opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus:opacity-100 [@media(hover:none)]:opacity-100 transition-opacity text-slate-500 hover:text-rose-400 disabled:opacity-40"
                        >
                          <UserMinus className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </aside>

        {/* Center Stage: Dynamic Content */}
        <main className="flex-1 flex flex-col bg-slate-900 overflow-hidden relative">
          {/* TAB 1: CHAT */}
          {activeTab === 'chat' && (
            <div className="flex-1 flex flex-col overflow-hidden bg-slate-900">
              {/* Pinned Message Banner (most recently pinned) */}
              {pinnedMessage && (
                <div className="bg-amber-500/10 border-b border-amber-500/30 px-4 py-2 flex items-center justify-between text-xs z-10 flex-shrink-0">
                  <button
                    onClick={() => scrollToMessage(pinnedMessage.id)}
                    className="flex items-center gap-2 overflow-hidden mr-2 min-w-0 hover:underline text-left"
                    title="Nhảy đến tin nhắn đã ghim"
                  >
                    <Pin className="w-3.5 h-3.5 text-amber-400 fill-amber-400 flex-shrink-0" />
                    <span className="font-semibold text-amber-300 flex-shrink-0">Tin nhắn đã ghim:</span>
                    <span className="truncate text-amber-100 font-medium">
                      {pinnedMessage.user?.full_name}: {pinnedMessage.message}
                    </span>
                  </button>
                  <button
                    onClick={() => setShowPinnedPanel(true)}
                    className="text-xs text-amber-300 hover:text-amber-100 underline font-semibold flex-shrink-0 ml-2"
                  >
                    Xem tất cả ({pinnedMessagesList.length})
                  </button>
                </div>
              )}

              {/* Messages Feed */}
              {/* pt-10 (instead of a plain p-4 top) reserves room for the hover toolbar of the
                  first message, which sits -top-9 above its row — without it, that toolbar
                  renders past this container's top edge and gets clipped/hidden behind the
                  pinned banner above. */}
              <div className="flex-1 px-4 pb-4 pt-10 overflow-y-auto overflow-x-hidden space-y-3">
                {messages.map((m) => {
                  // System events (member added/removed, group created, etc.) are not chat
                  // messages from a person — render them as a centered notice line instead of
                  // a normal bubble attributed to whoever triggered the event.
                  if (m.type === 'SYSTEM') {
                    return (
                      <div key={m.id} id={`msg-${m.id}`} className="flex justify-center py-1">
                        <span className="text-xs text-slate-500 bg-slate-800/60 px-3 py-1 rounded-full text-center">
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
                      } ${highlightedMsgId === m.id ? 'bg-amber-500/20 ring-2 ring-amber-400/60' : ''} ${m.pending ? 'opacity-60' : ''}`}
                      aria-busy={m.pending || undefined}
                    >
                      {!isMe && (
                        <Link
                          href={`/profile/${m.user_id}`}
                          className="w-8 h-8 rounded-full bg-indigo-600 text-white flex items-center justify-center text-xs font-bold flex-shrink-0 overflow-hidden hover:ring-2 hover:ring-indigo-400 transition"
                          title={`Xem hồ sơ ${m.user?.full_name || ''}`}
                        >
                          {m.user?.avatar_url ? (
                            <img src={m.user.avatar_url} alt="" className="w-full h-full rounded-full object-cover" />
                          ) : (
                            m.user?.full_name?.charAt(0) || 'U'
                          )}
                        </Link>
                      )}
                      <div className={`min-w-0 max-w-[75%] flex flex-col ${isMe ? 'items-end' : 'items-start'}`}>
                        {!isMe && (
                          <div className="flex items-center gap-1.5 mb-1 ml-1">
                            <Link href={`/profile/${m.user_id}`} className="text-xs font-semibold text-slate-300 hover:text-indigo-400 hover:underline">
                              {m.user?.full_name}
                            </Link>
                            {m.user?.role === 'INSTRUCTOR' && (
                              <span className="px-1 py-0.5 text-xs bg-purple-500/20 text-purple-300 rounded font-bold">
                                Giảng viên
                              </span>
                            )}
                          </div>
                        )}

                        {/* Reply quote block */}
                        {m.reply_to && !isDeleted && (
                          <div
                            className={`mb-1 px-3 py-1.5 rounded-lg border-l-4 text-xs max-w-full ${
                              isMe
                                ? 'bg-indigo-500/20 border-indigo-500 text-indigo-100'
                                : 'bg-slate-700/60 border-slate-500 text-slate-200'
                            }`}
                          >
                            <p className="font-semibold text-xs">{m.reply_to.user?.full_name || 'Người dùng'}</p>
                            <p className="truncate opacity-85">{m.reply_to.message}</p>
                          </div>
                        )}

                        <div
                          className={`px-4 py-2.5 rounded-2xl text-xs leading-relaxed break-words ${
                            isDeleted
                              ? 'bg-slate-800/60 text-slate-500 italic border border-slate-700/60'
                              : isMe
                              ? 'bg-indigo-600 text-white rounded-tr-none'
                              : 'bg-slate-800 text-slate-100 border border-slate-700/60 rounded-tl-none'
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
                              className="flex items-center gap-2 p-2 bg-black/20 rounded-xl hover:underline text-left w-full"
                            >
                              <FileText className="w-5 h-5" />
                              <div className="text-left">
                                <p className="font-semibold text-xs truncate max-w-[200px]">{m.file_name || 'Tệp đính kèm'}</p>
                                {m.file_size && <p className="text-xs opacity-75">{(m.file_size / 1024).toFixed(1)} KB</p>}
                              </div>
                            </button>
                          ) : (
                            <>
                              <p className="whitespace-pre-wrap">{m.message}</p>
                              {m.pending && <p className="mt-0.5 text-[10px] text-slate-300/80">Đang gửi…</p>}
                            </>
                          )}
                        </div>

                        {/* Reactions display badges */}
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
                                      ? 'bg-indigo-500/20 border-indigo-400 text-indigo-300 font-bold'
                                      : 'bg-slate-800 border-slate-700 text-slate-500 hover:bg-slate-700'
                                  }`}
                                >
                                  <span>{emoji}</span>
                                  <span>{count}</span>
                                </button>
                              );
                            })}
                          </div>
                        )}

                        <div className="flex items-center gap-1 text-xs text-slate-500 mt-1 px-1">
                          {m.is_pinned && <Pin className="w-3 h-3 text-amber-400 fill-amber-400" />}
                          <span>{new Date(m.sent_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                        </div>
                      </div>

                      {/* Hover action toolbar (positioned above the bubble, not beside it, so it
                          never gets clipped by this narrow column's horizontal scroll clip —
                          unlike /messages, this page's chat column is squeezed by the AI
                          co-pilot / contribution sidebars, so left-full/right-full pushed it
                          off-screen) */}
                      {!isDeleted && (
                        <div
                          className={`absolute -top-9 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100 transition-opacity flex items-center gap-1 bg-slate-800 border border-slate-700 rounded-full px-1.5 py-0.5 shadow-md z-20 ${
                            isMe ? 'right-0' : 'left-10'
                          }`}
                        >
                          <div className="flex items-center gap-0.5">
                            {CHAT_EMOJI_LIST.map((emoji) => (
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

                          <div className="w-[1px] h-3.5 bg-slate-700 mx-0.5" />

                          <button
                            onClick={() => setReplyingToMessage(m)}
                            className="p-1 text-slate-500 hover:text-indigo-400 hover:bg-slate-700 rounded-full transition"
                            title="Trả lời tin nhắn"
                          >
                            <CornerUpLeft className="w-3.5 h-3.5" />
                          </button>

                          <div className="relative">
                            <button
                              onClick={() => setActiveActionMenuMsgId(activeActionMenuMsgId === m.id ? null : m.id)}
                              className="p-1 text-slate-500 hover:text-slate-200 hover:bg-slate-700 rounded-full transition"
                              title="Tùy chọn khác"
                            >
                              <MoreVertical className="w-3.5 h-3.5" />
                            </button>

                            {activeActionMenuMsgId === m.id && (
                              <div className="absolute right-0 top-full mt-1 w-44 bg-slate-800 rounded-xl shadow-xl border border-slate-700 py-1.5 text-xs z-30">
                                <button
                                  onClick={() => handlePinMessage(m.id)}
                                  className="w-full px-3 py-1.5 text-left flex items-center gap-2 hover:bg-slate-700 text-slate-200 transition"
                                >
                                  <Pin className="w-3.5 h-3.5 text-amber-400" />
                                  <span>{m.is_pinned ? 'Bỏ ghim tin nhắn' : 'Ghim tin nhắn'}</span>
                                </button>
                                <button
                                  onClick={() => handleCopyMessage(m.id, m.message)}
                                  className="w-full px-3 py-1.5 text-left flex items-center gap-2 hover:bg-slate-700 text-slate-200 transition"
                                >
                                  {copiedMsgId === m.id ? (
                                    <>
                                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                                      <span className="text-emerald-400">Đã sao chép</span>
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
                                  className="w-full px-3 py-1.5 text-left flex items-center gap-2 hover:bg-slate-700 text-slate-200 transition"
                                >
                                  <Forward className="w-3.5 h-3.5 text-slate-500" />
                                  <span>Chuyển tiếp</span>
                                </button>
                                <button
                                  onClick={() => handleDeleteMessageForMe(m.id)}
                                  className="w-full px-3 py-1.5 text-left flex items-center gap-2 hover:bg-slate-700 text-slate-200 transition"
                                >
                                  <EyeOff className="w-3.5 h-3.5 text-slate-500" />
                                  <span>Xóa (chỉ phía tôi)</span>
                                </button>
                                {isMe && (
                                  <button
                                    onClick={() => handleDeleteMessage(m.id)}
                                    className="w-full px-3 py-1.5 text-left flex items-center gap-2 hover:bg-rose-500/10 text-rose-400 transition"
                                  >
                                    <Trash2 className="w-3.5 h-3.5 text-rose-400" />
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
                })}
                <div ref={messagesEndRef} />
              </div>

              {/* Reply Quote Preview Bar */}
              {replyingToMessage && (
                <div className="px-4 py-2 bg-indigo-500/10 border-t border-indigo-500/20 flex items-center justify-between text-xs flex-shrink-0">
                  <div className="flex items-center gap-2 overflow-hidden mr-2">
                    <CornerUpLeft className="w-3.5 h-3.5 text-indigo-400 flex-shrink-0" />
                    <span className="font-semibold text-indigo-300 flex-shrink-0">
                      Đang trả lời {replyingToMessage.user?.full_name}:
                    </span>
                    <span className="truncate text-slate-500">{replyingToMessage.message}</span>
                  </div>
                  <button
                    onClick={() => setReplyingToMessage(null)}
                    className="text-slate-500 hover:text-slate-300 p-1"
                    title="Hủy trả lời"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}

              {/* Chat Input */}
              <form onSubmit={handleSendMessage} className="p-3 bg-slate-800/80 border-t border-slate-700/60 flex flex-col gap-2">
                {/* Typing indicator */}
                {typingUser && (
                  <div className="flex items-center gap-1.5 px-2 text-xs text-slate-500 italic">
                    <span className="flex gap-0.5">
                      <span className="w-1.5 h-1.5 bg-slate-400 rounded-full animate-blink" style={{ animationDelay: '0ms' }} />
                      <span className="w-1.5 h-1.5 bg-slate-400 rounded-full animate-blink" style={{ animationDelay: '150ms' }} />
                      <span className="w-1.5 h-1.5 bg-slate-400 rounded-full animate-blink" style={{ animationDelay: '300ms' }} />
                    </span>
                    <span>{typingUser} đang soạn thảo...</span>
                  </div>
                )}
                <div className="flex items-center gap-2">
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
                    className="p-2 text-slate-500 hover:text-indigo-400 hover:bg-slate-700 rounded-xl transition disabled:opacity-40"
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
                    className={`p-2 rounded-xl transition ${
                      isRecording ? 'bg-rose-500 text-white animate-pulse' : 'text-slate-500 hover:text-indigo-400 hover:bg-slate-700'
                    }`}
                    title="Nhấn và giữ để ghi âm voice note"
                  >
                    <Mic className="w-5 h-5" />
                  </button>
                  <input
                    type="text"
                    placeholder={isRecording ? 'Đang ghi âm giọng nói...' : 'Trao đổi ý kiến với nhóm... (Enter để gửi)'}
                    value={inputText}
                    onChange={(e) => handleChatInputChange(e.target.value)}
                    disabled={isRecording}
                    className="flex-1 px-4 py-2 bg-slate-700/70 border border-slate-600/50 rounded-full text-xs text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                  <button
                    type="submit"
                    disabled={!inputText.trim()}
                    aria-label="Gửi tin nhắn"
                    className="w-9 h-9 rounded-full bg-indigo-600 text-white flex items-center justify-center hover:bg-indigo-500 disabled:opacity-40 transition"
                  >
                    <Send className="w-4 h-4" />
                  </button>
                </div>
              </form>
            </div>
          )}

          <MediaLightbox media={viewerMedia} onClose={() => setViewerMedia(null)} />

          <ForwardMessageModal
            open={!!forwardingMessage}
            onClose={() => setForwardingMessage(null)}
            onForward={handleForwardToConversation}
          />

          {/* Add Member Modal */}
          {showAddMemberModal && (
            <div
              className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4"
              onClick={() => setShowAddMemberModal(false)}
            >
              <div
                className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-sm shadow-2xl"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-center justify-between px-5 py-4 border-b border-slate-700">
                  <h3 className="text-sm font-bold text-white">Thêm thành viên</h3>
                  <button onClick={() => setShowAddMemberModal(false)} className="p-1 text-slate-500 hover:text-white rounded-lg transition">
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <div className="p-5 space-y-3">
                  <input
                    type="text"
                    value={addMemberIdentifier}
                    onChange={(e) => setAddMemberIdentifier(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && handleAddMemberSubmit()}
                    placeholder="Nhập email hoặc MSSV..."
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    autoFocus
                  />
                  <button
                    onClick={handleAddMemberSubmit}
                    disabled={addingMember || !addMemberIdentifier.trim()}
                    className="w-full py-2 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white rounded-xl text-xs font-semibold transition"
                  >
                    {addingMember ? 'Đang thêm...' : 'Thêm vào nhóm'}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Generate Subgroups Modal (#24) */}
          {showGenerateSubgroupsModal && (
            <div
              className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4"
              onClick={() => setShowGenerateSubgroupsModal(false)}
            >
              <div
                className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-sm shadow-2xl"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-center justify-between px-5 py-4 border-b border-slate-700">
                  <h3 className="text-sm font-bold text-white">Chia nhóm nhỏ</h3>
                  <button onClick={() => setShowGenerateSubgroupsModal(false)} className="p-1 text-slate-500 hover:text-white rounded-lg transition">
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <div className="p-5 space-y-3 text-xs">
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-slate-500 mb-1">Số nhóm cần tạo</label>
                      <input
                        type="number"
                        min={1}
                        value={generateGroupCount}
                        onChange={(e) => setGenerateGroupCount(e.target.value)}
                        className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-500 mb-1">Tối đa mỗi nhóm</label>
                      <input
                        type="number"
                        min={1}
                        value={generateMaxSize}
                        onChange={(e) => setGenerateMaxSize(e.target.value)}
                        className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>
                  </div>
                  <p className="text-xs text-slate-500">
                    Sẽ tạo {parseInt(generateGroupCount, 10) || 0} nhóm, mỗi nhóm tối đa {parseInt(generateMaxSize, 10) || 0} thành viên (sức chứa {(parseInt(generateGroupCount, 10) || 0) * (parseInt(generateMaxSize, 10) || 0)} người).
                  </p>

                  <div className="space-y-1.5">
                    <label className="flex items-start gap-2.5 p-2.5 bg-slate-800/60 border border-slate-700 rounded-xl cursor-pointer">
                      <input
                        type="radio"
                        checked={generateMode === 'auto'}
                        onChange={() => setGenerateMode('auto')}
                        className="mt-0.5 accent-indigo-600"
                      />
                      <span>
                        <span className="block font-semibold text-slate-200">Tự động chia đều</span>
                        <span className="block text-xs text-slate-500 mt-0.5">Hệ thống tự động phân bổ ngẫu nhiên thành viên vào các nhóm.</span>
                      </span>
                    </label>
                    <label className="flex items-start gap-2.5 p-2.5 bg-slate-800/60 border border-slate-700 rounded-xl cursor-pointer">
                      <input
                        type="radio"
                        checked={generateMode === 'manual'}
                        onChange={() => setGenerateMode('manual')}
                        className="mt-0.5 accent-indigo-600"
                      />
                      <span>
                        <span className="block font-semibold text-slate-200">Để học viên tự chọn</span>
                        <span className="block text-xs text-slate-500 mt-0.5">Tạo các nhóm trống, học viên tự chọn và tham gia nhóm mình muốn.</span>
                      </span>
                    </label>
                  </div>

                  <button
                    onClick={handleGenerateSubgroups}
                    disabled={generatingSubgroups || !generateGroupCount || !generateMaxSize}
                    className="w-full py-2 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white rounded-xl text-xs font-semibold transition"
                  >
                    {generatingSubgroups ? 'Đang chia nhóm...' : 'Chia nhóm ngay'}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Add Subgroup Modal (#24 follow-up) — append one more group after the initial split */}
          {showAddSubgroupModal && (
            <div
              className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4"
              onClick={() => setShowAddSubgroupModal(false)}
            >
              <div
                className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-sm shadow-2xl"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-center justify-between px-5 py-4 border-b border-slate-700">
                  <h3 className="text-sm font-bold text-white">Thêm nhóm nhỏ</h3>
                  <button onClick={() => setShowAddSubgroupModal(false)} className="p-1 text-slate-500 hover:text-white rounded-lg transition">
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <div className="p-5 space-y-3 text-xs">
                  <div>
                    <label className="block text-slate-500 mb-1">Số thành viên tối đa của nhóm mới</label>
                    <input
                      type="number"
                      min={1}
                      value={addSubgroupSize}
                      onChange={(e) => setAddSubgroupSize(e.target.value)}
                      className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                    <p className="text-xs text-slate-500 mt-1">Học viên tự tham gia tới khi đủ số lượng này.</p>
                  </div>
                  <button
                    onClick={handleAddSubgroup}
                    disabled={addingSubgroup || !addSubgroupSize}
                    className="w-full py-2 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white rounded-xl text-xs font-semibold transition"
                  >
                    {addingSubgroup ? 'Đang thêm...' : 'Thêm nhóm'}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Dedicated Pinned Messages Panel */}
          {showPinnedPanel && (
            <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4" onClick={() => setShowPinnedPanel(false)}>
              <div
                className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-md max-h-[70vh] flex flex-col shadow-2xl"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-center justify-between px-4 py-3 border-b border-slate-700 flex-shrink-0">
                  <div className="flex items-center gap-2">
                    <Pin className="w-4 h-4 text-amber-400 fill-amber-400" />
                    <h3 className="text-sm font-bold text-white">Tin nhắn đã ghim ({pinnedMessagesList.length})</h3>
                  </div>
                  <button onClick={() => setShowPinnedPanel(false)} className="p-1 text-slate-500 hover:text-white rounded-lg transition">
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <div className="flex-1 overflow-y-auto p-3 space-y-2">
                  {pinnedMessagesList.length === 0 ? (
                    <p className="text-xs text-slate-500 text-center py-6">Chưa có tin nhắn nào được ghim.</p>
                  ) : (
                    pinnedMessagesList.map((pm) => (
                      <div key={pm.id} className="bg-slate-800 border border-slate-700/60 rounded-xl p-3">
                        <button
                          type="button"
                          onClick={() => {
                            setShowPinnedPanel(false);
                            scrollToMessage(pm.id);
                          }}
                          className="w-full text-left"
                        >
                          <div className="flex items-center justify-between mb-1">
                            <span className="text-xs font-semibold text-slate-200">{pm.user?.full_name || 'Người dùng'}</span>
                            <span className="text-xs text-slate-500">
                              {new Date(pm.pinned_at || pm.sent_at).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' })}
                            </span>
                          </div>
                          <p className="text-xs text-slate-300 break-words">
                            {pm.type === 'IMAGE' ? '🖼️ Hình ảnh' : pm.type === 'AUDIO' ? '🎤 Tin nhắn thoại' : pm.type === 'FILE' ? `📎 ${pm.file_name || 'Tệp đính kèm'}` : pm.message}
                          </p>
                        </button>
                        <button
                          onClick={() => handlePinMessage(pm.id)}
                          className="mt-2 text-xs text-amber-400 hover:text-amber-300 underline font-semibold"
                        >
                          Bỏ ghim
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: WHITEBOARD */}
          {activeTab === 'whiteboard' && (
            <div className="flex-1 flex flex-col bg-slate-950 overflow-hidden relative">
              {/* Whiteboard Floating Toolbar */}
              <div className="absolute top-4 left-1/2 -translate-x-1/2 z-10 bg-slate-800/90 backdrop-blur border border-slate-700 rounded-2xl px-4 py-2 flex items-center gap-3 shadow-2xl">
                <button
                  onClick={() => setWbTool('pen')}
                  className={`p-2 rounded-xl transition ${wbTool === 'pen' ? 'bg-indigo-600 text-white' : 'text-slate-500 hover:bg-slate-700'}`}
                  title="Bút vẽ"
                >
                  <Palette className="w-4 h-4" />
                </button>
                <button
                  onClick={() => setWbTool('eraser')}
                  className={`p-2 rounded-xl transition ${wbTool === 'eraser' ? 'bg-indigo-600 text-white' : 'text-slate-500 hover:bg-slate-700'}`}
                  title="Tẩy xóa"
                >
                  <Eraser className="w-4 h-4" />
                </button>

                <div className="h-5 w-px bg-slate-700" />

                {/* Colors */}
                {['#4f46e5', '#10b981', '#ef4444', '#f59e0b', '#06b6d4', '#000000', '#ffffff'].map((color) => (
                  <button
                    key={color}
                    onClick={() => {
                      setWbColor(color);
                      setWbTool('pen');
                    }}
                    style={{ backgroundColor: color }}
                    className={`w-5 h-5 rounded-full border border-slate-700 transition ${
                      wbColor === color && wbTool === 'pen' ? 'ring-2 ring-white scale-110' : ''
                    }`}
                  />
                ))}
                {/* Custom color — any color, not just the presets */}
                <label
                  title="Chọn màu khác"
                  className="relative w-5 h-5 rounded-full border border-slate-700 overflow-hidden cursor-pointer flex-shrink-0"
                  style={{
                    background:
                      'conic-gradient(red, yellow, lime, cyan, blue, magenta, red)',
                  }}
                >
                  <input
                    type="color"
                    value={wbColor}
                    onChange={(e) => {
                      setWbColor(e.target.value);
                      setWbTool('pen');
                    }}
                    className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                  />
                </label>

                <div className="h-5 w-px bg-slate-700" />

                {/* Brush size */}
                <div className="flex items-center gap-1.5" title="Kích thước bút">
                  <input
                    type="range"
                    min={1}
                    max={24}
                    value={wbSize}
                    onChange={(e) => setWbSize(Number(e.target.value))}
                    className="w-16 accent-indigo-500"
                  />
                  <span className="text-xs text-slate-500 w-4 text-center">{wbSize}</span>
                </div>

                <div className="h-5 w-px bg-slate-700" />

                <button
                  onClick={() => wbImageInputRef.current?.click()}
                  className="p-2 rounded-xl text-slate-500 hover:bg-slate-700 transition"
                  title="Chèn hình ảnh"
                >
                  <ImageIcon className="w-4 h-4" />
                </button>
                <input
                  ref={wbImageInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleInsertWhiteboardImage}
                  className="hidden"
                />

                <button
                  onClick={clearCanvas}
                  className="px-2.5 py-1 text-xs text-slate-300 hover:bg-slate-700 rounded-lg transition"
                >
                  Xóa bảng
                </button>

                <button
                  onClick={() => handleSaveWhiteboard()}
                  className="flex items-center gap-1.5 px-3 py-1 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-xs font-semibold shadow transition"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{wbSnapshotSaved ? 'Đã lưu!' : 'Lưu bản vẽ'}</span>
                </button>
              </div>

              {/* HTML5 Canvas */}
              <div className="flex-1 w-full h-full cursor-crosshair overflow-hidden bg-white">
                <canvas
                  ref={canvasRef}
                  width={1600}
                  height={1000}
                  onMouseDown={startDrawing}
                  onMouseMove={draw}
                  onMouseUp={stopDrawing}
                  onMouseLeave={stopDrawing}
                  className="w-full h-full block"
                />
              </div>
            </div>
          )}

          {/* TAB 3: LIVE DOCS (#9: supports multiple linked documents, not just one) */}
          {activeTab === 'docs' && (
            <div className="flex-1 flex overflow-hidden bg-slate-900">
              {/* Document list sidebar */}
              <div className="w-60 border-r border-slate-700/60 flex flex-col overflow-y-auto p-3 flex-shrink-0 hidden md:flex">
                <h3 className="text-xs font-bold text-slate-500 mb-2 px-1">
                  Danh sách tài liệu
                </h3>
                {activeNote?.doc_url && (
                  <button
                    onClick={() => setSelectedDocLinkId(null)}
                    className={`w-full text-left p-2 rounded-lg text-xs mb-1 flex items-center gap-2 transition ${
                      selectedDocLinkId === null ? 'bg-indigo-600 text-white' : 'text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    <FileText className="w-3.5 h-3.5 flex-shrink-0" />
                    <span className="truncate">{noteTitle || 'Tài liệu chính'}</span>
                  </button>
                )}
                {(activeNote?.links || []).map((link: any) => (
                  <div
                    key={link.id}
                    className={`group flex items-center gap-1 rounded-lg mb-1 transition ${
                      selectedDocLinkId === link.id ? 'bg-indigo-600' : 'hover:bg-slate-800'
                    }`}
                  >
                    <button
                      onClick={() => setSelectedDocLinkId(link.id)}
                      className={`flex-1 text-left p-2 text-xs flex items-center gap-2 min-w-0 ${
                        selectedDocLinkId === link.id ? 'text-white' : 'text-slate-300'
                      }`}
                    >
                      <LinkIcon className="w-3.5 h-3.5 flex-shrink-0" />
                      <span className="truncate">{link.title}</span>
                    </button>
                    <button
                      onClick={() => handleDeleteDocLink(link.id)}
                      className="p-1.5 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100 text-slate-500 hover:text-rose-400 transition flex-shrink-0 mr-1"
                      title="Xóa liên kết"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                ))}

                {showAddLinkForm ? (
                  <div className="mt-2 p-2 bg-slate-800 rounded-lg space-y-1.5">
                    <input
                      type="text"
                      value={newLinkTitle}
                      onChange={(e) => setNewLinkTitle(e.target.value)}
                      placeholder="Tên tài liệu..."
                      className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-xs text-white focus:outline-none"
                    />
                    <input
                      type="url"
                      value={newLinkUrl}
                      onChange={(e) => setNewLinkUrl(e.target.value)}
                      placeholder="https://..."
                      className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-xs text-white focus:outline-none"
                    />
                    <div className="flex gap-1.5">
                      <button
                        onClick={handleAddDocLink}
                        disabled={addingLink || !newLinkUrl.trim()}
                        className="flex-1 py-1 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white rounded text-xs font-semibold transition"
                      >
                        {addingLink ? '...' : 'Thêm'}
                      </button>
                      <button
                        onClick={() => setShowAddLinkForm(false)}
                        className="flex-1 py-1 bg-slate-700 text-slate-300 rounded text-xs transition"
                      >
                        Hủy
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    onClick={() => setShowAddLinkForm(true)}
                    className="w-full flex items-center gap-1.5 p-2 mt-1 text-indigo-400 hover:bg-slate-800 rounded-lg text-xs font-semibold transition"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Thêm liên kết</span>
                  </button>
                )}
              </div>

              {/* Main viewer */}
              <div className="flex-1 flex flex-col p-6 overflow-y-auto">
                <div className="max-w-5xl mx-auto w-full flex flex-col flex-1">
                  {(() => {
                    const selectedLink = selectedDocLinkId
                      ? (activeNote?.links || []).find((l: any) => l.id === selectedDocLinkId)
                      : null;
                    const currentUrl = selectedLink ? selectedLink.doc_url : activeNote?.doc_url;
                    const currentType = selectedLink ? selectedLink.doc_type : activeNote?.doc_type;

                    return (
                      <>
                        <div className="flex items-center justify-between pb-4 border-b border-slate-700 mb-4">
                          {selectedLink ? (
                            <h3 className="text-lg font-bold text-white truncate">{selectedLink.title}</h3>
                          ) : (
                            <input
                              type="text"
                              value={noteTitle}
                              onChange={(e) => setNoteTitle(e.target.value)}
                              onBlur={handleSaveDocTitle}
                              placeholder="Tiêu đề tài liệu..."
                              className="text-lg font-bold bg-transparent border-none text-white focus:outline-none w-2/3"
                            />
                          )}
                          {currentUrl && !(isEditingDocUrl && !selectedLink) && (
                            <div className="flex items-center gap-2 flex-shrink-0">
                              <span className="text-xs font-bold px-2 py-1 rounded-full bg-slate-700 text-slate-300">
                                {docTypeLabel(currentType)}
                              </span>
                              <a
                                href={safeHref(currentUrl)}
                                target="_blank"
                                rel="noreferrer"
                                className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-700 hover:bg-slate-600 text-white rounded-lg text-xs font-semibold transition"
                              >
                                <ExternalLink className="w-3.5 h-3.5" />
                                <span>Mở trong tab mới</span>
                              </a>
                              {!selectedLink && (
                                <button
                                  onClick={() => setIsEditingDocUrl(true)}
                                  className="px-3 py-1.5 bg-slate-800 border border-slate-700 hover:bg-slate-700 text-slate-300 rounded-lg text-xs font-semibold transition"
                                >
                                  Đổi liên kết
                                </button>
                              )}
                            </div>
                          )}
                        </div>

                        {!activeNote ? (
                          <div className="flex-1 flex items-center justify-center text-slate-500 text-xs">
                            Đang tải tài liệu...
                          </div>
                        ) : !currentUrl || (isEditingDocUrl && !selectedLink) ? (
                          <div className="flex-1 flex flex-col items-center justify-center gap-4 text-center px-6">
                            <FileText className="w-12 h-12 text-slate-600" />
                            <div>
                              <h3 className="font-bold text-sm text-white">Liên kết Tài liệu sống</h3>
                              <p className="text-xs text-slate-500 mt-1 max-w-md">
                                Dán link Google Docs/Sheets/Slides đã bật chia sẻ "Bất kỳ ai có liên kết".
                              </p>
                            </div>
                            <div className="flex items-center gap-2 w-full max-w-md">
                              <input
                                type="url"
                                value={docUrlInput}
                                onChange={(e) => setDocUrlInput(e.target.value)}
                                placeholder="https://docs.google.com/document/d/..."
                                className="flex-1 bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                              />
                              <button
                                onClick={handleSaveDocUrl}
                                disabled={isSavingDoc || !docUrlInput.trim()}
                                className="flex items-center gap-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white rounded-xl text-xs font-semibold transition flex-shrink-0"
                              >
                                <Save className="w-3.5 h-3.5" />
                                <span>{isSavingDoc ? 'Đang lưu...' : 'Lưu'}</span>
                              </button>
                            </div>
                            {isEditingDocUrl && (
                              <button
                                onClick={() => {
                                  setIsEditingDocUrl(false);
                                  setDocUrlInput(activeNote.doc_url || '');
                                }}
                                className="text-xs text-slate-500 hover:text-slate-300"
                              >
                                Hủy
                              </button>
                            )}
                          </div>
                        ) : (
                          (() => {
                            const embedUrl = getDocEmbedUrl(currentUrl, currentType);
                            return embedUrl ? (
                              <iframe
                                src={embedUrl}
                                className="flex-1 w-full rounded-2xl border border-slate-700/80 bg-white min-h-[500px]"
                                title={selectedLink ? selectedLink.title : activeNote.title}
                              />
                            ) : (
                              <div className="flex-1 flex flex-col items-center justify-center gap-3 text-center">
                                <LinkIcon className="w-10 h-10 text-slate-600" />
                                <p className="text-xs text-slate-500 max-w-sm">
                                  Đây là liên kết ngoài, không phải Google Docs/Sheets/Slides nên không thể
                                  nhúng trực tiếp tại đây.
                                </p>
                                <a
                                  href={safeHref(currentUrl)}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="flex items-center gap-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-semibold transition"
                                >
                                  <ExternalLink className="w-3.5 h-3.5" />
                                  <span>Mở liên kết</span>
                                </a>
                              </div>
                            );
                          })()
                        )}
                      </>
                    );
                  })()}
                </div>
              </div>
            </div>
          )}

          {/* TAB 4: KANBAN TASK BOARD */}
          {activeTab === 'kanban' && (
            <div className="flex-1 p-6 overflow-x-auto bg-slate-900">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h2 className="font-bold text-sm text-white">Bảng phân công nhiệm vụ (Kanban)</h2>
                </div>
                <button
                  onClick={() => setShowAddTaskModal(true)}
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-xs font-semibold shadow transition"
                >
                  <Plus className="w-4 h-4" />
                  <span>Thêm công việc</span>
                </button>
              </div>

              {/* Columns */}
              <div className="grid grid-cols-1 md:grid-cols-4 gap-4 min-w-[800px]">
                {[
                  { key: 'TODO', label: 'Cần làm (To-Do)', color: 'border-slate-600' },
                  { key: 'IN_PROGRESS', label: 'Đang làm (Doing)', color: 'border-amber-500' },
                  { key: 'REVIEW', label: 'Đang duyệt (Review)', color: 'border-blue-500' },
                  { key: 'DONE', label: 'Hoàn thành (Done)', color: 'border-emerald-500' },
                ].map((col) => {
                  const colTasks = tasks.filter((t) => t.status === col.key);
                  return (
                    <div key={col.key} className="bg-slate-800/60 rounded-2xl p-3 border border-slate-700/60 flex flex-col">
                      <div className="flex items-center justify-between pb-2 border-b border-slate-700/40 mb-3">
                        <span className="font-bold text-xs text-slate-300">{col.label}</span>
                        <span className="px-2 py-0.5 bg-slate-700 text-slate-300 rounded-full text-xs font-bold">
                          {colTasks.length}
                        </span>
                      </div>

                      <div className="space-y-2 flex-1 overflow-y-auto">
                        {colTasks.map((t) => (
                          <div
                            key={t.id}
                            aria-busy={t.pending ? true : undefined}
                            className={`p-3 bg-slate-800 border border-slate-700 rounded-xl shadow-sm text-xs hover:border-indigo-500 transition group ${t.pending ? 'opacity-60' : ''}`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <h4 className="font-semibold text-slate-100 flex-1">{t.title}</h4>
                              {t.pending ? (
                                <span className="shrink-0 text-xs text-slate-400">Đang lưu…</span>
                              ) : (
                              <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100 transition flex-shrink-0">
                                <button
                                  onClick={() => openEditTask(t)}
                                  className="p-1 text-slate-500 hover:text-indigo-400 hover:bg-slate-700 rounded transition"
                                  title="Sửa công việc"
                                  aria-label="Sửa công việc"
                                >
                                  <Pencil className="w-3 h-3" />
                                </button>
                                <button
                                  onClick={() => handleDeleteTask(t.id)}
                                  className="p-1 text-slate-500 hover:text-rose-400 hover:bg-slate-700 rounded transition"
                                  title="Xóa công việc"
                                  aria-label="Xóa công việc"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </div>
                              )}
                            </div>

                            {t.assignee && (
                              <div className="mt-2 flex items-center gap-1.5">
                                <div className="w-4 h-4 rounded-full bg-indigo-600 text-white flex items-center justify-center text-xs font-bold overflow-hidden flex-shrink-0">
                                  {t.assignee.avatar_url ? (
                                    <img src={t.assignee.avatar_url} alt="" className="w-full h-full object-cover" />
                                  ) : (
                                    t.assignee.full_name?.charAt(0) || 'U'
                                  )}
                                </div>
                                <span className="text-xs text-slate-500 truncate">{t.assignee.full_name}</span>
                              </div>
                            )}

                            <div className="mt-2 flex items-center justify-between text-xs text-slate-500">
                              <span className="px-1.5 py-0.5 rounded bg-slate-700 text-slate-300 font-bold">
                                {t.priority}
                              </span>
                              {/* Quick Move Status */}
                              <select
                                value={t.status}
                                disabled={t.pending}
                                aria-label="Chuyển trạng thái"
                                onChange={(e) => handleMoveTask(t.id, e.target.value)}
                                className="bg-slate-900 border border-slate-700 rounded text-xs text-slate-300 px-1 py-0.5"
                              >
                                <option value="TODO">To-Do</option>
                                <option value="IN_PROGRESS">Doing</option>
                                <option value="REVIEW">Review</option>
                                <option value="DONE">Done</option>
                              </select>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* TAB 5: POLLS */}
          {activeTab === 'polls' && (
            <div className="flex-1 p-6 overflow-y-auto bg-slate-900">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h2 className="font-bold text-sm text-white">Bình chọn nhóm</h2>
                </div>
                <button
                  onClick={() => setShowCreatePollModal(true)}
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-xs font-semibold shadow transition"
                >
                  <Plus className="w-4 h-4" />
                  <span>Tạo bình chọn</span>
                </button>
              </div>

              {polls.length === 0 ? (
                <div className="py-16 text-center text-slate-500">
                  <BarChart3 className="w-10 h-10 mx-auto mb-2 text-slate-600" />
                  <p className="text-xs">Chưa có cuộc bình chọn nào trong nhóm.</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {polls.map((poll) => {
                    const totalVotes = poll.options.reduce(
                      (sum: number, o: any) => sum + (o.votes?.length || 0),
                      0
                    );
                    const myUserId = user?.id;
                    return (
                      <div key={poll.id} className="bg-slate-800 border border-slate-700 rounded-2xl p-4">
                        <div className="flex items-center gap-2 mb-1">
                          <BarChart3 className="w-4 h-4 text-indigo-400" />
                          {poll.is_multiple_choice && (
                            <span className="text-xs px-1.5 py-0.5 bg-slate-700 text-slate-300 rounded font-bold">
                              Nhiều lựa chọn
                            </span>
                          )}
                        </div>
                        <h4 className="font-bold text-sm text-white mb-3">{poll.question}</h4>
                        <div className="space-y-2">
                          {poll.options.map((opt: any) => {
                            const voteCount = opt.votes?.length || 0;
                            const percent = totalVotes > 0 ? Math.round((voteCount / totalVotes) * 100) : 0;
                            const hasVoted = opt.votes?.some((v: any) => v.user_id === myUserId);
                            return (
                              <button
                                key={opt.id}
                                onClick={() => handleVotePoll(poll.id, opt.id)}
                                className={`w-full text-left relative overflow-hidden rounded-xl border px-3 py-2 text-xs transition ${
                                  hasVoted
                                    ? 'border-indigo-500 bg-indigo-500/10 text-indigo-200'
                                    : 'border-slate-700 hover:border-slate-500 text-slate-300'
                                }`}
                              >
                                <div
                                  className="absolute inset-y-0 left-0 bg-indigo-500/10"
                                  style={{ width: `${percent}%` }}
                                />
                                <div className="relative flex items-center justify-between">
                                  <span>{opt.option_text}</span>
                                  <span className="font-bold">{percent}% ({voteCount})</span>
                                </div>
                              </button>
                            );
                          })}
                        </div>
                        <p className="text-xs text-slate-500 mt-2">{totalVotes} lượt bình chọn</p>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* TAB 6: MEDIA / FILES / LINKS */}
          {activeTab === 'media' && (
            <div className="flex-1 p-6 overflow-y-auto bg-slate-900">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h2 className="font-bold text-sm text-white">File, ảnh & liên kết đã chia sẻ</h2>
                </div>
              </div>

              <div className="flex items-center gap-1.5 mb-4 bg-slate-800/60 p-1 rounded-xl w-fit">
                {(
                  [
                    { key: 'images', label: 'Ảnh', icon: ImageIcon },
                    { key: 'videos', label: 'Video', icon: Film },
                    { key: 'files', label: 'Tệp', icon: FolderOpen },
                    { key: 'links', label: 'Liên kết', icon: LinkIcon },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.key}
                    onClick={() => handleOpenMediaTab(tab.key)}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                      mediaTab === tab.key ? 'bg-indigo-600 text-white' : 'text-slate-500 hover:text-slate-200'
                    }`}
                  >
                    <tab.icon className="w-3.5 h-3.5" />
                    <span>{tab.label}</span>
                  </button>
                ))}
              </div>

              {mediaItems.length === 0 && !loadingMedia ? (
                <div className="py-16 text-center text-slate-500">
                  <FolderOpen className="w-10 h-10 mx-auto mb-2 text-slate-600" />
                  <p className="text-xs">Chưa có nội dung nào trong mục này.</p>
                </div>
              ) : mediaTab === 'images' ? (
                <div className="grid grid-cols-4 md:grid-cols-6 gap-2">
                  {mediaItems.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setViewerMedia({ url: m.file_url, type: 'image', name: m.file_name })}
                      className="aspect-square rounded-xl overflow-hidden bg-slate-800 border border-slate-700/60"
                    >
                      <img src={m.file_url} alt="" className="w-full h-full object-cover hover:scale-[1.03] transition-transform" />
                    </button>
                  ))}
                </div>
              ) : (
                <div className="space-y-1.5 max-w-2xl">
                  {mediaItems.map((m) =>
                    mediaTab === 'links' ? (
                      <a
                        key={m.id}
                        href={m.message}
                        target="_blank"
                        rel="noreferrer"
                        className="flex items-center gap-3 p-3 rounded-xl bg-slate-800/60 hover:bg-slate-800 border border-slate-700/50 text-xs text-slate-300 transition"
                      >
                        <LinkIcon className="w-4 h-4 flex-shrink-0 text-slate-500" />
                        <div className="min-w-0 flex-1">
                          <p className="truncate">{m.message}</p>
                          <p className="text-xs text-slate-500">{m.user?.full_name}</p>
                        </div>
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
                        className="flex items-center gap-3 p-3 rounded-xl bg-slate-800/60 hover:bg-slate-800 border border-slate-700/50 text-xs text-slate-300 transition w-full text-left"
                      >
                        {mediaTab === 'videos' ? (
                          <Film className="w-4 h-4 flex-shrink-0 text-slate-500" />
                        ) : (
                          <FileText className="w-4 h-4 flex-shrink-0 text-slate-500" />
                        )}
                        <div className="min-w-0 flex-1">
                          <p className="truncate">{m.file_name || m.message}</p>
                          <p className="text-xs text-slate-500">{m.user?.full_name}</p>
                        </div>
                      </button>
                    )
                  )}
                </div>
              )}

              {mediaCursor && mediaTab && (
                <button
                  onClick={() => loadWorkspaceMedia(mediaTab, false)}
                  disabled={loadingMedia}
                  className="mt-4 px-4 py-2 text-xs font-semibold text-indigo-400 hover:bg-slate-800 rounded-xl transition disabled:opacity-50"
                >
                  {loadingMedia ? 'Đang tải...' : 'Xem thêm'}
                </button>
              )}
            </div>
          )}

          {/* TAB: SUBGROUPS (#24) */}
          {activeTab === 'subgroups' && (
            <div className="flex-1 p-6 overflow-y-auto bg-slate-900">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h2 className="font-bold text-sm text-white">Chia nhóm nhỏ</h2>
                  <p className="text-xs text-slate-500">
                    {isManager
                      ? 'Chia lớp thành các nhóm nhỏ để làm việc riêng — mỗi nhóm có thảo luận, bảng trắng, tài liệu và Kanban riêng.'
                      : 'Chọn một nhóm nhỏ để cùng làm việc — bạn chỉ có thể ở trong một nhóm tại một thời điểm.'}
                  </p>
                </div>
                {isManager && subgroups.length > 0 && (
                  <div className="flex items-center gap-2 flex-shrink-0">
                    <button
                      onClick={() => {
                        setAddSubgroupSize(String(subgroups[0]?.max_subgroup_size || workspace?.max_subgroup_size || 4));
                        setShowAddSubgroupModal(true);
                      }}
                      className="flex items-center gap-1.5 px-3 py-1.5 bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-400 rounded-lg text-xs font-semibold transition"
                    >
                      <UserPlus2 className="w-3.5 h-3.5" />
                      <span>Thêm nhóm</span>
                    </button>
                    <button
                      onClick={handleDeleteAllSubgroups}
                      className="flex items-center gap-1.5 px-3 py-1.5 bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 rounded-lg text-xs font-semibold transition"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Xóa tất cả nhóm nhỏ</span>
                    </button>
                  </div>
                )}
              </div>

              {loadingSubgroups ? (
                <div className="py-16 text-center text-slate-500 text-xs">Đang tải...</div>
              ) : subgroups.length === 0 ? (
                <div className="py-16 text-center text-slate-500">
                  <Layers className="w-10 h-10 mx-auto mb-2 text-slate-600" />
                  <p className="text-xs mb-4">
                    {isManager ? 'Chưa chia nhóm nhỏ nào.' : 'Giảng viên/Nhóm trưởng chưa chia nhóm nhỏ.'}
                  </p>
                  {isManager && (
                    <button
                      onClick={() => setShowGenerateSubgroupsModal(true)}
                      className="flex items-center gap-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-semibold shadow transition mx-auto"
                    >
                      <UserPlus2 className="w-4 h-4" />
                      <span>Chia nhóm nhỏ</span>
                    </button>
                  )}
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {[...subgroups]
                    .sort((a, b) => {
                      const aMine = a.members?.some((m: any) => m.user_id === user?.id) ? 1 : 0;
                      const bMine = b.members?.some((m: any) => m.user_id === user?.id) ? 1 : 0;
                      return bMine - aMine; // Pin the caller's own subgroup to the top.
                    })
                    .map((sg) => {
                    const isMyGroup = sg.members?.some((m: any) => m.user_id === user?.id);
                    const memberCount = sg.members?.length || 0;
                    const isFull = !!sg.max_subgroup_size && memberCount >= sg.max_subgroup_size;
                    return (
                      <div
                        key={sg.id}
                        className={`bg-slate-800 rounded-2xl p-4 ${
                          isMyGroup ? 'border-2 border-indigo-500 ring-1 ring-indigo-500/30' : 'border border-slate-700'
                        }`}
                      >
                        <div className="flex items-center justify-between mb-2">
                          <h3 className="font-bold text-sm text-white flex items-center gap-1.5">
                            {sg.name}
                            {isMyGroup && (
                              <span
                                title="Nhóm của bạn"
                                className="flex items-center gap-0.5 text-xs font-bold px-1.5 py-0.5 rounded bg-indigo-500/20 text-indigo-300"
                              >
                                <Pin className="w-2.5 h-2.5" />
                                Của bạn
                              </span>
                            )}
                          </h3>
                          <span className={`text-xs flex items-center gap-1 ${isFull ? 'text-amber-400' : 'text-slate-500'}`}>
                            <Users className="w-3.5 h-3.5" />
                            {sg.max_subgroup_size ? `${memberCount}/${sg.max_subgroup_size}` : memberCount}
                          </span>
                        </div>
                        <div className="flex -space-x-2 mb-3">
                          {(sg.members || []).slice(0, 6).map((m: any) => (
                            <div
                              key={m.id}
                              title={m.user?.full_name}
                              className="w-7 h-7 rounded-full bg-indigo-600 text-white flex items-center justify-center text-xs font-bold border-2 border-slate-800 overflow-hidden"
                            >
                              {m.user?.avatar_url ? (
                                <img src={m.user.avatar_url} alt="" className="w-full h-full object-cover" />
                              ) : (
                                m.user?.full_name?.charAt(0) || 'U'
                              )}
                            </div>
                          ))}
                          {(sg.members?.length || 0) === 0 && (
                            <span className="text-xs text-slate-500 italic">Chưa có thành viên</span>
                          )}
                        </div>
                        <div className="flex items-center gap-2">
                          {isManager ? (
                            <Link
                              href={`/workspaces/${sg.id}`}
                              className="flex-1 text-center px-3 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-xs font-semibold transition"
                            >
                              Xem hoạt động
                            </Link>
                          ) : isMyGroup ? (
                            <>
                              <Link
                                href={`/workspaces/${sg.id}`}
                                className="flex-1 text-center px-3 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-xs font-semibold transition"
                              >
                                Vào phòng
                              </Link>
                              <button
                                onClick={() => handleLeaveSubgroup(sg.id, sg.name)}
                                className="px-3 py-1.5 bg-slate-700 hover:bg-rose-500/20 hover:text-rose-400 text-slate-300 rounded-lg text-xs font-semibold transition"
                              >
                                Rời nhóm
                              </button>
                            </>
                          ) : (
                            <button
                              onClick={() => handleJoinSubgroup(sg.id, sg.name)}
                              disabled={joiningSubgroupId === sg.id || isFull}
                              className="flex-1 px-3 py-1.5 bg-slate-700 hover:bg-indigo-600 text-slate-200 hover:text-white rounded-lg text-xs font-semibold transition disabled:opacity-50 disabled:hover:bg-slate-700"
                            >
                              {joiningSubgroupId === sg.id ? 'Đang tham gia...' : isFull ? 'Đã đầy' : 'Tham gia'}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </main>

        {/* Right Panel: Contribution Analytics — cố định từ xl, ngăn kéo ở màn nhỏ hơn */}
        {showContribution && (
          <button type="button" aria-label="Đóng panel đóng góp" onClick={() => setShowContribution(false)} className="xl:hidden fixed inset-0 z-40 bg-slate-950/50" />
        )}
        <aside
          aria-label="Đóng góp của thành viên"
          className={`${showContribution ? 'flex fixed inset-y-0 right-0 z-50 shadow-2xl max-w-[85vw]' : 'hidden'} xl:static xl:z-auto xl:flex xl:shadow-none w-72 min-h-0 bg-slate-800 xl:bg-slate-800/80 border-l border-slate-700/60 flex-col flex-shrink-0`}
        >
          {/* Contribution Analytics Section: lớp đông (vài chục SV) thì danh sách tự cuộn trong panel thay vì tràn ra ngoài. */}
          <div className="p-3 border-t border-slate-700/60 bg-slate-800/40 flex-1 min-h-0 flex flex-col">
            <h4 className="shrink-0 font-bold text-xs text-slate-500 mb-2 flex items-center gap-1.5">
              <Award className="w-3.5 h-3.5 text-amber-400" />
              <span className="flex-1">Đóng góp của thành viên</span>
              <button type="button" onClick={() => setShowContribution(false)} aria-label="Đóng" className="xl:hidden p-1.5 -m-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-700">
                <X className="w-4 h-4" />
              </button>
            </h4>
            {/* pb-16: chừa chỗ cho nút "Hỏi AI Tutor" nổi ở góc dưới để không che dòng cuối. */}
            <div className="space-y-2 text-xs flex-1 min-h-0 overflow-y-auto overscroll-contain pr-1 pb-16">
              {workspace.members?.length > 0 ? (() => {
                // Compute real contribution percentages from DB data
                const totalPts = workspace.members.reduce(
                  (sum: number, m: any) => sum + (m.contribution_points || 0),
                  0
                );
                // Nhóm trưởng trước, sau đó người đóng góp nhiều nhất lên đầu.
                const ranked = [...workspace.members].sort(
                  (a: any, b: any) => Number(b.role === 'OWNER') - Number(a.role === 'OWNER') || (b.contribution_points || 0) - (a.contribution_points || 0),
                );
                return ranked.map((m: any) => {
                  const pts = m.contribution_points || 0;
                  const percent = totalPts > 0 ? Math.round((pts / totalPts) * 100) : 0;
                  const roleColor =
                    m.role === 'OWNER'
                      ? 'from-amber-500 to-orange-500'
                      : m.role === 'DEPUTY'
                      ? 'from-sky-500 to-blue-500'
                      : 'from-indigo-500 to-purple-500';
                  return (
                    <div key={m.id}>
                      <div className="flex items-center justify-between gap-2 text-slate-300 mb-1">
                        <span className="min-w-0 flex-1 flex items-center gap-1" title={m.user?.full_name}>
                          {m.role === 'OWNER' && <span className="shrink-0 text-amber-400" title="Nhóm trưởng">👑</span>}
                          <span className="truncate">{m.user?.full_name}</span>
                        </span>
                        <div className="shrink-0 flex items-center gap-1.5">
                          <span className="text-xs text-slate-500">{pts}pt</span>
                          <span className="font-bold text-indigo-400">{percent}%</span>
                        </div>
                      </div>
                      <div className="h-1.5 w-full bg-slate-700 rounded-full overflow-hidden">
                        <div
                          className={`h-full bg-gradient-to-r ${roleColor} rounded-full transition-bar duration-[400ms]`}
                          style={{ width: `${percent}%` }}
                        />
                      </div>
                    </div>
                  );
                });
              })() : (
                <p className="text-slate-500 text-xs">Chưa có dữ liệu đóng góp.</p>
              )}
            </div>
          </div>
        </aside>
      </div>

      {/* JITSI MEET MODAL */}
      {showJitsiModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex flex-col">
          <div className="h-12 bg-slate-900 px-4 flex items-center justify-between border-b border-slate-800 text-white">
            <div className="flex items-center gap-2 font-bold text-xs">
              <Video className="w-4 h-4 text-emerald-400" />
              <span>Phòng họp nhóm trực tuyến (Jitsi Meet): {workspace.jitsi_room_code}</span>
            </div>
            <button
              onClick={() => setShowJitsiModal(false)}
              aria-label="Đóng phòng họp"
              className="p-1 text-slate-500 hover:text-white rounded-lg"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
          <iframe
            src={jitsiEmbedUrl(workspace.jitsi_room_code)}
            allow="camera; microphone; fullscreen; display-capture"
            className="flex-1 w-full h-full border-none"
            title="Jitsi Meet"
          />
        </div>
      )}

      {/* ADD TASK MODAL */}
      {showAddTaskModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-800 rounded-2xl max-w-md w-full p-5 border border-slate-700 text-white shadow-2xl">
            <h3 className="font-bold text-sm mb-3">Tạo công việc mới (Kanban)</h3>
            <form onSubmit={handleCreateTask} className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-500 mb-1">Tên nhiệm vụ</label>
                <input
                  type="text"
                  required
                  value={newTaskTitle}
                  onChange={(e) => setNewTaskTitle(e.target.value)}
                  placeholder="Ví dụ: Thiết kế giao diện Whiteboard..."
                  className="w-full bg-slate-900 border border-slate-700 rounded-lg p-2.5 text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div>
                <label className="block text-slate-500 mb-1">Mức độ ưu tiên</label>
                <select
                  value={newTaskPriority}
                  onChange={(e) => setNewTaskPriority(e.target.value)}
                  className="w-full bg-slate-900 border border-slate-700 rounded-lg p-2.5 text-white focus:outline-none"
                >
                  <option value="LOW">Thấp (Low)</option>
                  <option value="MEDIUM">Trung bình (Medium)</option>
                  <option value="HIGH">Cao (High)</option>
                  <option value="URGENT">Khẩn cấp (Urgent)</option>
                </select>
              </div>

              <div>
                <label className="block text-slate-500 mb-1">Giao cho</label>
                <select
                  value={newTaskAssignee}
                  onChange={(e) => setNewTaskAssignee(e.target.value)}
                  className="w-full bg-slate-900 border border-slate-700 rounded-lg p-2.5 text-white focus:outline-none"
                >
                  <option value="">-- Chưa giao --</option>
                  {workspace.members?.map((m: any) => (
                    <option key={m.user_id} value={m.user_id}>
                      {m.user?.full_name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddTaskModal(false)}
                  className="px-3 py-1.5 rounded-lg bg-slate-700 text-slate-300 hover:bg-slate-600"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 rounded-lg bg-indigo-600 text-white font-semibold hover:bg-indigo-500"
                >
                  Tạo thẻ việc
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* EDIT TASK MODAL */}
      {editingTask && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-800 rounded-2xl max-w-md w-full p-5 border border-slate-700 text-white shadow-2xl">
            <h3 className="font-bold text-sm mb-3">Sửa công việc</h3>
            <form onSubmit={handleUpdateTask} className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-500 mb-1">Tên nhiệm vụ</label>
                <input
                  type="text"
                  required
                  value={editTaskTitle}
                  onChange={(e) => setEditTaskTitle(e.target.value)}
                  className="w-full bg-slate-900 border border-slate-700 rounded-lg p-2.5 text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div>
                <label className="block text-slate-500 mb-1">Mức độ ưu tiên</label>
                <select
                  value={editTaskPriority}
                  onChange={(e) => setEditTaskPriority(e.target.value)}
                  className="w-full bg-slate-900 border border-slate-700 rounded-lg p-2.5 text-white focus:outline-none"
                >
                  <option value="LOW">Thấp (Low)</option>
                  <option value="MEDIUM">Trung bình (Medium)</option>
                  <option value="HIGH">Cao (High)</option>
                  <option value="URGENT">Khẩn cấp (Urgent)</option>
                </select>
              </div>

              <div>
                <label className="block text-slate-500 mb-1">Giao cho</label>
                <select
                  value={editTaskAssignee}
                  onChange={(e) => setEditTaskAssignee(e.target.value)}
                  className="w-full bg-slate-900 border border-slate-700 rounded-lg p-2.5 text-white focus:outline-none"
                >
                  <option value="">-- Chưa giao --</option>
                  {workspace.members?.map((m: any) => (
                    <option key={m.user_id} value={m.user_id}>
                      {m.user?.full_name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingTask(null)}
                  className="px-3 py-1.5 rounded-lg bg-slate-700 text-slate-300 hover:bg-slate-600"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 rounded-lg bg-indigo-600 text-white font-semibold hover:bg-indigo-500"
                >
                  Lưu thay đổi
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* CREATE POLL MODAL */}
      {showCreatePollModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-800 rounded-2xl max-w-md w-full p-5 border border-slate-700 text-white shadow-2xl">
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-bold text-sm flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-indigo-400" />
                Tạo bình chọn nhóm
              </h3>
              <button
                onClick={() => setShowCreatePollModal(false)}
                className="text-slate-500 hover:text-slate-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreatePollSubmit} className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-500 mb-1">Câu hỏi bình chọn</label>
                <input
                  type="text"
                  required
                  value={pollQuestion}
                  onChange={(e) => setPollQuestion(e.target.value)}
                  placeholder="Ví dụ: Nhóm chọn công nghệ nào cho Backend?"
                  className="w-full bg-slate-900 border border-slate-700 rounded-lg p-2.5 text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div>
                <label className="block text-slate-500 mb-1">Các phương án</label>
                <div className="space-y-2">
                  {pollOptions.map((opt, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <input
                        type="text"
                        value={opt}
                        onChange={(e) => handlePollOptionChange(idx, e.target.value)}
                        placeholder={`Phương án ${idx + 1}`}
                        className="flex-1 bg-slate-900 border border-slate-700 rounded-lg p-2 text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                      {pollOptions.length > 2 && (
                        <button
                          type="button"
                          onClick={() => handleRemovePollOption(idx)}
                          className="text-slate-500 hover:text-rose-400"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
                {pollOptions.length < 6 && (
                  <button
                    type="button"
                    onClick={handleAddPollOption}
                    className="mt-2 text-indigo-400 hover:text-indigo-300 text-xs font-semibold flex items-center gap-1"
                  >
                    <Plus className="w-3 h-3" /> Thêm phương án
                  </button>
                )}
              </div>

              <label className="flex items-center gap-2 text-slate-300">
                <input
                  type="checkbox"
                  checked={pollIsMultiple}
                  onChange={(e) => setPollIsMultiple(e.target.checked)}
                  className="w-3.5 h-3.5 accent-indigo-600"
                />
                Cho phép chọn nhiều phương án
              </label>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreatePollModal(false)}
                  className="px-3 py-1.5 rounded-lg bg-slate-700 text-slate-300 hover:bg-slate-600"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingPoll}
                  className="px-4 py-1.5 rounded-lg bg-indigo-600 text-white font-semibold hover:bg-indigo-500 disabled:opacity-50"
                >
                  {isSubmittingPoll ? 'Đang tạo...' : 'Tạo bình chọn'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {workspace.course?.id ? <AiTutorPanel courseId={workspace.course.id} /> : null}
    </div>
  );
}

/** Chặn theo đăng nhập/vai trò bằng AuthGate dùng chung. */
export default function GuardedWorkspaceDetailPage(props: any) {
  return (
    <AuthGate>
      <WorkspaceDetailPage {...props} />
    </AuthGate>
  );
}
