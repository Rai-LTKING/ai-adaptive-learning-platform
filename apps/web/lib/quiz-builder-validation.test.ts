import assert from 'node:assert/strict';
import test from 'node:test';
import { createEmptyQuestion } from './quiz-types.ts';
import { validateQuizBuilderStep, validateQuizQuestions, validateQuizSettings } from './quiz-builder-validation.ts';

const validSettings = {
  title: 'Quiz chương 1', timeLimit: 15, passPercentage: 60,
  startDate: '2026-01-01T08:00', dueDate: '2026-01-02T08:00', maxAttempts: 1,
};

test('settings validation blocks incomplete and inverted schedules', () => {
  assert.deepEqual(validateQuizSettings(validSettings), []);
  const issues = validateQuizSettings({ ...validSettings, title: 'a', timeLimit: 0, startDate: validSettings.dueDate, dueDate: validSettings.startDate });
  assert.ok(issues.some((issue) => issue.includes('Tiêu đề')));
  assert.ok(issues.some((issue) => issue.includes('Thời gian làm bài')));
  assert.ok(issues.some((issue) => issue.includes('sau thời gian mở')));
});

test('result release schedule and random question limit are validated', () => {
  assert.ok(validateQuizSettings({ ...validSettings, resultVisibility: 'AFTER_DUE_DATE', dueDate: '' }).some((issue) => issue.includes('hạn đóng')));
  assert.ok(validateQuizSettings({ ...validSettings, questionLimit: 0 }).some((issue) => issue.includes('Số câu ra đề')));
  assert.ok(validateQuizBuilderStep(3, { ...validSettings, questionLimit: 2 }, [createEmptyQuestion()]).some((issue) => issue.includes('vượt quá')));
});

test('question validation requires content, completed choices and answer references', () => {
  assert.ok(validateQuizQuestions([createEmptyQuestion()]).some((issue) => issue.includes('chưa có nội dung')));
  const question = createEmptyQuestion();
  question.content = 'Chọn đáp án đúng';
  assert.ok(validateQuizQuestions([question]).some((issue) => issue.includes('lựa chọn chưa có nội dung')));
  question.options = [{ id: 'a', text: 'Một' }, { id: 'b', text: 'Hai' }];
  question.answer_key = { optionId: 'missing' };
  assert.ok(validateQuizQuestions([question]).some((issue) => issue.includes('không còn tồn tại')));
  question.answer_key = { optionId: 'a' };
  assert.deepEqual(validateQuizQuestions([question]), []);
});

test('forward step validation checks only the prerequisite step', () => {
  const question = createEmptyQuestion('ESSAY');
  question.content = 'Trình bày giải pháp';
  assert.deepEqual(validateQuizBuilderStep(1, validSettings, []), []);
  assert.deepEqual(validateQuizBuilderStep(2, validSettings, [question]), []);
  assert.ok(validateQuizBuilderStep(3, { ...validSettings, title: '' }, [question]).length > 0);
});

test('ordering validation uses one actionable Vietnamese message', () => {
  const question = createEmptyQuestion('ORDERING');
  question.content = 'Sắp xếp quy trình';
  question.interaction_config.items = [{ id: 'step-1', text: 'Bước một' }];
  question.answer_key = { order: ['step-1'] };

  const issues = validateQuizQuestions([question]);
  assert.deepEqual(issues, ['Câu 1: cần ít nhất 2 mục để sắp xếp.']);
});

test('scored Likert questions require a standard level for every statement', () => {
  const question = createEmptyQuestion('LIKERT');
  question.content = 'Đánh giá các phát biểu';
  question.grading_config = { scored: true };
  question.interaction_config = {
    statements: [{ id: 's1', text: 'Phát biểu 1' }],
    levels: [{ id: 'no', text: 'Không đồng ý' }, { id: 'yes', text: 'Đồng ý' }],
  };
  question.answer_key = { scores: {} };

  assert.ok(validateQuizQuestions([question]).some((issue) => issue.includes('chưa chọn đáp án chuẩn')));
  question.answer_key = { scores: { s1: { no: 0, yes: 1 } } };
  assert.deepEqual(validateQuizQuestions([question]), []);
});
