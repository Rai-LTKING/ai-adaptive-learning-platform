import { prisma } from '../prisma';

export interface AccessUser {
  id: string;
  role: string;
}

export interface MembershipFacts {
  role: string;
  status: string;
}

/**
 * Ai được đọc/ghi nội dung một workspace (tin nhắn kênh, Kanban, bình chọn, bảng trắng, cuộc họp):
 * admin, người tạo, giảng viên của khóa, thành viên ACTIVE, hoặc người quản lý workspace cha (nhóm con).
 * Hàm thuần để test được; bản có truy vấn DB là `canAccessWorkspace`.
 */
export function workspaceAccessDecision(input: {
  user: AccessUser;
  createdBy: string | null;
  courseInstructorId: string | null;
  membership: MembershipFacts | null;
  parentManager: boolean;
}): boolean {
  const { user } = input;
  if (user.role === 'ADMIN') return true;
  if (input.createdBy === user.id || input.courseInstructorId === user.id) return true;
  if (input.membership?.status === 'ACTIVE') return true;
  return input.parentManager;
}

/** Chỉ thành viên đang ACTIVE của cuộc trò chuyện mới đọc/gửi được tin. */
export function conversationAccessDecision(membership: { status: string } | null): boolean {
  return membership?.status === 'ACTIVE';
}

/** Quản lý workspace cha: người tạo, giảng viên khóa, hoặc OWNER/DEPUTY của workspace cha. */
export function parentManagerDecision(input: { user: AccessUser; createdBy: string | null; courseInstructorId: string | null; membership: MembershipFacts | null }): boolean {
  const { user } = input;
  return input.createdBy === user.id || input.courseInstructorId === user.id || input.membership?.role === 'OWNER' || input.membership?.role === 'DEPUTY';
}

export async function canAccessWorkspace(workspaceId: string, user: AccessUser): Promise<boolean> {
  const workspace = await prisma.workspaces.findUnique({
    where: { id: workspaceId },
    select: { created_by: true, parent_workspace_id: true, course: { select: { instructor_id: true } } },
  });
  if (!workspace) return false;
  const membership = await prisma.workspace_Members.findUnique({
    where: { workspace_id_user_id: { workspace_id: workspaceId, user_id: user.id } },
    select: { role: true, status: true },
  });
  const base = { user, createdBy: workspace.created_by, courseInstructorId: workspace.course?.instructor_id ?? null, membership };
  if (workspaceAccessDecision({ ...base, parentManager: false })) return true;
  if (!workspace.parent_workspace_id) return false;

  const parent = await prisma.workspaces.findUnique({
    where: { id: workspace.parent_workspace_id },
    select: { created_by: true, course: { select: { instructor_id: true } } },
  });
  const parentMembership = await prisma.workspace_Members.findUnique({
    where: { workspace_id_user_id: { workspace_id: workspace.parent_workspace_id, user_id: user.id } },
    select: { role: true, status: true },
  });
  return parentManagerDecision({ user, createdBy: parent?.created_by ?? null, courseInstructorId: parent?.course?.instructor_id ?? null, membership: parentMembership });
}

export async function canAccessConversation(conversationId: string, userId: string): Promise<boolean> {
  const membership = await prisma.direct_Conversation_Members.findUnique({
    where: { conversation_id_user_id: { conversation_id: conversationId, user_id: userId } },
    select: { status: true },
  });
  return conversationAccessDecision(membership);
}

/** Một tin nhắn / bình chọn hiển thị ở workspace và/hoặc cuộc trò chuyện: được phép nếu vào được một trong hai. */
export interface RoomRef {
  workspace_id: string | null;
  conversation_id: string | null;
}

/**
 * Bộ nhớ đệm quyền theo từng socket (chỉ nhớ kết quả "được phép", hết hạn sau `ttlMs`) để các sự kiện liên tục
 * như gửi tin, react, kéo thẻ Kanban không phải truy vấn quyền mỗi lần, nhưng thành viên bị xóa vẫn mất quyền sớm.
 */
export function createAccessCache(
  user: AccessUser,
  checks: { workspace: (id: string, user: AccessUser) => Promise<boolean>; conversation: (id: string, userId: string) => Promise<boolean> } = {
    workspace: canAccessWorkspace,
    conversation: canAccessConversation,
  },
  ttlMs = 5 * 60_000,
  now: () => number = Date.now,
) {
  const allowed = new Map<string, number>();
  const cached = async (key: string, check: () => Promise<boolean>) => {
    const until = allowed.get(key);
    if (until !== undefined && until > now()) return true;
    const ok = await check();
    if (ok) allowed.set(key, now() + ttlMs);
    else allowed.delete(key);
    return ok;
  };
  const workspace = (id: string | null | undefined) => (id ? cached(`workspace:${id}`, () => checks.workspace(id, user)) : Promise.resolve(false));
  const conversation = (id: string | null | undefined) => (id ? cached(`conv:${id}`, () => checks.conversation(id, user.id)) : Promise.resolve(false));
  const room = async (ref: RoomRef | null | undefined) => {
    if (!ref) return false;
    if (ref.conversation_id && (await conversation(ref.conversation_id))) return true;
    return ref.workspace_id ? workspace(ref.workspace_id) : false;
  };
  return { workspace, conversation, room, forget: (key: string) => allowed.delete(key) };
}

export type AccessCache = ReturnType<typeof createAccessCache>;

/** REST: tin nhắn/bình chọn thuộc phòng nào thì người dùng phải vào được phòng đó. */
export async function canAccessRoom(ref: RoomRef | null | undefined, user: AccessUser): Promise<boolean> {
  if (!ref) return false;
  if (ref.conversation_id && (await canAccessConversation(ref.conversation_id, user.id))) return true;
  return ref.workspace_id ? canAccessWorkspace(ref.workspace_id, user) : false;
}
