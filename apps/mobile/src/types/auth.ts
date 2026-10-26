export type Role = 'STUDENT' | 'INSTRUCTOR' | 'ADMIN';
export type InstructorStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

export interface User {
  id: string;
  email: string | null;
  full_name: string;
  role: Role;
  avatar_url?: string | null;
  student_code?: string | null;
  instructor_code?: string | null;
  phone?: string | null;
  department?: string | null;
  academic_title?: string | null;
  specialization?: string | null;
  bio?: string | null;
  date_of_birth?: string | null;
  gender?: string | null;
  address?: string | null;
  instructor_status?: InstructorStatus | null;
  must_change_password?: boolean;
  first_login_completed?: boolean;
  is_locked?: boolean;
  lock_reason?: string | null;
  created_at?: string;
}

export interface Session {
  user: User;
  accessToken: string;
  refreshToken: string;
}

/** Kết quả POST /auth/login: hoặc phiên thật, hoặc yêu cầu thiết lập lần đầu (chỉ sinh viên). */
export type LoginResult =
  | { kind: 'SESSION'; session: Session }
  | { kind: 'FIRST_LOGIN'; tempToken: string; user: User };
