/**
 * Sinh các đề XML mẫu theo đúng môn của dữ liệu seed (IT3090 Cơ sở dữ liệu, NT1050 Mạng máy tính, DS1010 Python)
 * vào docs/quiz-samples/, dùng chính hàm xuất của lms-api nên tệp luôn đúng định dạng nhập (Ngân hàng đề → Import XML).
 *
 *   npm run build --workspace=services/lms-api   # lần đầu, để có dist/
 *   node scripts/build-quiz-samples.mjs
 *
 * Ma trận đề được tính từ danh sách câu (số câu, điểm mỗi loại) nên luôn khớp.
 */
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const { buildQuizPackageXml, parseQuizPackageXml } = require(path.join(ROOT, 'services/lms-api/dist/modules/quiz/quiz-xml.service.js'));

const tax = (topicCode, topicName, bloomLevel, difficulty, outcomeCode = 'CLO1', outcomeDescription = 'Nắm vững kiến thức nền tảng của học phần') => ({ topicCode, topicName, outcomeCode, outcomeDescription, bloomLevel, difficulty });
const single = (content, choices, correct, points, taxonomy, explanation) => ({
  type: 'SINGLE_CHOICE', points, content, explanation, taxonomy,
  options: choices.map((text, i) => ({ id: String.fromCharCode(65 + i), text })), answerKey: { optionId: correct }, interactionConfig: {}, gradingConfig: {},
});
const multiple = (content, choices, correct, points, taxonomy, explanation) => ({
  type: 'MULTIPLE_CHOICE', points, content, explanation, taxonomy,
  options: choices.map((text, i) => ({ id: String.fromCharCode(65 + i), text })), answerKey: { optionIds: correct }, interactionConfig: {}, gradingConfig: { mode: 'PARTIAL_NO_PENALTY' },
});
const trueFalse = (content, value, points, taxonomy, explanation) => ({ type: 'TRUE_FALSE', points, content, explanation, taxonomy, options: [], answerKey: { value: String(value) }, interactionConfig: {}, gradingConfig: {} });
const shortAnswer = (content, accepted, points, taxonomy, explanation) => ({
  type: 'SHORT_ANSWER', points, content, explanation, taxonomy, options: [], answerKey: { acceptedAnswers: accepted }, interactionConfig: {},
  gradingConfig: { caseSensitive: false, accentSensitive: false, collapseWhitespace: true },
});
const fillBlank = (content, blanks, points, taxonomy, explanation) => ({
  type: 'FILL_BLANK', points, content, explanation, taxonomy, options: [],
  answerKey: { blanks: blanks.map((b, i) => ({ id: `blank-${i + 1}`, acceptedAnswers: b.accepted })) },
  interactionConfig: { blanks: blanks.map((b, i) => ({ id: `blank-${i + 1}`, text: '', label: b.label })) },
  gradingConfig: { caseSensitive: false, accentSensitive: false, collapseWhitespace: true },
});
const numeric = (content, value, points, taxonomy, explanation, tolerance = 0) => ({
  type: 'NUMERIC', points, content, explanation, taxonomy, options: [], answerKey: { value }, interactionConfig: {}, gradingConfig: { absoluteTolerance: tolerance, relativeTolerance: 0 },
});
const matching = (content, pairs, distractors, points, taxonomy, explanation) => ({
  type: 'MATCHING', points, content, explanation, taxonomy, options: [],
  answerKey: { pairs: pairs.map(([l], i) => ({ leftId: `l${i + 1}`, rightId: `r${i + 1}` })) },
  interactionConfig: {
    leftItems: pairs.map(([l], i) => ({ id: `l${i + 1}`, text: l })),
    rightItems: [...pairs.map(([, r], i) => ({ id: `r${i + 1}`, text: r })), ...distractors.map((text, i) => ({ id: `x${i + 1}`, text }))].sort((a, b) => a.text.localeCompare(b.text)),
  },
  gradingConfig: { partialCredit: true },
});
const ordering = (content, items, points, taxonomy, explanation) => ({
  type: 'ORDERING', points, content, explanation, taxonomy, options: [],
  answerKey: { order: items.map((_, i) => `s${i + 1}`) },
  interactionConfig: { items: items.map((text, i) => ({ id: `s${i + 1}`, text })).sort((a, b) => a.text.localeCompare(b.text)) },
  gradingConfig: { partialCredit: true },
});
const dropdown = (content, blanks, points, taxonomy, explanation) => ({
  type: 'DROPDOWN', points, content, explanation, taxonomy, options: [],
  answerKey: { selections: Object.fromEntries(blanks.map((b, i) => [`blank-${i + 1}`, b.correct])) },
  interactionConfig: { blanks: blanks.map((b, i) => ({ id: `blank-${i + 1}`, label: b.label, options: b.options.map((text) => ({ id: text.replace(/\W+/g, '_').toUpperCase(), text })) })) },
  gradingConfig: { partialCredit: true },
});
const essay = (content, rubric, points, taxonomy, explanation) => ({
  type: 'ESSAY', points, content, explanation, taxonomy, options: [], answerKey: {}, interactionConfig: { minWords: 60, maxWords: 350 }, gradingConfig: { mode: 'MANUAL', rubric },
});

