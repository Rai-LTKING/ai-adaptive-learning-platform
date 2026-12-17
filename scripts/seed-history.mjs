/**
 * Dữ liệu "nền tảng đã dùng hơn một năm": 3 học kỳ (2 kỳ đã kết thúc + kỳ đang học), ~150 sinh viên K22–K26,
 * 6 giảng viên, 18 lớp học phần của 7 môn, lịch sử học tập theo từng kiểu hành vi, điểm danh, AI Tutor, nhóm học,
 * tin nhắn, thông báo, lịch sử dự đoán nguy cơ và can thiệp của giảng viên. Sinh viên mỗi người một chỉ số khác nhau.
 *
 * XÓA dữ liệu học tập hiện có, GIỮ: tài khoản seed (admin, giảng viên, sinh viên 22692271–78 cùng mật khẩu),
 * cấu hình hệ thống (System_Settings: LLM, hạn mức), ngân hàng đề mẫu dùng chung, thiết bị nhận thông báo đẩy.
 *
 *   node scripts/seed-history.mjs --wipe                       # DB local
 *   CONFIRM_DB_HOST=<host> node scripts/seed-history.mjs --wipe  # DB ở máy khác (vd. Railway): phải gõ đúng tên máy
 *
 * Sau khi nạp, nếu có GATEWAY_URL + INTERNAL_SERVICE_TOKEN + JWT_SECRET: lập chỉ mục AI cho các khóa đang mở, tính
 * lại chỉ số học tập (analytics) và nguy cơ (ai-service) qua API Gateway.
 *
 * Ngày tháng tính theo hôm nay nên chạy lại vẫn ra "kỳ hiện tại đang ở tuần 14". Bộ số ngẫu nhiên có seed: cùng ngày
 * chạy cho cùng kết quả. Log có source = 'history-seed'. KHÔNG dùng dữ liệu này để huấn luyện mô hình dự đoán.
 */
import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { PrismaClient } from '@prisma/client';
import COSO_DU_LIEU from './sample-data/course-co-so-du-lieu.mjs';
import PYTHON_KHDL from './sample-data/course-python-khdl.mjs';
import MANG_MAY_TINH from './sample-data/course-mang-may-tinh.mjs';
import CONG_NGHE_PHAN_MEM from './sample-data/course-cong-nghe-phan-mem.mjs';
import WEB204 from './sample-data/course-web204.mjs';
import AI4012 from './sample-data/course-ai4012.mjs';
import INT3306 from './sample-data/course-int3306.mjs';
import { INSTRUCTORS as SAMPLE_INSTRUCTORS, INSTRUCTOR_PASSWORD, STUDENT_PASSWORD } from './sample-data/people.mjs';

const require = createRequire(import.meta.url);
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { legacyAnswerKey, legacyCorrectAnswer, normalizeOptions } = require('@khoaluanlms/quiz-domain');

const prisma = new PrismaClient();
const args = process.argv.slice(2);
const SOURCE = 'history-seed';

// ---------------------------------------------------------------- an toàn
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]', 'host.docker.internal']);
const hostOf = (url) => {
  try {
    return new URL(url).hostname;
  } catch {
    return '';
  }
};
const DB_HOST = hostOf(process.env.DATABASE_URL);

// ---------------------------------------------------------------- số ngẫu nhiên có seed
let seed = 20261217;
const random = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);
const between = (min, max) => min + random() * (max - min);
const int = (min, max) => Math.floor(between(min, max + 1));
const chance = (p) => random() < p;
const pick = (items) => items[Math.floor(random() * items.length)];
const shuffle = (items) => items.map((v) => [random(), v]).sort((a, b) => a[0] - b[0]).map(([, v]) => v);
const round1 = (value) => Math.round(value * 10) / 10;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// ---------------------------------------------------------------- thời gian (giờ Việt Nam)
const DAY = 86_400_000;
const HOUR = 3_600_000;
const VN_OFFSET_MS = 7 * HOUR;
const now = Date.now();
const todayLocal = Math.floor((now + VN_OFFSET_MS) / DAY) * DAY;
const instant = (dayLocal, hours) => new Date(dayLocal + hours * HOUR - VN_OFFSET_MS);
const dateKey = (dayLocal) => new Date(dayLocal).toISOString().slice(0, 10);
const localDayOf = (date) => Math.floor((date.getTime() + VN_OFFSET_MS) / DAY) * DAY;
/** Thứ Hai của tuần chứa ngày địa phương (1/1/1970 là thứ Năm). */
const mondayOf = (dayLocal) => dayLocal - ((Math.floor(dayLocal / DAY) + 3) % 7) * DAY;
const studyHour = () => (chance(0.65) ? between(19, 23) : chance(0.5) ? between(13, 17) : between(8, 11));

/** Học kỳ 15 tuần + 1 tuần thi. Kỳ hiện tại đang ở khoảng tuần 14 (còn đồ án cuối kỳ sắp tới hạn). */
const STRETCH = 1.6; // nội dung khóa mẫu viết cho ~7 tuần, giãn ra cả học kỳ
const LESSON_EVERY = 11;
const END_DAY = 105;
const FINAL_DUE_DAY = 101;
const CURRENT_START = mondayOf(todayLocal - 94 * DAY);
const SEMESTERS = [
  { key: 'S1', name: 'HK1 2025–2026', start: mondayOf(CURRENT_START - (29 + 24) * 7 * DAY) },
  { key: 'S2', name: 'HK2 2025–2026', start: mondayOf(CURRENT_START - 29 * 7 * DAY) },
  { key: 'S3', name: 'HK1 2026–2027', start: CURRENT_START, current: true },
];
const PLATFORM_LAUNCH = SEMESTERS[0].start - 21 * DAY;

// ---------------------------------------------------------------- môn học & lớp học phần
const SPECS = Object.fromEntries([COSO_DU_LIEU, PYTHON_KHDL, MANG_MAY_TINH, CONG_NGHE_PHAN_MEM, WEB204, AI4012, INT3306].map((s) => [s.code, s]));
const CATEGORY_OF = { IT3090: 'nen-tang-khmt', NT1050: 'nen-tang-khmt', SE2020: 'nen-tang-khmt', DS1010: 'tri-tue-nhan-tao', AI4012: 'tri-tue-nhan-tao', INT3306: 'kien-truc-he-thong', WEB204: 'lap-trinh-web' };
const CATEGORIES = [
  { slug: 'kien-truc-he-thong', name: 'Kiến Trúc Hệ Thống & Microservices', description: 'Thiết kế hệ thống phân tán, API, Cloud-Native.' },
  { slug: 'tri-tue-nhan-tao', name: 'Trí Tuệ Nhân Tạo & Dữ Liệu', description: 'Machine Learning, RAG, NLP và phân tích dữ liệu học tập.' },
  { slug: 'lap-trinh-web', name: 'Lập Trình Ứng Dụng Web', description: 'Phát triển ứng dụng web hiện đại full-stack.' },
  { slug: 'nen-tang-khmt', name: 'Nền Tảng Khoa Học Máy Tính', description: 'Cơ sở dữ liệu, mạng máy tính, công nghệ phần mềm và các học phần nền tảng.' },
];
const OFFERINGS = {
  S1: ['IT3090', 'DS1010', 'NT1050', 'SE2020', 'WEB204'],
  S2: ['IT3090', 'DS1010', 'SE2020', 'WEB204', 'AI4012', 'INT3306'],
  S3: ['IT3090', 'DS1010', 'NT1050', 'SE2020', 'WEB204', 'AI4012', 'INT3306'],
};
const ADVANCED = new Set(['AI4012', 'INT3306']);
const CAPACITY = 46;
const instructorFor = (code, semesterKey) => (code === 'SE2020' && semesterKey === 'S1' ? 'gv.lan@lms.edu.vn' : SPECS[code].instructorEmail);

// ---------------------------------------------------------------- người dùng
const KEEP_EMAILS = [
  'admin@lms.edu.vn', 'giangvien@lms.edu.vn', 'triettran@lms.edu.vn',
  'sinhvien@lms.edu.vn', 'tranbinh@lms.edu.vn', 'levancuong@lms.edu.vn', 'hoangdung@lms.edu.vn',
  'thihem@lms.edu.vn', 'minhphuc@lms.edu.vn', 'thigiang@lms.edu.vn', 'vanhai@lms.edu.vn',
  ...SAMPLE_INSTRUCTORS.map((i) => i.email),
];
const NEW_INSTRUCTORS = [
  {
    email: 'gv.lan@lms.edu.vn', code: 'GV202605', full_name: 'ThS. Võ Thị Lan', academic_title: 'Thạc sĩ', department: 'Khoa Công Nghệ Thông Tin',
    specialization: 'Công nghệ phần mềm, kiểm thử phần mềm', bio: 'Giảng dạy Nhập môn Công nghệ phần mềm và Kiểm thử phần mềm.',
    avatar_url: 'https://images.unsplash.com/photo-1580489944761-15a19d654956?w=150&auto=format&fit=crop&q=80',
  },
];
/** Giảng viên vừa tự đăng ký, chờ quản trị viên duyệt (hàng chờ "Duyệt giảng viên"). */
const PENDING_INSTRUCTOR = {
  email: 'quocbao.nguyen@lms.edu.vn', code: 'GV202606', full_name: 'ThS. Nguyễn Quốc Bảo', academic_title: 'Thạc sĩ', department: 'Khoa Công Nghệ Thông Tin',
  specialization: 'Phát triển ứng dụng di động', bio: 'Đăng ký giảng dạy học phần Lập trình di động.',
};

