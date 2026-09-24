import assert from 'node:assert/strict';
import test from 'node:test';
import { canManageQuestionBankItem, questionBankBulkSchema, questionBankQuerySchema, questionBankScopeWhere } from './question-bank.routes';
import { automaticQuestionBankTitle, ensureQuestionBankRevision, questionBankRevisionData } from '../modules/quiz/question-bank-sync.service';
import { Role } from '@prisma/client';

const courseId = '11111111-1111-4111-8111-111111111111';
const itemId = '22222222-2222-4222-8222-222222222222';

test('question bank query coerces pagination and validates filters', () => {
  const query = questionBankQuerySchema.parse({ course_id: courseId, limit: '24', type: 'HOTSPOT', difficulty: 'HARD' });
  assert.equal(query.limit, 24);
  assert.equal(query.sort, 'UPDATED_DESC');
  assert.equal(query.scope, 'available');
  assert.equal(questionBankQuerySchema.parse({ course_id: courseId, scope: 'mine' }).scope, 'mine');
  assert.equal(questionBankQuerySchema.safeParse({ course_id: courseId, scope: 'unknown' }).success, false);
  assert.equal(questionBankQuerySchema.safeParse({ course_id: courseId, limit: '101' }).success, false);
  assert.equal(questionBankQuerySchema.safeParse({ course_id: courseId, type: 'UNKNOWN' }).success, false);
});

test('question bank scopes separate owned and shared course items', () => {
  assert.deepEqual(questionBankScopeWhere('available', itemId), {});
  assert.deepEqual(questionBankScopeWhere('mine', itemId), { owner_id: itemId });
  assert.deepEqual(questionBankScopeWhere('shared', itemId), { owner_id: { not: itemId } });
});

test('shared question bank items remain read-only for instructors', () => {
  assert.equal(canManageQuestionBankItem(Role.INSTRUCTOR, 'owner', 'owner'), true);
  assert.equal(canManageQuestionBankItem(Role.INSTRUCTOR, 'viewer', 'owner'), false);
  assert.equal(canManageQuestionBankItem(Role.ADMIN, 'admin', 'owner'), true);
});

test('quiz questions create reusable bank snapshots with readable titles', () => {
  const question = {
    type: 'SINGLE_CHOICE' as const,
    content: '  Nội dung   câu hỏi rất rõ  ',
    options: [{ id: 'a', text: 'Đúng' }, { id: 'b', text: 'Sai' }],
    answer_key: { optionId: 'a' },
    points: 2,
  };
  assert.equal(automaticQuestionBankTitle('Quiz 1', question.content, 0), 'Nội dung câu hỏi rất rõ');
  assert.equal(automaticQuestionBankTitle('Quiz 1', '', 1), 'Quiz 1 – Câu 2');
  const revision = questionBankRevisionData(question, 1);
  assert.equal(revision.version, 1);
  assert.deepEqual(revision.answer_key, { optionId: 'a' });
});

test('quiz bank sync does not reuse a revision outside the target course', async () => {
  const question = {
    type: 'ESSAY' as const,
    content: 'Phân tích giải pháp',
    answer_key: {},
    grading_config: { mode: 'MANUAL' as const, rubric: [] },
    points: 1,
  };
  let created = false;
  const revisionId = await ensureQuestionBankRevision({
    question_Bank_Revisions: { findFirst: async () => null },
    question_Bank_Items: {
      create: async () => {
        created = true;
        return { revisions: [{ id: 'safe-revision' }] };
      },
    },
  } as any, {
    courseId,
    ownerId: itemId,
    quizTitle: 'Quiz',
    orderIndex: 0,
    question,
    existingRevisionId: 'foreign-revision',
  });
  assert.equal(created, true);
  assert.equal(revisionId, 'safe-revision');
});

test('question bank bulk actions require bounded ids and action data', () => {
  assert.equal(questionBankBulkSchema.safeParse({ course_id: courseId, ids: [itemId], action: 'ARCHIVE' }).success, true);
  assert.equal(questionBankBulkSchema.safeParse({ course_id: courseId, ids: [itemId], action: 'MOVE_TOPIC' }).success, false);
  assert.equal(questionBankBulkSchema.safeParse({ course_id: courseId, ids: [], action: 'SET_TAGS', tags: [] }).success, false);
});
