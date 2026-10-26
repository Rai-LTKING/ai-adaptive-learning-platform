/** Kiểu dữ liệu cộng tác, khớp phản hồi REST/Socket.IO của collab-service. */
import type { Role } from './auth';

export interface ChatUser {
  id: string;
  full_name: string;
  avatar_url?: string | null;
  role?: Role | string;
  student_code?: string | null;
  instructor_code?: string | null;
  email?: string | null;
  department?: string | null;
}

export type MessageType = 'TEXT' | 'IMAGE' | 'FILE' | 'AUDIO' | 'SYSTEM' | 'POLL';

export interface ChatMessage {
  id: string;
  workspace_id?: string | null;
  channel_id?: string | null;
  conversation_id?: string | null;
  user_id: string;
  message: string;
  type: MessageType;
  file_url?: string | null;
  file_name?: string | null;
  file_size?: number | null;
  mime_type?: string | null;
  reply_to_id?: string | null;
  reply_to?: { id: string; message: string; user?: { id: string; full_name: string } | null } | null;
  is_pinned?: boolean;
  reactions?: Record<string, string[]> | null;
  is_deleted?: boolean;
  sent_at: string;
  user?: ChatUser | null;
  /** Chỉ có ở phía app: tin đang gửi / gửi lỗi (cập nhật lạc quan). */
  local_status?: 'sending' | 'failed';
}

export type ConversationType = 'DIRECT' | 'GROUP';

export interface ConversationMember {
  id: string;
  user_id: string;
  role: string;
  status: string;
  user: ChatUser;
}

export interface Conversation {
  id: string;
  type: ConversationType;
  workspace_id: string | null;
  workspace: { id: string; name: string; workspace_type: WorkspaceType; jitsi_room_code: string | null; avatar_url: string | null } | null;
  title: string | null;
  avatar_url: string | null;
  otherUser: ChatUser | null;
  membersCount: number;
  members: ConversationMember[];
  is_pinned: boolean;
  is_muted: boolean;
  lastMessage: ChatMessage | null;
  lastActivityAt: string;
}

export type WorkspaceType = 'COURSE_GROUP' | 'ASSIGNMENT_TEAM' | 'STUDY_POD' | 'SUBGROUP';
export type WorkspaceRole = 'OWNER' | 'DEPUTY' | 'MENTOR' | 'MEMBER';

export interface WorkspaceMember {
  id: string;
  user_id: string;
  role: WorkspaceRole;
  status?: string;
  contribution_points?: number;
  contribution_percentage?: number;
  last_active_at?: string;
  user: ChatUser;
}

export type TaskStatus = 'TODO' | 'IN_PROGRESS' | 'REVIEW' | 'DONE';
export type TaskPriority = 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';

export interface WorkspaceTask {
  id: string;
  workspace_id: string;
  title: string;
  description?: string | null;
  status: TaskStatus;
  priority: TaskPriority;
  assignee_id?: string | null;
  due_date?: string | null;
  order_index?: number;
  completed_at?: string | null;
  assignee?: { id: string; full_name: string; avatar_url?: string | null } | null;
  creator?: { id: string; full_name: string } | null;
}

export interface PollOption {
  id: string;
  option_text: string;
  votes: { user_id: string }[];
}

export interface Poll {
  id: string;
  workspace_id?: string | null;
  conversation_id?: string | null;
  question: string;
  is_anonymous?: boolean;
  is_multiple_choice: boolean;
  is_closed?: boolean;
  expires_at?: string | null;
  created_at: string;
  creator?: { id: string; full_name: string } | null;
  options: PollOption[];
}

export interface WorkspaceChannel {
  id: string;
  name: string;
  type: 'TEXT' | 'ANNOUNCEMENT' | 'VOICE';
  is_default: boolean;
}

export interface SharedNote {
  id: string;
  title: string;
  doc_url?: string | null;
  doc_type?: string | null;
  updated_at: string;
  author?: { id: string; full_name: string } | null;
  links?: { id: string; title: string; doc_url: string; doc_type?: string | null }[];
}

export interface Workspace {
  id: string;
  name: string;
  description?: string | null;
  avatar_url?: string | null;
  workspace_type: WorkspaceType;
  jitsi_room_code: string | null;
  course?: { id: string; title: string; course_code?: string | null } | null;
  assignment?: { id: string; title: string; due_date: string } | null;
  members: WorkspaceMember[];
  _count?: { members: number; tasks: number; notes: number };
  updated_at?: string;
}

export interface WorkspaceDetail extends Workspace {
  channels: WorkspaceChannel[];
  tasks: WorkspaceTask[];
  polls: Poll[];
  notes: SharedNote[];
}

/** Cuộc gọi họp nhóm đang tới (`meeting_incoming_banner`). */
export interface IncomingMeeting {
  caller: { id: string; full_name: string; avatar_url?: string | null };
  roomCode: string;
  workspaceId: string;
  startedAt: string;
}
