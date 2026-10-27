import { Router, Response } from 'express';
import { revokeRoomAccess } from '../services/room-access';
import { Server } from 'socket.io';
import { authenticateToken, AuthenticatedRequest } from '../middlewares/auth.middleware';
import { prisma } from '../prisma';
import { createNotification } from '../services/notification.service';
import { addContributionPoints } from '../services/contribution.service';
import { messagePage } from '../services/message-page';
import {
  createWorkspaceBundle,
  createLinkedGroupConversation,
  syncMemberToLinkedConversation,
  removeMemberFromLinkedConversation,
  updateMemberRoleInLinkedConversation,
  postWorkspaceSystemMessage,
} from '../services/workspace-sync.service';

const router = Router();
router.use(authenticateToken);

// Retrieve the shared Socket.IO instance so REST-triggered mutations can broadcast realtime too.
function getIO(req: AuthenticatedRequest): Server | undefined {
  return req.app.get('io');
}

// Classify a pasted document link so the frontend knows how to embed it. Live Docs is
// intentionally just a link to an externally-hosted doc (Google Docs/Sheets/Slides) rather
// than a custom collaborative editor — Google already handles realtime co-editing.
/** Liên kết tài liệu/bài làm: chỉ http(s) (chặn javascript:, data:… khi hiển thị thành link). */
function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

const TASK_STATUSES = new Set(['TODO', 'IN_PROGRESS', 'REVIEW', 'DONE']);
const TASK_PRIORITIES = new Set(['LOW', 'MEDIUM', 'HIGH', 'URGENT']);

async function isActiveMember(workspaceId: string, userId: string): Promise<boolean> {
  const member = await prisma.workspace_Members.findUnique({
    where: { workspace_id_user_id: { workspace_id: workspaceId, user_id: userId } },
    select: { status: true },
  });
  return member?.status === 'ACTIVE';
}

function detectDocType(url: string): 'google_docs' | 'google_sheets' | 'google_slides' | 'external' {
  if (/docs\.google\.com\/document/.test(url)) return 'google_docs';
  if (/docs\.google\.com\/spreadsheets/.test(url)) return 'google_sheets';
  if (/docs\.google\.com\/presentation/.test(url)) return 'google_slides';
  return 'external';
}

// A user who can manage membership (approve/reject/remove/change roles) for a workspace:
// the workspace OWNER/DEPUTY, the course instructor, the workspace creator, or a system admin.
async function getWorkspaceManagerContext(workspaceId: string, userId: string, userRole: string) {
  const workspace = await prisma.workspaces.findUnique({
    where: { id: workspaceId },
    select: {
      id: true,
      created_by: true,
      workspace_type: true,
      parent_workspace_id: true,
      course: { select: { instructor_id: true } },
    },
  });

  if (!workspace) return { workspace: null, isManager: false };

  const membership = await prisma.workspace_Members.findUnique({
    where: { workspace_id_user_id: { workspace_id: workspaceId, user_id: userId } },
  });

  const isManager =
    userRole === 'ADMIN' ||
    workspace.created_by === userId ||
    workspace.course?.instructor_id === userId ||
    membership?.role === 'OWNER' ||
    membership?.role === 'DEPUTY';

  return { workspace, membership, isManager };
}

/**
 * Read/write access to a workspace's content: its own member, its manager (creator/course
 * instructor/OWNER/DEPUTY/admin), or — for a subgroup — the manager of its parent workspace
 * (mirrors the isParentManager exception on GET /:id). Used to gate every workspace-scoped
 * sub-resource route (channel messages, media, notes, tasks, polls, contribution) so a
 * subgroup's activity stays visible only to the people actually in it, not to any
 * authenticated user who happens to know/guess its id.
 */
async function hasWorkspaceAccess(workspaceId: string, userId: string, userRole: string) {
  const { workspace, membership, isManager } = await getWorkspaceManagerContext(workspaceId, userId, userRole);
  if (!workspace) return { ok: false, workspace: null };
  if (isManager || membership?.status === 'ACTIVE') return { ok: true, workspace };

  if (workspace.parent_workspace_id) {
    const parentCtx = await getWorkspaceManagerContext(workspace.parent_workspace_id, userId, userRole);
    if (parentCtx.isManager) return { ok: true, workspace };
  }

  return { ok: false, workspace };
}

/**
 * When the OWNER of a workspace leaves/is removed, promote a DEPUTY (earliest joined) to
 * OWNER so the group is never left leaderless. Falls back to the earliest-joined MEMBER if
 * there's no DEPUTY. No-ops if the departing member wasn't the OWNER, or nobody else is left.
 */
async function promoteReplacementLeaderIfNeeded(workspaceId: string, departingUserId: string) {
  const departing = await prisma.workspace_Members.findUnique({
    where: { workspace_id_user_id: { workspace_id: workspaceId, user_id: departingUserId } },
  });
  if (!departing || departing.role !== 'OWNER') return null;

  const deputy = await prisma.workspace_Members.findFirst({
    where: { workspace_id: workspaceId, role: 'DEPUTY', status: 'ACTIVE', user_id: { not: departingUserId } },
    orderBy: { joined_at: 'asc' },
  });
  const successor =
    deputy ||
    (await prisma.workspace_Members.findFirst({
      where: { workspace_id: workspaceId, status: 'ACTIVE', user_id: { not: departingUserId } },
      orderBy: { joined_at: 'asc' },
    }));

  if (!successor) return null;

  return prisma.workspace_Members.update({
    where: { id: successor.id },
    data: { role: 'OWNER' },
    include: { user: { select: { id: true, full_name: true, avatar_url: true } } },
  });
}