const DB = (bloom, diff) => tax('CSDL', 'Cơ sở dữ liệu quan hệ', bloom, diff, 'CLO3', 'Thiết kế và truy vấn cơ sở dữ liệu quan hệ');
const SQL = (bloom, diff) => tax('SQL', 'Truy vấn SQL', bloom, diff, 'CLO3', 'Thiết kế và truy vấn cơ sở dữ liệu quan hệ');
const NET = (bloom, diff) => tax('MMT', 'Mạng máy tính', bloom, diff, 'CLO2', 'Phân tích hoạt động của các giao thức mạng');
const PY = (bloom, diff) => tax('PY', 'Python & NumPy', bloom, diff, 'CLO2', 'Viết và đọc hiểu chương trình xử lý dữ liệu bằng Python');

const QUIZZES = [
  {
    file: '06-de-co-so-du-lieu-it3090.xml',
    metadata: { title: 'Kiểm tra giữa kỳ – Cơ sở dữ liệu (IT3090)', description: 'Mô hình quan hệ, SQL, chuẩn hóa và giao dịch. Đủ 10 loại câu, có câu tự luận chấm tay.', subject: 'Cơ sở dữ liệu', author: 'ThS. Phạm Thị Hoa' },
    settings: { timeLimit: 45, passPercentage: 50, quizType: 'MIDTERM', shuffleOptions: true, shuffleQuestions: true, allowRetake: false, maxAttempts: 1, resultVisibility: 'SCORE_ONLY' },
    questions: [
      single('Khóa chính (PRIMARY KEY) của một bảng phải thỏa điều kiện nào?', ['Duy nhất và không NULL', 'Duy nhất, được phép NULL', 'Có thể trùng nhưng không NULL', 'Luôn là số nguyên tự tăng'], 'A', 1, DB('REMEMBER', 'EASY'), 'Khóa chính xác định duy nhất mỗi dòng nên không được trùng và không được NULL.'),
      single('Câu lệnh nào xóa toàn bộ dữ liệu của bảng nhưng giữ lại cấu trúc bảng?', ['DROP TABLE', 'TRUNCATE TABLE', 'ALTER TABLE', 'DELETE DATABASE'], 'B', 1, SQL('REMEMBER', 'EASY'), 'TRUNCATE xóa mọi dòng, giữ cấu trúc; DROP xóa cả bảng.'),
      multiple('Chọn TẤT CẢ các tính chất ACID của một giao dịch.', ['Atomicity – tính nguyên tử', 'Consistency – tính nhất quán', 'Availability – tính sẵn sàng', 'Isolation – tính cô lập', 'Durability – tính bền vững', 'Scalability – khả năng mở rộng'], ['A', 'B', 'D', 'E'], 2, DB('REMEMBER', 'MEDIUM'), 'ACID = Atomicity, Consistency, Isolation, Durability. Availability và Scalability không thuộc ACID.'),
      trueFalse('Một lược đồ đạt chuẩn 3NF thì chắc chắn đạt chuẩn BCNF.', false, 1, DB('UNDERSTAND', 'MEDIUM'), 'Sai. BCNF chặt hơn 3NF: mọi BCNF đều là 3NF nhưng điều ngược lại không luôn đúng.'),
      shortAnswer('Loại phép nối (JOIN) nào trả về mọi dòng của bảng bên trái, kể cả khi không có dòng khớp ở bảng bên phải? (ghi tên bằng tiếng Anh)', ['LEFT JOIN', 'LEFT OUTER JOIN'], 1, SQL('REMEMBER', 'EASY'), 'LEFT (OUTER) JOIN giữ toàn bộ bảng trái, cột bảng phải là NULL khi không khớp.'),
      fillBlank('Hoàn thành câu truy vấn đếm số sinh viên mỗi lớp, chỉ lấy lớp có trên 30 sinh viên: SELECT lop, COUNT(*) FROM sinh_vien ___(1)___ lop ___(2)___ COUNT(*) > 30;', [{ label: '(1)', accepted: ['GROUP BY'] }, { label: '(2)', accepted: ['HAVING'] }], 2, SQL('APPLY', 'MEDIUM'), 'Gom nhóm bằng GROUP BY; điều kiện trên hàm gộp đặt ở HAVING.'),
      dropdown('Chọn mức cô lập phù hợp: (1) tránh "dirty read" nhưng vẫn có thể "non-repeatable read"; (2) tránh cả "phantom read".', [{ label: '(1)', options: ['READ UNCOMMITTED', 'READ COMMITTED', 'SERIALIZABLE'], correct: 'READ_COMMITTED' }, { label: '(2)', options: ['READ COMMITTED', 'REPEATABLE READ', 'SERIALIZABLE'], correct: 'SERIALIZABLE' }], 2, DB('APPLY', 'HARD'), 'READ COMMITTED chặn dirty read; chỉ SERIALIZABLE chặn được phantom read theo chuẩn SQL.'),
      matching('Ghép mỗi dạng chuẩn với điều kiện đặc trưng của nó.', [['1NF', 'Mọi thuộc tính đều nguyên tố'], ['2NF', 'Không có phụ thuộc bộ phận vào khóa'], ['3NF', 'Không có phụ thuộc bắc cầu vào khóa'], ['BCNF', 'Vế trái mọi phụ thuộc hàm là siêu khóa']], ['Không có phụ thuộc đa trị'], 2, DB('UNDERSTAND', 'MEDIUM'), '"Không có phụ thuộc đa trị" là điều kiện của 4NF — phương án gây nhiễu.'),
      ordering('Sắp xếp các mệnh đề của câu SELECT theo thứ tự hệ quản trị THỰC THI (logic).', ['FROM', 'WHERE', 'GROUP BY', 'HAVING', 'SELECT', 'ORDER BY'], 2, SQL('UNDERSTAND', 'HARD'), 'FROM → WHERE → GROUP BY → HAVING → SELECT → ORDER BY.'),
      numeric('Bảng R có 120 dòng, bảng S có 25 dòng. Tích Descartes R × S có bao nhiêu dòng?', 3000, 1, DB('APPLY', 'EASY'), '120 × 25 = 3000 dòng.'),
      essay('Cho lược đồ DonHang(MaDon, NgayDat, MaKH, TenKH, DiaChiKH, MaSP, TenSP, SoLuong, DonGia). Hãy chỉ ra các phụ thuộc hàm chính và chuẩn hóa lược đồ về 3NF. Giải thích từng bước.', ['Xác định đúng khóa (MaDon, MaSP) và các phụ thuộc hàm – 1 điểm', 'Chỉ ra phụ thuộc bộ phận và tách đạt 2NF – 1 điểm', 'Chỉ ra phụ thuộc bắc cầu (MaKH → TenKH, DiaChiKH) và tách đạt 3NF – 1 điểm'], 3, DB('ANALYZE', 'HARD'), 'Gợi ý: KhachHang(MaKH, TenKH, DiaChiKH), SanPham(MaSP, TenSP, DonGia), DonHang(MaDon, NgayDat, MaKH), ChiTietDon(MaDon, MaSP, SoLuong).'),
    ],
  },
  {
    file: '07-de-mang-may-tinh-nt1050.xml',
    metadata: { title: 'Kiểm tra thường xuyên – Mạng máy tính (NT1050)', description: 'Mô hình OSI/TCP-IP, địa chỉ IP và chia mạng con, TCP/UDP, DNS/HTTP.', subject: 'Mạng máy tính', author: 'ThS. Lê Đăng Khoa' },
    settings: { timeLimit: 30, passPercentage: 60, quizType: 'REGULAR', shuffleOptions: true, shuffleQuestions: true, allowRetake: true, maxAttempts: 2, resultVisibility: 'FULL_REVIEW' },
    questions: [
      single('Giao thức nào thuộc tầng Giao vận (Transport) trong mô hình TCP/IP?', ['IP', 'UDP', 'ARP', 'HTTP'], 'B', 1, NET('REMEMBER', 'EASY'), 'TCP và UDP là giao thức tầng giao vận; IP/ARP ở tầng mạng/liên kết, HTTP ở tầng ứng dụng.'),
      single('Địa chỉ nào là địa chỉ IPv4 riêng (private)?', ['8.8.8.8', '172.20.10.5', '203.162.4.1', '1.1.1.1'], 'B', 1, NET('REMEMBER', 'EASY'), 'Dải private: 10.0.0.0/8, 172.16.0.0/12, 192.168.0.0/16.'),
      multiple('Chọn TẤT CẢ đặc điểm của giao thức TCP.', ['Hướng kết nối (bắt tay 3 bước)', 'Đảm bảo thứ tự gói tin', 'Không có cơ chế báo nhận', 'Có điều khiển luồng và tắc nghẽn', 'Phù hợp gọi video thời gian thực hơn UDP'], ['A', 'B', 'D'], 2, NET('UNDERSTAND', 'MEDIUM'), 'TCP hướng kết nối, đảm bảo thứ tự, có ACK, điều khiển luồng/tắc nghẽn; thời gian thực thường dùng UDP.'),
      trueFalse('DNS chủ yếu dùng UDP cổng 53 cho các truy vấn thông thường.', true, 1, NET('REMEMBER', 'EASY'), 'Đúng. DNS dùng UDP/53; chuyển vùng (zone transfer) hoặc phản hồi lớn dùng TCP/53.'),
      numeric('Mạng 192.168.10.0/27 có tối đa bao nhiêu địa chỉ host sử dụng được?', 30, 1, NET('APPLY', 'MEDIUM'), '2^(32−27) − 2 = 32 − 2 = 30.'),
      shortAnswer('Lệnh dòng lệnh nào thường dùng để kiểm tra kết nối tới một máy bằng gói ICMP Echo?', ['ping'], 1, NET('REMEMBER', 'EASY'), 'ping gửi ICMP Echo Request và chờ Echo Reply.'),
      matching('Ghép mỗi giao thức với cổng mặc định.', [['HTTP', '80'], ['HTTPS', '443'], ['SSH', '22'], ['SMTP', '25']], ['110'], 2, NET('REMEMBER', 'MEDIUM'), '110 là POP3 — phương án gây nhiễu.'),
      ordering('Sắp xếp các bước bắt tay 3 bước của TCP theo đúng thứ tự.', ['Client gửi SYN', 'Server gửi SYN-ACK', 'Client gửi ACK'], 1, NET('UNDERSTAND', 'EASY'), 'SYN → SYN-ACK → ACK.'),
      fillBlank('Mặt nạ mạng của /24 là ___(1)___ và của /16 là ___(2)___ (viết dạng thập phân có dấu chấm).', [{ label: '(1) /24', accepted: ['255.255.255.0'] }, { label: '(2) /16', accepted: ['255.255.0.0'] }], 2, NET('APPLY', 'MEDIUM'), '/24 → 255.255.255.0; /16 → 255.255.0.0.'),
      essay('Mô tả điều gì xảy ra từ lúc người dùng gõ https://lms.example.edu.vn vào trình duyệt cho đến khi trang hiện ra (DNS, TCP, TLS, HTTP).', ['Phân giải DNS ra địa chỉ IP – 0.5 điểm', 'Thiết lập kết nối TCP (bắt tay 3 bước) – 0.5 điểm', 'Bắt tay TLS và trao đổi khóa – 0.5 điểm', 'Gửi HTTP request, nhận response và hiển thị – 0.5 điểm'], 2, NET('ANALYZE', 'HARD'), 'Chấm theo từng bước, mỗi bước 0.5 điểm.'),
    ],
  },
  {
    file: '08-de-python-numpy-ds1010.xml',
    metadata: { title: 'Luyện tập – Python & NumPy (DS1010)', description: 'Kiểu dữ liệu, list/dict, hàm, NumPy cơ bản. Bài luyện tập không tính điểm, làm lại không giới hạn.', subject: 'Lập trình Python cho Khoa học dữ liệu', author: 'TS. Nguyễn Văn Giảng' },
    settings: { timeLimit: 20, passPercentage: 50, quizType: 'PRACTICE', shuffleOptions: true, shuffleQuestions: false, allowRetake: true, maxAttempts: 0, resultVisibility: 'FULL_REVIEW' },
    questions: [
      single('Kết quả của biểu thức Python: len([1, [2, 3], (4, 5, 6)]) là bao nhiêu?', ['3', '5', '6', 'Lỗi'], 'A', 1, PY('UNDERSTAND', 'EASY'), 'List có 3 phần tử: 1, một list và một tuple.'),
      single('Kiểu dữ liệu nào trong Python là bất biến (immutable)?', ['list', 'dict', 'set', 'tuple'], 'D', 1, PY('REMEMBER', 'EASY'), 'tuple không thể thay đổi sau khi tạo.'),
      multiple('Chọn TẤT CẢ cách tạo mảng NumPy gồm 5 số 0.', ['np.zeros(5)', 'np.array([0] * 5)', 'np.empty(5)', 'np.full(5, 0)', 'np.ones(5) - 1'], ['A', 'B', 'D', 'E'], 2, PY('APPLY', 'MEDIUM'), 'np.empty không khởi tạo giá trị nên không chắc là 0.'),
      trueFalse('Với a = np.array([1, 2, 3]), biểu thức a * 2 cho ra [1, 2, 3, 1, 2, 3].', false, 1, PY('UNDERSTAND', 'EASY'), 'Sai. NumPy nhân từng phần tử: [2, 4, 6]. Lặp list là hành vi của list Python.'),
      numeric('Cho a = np.arange(10). Giá trị a[2:8:3].sum() bằng bao nhiêu?', 7, 1, PY('APPLY', 'MEDIUM'), 'a[2:8:3] = [2, 5] → tổng 7.'),
      shortAnswer('Phương thức nào của list dùng để thêm MỘT phần tử vào cuối danh sách?', ['append', 'append()', '.append'], 1, PY('REMEMBER', 'EASY'), 'list.append(x).'),
      fillBlank('Hoàn thành để lấy trung bình theo từng cột của ma trận M: np.___(1)___(M, axis=___(2)___)', [{ label: '(1) hàm', accepted: ['mean'] }, { label: '(2) axis', accepted: ['0'] }], 2, PY('APPLY', 'MEDIUM'), 'np.mean(M, axis=0) gộp theo hàng, cho kết quả từng cột.'),
      matching('Ghép mỗi hàm NumPy với công dụng.', [['np.reshape', 'Đổi hình dạng mảng'], ['np.concatenate', 'Nối các mảng'], ['np.argmax', 'Vị trí giá trị lớn nhất'], ['np.unique', 'Các giá trị khác nhau']], ['Sắp xếp giảm dần'], 2, PY('REMEMBER', 'MEDIUM'), 'Không có hàm nào trong danh sách sắp xếp giảm dần trực tiếp.'),
    ],
  },
];

