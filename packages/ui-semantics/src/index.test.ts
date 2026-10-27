import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ACCOUNT_STATUS_META,
  ASSESSMENT_META,
  ASSIGNMENT_STATUS_META,
  ATTEMPT_STATUS_META,
  CALENDAR_EVENT_META,
  COURSE_STATUS_META,
  NOTIFICATION_META,
  RISK_META,
  ROLE_META,
  TASK_PRIORITY_META,
  TASK_STATUS_META,
  TONE_HEX,
  WORKSPACE_ROLE_META,
  calendarEventMeta,
  dueLabel,
  dueUrgency,
  integrityRuleText,
  isStrongPassword,
  notificationMeta,
  passwordRules,
  riskMeta,
  roleMeta,
  videoRuleText,
} from './index';

// Giá trị enum trong packages/database/prisma/schema.prisma: bảng nào thiếu mục thì app sẽ hiện enum thô.
const PRISMA_ENUMS = {
  CalendarEventType: ['CLASS_SESSION', 'ASSIGNMENT_DEADLINE', 'QUIZ_DEADLINE', 'COURSE_EVENT'],
  AttemptStatus: ['IN_PROGRESS', 'AUTO_GRADING', 'PENDING_MANUAL', 'COMPLETED', 'FAILED'],
  CourseStatus: ['DRAFT', 'PUBLISHED', 'ARCHIVED'],
  Role: ['ADMIN', 'INSTRUCTOR', 'STUDENT'],
  TaskStatus: ['TODO', 'IN_PROGRESS', 'REVIEW', 'DONE'],
  TaskPriority: ['LOW', 'MEDIUM', 'HIGH', 'URGENT'],
  WorkspaceRole: ['OWNER', 'DEPUTY', 'MEMBER', 'MENTOR'],
  NotificationType: [
    'SYSTEM', 'AI_ALERT', 'REMINDER', 'CLASS', 'COURSE_ENROLLMENT', 'ASSIGNMENT_DUE', 'ASSIGNMENT_SUBMITTED', 'ASSIGNMENT_GRADED',
    'CLASS_SESSION_REMINDER', 'QUIZ_AVAILABLE', 'WORKSPACE_INVITE', 'WORKSPACE_JOIN_REQUEST', 'WORKSPACE_MEMBER_APPROVED',
    'TASK_ASSIGNED', 'MESSAGE_MENTION', 'MEETING_STARTED',
  ],
};

const TABLES: [string, Record<string, { label: string; tone: string }>, string[]][] = [
  ['calendar', CALENDAR_EVENT_META, PRISMA_ENUMS.CalendarEventType],
  ['attempt', ATTEMPT_STATUS_META, PRISMA_ENUMS.AttemptStatus],
  ['course', COURSE_STATUS_META, PRISMA_ENUMS.CourseStatus],
  ['role', ROLE_META, PRISMA_ENUMS.Role],
  ['task', TASK_STATUS_META, PRISMA_ENUMS.TaskStatus],
  ['priority', TASK_PRIORITY_META, PRISMA_ENUMS.TaskPriority],
  ['workspace role', WORKSPACE_ROLE_META, PRISMA_ENUMS.WorkspaceRole],
  ['notification', NOTIFICATION_META, PRISMA_ENUMS.NotificationType],
];

test('every Prisma enum value has a Vietnamese label and a known tone', () => {
  for (const [name, table, values] of TABLES) {
    assert.deepEqual(Object.keys(table).sort(), [...values].sort(), `${name} keys`);
    for (const value of values) {
      const meta = table[value];
      assert.ok(meta.label.trim().length > 0, `${name}.${value} label`);
      assert.notEqual(meta.label, value, `${name}.${value} shows the raw enum`);
      assert.ok(meta.tone in TONE_HEX, `${name}.${value} tone ${meta.tone}`);
    }
  }
});

test('agreed colours: calendar, late submissions and risk wording', () => {
  assert.equal(CALENDAR_EVENT_META.CLASS_SESSION.tone, 'violet');
  assert.equal(CALENDAR_EVENT_META.COURSE_EVENT.tone, 'info');
  assert.equal(ASSIGNMENT_STATUS_META.late.tone, 'orange');
  assert.notEqual(ASSIGNMENT_STATUS_META.late.tone, ASSIGNMENT_STATUS_META.todo.tone);
  assert.equal(RISK_META.MEDIUM.label, 'Cần theo dõi');
  assert.equal(RISK_META.LOW.label, 'Ổn định');
  assert.equal(ACCOUNT_STATUS_META.LOCKED.tone, 'danger');
});

test('unknown values fall back instead of crashing', () => {
  assert.equal(calendarEventMeta('SOMETHING_NEW'), CALENDAR_EVENT_META.COURSE_EVENT);
  assert.equal(calendarEventMeta(null), CALENDAR_EVENT_META.COURSE_EVENT);
  assert.equal(notificationMeta('NEW_TYPE'), NOTIFICATION_META.SYSTEM);
  assert.equal(riskMeta(undefined), RISK_META.NONE);
  assert.equal(roleMeta('GUEST').tone, 'neutral');
});

test('assessment weights add up to 100 for graded kinds', () => {
  assert.equal(ASSESSMENT_META.REGULAR.weight + ASSESSMENT_META.MIDTERM.weight + ASSESSMENT_META.FINAL.weight, 100);
  assert.equal(ASSESSMENT_META.PRACTICE.weight, 0);
});

test('due urgency buckets and labels', () => {
  const now = new Date('2026-10-27T10:00:00Z');
  const at = (hours: number) => new Date(now.getTime() + hours * 3_600_000);
  assert.equal(dueUrgency(at(-1), now), 'overdue');
  assert.equal(dueUrgency(at(5), now), 'urgent');
  assert.equal(dueUrgency(at(48), now), 'soon');
  assert.equal(dueUrgency(at(100), now), 'later');
  assert.equal(dueUrgency(null, now), 'later');
  assert.equal(dueLabel(at(5), now), 'Còn 5 giờ');
  assert.equal(dueLabel(at(-50), now), 'Quá hạn 2 ngày');
  assert.equal(dueLabel(null, now), 'Không có hạn');
});

test('rule texts stay short', () => {
  assert.ok(integrityRuleText(3).split(/\s+/).length <= 16);
  assert.match(integrityRuleText(0, 'app'), /^Rời ứng dụng/);
  assert.equal(videoRuleText(50), 'Không tua vượt · xem ≥50%');
});

test('password rules match the lms-api strong password regex', () => {
  const strong = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[!@#$%^&*()_+\-=\[\]{};':"\|,.<>\/?]).{8,}$/;
  for (const sample of ['Sinhvien@123456', 'abc', 'ABCDEFGH1!', 'Abcdefg1', 'Abc!1234', 'Abc 1234!x']) {
    assert.equal(isStrongPassword(sample), strong.test(sample), sample);
  }
  assert.equal(passwordRules('a').length, 5);
});