const FAMILY = ['Nguyễn', 'Nguyễn', 'Nguyễn', 'Trần', 'Trần', 'Lê', 'Lê', 'Phạm', 'Hoàng', 'Huỳnh', 'Phan', 'Vũ', 'Võ', 'Đặng', 'Bùi', 'Đỗ', 'Hồ', 'Ngô', 'Dương', 'Lý', 'Trương', 'Đinh', 'Lâm', 'Mai', 'Tạ', 'Châu', 'Cao', 'Hà', 'Tô', 'Lưu', 'Kiều', 'Đoàn', 'Trịnh', 'La', 'Thái'];
const MIDDLE = { M: ['Văn', 'Minh', 'Quốc', 'Hoàng', 'Gia', 'Thành', 'Đức', 'Tuấn', 'Công', 'Nhật', 'Hữu', 'Trọng', 'Anh', 'Bảo', 'Hải', 'Đăng'], F: ['Thị', 'Ngọc', 'Thanh', 'Phương', 'Bảo', 'Khánh', 'Mỹ', 'Thu', 'Kim', 'Hồng', 'Bích', 'Hà', 'Diệu', 'Minh', 'Thùy', 'Quỳnh'] };
const GIVEN = {
  M: ['An', 'Bảo', 'Cường', 'Dũng', 'Duy', 'Đạt', 'Đức', 'Hải', 'Hiếu', 'Hoàng', 'Huy', 'Khang', 'Khoa', 'Kiệt', 'Long', 'Lộc', 'Minh', 'Nam', 'Nghĩa', 'Phát', 'Phong', 'Phúc', 'Quân', 'Sơn', 'Tài', 'Thắng', 'Thịnh', 'Tiến', 'Trí', 'Trung', 'Tuấn', 'Việt', 'Vinh', 'Vũ', 'Khải', 'Nhân'],
  F: ['Anh', 'Ánh', 'Châu', 'Chi', 'Diệp', 'Dung', 'Duyên', 'Giang', 'Hà', 'Hân', 'Hằng', 'Hương', 'Lan', 'Linh', 'Ly', 'Mai', 'My', 'Ngân', 'Ngọc', 'Nhung', 'Oanh', 'Phương', 'Quyên', 'Tâm', 'Thảo', 'Thư', 'Trâm', 'Trang', 'Uyên', 'Vy', 'Yến', 'Nhi'],
};
/** Ngành và các môn ưu tiên đăng ký (theo thứ tự). */
const MAJORS = {
  'Kỹ thuật Phần mềm': ['SE2020', 'WEB204', 'IT3090', 'INT3306', 'DS1010', 'NT1050', 'AI4012'],
  'Khoa học Máy tính': ['IT3090', 'NT1050', 'DS1010', 'AI4012', 'INT3306', 'SE2020', 'WEB204'],
  'Hệ thống Thông tin': ['IT3090', 'SE2020', 'WEB204', 'DS1010', 'INT3306', 'NT1050', 'AI4012'],
  'Khoa học Dữ liệu': ['DS1010', 'AI4012', 'IT3090', 'WEB204', 'SE2020', 'NT1050', 'INT3306'],
  'Trí tuệ Nhân tạo': ['AI4012', 'DS1010', 'IT3090', 'INT3306', 'WEB204', 'SE2020', 'NT1050'],
  'Mạng máy tính': ['NT1050', 'INT3306', 'IT3090', 'SE2020', 'WEB204', 'DS1010', 'AI4012'],
};
/** Khóa tuyển sinh: số sinh viên mới, có học ở các kỳ nào (K23 một phần đã tốt nghiệp trước kỳ hiện tại). */
const COHORTS = [
  { key: 'K23', prefix: '2311', count: 40, year: 23, semesters: ['S1', 'S2', 'S3'], graduateBeforeS3: 0.3 },
  { key: 'K24', prefix: '2411', count: 40, year: 24, semesters: ['S1', 'S2', 'S3'] },
  { key: 'K25', prefix: '2511', count: 35, year: 25, semesters: ['S1', 'S2', 'S3'] },
  { key: 'K26', prefix: '2611', count: 27, year: 26, semesters: ['S3'] },
];
const TRAITS = [['GIOI', 0.24], ['KHA', 0.45], ['NUOC_RUT', 0.15], ['GIAM_DAN', 0.1], ['BO_HOC', 0.06]];
const weighted = (pairs) => {
  let r = random();
  for (const [value, weight] of pairs) {
    if ((r -= weight) <= 0) return value;
  }
  return pairs.at(-1)[0];
};

/** Tài khoản seed: thói quen học và các môn đã/đang học (cố định để demo nhất quán). */
const BASE_STUDENTS = {
  22692271: { trait: 'KHA', plan: { S1: ['IT3090', 'WEB204'], S2: ['DS1010', 'SE2020'], S3: ['AI4012', 'INT3306', 'NT1050'] } }, // Nguyễn Văn An
  22692272: { trait: null }, // Trần Thị Bình: chưa đăng nhập lần đầu, không có dữ liệu
  22692273: { trait: 'NUOC_RUT', plan: { S1: ['IT3090', 'NT1050'], S2: ['DS1010', 'WEB204'], S3: ['DS1010', 'INT3306', 'SE2020'] } },
  22692274: { trait: 'GIOI', plan: { S1: ['SE2020', 'IT3090'], S2: ['WEB204', 'INT3306'], S3: ['AI4012', 'DS1010', 'NT1050'] } },
  22692275: { trait: 'KHA', plan: { S1: ['DS1010', 'IT3090'], S2: ['AI4012', 'SE2020'], S3: ['INT3306', 'WEB204'] } },
  22692276: { trait: 'GIAM_DAN', plan: { S1: ['IT3090', 'SE2020'], S2: ['DS1010'], S3: ['AI4012', 'NT1050'] } },
  22692277: { trait: 'GIOI', plan: { S1: ['NT1050', 'IT3090'], S2: ['INT3306', 'DS1010'], S3: ['AI4012', 'SE2020', 'WEB204'] } },
  22692278: { trait: 'BO_HOC', plan: { S1: ['WEB204', 'SE2020'], S2: ['IT3090'], S3: ['WEB204', 'DS1010'] } },
};

// ---------------------------------------------------------------- kiểu hành vi (ngày theo nội dung gốc ~7 tuần)
const PERSONAS = {
  GIOI: { active: () => 0.7, minutes: [40, 110], complete: 0.8, accuracy: [0.82, 0.97], submitHours: [-96, -20], quizDelay: [0, 2], pastQuiz: 1, openQuiz: 0.9, pastWork: 1, openWork: 0.7, finalWork: 0.3, score: [8, 9.8], chat: 0.1, ai: 0.18, attend: 0.9 },
  KHA: { active: () => 0.48, minutes: [25, 75], complete: 0.65, accuracy: [0.66, 0.86], submitHours: [-48, -3], quizDelay: [1, 4], pastQuiz: 0.98, openQuiz: 0.55, pastWork: 0.98, openWork: 0.25, finalWork: 0.08, score: [6.5, 8.5], chat: 0.07, ai: 0.14, attend: 0.75 },
  NUOC_RUT: { active: (near) => (near ? 0.85 : 0.16), minutes: [20, 120], complete: 0.55, accuracy: [0.45, 0.72], submitHours: [-8, 30], quizLastDay: true, pastQuiz: 0.92, openQuiz: 0.1, pastWork: 0.92, openWork: 0, finalWork: 0, score: [5, 7.4], chat: 0.04, ai: 0.25, attend: 0.4 },
  GIAM_DAN: { active: (near, d) => (d < 14 ? 0.65 : d < 24 ? 0.28 : 0.04), stopDay: 27, minutes: [25, 70], complete: 0.55, accuracy: [0.42, 0.65], submitHours: [-30, 12], quizDelay: [2, 5], pastQuiz: 0.7, openQuiz: 0, pastWork: 0.75, openWork: 0, finalWork: 0, score: [4, 6.5], chat: 0.05, ai: 0.08, attend: 0.55 },
  BO_HOC: { active: (near, d) => (d < 8 ? 0.5 : 0), stopDay: 8, minutes: [10, 40], complete: 0.45, accuracy: [0.3, 0.5], submitHours: [0, 0], pastQuiz: 0, openQuiz: 0, pastWork: 0, openWork: 0, finalWork: 0, score: [0, 0], chat: 0.02, ai: 0.03, attend: 0.3 },
  MOI_VAO: { active: () => 0.65, minutes: [30, 80], complete: 0.6, accuracy: [0.6, 0.82], submitHours: [-24, -2], quizDelay: [0, 1], pastQuiz: 0, openQuiz: 0.3, pastWork: 0, openWork: 0, finalWork: 0, score: [6, 8], chat: 0.05, ai: 0.2, attend: 0.7, lateEnrollment: true },
};
const ORDER = ['BO_HOC', 'GIAM_DAN', 'NUOC_RUT', 'KHA', 'GIOI'];
/** Kỳ sau có thể khá lên / sa sút một bậc. */
const evolve = (trait) => {
  if (!chance(0.25)) return trait;
  const i = ORDER.indexOf(trait);
  return ORDER[clamp(i + (chance(0.55) ? 1 : -1), 0, ORDER.length - 1)];
};
/** Ở từng môn, thói quen có thể lệch một bậc (môn khó hơn / dễ hơn). */
const DRIFT = { GIOI: ['KHA'], KHA: ['GIOI', 'NUOC_RUT'], NUOC_RUT: ['KHA', 'GIAM_DAN'], GIAM_DAN: ['NUOC_RUT', 'BO_HOC'], BO_HOC: ['GIAM_DAN'], MOI_VAO: [] };

const SUBMISSION_TEXT = [
  'Em gửi bài làm đầy đủ các phần theo yêu cầu, có giải thích từng bước.',
  'Bài làm của nhóm, phần cuối em có bổ sung nhận xét và hướng cải tiến.',
  'Em đã hoàn thành các câu, riêng câu cuối em chưa chắc về cách trình bày.',
  'Nộp bài: file báo cáo và mã nguồn, kèm hướng dẫn chạy lại kết quả.',
  'Em nộp báo cáo PDF và link repository, phần demo em quay video kèm theo.',
  'Bài làm cá nhân, em có tham khảo tài liệu trong tab Tài liệu của lớp.',
];
const FEEDBACK = {
  high: ['Bài làm tốt, lập luận chặt chẽ, trình bày rõ ràng.', 'Rất tốt. Có phân tích thêm ngoài yêu cầu.', 'Đầy đủ và chính xác, tiếp tục phát huy.', 'Tốt, mã nguồn sạch và có kiểm thử.'],
  mid: ['Đạt yêu cầu, cần giải thích kỹ hơn ở phần cuối.', 'Khá. Một số bước còn thiếu lý do.', 'Đúng hướng nhưng trình bày chưa gọn.', 'Ổn, nên bổ sung trường hợp biên.'],
  low: ['Còn thiếu nhiều phần, em xem lại bài giảng và hỏi thêm nhé.', 'Chưa đạt yêu cầu ở các câu chính, cần làm lại phần phân tích.', 'Bài nộp sơ sài, em cần đầu tư thời gian hơn.'],
};
const FINAL_TITLES = {
  IT3090: 'Thiết kế và cài đặt cơ sở dữ liệu cho hệ thống quản lý thư viện',
  DS1010: 'Mini project phân tích một bộ dữ liệu thực tế',
  NT1050: 'Thiết kế hệ thống mạng cho doanh nghiệp nhỏ',
  SE2020: 'Phân tích, thiết kế và hiện thực ứng dụng đặt phòng họp',
  WEB204: 'Ứng dụng web full-stack quản lý khóa học',
  AI4012: 'Hệ thống cảnh báo sớm và AI Tutor cho một học phần',
  INT3306: 'Hệ thống đặt vé xem phim theo kiến trúc microservices',
};
const FINAL_PROJECT = (spec) => ({
  title: `Đồ án cuối kỳ: ${FINAL_TITLES[spec.code]}`,
  description: `Đồ án nhóm (3–4 sinh viên) tổng hợp kiến thức học phần "${spec.title}". Nộp báo cáo (tối đa 20 trang), mã nguồn hoặc sản phẩm và video demo 5 phút. Báo cáo ghi rõ phân công và mức đóng góp của từng thành viên (đối chiếu với bảng công việc Kanban của nhóm).`,
  weight: 30,
});
const STUDY_CHAT = [
  'Mọi người ơi tối nay ôn bài lúc mấy giờ?', 'Mình nghĩ 8h tối là hợp lý.', 'Ai làm xong phần của mình thì đánh dấu Done trên Kanban nha.',
  'Mình gửi file tổng hợp lý thuyết lên rồi đó.', 'Câu này mình chưa hiểu lắm, ai giải thích giúp với.', 'Mai nộp bài rồi, mọi người check lại lần cuối nhé.',
  'Mình hỏi AI Tutor thì nó trích đúng bài 3 luôn.', 'Ok mình nhận phần slide.', 'Cuối tuần họp online qua phòng họp nhóm nhé.', 'Cảm ơn mọi người, nhóm mình làm tốt lắm!',
];
const DM_LINES = {
  studentToTeacher: ['Em chào thầy/cô, em muốn hỏi về hạn nộp bài tập ạ.', 'Dạ em cảm ơn thầy/cô, em sẽ nộp bổ sung ạ.', 'Em xin phép nộp muộn một ngày vì em bị ốm ạ.', 'Thầy/cô cho em hỏi đồ án có được làm một mình không ạ?'],
  teacherToStudent: ['Chào em, mấy tuần nay thầy/cô thấy em ít vào học, em có gặp khó khăn gì không?', 'Em xem lại bài 3 và làm bài luyện tập trên hệ thống nhé.', 'Được em, nhớ ghi rõ lý do trong bài nộp.', 'Em có thể làm nhóm 2 người, báo lại thầy/cô danh sách nhé.'],
  peer: ['Ê bài tập 2 làm tới đâu rồi?', 'Mình xong câu 1, 2 rồi, câu 3 còn đang mắc.', 'Tối nay call ôn bài không?', 'Ok 9h nha.', 'Gửi mình xin file ghi chú buổi trước với.', 'Đây nè, mình up lên nhóm rồi.', 'Cảm ơn nha!', 'Mai thi nhớ mang laptop đó.'],
};

