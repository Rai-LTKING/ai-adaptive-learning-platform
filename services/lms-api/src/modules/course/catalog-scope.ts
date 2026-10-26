import { CourseStatus, Role } from '@prisma/client';

export interface CatalogViewer {
  id: string;
  role: Role;
}

export type CatalogScope =
  | { ok: true; where: { status: CourseStatus; is_private?: false; instructor_id?: string } }
  | { ok: false; status: 400 | 401 | 403; message: string };

const STATUSES = Object.values(CourseStatus) as string[];

/**
 * Phạm vi danh sách khóa học GET /courses:
 *  - Mặc định / PUBLISHED: khóa công khai đã xuất bản; admin gửi `include_private=1` thì thấy cả khóa riêng tư.
 *  - DRAFT / ARCHIVED: chỉ admin (mọi khóa) hoặc giảng viên (khóa của chính mình); khách và sinh viên bị từ chối
 *    (trước đây ai cũng liệt kê được khóa nháp bằng ?status=DRAFT).
 */
export function catalogScope(requested: unknown, viewer: CatalogViewer | null, includePrivate = false): CatalogScope {
  const status = requested === undefined || requested === '' ? CourseStatus.PUBLISHED : String(requested).toUpperCase();
  if (!STATUSES.includes(status)) return { ok: false, status: 400, message: 'Trạng thái khóa học không hợp lệ.' };

  const isAdmin = viewer?.role === Role.ADMIN;
  if (status === CourseStatus.PUBLISHED) {
    return { ok: true, where: isAdmin && includePrivate ? { status: CourseStatus.PUBLISHED } : { status: CourseStatus.PUBLISHED, is_private: false } };
  }
  if (!viewer) return { ok: false, status: 401, message: 'Cần đăng nhập để xem khóa học chưa công bố.' };
  if (isAdmin) return { ok: true, where: { status: status as CourseStatus } };
  if (viewer.role === Role.INSTRUCTOR) return { ok: true, where: { status: status as CourseStatus, instructor_id: viewer.id } };
  return { ok: false, status: 403, message: 'Chỉ giảng viên hoặc quản trị viên mới xem được khóa học chưa công bố.' };
}
