import Redis from 'ioredis';
import { prisma } from '../prisma';

/**
 * Auto-provisions the Collaborative Workspace + synced group chat that
 * belongs to a course, and keeps their membership in sync with course
 * enrollment. lms-api and collab-service are independent processes that
 * share one Postgres via the same @prisma/client (see notification.service.ts
 * for the established precedent) — there is no HTTP call between them.
 *
 * For realtime push to already-open collab-service sockets, this publishes
 * a lightweight event on the `collab:sync` Redis channel that collab-service
 * subscribes to and re-broadcasts to the right Socket.IO room. This is
 * best-effort: if Redis is unavailable, the database writes below still
 * succeed and clients simply pick up the change on next fetch/reconnect.
 *
 * Deliberately NOT using redis.service.ts's cache client here: that client's
 * REDIS_URL is configured for lms-api's own caching needs and may point at a
 * different Redis instance than collab-service's socket adapter. The sync
 * bridge needs its own connection to whichever Redis collab-service is
 * actually listening on (COLLAB_SYNC_REDIS_URL, defaulting to the same
 * localhost instance collab-service itself defaults to).
 */

const COLLAB_SYNC_CHANNEL = 'collab:sync';
const COLLAB_SYNC_REDIS_URL = process.env.COLLAB_SYNC_REDIS_URL || 'redis://localhost:6379';

let bridgeClient: Redis | null = null;

function getBridgeClient(): Redis {
  if (!bridgeClient) {
    bridgeClient = new Redis(COLLAB_SYNC_REDIS_URL, {
      maxRetriesPerRequest: 1,
      lazyConnect: true,
      retryStrategy: (times) => (times > 3 ? null : Math.min(times * 200, 2000)),
    });
    bridgeClient.on('error', (err) => {
      console.warn('⚠️ [Collab Sync Bridge] Redis error:', err.message);
    });
  }
  return bridgeClient;
}

async function publishCollabSync(room: string, event: string, data: any) {
  try {
    const redis = getBridgeClient();
    await redis.publish(COLLAB_SYNC_CHANNEL, JSON.stringify({ room, event, data }));
  } catch {
    // Non-critical: realtime push is best-effort, DB state is already correct.
  }
}

/**
 * Creates the COURSE_GROUP Workspace + linked group chat for a newly created
 * course, with the instructor as OWNER. Safe to call even if one already
 * exists for the course (no-ops in that case).
 */
export async function provisionCourseWorkspace(params: {
  courseId: string;
  courseTitle: string;
  instructorId: string;
}) {
  try {
    const { courseId, courseTitle, instructorId } = params;

    const existing = await prisma.workspaces.findFirst({ where: { course_id: courseId } });
    if (existing) return existing;

    const workspace = await prisma.workspaces.create({
      data: {
        name: courseTitle,
        description: `Không gian cộng tác của khóa học "${courseTitle}"`,
        course_id: courseId,
        created_by: instructorId,
        workspace_type: 'COURSE_GROUP',
        jitsi_room_code: `LMS_Course_${Date.now()}`,
        members: { create: { user_id: instructorId, role: 'OWNER' } },
        channels: {
          create: { name: 'chung', description: 'Kênh thảo luận chung của lớp học', type: 'TEXT', is_default: true },
        },
        canvas: {
          create: { title: `Bảng trắng - ${courseTitle}`, canvas_data: { objects: [], version: '1.0' }, last_modified_by: instructorId },
        },
        notes: {
          create: {
            author_id: instructorId,
            title: 'Ghi chú lớp học',
            content: `<h2>Chào mừng đến với lớp học "${courseTitle}"!</h2><p>Không gian này tự động đồng bộ với danh sách sinh viên ghi danh khóa học.</p>`,
          },
        },
      },
    });

    const conversation = await prisma.direct_Conversations.create({
      data: {
        type: 'GROUP',
        title: courseTitle,
        created_by: instructorId,
        workspace_id: workspace.id,
        members: { create: { user_id: instructorId, role: 'OWNER' } },
      },
    });

    await prisma.chat_Messages.create({
      data: {
        conversation_id: conversation.id,
        user_id: instructorId,
        type: 'SYSTEM',
        message: `Nhóm chat lớp học "${courseTitle}" đã được tạo tự động.`,
      },
    });

    await publishCollabSync(`user:${instructorId}`, 'workspace_added', workspace);

    return workspace;
  } catch (error: any) {
    console.error('Error provisioning course workspace:', error.message);
    return null;
  }
}

/**
 * Adds or removes a student from the course's linked Workspace + group chat
 * to mirror an enrollment change. No-ops silently if the course has no
 * linked workspace (e.g. it predates this feature, or wasn't a COURSE_GROUP).
 */
export async function syncCourseMembership(params: {
  courseId: string;
  userId: string;
  action: 'add' | 'remove';
}) {
  try {
    const { courseId, userId, action } = params;

    const workspace = await prisma.workspaces.findFirst({ where: { course_id: courseId } });
    if (!workspace) return;

    const conversation = await prisma.direct_Conversations.findFirst({ where: { workspace_id: workspace.id } });

    if (action === 'add') {
      const member = await prisma.workspace_Members.upsert({
        where: { workspace_id_user_id: { workspace_id: workspace.id, user_id: userId } },
        create: { workspace_id: workspace.id, user_id: userId, role: 'MEMBER' },
        update: {},
        include: { user: { select: { id: true, full_name: true, avatar_url: true, role: true, student_code: true } } },
      });

      if (conversation) {
        await prisma.direct_Conversation_Members.upsert({
          where: { conversation_id_user_id: { conversation_id: conversation.id, user_id: userId } },
          create: { conversation_id: conversation.id, user_id: userId, role: 'MEMBER' },
          update: { is_hidden: false },
        });
      }

      await publishCollabSync(`workspace:${workspace.id}`, 'member_added', member);
      if (conversation) {
        await publishCollabSync(`conv:${conversation.id}`, 'conversation_members_added', {
          conversationId: conversation.id,
          userIds: [userId],
        });
      }
      // The newly-enrolled student's own socket isn't in the workspace room yet
      // (they haven't opened it) — push to their personal room so /workspaces
      // and /messages refresh live instead of only on next page load.
      await publishCollabSync(`user:${userId}`, 'workspace_added', workspace);
    } else {
      await prisma.workspace_Members.delete({
        where: { workspace_id_user_id: { workspace_id: workspace.id, user_id: userId } },
      }).catch(() => {});

      if (conversation) {
        await prisma.direct_Conversation_Members.delete({
          where: { conversation_id_user_id: { conversation_id: conversation.id, user_id: userId } },
        }).catch(() => {});
      }

      await publishCollabSync(`workspace:${workspace.id}`, 'member_removed', { workspaceId: workspace.id, userId });
      await publishCollabSync(`user:${userId}`, 'workspace_removed', { workspaceId: workspace.id });
      if (conversation) {
        await publishCollabSync(`conv:${conversation.id}`, 'conversation_member_removed', {
          conversationId: conversation.id,
          userId,
        });
      }
    }
  } catch (error: any) {
    console.error('Error syncing course membership to collab workspace:', error.message);
  }
}
