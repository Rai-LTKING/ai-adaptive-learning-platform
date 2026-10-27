/**
 * Hồ sơ người khác xem được (`GET /auth/profile/:id`, `/auth/users/:id`). Quản trị viên và chính chủ thấy đủ;
 * người khác chỉ thấy thông tin công khai: không số điện thoại, ngày sinh, địa chỉ, trạng thái khóa; email/MSSV
 * sinh viên chỉ giảng viên/quản trị thấy; khóa học của giảng viên chỉ hiện khóa công khai đã xuất bản.
 */

export interface ProfileViewer {
  id: string;
  role: string;
}

const PRIVATE_FIELDS = [
  'password_hash',
  'phone',
  'date_of_birth',
  'address',
  'is_locked',
  'lock_reason',
  'must_change_password',
  'first_login_completed',
  'is_verified',
  'last_login_at',
  'updated_at',
] as const;

type AnyProfile = Record<string, any>;

export function profileFor(target: AnyProfile, viewer: ProfileViewer, options: { viewerTeachesTarget?: boolean } = {}): AnyProfile {
  const { password_hash: _ignored, ...withoutHash } = target;
  if (viewer.role === 'ADMIN' || viewer.id === target.id) return withoutHash;

  const staffViewer = viewer.role === 'INSTRUCTOR';
  const out: AnyProfile = { ...withoutHash };
  for (const field of PRIVATE_FIELDS) delete out[field];

  if (target.role === 'STUDENT') {
    if (!staffViewer) {
      delete out.email;
      delete out.student_code;
      if (out.student) out.student = { major: out.student.major ?? null, class_name: out.student.class_name ?? null };
    }
    // Danh sách khóa đang học chỉ giảng viên đang dạy sinh viên đó thấy.
    if (!(staffViewer && options.viewerTeachesTarget)) delete out.enrollments;
  } else {
    delete out.enrollments;
  }

  if (Array.isArray(out.instructed_courses)) {
    out.instructed_courses = out.instructed_courses.filter((course: AnyProfile) => course.status === 'PUBLISHED' && !course.is_private);
  }
  return out;
}
