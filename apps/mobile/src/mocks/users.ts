import type { User } from '@/types/auth';

export const MOCK_PASSWORD_HINT = 'Mật khẩu bất kỳ từ 8 ký tự';

export const mockStudent: User = {
  id: 'u-student-1',
  email: 'sv@iuh.edu.vn',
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
  student_code: '22690001',
  must_change_password: true,
  first_login_completed: false,
};

export const mockInstructor: User = {
  id: 'u-instructor-1',
  email: 'gv@iuh.edu.vn',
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
  email: 'gvmoi@iuh.edu.vn',
  full_name: 'ThS. Phạm Quốc Bảo',
  instructor_code: null,
  instructor_status: 'PENDING',
};

export const mockAdmin: User = {
  id: 'u-admin-1',
  email: 'admin@iuh.edu.vn',
  full_name: 'Quản trị hệ thống',
  role: 'ADMIN',
  avatar_url: null,
  created_at: '2022-06-01T08:00:00.000Z',
};

/** Đăng nhập mock: chọn tài khoản theo định danh (email/mã SV/mã GV). */
export function mockUserForIdentifier(identifier: string): User | null {
  const id = identifier.trim().toLowerCase();
  if (!id) return null;
  if (id === 'admin@iuh.edu.vn' || id.startsWith('admin')) return mockAdmin;
  if (id === 'gvmoi@iuh.edu.vn') return mockPendingInstructor;
  if (id === 'gv202601' || id === 'gv@iuh.edu.vn' || id.startsWith('gv')) return mockInstructor;
  if (id === '22690001') return mockFirstLoginStudent;
  return mockStudent;
}
