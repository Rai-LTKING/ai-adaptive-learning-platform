import assert from 'node:assert/strict';
import test from 'node:test';
import { questionBankBulkSchema, questionBankQuerySchema } from './question-bank.routes';

const courseId = '11111111-1111-4111-8111-111111111111';
const itemId = '22222222-2222-4222-8222-222222222222';

test('question bank query coerces pagination and validates filters', () => {
  const query = questionBankQuerySchema.parse({ course_id: courseId, limit: '24', type: 'HOTSPOT', difficulty: 'HARD' });
  assert.equal(query.limit, 24);
  assert.equal(query.sort, 'UPDATED_DESC');
  assert.equal(questionBankQuerySchema.safeParse({ course_id: courseId, limit: '101' }).success, false);
  assert.equal(questionBankQuerySchema.safeParse({ course_id: courseId, type: 'UNKNOWN' }).success, false);
});

test('question bank bulk actions require bounded ids and action data', () => {
  assert.equal(questionBankBulkSchema.safeParse({ course_id: courseId, ids: [itemId], action: 'ARCHIVE' }).success, true);
  assert.equal(questionBankBulkSchema.safeParse({ course_id: courseId, ids: [itemId], action: 'MOVE_TOPIC' }).success, false);
  assert.equal(questionBankBulkSchema.safeParse({ course_id: courseId, ids: [], action: 'SET_TAGS', tags: [] }).success, false);
});
