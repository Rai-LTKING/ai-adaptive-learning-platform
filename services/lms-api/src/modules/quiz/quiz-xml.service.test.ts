import assert from 'node:assert/strict';
import test from 'node:test';
import { buildQuizPackageXml, parseQuizPackageXml, QuizPackageDocument } from './quiz-xml.service';

const fixture: QuizPackageDocument = {
  schemaVersion: '1.0',
  metadata: { id: 'quiz-1', title: 'OOP & Java <Cơ bản>', author: 'Lecturer' },
  settings: { timeLimit: 30, passPercentage: 60 },
  blueprint: { title: 'Ma trận OOP', rows: [{ topicCode: 'OOP', bloomLevel: 'APPLY', targetCount: 1, pointsPerQuestion: 2 }] },
  questions: [{
    id: 'q-1',
    type: 'IMAGE_CHOICE',
    orderIndex: 0,
    points: 2,
    content: 'Chọn hình đúng',
    contentBlocks: [{ id: 'b-1', type: 'text', text: 'Chọn <hình> đúng' }],
    options: [{ id: 'A', text: 'A', imageUrl: 'https://example.edu/a.png' }],
    answerKey: { optionId: 'A' },
    gradingConfig: { partialCredit: false },
  }],
  media: [],
};

test('quiz package XML round-trips structured questions and answer keys', () => {
  const xml = buildQuizPackageXml(fixture);
  const parsed = parseQuizPackageXml(xml);
  assert.equal(parsed.metadata.title, fixture.metadata.title);
  assert.equal(parsed.questions.length, 1);
  assert.equal(parsed.questions[0].content, 'Chọn hình đúng');
  assert.deepEqual(parsed.questions[0].options, fixture.questions[0].options);
  assert.deepEqual(parsed.questions[0].answerKey, { optionId: 'A' });
  assert.deepEqual(parsed.questions[0].gradingConfig, { partialCredit: false });
  assert.deepEqual(parsed.questions[0].contentBlocks, fixture.questions[0].contentBlocks);
  assert.equal(parsed.media[0].url, 'https://example.edu/a.png');
});

test('quiz package XML rejects DTD declarations and unsupported versions', () => {
  assert.throws(() => parseQuizPackageXml('<!DOCTYPE foo><quizPackage schemaVersion="1.0" />'), /DTD/);
  assert.throws(() => parseQuizPackageXml('<quizPackage schemaVersion="2.0"><metadata><title>x</title></metadata></quizPackage>'), /Unsupported/);
});
