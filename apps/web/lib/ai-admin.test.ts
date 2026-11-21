import assert from 'node:assert/strict';
import test from 'node:test';
import { QUICK_PROVIDER_TEMPLATES, compactNumber, featureLabel, normalizeAiBaseUrl, percent, pivotDaily } from './ai-admin.ts';

test('pivot fills missing days and stacks features per day', () => {
  const today = new Date('2026-10-20T03:00:00Z'); // 10:00 giờ VN ngày 20/10
  const { data, features } = pivotDaily([
    { day: '2026-10-19', feature: 'TUTOR', calls: 5, errors: 1 },
    { day: '2026-10-20', feature: 'SEARCH', calls: 2, errors: 0 },
    { day: '2026-10-20', feature: 'TUTOR', calls: 3, errors: 0 },
    { day: '2026-09-01', feature: 'TUTOR', calls: 9, errors: 0 },
  ], 3, today);
  assert.deepEqual(features, ['SEARCH', 'TUTOR']);
  assert.deepEqual(data, [
    { day: '10-18', SEARCH: 0, TUTOR: 0 },
    { day: '10-19', SEARCH: 0, TUTOR: 5 },
    { day: '10-20', SEARCH: 2, TUTOR: 3 },
  ]);
});

test('formatting helpers', () => {
  assert.equal(featureLabel('GEN_QUIZ'), 'Sinh câu hỏi quiz');
  assert.equal(featureLabel('OTHER'), 'OTHER');
  assert.equal(percent(0.1234), '12.3%');
  assert.equal(percent(null), '—');
  assert.equal(compactNumber(15300), '15.3k');
});

test('normalizeAiBaseUrl appends /api/ai to bare origins and preserves existing /api/ai', () => {
  assert.equal(normalizeAiBaseUrl(''), '');
  assert.equal(normalizeAiBaseUrl('http://localhost:8000'), 'http://localhost:8000/api/ai');
  assert.equal(normalizeAiBaseUrl('https://ai-backup.onrender.com/'), 'https://ai-backup.onrender.com/api/ai');
  assert.equal(normalizeAiBaseUrl('https://gateway.example.com/api'), 'https://gateway.example.com/api/ai');
  assert.equal(normalizeAiBaseUrl('https://gateway.example.com/api/ai/'), 'https://gateway.example.com/api/ai');
  assert.ok(QUICK_PROVIDER_TEMPLATES.length >= 4);
});
