import assert from 'node:assert/strict';
import test from 'node:test';
import { copiedQuizSetupPath } from './quiz-template-copy.ts';

test('using an XML template opens the new-quiz settings step with the copied draft', () => {
  assert.equal(copiedQuizSetupPath('course-id', 'draft-id'), '/courses/course-id/quizzes/new?draftId=draft-id');
});
