import assert from 'node:assert/strict';
import test from 'node:test';
import { classifyQuizTemplateUploadError } from './quiz-template-upload';

test('classifyQuizTemplateUploadError returns 413 for files over the XML size limit', () => {
  const actual = classifyQuizTemplateUploadError({ code: 'LIMIT_FILE_SIZE' });

  assert.deepEqual(actual, {
    status: 413,
    code: 'XML_FILE_TOO_LARGE',
    message: 'Tệp XML vượt quá giới hạn 25 MB.',
  });
});

test('classifyQuizTemplateUploadError returns a safe 400 response for other upload errors', () => {
  const actual = classifyQuizTemplateUploadError(new Error('Unexpected upload field'));

  assert.deepEqual(actual, {
    status: 400,
    code: 'INVALID_XML_UPLOAD',
    message: 'Unexpected upload field',
  });
});
