import type { User } from '@/types/auth';

export const MOCK_PASSWORD_HINT = 'Mật khẩu bất kỳ từ 8 ký tự';

export const mockStudent: User = {
  id: 'u-student-1',
  email: 'sinhvien@lms.edu.vn',
  full_name: 'Trần Minh Khoa',
  role: 'STUDENT',
  student_code: '22692271',
  avatar_url: null,
  phone: '0901 234 567',
  department: 'Khoa Công nghệ Thông tin',
  date_of_birth: '2004-05-12',
  gender: 'MALE',
  must_change_password: false,
  first_login_completed: true,
  created_at: '2025-09-01T08:00:00.000Z',
};

export const mockFirstLoginStudent: User = {
  ...mockStudent,
  id: 'u-student-new',
  email: null,
  full_name: 'Lê Thu Hà',
  student_code: '22692272',
  must_change_password: true,
  first_login_completed: false,
};

export const mockInstructor: User = {
  id: 'u-instructor-1',
  email: 'giangvien@lms.edu.vn',
  full_name: 'TS. Nguyễn Thị Lan',
  role: 'INSTRUCTOR',
  instructor_code: 'GV202601',
  instructor_status: 'APPROVED',
  academic_title: 'Tiến sĩ',
  department: 'Khoa Công nghệ Thông tin',
  specialization: 'Kỹ thuật phần mềm',
  phone: '0912 000 111',
  bio: 'Giảng dạy Lập trình Web và Kiến trúc phần mềm hơn 10 năm.',
  avatar_url: null,
  created_at: '2023-01-10T08:00:00.000Z',
};

export const mockPendingInstructor: User = {
  ...mockInstructor,
  id: 'u-instructor-pending',
  email: 'gvmoi@lms.edu.vn',
  full_name: 'ThS. Phạm Quốc Bảo',
  instructor_code: null,
  instructor_status: 'PENDING',
};

export const mockAdmin: User = {
  id: 'u-admin-1',
  email: 'admin@lms.edu.vn',
  full_name: 'Quản trị hệ thống',
  role: 'ADMIN',
  avatar_url: null,
  created_at: '2022-06-01T08:00:00.000Z',
};

/**
 * Tài khoản mẫu — trùng với seed của backend (packages/database/prisma/seed.ts) và nút "Điền mẫu" của web,
 * nên cùng một thông tin đăng nhập dùng được ở chế độ mock lẫn khi nối backend thật.
 */
export const DEMO_LOGINS = {
  admin: { identifier: 'admin@lms.edu.vn', password: 'Admin@123456' },
  instructor: { identifier: 'giangvien@lms.edu.vn', password: 'Giangvien@123456' },
  student: { identifier: '22692271', password: 'Sinhvien@123456' },
  firstLogin: { identifier: '22692272', password: '123456789' },
  pendingInstructor: { identifier: 'gvmoi@lms.edu.vn', password: 'Giangvien@123456' },
} as const;

/** Đăng nhập mock: chọn tài khoản theo định danh (email/mã SV/mã GV); vẫn nhận các email @iuh.edu.vn cũ. */
export function mockUserForIdentifier(identifier: string): User | null {
  const id = identifier.trim().toLowerCase();
  if (!id) return null;
  if (id.startsWith('admin') || id.startsWith('quantri')) return mockAdmin;
  if (id.startsWith('gvmoi')) return mockPendingInstructor;
  if (id.startsWith('gv') || id.startsWith('giangvien') || id === 'triettran@lms.edu.vn') return mockInstructor;
  if (id === '22692272' || id === 'tranbinh@lms.edu.vn' || id === '22690001') return mockFirstLoginStudent;
  return mockStudent;
}
