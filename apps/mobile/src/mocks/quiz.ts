import type { AnswerValue, AttemptSummary, DeliveredQuestion, GradingStatus, QuizInfo, ReviewDetail } from '@/types/quiz';
import { isoInDays } from './runtime';

interface MockQuestion extends DeliveredQuestion {
  answer_key: Record<string, any>;
  explanation?: string;
}

const IMG = (seed: string) => `https://images.unsplash.com/${seed}?w=400&auto=format&fit=crop&q=60`;

/** Đủ 18 dạng câu hỏi của @khoaluanlms/quiz-domain. */
export const fullQuestions: MockQuestion[] = [
  { id: 'q-sc', order_index: 0, points: 1, type: 'SINGLE_CHOICE', content: 'Phương thức HTTP nào dùng để cập nhật một phần tài nguyên?', options: [{ id: 'A', text: 'GET' }, { id: 'B', text: 'PATCH' }, { id: 'C', text: 'DELETE' }, { id: 'D', text: 'HEAD' }], interaction_config: {}, answer_key: { optionId: 'B' }, explanation: 'PATCH cập nhật một phần; PUT thay thế toàn bộ.' },
  { id: 'q-mc', order_index: 1, points: 1, type: 'MULTIPLE_CHOICE', content: 'Những hook nào là hook có sẵn của React?', options: [{ id: 'A', text: 'useState' }, { id: 'B', text: 'useEffect' }, { id: 'C', text: 'useFetch' }, { id: 'D', text: 'useMemo' }], interaction_config: {}, answer_key: { optionIds: ['A', 'B', 'D'] }, explanation: 'useFetch không phải hook có sẵn.' },
  { id: 'q-tf', order_index: 2, points: 1, type: 'TRUE_FALSE', content: 'Promise.all bị từ chối ngay khi một promise con bị từ chối.', options: [], interaction_config: {}, answer_key: { value: 'true' } },
  { id: 'q-yn', order_index: 3, points: 1, type: 'YES_NO', content: 'Có nên lưu mật khẩu người dùng dạng văn bản thuần trong cơ sở dữ liệu không?', options: [], interaction_config: {}, answer_key: { value: 'no' } },
  { id: 'q-sa', order_index: 4, points: 1, type: 'SHORT_ANSWER', content: 'Từ khóa nào dùng để khai báo hằng số trong JavaScript?', options: [], interaction_config: {}, answer_key: { acceptedAnswers: ['const'] } },
  { id: 'q-fb', order_index: 5, points: 2, type: 'FILL_BLANK', content: 'Điền vào chỗ trống: Mã trạng thái HTTP "Not Found" là ___, "Created" là ___.', options: [], interaction_config: { blanks: [{ id: 'b1', label: 'Not Found', text: '' }, { id: 'b2', label: 'Created', text: '' }] }, answer_key: { blanks: [{ id: 'b1', acceptedAnswers: ['404'] }, { id: 'b2', acceptedAnswers: ['201'] }] } },
  { id: 'q-es', order_index: 6, points: 3, type: 'ESSAY', content: 'Trình bày ưu và nhược điểm của kiến trúc microservices so với monolith (150–300 từ).', options: [], interaction_config: { minWords: 150, maxWords: 300 }, answer_key: {} },
  { id: 'q-nu', order_index: 7, points: 1, type: 'NUMERIC', content: 'Một API trả lời trung bình 120 ms. Nếu xử lý tuần tự 25 request thì mất bao nhiêu giây?', options: [], interaction_config: { unitLabel: 'giây' }, answer_key: { value: 3 } },
  { id: 'q-ma', order_index: 8, points: 2, type: 'MATCHING', content: 'Ghép mỗi khái niệm với mô tả đúng.', options: [], interaction_config: { leftItems: [{ id: 'l1', text: 'JWT' }, { id: 'l2', text: 'CORS' }, { id: 'l3', text: 'CSRF' }], rightItems: [{ id: 'r1', text: 'Chính sách chia sẻ tài nguyên khác nguồn' }, { id: 'r2', text: 'Token tự chứa thông tin xác thực' }, { id: 'r3', text: 'Tấn công giả mạo yêu cầu' }] }, answer_key: { pairs: [{ leftId: 'l1', rightId: 'r2' }, { leftId: 'l2', rightId: 'r1' }, { leftId: 'l3', rightId: 'r3' }] } },
  { id: 'q-or', order_index: 9, points: 2, type: 'ORDERING', content: 'Sắp xếp các bước của vòng đời request trong Express theo đúng thứ tự.', options: [], interaction_config: { items: [{ id: 'o1', text: 'Middleware xác thực' }, { id: 'o2', text: 'Nhận request' }, { id: 'o3', text: 'Route handler' }, { id: 'o4', text: 'Gửi response' }] }, answer_key: { order: ['o2', 'o1', 'o3', 'o4'] } },
  { id: 'q-dd', order_index: 10, points: 1, type: 'DROPDOWN', content: 'Chọn giá trị phù hợp cho từng ô.', options: [], interaction_config: { blanks: [{ id: 'd1', label: 'Lưu trạng thái cục bộ của component', options: [{ id: 'x1', text: 'useState' }, { id: 'x2', text: 'useRef' }] }, { id: 'd2', label: 'Chạy tác vụ phụ sau render', options: [{ id: 'y1', text: 'useMemo' }, { id: 'y2', text: 'useEffect' }] }] }, answer_key: { selections: { d1: 'x1', d2: 'y2' } } },
  { id: 'q-ra', order_index: 11, points: 0, type: 'RATING', content: 'Bạn đánh giá mức độ hiểu bài "JavaScript bất đồng bộ" của mình thế nào?', options: [], interaction_config: { min: 1, max: 5, minLabel: 'Chưa hiểu', maxLabel: 'Rất hiểu' }, answer_key: {} },
  { id: 'q-li', order_index: 12, points: 0, type: 'LIKERT', content: 'Mức độ đồng ý của bạn với các nhận định sau:', options: [], interaction_config: { statements: [{ id: 's1', text: 'Bài giảng dễ theo dõi' }, { id: 's2', text: 'Bài tập sát với thực tế' }], levels: [{ id: '1', text: 'Rất không đồng ý' }, { id: '2', text: 'Không đồng ý' }, { id: '3', text: 'Trung lập' }, { id: '4', text: 'Đồng ý' }, { id: '5', text: 'Rất đồng ý' }] }, answer_key: { scores: {} } },
  { id: 'q-ic', order_index: 13, points: 1, type: 'IMAGE_CHOICE', content: 'Hình nào minh họa một bảng điều khiển (dashboard) dữ liệu?', options: [{ id: 'A', text: 'Biểu đồ', imageUrl: IMG('photo-1551288049-bebda4e38f71') }, { id: 'B', text: 'Bàn phím', imageUrl: IMG('photo-1498050108023-c5249f4df085') }, { id: 'C', text: 'Mã nguồn', imageUrl: IMG('photo-1555066931-4365d14bab8c') }], interaction_config: { selectionMode: 'SINGLE' }, answer_key: { optionId: 'A' } },
  { id: 'q-hs', order_index: 14, points: 1, type: 'HOTSPOT', content: 'Chạm vào vùng biểu đồ trên hình.', options: [], interaction_config: { imageUrl: IMG('photo-1551288049-bebda4e38f71'), selectionMode: 'SINGLE' }, answer_key: { regions: [{ id: 'r', shape: 'rect', x: 0.1, y: 0.1, width: 0.8, height: 0.8 }] } },
  { id: 'q-dr', order_index: 15, points: 2, type: 'DRAG_DROP', content: 'Kéo mỗi công nghệ vào đúng tầng của ứng dụng.', options: [], interaction_config: { items: [{ id: 'i1', text: 'React' }, { id: 'i2', text: 'PostgreSQL' }, { id: 'i3', text: 'Express' }], zones: [{ id: 'z1', text: 'Giao diện' }, { id: 'z2', text: 'Máy chủ' }, { id: 'z3', text: 'Cơ sở dữ liệu' }] }, answer_key: { placements: [{ itemId: 'i1', zoneId: 'z1' }, { itemId: 'i2', zoneId: 'z3' }, { itemId: 'i3', zoneId: 'z2' }] } },
  { id: 'q-co', order_index: 16, points: 3, type: 'CODE', content: 'Viết hàm `sum(a, b)` đọc 2 số từ stdin (mỗi số một dòng) và in ra tổng.', options: [], interaction_config: { languages: ['javascript', 'python', 'java'], starterCode: 'const lines = require("fs").readFileSync(0, "utf8").trim().split("\\n");\n// Viết code tại đây\n' }, answer_key: {} },
  { id: 'q-fu', order_index: 17, points: 2, type: 'FILE_UPLOAD', content: 'Nộp sơ đồ kiến trúc hệ thống của nhóm (PDF hoặc ảnh).', options: [], interaction_config: { allowedExtensions: ['pdf', 'png', 'jpg'], maxSizeMb: 10 }, answer_key: {} },
];

