/**
 * Người dùng của bộ dữ liệu mẫu (scripts/seed-sample-data.mjs). Mọi tài khoản đăng nhập được:
 *   giảng viên  : Giangvien@123456
 *   sinh viên   : đăng nhập bằng MSSV hoặc email, mật khẩu Sinhvien@123456
 * Email sinh viên dùng tên miền riêng (@sv.lms.edu.vn) để --reset xóa đúng dữ liệu mẫu.
 */

export const SAMPLE_EMAIL_DOMAIN = 'sv.lms.edu.vn';
export const INSTRUCTOR_PASSWORD = 'Giangvien@123456';
export const STUDENT_PASSWORD = 'Sinhvien@123456';

/** Giảng viên mới (giangvien@lms.edu.vn và triettran@lms.edu.vn đã có trong npm run db:seed). */
export const INSTRUCTORS = [
  {
    email: 'gv.hoa@lms.edu.vn',
    code: 'GV202603',
    full_name: 'ThS. Phạm Thị Hoa',
    academic_title: 'Thạc sĩ',
    department: 'Khoa Công Nghệ Thông Tin',
    specialization: 'Hệ quản trị cơ sở dữ liệu, tối ưu truy vấn',
    bio: 'Giảng dạy Cơ sở dữ liệu và Hệ quản trị cơ sở dữ liệu từ năm 2015.',
    avatar_url: 'https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?w=150&auto=format&fit=crop&q=80',
  },
  {
    email: 'gv.khoa@lms.edu.vn',
    code: 'GV202604',
    full_name: 'ThS. Lê Đăng Khoa',
    academic_title: 'Thạc sĩ',
    department: 'Khoa Mạng máy tính và Truyền thông',
    specialization: 'Mạng máy tính, an toàn thông tin',
    bio: 'Phụ trách các học phần Mạng máy tính và Quản trị mạng.',
    avatar_url: 'https://images.unsplash.com/photo-1519085360753-af0119f7cbe7?w=150&auto=format&fit=crop&q=80',
  },
];

/**
 * 36 sinh viên. `trait` là thói quen học chung của sinh viên; ở từng khóa kiểu hành vi có thể lệch
 * một bậc (sinh viên khá có thể "nước rút" ở một môn khó). Xem PERSONAS trong seed-sample-data.mjs.
 */
export const STUDENTS = [
  ['23110001', 'Nguyễn Hoàng Anh', 'Kỹ thuật Phần mềm', 'GIOI'],
  ['23110002', 'Trần Minh Châu', 'Khoa học Máy tính', 'KHA'],
  ['23110003', 'Lê Thị Diệu Linh', 'Hệ thống Thông tin', 'GIOI'],
  ['23110004', 'Phạm Quốc Bảo', 'Kỹ thuật Phần mềm', 'NUOC_RUT'],
  ['23110005', 'Hoàng Gia Huy', 'Trí tuệ Nhân tạo', 'KHA'],
  ['23110006', 'Võ Ngọc Trâm', 'Khoa học Máy tính', 'GIOI'],
  ['23110007', 'Đặng Thành Nam', 'Mạng máy tính', 'GIAM_DAN'],
  ['23110008', 'Bùi Phương Thảo', 'Hệ thống Thông tin', 'KHA'],
  ['23110009', 'Đỗ Minh Khang', 'Kỹ thuật Phần mềm', 'NUOC_RUT'],
  ['23110010', 'Huỳnh Thị Mỹ Duyên', 'Khoa học Dữ liệu', 'GIOI'],
  ['23110011', 'Ngô Tuấn Kiệt', 'Mạng máy tính', 'BO_HOC'],
  ['23110012', 'Dương Khánh Vy', 'Khoa học Dữ liệu', 'KHA'],
  ['23110013', 'Lý Hoàng Phúc', 'Kỹ thuật Phần mềm', 'KHA'],
  ['23110014', 'Trương Bảo Ngọc', 'Trí tuệ Nhân tạo', 'GIOI'],
  ['23110015', 'Phan Văn Tài', 'Hệ thống Thông tin', 'GIAM_DAN'],
  ['23110016', 'Mai Thanh Hương', 'Khoa học Máy tính', 'KHA'],
  ['23110017', 'Tạ Đức Thịnh', 'Mạng máy tính', 'NUOC_RUT'],
  ['23110018', 'Châu Ngọc Hân', 'Khoa học Dữ liệu', 'GIOI'],
  ['23110019', 'Lâm Quang Vinh', 'Kỹ thuật Phần mềm', 'KHA'],
  ['23110020', 'Kiều Thị Thu Trang', 'Hệ thống Thông tin', 'KHA'],
  ['23110021', 'Hồ Minh Trí', 'Trí tuệ Nhân tạo', 'GIAM_DAN'],
  ['23110022', 'Vũ Hải Yến', 'Khoa học Máy tính', 'GIOI'],
  ['23110023', 'Đinh Công Sơn', 'Mạng máy tính', 'BO_HOC'],
  ['23110024', 'Lưu Bích Ngân', 'Khoa học Dữ liệu', 'KHA'],
  ['23110025', 'Tô Gia Bảo', 'Kỹ thuật Phần mềm', 'NUOC_RUT'],
  ['23110026', 'Quách Thị Kim Oanh', 'Hệ thống Thông tin', 'KHA'],
  ['23110027', 'Nguyễn Trọng Hiếu', 'Trí tuệ Nhân tạo', 'GIOI'],
  ['23110028', 'Trần Thị Hồng Nhung', 'Khoa học Máy tính', 'KHA'],
  ['23110029', 'Lê Văn Đức', 'Mạng máy tính', 'GIAM_DAN'],
  ['23110030', 'Phạm Ngọc Ánh', 'Khoa học Dữ liệu', 'GIOI'],
  ['23110031', 'Hà Minh Quân', 'Kỹ thuật Phần mềm', 'KHA'],
  ['23110032', 'Cao Thùy Dung', 'Hệ thống Thông tin', 'NUOC_RUT'],
  ['23110033', 'Đoàn Nhật Minh', 'Trí tuệ Nhân tạo', 'KHA'],
  ['23110034', 'Nguyễn Khánh Linh', 'Khoa học Máy tính', 'GIOI'],
  ['23110035', 'Võ Thành Đạt', 'Mạng máy tính', 'MOI_VAO'],
  ['23110036', 'Trịnh Hà My', 'Khoa học Dữ liệu', 'MOI_VAO'],
].map(([code, full_name, major, trait], index) => ({
  code,
  full_name,
  major,
  trait,
  email: `${code}@sv.lms.edu.vn`,
  class_name: `DH23${['A', 'B', 'C'][index % 3]}`,
}));

/**
 * Sinh viên có sẵn từ npm run db:seed được ghi danh thêm vào khóa mẫu, để đăng nhập bằng nút
 * "Điền mẫu" trên trang đăng nhập là thấy ngay dữ liệu (AI Tutor, hạn nộp, quiz đang mở).
 */
export const BASE_STUDENTS = [
  { code: '22692271', trait: 'KHA' }, // Nguyễn Văn An — tài khoản demo chính
  { code: '22692273', trait: 'NUOC_RUT' },
  { code: '22692274', trait: 'GIOI' },
];