// ---------------------------------------------------------------- ghi theo lô
const buffers = {};
const queue = (table, row) => (buffers[table] ??= []).push(row);
async function flush(table) {
  const rows = buffers[table];
  if (!rows?.length) return;
  buffers[table] = [];
  for (let i = 0; i < rows.length; i += 2000) await prisma[table].createMany({ data: rows.slice(i, i + 2000) });
}
async function flushAll() {
  // Thứ tự theo khóa ngoại.
  for (const table of ['enrollments', 'lesson_Completions', 'quiz_Attempts', 'quiz_Attempt_Answers', 'assignment_Submissions', 'grades', 'activity_Logs', 'learning_Daily_Stats', 'attendance_Logs', 'aI_Usage_Logs', 'notifications']) {
    await flush(table);
  }
}

// ---------------------------------------------------------------- xóa
async function wipe() {
  if (!args.includes('--wipe')) throw new Error('Thêm --wipe: script này XÓA toàn bộ dữ liệu học tập trước khi tạo dữ liệu mới.');
  if (!LOCAL_HOSTS.has(DB_HOST) && process.env.CONFIRM_DB_HOST !== DB_HOST) {
    throw new Error(`DB nằm ở máy khác (${DB_HOST}). Đặt CONFIRM_DB_HOST=${DB_HOST} nếu chắc chắn muốn xóa và ghi lại DB này.`);
  }
  console.log(`Xóa dữ liệu học tập trên ${DB_HOST}...`);
  // Câu trả lời quiz chặn xóa câu hỏi (Restrict), lịch sử đáp án chặn xóa người dùng: xóa trước.
  for (const sql of ['DELETE FROM quiz_attempts', 'DELETE FROM answer_key_revisions', 'DELETE FROM shared_quiz_template_copies', 'DELETE FROM courses']) {
    await prisma.$executeRawUnsafe(sql);
  }
  const keepTables = new Set(['users', 'students', 'instructors', 'system_settings', 'push_tokens', 'shared_quiz_templates', 'shared_quiz_template_versions', 'shared_quiz_template_access', 'shared_quiz_template_reports', 'quiz_xml_snapshots', '_prisma_migrations']);
  const tables = (await prisma.$queryRaw`SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE'`)
    .map((r) => r.table_name)
    .filter((t) => !keepTables.has(t));
  // Xóa lần lượt; bảng còn bị tham chiếu thì để vòng sau.
  let pending = tables;
  for (let round = 0; pending.length && round < 8; round++) {
    const failed = [];
    for (const table of pending) {
      try {
        await prisma.$executeRawUnsafe(`DELETE FROM "${table}"`);
      } catch {
        failed.push(table);
      }
    }
    pending = failed;
  }
  if (pending.length) throw new Error(`Không xóa được: ${pending.join(', ')}`);
  // Kể cả tài khoản đã xóa mềm (email đã bị xóa về NULL).
  const removed = await prisma.users.deleteMany({ where: { OR: [{ email: null }, { email: { notIn: KEEP_EMAILS } }] } });
  // Mẫu đề dùng chung trỏ tới khóa / quiz đã xóa: bỏ liên kết (SetNull đã làm), giữ mẫu.
  console.log(`   Đã xóa ${tables.length} bảng dữ liệu và ${removed.count} tài khoản không thuộc danh sách giữ lại.`);
}

// ---------------------------------------------------------------- tài khoản
async function ensureInstructors() {
  const hash = await bcrypt.hash(INSTRUCTOR_PASSWORD, 10);
  const byEmail = {};
  const create = (info, extra = {}) =>
    prisma.users.create({
      data: {
        email: info.email, instructor_code: info.code, password_hash: hash, full_name: info.full_name, role: 'INSTRUCTOR', is_verified: true,
        instructor_status: 'APPROVED', department: info.department, academic_title: info.academic_title, specialization: info.specialization,
        bio: info.bio, avatar_url: info.avatar_url, first_login_completed: true, created_at: new Date(PLATFORM_LAUNCH), ...extra,
        instructor: { create: { instructor_code: info.code, department: info.department, academic_title: info.academic_title, specialization: info.specialization, bio: info.bio } },
      },
    });
  for (const info of [...SAMPLE_INSTRUCTORS, ...NEW_INSTRUCTORS]) byEmail[info.email] = (await prisma.users.findFirst({ where: { email: info.email } })) ?? (await create(info));
  for (const email of ['giangvien@lms.edu.vn', 'triettran@lms.edu.vn']) {
    byEmail[email] = await prisma.users.findFirst({ where: { email } });
    if (!byEmail[email]) throw new Error(`Thiếu tài khoản ${email}: chạy \`npm run db:seed\` trước.`);
  }
  if (!(await prisma.users.findFirst({ where: { email: PENDING_INSTRUCTOR.email } }))) {
    await create(PENDING_INSTRUCTOR, { instructor_status: 'PENDING', created_at: new Date(now - 2 * DAY - 5 * HOUR) });
  }
  return byEmail;
}

const usedNames = new Set();
function vietnameseName() {
  for (;;) {
    const sex = chance(0.52) ? 'M' : 'F';
    const name = `${pick(FAMILY)} ${pick(MIDDLE[sex])} ${pick(GIVEN[sex])}`;
    if (!usedNames.has(name)) {
      usedNames.add(name);
      return name;
    }
  }
}

async function createStudents() {
  const hash = await bcrypt.hash(STUDENT_PASSWORD, 10);
  const students = [];
  // Tài khoản seed giữ nguyên (cả mật khẩu), chỉ gán thói quen học và kế hoạch học.
  for (const [code, info] of Object.entries(BASE_STUDENTS)) {
    const user = await prisma.users.findFirst({ where: { student_code: code } });
    if (!user) continue;
    usedNames.add(user.full_name);
    const major = (await prisma.students.findFirst({ where: { user_id: user.id } }))?.major ?? 'Kỹ thuật Phần mềm';
    students.push({ user, code, intensity: 1, major: MAJORS[major] ? major : 'Kỹ thuật Phần mềm', cohort: 'K22', semesters: info.trait ? ['S1', 'S2', 'S3'] : [], trait: info.trait, plan: info.plan, base: true });
  }
  const rows = [];
  for (const cohort of COHORTS) {
    const classes = ['A', 'B', 'C'];
    for (let i = 1; i <= cohort.count; i++) {
      const code = `${cohort.prefix}${String(i).padStart(4, '0')}`;
      const major = pick(Object.keys(MAJORS));
      const semesters = cohort.graduateBeforeS3 && chance(cohort.graduateBeforeS3) ? cohort.semesters.filter((s) => s !== 'S3') : cohort.semesters;
      const enteredAt = cohort.key === 'K26' ? SEMESTERS[2].start - between(5, 12) * DAY : PLATFORM_LAUNCH + between(0, 6) * DAY;
      rows.push({ code, major, semesters, cohort: cohort.key, intensity: between(0.6, 1.2), trait: weighted(TRAITS), full_name: vietnameseName(), class_name: `DH${cohort.year}${pick(classes)}`, enteredAt });
    }
  }
  for (const row of rows) {
    const user = await prisma.users.create({
      data: {
        email: `${row.code}@sv.lms.edu.vn`, student_code: row.code, password_hash: hash, full_name: row.full_name, role: 'STUDENT', is_verified: true,
        must_change_password: false, first_login_completed: true, created_at: new Date(row.enteredAt), phone: chance(0.6) ? `09${int(10000000, 99999999)}` : null,
        student: { create: { student_code: row.code, major: row.major, class_name: row.class_name } },
      },
    });
    students.push({ ...row, user });
  }
  return students;
}

