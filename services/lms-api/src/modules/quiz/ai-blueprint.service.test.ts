import assert from 'node:assert/strict';
import test from 'node:test';
import { QUESTION_TYPES } from '@khoaluanlms/quiz-domain';
import { readBlueprintProposal, resolveBlueprintRows, resolveQuestionTags, uniqueCode } from './ai-blueprint.service';

const T1 = '11111111-1111-4111-8111-111111111111';
const Q1 = '22222222-2222-4222-8222-222222222222';
const NEW_TOPIC = '33333333-3333-4333-8333-333333333333';

const proposal = {
  title: 'Ma trận – Giữa kỳ',
  topics: [{ key: 'T1', id: T1, code: 'C1', name: 'SQL', new: false }, { key: 'N1', id: null, code: null, name: 'Giao dịch', new: true }],
  outcomes: [],
  rows: [
    { topic: 'T1', outcome: null, bloom_level: 'APPLY', difficulty: 'MEDIUM', question_type: null, target_count: 2, points_per_question: 1 },
    { topic: 'N1', outcome: 'O9', bloom_level: 'WRONG', difficulty: 'HARD', question_type: 'NOT_A_TYPE', target_count: 1, points_per_question: 2 },
  ],
  questions: [{ id: Q1, number: 1, topic: 'N1', outcome: null, bloom: 'APPLY', difficulty: 'HARD' }],
};

test('reads a proposal leniently and rejects junk', () => {
  const parsed = readBlueprintProposal(proposal);
  assert.ok(parsed);
  assert.equal(parsed.rows[1].bloom_level, null);
  assert.equal(readBlueprintProposal({ rows: [] }), null);
  assert.equal(readBlueprintProposal(null), null);
});

test('maps temporary keys to ids; unknown keys and types become "all"', () => {
  const parsed = readBlueprintProposal(proposal)!;
  const maps = { topics: new Map([['T1', T1], ['N1', NEW_TOPIC]]), outcomes: new Map<string, string>() };
  const rows = resolveBlueprintRows(parsed, maps, QUESTION_TYPES);
  assert.deepEqual(rows.map((row) => [row.topic_id, row.learning_outcome_id, row.question_type]), [[T1, null, null], [NEW_TOPIC, null, null]]);
  assert.deepEqual(resolveQuestionTags(parsed, maps), [{ id: Q1, number: 1, topic_id: NEW_TOPIC, learning_outcome_id: null, bloom_level: 'APPLY', difficulty: 'HARD' }]);
});

test('unique codes keep the AI suggestion when free', () => {
  const taken = new Set(['c1', 'clo1']);
  assert.equal(uniqueCode('C7', 'C', taken), 'C7');
  assert.equal(uniqueCode('c1', 'C', taken), 'C2');
  assert.equal(uniqueCode(null, 'C', taken), 'C3');
  assert.equal(uniqueCode('CLO1', 'CLO', taken), 'CLO2');
});
