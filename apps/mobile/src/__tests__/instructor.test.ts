import {
  eventStart,
  filterSubmissions,
  gradingQueue,
  interventionPayload,
  nextPendingIndex,
  parseScore,
  reminderTemplate,
  riskCounts,
  sortByRisk,
  stepScore,
  summarizeOverview,
  topReasons,
  validateEvent,
  validateIntervention,
} from '@/lib/instructor';
import * as idb from '@/mocks/instructor';
import { insightService, teachingService } from '@/services/instructor';
import type { SubmissionRow } from '@/types/instructor';

const sub = (id: string, has: boolean, score: number | null): SubmissionRow => ({ student: { id, full_name: id }, has_submitted: has, status: has ? 'SUBMITTED' : 'NOT_SUBMITTED', score, feedback: null, submitted_at: null, edit_count: 0, content: null, file_url: null });

describe('risk helpers', () => {
  const rows = idb.studentRows['c-web'];

  it('orders by level, then dropout probability, then inactivity', () => {
    const sorted = sortByRisk(rows).map((r) => r.student.full_name);
    expect(sorted.slice(0, 3)).toEqual(['Võ Thành Đạt', 'Phạm Gia Huy', 'Đỗ Ngọc Anh']);
    expect(sorted[sorted.length - 1]).toBe('Bùi Khánh Linh'); // chưa đủ dữ liệu xếp cuối
  });

  it('counts levels and keeps the three most severe reasons', () => {
    expect(riskCounts(rows)).toEqual({ HIGH: 2, MEDIUM: 1, LOW: 3, NONE: 1 });
    expect(topReasons(rows[3])).toEqual(['Không vào học 9 ngày liên tiếp', 'Nộp trễ 2/3 bài tập', 'Chậm lộ trình 34%']);
  });

  it('summarises only published courses', () => {
    const summary = summarizeOverview(idb.overview());
    expect(summary.activeCourses).toBe(2);
    expect(summary.students).toBe(10);
    expect(summary.highRisk).toBe(2);
  });
});

describe('grading helpers', () => {
  it('queues assignments with pending work, oldest deadline first', () => {
    const queue = gradingQueue([
      { id: 'a', due_date: '2026-10-30T00:00:00Z', pending_count: 2 } as never,
      { id: 'b', due_date: '2026-10-20T00:00:00Z', pending_count: 1 } as never,
      { id: 'c', due_date: '2026-10-10T00:00:00Z', pending_count: 0 } as never,
    ]);
    expect(queue.map((q) => q.assignment.id)).toEqual(['b', 'a']);
  });

  it('filters submissions and finds the next one to grade', () => {
    const rows = [sub('a', true, 8), sub('b', false, null), sub('c', true, null), sub('d', true, null)];
    expect(filterSubmissions(rows, 'pending').map((r) => r.student.id)).toEqual(['c', 'd']);
    expect(filterSubmissions(rows, 'missing').map((r) => r.student.id)).toEqual(['b']);
    expect(nextPendingIndex(rows, 2)).toBe(3);
    expect(nextPendingIndex(rows, 3)).toBe(2);
    expect(nextPendingIndex([sub('a', true, 8)], 0)).toBeNull();
  });

  it('parses Vietnamese decimal scores within range', () => {
    expect(parseScore('8,5', 10)).toEqual({ value: 8.5, error: null });
    expect(parseScore('7.33', 10).value).toBe(7.25);
    expect(parseScore('11', 10).error).toBe('Điểm từ 0 đến 10.');
    expect(parseScore('', 10).error).toBe('Nhập điểm.');
    expect(parseScore('abc', 10).error).toBe('Điểm phải là số.');
    expect(stepScore(9.75, 0.5, 10)).toBe(10);
    expect(stepScore(null, -0.5, 10)).toBe(0);
  });
});

