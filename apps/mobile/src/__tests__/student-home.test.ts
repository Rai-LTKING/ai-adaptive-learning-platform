import { dueLabel, dueUrgency, firstName, formatMinutes, formatScore, parseServerDate, relativeTime } from '@/lib/format';
import { learningStreak, mergeDaily, minutesOn, pickHeroRecommendation, studyAdvice, vnToday } from '@/lib/learning-stats';
import { groupByDay } from '@/lib/notification-groups';
import { recommendationHref, recommendationTitle } from '@/lib/recommendations';
import { eventHref } from '@/components/calendar/AgendaRow';
import * as db from '@/mocks/data';
import { filterCourses } from '@/services/courses';
import type { AppNotification, Recommendation } from '@/types/domain';

const NOW = new Date('2026-10-26T10:00:00Z');

describe('vnToday', () => {
  it('rolls over at midnight Vietnam time, not UTC', () => {
    expect(vnToday(Date.parse('2026-10-26T16:59:00Z'))).toBe('2026-10-26');
    expect(vnToday(Date.parse('2026-10-26T17:00:00Z'))).toBe('2026-10-27');
  });
});

describe('format', () => {
  it('reads ai-service timestamps without a zone as UTC', () => {
    expect(parseServerDate('2026-10-26T08:00:00')?.toISOString()).toBe('2026-10-26T08:00:00.000Z');
    expect(parseServerDate('2026-10-26T08:00:00+07:00')?.toISOString()).toBe('2026-10-26T01:00:00.000Z');
    expect(parseServerDate('nope')).toBeNull();
  });

  it('describes deadlines in plain Vietnamese', () => {
    expect(dueLabel('2026-10-27T06:00:00Z', NOW)).toBe('Còn 20 giờ');
    expect(dueLabel('2026-10-29T10:00:00Z', NOW)).toBe('Còn 3 ngày');
    expect(dueLabel('2026-10-24T10:00:00Z', NOW)).toBe('Quá hạn 2 ngày');
    expect(dueUrgency('2026-10-26T20:00:00Z', NOW)).toBe('urgent');
    expect(dueUrgency('2026-10-28T20:00:00Z', NOW)).toBe('soon');
    expect(dueUrgency('2026-10-20T20:00:00Z', NOW)).toBe('overdue');
  });

  it('formats relative times, minutes, scores and names', () => {
    expect(relativeTime('2026-10-26T09:58:00Z', NOW)).toBe('2 phút trước');
    expect(relativeTime('2026-10-26T09:59:40Z', NOW)).toBe('vừa xong');
    expect(formatMinutes(45)).toBe('45 phút');
    expect(formatMinutes(130)).toBe('2 giờ 10 phút');
    expect(formatScore(7.75)).toBe('7,75');
    expect(formatScore(null)).toBe('—');
    expect(firstName('TS. Nguyễn Thị Lan')).toBe('Lan');
  });
});

describe('learning stats', () => {
  const day = (offset: number) => new Date(Date.UTC(2026, 9, 26 + offset)).toISOString().slice(0, 10);

  it('counts consecutive active days, tolerating an unfinished today', () => {
    const series = [day(-3), day(-2), day(-1)].map((date) => ({ date, active_minutes: 10 }));
    expect(learningStreak(series, day(0))).toBe(3);
    expect(learningStreak([...series, { date: day(0), active_minutes: 5 }], day(0))).toBe(4);
    expect(learningStreak([{ date: day(-3), active_minutes: 10 }], day(0))).toBe(0);
  });

  it('merges minutes from several courses', () => {
    const merged = mergeDaily([[{ date: day(0), active_minutes: 10 }], [{ date: day(0), active_minutes: 5 }, { date: day(-1), active_minutes: 7 }]]);
    expect(merged).toEqual([{ date: day(-1), active_minutes: 7 }, { date: day(0), active_minutes: 15 }]);
    expect(minutesOn(merged, day(0))).toBe(15);
  });

  it('puts deadlines first in the hero card', () => {
    const items = db.recommendations as Recommendation[];
    expect(pickHeroRecommendation([items[2], items[1], items[0]])?.reason_code).toBe('DEADLINE');
    expect(pickHeroRecommendation([])).toBeNull();
  });

  it('gives encouraging advice without raw risk numbers', () => {
    expect(studyAdvice(null)).toMatch(/bắt đầu/i);
    expect(studyAdvice({ engagement_score: 40, progress_percentage: 20, expected_progress: 45, active_days_14d: 6 })).toMatch(/chậm hơn lộ trình khoảng 25%/);
    expect(studyAdvice({ engagement_score: 80, progress_percentage: 60, expected_progress: 55, active_days_14d: 12 })).toMatch(/rất đều/);
    expect(studyAdvice({ engagement_score: 10, progress_percentage: 0, expected_progress: 100, active_days_14d: 0 }, 'Trí Tuệ Nhân Tạo')).toBe(
      'Ở khóa “Trí Tuệ Nhân Tạo”, bạn đang chậm hơn lộ trình khoảng 100%. Thử dành thêm 20 phút mỗi ngày trong tuần này nhé.',
    );
  });
});