// ---------------------------------------------------------------- lớp học phần
async function createOffering(spec, semester, instructor, categories) {
  const startLocal = semester.start;
  const today = Math.round((todayLocal - startLocal) / DAY);
  const past = !semester.current;
  const course = await prisma.courses.create({
    data: {
      instructor_id: instructor.id, category_id: categories[CATEGORY_OF[spec.code]].id,
      title: past ? `${spec.title} (${semester.name})` : spec.title, course_code: spec.code, description: spec.description, thumbnail_url: spec.thumbnail,
      status: past ? 'ARCHIVED' : 'PUBLISHED', level: spec.level, start_date: instant(startLocal, 0), end_date: instant(startLocal + END_DAY * DAY, 23.99),
      created_at: instant(startLocal - 16 * DAY, 9), updated_at: instant(past ? startLocal + (END_DAY + 12) * DAY : startLocal - 3 * DAY, 10),
    },
  });
  const lessons = [];
  const topics = [];
  for (const [index, lesson] of spec.lessons.entries()) {
    lessons.push(await prisma.lessons.create({
      data: { course_id: course.id, title: lesson.title, summary: lesson.summary, content: lesson.html.trim(), order_index: index + 1, is_preview: index === 0, created_at: instant(startLocal + index * LESSON_EVERY - 2 * DAY, 10) },
    }));
    topics.push(await prisma.course_Question_Topics.create({ data: { course_id: course.id, name: lesson.title, code: `B${index + 1}`, order_index: index } }));
  }
  await prisma.lesson_Topics.createMany({ data: lessons.map((lesson, index) => ({ lesson_id: lesson.id, topic_id: topics[index].id })) });

  const quizzes = [];
  for (const quizSpec of spec.quizzes) {
    const openDay = Math.round(quizSpec.openDay * STRETCH);
    const dueDay = Math.round(quizSpec.dueDay * STRETCH);
    const dueAt = instant(startLocal + dueDay * DAY, 23.99);
    const lessonId = lessons[quizSpec.lessons.at(-1)].id;
    const quiz = await prisma.quizzes.create({
      data: {
        course_id: course.id, lesson_id: lessonId, title: quizSpec.title, time_limit: quizSpec.timeLimit, pass_percentage: 60, quiz_type: 'REGULAR',
        status: past ? 'CLOSED' : 'PUBLISHED', current_version: 1, total_points: quizSpec.questions.length, allow_retake: true, max_attempts: 2,
        result_visibility: 'FULL_REVIEW', start_date: instant(startLocal + openDay * DAY, 7), due_date: dueAt, created_at: instant(startLocal + openDay * DAY - 2 * DAY, 15),
        grades_released_at: dueAt,
      },
    });
    const questions = [];
    for (const [index, q] of quizSpec.questions.entries()) {
      const type = q.type ?? 'SINGLE_CHOICE';
      const options = type === 'SINGLE_CHOICE' ? normalizeOptions(q.options) : [];
      const answerKey = legacyAnswerKey(type, q.answer, options);
      questions.push(await prisma.questions.create({
        data: {
          quiz_id: quiz.id, content: q.content, type, options, interaction_config: {}, answer_key: answerKey, grading_config: {}, correct_answer: legacyCorrectAnswer(answerKey),
          explanation: q.explanation, points: 1, order_index: index, topic_id: topics[q.topic].id, difficulty: index % 3 === 2 ? 'HARD' : index % 3 === 1 ? 'MEDIUM' : 'EASY',
        },
      }));
    }
    const version = await prisma.quiz_Versions.create({
      data: {
        quiz_id: quiz.id, version: 1, created_by: instructor.id, change_reason: 'Công bố bài kiểm tra',
        snapshot: {
          schemaVersion: 1,
          settings: { title: quiz.title, time_limit: quiz.time_limit, pass_percentage: 60, quiz_type: 'REGULAR', shuffle_options: false, shuffle_questions: false, question_limit: null },
          questions: questions.map((question) => ({
            id: question.id, content: question.content, content_blocks: null, type: question.type, options: question.options, interaction_config: {}, answer_key: question.answer_key,
            grading_config: {}, correct_answer: question.correct_answer, explanation: question.explanation, points: 1, order_index: question.order_index,
          })),
        },
      },
    });
    const assessment = await prisma.assessments.create({ data: { course_id: course.id, quiz_id: quiz.id, title: quiz.title, type: 'REGULAR', max_score: 10, weight: 15, due_date: dueAt } });
    await prisma.calendar_Events.create({
      data: { course_id: course.id, created_by: instructor.id, title: `Hạn làm Quiz: ${quiz.title}`, description: `Bài kiểm tra trắc nghiệm (${quiz.time_limit} phút)`, event_type: 'QUIZ_DEADLINE', start_time: dueAt, end_time: dueAt, is_mandatory: true, metadata: { quiz_id: quiz.id, time_limit: quiz.time_limit, due_date: dueAt } },
    });
    quizzes.push({ ...quiz, questions, version, assessment, openDay, dueDay, dueAt, lessonId });
  }

  const assignments = [];
  for (const [index, a] of [...spec.assignments, { ...FINAL_PROJECT(spec), lessonIndex: spec.lessons.length - 1, dueDay: FINAL_DUE_DAY / STRETCH, final: true }].entries()) {
    const dueDay = Math.round(a.dueDay * STRETCH);
    const dueAt = instant(startLocal + dueDay * DAY, 23.99);
    const assignment = await prisma.assignments.create({
      data: { course_id: course.id, lesson_id: lessons[a.lessonIndex].id, title: a.title, description: a.description, max_score: 10, weight: a.weight, due_date: dueAt, created_at: instant(startLocal + Math.max(0, dueDay - (a.final ? 35 : 18)) * DAY, 9) },
    });
    const assessment = await prisma.assessments.create({ data: { course_id: course.id, assignment_id: assignment.id, title: assignment.title, type: 'ASSIGNMENT', max_score: 10, weight: a.weight, due_date: dueAt } });
    await prisma.calendar_Events.create({
      data: { course_id: course.id, created_by: instructor.id, title: `Hạn nộp: ${assignment.title}`, description: a.description.slice(0, 300), event_type: 'ASSIGNMENT_DEADLINE', start_time: dueAt, end_time: dueAt, is_mandatory: true, metadata: { assignment_id: assignment.id } },
    });
    assignments.push({ ...assignment, assessment, dueDay, dueAt, final: !!a.final, index });
  }

  // Buổi học trực tuyến hằng tuần (thứ Tư 19:00–21:00), 15 tuần.
  const sessions = [];
  for (let week = 0; week < 15; week++) {
    const day = week * 7 + 2;
    const event = await prisma.calendar_Events.create({
      data: {
        course_id: course.id, created_by: instructor.id, title: `Buổi ${week + 1}: ${spec.lessons[Math.min(Math.floor(week / 2), spec.lessons.length - 1)].title}`,
        description: week < 12 ? 'Giảng bài và giải đáp thắc mắc.' : 'Ôn tập, hướng dẫn đồ án cuối kỳ.', event_type: 'CLASS_SESSION',
        start_time: instant(startLocal + day * DAY, 19), end_time: instant(startLocal + day * DAY, 21), meeting_url: `https://meet.jit.si/LMS-${spec.code}-${semester.key}`, is_mandatory: week === 0 || week === 13,
      },
    });
    sessions.push({ id: event.id, day, start: event.start_time });
  }
  return { course, spec, semester, instructor, startLocal, today, lastDay: Math.min(today, END_DAY), past, lessons, quizzes, assignments, sessions, members: [] };
}

/** Workspace lớp học (giống provisionCourseWorkspace của lms-api) + nhóm chat đồng bộ. */
async function createClassWorkspace(ctx) {
  const { course, instructor, startLocal, members } = ctx;
  const workspace = await prisma.workspaces.create({
    data: {
      name: course.title, description: `Không gian cộng tác của khóa học "${course.title}"`, course_id: course.id, created_by: instructor.id, workspace_type: 'COURSE_GROUP',
      jitsi_room_code: `LMS_Course_${ctx.spec.code}_${ctx.semester.key}`, created_at: instant(startLocal - 14 * DAY, 9), is_archived: ctx.past,
      members: { create: [{ user_id: instructor.id, role: 'OWNER', contribution_points: 10 }, ...members.map((m, i) => ({ user_id: m.user.id, role: i === 0 ? 'DEPUTY' : 'MEMBER', contribution_points: m.persona === 'GIOI' ? int(6, 14) : m.persona === 'KHA' ? int(2, 8) : int(0, 3) }))] },
      channels: { create: { name: 'chung', description: 'Kênh thảo luận chung của lớp học', type: 'TEXT', is_default: true } },
      canvas: { create: { title: `Bảng trắng - ${course.title}`, canvas_data: { objects: [], version: '1.0' }, last_modified_by: instructor.id } },
      notes: { create: { author_id: instructor.id, title: 'Ghi chú lớp học', content: `<h2>Chào mừng đến với lớp học "${course.title}"!</h2><p>Kênh này dùng để trao đổi bài tập, chia việc nhóm và hỏi đáp. Lịch học trực tuyến: tối thứ Tư 19:00–21:00.</p>` } },
    },
    include: { channels: true },
  });
  const conversation = await prisma.direct_Conversations.create({
    data: { type: 'GROUP', title: course.title, created_by: instructor.id, workspace_id: workspace.id, created_at: workspace.created_at, members: { create: [{ user_id: instructor.id, role: 'OWNER' }, ...members.map((m) => ({ user_id: m.user.id, role: 'MEMBER', last_read_at: ctx.past ? instant(startLocal + END_DAY * DAY, 20) : new Date(now - between(0, 6) * DAY) }))] } },
  });
  return { workspace, channel: workspace.channels[0], conversation, messages: [] };
}

// ---------------------------------------------------------------- mô phỏng một sinh viên trong một lớp
function sessionAttendance(ctx, student, persona, enrollDay, stopDay, active) {
  for (const session of ctx.sessions) {
    if (session.day < enrollDay || session.day > ctx.lastDay || session.day > stopDay || session.start.getTime() > now) continue;
    if (!chance(clamp(persona.attend * (active(session.day) > 0.05 ? 1 : 0.2), 0, 0.97))) continue;
    const joined = new Date(session.start.getTime() + between(-5, 18) * 60_000);
    const minutes = Math.round(persona === PERSONAS.NUOC_RUT ? between(25, 90) : between(55, 120));
    queue('attendance_Logs', { id: randomUUID(), event_id: session.id, user_id: student.user.id, joined_at: joined, left_at: new Date(joined.getTime() + minutes * 60_000), duration_minutes: minutes });
  }
}

