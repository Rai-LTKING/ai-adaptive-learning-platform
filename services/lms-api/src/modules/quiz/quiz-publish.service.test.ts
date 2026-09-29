import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultQuestionContract, QUESTION_TYPES } from '@khoaluanlms/quiz-domain';
import { validateQuestionsForPublish } from './quiz-publish.service';

test('accepts valid contracts for all 18 question types', () => {
  const questions = QUESTION_TYPES.map((type, index) => {
    const contract = defaultQuestionContract(type) as any;
    if (type === 'MULTIPLE_CHOICE') contract.answerKey.optionIds = ['A'];
    if (type === 'CODE') contract.grading.testCases[0].expectedOutput = 'sample output';
    return {
      id: `question-${index}`,
      type,
      content: `Question ${index + 1}`,
      options: contract.interaction.options || [],
      interaction_config: contract.interaction,
      answer_key: contract.answerKey,
      grading_config: contract.grading,
    };
  });
  assert.deepEqual(validateQuestionsForPublish(questions), []);
});

test('reports the question number and invalid field before publication', () => {
  const issues = validateQuestionsForPublish([{
    id: 'broken-question',
    type: 'SINGLE_CHOICE',
    content: 'Incomplete choice',
    options: [{ id: 'A', text: 'Only one' }],
    interaction_config: {},
    answer_key: { optionId: 'A' },
    grading_config: {},
  }]);
  assert.equal(issues[0].questionId, 'broken-question');
  assert.equal(issues[0].questionNumber, 1);
  assert.match(issues[0].path, /options/);
});

test('keeps legacy MCQ publishable through the adapter', () => {
  const issues = validateQuestionsForPublish([{
    id: 'legacy',
    type: 'MCQ',
    content: 'Legacy question',
    options: ['First', 'Second'],
    interaction_config: {},
    answer_key: { optionId: 'A' },
    grading_config: {},
  }]);
  assert.deepEqual(issues, []);
});
