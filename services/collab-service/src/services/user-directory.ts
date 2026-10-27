/**
 * Danh bạ tìm người để nhắn tin. Sinh viên chỉ thấy tên, vai trò, ảnh, khoa và tìm được theo tên hoặc đúng MSSV;
 * email và MSSV của người khác không lộ ra (tránh dò tài khoản). Giảng viên/quản trị thấy đủ để liên hệ.
 */
import type { Prisma, Role } from '@prisma/client';

const BASE_SELECT = {
  id: true,
  full_name: true,
  role: true,
  avatar_url: true,
  department: true,
} as const;

const STAFF_SELECT = {
  ...BASE_SELECT,
  email: true,
  student_code: true,
  instructor_code: true,
} as const;

export function isStaff(role: Role | string): boolean {
  return role === 'ADMIN' || role === 'INSTRUCTOR';
}

export function directorySelect(role: Role | string) {
  return isStaff(role) ? STAFF_SELECT : BASE_SELECT;
}

/** Điều kiện tìm kiếm theo vai trò người tìm. */
export function directorySearch(role: Role | string, q: string): Prisma.UsersWhereInput[] {
  if (isStaff(role)) {
    return [
      { full_name: { contains: q, mode: 'insensitive' } },
      { email: { contains: q, mode: 'insensitive' } },
      { student_code: { contains: q, mode: 'insensitive' } },
      { instructor_code: { contains: q, mode: 'insensitive' } },
    ];
  }
  return [
    { full_name: { contains: q, mode: 'insensitive' } },
    { student_code: { equals: q, mode: 'insensitive' } },
    { instructor_code: { equals: q, mode: 'insensitive' } },
  ];
}
