import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createEmptyQuestion,
  buildLikertAnswerScores,
  formatDropdownOptionLabel,
  formatQuestionAnswerSummary,
  getQuizQuestionReviewState,
  getLikertCorrectLevelId,
  hasQuestionContent,
  mergePersistedQuestionIdentities,
  normalizeQuestionContentBlocks,
  normalizeQuestionDraft,
  parseMultilineList,
  questionNeedsOptions,
  serializeAnswerCorrectionState,
  serializeQuestionDraft,
  setLikertCorrectLevel,
} from './quiz-types.ts';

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
  assert.deepEqual(actual.options, [{ id: 'A', text: 'Hà Nội', imageUrl: undefined }, { id: 'B', text: 'Huế', imageUrl: undefined }]);
  assert.equal(actual.correct_answer, 'A');
  assert.equal(actual.points, 2);
});

test('legacy null explanation is normalized before serialization', () => {
  const draft = normalizeQuestionDraft({
    type: 'SINGLE_CHOICE',
    content: 'Question with legacy nullable fields',
    options: [{ id: 'A', text: 'Yes' }, { id: 'B', text: 'No' }],
    answer_key: { optionId: 'A' },
    explanation: null,
  });

  assert.equal(draft.explanation, '');
  assert.doesNotThrow(() => serializeQuestionDraft(draft, 0));
});

test('multiline list parsing accepts Enter without persisting unfinished rows', () => {
  assert.deepEqual(parseMultilineList('Mục một\n'), ['Mục một']);
  assert.deepEqual(parseMultilineList('Mục một\r\n  Mục hai  \n\n'), ['Mục một', 'Mục hai']);
});

test('dropdown labels never expose internal option ids', () => {
  assert.equal(formatDropdownOptionLabel({ text: '' }, 1), 'Lựa chọn 2');
  assert.equal(formatDropdownOptionLabel({ text: '  Đáp án A  ' }, 0), 'Đáp án A');
});

test('question review keeps manual and missing results out of the incorrect state', () => {
  assert.equal(getQuizQuestionReviewState(true), 'correct');
  assert.equal(getQuizQuestionReviewState(false), 'incorrect');
  assert.equal(getQuizQuestionReviewState(null), 'pending');
  assert.equal(getQuizQuestionReviewState(undefined), 'pending');
});

test('autosave identity merge keeps unfinished local questions while assigning server ids', () => {
  const savedQuestion = createEmptyQuestion();
  savedQuestion.content = 'Câu đã hoàn thành';
  const unfinishedQuestion = createEmptyQuestion();
  const persisted = normalizeQuestionDraft({ ...serializeQuestionDraft(savedQuestion, 0), id: '11111111-1111-4111-8111-111111111111' });

  const merged = mergePersistedQuestionIdentities(
    [savedQuestion, unfinishedQuestion],
    [savedQuestion],
    [persisted],
  );

  assert.equal(merged.length, 2);
  assert.equal(merged[0].id, persisted.id);
  assert.equal(merged[1].client_key, unfinishedQuestion.client_key);
  assert.equal(merged[1].content, '');
  assert.equal('client_key' in serializeQuestionDraft(merged[1], 1), false);
});

