import { prisma } from '../prisma';

/**
 * Shared helpers for creating a Workspace + its default channel/canvas/notes,
 * and for keeping a Workspace's membership in sync with its optionally-linked
 * group Direct_Conversation (the "sync chat with workspace" toggle). Used by
 * both workspace.routes.ts (workspace-first creation) and
 * conversation.routes.ts (group-chat-first creation with workspace sync) so
 * the two flows never diverge.
 */

export interface CreateWorkspaceBundleParams {
  name: string;
  description?: string | null;
  courseId?: string | null;
  assignmentId?: string | null;
  workspaceType?: string;
  createdBy: string;
  memberIds?: string[];
}

export async function createWorkspaceBundle(params: CreateWorkspaceBundleParams) {
  const { name, description, courseId, assignmentId, workspaceType, createdBy, memberIds = [] } = params;
  const randomRoomCode = `lms-${Math.random().toString(36).substring(2, 9)}`;
  const uniqueMemberIds = Array.from(new Set(memberIds.filter((id) => id !== createdBy)));

  return prisma.workspaces.create({
    data: {
      name: name.trim(),
      description: description?.trim() || null,
      course_id: courseId || null,
      assignment_id: assignmentId || null,
      workspace_type: (workspaceType as any) || (courseId ? 'COURSE_GROUP' : 'STUDY_POD'),
      created_by: createdBy,
      jitsi_room_code: randomRoomCode,
      members: {
        create: [
          { user_id: createdBy, role: 'OWNER' },
          ...uniqueMemberIds.map((id) => ({ user_id: id, role: 'MEMBER' as const })),
        ],
      },
      channels: {
        create: {
          name: 'chung',
          description: 'Kênh thảo luận chung của nhóm',
          type: 'TEXT',
          is_default: true,
        },
      },
      canvas: {
        create: {
          title: `Bảng trắng - ${name.trim()}`,
          canvas_data: { objects: [], version: '1.0' },
          last_modified_by: createdBy,
        },
      },
      notes: {
        create: {
          author_id: createdBy,
          title: 'Ghi chú & Kế hoạch học tập',
          content:
            '<h2>Chào mừng đến với Không gian Cộng tác Nhóm!</h2><p>Cùng nhau ghi lại mục tiêu và phân công công việc tại đây.</p>',
        },
      },
    },
    include: {
      members: { include: { user: { select: { id: true, full_name: true, avatar_url: true } } } },
      channels: true,
      canvas: true,
      notes: true,
    },
  });
}

export interface CreateLinkedGroupConversationParams {
  workspaceId: string;
  title: string;
  avatarUrl?: string | null;
  createdBy: string;
  memberIds: string[];
}

export async function createLinkedGroupConversation(params: CreateLinkedGroupConversationParams) {
  const { workspaceId, title, avatarUrl, createdBy, memberIds } = params;
  const uniqueOthers = Array.from(new Set(memberIds.filter((id) => id !== createdBy)));

  const conversation = await prisma.direct_Conversations.create({
    data: {
      type: 'GROUP',
      title: title.trim(),
      avatar_url: avatarUrl || null,
      created_by: createdBy,
      workspace_id: workspaceId,
      members: {
        create: [
          { user_id: createdBy, role: 'OWNER' },
          ...uniqueOthers.map((id) => ({ user_id: id, role: 'MEMBER' as const })),
        ],
      },
    },
    include: {
      members: { include: { user: { select: { id: true, full_name: true, avatar_url: true } } } },
    },
  });

  await prisma.chat_Messages.create({
    data: {
      conversation_id: conversation.id,
      user_id: createdBy,
      type: 'SYSTEM',
      message: `Nhóm chat đã được đồng bộ với Không gian cộng tác "${title.trim()}".`,
    },
  });

  return conversation;
}

/** Add (or unhide) a user in the group chat linked to a workspace, if one exists. */
export async function syncMemberToLinkedConversation(workspaceId: string, userId: string, role: 'OWNER' | 'DEPUTY' | 'MEMBER' | 'MENTOR' = 'MEMBER') {
  const conv = await prisma.direct_Conversations.findFirst({ where: { workspace_id: workspaceId } });
  if (!conv) return null;

  return prisma.direct_Conversation_Members
    .upsert({
      where: { conversation_id_user_id: { conversation_id: conv.id, user_id: userId } },
      create: { conversation_id: conv.id, user_id: userId, role },
      update: { is_hidden: false },
    })
    .catch(() => null);
}

/** Remove a user from the group chat linked to a workspace, if one exists. */
export async function removeMemberFromLinkedConversation(workspaceId: string, userId: string) {
  const conv = await prisma.direct_Conversations.findFirst({ where: { workspace_id: workspaceId } });
  if (!conv) return null;

  await prisma.direct_Conversation_Members
    .delete({ where: { conversation_id_user_id: { conversation_id: conv.id, user_id: userId } } })
    .catch(() => null);
  return conv.id;
}

/**
 * Post a SYSTEM chat message into a workspace's default channel (mirrored into its linked
 * group chat, if any) so membership events — created, joined, left, removed, approved — show
 * up in the discussion the same way conversation-side system messages already do. `actorId`
 * is whoever's action produced the event; system messages render as a centered notice with no
 * avatar (see the SYSTEM branch in the workspace/messages pages), so it only matters for the
 * FK and audit trail, not for display.
 */
export async function postWorkspaceSystemMessage(io: any, workspaceId: string, actorId: string, message: string) {
  const defaultChannel = await prisma.workspace_Channels.findFirst({
    where: { workspace_id: workspaceId, is_default: true },
    select: { id: true },
  });
  if (!defaultChannel) return null;

  const linkedConv = await prisma.direct_Conversations.findFirst({
    where: { workspace_id: workspaceId },
    select: { id: true },
  });

  const msg = await prisma.chat_Messages.create({
    data: {
      workspace_id: workspaceId,
      channel_id: defaultChannel.id,
      conversation_id: linkedConv?.id || null,
      user_id: actorId,
      type: 'SYSTEM',
      message,
    },
    include: { user: { select: { id: true, full_name: true, avatar_url: true } } },
  });

  const rooms = [`workspace:${workspaceId}`];
  if (linkedConv) rooms.push(`conv:${linkedConv.id}`);
  io?.to(rooms).emit('new_message', msg);

  return msg;
}

/** Mirror a workspace role change into the linked group chat's member role, if one exists. */
export async function updateMemberRoleInLinkedConversation(workspaceId: string, userId: string, role: 'OWNER' | 'DEPUTY' | 'MEMBER' | 'MENTOR') {
  const conv = await prisma.direct_Conversations.findFirst({ where: { workspace_id: workspaceId } });
  if (!conv) return null;

  return prisma.direct_Conversation_Members
    .update({
      where: { conversation_id_user_id: { conversation_id: conv.id, user_id: userId } },
      data: { role },
    })
    .catch(() => null);
}
