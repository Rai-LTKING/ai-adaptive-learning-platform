import assert from 'node:assert/strict';
import test from 'node:test';
import { CODE_LANGUAGES } from '@khoaluanlms/quiz-domain';
import { CODE_RUNTIME_IMAGES, languagePlan, sandboxArgs } from './code-runner.service';

test('all ten editor languages have fixed compile/run commands and images', () => {
  assert.equal(CODE_LANGUAGES.length, 10);
  for (const language of CODE_LANGUAGES) {
    assert.ok(CODE_RUNTIME_IMAGES[language]);
    assert.ok(languagePlan(language).filename);
    assert.ok(languagePlan(language).execute.length > 0);
    assert.ok(languagePlan(language).execute.every((arg) => !arg.includes('sh -c')));
  }
});

test('sandbox flags deny network, root, capabilities and writable source on test runs', () => {
  const args = sandboxArgs({ name: 'lms-code-test', image: 'python:3.12', workspace: 'C:\\tmp\\code', writable: false, memoryMb: 256, jobId: 'job-id', command: ['python', '/workspace/main.py'] });
  assert.deepEqual(args.slice(0, 2), ['run', '--rm']);
  assert.ok(args.includes('--network=none'));
  assert.ok(args.includes('--read-only'));
  assert.ok(args.includes('--cap-drop=ALL'));
  assert.ok(args.includes('--security-opt=no-new-privileges'));
  assert.ok(args.includes('10001:10001'));
  assert.ok(args.some((arg) => arg.endsWith('target=/workspace,readonly')));
  assert.equal(args.includes('expectedOutput'), false);
});