const quickQuestions = fullQuestions.filter((q) => ['SINGLE_CHOICE', 'MULTIPLE_CHOICE', 'TRUE_FALSE', 'SHORT_ANSWER', 'FILL_BLANK', 'NUMERIC', 'DROPDOWN', 'IMAGE_CHOICE'].includes(q.type as string));

export const QUESTIONS_BY_QUIZ: Record<string, MockQuestion[]> = {
  'c-web-q1': quickQuestions,
  'c-web-q2': fullQuestions,
  'c-ds-q1': quickQuestions.slice(0, 6),
};

export const quizInfos: Record<string, Omit<QuizInfo, 'questions' | 'my_attempts' | 'my_attempts_count' | 'availability'>> = {
  'c-web-q1': { id: 'c-web-q1', title: 'Kiểm tra nhanh: JavaScript bất đồng bộ', course_id: 'c-web', lesson_id: 'c-web-l3', time_limit: 15, pass_percentage: 60, due_date: isoInDays(3), max_attempts: 2, max_tab_switches: 3, question_count: quickQuestions.length, result_access: { showScore: true, showReview: true } },
  'c-web-q2': { id: 'c-web-q2', title: 'Kiểm tra giữa kỳ (đủ dạng câu hỏi)', course_id: 'c-web', lesson_id: null, time_limit: 45, pass_percentage: 50, due_date: isoInDays(9), max_attempts: 1, max_tab_switches: 2, question_count: fullQuestions.length, result_access: { showScore: true, showReview: true } },
  'c-ds-q1': { id: 'c-ds-q1', title: 'Kiểm tra nhanh: Trực quan hóa', course_id: 'c-ds', lesson_id: 'c-ds-l3', time_limit: 10, pass_percentage: 60, due_date: isoInDays(5), max_attempts: 0, max_tab_switches: 0, question_count: 6, result_access: { showScore: false, showReview: false } },
};

