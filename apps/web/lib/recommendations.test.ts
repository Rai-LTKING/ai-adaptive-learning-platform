import assert from 'node:assert/strict';
import test from 'node:test';
import { applyRecommendationsUpdate, recommendationTarget, type Recommendation } from './recommendations.ts';

function rec(id: string, course: string, score: number, extra: Partial<Recommendation> = {}): Recommendation {
  return {
    id, course_id: course, reason_code: 'NEXT', item_type: 'LESSON', item_id: `lesson-${id}`, score, reasoning: '', payload: {},
    status: 'PENDING', created_at: '2026-10-20T00:00:00Z', expires_at: null, accepted_at: null, ...extra,
  };
}

test('targets map to the page that does the work', () => {
  assert.deepEqual(recommendationTarget(rec('a', 'c1', 1)), { kind: 'lesson', lessonId: 'lesson-a', href: '/courses/c1/learn?lessonId=lesson-a' });
  assert.equal(recommendationTarget(rec('b', 'c1', 1, { item_type: 'ASSIGNMENT', item_id: 'as1' })).href, '/courses/c1?tab=tasks&action=submit&assignmentId=as1');
  assert.equal(recommendationTarget(rec('c', 'c1', 1, { item_type: 'QUIZ', item_id: 'q1' })).href, '/courses/c1/quiz/q1');
  const material = rec('d', 'c1', 1, { item_type: 'MATERIAL', item_id: 'm1', payload: { material: { file_url: '/uploads/a.pdf', page: 12 } } });
  assert.equal(recommendationTarget(material).href, '/uploads/a.pdf#page=12');
  assert.equal(recommendationTarget(rec('e', 'c1', 1, { item_type: 'MATERIAL', item_id: 'm2' })).kind, 'none');
  assert.deepEqual(recommendationTarget(rec('f', 'c1', 1, { item_type: 'PRACTICE', item_id: 't1', payload: { topic_id: 't1' } })),
    { kind: 'practice', topicId: 't1', lessonId: null, href: '/courses/c1/learn?practiceTopic=t1' });
  assert.equal(recommendationTarget(rec('g', 'c1', 1, { item_type: 'PRACTICE', item_id: 'l9', payload: { topic_id: null, lesson_id: 'l9' } })).href, '/courses/c1/learn?practiceLesson=l9');
  assert.deepEqual(recommendationTarget(rec('h', 'c1', 1, { item_type: 'FLASHCARDS', item_id: 'c1' })), { kind: 'flashcards', href: '/courses/c1/learn?reviewCards=1' });
});

test('course scope replaces the list and ignores other courses', () => {
  const update = { course_id: 'c1', items: [rec('n', 'c1', 0.4)], updated_at: '2026-10-20T10:00:00Z' };
  assert.deepEqual(applyRecommendationsUpdate([rec('a', 'c1', 0.9)], update, {}, { courseId: 'c1', limit: 5 })?.items.map((i) => i.id), ['n']);
  assert.equal(applyRecommendationsUpdate([], { ...update, course_id: 'c2' }, {}, { courseId: 'c1', limit: 5 }), null);
});

test('all-courses scope merges by course, re-sorts and drops stale events', () => {
  const current = [rec('a', 'c1', 0.9), rec('b', 'c2', 0.5), rec('c', 'c1', 0.2)];
  const result = applyRecommendationsUpdate(current, { course_id: 'c1', items: [rec('x', 'c1', 0.3)], updated_at: '2026-10-20T10:00:00Z' }, {}, { limit: 5 });
  assert.deepEqual(result?.items.map((i) => i.id), ['b', 'x']);
  const stale = applyRecommendationsUpdate(result!.items, { course_id: 'c1', items: [], updated_at: '2026-10-20T09:00:00Z' }, result!.versions, { limit: 5 });
  assert.equal(stale, null);
});
