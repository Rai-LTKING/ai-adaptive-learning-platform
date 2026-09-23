import assert from 'node:assert/strict';
import test from 'node:test';
import { defaultQuestionContract, legacyAnswerKey, legacyCorrectAnswer, normalizeQuestionType, QUESTION_TYPES, questionContractSchema } from './index';

test('defines editor defaults for all 18 question types', () => {
  assert.equal(QUESTION_TYPES.length, 18);
  for (const type of QUESTION_TYPES) {
    assert.equal(defaultQuestionContract(type).type, type);
  }
  assert.equal(questionContractSchema.safeParse(defaultQuestionContract('MULTIPLE_CHOICE')).success, false);
});

test('normalizes MCQ and legacy answer formats', () => {
  assert.equal(normalizeQuestionType('MCQ'), 'SINGLE_CHOICE');
  assert.deepEqual(legacyAnswerKey('MCQ', 'Hai', ['Một', 'Hai']), { optionId: 'B' });
  assert.deepEqual(legacyAnswerKey('MULTIPLE_CHOICE', 'A,C', ['Một', 'Hai', 'Ba']), { optionIds: ['A', 'C'] });
  assert.deepEqual(legacyAnswerKey('MCQ', 'B', [{ id: 'stable-one', text: 'Một' }, { id: 'stable-two', text: 'Hai' }]), { optionId: 'stable-two' });
  assert.deepEqual(legacyAnswerKey('MULTIPLE_CHOICE', 'A,C', [{ id: 'one', text: 'Một' }, { id: 'two', text: 'Hai' }, { id: 'three', text: 'Ba' }]), { optionIds: ['one', 'three'] });
  assert.equal(legacyCorrectAnswer({ optionIds: ['A', 'C'] }), 'A,C');
});

test('rejects mismatched structured contracts', () => {
  const invalid = defaultQuestionContract('NUMERIC') as any;
  invalid.answerKey.value = 'not-a-number';
  assert.equal(questionContractSchema.safeParse(invalid).success, false);
});