function simulate(ctx, student, personaKey) {
  const persona = PERSONAS[personaKey];
  const { course, startLocal, lastDay, lessons, quizzes, assignments, instructor, collab, past } = ctx;
  const user = student.user;
  const enrollDay = persona.lateEnrollment ? ctx.today - int(3, 6) : -Math.round(between(2, 12));
  const enrolledAt = instant(startLocal + enrollDay * DAY, between(8, 22));
  const stopDay = persona.stopDay ? Math.round(persona.stopDay * STRETCH + between(-3, 6)) : Infinity;
  // Cường độ học riêng của từng sinh viên: cùng kiểu "khá" nhưng người học 3 buổi, người học 6 buổi một tuần.
  const intensity = student.intensity ?? 1;
  const active = (d, near = false) => clamp(persona.active(near, d / STRETCH) * intensity, 0, 0.95);

  const logs = [];
  const stats = new Map();
  const statFor = (date) => {
    const key = dateKey(localDayOf(date));
    if (!stats.has(key)) stats.set(key, { date: new Date(key), events: 0, active_minutes: 0, video_seconds: 0, lesson_views: 0, lessons_completed: 0, materials_opened: 0, quiz_starts: 0, quiz_submits: 0, assignment_submits: 0, collab_actions: 0, ai_questions: 0 });
    return stats.get(key);
  };
  const COUNTERS = {
    LESSON_VIEW: ['events', 'lesson_views'], LESSON_COMPLETE: ['events', 'lessons_completed'], QUIZ_START: ['events', 'quiz_starts'], QUIZ_SUBMIT: ['events', 'quiz_submits'],
    ASSIGNMENT_SUBMIT: ['events', 'assignment_submits'], COURSE_VIEW: ['events'], MESSAGE_SENT: ['events', 'collab_actions'], TASK_COMPLETED: ['events', 'collab_actions'],
    AI_TUTOR_ASK: ['events', 'ai_questions'],
  };
  const log = (eventType, entityType, entityId, at, metadata = {}) => {
    if (at.getTime() > now) return false;
    logs.push({ id: randomUUID(), event_id: randomUUID(), user_id: user.id, course_id: course.id, actor_role: 'STUDENT', source: SOURCE, event_type: eventType, entity_type: entityType, entity_id: entityId, metadata, created_at: at });
    for (const counter of COUNTERS[eventType] ?? []) statFor(at)[counter] += 1;
    return true;
  };

  const deadlines = [...quizzes.map((q) => q.dueDay), ...assignments.map((a) => a.dueDay)];
  const completed = new Map();
  // Có bài sinh viên chỉ xem lướt, không bao giờ đánh dấu hoàn thành (tiến độ mỗi người một khác).
  const willComplete = lessons.map(() => chance(clamp(persona.complete + 0.2 * intensity, 0.3, 0.97)));
  const accuracy = between(...persona.accuracy);
  const aiQuestions = [];

  // 1. Học bài theo ngày
  for (let d = Math.max(0, enrollDay); d <= lastDay && d <= stopDay; d++) {
    // Sát hạn (3 ngày; đồ án cuối kỳ: 10 ngày) thì học nhiều hơn, nhất là kiểu nước rút.
    const near = deadlines.some((due) => due - d >= 0 && due - d <= 3) || (FINAL_DUE_DAY - d >= 0 && FINAL_DUE_DAY - d <= 10);
    if (!chance(active(d, near))) continue;
    const at = instant(startLocal + d * DAY, studyHour());
    if (at.getTime() > now) continue;
    const minutes = Math.round(between(...persona.minutes) * (0.7 + 0.3 * intensity));
    statFor(at).active_minutes += minutes;
    log('COURSE_VIEW', 'COURSE', course.id, at);
    const released = lessons.map((_, i) => i).filter((i) => i * LESSON_EVERY <= d);
    const target = released.find((i) => !completed.has(i)) ?? (completed.size ? pick([...completed.keys()]) : null);
    if (target === null || target === undefined) continue;
    log('LESSON_VIEW', 'LESSON', lessons[target].id, new Date(at.getTime() + 60_000));
    if (!completed.has(target) && willComplete[target] && chance(persona.complete)) {
      const doneAt = new Date(at.getTime() + minutes * 60_000 * 0.8);
      if (log('LESSON_COMPLETE', 'LESSON', lessons[target].id, doneAt)) completed.set(target, doneAt);
    }
    if (chance(persona.ai) && !ctx.semester.key.startsWith('S1')) {
      const askedAt = new Date(at.getTime() + minutes * 20_000);
      if (log('AI_TUTOR_ASK', 'AI', course.id, askedAt, { lesson_id: lessons[target].id })) aiQuestions.push({ at: askedAt, lesson: target });
    }
    if (chance(persona.chat)) {
      const sentAt = new Date(at.getTime() + minutes * 30_000);
      if (log('MESSAGE_SENT', 'WORKSPACE', collab.workspace.id, sentAt)) collab.messages.push({ user_id: user.id, at: sentAt });
    }
  }

  // 2. Quiz
  const attempts = [];
  const grades = [];
  for (const quiz of quizzes) {
    if (quiz.openDay > ctx.today) continue;
    const isOpen = !past && quiz.dueDay >= ctx.today;
    const firstDay = Math.max(quiz.openDay, enrollDay);
    const lastQuizDay = Math.min(isOpen ? ctx.today : quiz.dueDay, stopDay);
    if (lastQuizDay < firstDay || !chance(isOpen ? persona.openQuiz : persona.pastQuiz)) continue;
    let day = persona.quizLastDay ? lastQuizDay : Math.min(lastQuizDay, firstDay + Math.round(between(...(persona.quizDelay ?? [0, 3]))));
    let skill = personaKey === 'GIAM_DAN' && quiz.openDay > 30 ? accuracy - 0.12 : accuracy;
    let best = 0;
    for (let attemptNo = 1; attemptNo <= 2; attemptNo++) {
      const startedAt = instant(startLocal + day * DAY, persona.quizLastDay ? between(20, 23.3) : studyHour());
      if (startedAt.getTime() > now) break;
      const submittedAt = new Date(startedAt.getTime() + between(0.4, 0.9) * quiz.time_limit * 60_000);
      const attemptId = randomUUID();
      let correct = 0;
      for (const question of quiz.questions) {
        const right = chance(clamp(skill, 0.05, 0.98));
        let payload;
        if (question.type === 'TRUE_FALSE') {
          const expected = question.answer_key.value;
          payload = { value: right ? expected : expected === 'true' ? 'false' : 'true' };
        } else {
          const expected = question.answer_key.optionId;
          payload = { optionId: right ? expected : pick(question.options.map((o) => o.id).filter((id) => id !== expected)) };
        }
        if (right) correct++;
        queue('quiz_Attempt_Answers', { attempt_id: attemptId, question_id: question.id, answer_payload: payload, auto_score: right ? 1 : 0, final_score: right ? 1 : 0, is_correct: right, graded_at: submittedAt, created_at: startedAt });
      }
      const score = Math.round((correct / quiz.questions.length) * 100) / 10;
      const passed = score >= 6;
      attempts.push({
        id: attemptId, user_id: user.id, quiz_id: quiz.id, quiz_version_id: quiz.version.id, selected_question_ids: quiz.questions.map((q) => q.id), score, total_correct: correct,
        is_passed: passed, earned_points: correct, total_points: quiz.questions.length, provisional_score: score, status: 'COMPLETED', started_at: startedAt, submitted_at: submittedAt, finished_at: submittedAt,
        tab_switch_count: personaKey === 'NUOC_RUT' && chance(0.3) ? int(1, 3) : 0,
      });
      log('QUIZ_START', 'QUIZ', quiz.id, startedAt, { attempt_id: attemptId });
      log('QUIZ_SUBMIT', 'QUIZ', quiz.id, submittedAt, { attempt_id: attemptId });
      logs.push({ id: randomUUID(), event_id: randomUUID(), user_id: user.id, course_id: course.id, actor_role: 'STUDENT', source: SOURCE, event_type: 'QUIZ_GRADED', entity_type: 'QUIZ', entity_id: quiz.id, metadata: { attempt_id: attemptId, score, is_passed: passed }, created_at: new Date(submittedAt.getTime() + 2000) });
      best = Math.max(best, score);
      if (passed && quiz.lessonId) {
        const lessonIndex = lessons.findIndex((l) => l.id === quiz.lessonId);
        if (!completed.has(lessonIndex)) completed.set(lessonIndex, submittedAt);
      }
      if (passed || !['KHA', 'NUOC_RUT', 'GIOI'].includes(personaKey) || day + 1 > lastQuizDay) break;
      day += 1;
      skill += 0.15;
    }
    const mine = attempts.filter((a) => a.quiz_id === quiz.id);
    if (mine.length) grades.push({ assessment_id: quiz.assessment.id, user_id: user.id, score: best, feedback: `Chấm tự động: ${best}/10.`, graded_at: mine.at(-1).submitted_at });
  }

  // 3. Bài tập (đồ án cuối kỳ chấm sau hạn 1 tuần)
  const submissions = [];
  for (const assignment of assignments) {
    const isOpen = assignment.dueAt.getTime() > now;
    const p = assignment.final ? (isOpen ? persona.finalWork : persona.pastWork * (personaKey === 'GIAM_DAN' ? 0.5 : 1)) : isOpen ? persona.openWork : persona.pastWork;
    if (enrollDay > assignment.dueDay || !chance(p)) continue;
    let submittedAt = new Date(assignment.dueAt.getTime() + between(...persona.submitHours) * HOUR);
    if (localDayOf(submittedAt) > startLocal + stopDay * DAY) continue;
    if (submittedAt.getTime() > now) {
      if (isOpen) continue;
      submittedAt = new Date(now - between(2, 30) * HOUR);
    }
    const late = submittedAt.getTime() > assignment.dueAt.getTime();
    const gradedAt = new Date(assignment.dueAt.getTime() + (assignment.final ? 7 : 3) * DAY + 10 * HOUR);
    const graded = !isOpen && gradedAt.getTime() <= now;
    const score = graded ? clamp(round1(between(...persona.score) + (assignment.final ? between(-0.5, 0.8) : 0) - (late ? 0.5 : 0)), 0, 10) : null;
    const feedback = graded ? pick(score >= 8 ? FEEDBACK.high : score >= 6 ? FEEDBACK.mid : FEEDBACK.low) : null;
    const edits = !late && chance(0.15) ? 1 : 0;
    submissions.push({
      assignment_id: assignment.id, user_id: user.id, content: pick(SUBMISSION_TEXT), status: graded ? 'GRADED' : late ? 'LATE' : 'SUBMITTED', score, feedback,
      submitted_at: submittedAt, first_submitted_at: edits ? new Date(submittedAt.getTime() - between(3, 30) * HOUR) : submittedAt, last_edited_at: edits ? submittedAt : null, edit_count: edits,
      graded_at: graded ? gradedAt : null, graded_by: graded ? instructor.id : null,
    });
    log('ASSIGNMENT_SUBMIT', 'ASSIGNMENT', assignment.id, submittedAt, { is_late: late });
    if (graded) {
      grades.push({ assessment_id: assignment.assessment.id, user_id: user.id, score, feedback, graded_at: gradedAt, graded_by: instructor.id });
      logs.push({ id: randomUUID(), event_id: randomUUID(), user_id: user.id, course_id: course.id, actor_role: 'STUDENT', source: SOURCE, event_type: 'ASSIGNMENT_GRADED', entity_type: 'ASSIGNMENT', entity_id: assignment.id, metadata: { score, max_score: 10, graded_by: instructor.id }, created_at: gradedAt });
    }
  }

  sessionAttendance(ctx, student, persona, enrollDay, stopDay, active);

  // 4. Ghi danh & tiến độ
  const lastActivity = logs.reduce((latest, item) => (item.created_at > latest ? item.created_at : latest), enrolledAt);
  const total = lessons.length + assignments.length + quizzes.length;
  const done = completed.size + submissions.length + new Set(attempts.map((a) => a.quiz_id)).size;
  const progress = Math.min(100, Math.round((done / total) * 100));
  let status = 'ACTIVE';
  let completedAt = null;
  if (past) {
    if (personaKey === 'BO_HOC' && chance(0.75)) status = 'DROPPED';
    else if (progress >= 70) {
      status = 'COMPLETED';
      completedAt = instant(startLocal + (END_DAY + int(3, 10)) * DAY, between(9, 17));
    }
  }
  queue('enrollments', {
    id: randomUUID(), user_id: user.id, course_id: course.id, enrollment_source: student.base || chance(0.3) ? 'INSTRUCTOR' : 'SELF', enrolled_by: null,
    enrolled_at: enrolledAt, last_accessed_at: lastActivity, progress_percentage: progress, status, completed_at: completedAt,
  });
  for (const [index, at] of completed) queue('lesson_Completions', { user_id: user.id, lesson_id: lessons[index].id, completed_at: at });
  for (const row of attempts) queue('quiz_Attempts', row);
  for (const row of submissions) queue('assignment_Submissions', row);
  for (const row of grades) queue('grades', row);
  for (const row of logs) queue('activity_Logs', row);
  for (const row of stats.values()) queue('learning_Daily_Stats', { ...row, user_id: user.id, course_id: course.id });
  for (const q of aiQuestions) {
    const failed = chance(0.04);
    queue('aI_Usage_Logs', {
      user_id: user.id, course_id: course.id, feature: 'TUTOR', provider: 'gemini', model: 'gemini-2.5-flash', status: failed ? 'ERROR' : chance(0.08) ? 'NO_SOURCE' : 'OK',
      prompt_tokens: int(900, 2600), completion_tokens: failed ? 0 : int(180, 650), latency_ms: int(1400, 6200), error: failed ? 'Upstream timeout' : null, created_at: q.at,
    });
  }
  const gradeAvg = grades.length ? grades.reduce((s, g) => s + g.score, 0) / grades.length : null;
  return { personaKey, progress, status, lastActivity, submissions, grades, attempts, aiQuestions, gradeAvg, enrolledAt, statsDays: stats.size };
}

