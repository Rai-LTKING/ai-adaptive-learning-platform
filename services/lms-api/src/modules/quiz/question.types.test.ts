import assert from 'node:assert/strict';
import test from 'node:test';
import { questionInputSchema } from './question.types';

const baseQuestion = {
  type: 'SINGLE_CHOICE' as const,
  options: ['Một', 'Hai'],
  answer_key: { optionId: 'A' },
};

test('question schema accepts an image-only prompt', () => {
  const result = questionInputSchema.parse({
    ...baseQuestion,
    content: '',
    content_blocks: [{ id: 'image-1', type: 'image', url: 'https://example.com/question.png', alt: 'Sơ đồ câu hỏi' }],
  });

  assert.equal(result.content, '');
  assert.equal(result.content_blocks?.[0].type, 'image');
});

test('question schema accepts a source-code prompt', () => {
  const result = questionInputSchema.parse({
    ...baseQuestion,
    content: '',
    content_blocks: [{ id: 'code-1', type: 'code', language: 'java', code: 'System.out.println(1);' }],
  });

  assert.equal(result.content_blocks?.[0].type, 'code');
});

test('question schema rejects prompts without meaningful content', () => {
  const result = questionInputSchema.safeParse({
    ...baseQuestion,
    content: '   ',
    content_blocks: [{ id: 'text-1', type: 'text', text: '   ' }],
  });

  assert.equal(result.success, false);
  if (!result.success) assert.match(result.error.issues[0].message, /text, image, or code/i);
});
