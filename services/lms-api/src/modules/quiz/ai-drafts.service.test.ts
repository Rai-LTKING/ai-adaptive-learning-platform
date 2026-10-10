import assert from 'node:assert/strict';
import test from 'node:test';
import { selectAiDraftQuestions } from './ai-drafts.service';

const single = {
  type: 'SINGLE_CHOICE', content: 'Dạng chuẩn nào loại bỏ phụ thuộc bắc cầu?', options: [{ id: 'A', text: '2NF' }, { id: 'B', text: '3NF' }, { id: 'C', text: '1NF' }],
  answer_key: { optionId: 'B' }, grading_config: {}, interaction_config: {}, explanation: 'Định nghĩa 3NF.', points: 1, difficulty: 'MEDIUM', bloom_level: 'UNDERSTAND',
  ai_source: { title: 'slide.pdf', page: 3 },
};

test('selects chosen questions, keeps the AI source and skips ones already inserted', () => {
  const content = { questions: [single, { ...single, content: 'Câu thứ hai về khóa chính là gì?' }, single], inserted: [2] };
  const result = selectAiDraftQuestions(content, [1, 2, 9]);
  assert.deepEqual(result.accepted.map((item) => item.index), [1]);
  assert.deepEqual(result.skipped, [2]);
  assert.deepEqual(result.accepted[0].source, { title: 'slide.pdf', page: 3 });
  assert.equal(result.accepted[0].input.type, 'SINGLE_CHOICE');
});

test('re-validates every question with the shared question contract', () => {
  const broken = { ...single, answer_key: {} };
  const empty = { ...single, content: '' };
  const result = selectAiDraftQuestions({ questions: [single, broken, empty] });
  assert.deepEqual(result.accepted.map((item) => item.index), [0]);
  assert.deepEqual(result.rejected.map((item) => item.index), [1, 2]);
  assert.match(result.rejected[0].reason, /answerKey/);
});
