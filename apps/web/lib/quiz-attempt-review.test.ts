import assert from 'node:assert/strict';
import test from 'node:test';
import { formatAttemptResponse, formatCorrectResponse, partitionAttemptAnswers } from './quiz-attempt-review.ts';

const choiceQuestion = {
  type: 'MULTIPLE_CHOICE',
  options: [
    { id: 'stable-a', text: 'Hà Nội' },
    { id: 'stable-b', text: 'Huế' },
    { id: 'stable-c', text: 'Đà Nẵng' },
  ],
  answer_key: { optionIds: ['stable-a', 'stable-c'] },
};

test('partitions all answers without losing their original question numbers', () => {
  const answers = [
    { final_score: 1, answer_payload: { optionId: 'a' }, question: choiceQuestion },
    { final_score: null, answer_payload: { text: 'Bài tự luận' }, question: { type: 'ESSAY' } },
    { final_score: 0, answer_payload: { optionId: 'b' }, question: choiceQuestion },
  ];

  const result = partitionAttemptAnswers(answers);

  assert.deepEqual(result.needsGrading.map((item) => item.questionNumber), [2]);
  assert.deepEqual(result.needsRetry.map((item) => item.questionNumber), []);
  assert.deepEqual(result.reviewed.map((item) => item.questionNumber), [1, 3]);
});

test('failed Code auto grading is separated from manual grading', () => {
  const result = partitionAttemptAnswers([
    { final_score: null, answer_payload: { code: 'int main() {}' }, question: { type: 'CODE' } },
    { final_score: null, answer_payload: { text: 'Bài tự luận' }, question: { type: 'ESSAY' } },
  ]);
  assert.deepEqual(result.needsRetry.map((item) => item.questionNumber), [1]);
  assert.deepEqual(result.needsGrading.map((item) => item.questionNumber), [2]);
});

test('formats stable option IDs as readable choice text for student and correct answers', () => {
  assert.equal(formatAttemptResponse({
    final_score: 1,
    answer_payload: { optionIds: ['stable-a', 'stable-c'] },
    question: choiceQuestion,
  }), 'Hà Nội, Đà Nẵng');
  assert.equal(formatCorrectResponse(choiceQuestion), 'Hà Nội, Đà Nẵng');
});

test('formats true-false values and empty responses for review', () => {
  assert.equal(formatAttemptResponse({
    final_score: 1,
    answer_payload: { value: true },
    question: { type: 'TRUE_FALSE' },
  }), 'Đúng');
  assert.equal(formatAttemptResponse({
    final_score: 0,
    answer_payload: null,
    question: { type: 'SINGLE_CHOICE' },
  }), 'Không trả lời');
});

test('formats Likert score maps as readable standard answers instead of JSON', () => {
  assert.equal(formatCorrectResponse({
    type: 'LIKERT',
    interaction_config: {
      statements: [{ id: 's1', text: 'Nội dung rõ ràng' }],
      levels: [{ id: 'no', text: 'Không đồng ý' }, { id: 'yes', text: 'Đồng ý' }],
    },
    answer_key: { scores: { s1: { no: 0, yes: 1 } } },
  }), 'Nội dung rõ ràng: Đồng ý');
});
