import assert from 'node:assert/strict';
import test from 'node:test';
import { buildQuizVersionSnapshot, isAnswerKeyCompatible, parseQuizVersionSnapshot } from './quiz-version.service';

test('quiz version snapshot preserves stable option ids and multiline content', () => {
  const snapshot = buildQuizVersionSnapshot({
    title: 'Quiz', time_limit: 20, pass_percentage: 60, quiz_type: 'REGULAR', shuffle_options: true,
    questions: [{
      id: 'question-1', type: 'MCQ', content: 'Line 1\nLine 2', options: [
        { id: 'answer-red', text: 'Red\nanswer' },
        { id: 'answer-blue', text: 'Blue' },
      ], answer_key: { optionId: 'answer-red' }, grading_config: {}, interaction_config: {},
      correct_answer: 'answer-red', explanation: null, points: 2, order_index: 0, is_active: true,
    }],
  });
  assert.equal(snapshot.questions[0].type, 'SINGLE_CHOICE');
  assert.equal(snapshot.questions[0].options[0].id, 'answer-red');
  assert.equal(snapshot.questions[0].options[0].text, 'Red\nanswer');
  assert.equal(parseQuizVersionSnapshot(snapshot)?.settings.shuffle_options, true);
});

test('quiz version snapshot excludes inactive questions', () => {
  const snapshot = buildQuizVersionSnapshot({ title: 'Quiz', questions: [
    { id: 'active', content: 'A', options: [], order_index: 1, is_active: true },
    { id: 'removed', content: 'B', options: [], order_index: 0, is_active: false },
  ] });
  assert.deepEqual(snapshot.questions.map((question) => question.id), ['active']);
  assert.equal(parseQuizVersionSnapshot({ schemaVersion: 2, settings: {}, questions: [] }), null);
});

test('answer-key corrections only apply when referenced IDs exist in the attempt version', () => {
  const snapshot = buildQuizVersionSnapshot({
    title: 'Stable IDs',
    time_limit: 10,
    pass_percentage: 60,
    quiz_type: 'REGULAR',
    shuffle_options: true,
    questions: [{
      id: 'question-1', content: 'Pick one', type: 'SINGLE_CHOICE',
      options: [{ id: 'old-a', text: 'A' }, { id: 'old-b', text: 'B' }],
      answer_key: { optionId: 'old-a' }, points: 1, order_index: 0,
    }],
  });
  assert.equal(isAnswerKeyCompatible(snapshot.questions[0], { optionId: 'old-b' }), true);
  assert.equal(isAnswerKeyCompatible(snapshot.questions[0], { optionId: 'new-option' }), false);
});
