import assert from 'node:assert/strict';
import test from 'node:test';
import { buildQuizPackageXml, QuizPackageDocument } from './quiz-xml.service';
import { inspectQuizTemplateXml } from './quiz-template.service';

const fixture: QuizPackageDocument = {
  schemaVersion: '1.0',
  metadata: { title: 'Đề chia sẻ', subject: 'Lập trình' },
  settings: { timeLimit: 20 },
  blueprint: { title: 'Ma trận', rows: [] },
  questions: [{
    type: 'SINGLE_CHOICE',
    orderIndex: 0,
    points: 2,
    content: 'Kết quả của 1 + 1?',
    options: [{ id: 'A', text: '2' }, { id: 'B', text: '3' }],
    answerKey: { optionId: 'A' },
    gradingConfig: {},
  }],
  media: [],
};

test('inspectQuizTemplateXml validates and summarizes an uploaded package', () => {
  const inspected = inspectQuizTemplateXml(buildQuizPackageXml(fixture));

  assert.equal(inspected.document.metadata.title, 'Đề chia sẻ');
  assert.equal(inspected.questionCount, 1);
  assert.equal(inspected.totalPoints, 2);
  assert.match(inspected.canonicalXml, /<quizPackage/);
});

test('inspectQuizTemplateXml rejects questions without a usable answer key', () => {
  const invalid = structuredClone(fixture);
  invalid.questions[0].answerKey = null;

  assert.throws(() => inspectQuizTemplateXml(buildQuizPackageXml(invalid)), /answer key/i);
});