test('legacy letters map onto stable option IDs and serialization keeps those IDs', () => {
  const draft = normalizeQuestionDraft({
    type: 'MCQ',
    content: 'Pick one',
    options: [{ id: 'stable-red', text: 'Red' }, { id: 'stable-blue', text: 'Blue' }],
    correct_answer: 'B',
  });
  assert.equal(draft.answer_key.optionId, 'stable-blue');
  assert.equal(draft.correct_answer, 'stable-blue');
  assert.deepEqual(serializeQuestionDraft(draft, 0).options.map((option) => option.id), ['stable-red', 'stable-blue']);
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

test('serializeQuestionDraft sends null to clear taxonomy and omits untouched fields', () => {
  const draft = { ...createEmptyQuestion('SINGLE_CHOICE'), content: 'Câu hỏi', bloom_level: null, difficulty: 'HARD', topic_id: null };
  const actual = serializeQuestionDraft(draft, 0);
  assert.equal(actual.bloom_level, null);
  assert.equal(actual.difficulty, 'HARD');
  assert.equal(actual.topic_id, null);
  assert.equal(actual.learning_outcome_id, undefined);
});

test('questionNeedsOptions only marks option-based interactions', () => {
  assert.equal(questionNeedsOptions('SINGLE_CHOICE'), true);
  assert.equal(questionNeedsOptions('IMAGE_CHOICE'), true);
  assert.equal(questionNeedsOptions('DROPDOWN'), false);
  assert.equal(questionNeedsOptions('ESSAY'), false);
  assert.equal(questionNeedsOptions('CODE'), false);
});

test('normalizeQuestionContentBlocks combines legacy text with media blocks', () => {
  const actual = normalizeQuestionContentBlocks('Quan sát hình và trả lời', [
    { id: 'image-1', type: 'image', url: 'https://example.com/cpu.png', alt: 'Bo mạch chủ' },
  ]);

  assert.deepEqual(actual, [
    { id: 'legacy-text', type: 'text', text: 'Quan sát hình và trả lời' },
    { id: 'image-1', type: 'image', url: 'https://example.com/cpu.png', alt: 'Bo mạch chủ' },
  ]);
});

test('hasQuestionContent accepts text, image, or code and rejects empty blocks', () => {
  assert.equal(hasQuestionContent({ content: 'Câu hỏi chữ' }), true);
  assert.equal(hasQuestionContent({ content: '', content_blocks: [{ id: 'i', type: 'image', url: 'https://example.com/a.png' }] }), true);
  assert.equal(hasQuestionContent({ content: '', content_blocks: [{ id: 'c', type: 'code', language: 'java', code: 'int total = 0;' }] }), true);
  assert.equal(hasQuestionContent({ content: '  ', content_blocks: [{ id: 't', type: 'text', text: '  ' }] }), false);
});

test('serializeQuestionDraft preserves ordered rich content blocks', () => {
  const draft = createEmptyQuestion();
  draft.content = '';
  draft.content_blocks = [
    { id: 'image-1', type: 'image', url: 'https://example.com/diagram.png', alt: 'Sơ đồ' },
    { id: 'code-1', type: 'code', language: 'typescript', code: 'const answer = 42;' },
  ];

  const actual = serializeQuestionDraft(draft, 0);

  assert.equal(actual.content, '');
  assert.deepEqual(actual.content_blocks, draft.content_blocks);
});

test('serializeQuestionDraft omits unfinished empty content blocks', () => {
  const draft = createEmptyQuestion();
  draft.content = 'Câu hỏi hợp lệ';
  draft.content_blocks = [
    { id: 'text-1', type: 'text', text: 'Câu hỏi hợp lệ' },
    { id: 'image-empty', type: 'image', url: '', alt: '' },
    { id: 'code-empty', type: 'code', language: 'javascript', code: '  ' },
  ];

  const actual = serializeQuestionDraft(draft, 0);

  assert.deepEqual(actual.content_blocks, [
    { id: 'text-1', type: 'text', text: 'Câu hỏi hợp lệ' },
  ]);
});

test('serializeAnswerCorrectionState tracks answer and grading changes only', () => {
  const draft = createEmptyQuestion();
  const original = serializeAnswerCorrectionState(draft);
  const contentEdited = { ...draft, content: 'Nội dung mới' };

  assert.equal(serializeAnswerCorrectionState(contentEdited), original);
  assert.notEqual(serializeAnswerCorrectionState({ ...draft, answer_key: { optionId: 'B' } }), original);
  assert.notEqual(serializeAnswerCorrectionState({ ...draft, grading_config: { partialCredit: false } }), original);
});

test('serializeQuestionDraft preserves newlines inside accepted answers', () => {
  const draft = createEmptyQuestion('SHORT_ANSWER');
  draft.content = 'Nêu hai ý chính';
  draft.answer_key = { acceptedAnswers: ['Ý thứ nhất\nÝ thứ hai', 'Phương án khác'] };

  const actual = serializeQuestionDraft(draft, 0);

  assert.deepEqual(actual.answer_key, {
    acceptedAnswers: ['Ý thứ nhất\nÝ thứ hai', 'Phương án khác'],
  });
});

test('formatQuestionAnswerSummary resolves answer keys to visible option text', () => {
  const draft = createEmptyQuestion('MULTIPLE_CHOICE');
  draft.options = ['HTTP', 'FTP', 'TCP', 'SMTP'].map((text, index) => ({ id: String.fromCharCode(65 + index), text }));
  draft.answer_key = { optionIds: ['A', 'C'] };

  assert.equal(formatQuestionAnswerSummary(draft), 'A — HTTP, C — TCP');
  assert.equal(formatQuestionAnswerSummary({ ...draft, answer_key: { acceptedAnswers: ['Java', 'java'] } }), 'Java / java');
  assert.equal(formatQuestionAnswerSummary({ ...draft, answer_key: { blanks: [{ id: 'blank-1', acceptedAnswers: ['JVM'] }] } }), 'blank-1: JVM');
});

test('Likert answer helpers preserve and update one standard level per statement', () => {
  const statements = [{ id: 's1', text: 'Nội dung rõ ràng' }, { id: 's2', text: 'Bài học hữu ích' }];
  const levels = [{ id: 'low', text: 'Không đồng ý' }, { id: 'high', text: 'Đồng ý' }];
  const scores = buildLikertAnswerScores(statements, levels, { s1: { low: 1, high: 0 } });

  assert.deepEqual(scores, {
    s1: { low: 1, high: 0 },
    s2: { low: 0, high: 1 },
  });
  const updated = setLikertCorrectLevel(scores, 's1', levels, 'high');
  assert.equal(getLikertCorrectLevelId(updated, 's1', levels), 'high');
  assert.deepEqual(updated.s1, { low: 0, high: 1 });
});