// ---------------------------------------------------------------- cộng tác
async function finishClassCollaboration(ctx) {
  const { course, startLocal, instructor, spec, collab, members, lastDay } = ctx;
  const active = members.filter((m) => !['BO_HOC', 'MOI_VAO'].includes(m.persona));
  const statuses = ctx.past ? ['DONE', 'DONE', 'DONE', 'DONE', 'DONE', 'DONE'] : ['DONE', 'DONE', 'DONE', 'REVIEW', 'IN_PROGRESS', 'TODO'];
  const statsPlus = new Map();
  for (const [index, title] of spec.tasks.entries()) {
    const assignee = active.length ? active[(index * 3) % active.length] : null;
    const status = statuses[index] ?? 'TODO';
    const completedAt = status === 'DONE' ? instant(startLocal + Math.min(lastDay - 1, 16 + index * 15) * DAY, between(19, 22)) : null;
    await prisma.workspace_Tasks.create({
      data: {
        workspace_id: collab.workspace.id, title, status, priority: index < 2 ? 'HIGH' : index < 4 ? 'MEDIUM' : 'LOW', assignee_id: assignee?.user.id ?? null, created_by: instructor.id,
        order_index: index, completed_at: completedAt, due_date: instant(startLocal + (20 + index * 15) * DAY, 23.99), created_at: instant(startLocal + 3 * DAY, 10),
      },
    });
    if (completedAt && assignee && completedAt.getTime() <= now) {
      queue('activity_Logs', { id: randomUUID(), event_id: randomUUID(), user_id: assignee.user.id, course_id: course.id, actor_role: 'STUDENT', source: SOURCE, event_type: 'TASK_COMPLETED', entity_type: 'WORKSPACE', entity_id: collab.workspace.id, metadata: { task_title: title }, created_at: completedAt });
      const key = `${assignee.user.id}|${dateKey(localDayOf(completedAt))}`;
      statsPlus.set(key, (statsPlus.get(key) ?? 0) + 1);
    }
  }
  // Cộng vào thống kê ngày đã xếp hàng (chưa ghi) thay vì upsert từng dòng.
  for (const [key, count] of statsPlus) {
    const [userId, date] = key.split('|');
    const row = buffers.learning_Daily_Stats?.find((r) => r.user_id === userId && r.course_id === course.id && r.date.toISOString().slice(0, 10) === date);
    if (row) {
      row.events += count;
      row.collab_actions += count;
    } else queue('learning_Daily_Stats', { user_id: userId, course_id: course.id, date: new Date(date), events: count, active_minutes: 0, video_seconds: 0, lesson_views: 0, lessons_completed: 0, materials_opened: 0, quiz_starts: 0, quiz_submits: 0, assignment_submits: 0, collab_actions: count, ai_questions: 0 });
  }

  const first = ctx.assignments[0];
  const lines = [
    { user_id: instructor.id, at: instant(startLocal, 8), message: `Chào cả lớp! Đây là kênh chung của học phần "${spec.title}" (${ctx.semester.name}). Các em trao đổi bài và chia việc nhóm ở đây nhé.` },
    ...collab.messages.slice(0, 60).map((m, i) => ({ ...m, message: spec.chat[i % spec.chat.length] })),
    { user_id: instructor.id, at: instant(startLocal + first.dueDay * DAY - 2 * DAY, 9), message: `Nhắc các em: hạn nộp "${first.title}" là 23:59 ngày kia.` },
    { user_id: instructor.id, at: instant(startLocal + (FINAL_DUE_DAY - 21) * DAY, 10), message: 'Thầy/cô đã đăng đề đồ án cuối kỳ, các nhóm chốt thành viên trên bảng Kanban trước cuối tuần nhé.' },
  ].filter((m) => m.at.getTime() <= now).sort((a, b) => a.at - b.at);
  const data = lines.map((line) => ({ id: randomUUID(), workspace_id: collab.workspace.id, channel_id: collab.channel.id, conversation_id: collab.conversation.id, user_id: line.user_id, message: line.message, sent_at: line.at }));
  if (data.length) {
    await prisma.chat_Messages.createMany({ data });
    const last = data.at(-1);
    await prisma.direct_Conversations.update({ where: { id: collab.conversation.id }, data: { last_message_id: last.id, last_activity_at: last.sent_at } });
  }
  if (!ctx.past && ctx.spec.code === 'INT3306') {
    const poll = await prisma.polls.create({
      data: {
        workspace_id: collab.workspace.id, conversation_id: collab.conversation.id, created_by: instructor.id, question: 'Cả lớp muốn buổi ôn tập cuối kỳ vào thời gian nào?', is_multiple_choice: false,
        created_at: new Date(now - 4 * DAY), options: { create: [{ option_text: 'Tối thứ Tư (giờ học thường lệ)' }, { option_text: 'Sáng thứ Bảy' }, { option_text: 'Tối Chủ nhật' }] },
      },
      include: { options: true },
    });
    const voters = shuffle(active).slice(0, Math.min(active.length, 14));
    await prisma.poll_Votes.createMany({ data: voters.map((m, i) => ({ option_id: poll.options[i % 5 < 3 ? 0 : i % 5 === 3 ? 1 : 2].id, user_id: m.user.id })) });
  }
}

/** Nhóm học do sinh viên tự lập, tin nhắn riêng SV–SV và GV–SV ở kỳ hiện tại. */
async function createSocial(currentOfferings) {
  let groups = 0;
  for (const ctx of currentOfferings.slice(0, 5)) {
    const pool = shuffle(ctx.members.filter((m) => ['GIOI', 'KHA', 'NUOC_RUT'].includes(m.persona)));
    const team = pool.slice(0, int(4, 5));
    if (team.length < 3) continue;
    const owner = team[0];
    const ws = await prisma.workspaces.create({
      data: {
        name: `Nhóm ôn tập ${ctx.spec.code} - ${owner.user.full_name.split(' ').at(-1)}`, description: `Nhóm tự học của lớp ${ctx.spec.title}`, created_by: owner.user.id, workspace_type: 'STUDY_POD',
        course_id: ctx.course.id, jitsi_room_code: `LMS_Pod_${ctx.spec.code}_${groups}`, created_at: new Date(now - int(25, 60) * DAY),
        members: { create: team.map((m, i) => ({ user_id: m.user.id, role: i === 0 ? 'OWNER' : 'MEMBER', contribution_points: int(1, 9) })) },
        channels: { create: { name: 'chung', type: 'TEXT', is_default: true } },
      },
      include: { channels: true },
    });
    const conv = await prisma.direct_Conversations.create({ data: { type: 'GROUP', title: ws.name, created_by: owner.user.id, workspace_id: ws.id, created_at: ws.created_at, members: { create: team.map((m, i) => ({ user_id: m.user.id, role: i === 0 ? 'OWNER' : 'MEMBER' })) } } });
    const messages = STUDY_CHAT.map((line, i) => ({ id: randomUUID(), workspace_id: ws.id, channel_id: ws.channels[0].id, conversation_id: conv.id, user_id: team[i % team.length].user.id, message: line, sent_at: new Date(now - (STUDY_CHAT.length - i) * between(1.5, 3) * DAY) }));
    await prisma.chat_Messages.createMany({ data: messages });
    await prisma.direct_Conversations.update({ where: { id: conv.id }, data: { last_message_id: messages.at(-1).id, last_activity_at: messages.at(-1).sent_at } });
    await prisma.workspace_Tasks.createMany({
      data: ['Tổng hợp lý thuyết bài 1–3', 'Giải đề kiểm tra năm trước', 'Làm slide thuyết trình', 'Rà soát báo cáo đồ án'].map((title, i) => ({
        workspace_id: ws.id, title, status: ['DONE', 'DONE', 'IN_PROGRESS', 'TODO'][i], priority: i < 2 ? 'MEDIUM' : 'HIGH', assignee_id: team[i % team.length].user.id, created_by: owner.user.id, order_index: i,
        completed_at: i < 2 ? new Date(now - (10 - i * 4) * DAY) : null, due_date: new Date(now + (i + 1) * 3 * DAY),
      })),
    });
    groups++;
  }

  const dm = async (a, b, lines, startDaysAgo) => {
    const conv = await prisma.direct_Conversations.create({ data: { type: 'DIRECT', created_by: a.id, created_at: new Date(now - startDaysAgo * DAY), members: { create: [{ user_id: a.id }, { user_id: b.id }] } } });
    const data = lines.map(([fromA, text], i) => ({ id: randomUUID(), conversation_id: conv.id, user_id: fromA ? a.id : b.id, message: text, sent_at: new Date(now - startDaysAgo * DAY + i * between(0.05, 0.6) * DAY) }));
    await prisma.chat_Messages.createMany({ data });
    await prisma.direct_Conversations.update({ where: { id: conv.id }, data: { last_message_id: data.at(-1).id, last_activity_at: data.at(-1).sent_at } });
  };
  // GV hỏi thăm sinh viên đang có nguy cơ.
  let dms = 0;
  for (const ctx of currentOfferings) {
    for (const m of ctx.members.filter((x) => ['GIAM_DAN', 'BO_HOC'].includes(x.persona)).slice(0, 2)) {
      const replied = m.persona === 'GIAM_DAN';
      await dm(ctx.instructor, m.user, [[true, DM_LINES.teacherToStudent[0]], ...(replied ? [[false, 'Dạ em xin lỗi thầy/cô, dạo này em bận đi làm thêm ạ.'], [true, DM_LINES.teacherToStudent[1]], [false, 'Dạ em cảm ơn thầy/cô ạ.']] : [])], int(6, 20));
      dms++;
    }
    for (const m of shuffle(ctx.members.filter((x) => x.persona === 'KHA')).slice(0, 1)) {
      await dm(m.user, ctx.instructor, [[true, DM_LINES.studentToTeacher[3]], [false, DM_LINES.teacherToStudent[3]], [true, 'Dạ vâng ạ, em cảm ơn.']], int(10, 40));
      dms++;
    }
    const peers = shuffle(ctx.members.filter((x) => x.persona !== 'BO_HOC'));
    for (let i = 0; i + 1 < Math.min(peers.length, 8); i += 2) {
      await dm(peers[i].user, peers[i + 1].user, DM_LINES.peer.slice(0, int(3, 8)).map((t, j) => [j % 2 === 0, t]), int(1, 30));
      dms++;
    }
  }
  console.log(`   ${groups} nhóm học tự lập, ${dms} cuộc trò chuyện riêng.`);
}

