import { ROLE_META } from '@khoaluanlms/ui-semantics';
import type { Role, User } from '@/types/auth';

export type RoleGroup = '(student)' | '(instructor)' | '(admin)';

export function roleGroup(role: Role): RoleGroup {
  if (role === 'ADMIN') return '(admin)';
  if (role === 'INSTRUCTOR') return '(instructor)';
  return '(student)';
}

/** Đường dẫn trang chủ theo vai trò. */
export function homeHref(role: Role): '/(student)/(tabs)' | '/(instructor)/(tabs)' | '/(admin)/(tabs)' {
  return `/${roleGroup(role)}/(tabs)` as const;
}

/** Giảng viên mới đăng ký phải chờ Quản trị viên duyệt (backend chặn mọi route khi PENDING). */
export function isPendingInstructor(user: Pick<User, 'role' | 'instructor_status'> | null | undefined): boolean {
  return !!user && user.role === 'INSTRUCTOR' && user.instructor_status === 'PENDING';
}

export const ROLE_LABEL: Record<Role, string> = {
  STUDENT: ROLE_META.STUDENT.label,
  INSTRUCTOR: ROLE_META.INSTRUCTOR.label,
  ADMIN: ROLE_META.ADMIN.label,
};