function blueprintFor(questions) {
  const groups = new Map();
  for (const q of questions) {
    const g = groups.get(q.type) ?? { questionType: q.type, targetCount: 0, pointsPerQuestion: q.points };
    g.targetCount += 1;
    groups.set(q.type, g);
  }
  // Ma trận chỉ ghi điểm/câu khi mọi câu cùng loại có cùng điểm.
  return [...groups.values()].map((row) => (questions.filter((q) => q.type === row.questionType).every((q) => q.points === row.pointsPerQuestion) ? row : { questionType: row.questionType, targetCount: row.targetCount }));
}

for (const quiz of QUIZZES) {
  const questions = quiz.questions.map((q, orderIndex) => ({ ...q, orderIndex }));
  const xml = buildQuizPackageXml({
    schemaVersion: '1.0',
    metadata: { ...quiz.metadata, generatedAt: '2026-10-28T00:00:00.000Z' },
    settings: quiz.settings,
    blueprint: { title: `Ma trận – ${quiz.metadata.title}`, notes: 'Sinh tự động từ danh sách câu hỏi.', rows: blueprintFor(questions) },
    questions,
    media: [],
  });
  // Đọc lại bằng chính bộ phân tích của hệ thống để chắc chắn nhập được.
  const parsed = parseQuizPackageXml(xml);
  if (parsed.questions.length !== questions.length) throw new Error(`${quiz.file}: đọc lại được ${parsed.questions.length}/${questions.length} câu`);
  writeFileSync(path.join(ROOT, 'docs/quiz-samples', quiz.file), xml.startsWith('<?xml') ? xml : `<?xml version="1.0" encoding="UTF-8"?>
${xml}`);
  const points = questions.reduce((sum, q) => sum + q.points, 0);
  console.log(`✓ ${quiz.file}: ${questions.length} câu, ${points} điểm, ${new Set(questions.map((q) => q.type)).size} loại`);
}