export interface MockAttempt extends AttemptSummary {
  answers: Record<string, AnswerValue>;
  polls: number;
}

export const attempts: MockAttempt[] = [
  { id: 'att-old', quiz_id: 'c-web-q1', status: 'COMPLETED', started_at: isoInDays(-8), submitted_at: isoInDays(-8), score: 7, is_passed: true, tab_switch_count: 1, answers: { 'q-sc': { optionId: 'B' }, 'q-tf': { value: 'false' } }, polls: 0 },
];

/** Câu hỏi giao cho sinh viên: bỏ đáp án & giải thích như backend. */
export function deliver(question: MockQuestion): DeliveredQuestion {
  const { answer_key: _key, explanation: _explanation, ...rest } = question;
  return rest;
}

const norm = (s: unknown) => String(s ?? '').trim().toLowerCase();

/** Chấm mock: null = cần chấm tay (Tự luận, Nộp tệp) hoặc không tính điểm (khảo sát). */
export function gradeAnswer(q: MockQuestion, a: AnswerValue | undefined): boolean | null {
  const key = q.answer_key;
  switch (q.type) {
    case 'ESSAY':
    case 'FILE_UPLOAD':
    case 'RATING':
    case 'LIKERT':
      return null;
    case 'CODE':
      return a?.code ? /\+/.test(String(a.code)) : false;
    case 'SINGLE_CHOICE':
    case 'IMAGE_CHOICE':
      return !!a && a.optionId === key.optionId;
    case 'MULTIPLE_CHOICE':
      return !!a && [...(a.optionIds ?? [])].sort().join() === [...key.optionIds].sort().join();
    case 'TRUE_FALSE':
    case 'YES_NO':
      return !!a && a.value === key.value;
    case 'SHORT_ANSWER':
      return !!a && key.acceptedAnswers.map(norm).includes(norm(a.text));
    case 'FILL_BLANK':
      return !!a && key.blanks.every((b: { id: string; acceptedAnswers: string[] }) => b.acceptedAnswers.map(norm).includes(norm(a.blanks?.[b.id])));
    case 'NUMERIC':
      return !!a && Math.abs(Number(a.value) - key.value) < 1e-9;
    case 'DROPDOWN':
      return !!a && Object.entries(key.selections).every(([id, value]) => a.selections?.[id] === value);
    case 'MATCHING':
      return !!a && key.pairs.every((p: { leftId: string; rightId: string }) => (a.pairs ?? []).some((x: { leftId: string; rightId: string }) => x.leftId === p.leftId && x.rightId === p.rightId));
    case 'DRAG_DROP':
      return !!a && key.placements.every((p: { itemId: string; zoneId: string }) => (a.placements ?? []).some((x: { itemId: string; zoneId: string }) => x.itemId === p.itemId && x.zoneId === p.zoneId));
    case 'ORDERING':
      return !!a && (a.order ?? []).join() === key.order.join();
    case 'HOTSPOT': {
      const point = a?.point ?? a?.points?.[0];
      const r = key.regions[0];
      return !!point && point.x >= r.x && point.x <= r.x + r.width && point.y >= r.y && point.y <= r.y + r.height;
    }
    default:
      return false;
  }
}