/** Hội thoại AI Tutor (câu hỏi theo bài đang học, trả lời có trích nguồn). */
function tutorConversations(ctx, member, result) {
  if (!result.aiQuestions.length) return [];
  const convId = randomUUID();
  const first = result.aiQuestions[0];
  const lesson = ctx.lessons[first.lesson];
  const conv = { id: convId, user_id: member.user.id, course_id: ctx.course.id, lesson_id: lesson.id, title: `Hỏi về: ${lesson.title}`, created_at: first.at, updated_at: result.aiQuestions.at(-1).at };
  const messages = [];
  for (const q of result.aiQuestions.slice(0, 6)) {
    const l = ctx.lessons[q.lesson];
    const spec = ctx.spec.lessons[q.lesson];
    const question = pick([`Giải thích giúp em phần "${l.title}" với ạ?`, `Bài "${l.title}" có ý chính nào cần nhớ cho bài kiểm tra?`, `Em chưa hiểu ${spec.summary.split(',')[0].toLowerCase()}, cho em ví dụ được không?`]);
    messages.push({ id: randomUUID(), conversation_id: convId, sender: 'USER', message: question, status: 'COMPLETED', created_at: q.at });
    messages.push({
      id: randomUUID(), conversation_id: convId, sender: 'AI_ASSISTANT', status: 'COMPLETED', mode: 'ANSWER', model: 'gemini-2.5-flash', latency_ms: int(1500, 5200),
      message: `Theo bài "${l.title}": ${spec.summary} Em xem lại phần ví dụ trong bài [1] và thử tự làm lại trước khi xem đáp án nhé.`,
      retrieved_sources: [{ n: 1, source_type: 'LESSON', material_id: null, lesson_id: l.id, lesson_title: l.title, title: l.title, file_url: null, page: null, snippet: spec.summary, similarity: Math.round(between(0.62, 0.91) * 1000) / 1000, cited: true }],
      feedback: chance(0.25) ? (chance(0.85) ? 1 : -1) : null, created_at: new Date(q.at.getTime() + int(2, 7) * 1000),
    });
  }
  return [conv, messages];
}

// ---------------------------------------------------------------- nguy cơ: lịch sử dự đoán & can thiệp (kỳ hiện tại)
const RISK_BASE = { GIOI: 0.07, KHA: 0.18, NUOC_RUT: 0.42, GIAM_DAN: 0.3, BO_HOC: 0.85, MOI_VAO: 0.2 };
const levelOf = (p) => (p >= 0.6 ? 'HIGH' : p >= 0.35 ? 'MEDIUM' : 'LOW');
function riskHistory(ctx, member, result) {
  const rows = [];
  for (let day = 28; day <= ctx.today - 3; day += 7) {
    const at = instant(ctx.startLocal + day * DAY, 2.2);
    if (at.getTime() < result.enrolledAt.getTime() + 14 * DAY) continue;
    let p = RISK_BASE[member.persona] ?? 0.2;
    if (member.persona === 'GIAM_DAN') p = clamp(0.2 + (day - 28) * 0.009, 0.2, 0.82);
    if (member.persona === 'NUOC_RUT') p += Math.sin(day / 9) * 0.1;
    p = clamp(p + between(-0.06, 0.06), 0.02, 0.97);
    const performance = clamp(p * 0.8 + between(-0.1, 0.1), 0.02, 0.95);
    const level = levelOf(p);
    const factors = level === 'LOW' ? [] : [
      member.persona === 'GIAM_DAN' ? { code: 'DECLINING', feature: 'activity_trend', text: `Hoạt động 2 tuần gần đây giảm ${int(55, 90)}%`, severity: 0.7 } : null,
      ['BO_HOC', 'GIAM_DAN'].includes(member.persona) ? { code: 'INACTIVE', feature: 'days_since_last_activity', text: `${int(8, 21)} ngày chưa vào học`, severity: 0.8 } : null,
      member.persona === 'NUOC_RUT' ? { code: 'LATE_WORK', feature: 'on_time_rate', text: 'Thường nộp bài sát hạn hoặc trễ hạn', severity: 0.5 } : null,
      { code: 'LOW_SCORE', feature: 'avg_score', text: `Điểm TB ${(result.gradeAvg ?? between(4, 6)).toFixed(1).replace('.', ',')}/10, thấp hơn ${int(60, 95)}% lớp`, severity: 0.55 },
    ].filter(Boolean).slice(0, 3);
    rows.push({
      id: randomUUID(), user_id: member.user.id, course_id: ctx.course.id, dropout_risk_score: Math.round(p * 1000) / 1000, performance_risk_score: Math.round(performance * 1000) / 1000,
      predicted_performance: Math.round((1 - performance) * 1000) / 1000, engagement_score: round1(clamp((1 - p) * 90 + between(-8, 8), 2, 98)), risk_level: level, model_version: 'oulad-v1',
      cutoff_day: day < 56 ? 28 : day < 84 ? 56 : 84, features: {}, top_factors: factors, computed_at: at,
    });
  }
  return rows;
}

// ---------------------------------------------------------------- thông báo
function notificationsFor(ctx, member, result) {
  const user = member.user.id;
  const absent = ['BO_HOC', 'GIAM_DAN'].includes(member.persona);
  const read = (at) => {
    const age = (now - at.getTime()) / DAY;
    if (ctx.past) return true;
    if (absent) return age > 40 ? chance(0.5) : chance(0.2);
    return age > 14 ? !chance(0.04) : age > 5 ? chance(0.7) : chance(0.35);
  };
  const link = `/courses/${ctx.course.id}`;
  const out = [];
  const add = (row) => out.push({ id: randomUUID(), user_id: user, ...row, is_read: row.is_read ?? read(row.created_at) });
  if (!ctx.past) add({ title: 'Ghi danh khóa học thành công', message: `Bạn đã được ghi danh vào khóa học "${ctx.course.title}".`, type: 'COURSE_ENROLLMENT', link_url: link, created_at: result.enrolledAt });
  for (const s of result.submissions.filter((x) => x.graded_at && x.graded_at.getTime() <= now)) {
    if (ctx.past && !chance(0.3)) continue;
    const a = ctx.assignments.find((x) => x.id === s.assignment_id);
    add({ title: 'Bài tập đã được chấm điểm', message: `Bài tập "${a.title}" (${ctx.course.title}) đã có điểm: ${String(s.score).replace('.', ',')}/10.${s.feedback ? ` Lời phê: "${s.feedback}"` : ''}`, type: 'ASSIGNMENT_GRADED', link_url: `${link}?tab=grades`, created_at: s.graded_at });
  }
  if (!ctx.past) {
    // Nhắc hạn 12 giờ trước các hạn đã qua mà lúc đó sinh viên chưa nộp (job nhắc hạn của lms-api).
    for (const a of ctx.assignments) {
      const remindAt = new Date(a.dueAt.getTime() - 12 * HOUR);
      if (remindAt.getTime() > now || remindAt.getTime() < result.enrolledAt.getTime()) continue;
      const s = result.submissions.find((x) => x.assignment_id === a.id);
      if (s && s.submitted_at.getTime() < remindAt.getTime()) continue;
      add({ title: 'Còn 12 giờ là hết hạn nộp bài tập', message: `"${a.title}" (${ctx.course.title}) sắp hết hạn mà bạn chưa nộp bài. Vào làm ngay nhé!`, type: 'ASSIGNMENT_DUE', link_url: `${link}?tab=assignments&assignmentId=${a.id}`, created_at: remindAt });
    }
    for (const q of ctx.quizzes) {
      const remindAt = new Date(q.dueAt.getTime() - 12 * HOUR);
      if (remindAt.getTime() > now || remindAt.getTime() < result.enrolledAt.getTime()) continue;
      if (result.attempts.some((x) => x.quiz_id === q.id && x.submitted_at.getTime() < remindAt.getTime())) continue;
      add({ title: 'Còn 12 giờ là hết hạn làm bài kiểm tra', message: `"${q.title}" (${ctx.course.title}) sắp hết hạn mà bạn chưa làm bài. Vào làm ngay nhé!`, type: 'REMINDER', link_url: `/courses/${ctx.course.id}/quiz/${q.id}`, created_at: remindAt });
    }
    const next = ctx.sessions.find((s) => s.start.getTime() > now);
    if (next) add({ title: 'Lịch học trực tuyến', message: `Buổi học "${ctx.course.title}" diễn ra lúc 19:00 thứ Tư tuần này. Vào lớp từ tab Lịch.`, type: 'CLASS_SESSION_REMINDER', link_url: `${link}?tab=calendar`, created_at: new Date(next.start.getTime() - 3 * DAY), is_read: false });
  }
  return out.filter((n) => n.created_at.getTime() <= now);
}

function instructorNotifications(ctx, results) {
  if (ctx.past) return [];
  const out = [];
  for (const { member, result } of results) {
    for (const s of result.submissions) {
      if (now - s.submitted_at.getTime() > 21 * DAY) continue;
      const a = ctx.assignments.find((x) => x.id === s.assignment_id);
      out.push({
        id: randomUUID(), user_id: ctx.instructor.id, title: s.edit_count ? 'Học viên vừa sửa bài đã nộp' : 'Học viên vừa nộp bài tập mới',
        message: `Sinh viên ${member.user.full_name} đã nộp bài tập "${a.title}" trong khóa học "${ctx.course.title}".`, type: 'ASSIGNMENT_SUBMITTED',
        link_url: `/courses/${ctx.course.id}?tab=assignments&action=view_submissions&assignmentId=${a.id}`, is_read: now - s.submitted_at.getTime() > 6 * DAY ? !chance(0.08) : chance(0.3), created_at: s.submitted_at,
      });
    }
  }
  return out;
}

// ---------------------------------------------------------------- đồng bộ dịch vụ
async function callService(label, url, options) {
  try {
    const res = await fetch(url, { ...options, signal: AbortSignal.timeout(600_000) });
    const body = await res.json().catch(() => ({}));
    console.log(`   ${label}: ${res.ok ? (body.message ?? 'OK') : `lỗi ${res.status} ${body.message ?? body.detail ?? ''}`}`);
    return res.ok ? body : null;
  } catch (error) {
    console.log(`   ${label}: không gọi được (${error.message}).`);
    return null;
  }
}