// ─────────────────────────────────────────────────────────
// 1. GET /api/workspaces — List workspaces user belongs to
// ─────────────────────────────────────────────────────────
router.get('/', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = req.user!.id;
    const { courseId } = req.query;

    const whereCondition: any = {
      OR: [
        { members: { some: { user_id: userId } } },
        { created_by: userId },
      ],
      is_archived: false,
      // Subgroups (#24) are only ever reached through their parent workspace's "Nhóm nhỏ"
      // tab, never as their own top-level card in this list.
      parent_workspace_id: null,
    };

    if (courseId) {
      whereCondition.course_id = String(courseId);
    }

    const workspaces = await prisma.workspaces.findMany({
      where: whereCondition,
      include: {
        course: { select: { id: true, title: true, course_code: true } },
        assignment: { select: { id: true, title: true, due_date: true } },
        creator: { select: { id: true, full_name: true, avatar_url: true } },
        members: {
          include: {
            user: { select: { id: true, full_name: true, avatar_url: true, role: true } },
          },
        },
        _count: { select: { members: true, tasks: true, notes: true } },
      },
      orderBy: { updated_at: 'desc' },
    });

    res.json({ success: true, data: workspaces });
  } catch (err: any) {
    console.error('Error fetching workspaces:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// ─────────────────────────────────────────────────────────
// 2. POST /api/workspaces — Create a new workspace
// ─────────────────────────────────────────────────────────
router.post('/', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = req.user!.id;
    const { name, description, courseId, assignmentId, workspaceType, memberIds, syncChat, isApprovalRequired } = req.body;

    if (!name || !name.trim()) {
      return res.status(400).json({ success: false, message: 'Tên nhóm học tập là bắt buộc.' });
    }

    const requestedMemberIds: string[] = Array.isArray(memberIds) ? [...new Set(memberIds.filter((m: unknown): m is string => typeof m === 'string'))].slice(0, 50) : [];
    const isCourseLinked = Boolean(courseId) && !assignmentId;

    // Gắn với khóa học: giảng viên phải phụ trách khóa đó, sinh viên phải đang học khóa đó.
    if (courseId && req.user!.role !== 'ADMIN') {
      const course = await prisma.courses.findUnique({ where: { id: String(courseId) }, select: { instructor_id: true } });
      if (!course) return res.status(404).json({ success: false, message: 'Không tìm thấy khóa học.' });
      const allowed =
        req.user!.role === 'INSTRUCTOR'
          ? course.instructor_id === userId
          : !!(await prisma.enrollments.findFirst({ where: { course_id: String(courseId), user_id: userId, status: 'ACTIVE' }, select: { id: true } }));
      if (!allowed) return res.status(403).json({ success: false, message: 'Bạn không thuộc khóa học này.' });
    }
    if (requestedMemberIds.length) {
      const existing = await prisma.users.count({ where: { id: { in: requestedMemberIds }, is_locked: false } });
      if (existing !== requestedMemberIds.length) {
        return res.status(400).json({ success: false, message: 'Danh sách thành viên có tài khoản không hợp lệ.' });
      }
    }

    // "Nhóm học tập môn học" (COURSE_GROUP) is reserved for the one workspace auto-provisioned
    // per course (see lms-api's collab-provision.service.ts) — it can only be requested here
    // when a real course is selected, so nobody can self-declare an unprotected, uncapped
    // "course" workspace with no course behind it (bypassing both the rename/delete lock and
    // the self-created cap below).
    const effectiveWorkspaceType = workspaceType || (isCourseLinked ? 'COURSE_GROUP' : 'STUDY_POD');
    // Only instructors/admins can create-or-reuse a course's COURSE_GROUP this way — students
    // never see the course picker for this in the UI, and this stops one from fetching a course
    // workspace's full member list by just guessing/knowing its courseId.
    if (effectiveWorkspaceType === 'COURSE_GROUP' && req.user!.role === 'STUDENT') {
      return res.status(403).json({
        success: false,
        message: 'Chỉ Giảng viên mới có thể tạo Không gian cộng tác cho môn học.',
      });
    }
    if (effectiveWorkspaceType === 'COURSE_GROUP' && !isCourseLinked) {
      return res.status(400).json({
        success: false,
        message: '"Nhóm học tập môn học" chỉ áp dụng cho một môn học cụ thể — vui lòng chọn Môn học liên quan, hoặc chọn mục đích khác cho nhóm tự tạo.',
      });
    }

    // Self-created workspaces (anything not the one COURSE_GROUP auto-provisioned per course)
    // are capped at 4 per student/instructor — matches the workspaces list page's own limit
    // messaging and stops one person from spawning unlimited ad-hoc groups.
    if (effectiveWorkspaceType !== 'COURSE_GROUP') {
      const selfCreatedCount = await prisma.workspaces.count({
        where: { created_by: userId, workspace_type: { not: 'COURSE_GROUP' } },
      });
      if (selfCreatedCount >= 4) {
        return res.status(400).json({
          success: false,
          message: 'Bạn chỉ có thể tự tạo tối đa 4 Không gian học tập. Hãy xóa bớt nhóm cũ nếu muốn tạo nhóm mới.',
        });
      }
    }

    // A course only ever has one COURSE_GROUP workspace (auto-provisioned on course creation,
    // see lms-api's collab-provision.service.ts). Reuse it instead of creating a duplicate.
    if (effectiveWorkspaceType === 'COURSE_GROUP') {
      const existing = await prisma.workspaces.findFirst({
        where: { course_id: courseId, workspace_type: 'COURSE_GROUP' },
        include: {
          members: { include: { user: { select: { id: true, full_name: true, avatar_url: true } } } },
          channels: true,
          canvas: true,
          notes: true,
        },
      });
      if (existing) {
        return res.status(200).json({
          success: true,
          data: existing,
          message: 'Khóa học này đã có Không gian cộng tác. Đang mở không gian hiện có thay vì tạo mới.',
        });
      }
    }

    const newWorkspace = await createWorkspaceBundle({
      name,
      description,
      courseId,
      assignmentId,
      workspaceType: effectiveWorkspaceType,
      createdBy: userId,
      memberIds: requestedMemberIds,
    });

    if (isApprovalRequired) {
      await prisma.workspaces.update({
        where: { id: newWorkspace.id },
        data: { is_approval_required: true },
      });
      (newWorkspace as any).is_approval_required = true;
    }

    // Optional: also create a Group chat synced 1:1 with this workspace ("Đồng bộ với Nhóm chat").
    if (syncChat) {
      await createLinkedGroupConversation({
        workspaceId: newWorkspace.id,
        title: name.trim(),
        createdBy: userId,
        memberIds: [userId, ...requestedMemberIds],
      });
    }

    await postWorkspaceSystemMessage(
      getIO(req),
      newWorkspace.id,
      userId,
      `${req.user!.full_name || 'Người dùng'} đã tạo Không gian học tập "${name.trim()}".`
    );

    res.status(201).json({ success: true, data: newWorkspace });
  } catch (err: any) {
    console.error('Error creating workspace:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// ─────────────────────────────────────────────────────────
// 2.1. PUT /api/workspaces/:id — Rename / update a self-created workspace (#25)
// A COURSE_GROUP workspace's identity comes from the course it represents — never
// renamable/deletable here, only through the course itself (out of scope for this app).
// ─────────────────────────────────────────────────────────
router.put('/:id', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id } = req.params;
    const { name, description } = req.body;

    const { workspace, isManager } = await getWorkspaceManagerContext(id, req.user!.id, req.user!.role);
    if (!workspace) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy không gian học tập.' });
    }
    if ((workspace as any).workspace_type === 'COURSE_GROUP') {
      return res.status(403).json({
        success: false,
        message: 'Không thể đổi tên Không gian học tập được tạo tự động từ khóa học.',
      });
    }
    if (!isManager) {
      return res.status(403).json({ success: false, message: 'Chỉ Nhóm trưởng/Nhóm phó hoặc người tạo mới có thể đổi tên.' });
    }

    const updated = await prisma.workspaces.update({
      where: { id },
      data: {
        name: name ? name.trim() : undefined,
        description: description !== undefined ? description : undefined,
      },
    });

    // Keep the linked group chat's title in sync so the two don't silently diverge.
    if (name) {
      const linkedConv = await prisma.direct_Conversations.findFirst({ where: { workspace_id: id } });
      if (linkedConv) {
        await prisma.direct_Conversations.update({ where: { id: linkedConv.id }, data: { title: name.trim() } });
        getIO(req)?.to(`conv:${linkedConv.id}`).emit('conversation_updated', { ...linkedConv, title: name.trim() });
      }
    }

    getIO(req)?.to(`workspace:${id}`).emit('workspace_updated', updated);

    res.json({ success: true, data: updated });
  } catch (err: any) {
    console.error('Error updating workspace:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// ─────────────────────────────────────────────────────────
// 2.2. DELETE /api/workspaces/:id — Delete a self-created workspace (#25)
// ─────────────────────────────────────────────────────────
router.delete('/:id', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id } = req.params;

    const { workspace, isManager } = await getWorkspaceManagerContext(id, req.user!.id, req.user!.role);
    if (!workspace) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy không gian học tập.' });
    }
    if ((workspace as any).workspace_type === 'COURSE_GROUP') {
      return res.status(403).json({
        success: false,
        message: 'Không thể xóa Không gian học tập được tạo tự động từ khóa học.',
      });
    }
    if (!isManager) {
      return res.status(403).json({ success: false, message: 'Chỉ Nhóm trưởng/Nhóm phó hoặc người tạo mới có thể xóa.' });
    }

    // Members currently viewing this workspace need to be kicked out live — the linked chat
    // (if any) survives (workspace_id is SetNull on delete), it just stops being a workspace.
    getIO(req)?.to(`workspace:${id}`).emit('workspace_deleted', { workspaceId: id });

    await prisma.workspaces.delete({ where: { id } });

    res.json({ success: true, message: 'Đã xóa Không gian học tập.' });
  } catch (err: any) {
    console.error('Error deleting workspace:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// ─────────────────────────────────────────────────────────
// 3. GET /api/workspaces/:id — Full workspace detail
// ─────────────────────────────────────────────────────────
router.get('/:id', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id } = req.params;
    const userId = req.user!.id;

    const workspace = await prisma.workspaces.findUnique({
      where: { id },
      include: {
        course: { select: { id: true, title: true, course_code: true, instructor_id: true } },
        assignment: { select: { id: true, title: true, due_date: true, max_score: true } },
        creator: { select: { id: true, full_name: true, avatar_url: true } },
        parent: { select: { id: true, name: true } },
        members: {
          include: {
            user: {
              select: {
                id: true,
                full_name: true,
                avatar_url: true,
                role: true,
                student_code: true,
                instructor_code: true,
                email: true,
              },
            },
          },
          orderBy: { role: 'asc' },
        },
        channels: { orderBy: { created_at: 'asc' } },
        notes: {
          orderBy: { updated_at: 'desc' },
          include: {
            author: { select: { id: true, full_name: true } },
            links: {
              orderBy: { created_at: 'asc' },
              include: { author: { select: { id: true, full_name: true } } },
            },
          },
        },
        canvas: true,
        tasks: {
          orderBy: { order_index: 'asc' },
          include: {
            assignee: { select: { id: true, full_name: true, avatar_url: true } },
            creator: { select: { id: true, full_name: true } },
          },
        },
        polls: {
          where: { is_closed: false },
          orderBy: { created_at: 'desc' },
          include: {
            options: { include: { votes: { select: { user_id: true } } } },
            creator: { select: { id: true, full_name: true } },
          },
          take: 5,
        },
      },
    });

    if (!workspace) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy không gian làm việc này.' });
    }

    // Access control
    const isMember = workspace.members.some((m) => m.user_id === userId);
    const isCreator = workspace.created_by === userId;
    const isCourseInstructor = workspace.course?.instructor_id === userId;
    const isAdmin = req.user!.role === 'ADMIN';

    // Subgroups (#24): a student who isn't personally a member of THIS subgroup still can't
    // see it, but the parent workspace's OWNER/DEPUTY/creator/course-instructor can always
    // open any of its subgroups — that's the whole point of them being able to monitor
    // subgroup activity without being added as a member of every single one.
    let isParentManager = false;
    if ((workspace as any).parent_workspace_id && !isMember && !isCreator && !isCourseInstructor && !isAdmin) {
      const { isManager } = await getWorkspaceManagerContext(
        (workspace as any).parent_workspace_id,
        userId,
        req.user!.role
      );
      isParentManager = isManager;
    }

    if (!isMember && !isCreator && !isCourseInstructor && !isAdmin && !isParentManager) {
      return res.status(403).json({
        success: false,
        message: 'Bạn không có quyền truy cập vào không gian học tập này.',
      });
    }

    res.json({ success: true, data: workspace });
  } catch (err: any) {
    console.error('Error fetching workspace detail:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// ─────────────────────────────────────────────────────────
// 3.0 SUBGROUPS (#24) — only ever created under a COURSE_GROUP workspace, by that
// workspace's manager (OWNER/DEPUTY/instructor). Each subgroup is a real Workspaces row
// (workspace_type: SUBGROUP, parent_workspace_id set) with its own default channel, canvas
// and note — it reuses every existing per-workspace feature (chat/whiteboard/docs/kanban/
// polls/files) automatically, no parallel schema needed.
//
// Deliberately no leader/deputy role inside a subgroup — the parent's own manager oversees
// every subgroup via the parent-manager access exception in GET /:id. Members join/leave
// subgroups freely; joining one auto-leaves any other subgroup of the same parent.
// ─────────────────────────────────────────────────────────

// GET /api/workspaces/:id/subgroups — list subgroups of a parent workspace
router.get('/:id/subgroups', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id } = req.params;
    const { isManager, membership, workspace } = await getWorkspaceManagerContext(id, req.user!.id, req.user!.role);
    if (!workspace) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy không gian học tập.' });
    }
    if (!isManager && !membership) {
      return res.status(403).json({ success: false, message: 'Bạn không có quyền truy cập.' });
    }

    const subgroups = await prisma.workspaces.findMany({
      where: { parent_workspace_id: id },
      include: {
        members: { include: { user: { select: { id: true, full_name: true, avatar_url: true } } } },
      },
      orderBy: { created_at: 'asc' },
    });

    // Students only need to know which subgroups exist and who's in them to decide which to
    // join — not a manager-only view, so no extra filtering needed here beyond membership.
    res.json({ success: true, data: subgroups });
  } catch (err: any) {
    console.error('Error listing subgroups:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// Shared shape for a freshly-created subgroup row (used by both the bulk generate endpoint
// and the single-group "add more" endpoint below).
function subgroupCreateData(parentId: string, name: string, maxMembers: number, createdBy: string) {
  return {
    name,
    workspace_type: 'SUBGROUP' as const,
    created_by: createdBy,
    parent_workspace_id: parentId,
    max_subgroup_size: maxMembers,
    channels: {
      create: { name: 'chung', description: 'Kênh thảo luận của nhóm nhỏ', type: 'TEXT' as const, is_default: true },
    },
    canvas: {
      create: { title: `Bảng trắng - ${name}`, canvas_data: { objects: [], version: '1.0' }, last_modified_by: createdBy },
    },
    notes: {
      create: {
        author_id: createdBy,
        title: 'Ghi chú & Phân công nhóm nhỏ',
        content: '<h2>Chào mừng!</h2><p>Cùng nhau ghi lại mục tiêu và phân công công việc của nhóm nhỏ tại đây.</p>',
      },
    },
  };
}

// POST /api/workspaces/:id/subgroups/generate — create groupCount subgroups, each capped at
// maxMembersPerGroup members (both set directly by the manager, not derived).
router.post('/:id/subgroups/generate', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id } = req.params;
    const userId = req.user!.id;
    const { groupCount: rawGroupCount, maxMembersPerGroup, mode } = req.body; // mode: 'auto' | 'manual'

    const { isManager, workspace } = await getWorkspaceManagerContext(id, userId, req.user!.role);
    if (!workspace) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy không gian học tập.' });
    }
    if (!isManager) {
      return res.status(403).json({ success: false, message: 'Chỉ Nhóm trưởng/Nhóm phó hoặc Giảng viên mới có thể chia nhóm nhỏ.' });
    }
    if ((workspace as any).workspace_type !== 'COURSE_GROUP') {
      return res.status(403).json({ success: false, message: 'Chỉ Nhóm Môn Học mới có thể chia thành các nhóm nhỏ.' });
    }
    const groupCount = parseInt(rawGroupCount, 10);
    const size = parseInt(maxMembersPerGroup, 10);
    if (!groupCount || groupCount < 1) {
      return res.status(400).json({ success: false, message: 'Vui lòng nhập số nhóm cần tạo hợp lệ.' });
    }
    if (!size || size < 1) {
      return res.status(400).json({ success: false, message: 'Vui lòng nhập số thành viên tối đa mỗi nhóm hợp lệ.' });
    }

    const existingCount = await prisma.workspaces.count({ where: { parent_workspace_id: id } });
    if (existingCount > 0) {
      return res.status(400).json({
        success: false,
        message: 'Không gian này đã có nhóm nhỏ. Hãy xóa hết các nhóm nhỏ hiện tại trước khi chia lại, hoặc dùng nút "Thêm nhóm" để tạo thêm.',
      });
    }

    // Managers (OWNER/DEPUTY) stay at the main-workspace level overseeing subgroups — they're
    // never auto-assigned into one themselves.
    const eligibleMembers = await prisma.workspace_Members.findMany({
      where: { workspace_id: id, status: 'ACTIVE', role: { notIn: ['OWNER', 'DEPUTY'] } },
    });

    if (mode === 'auto' && groupCount * size < eligibleMembers.length) {
      return res.status(400).json({
        success: false,
        message: `Không đủ chỗ: ${groupCount} nhóm x ${size} người/nhóm chỉ chứa được ${groupCount * size} người, trong khi có ${eligibleMembers.length} thành viên cần chia. Hãy tăng số nhóm hoặc số người/nhóm.`,
      });
    }

    const subgroups: any[] = [];
    for (let i = 0; i < groupCount; i++) {
      const sg = await prisma.workspaces.create({
        data: subgroupCreateData(id, `Nhóm ${i + 1}`, size, userId),
        include: { members: true, channels: true },
      });
      subgroups.push(sg);
    }

    if (mode === 'auto') {
      // Shuffle so groups aren't just alphabetical/join-order slices.
      const shuffled = [...eligibleMembers].sort(() => Math.random() - 0.5);
      await Promise.all(
        shuffled.map((m, i) =>
          prisma.workspace_Members.create({
            data: { workspace_id: subgroups[i % subgroups.length].id, user_id: m.user_id, role: 'MEMBER' },
          })
        )
      );
    }

    await prisma.workspaces.update({ where: { id }, data: { max_subgroup_size: size } });

    const fullSubgroups = await prisma.workspaces.findMany({
      where: { id: { in: subgroups.map((s) => s.id) } },
      include: { members: { include: { user: { select: { id: true, full_name: true, avatar_url: true } } } } },
      orderBy: { created_at: 'asc' },
    });

    getIO(req)?.to(`workspace:${id}`).emit('subgroups_generated', fullSubgroups);

    res.status(201).json({ success: true, data: fullSubgroups });
  } catch (err: any) {
    console.error('Error generating subgroups:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// POST /api/workspaces/:id/subgroups — add a single extra subgroup on top of an existing split
// (the "+ Thêm nhóm" button), for when the manager needs more room than the initial generate.
router.post('/:id/subgroups', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id } = req.params;
    const userId = req.user!.id;

    const { isManager, workspace } = await getWorkspaceManagerContext(id, userId, req.user!.role);
    if (!workspace) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy không gian học tập.' });
    }
    if (!isManager) {
      return res.status(403).json({ success: false, message: 'Chỉ Nhóm trưởng/Nhóm phó hoặc Giảng viên mới có thể thêm nhóm nhỏ.' });
    }
    if ((workspace as any).workspace_type !== 'COURSE_GROUP') {
      return res.status(403).json({ success: false, message: 'Chỉ Nhóm Môn Học mới có thể chia thành các nhóm nhỏ.' });
    }

    const size = parseInt(req.body?.maxMembersPerGroup, 10) || (workspace as any).max_subgroup_size || 4;
    const existingCount = await prisma.workspaces.count({ where: { parent_workspace_id: id } });

    await prisma.workspaces.create({
      data: subgroupCreateData(id, `Nhóm ${existingCount + 1}`, size, userId),
    });
    await prisma.workspaces.update({ where: { id }, data: { max_subgroup_size: size } });

    const fullSubgroups = await prisma.workspaces.findMany({
      where: { parent_workspace_id: id },
      include: { members: { include: { user: { select: { id: true, full_name: true, avatar_url: true } } } } },
      orderBy: { created_at: 'asc' },
    });

    getIO(req)?.to(`workspace:${id}`).emit('subgroups_generated', fullSubgroups);

    res.status(201).json({ success: true, data: fullSubgroups });
  } catch (err: any) {
    console.error('Error adding subgroup:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// DELETE /api/workspaces/:id/subgroups — delete ALL subgroups of a parent (start over)
router.delete('/:id/subgroups', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id } = req.params;
    const { isManager, workspace } = await getWorkspaceManagerContext(id, req.user!.id, req.user!.role);
    if (!workspace) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy không gian học tập.' });
    }
    if (!isManager) {
      return res.status(403).json({ success: false, message: 'Chỉ Nhóm trưởng/Nhóm phó hoặc Giảng viên mới có thể xóa nhóm nhỏ.' });
    }

    await prisma.workspaces.deleteMany({ where: { parent_workspace_id: id } });
    await prisma.workspaces.update({ where: { id }, data: { max_subgroup_size: null } });

    getIO(req)?.to(`workspace:${id}`).emit('subgroups_cleared', { workspaceId: id });

    res.json({ success: true, message: 'Đã xóa toàn bộ nhóm nhỏ.' });
  } catch (err: any) {
    console.error('Error deleting subgroups:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// POST /api/workspaces/:id/subgroups/:subgroupId/join — free self-join, auto-leaves any other
// subgroup of the same parent first (a student can only be in one subgroup at a time).
router.post('/:id/subgroups/:subgroupId/join', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id, subgroupId } = req.params;
    const userId = req.user!.id;

    const subgroup = await prisma.workspaces.findUnique({ where: { id: subgroupId } });
    if (!subgroup || subgroup.parent_workspace_id !== id) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy nhóm nhỏ này.' });
    }

    const isParentMember = await prisma.workspace_Members.findUnique({
      where: { workspace_id_user_id: { workspace_id: id, user_id: userId } },
    });
    if (!isParentMember) {
      return res.status(403).json({ success: false, message: 'Bạn không phải thành viên của Không gian học tập này.' });
    }

    const alreadyInThisGroup = await prisma.workspace_Members.findUnique({
      where: { workspace_id_user_id: { workspace_id: subgroupId, user_id: userId } },
    });
    if (!alreadyInThisGroup && (subgroup as any).max_subgroup_size) {
      const currentCount = await prisma.workspace_Members.count({
        where: { workspace_id: subgroupId, status: 'ACTIVE' },
      });
      if (currentCount >= (subgroup as any).max_subgroup_size) {
        return res.status(400).json({
          success: false,
          message: `Nhóm "${subgroup.name}" đã đủ ${(subgroup as any).max_subgroup_size} thành viên tối đa.`,
        });
      }
    }

    // Leave any other subgroup of this same parent first (a student can only be in one at a
    // time) — find it before deleting so we can post a "left" system message into it too.
    const previousSubgroup = await prisma.workspace_Members.findFirst({
      where: { workspace_id: { not: subgroupId }, user_id: userId, workspace: { parent_workspace_id: id } },
      select: { workspace_id: true },
    });
    const otherSubgroups = await prisma.workspaces.findMany({
      where: { parent_workspace_id: id, id: { not: subgroupId } },
      select: { id: true },
    });
    if (otherSubgroups.length) {
      await prisma.workspace_Members.deleteMany({
        where: { workspace_id: { in: otherSubgroups.map((s) => s.id) }, user_id: userId },
      });
      revokeRoomAccess(getIO(req), userId, otherSubgroups.map((s) => `workspace:${s.id}`));
    }

    if (!alreadyInThisGroup) {
      await prisma.workspace_Members.create({ data: { workspace_id: subgroupId, user_id: userId, role: 'MEMBER' } });
    }

    getIO(req)?.to(`workspace:${id}`).emit('subgroup_membership_changed', { workspaceId: id });

    const actorName = req.user!.full_name || 'Thành viên';
    if (previousSubgroup) {
      await postWorkspaceSystemMessage(getIO(req), previousSubgroup.workspace_id, userId, `${actorName} đã rời nhóm nhỏ này.`);
    }
    if (!alreadyInThisGroup) {
      await postWorkspaceSystemMessage(getIO(req), subgroupId, userId, `${actorName} đã tham gia nhóm nhỏ này.`);
    }

    res.json({ success: true, message: `Đã tham gia "${subgroup.name}".` });
  } catch (err: any) {
    console.error('Error joining subgroup:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// POST /api/workspaces/:id/subgroups/:subgroupId/leave — free self-leave
router.post('/:id/subgroups/:subgroupId/leave', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id, subgroupId } = req.params;
    const userId = req.user!.id;

    const { count } = await prisma.workspace_Members.deleteMany({ where: { workspace_id: subgroupId, user_id: userId } });
    revokeRoomAccess(getIO(req), userId, [`workspace:${subgroupId}`]);

    getIO(req)?.to(`workspace:${id}`).emit('subgroup_membership_changed', { workspaceId: id });

    if (count > 0) {
      await postWorkspaceSystemMessage(
        getIO(req),
        subgroupId,
        userId,
        `${req.user!.full_name || 'Thành viên'} đã rời nhóm nhỏ này.`
      );
    }

    res.json({ success: true, message: 'Đã rời nhóm nhỏ.' });
  } catch (err: any) {
    console.error('Error leaving subgroup:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// ─────────────────────────────────────────────────────────
// 3.1. GET /api/workspaces/:id/media — Paginated shared media (images/videos/files/links)
// Covers messages across every channel of the workspace (not just the default one).
// ─────────────────────────────────────────────────────────
router.get('/:id/media', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id } = req.params;
    const { ok, workspace } = await hasWorkspaceAccess(id, req.user!.id, req.user!.role);
    if (!workspace) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy không gian làm việc này.' });
    }
    if (!ok) {
      return res.status(403).json({ success: false, message: 'Bạn không có quyền truy cập vào không gian học tập này.' });
    }

    const category = String(req.query.category || 'images');
    const limit = Math.min(parseInt(req.query.limit as string, 10) || 30, 60);
    const before = req.query.before as string;

    const where: any = { workspace_id: id, is_deleted: false };
    if (before) where.sent_at = { lt: new Date(before) };

    if (category === 'images') {
      where.type = 'IMAGE';
    } else if (category === 'videos') {
      where.type = 'FILE';
      where.mime_type = { startsWith: 'video/' };
    } else if (category === 'files') {
      where.type = 'FILE';
      where.NOT = { mime_type: { startsWith: 'video/' } };
    } else if (category === 'links') {
      where.type = 'TEXT';
      where.message = { contains: 'http' };
    } else {
      return res.status(400).json({ success: false, message: 'Danh mục không hợp lệ.' });
    }

    const items = await prisma.chat_Messages.findMany({
      where,
      take: limit,
      orderBy: { sent_at: 'desc' },
      include: { user: { select: { id: true, full_name: true, avatar_url: true } } },
    });

    res.json({
      success: true,
      data: items,
      nextCursor: items.length === limit ? items[items.length - 1].sent_at : null,
    });
  } catch (err: any) {
    console.error('Error fetching workspace media:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// ─────────────────────────────────────────────────────────
// 4. GET /api/workspaces/:id/channels/:channelId/messages
// ─────────────────────────────────────────────────────────
router.get('/:id/channels/:channelId/messages', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id, channelId } = req.params;
    const { ok } = await hasWorkspaceAccess(id, req.user!.id, req.user!.role);
    if (!ok) {
      return res.status(403).json({ success: false, message: 'Bạn không có quyền truy cập vào không gian học tập này.' });
    }

    const { take, cursor } = messagePage(req.query, 50);

    const where: any = {
      workspace_id: id,
      channel_id: channelId,
      is_deleted: false,
      NOT: { deleted_for_ids: { has: req.user!.id } },
      ...(cursor ?? {}),
    };

    const messages = await prisma.chat_Messages.findMany({
      where,
      take,
      orderBy: [{ sent_at: 'desc' }, { id: 'desc' }],
      include: {
        user: {
          select: {
            id: true,
            full_name: true,
            avatar_url: true,
            role: true,
            student_code: true,
            instructor_code: true,
          },
        },
        reply_to: {
          include: {
            user: { select: { id: true, full_name: true } },
          },
        },
      },
    });

    res.json({ success: true, data: messages.reverse() });
  } catch (err: any) {
    console.error('Error fetching channel messages:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// ─────────────────────────────────────────────────────────
// 4.1. GET /api/workspaces/:id/channels/:channelId/pinned-messages
// ─────────────────────────────────────────────────────────
router.get('/:id/channels/:channelId/pinned-messages', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id, channelId } = req.params;
    const { ok } = await hasWorkspaceAccess(id, req.user!.id, req.user!.role);
    if (!ok) {
      return res.status(403).json({ success: false, message: 'Bạn không có quyền truy cập vào không gian học tập này.' });
    }

    const pinnedMessages = await prisma.chat_Messages.findMany({
      where: { channel_id: channelId, is_pinned: true, is_deleted: false },
      orderBy: { pinned_at: 'desc' },
      include: { user: { select: { id: true, full_name: true, avatar_url: true } } },
    });

    res.json({ success: true, data: pinnedMessages });
  } catch (err: any) {
    console.error('Error fetching pinned channel messages:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// ─────────────────────────────────────────────────────────
// 5. POST /api/workspaces/:id/members — Add member
// ─────────────────────────────────────────────────────────
router.post('/:id/members', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id } = req.params;
    const requesterId = req.user!.id;
    const { identifier } = req.body;

    if (!identifier || !identifier.trim()) {
      return res.status(400).json({ success: false, message: 'Vui lòng nhập Email hoặc MSSV cần thêm.' });
    }

    const targetUser = await prisma.users.findFirst({
      where: {
        OR: [
          { email: identifier.trim() },
          { student_code: identifier.trim() },
        ],
      },
      select: { id: true, full_name: true },
    });

    if (!targetUser) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy người dùng với thông tin cung cấp.' });
    }

    const existing = await prisma.workspace_Members.findUnique({
      where: {
        workspace_id_user_id: { workspace_id: id, user_id: targetUser.id },
      },
    });

    if (existing) {
      return res.status(400).json({ success: false, message: 'Người dùng này đã là thành viên của nhóm.' });
    }

    const { workspace, isManager } = await getWorkspaceManagerContext(id, requesterId, req.user!.role);
    if (!workspace) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy không gian làm việc này.' });
    }

    // Non-managers adding someone to an approval-required workspace create a pending request instead.
    const requiresApproval = (workspace as any).is_approval_required && !isManager;

    const newMember = await prisma.workspace_Members.create({
      data: {
        workspace_id: id,
        user_id: targetUser.id,
        role: 'MEMBER',
        status: requiresApproval ? 'PENDING_APPROVAL' : 'ACTIVE',
      },
      include: {
        user: { select: { id: true, full_name: true, avatar_url: true, role: true, student_code: true } },
      },
    });

    if (requiresApproval) {
      await notifyWorkspaceManagers(req, id, {
        title: 'Yêu cầu tham gia nhóm mới',
        message: `${targetUser.full_name} đang chờ được duyệt vào nhóm "${(workspace as any).name || ''}".`,
        type: 'WORKSPACE_JOIN_REQUEST',
        linkUrl: `/workspaces/${id}`,
      });
    } else {
      const linkedConvMember = await syncMemberToLinkedConversation(id, targetUser.id, 'MEMBER');
      getIO(req)?.to(`workspace:${id}`).emit('member_added', newMember);
      if (linkedConvMember) {
        getIO(req)
          ?.to(`conv:${linkedConvMember.conversation_id}`)
          .emit('conversation_members_added', { conversationId: linkedConvMember.conversation_id, userIds: [targetUser.id] });
      }
      await createNotification(getIO(req), {
        userId: targetUser.id,
        title: 'Bạn đã được thêm vào nhóm học tập',
        message: `Bạn vừa được thêm vào nhóm "${(workspace as any).name || ''}".`,
        type: 'WORKSPACE_INVITE',
        linkUrl: `/workspaces/${id}`,
      });
      await postWorkspaceSystemMessage(
        getIO(req),
        id,
        requesterId,
        `${req.user!.full_name || 'Người dùng'} đã thêm ${targetUser.full_name} vào nhóm.`
      );
    }

    res.status(201).json({ success: true, data: newMember, pendingApproval: requiresApproval });
  } catch (err: any) {
    console.error('Error adding member:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// ─────────────────────────────────────────────────────────
// 5.1. POST /api/workspaces/:id/join-requests — Self-service request to join
// ─────────────────────────────────────────────────────────
router.post('/:id/join-requests', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id } = req.params;
    const userId = req.user!.id;

    const workspace = await prisma.workspaces.findUnique({ where: { id } });
    if (!workspace) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy không gian làm việc này.' });
    }

    const existing = await prisma.workspace_Members.findUnique({
      where: { workspace_id_user_id: { workspace_id: id, user_id: userId } },
    });

    if (existing) {
      return res.status(400).json({
        success: false,
        message: existing.status === 'PENDING_APPROVAL' ? 'Bạn đã gửi yêu cầu tham gia trước đó.' : 'Bạn đã là thành viên của nhóm.',
      });
    }

    const newMember = await prisma.workspace_Members.create({
      data: {
        workspace_id: id,
        user_id: userId,
        role: 'MEMBER',
        status: workspace.is_approval_required ? 'PENDING_APPROVAL' : 'ACTIVE',
      },
      include: {
        user: { select: { id: true, full_name: true, avatar_url: true, role: true, student_code: true } },
      },
    });

    if (workspace.is_approval_required) {
      await notifyWorkspaceManagers(req, id, {
        title: 'Yêu cầu tham gia nhóm mới',
        message: `${req.user!.full_name} đang chờ được duyệt vào nhóm "${workspace.name}".`,
        type: 'WORKSPACE_JOIN_REQUEST',
        linkUrl: `/workspaces/${id}`,
      });
    } else {
      const linkedConvMember = await syncMemberToLinkedConversation(id, userId, 'MEMBER');
      getIO(req)?.to(`workspace:${id}`).emit('member_added', newMember);
      if (linkedConvMember) {
        getIO(req)
          ?.to(`conv:${linkedConvMember.conversation_id}`)
          .emit('conversation_members_added', { conversationId: linkedConvMember.conversation_id, userIds: [userId] });
      }
    }

    res.status(201).json({ success: true, data: newMember, pendingApproval: workspace.is_approval_required });
  } catch (err: any) {
    console.error('Error requesting to join workspace:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// ─────────────────────────────────────────────────────────
// 5.2. GET /api/workspaces/:id/members/pending — List pending join requests
// ─────────────────────────────────────────────────────────
router.get('/:id/members/pending', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id } = req.params;
    const { isManager } = await getWorkspaceManagerContext(id, req.user!.id, req.user!.role);

    if (!isManager) {
      return res.status(403).json({ success: false, message: 'Bạn không có quyền xem danh sách chờ duyệt.' });
    }

    const pending = await prisma.workspace_Members.findMany({
      where: { workspace_id: id, status: 'PENDING_APPROVAL' },
      include: {
        user: { select: { id: true, full_name: true, avatar_url: true, role: true, student_code: true, email: true } },
      },
      orderBy: { joined_at: 'asc' },
    });

    res.json({ success: true, data: pending });
  } catch (err: any) {
    console.error('Error fetching pending members:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// ─────────────────────────────────────────────────────────
// 5.3. POST /api/workspaces/:id/members/:targetUserId/approve
// ─────────────────────────────────────────────────────────
router.post('/:id/members/:targetUserId/approve', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id, targetUserId } = req.params;
    const { isManager, workspace } = await getWorkspaceManagerContext(id, req.user!.id, req.user!.role);

    if (!isManager) {
      return res.status(403).json({ success: false, message: 'Bạn không có quyền duyệt thành viên.' });
    }

    const updated = await prisma.workspace_Members.update({
      where: { workspace_id_user_id: { workspace_id: id, user_id: targetUserId } },
      data: { status: 'ACTIVE' },
      include: {
        user: { select: { id: true, full_name: true, avatar_url: true, role: true, student_code: true } },
      },
    });

    // Keep a linked group chat's membership in sync with the approval.
    const linkedConvMember = await syncMemberToLinkedConversation(id, targetUserId, 'MEMBER');

    getIO(req)?.to(`workspace:${id}`).emit('member_added', updated);
    if (linkedConvMember) {
      getIO(req)
        ?.to(`conv:${linkedConvMember.conversation_id}`)
        .emit('conversation_members_added', { conversationId: linkedConvMember.conversation_id, userIds: [targetUserId] });
    }
    await createNotification(getIO(req), {
      userId: targetUserId,
      title: 'Yêu cầu tham gia nhóm đã được duyệt! 🎉',
      message: `Bạn đã được chấp nhận vào nhóm "${(workspace as any)?.name || ''}". Hãy bắt đầu tham gia thảo luận!`,
      type: 'WORKSPACE_MEMBER_APPROVED',
      linkUrl: `/workspaces/${id}`,
    });
    await postWorkspaceSystemMessage(
      getIO(req),
      id,
      targetUserId,
      `${updated.user?.full_name || 'Thành viên'} đã được duyệt tham gia nhóm.`
    );

    res.json({ success: true, data: updated });
  } catch (err: any) {
    console.error('Error approving member:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// ─────────────────────────────────────────────────────────
// 5.4. POST /api/workspaces/:id/members/:targetUserId/reject
// ─────────────────────────────────────────────────────────
router.post('/:id/members/:targetUserId/reject', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id, targetUserId } = req.params;
    const { isManager } = await getWorkspaceManagerContext(id, req.user!.id, req.user!.role);

    if (!isManager) {
      return res.status(403).json({ success: false, message: 'Bạn không có quyền từ chối thành viên.' });
    }

    await prisma.workspace_Members.delete({
      where: { workspace_id_user_id: { workspace_id: id, user_id: targetUserId } },
    });

    res.json({ success: true, message: 'Đã từ chối yêu cầu tham gia nhóm.' });
  } catch (err: any) {
    console.error('Error rejecting member:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// Notify every OWNER/DEPUTY + course instructor of a workspace about a pending join request.
async function notifyWorkspaceManagers(
  req: AuthenticatedRequest,
  workspaceId: string,
  params: { title: string; message: string; type: any; linkUrl?: string }
) {
  const workspace = await prisma.workspaces.findUnique({
    where: { id: workspaceId },
    select: { course: { select: { instructor_id: true } } },
  });

  const managers = await prisma.workspace_Members.findMany({
    where: { workspace_id: workspaceId, role: { in: ['OWNER', 'DEPUTY'] }, status: 'ACTIVE' },
    select: { user_id: true },
  });

  const recipientIds = new Set(managers.map((m) => m.user_id));
  if (workspace?.course?.instructor_id) recipientIds.add(workspace.course.instructor_id);

  const io = getIO(req);
  await Promise.all(
    Array.from(recipientIds).map((userId) => createNotification(io, { userId, ...params }))
  );
}

// ─────────────────────────────────────────────────────────
// 6. DELETE /api/workspaces/:id/members/:targetUserId
// ─────────────────────────────────────────────────────────
router.delete('/:id/members/:targetUserId', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id, targetUserId } = req.params;
    const requesterId = req.user!.id;

    const requester = await prisma.workspace_Members.findUnique({
      where: {
        workspace_id_user_id: { workspace_id: id, user_id: requesterId },
      },
    });

    if (!requester && req.user!.role !== 'ADMIN') {
      return res.status(403).json({ success: false, message: 'Bạn không có quyền thực hiện thao tác này.' });
    }

    if (requesterId !== targetUserId && requester?.role !== 'OWNER' && requester?.role !== 'DEPUTY') {
      return res.status(403).json({ success: false, message: 'Chỉ Nhóm trưởng hoặc Nhóm phó mới có quyền mời thành viên rời nhóm.' });
    }

    const targetUser = await prisma.users.findUnique({ where: { id: targetUserId }, select: { full_name: true } });

    // If the OWNER is leaving/being removed, promote a DEPUTY (or earliest member) first.
    const promoted = await promoteReplacementLeaderIfNeeded(id, targetUserId);

    await prisma.workspace_Members.delete({
      where: {
        workspace_id_user_id: { workspace_id: id, user_id: targetUserId },
      },
    });

    const linkedConversationId = await removeMemberFromLinkedConversation(id, targetUserId);
    getIO(req)?.to(`workspace:${id}`).emit('member_removed', { workspaceId: id, userId: targetUserId });
    revokeRoomAccess(getIO(req), targetUserId, [`workspace:${id}`, linkedConversationId ? `conv:${linkedConversationId}` : null]);
    await postWorkspaceSystemMessage(
      getIO(req),
      id,
      requesterId,
      requesterId === targetUserId
        ? `${targetUser?.full_name || 'Thành viên'} đã rời khỏi nhóm.`
        : `${targetUser?.full_name || 'Thành viên'} đã bị mời rời khỏi nhóm bởi ${req.user!.full_name || 'Nhóm trưởng'}.`
    );

    if (promoted) {
      const promotedConvMember = await updateMemberRoleInLinkedConversation(id, promoted.user_id, 'OWNER');
      getIO(req)?.to(`workspace:${id}`).emit('member_role_changed', promoted);
      if (promotedConvMember) {
        getIO(req)?.to(`conv:${promotedConvMember.conversation_id}`).emit('conversation_member_role_changed', promotedConvMember);
      }
      await createNotification(getIO(req), {
        userId: promoted.user_id,
        title: 'Bạn đã trở thành Nhóm trưởng',
        message: 'Nhóm trưởng cũ đã rời nhóm. Bạn được tự động chỉ định làm Nhóm trưởng mới.',
        type: 'WORKSPACE_MEMBER_APPROVED',
        linkUrl: `/workspaces/${id}`,
      });
    }

    res.json({ success: true, message: 'Đã xóa thành viên khỏi không gian học tập.' });
  } catch (err: any) {
    console.error('Error removing member:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// ─────────────────────────────────────────────────────────
// 7. POST /api/workspaces/:id/notes — Create a new shared note
// ─────────────────────────────────────────────────────────
router.post('/:id/notes', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id } = req.params;
    const userId = req.user!.id;
    const { ok } = await hasWorkspaceAccess(id, userId, req.user!.role);
    if (!ok) {
      return res.status(403).json({ success: false, message: 'Bạn không có quyền truy cập vào không gian học tập này.' });
    }
    const { title, content } = req.body;

    const note = await prisma.shared_Notes.create({
      data: {
        workspace_id: id,
        author_id: userId,
        title: title?.trim() || 'Tài liệu mới',
        content: content || '',
        last_edited_by: userId,
      },
      include: {
        author: { select: { id: true, full_name: true } },
      },
    });

    getIO(req)?.to(`workspace:${id}`).emit('note_created', note);

    res.status(201).json({ success: true, data: note });
  } catch (err: any) {
    console.error('Error creating note:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// ─────────────────────────────────────────────────────────
// 8. PUT /api/workspaces/:id/notes/:noteId — Update shared note
// ─────────────────────────────────────────────────────────
router.put('/:id/notes/:noteId', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id, noteId } = req.params;
    const userId = req.user!.id;
    const { ok } = await hasWorkspaceAccess(id, userId, req.user!.role);
    if (!ok) {
      return res.status(403).json({ success: false, message: 'Bạn không có quyền truy cập vào không gian học tập này.' });
    }
    const { title, content, contentState, is_locked, doc_url } = req.body;

    const note = await prisma.shared_Notes.findFirst({ where: { id: noteId, workspace_id: id }, select: { id: true, is_locked: true } });
    if (!note) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy tài liệu trong nhóm này.' });
    }
    const { isManager } = await getWorkspaceManagerContext(id, userId, req.user!.role);
    if ((note.is_locked || is_locked !== undefined) && !isManager) {
      return res.status(403).json({ success: false, message: note.is_locked ? 'Tài liệu đang bị khóa.' : 'Chỉ trưởng/phó nhóm khóa được tài liệu.' });
    }
    if (doc_url && !isHttpUrl(String(doc_url).trim())) {
      return res.status(400).json({ success: false, message: 'Liên kết phải bắt đầu bằng http:// hoặc https://.' });
    }

    const updateData: any = { last_edited_by: userId };
    if (title !== undefined) updateData.title = String(title).trim().slice(0, 255);
    if (content !== undefined) updateData.content = content;
    if (contentState !== undefined) updateData.content_state = contentState;
    if (is_locked !== undefined) updateData.is_locked = !!is_locked;
    if (doc_url !== undefined) {
      const trimmedUrl = (doc_url || '').trim();
      updateData.doc_url = trimmedUrl || null;
      updateData.doc_type = trimmedUrl ? detectDocType(trimmedUrl) : null;
    }

    const updated = await prisma.shared_Notes.update({
      where: { id: noteId },
      data: updateData,
      include: {
        links: { orderBy: { created_at: 'asc' }, include: { author: { select: { id: true, full_name: true } } } },
      },
    });

    getIO(req)?.to(`workspace:${id}`).emit('note_updated', updated);

    // Contribution: +10 for pasting/updating the workspace's shared document link
    if (doc_url !== undefined && updateData.doc_url) {
      await addContributionPoints(id, userId, 10);
    }

    res.json({ success: true, data: updated });
  } catch (err: any) {
    console.error('Error updating note:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// ─────────────────────────────────────────────────────────
// 8.1. POST /api/workspaces/:id/notes/:noteId/links — Add another doc link
// (Live Docs supports multiple linked documents, not just the one on
// Shared_Notes.doc_url — that field stays as the legacy/primary link.)
// ─────────────────────────────────────────────────────────
router.post('/:id/notes/:noteId/links', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id, noteId } = req.params;
    const userId = req.user!.id;
    const { ok } = await hasWorkspaceAccess(id, userId, req.user!.role);
    if (!ok) {
      return res.status(403).json({ success: false, message: 'Bạn không có quyền truy cập vào không gian học tập này.' });
    }
    const { title, docUrl } = req.body;

    const trimmedUrl = (docUrl || '').trim();
    if (!trimmedUrl) {
      return res.status(400).json({ success: false, message: 'Vui lòng nhập liên kết tài liệu.' });
    }
    if (!isHttpUrl(trimmedUrl)) {
      return res.status(400).json({ success: false, message: 'Liên kết phải bắt đầu bằng http:// hoặc https://.' });
    }
    const note = await prisma.shared_Notes.findFirst({ where: { id: noteId, workspace_id: id }, select: { id: true } });
    if (!note) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy tài liệu trong nhóm này.' });
    }

    const link = await prisma.shared_Note_Links.create({
      data: {
        note_id: noteId,
        title: String(title || '').trim().slice(0, 255) || 'Tài liệu chưa đặt tên',
        doc_url: trimmedUrl,
        doc_type: detectDocType(trimmedUrl),
        added_by: userId,
      },
      include: { author: { select: { id: true, full_name: true } } },
    });

    getIO(req)?.to(`workspace:${id}`).emit('note_link_added', { noteId, link });
    await addContributionPoints(id, userId, 5);

    res.status(201).json({ success: true, data: link });
  } catch (err: any) {
    console.error('Error adding note link:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// ─────────────────────────────────────────────────────────
// 8.2. DELETE /api/workspaces/:id/notes/:noteId/links/:linkId
// ─────────────────────────────────────────────────────────
router.delete('/:id/notes/:noteId/links/:linkId', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id, noteId, linkId } = req.params;

    const link = await prisma.shared_Note_Links.findFirst({ where: { id: linkId, note_id: noteId, note: { workspace_id: id } } });
    if (!link) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy liên kết.' });
    }
    const { ok } = await hasWorkspaceAccess(id, req.user!.id, req.user!.role);
    if (!ok) {
      return res.status(403).json({ success: false, message: 'Bạn không có quyền truy cập vào không gian học tập này.' });
    }
    const { isManager } = await getWorkspaceManagerContext(id, req.user!.id, req.user!.role);
    if (!isManager && link.added_by !== req.user!.id) {
      return res.status(403).json({ success: false, message: 'Chỉ người thêm liên kết hoặc Nhóm trưởng/Nhóm phó mới có thể xóa.' });
    }

    await prisma.shared_Note_Links.delete({ where: { id: linkId } });

    getIO(req)?.to(`workspace:${id}`).emit('note_link_removed', { noteId, linkId });

    res.json({ success: true });
  } catch (err: any) {
    console.error('Error removing note link:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// ─────────────────────────────────────────────────────────
// 9. PUT /api/workspaces/:id/tasks/:taskId — Update task
// ─────────────────────────────────────────────────────────
router.put('/:id/tasks/:taskId', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id, taskId } = req.params;
    const { ok } = await hasWorkspaceAccess(id, req.user!.id, req.user!.role);
    if (!ok) {
      return res.status(403).json({ success: false, message: 'Bạn không có quyền truy cập vào không gian học tập này.' });
    }
    const { title, description, status, priority, assigneeId, dueDate, orderIndex } = req.body;

    const task = await prisma.workspace_Tasks.findFirst({ where: { id: taskId, workspace_id: id }, select: { id: true } });
    if (!task) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy công việc trong nhóm này.' });
    }
    if (status !== undefined && !TASK_STATUSES.has(status)) {
      return res.status(400).json({ success: false, message: 'Trạng thái công việc không hợp lệ.' });
    }
    if (priority !== undefined && !TASK_PRIORITIES.has(priority)) {
      return res.status(400).json({ success: false, message: 'Mức ưu tiên không hợp lệ.' });
    }
    if (assigneeId && !(await isActiveMember(id, String(assigneeId)))) {
      return res.status(400).json({ success: false, message: 'Người được giao phải là thành viên của nhóm.' });
    }

    const updateData: any = {};
    if (title !== undefined) updateData.title = String(title).trim().slice(0, 255);
    if (description !== undefined) updateData.description = description;
    if (status !== undefined) {
      updateData.status = status;
      updateData.completed_at = status === 'DONE' ? new Date() : null;
    }
    if (priority !== undefined) updateData.priority = priority;
    if (assigneeId !== undefined) updateData.assignee_id = assigneeId || null;
    if (dueDate !== undefined) updateData.due_date = dueDate ? new Date(dueDate) : null;
    if (orderIndex !== undefined) updateData.order_index = orderIndex;

    const updated = await prisma.workspace_Tasks.update({
      where: { id: taskId },
      data: updateData,
      include: {
        assignee: { select: { id: true, full_name: true, avatar_url: true } },
        creator: { select: { id: true, full_name: true } },
      },
    });

    getIO(req)?.to(`workspace:${id}`).emit('task_updated', updated);

    res.json({ success: true, data: updated });
  } catch (err: any) {
    console.error('Error updating task:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// ─────────────────────────────────────────────────────────
// 10. DELETE /api/workspaces/:id/tasks/:taskId
// ─────────────────────────────────────────────────────────
router.delete('/:id/tasks/:taskId', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id, taskId } = req.params;
    const { ok } = await hasWorkspaceAccess(id, req.user!.id, req.user!.role);
    if (!ok) {
      return res.status(403).json({ success: false, message: 'Bạn không có quyền truy cập vào không gian học tập này.' });
    }
    const deleted = await prisma.workspace_Tasks.deleteMany({ where: { id: taskId, workspace_id: id } });
    if (deleted.count === 0) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy công việc trong nhóm này.' });
    }
    getIO(req)?.to(`workspace:${id}`).emit('task_deleted', { taskId, workspaceId: id });
    res.json({ success: true, message: 'Đã xóa công việc.' });
  } catch (err: any) {
    console.error('Error deleting task:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// ─────────────────────────────────────────────────────────
// 11. GET /api/workspaces/:id/polls — List polls in workspace
// ─────────────────────────────────────────────────────────
router.get('/:id/polls', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id } = req.params;
    const { ok } = await hasWorkspaceAccess(id, req.user!.id, req.user!.role);
    if (!ok) {
      return res.status(403).json({ success: false, message: 'Bạn không có quyền truy cập vào không gian học tập này.' });
    }

    const polls = await prisma.polls.findMany({
      where: { workspace_id: id },
      orderBy: { created_at: 'desc' },
      include: {
        options: { include: { votes: { select: { user_id: true } } } },
        creator: { select: { id: true, full_name: true, avatar_url: true } },
      },
    });

    res.json({ success: true, data: polls });
  } catch (err: any) {
    console.error('Error fetching workspace polls:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// ─────────────────────────────────────────────────────────
// 12. POST /api/workspaces/:id/polls — Create poll in workspace
// ─────────────────────────────────────────────────────────
router.post('/:id/polls', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id } = req.params;
    const userId = req.user!.id;
    const { ok } = await hasWorkspaceAccess(id, userId, req.user!.role);
    if (!ok) {
      return res.status(403).json({ success: false, message: 'Bạn không có quyền truy cập vào không gian học tập này.' });
    }
    const { question, options, is_multiple_choice, is_anonymous, expires_at } = req.body;

    const cleanOptions = Array.isArray(options) ? options.map((opt: unknown) => String(opt ?? '').trim().slice(0, 255)).filter(Boolean) : [];
    if (typeof question !== 'string' || !question.trim() || cleanOptions.length < 2 || cleanOptions.length > 10) {
      return res.status(400).json({ success: false, message: 'Bình chọn cần câu hỏi và 2–10 phương án.' });
    }

    const poll = await prisma.polls.create({
      data: {
        workspace_id: id,
        created_by: userId,
        question: question.trim().slice(0, 255),
        is_multiple_choice: !!is_multiple_choice,
        is_anonymous: !!is_anonymous,
        expires_at: expires_at ? new Date(expires_at) : null,
        options: {
          create: cleanOptions.map((opt: string) => ({ option_text: opt })),
        },
      },
      include: {
        options: { include: { votes: true } },
        creator: { select: { id: true, full_name: true, avatar_url: true } },
      },
    });

    getIO(req)?.to(`workspace:${id}`).emit('poll_created', poll);

    res.status(201).json({ success: true, data: poll });
  } catch (err: any) {
    console.error('Error creating workspace poll:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// ─────────────────────────────────────────────────────────
// 13. GET /api/workspaces/:id/contribution — Contribution scores
// ─────────────────────────────────────────────────────────
router.get('/:id/contribution', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id } = req.params;
    const { ok } = await hasWorkspaceAccess(id, req.user!.id, req.user!.role);
    if (!ok) {
      return res.status(403).json({ success: false, message: 'Bạn không có quyền truy cập vào không gian học tập này.' });
    }

    const members = await prisma.workspace_Members.findMany({
      where: { workspace_id: id },
      select: {
        id: true,
        user_id: true,
        role: true,
        contribution_points: true,
        contribution_percentage: true,
        last_active_at: true,
        user: { select: { id: true, full_name: true, avatar_url: true, email: true } },
      },
      orderBy: { contribution_points: 'desc' },
    });

    const total = members.reduce((sum, m) => sum + m.contribution_points, 0);

    const result = members.map((m) => ({
      ...m,
      contribution_percentage:
        total > 0 ? parseFloat(((m.contribution_points / total) * 100).toFixed(2)) : 0,
    }));

    res.json({ success: true, data: result, totalPoints: total });
  } catch (err: any) {
    console.error('Error fetching contribution scores:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// ─────────────────────────────────────────────────────────
// 14. PUT /api/workspaces/:id/members/:targetUserId/role — Change role
// ─────────────────────────────────────────────────────────
router.put('/:id/members/:targetUserId/role', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id, targetUserId } = req.params;
    const requesterId = req.user!.id;
    const { role } = req.body;

    // Only OWNER or ADMIN can change roles
    const requester = await prisma.workspace_Members.findUnique({
      where: { workspace_id_user_id: { workspace_id: id, user_id: requesterId } },
    });

    if (!requester || (requester.role !== 'OWNER' && req.user!.role !== 'ADMIN')) {
      return res.status(403).json({ success: false, message: 'Chỉ Nhóm trưởng mới có thể thay đổi vai trò.' });
    }
    if (!['DEPUTY', 'MEMBER', 'MENTOR'].includes(role)) {
      return res.status(400).json({ success: false, message: 'Vai trò không hợp lệ.' });
    }

    const updated = await prisma.workspace_Members.update({
      where: { workspace_id_user_id: { workspace_id: id, user_id: targetUserId } },
      data: { role },
      include: {
        user: { select: { id: true, full_name: true, avatar_url: true } },
      },
    });

    // Mirror into the linked group chat, if any, and push a live update to BOTH surfaces —
    // whichever side (workspace page or /messages) triggered this, the other should update
    // without needing a refresh.
    const linkedConvMember = await updateMemberRoleInLinkedConversation(id, targetUserId, role);
    getIO(req)?.to(`workspace:${id}`).emit('member_role_changed', updated);
    if (linkedConvMember) {
      getIO(req)?.to(`conv:${linkedConvMember.conversation_id}`).emit('conversation_member_role_changed', linkedConvMember);
    }

    res.json({ success: true, data: updated });
  } catch (err: any) {
    console.error('Error changing member role:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// ─────────────────────────────────────────────────────────
// 15. PUT /api/workspaces/:id/settings — Update workspace settings
// ─────────────────────────────────────────────────────────
router.put('/:id/settings', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id } = req.params;
    const { isManager } = await getWorkspaceManagerContext(id, req.user!.id, req.user!.role);

    if (!isManager) {
      return res.status(403).json({ success: false, message: 'Chỉ Nhóm trưởng, Nhóm phó hoặc Giảng viên mới có thể thay đổi cài đặt nhóm.' });
    }

    const { name, description, isApprovalRequired } = req.body;
    const updateData: any = {};
    if (name !== undefined && name.trim()) updateData.name = name.trim();
    if (description !== undefined) updateData.description = description;
    if (isApprovalRequired !== undefined) updateData.is_approval_required = !!isApprovalRequired;

    const updated = await prisma.workspaces.update({
      where: { id },
      data: updateData,
    });

    getIO(req)?.to(`workspace:${id}`).emit('workspace_settings_updated', updated);

    res.json({ success: true, data: updated });
  } catch (err: any) {
    console.error('Error updating workspace settings:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

export default router;
