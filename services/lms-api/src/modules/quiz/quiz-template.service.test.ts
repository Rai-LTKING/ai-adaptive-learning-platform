import assert from 'node:assert/strict';
import test from 'node:test';
import { buildQuizPackageXml, QuizPackageDocument } from './quiz-xml.service';
import { inspectQuizTemplateXml, isInvalidTemplateCopyTarget, nextQuizCopyTitle, quizTemplateCopyInputSchema } from './quiz-template.service';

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

test('copy input can target an existing draft quiz for full XML replacement', () => {
  const parsed = quizTemplateCopyInputSchema.parse({
    course_id: '11111111-1111-4111-8111-111111111111',
    target_quiz_id: '22222222-2222-4222-8222-222222222222',
  });
  assert.equal(parsed.target_quiz_id, '22222222-2222-4222-8222-222222222222');
  assert.equal(quizTemplateCopyInputSchema.safeParse({ course_id: parsed.course_id, target_quiz_id: 'invalid' }).success, false);
});

test('a new quiz copy does not require a draft target, but a published target is rejected', () => {
  assert.equal(isInvalidTemplateCopyTarget(undefined, null), false);
  assert.equal(isInvalidTemplateCopyTarget('draft-id', { status: 'DRAFT' }), false);
  assert.equal(isInvalidTemplateCopyTarget('published-id', { status: 'PUBLISHED' }), true);
});

test('a copied quiz keeps its name unless the course already has it', () => {
  assert.equal(nextQuizCopyTitle(' TEST FN ', ['Other quiz']), 'TEST FN');
  assert.equal(nextQuizCopyTitle('TEST FN', ['test fn']), 'TEST FN (2)');
  assert.equal(nextQuizCopyTitle('TEST FN', ['test fn', 'TEST FN (2)']), 'TEST FN (3)');
  assert.ok(nextQuizCopyTitle('A'.repeat(200), ['A'.repeat(200)]).length <= 200);
});