export function gradeAttempt(attempt: MockAttempt): GradingStatus {
  const questions = QUESTIONS_BY_QUIZ[attempt.quiz_id] ?? [];
  const info = quizInfos[attempt.quiz_id];
  const scored = questions.filter((q) => q.points > 0);
  const results = questions.map((q) => ({ q, ok: gradeAnswer(q, attempt.answers[q.id]) }));
  const earned = results.filter((r) => r.ok === true && r.q.points > 0).reduce((sum, r) => sum + r.q.points, 0);
  const total = scored.reduce((sum, q) => sum + q.points, 0) || 1;
  const hasManual = results.some((r) => r.ok === null && ['ESSAY', 'FILE_UPLOAD'].includes(r.q.type as string) && attempt.answers[r.q.id]);
  const hasCode = questions.some((q) => q.type === 'CODE');
  const score = Math.round((earned / total) * 100) / 10;
  const status = hasCode && attempt.polls < 2 ? 'AUTO_GRADING' : hasManual ? 'PENDING_MANUAL' : 'COMPLETED';
  const access = info?.result_access ?? { showScore: true, showReview: true };
  const reviewDetails: ReviewDetail[] = results.map(({ q, ok }) => ({
    questionId: q.id,
    content: q.content,
    type: q.type as string,
    options: q.options,
    interactionConfig: q.interaction_config,
    answerPayload: attempt.answers[q.id] ?? null,
    answerKey: q.answer_key,
    correctAnswer: null,
    isCorrect: ok,
    explanation: q.explanation ?? null,
    score: ok === null ? null : ok ? q.points : 0,
    maxScore: q.points,
    feedback: q.type === 'ESSAY' && status === 'COMPLETED' ? 'Lập luận rõ ràng, cần thêm ví dụ thực tế.' : null,
  }));
  return {
    attempt: {
      id: attempt.id,
      status,
      score: access.showScore && status !== 'AUTO_GRADING' ? score : null,
      provisionalScore: access.showScore ? score : null,
      totalCorrect: access.showReview ? results.filter((r) => r.ok === true).length : null,
      isPassed: access.showScore ? score * 10 >= (info?.pass_percentage ?? 50) : null,
      gradingError: null,
    },
    reviewDetails: access.showReview && status !== 'AUTO_GRADING' ? reviewDetails : [],
    resultAccess: access,
  };
}
