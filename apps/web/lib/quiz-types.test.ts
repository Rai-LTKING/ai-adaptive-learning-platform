import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createEmptyQuestion,
  normalizeQuestionDraft,
  questionNeedsOptions,
  serializeQuestionDraft,
} from './quiz-types';

test('createEmptyQuestion provides compatible defaults for answer modes', () => {
  assert.deepEqual(createEmptyQuestion('SINGLE_CHOICE').answer_key, { optionId: 'A' });
  assert.deepEqual(createEmptyQuestion('MULTIPLE_CHOICE').answer_key, { optionIds: [] });
  assert.deepEqual(createEmptyQuestion('TRUE_FALSE').answer_key, { value: 'true' });
  assert.deepEqual(createEmptyQuestion('ESSAY').answer_key, {});
});

test('normalizeQuestionDraft converts legacy MCQ and object options', () => {
  const actual = normalizeQuestionDraft({
    type: 'MCQ',
    content: 'Thủ đô Việt Nam?',
    options: [{ id: 'A', text: 'Hà Nội' }, { id: 'B', text: 'Huế' }],
    answer_key: { optionId: 'A' },
    points: 2,
  });

  assert.equal(actual.type, 'SINGLE_CHOICE');
  assert.deepEqual(actual.options, ['Hà Nội', 'Huế']);
  assert.equal(actual.correct_answer, 'A');
  assert.equal(actual.points, 2);
});

test('serializeQuestionDraft preserves structured grading and taxonomy', () => {
  const draft = normalizeQuestionDraft({
    type: 'MULTIPLE_CHOICE',
    content: 'Chọn đáp án đúng',
    options: ['Một', 'Hai', 'Ba'],
    answer_key: { optionIds: ['A', 'C'] },
    interaction_config: { optionImages: { 1: 'https://example.com/two.png' } },
    grading_config: { partialCredit: true },
    topic_id: 'topic-id',
  });

  const actual = serializeQuestionDraft(draft, 3);

  assert.deepEqual(actual.options, [
    { id: 'A', text: 'Một', imageUrl: undefined },
    { id: 'B', text: 'Hai', imageUrl: 'https://example.com/two.png' },
    { id: 'C', text: 'Ba', imageUrl: undefined },
  ]);
  assert.deepEqual(actual.answer_key, { optionIds: ['A', 'C'] });
  assert.deepEqual(actual.grading_config, { partialCredit: true });
  assert.equal(actual.topic_id, 'topic-id');
  assert.equal(actual.order_index, 3);
});

test('questionNeedsOptions only marks option-based interactions', () => {
  assert.equal(questionNeedsOptions('SINGLE_CHOICE'), true);
  assert.equal(questionNeedsOptions('IMAGE_CHOICE'), true);
  assert.equal(questionNeedsOptions('ESSAY'), false);
  assert.equal(questionNeedsOptions('CODE'), false);
});
