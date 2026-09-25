import assert from 'node:assert/strict';
import test from 'node:test';
import { chooseQuestionIds, selectedQuestions } from './quiz-delivery.service';
import { buildQuizVersionSnapshot } from './quiz-version.service';

const questions = Array.from({ length: 10 }, (_, index) => ({ id: `q${index}`, content: `Question ${index}`, points: index + 1, order_index: index, is_active: true }));

test('a random subset is stable once its IDs are saved on the attempt', () => {
  const snapshot = buildQuizVersionSnapshot({ title: 'Pool', shuffle_questions: false, question_limit: 5, questions });
  const ids = chooseQuestionIds(snapshot, () => 0);
  assert.equal(ids.length, 5);
  assert.equal(new Set(ids).size, 5);
  assert.notDeepEqual(ids, questions.slice(0, 5).map((question) => question.id));
  assert.deepEqual(selectedQuestions(snapshot.questions, ids).map((question) => question.id), ids);
  assert.deepEqual(selectedQuestions(snapshot.questions, ids).map((question) => question.id), ids);
});

test('shuffle changes order while legacy attempts retain the full question pool', () => {
  const snapshot = buildQuizVersionSnapshot({ title: 'Pool', shuffle_questions: true, questions });
  assert.notDeepEqual(chooseQuestionIds(snapshot, () => 0), questions.map((question) => question.id));
  assert.deepEqual(selectedQuestions(snapshot.questions, []).map((question) => question.id), questions.map((question) => question.id));
});