describe('interventions & events', () => {
  it('mirrors the analytics-service validation', () => {
    expect(validateIntervention('REMINDER_SENT', 'Ngắn')).toBe('Nội dung nhắc nhở cần ít nhất 10 ký tự.');
    expect(validateIntervention('DISMISSED', 'ốm')).toMatch(/lý do/);
    expect(validateIntervention('CONTACTED', '')).toBeNull();
    expect(interventionPayload('REMINDER_SENT', ' Nhắc em học bài ')).toEqual({ action: 'REMINDER_SENT', message: 'Nhắc em học bài' });
    expect(interventionPayload('CONTACTED', '')).toEqual({ action: 'CONTACTED' });
    expect(reminderTemplate('Phạm Gia Huy', 'Web')).toMatch(/^Chào Huy,.*môn Web/);
  });

  it('builds event times from quick picks', () => {
    const now = new Date(2026, 9, 26, 10, 0);
    expect(eventStart(1, '19:30', now)).toEqual(new Date(2026, 9, 27, 19, 30));
    expect(eventStart(0, '25:00', now)).toBeNull();
    expect(validateEvent({ title: 'Ôn tập', start: eventStart(0, '08:00', now), durationMinutes: 60, meetingUrl: '' }, now).time).toBe('Giờ bắt đầu đã qua.');
    expect(validateEvent({ title: 'A', start: eventStart(1, '08:00', now), durationMinutes: 60, meetingUrl: 'zoom' }, now)).toEqual({ title: 'Tiêu đề tối thiểu 2 ký tự.', time: null, meeting: 'Link họp phải bắt đầu bằng http(s)://' });
  });
});

describe('instructor services (mock API)', () => {
  it('grades a submission and recounts pending work', async () => {
    const before = await teachingService.submissions('a-1');
    const pending = before.submissions.find((s) => s.has_submitted && s.score == null)!;
    await teachingService.grade('a-1', pending.student.id, 9, 'Tốt');
    const after = await teachingService.submissions('a-1');
    expect(after.total_pending).toBe(before.total_pending - 1);
    await expect(teachingService.grade('a-1', pending.student.id, 11, '')).rejects.toMatchObject({ status: 400 });
  });

  it('limits reminders to one per day', async () => {
    await insightService.intervene('c-web', 'u-sv-6', { action: 'REMINDER_SENT', message: 'Em vào học lại nhé, cô hỗ trợ.' });
    await expect(insightService.intervene('c-web', 'u-sv-6', { action: 'REMINDER_SENT', message: 'Nhắc lần hai trong ngày' })).rejects.toMatchObject({ status: 429 });
    expect((await insightService.risk('c-web', 'u-sv-6')).interventions[0].action).toBe('REMINDER_SENT');
  });

  it('grades quiz essays per answer and finalises the attempt', async () => {
    const review = await teachingService.quizReview('c-web-q2');
    const attempt = review.attempts.find((a) => a.status === 'PENDING_MANUAL')!;
    for (const answer of attempt.answers.filter((a) => a.final_score == null)) {
      await teachingService.gradeAnswer('c-web-q2', attempt.id, answer.id, answer.question.points, '');
    }
    const updated = (await teachingService.quizReview('c-web-q2')).attempts.find((a) => a.id === attempt.id)!;
    expect(updated.status).toBe('COMPLETED');
    expect(updated.earned_points).toBe(6);
  });

  it('adds and removes students by code, rejecting duplicates', async () => {
    await expect(teachingService.addStudent('c-web', '22692271')).rejects.toMatchObject({ status: 409 });
    await expect(teachingService.addStudent('c-web', '99999999')).rejects.toMatchObject({ status: 404 });
    await teachingService.removeStudent('c-web', 'u-sv-7');
    expect((await teachingService.roster('c-web')).some((r) => r.student.id === 'u-sv-7')).toBe(false);
    await teachingService.addStudent('c-web', '22695237');
    expect((await teachingService.roster('c-web', 'linh')).map((r) => r.student.student_code)).toEqual(['22695237']);
  });

  it('creates an online class event visible in the calendar', async () => {
    const event = await teachingService.createEvent({ course_id: 'c-web', title: 'Ôn tập', event_type: 'CLASS_SESSION', start_time: '2026-10-27T12:30:00.000Z', end_time: '2026-10-27T14:00:00.000Z', meeting_url: 'https://meet.jit.si/smartlms-x', is_mandatory: false });
    expect(event).toMatchObject({ course: { id: 'c-web' }, meeting_url: 'https://meet.jit.si/smartlms-x' });
  });
});