describe('recommendation routing', () => {
  const base = { course_id: 'c1', payload: {} };
  it('routes every item type to a mobile screen', () => {
    expect(recommendationHref({ ...base, item_type: 'LESSON', item_id: 'l1' })).toBe('/lesson/l1?courseId=c1');
    expect(recommendationHref({ ...base, item_type: 'ASSIGNMENT', item_id: 'a1' })).toBe('/assignment/a1');
    expect(recommendationHref({ ...base, item_type: 'QUIZ', item_id: 'q1' })).toBe('/quiz/q1?courseId=c1');
    expect(recommendationHref({ ...base, item_type: 'PRACTICE', item_id: 'l1', payload: { topic_id: 't1' } })).toBe('/practice/new?courseId=c1&topicId=t1');
    expect(recommendationHref({ ...base, item_type: 'PRACTICE', item_id: 'l1' })).toBe('/practice/new?courseId=c1&lessonId=l1');
    expect(recommendationHref({ ...base, item_type: 'FLASHCARDS', item_id: 'c1' })).toBe('/flashcards?courseId=c1');
    expect(recommendationHref({ ...base, item_type: 'MATERIAL', item_id: 'm1' })).toBeNull();
  });

  it('builds a short title', () => {
    expect(recommendationTitle({ reason_code: 'REMEDIATE', payload: { topic_name: 'React' }, reasoning: '' })).toBe('Ôn lại: React');
    expect(recommendationTitle({ reason_code: 'REVIEW_FLASHCARDS', payload: { due: 4 }, reasoning: '' })).toBe('4 thẻ ghi nhớ đến hạn');
  });

  it('routes calendar events to their screen', () => {
    expect(eventHref({ event_type: 'ASSIGNMENT_DEADLINE', assignment_id: 'a1', course_id: 'c1' })).toBe('/assignment/a1');
    expect(eventHref({ event_type: 'QUIZ_DEADLINE', quiz_id: 'q1', course_id: 'c1' })).toBe('/quiz/q1?courseId=c1');
    expect(eventHref({ event_type: 'CLASS_SESSION', meeting_url: 'https://meet.jit.si/room-1', course_id: 'c1' })).toBe('/meeting/room-1');
    expect(eventHref({ id: 'e1', event_type: 'CLASS_SESSION', meeting_url: 'https://meet.jit.si/room-1', course_id: 'c1' })).toBe('/meeting/room-1?eventId=e1');
    expect(eventHref({ event_type: 'COURSE_EVENT', course_id: 'c1' })).toBe('/course/c1?tab=calendar');
  });
});

describe('notifications & catalog', () => {
  it('groups notifications by day', () => {
    const make = (id: string, created_at: string) => ({ id, created_at }) as AppNotification;
    const groups = groupByDay([make('a', '2026-10-26T08:00:00Z'), make('b', '2026-10-25T08:00:00Z'), make('c', '2026-10-01T08:00:00Z')], NOW);
    expect(groups.map((g) => [g.title, g.data.map((n) => n.id)])).toEqual([
      ['Hôm nay', ['a']],
      ['Hôm qua', ['b']],
      ['Trước đó', ['c']],
    ]);
  });

  it('filters the published catalogue by text, level and category', () => {
    expect(filterCourses(db.courses, {}).every((c) => c.status === 'PUBLISHED')).toBe(true);
    expect(filterCourses(db.courses, { search: 'dữ liệu' }).map((c) => c.id)).toEqual(['c-ds']);
    expect(filterCourses(db.courses, { level: 'ADVANCED' }).map((c) => c.id)).toEqual(['c-se']);
    expect(filterCourses(db.courses, { category_id: 'cat-web' }).map((c) => c.id)).toEqual(['c-web']);
    expect(filterCourses(db.courses, { search: 'IT4409' }).map((c) => c.id)).toEqual(['c-web']);
  });
});
