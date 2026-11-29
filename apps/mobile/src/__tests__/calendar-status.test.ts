import { deadlineDone } from '@/lib/calendar-grid';

describe('deadlineDone', () => {
  it('treats submitted quizzes and assignments as done, so they are not shown as overdue', () => {
    expect(deadlineDone({ event_type: 'QUIZ_DEADLINE', metadata: { is_submitted: true } })).toBe(true);
    expect(deadlineDone({ event_type: 'ASSIGNMENT_DEADLINE', metadata: { submission_status: 'SUBMITTED' } })).toBe(true);
    expect(deadlineDone({ event_type: 'ASSIGNMENT_DEADLINE', metadata: { submission_status: 'NOT_SUBMITTED' } })).toBe(false);
    expect(deadlineDone({ event_type: 'QUIZ_DEADLINE', metadata: { is_submitted: false } })).toBe(false);
    expect(deadlineDone({ event_type: 'QUIZ_DEADLINE' })).toBe(false);
    expect(deadlineDone({ event_type: 'CLASS_SESSION', metadata: { is_submitted: true } })).toBe(false);
  });
});