async function syncServices(currentOfferings) {
  const gateway = (process.env.GATEWAY_URL || '').replace(/\/$/, '');
  const token = process.env.INTERNAL_SERVICE_TOKEN;
  if (!gateway || !token || !process.env.JWT_SECRET) {
    console.log('\nBỏ qua đồng bộ dịch vụ (thiếu GATEWAY_URL / INTERNAL_SERVICE_TOKEN / JWT_SECRET). Sau khi nạp: Admin → AI → "Lập chỉ mục lại".');
    return;
  }
  console.log('\nĐồng bộ dịch vụ qua API Gateway:');
  // ai-service lập chỉ mục từng lượt một (lượt sau nhận 409 khi lượt trước chưa xong): chờ rồi gọi lại.
  for (const { course } of currentOfferings) {
    for (let attempt = 0; attempt < 60; attempt++) {
      const res = await fetch(`${gateway}/internal/reindex`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Internal-Token': token }, body: JSON.stringify({ course_id: course.id }) }).catch(() => null);
      if (res?.status === 409) {
        await new Promise((r) => setTimeout(r, 10_000));
        continue;
      }
      console.log(`   Lập chỉ mục AI ${course.course_code}: ${res?.ok ? 'đã bắt đầu' : `lỗi ${res?.status ?? 'mạng'}`}`);
      break;
    }
  }
  // Chỉ lớp đang mở: tính chỉ số kéo theo chấm nguy cơ, mà lớp đã lưu trữ không cần cảnh báo. Chỉ số của lớp lưu trữ
  // do job ban đêm của analytics-service tính.
  for (const { course, instructor } of currentOfferings) {
    const bearer = jwt.sign({ id: instructor.id, role: 'INSTRUCTOR' }, process.env.JWT_SECRET, { expiresIn: '15m' });
    await callService(`Tính chỉ số ${course.course_code}`, `${gateway}/api/analytics/courses/${course.id}/recompute`, { method: 'POST', headers: { Authorization: `Bearer ${bearer}` } });
  }
  for (const { course } of currentOfferings) {
    await callService(`Tính nguy cơ ${course.course_code}`, `${gateway}/internal/risk/recompute`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Internal-Token': token }, body: JSON.stringify({ course_id: course.id }) });
  }
}

// ---------------------------------------------------------------- main
async function main() {
  console.log(`Kỳ hiện tại bắt đầu ${dateKey(CURRENT_START)}; các kỳ: ${SEMESTERS.map((s) => `${s.name} (${dateKey(s.start)})`).join(', ')}`);
  await wipe();

  const categories = {};
  for (const c of CATEGORIES) categories[c.slug] = await prisma.categories.create({ data: c });
  console.log('Tạo tài khoản...');
  const instructors = await ensureInstructors();
  const students = await createStudents();
  console.log(`   ${Object.keys(instructors).length} giảng viên đang dạy, ${students.length} sinh viên.`);

  const passed = new Map(); // code -> Set(courseCode)
  const failedBefore = new Map();
  const allOfferings = [];
  const currentOfferings = [];
  const traitNow = new Map(students.map((s) => [s.code, s.trait]));
  const report = {};

  for (const semester of SEMESTERS) {
    console.log(`\n== ${semester.name}`);
    const offerings = {};
    for (const code of OFFERINGS[semester.key]) {
      offerings[code] = await createOffering(SPECS[code], semester, instructors[instructorFor(code, semester.key)], categories);
    }
    // Chọn môn cho từng sinh viên.
    for (const student of shuffle(students)) {
      if (!student.trait || !student.semesters.includes(semester.key)) continue;
      if (semester.key !== 'S1') traitNow.set(student.code, student.base ? student.trait : evolve(traitNow.get(student.code)));
      const done = passed.get(student.code) ?? new Set();
      let choices;
      if (student.plan) choices = student.plan[semester.key] ?? [];
      else {
        const prefs = MAJORS[student.major].filter((code) => offerings[code] && !done.has(code) && (!ADVANCED.has(code) || ['K22', 'K23', 'K24'].includes(student.cohort)));
        const retake = prefs.filter((code) => failedBefore.get(student.code)?.has(code) && chance(0.6));
        // Ưu tiên môn của ngành nhưng có xáo trộn (môn tự chọn, trùng lịch...).
        const ranked = [...retake, ...prefs.filter((c) => !retake.includes(c)).map((c, i) => [c, i + random() * 3]).sort((a, b) => a[1] - b[1]).map(([c]) => c)];
        choices = ranked.slice(0, chance(0.5) ? 3 : 2);
      }
      for (const code of choices) {
        const ctx = offerings[code];
        if (!ctx || (!student.plan && ctx.members.length >= CAPACITY)) continue;
        const base = traitNow.get(student.code);
        let persona = base;
        if (semester.current && student.cohort === 'K26' && chance(0.12)) persona = 'MOI_VAO';
        else if (DRIFT[base]?.length && chance(0.2)) persona = pick(DRIFT[base]);
        ctx.members.push({ ...student, persona });
      }
    }
    for (const ctx of Object.values(offerings)) {
      ctx.collab = await createClassWorkspace(ctx);
      const results = [];
      const counts = {};
      for (const member of ctx.members) {
        const result = simulate(ctx, member, member.persona);
        results.push({ member, result });
        counts[member.persona] = (counts[member.persona] ?? 0) + 1;
        const set = passed.get(member.code) ?? new Set();
        if (result.status === 'COMPLETED' && (result.gradeAvg ?? 0) >= 5) set.add(ctx.spec.code);
        else if (ctx.past) (failedBefore.get(member.code) ?? failedBefore.set(member.code, new Set()).get(member.code)).add(ctx.spec.code);
        passed.set(member.code, set);
        for (const n of notificationsFor(ctx, member, result)) queue('notifications', n);
        member.result = result;
      }
      await finishClassCollaboration(ctx);
      await flushAll();
      for (const n of instructorNotifications(ctx, results)) queue('notifications', n);

      // AI Tutor & nguy cơ (kỳ hiện tại, và AI Tutor kỳ trước).
      const convs = [];
      const msgs = [];
      for (const { member, result } of results) {
        if (ctx.semester.key === 'S1') continue;
        const pair = tutorConversations(ctx, member, result);
        if (pair.length) {
          convs.push(pair[0]);
          msgs.push(...pair[1]);
        }
      }
      if (convs.length) {
        await prisma.aI_Tutor_Conversations.createMany({ data: convs });
        await prisma.aI_Tutor_Messages.createMany({ data: msgs });
      }
      if (!ctx.past) {
        const predictions = results.filter(({ result }) => result.status !== 'DROPPED').flatMap(({ member, result }) => riskHistory(ctx, member, result));
        if (predictions.length) await prisma.aI_Analytics_Predictions.createMany({ data: predictions });
        // Giảng viên đã xử lý một phần cảnh báo nguy cơ cao.
        const flagged = [...new Map(predictions.filter((p) => p.risk_level === 'HIGH').map((p) => [p.user_id, p])).values()];
        const interventions = [];
        for (const p of flagged) {
          if (!chance(0.6)) continue;
          const name = ctx.members.find((m) => m.user.id === p.user_id).user.full_name;
          const at = new Date(p.computed_at.getTime() + between(4, 40) * HOUR);
          if (at.getTime() > now) continue;
          const action = pick(['REMINDER_SENT', 'REMINDER_SENT', 'CONTACTED', 'NOTE']);
          const note = action === 'REMINDER_SENT' ? `Em ${name.split(' ').at(-1)} ơi, mấy tuần nay em ít vào học môn ${ctx.spec.title}. Em cố gắng theo kịp bài, cần hỗ trợ gì cứ nhắn thầy/cô nhé!` : action === 'CONTACTED' ? 'Đã gọi điện, sinh viên đi làm thêm buổi tối, hẹn học bù cuối tuần.' : 'Theo dõi thêm 1 tuần trước khi liên hệ gia đình.';
          interventions.push({ id: randomUUID(), course_id: ctx.course.id, student_id: p.user_id, instructor_id: ctx.instructor.id, prediction_id: p.id, action, note, created_at: at });
          if (action === 'REMINDER_SENT') queue('notifications', { id: randomUUID(), user_id: p.user_id, title: 'Lời nhắc từ giảng viên', message: note, type: 'REMINDER', link_url: `/courses/${ctx.course.id}`, is_read: chance(0.5), created_at: at });
        }
        if (interventions.length) await prisma.risk_Interventions.createMany({ data: interventions });
        currentOfferings.push(ctx);
      }
      await flush('notifications');
      allOfferings.push(ctx);
      report[`${semester.key} ${ctx.spec.code}`] = { students: ctx.members.length, ...counts };
      console.log(`   ${ctx.spec.code.padEnd(8)} ${String(ctx.members.length).padStart(3)} SV`, counts);
    }
  }

  // Lần đăng nhập gần nhất ≈ lần hoạt động cuối; vài tài khoản bị khóa.
  console.log('\nCập nhật đăng nhập gần nhất...');
  const lastSeen = new Map();
  for (const ctx of allOfferings) for (const m of ctx.members) {
    const t = m.result.lastActivity.getTime();
    if (t > (lastSeen.get(m.user.id) ?? 0)) lastSeen.set(m.user.id, t);
  }
  for (const s of students) {
    const t = lastSeen.get(s.user.id);
    if (!t || s.base) continue;
    await prisma.users.update({ where: { id: s.user.id }, data: { last_login_at: new Date(t - between(1, 20) * 60_000) } });
  }
  const dropouts = students.filter((s) => !s.base && s.trait === 'BO_HOC').slice(0, 2);
  for (const s of dropouts) await prisma.users.update({ where: { id: s.user.id }, data: { is_locked: true, lock_reason: 'Sinh viên đã thôi học theo quyết định của phòng Đào tạo.' } });

  console.log('Tạo nhóm học và tin nhắn riêng...');
  await createSocial(currentOfferings);
  await prisma.notifications.create({
    data: { user_id: instructors['giangvien@lms.edu.vn'].id, title: 'Yêu cầu tham gia nhóm mới', message: `${students.find((s) => s.cohort === 'K26').user.full_name} đang chờ được duyệt vào nhóm "${currentOfferings.find((c) => c.spec.code === 'DS1010').course.title}".`, type: 'WORKSPACE_JOIN_REQUEST', link_url: `/workspaces/${currentOfferings.find((c) => c.spec.code === 'DS1010').collab.workspace.id}`, is_read: false, created_at: new Date(now - 5 * HOUR) },
  });

  const totals = {
    users: await prisma.users.count(), courses: await prisma.courses.count(), enrollments: await prisma.enrollments.count(), activity_logs: await prisma.activity_Logs.count(),
    daily_stats: await prisma.learning_Daily_Stats.count(), attempts: await prisma.quiz_Attempts.count(), submissions: await prisma.assignment_Submissions.count(),
    attendance: await prisma.attendance_Logs.count(), notifications: await prisma.notifications.count(), messages: await prisma.chat_Messages.count(), predictions: await prisma.aI_Analytics_Predictions.count(),
  };
  console.log('\nTổng:', totals);

  await syncServices(currentOfferings);
  console.log(`\nXong. Giảng viên mới: ${[...SAMPLE_INSTRUCTORS, ...NEW_INSTRUCTORS].map((i) => i.email).join(', ')} / ${INSTRUCTOR_PASSWORD}`);
  console.log(`Sinh viên mới: <MSSV> hoặc <MSSV>@sv.lms.edu.vn / ${STUDENT_PASSWORD}. Tài khoản seed giữ nguyên mật khẩu cũ.`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
