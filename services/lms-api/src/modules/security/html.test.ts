import test from 'node:test';
import assert from 'node:assert/strict';
import { httpUrl, isHttpUrl, sanitizeRichHtml } from './html';

test('lesson HTML keeps formatting but loses scripts and handlers', () => {
  const dirty = '<h2>Bài 1</h2><p onclick="steal()">Xin <strong>chào</strong><script>alert(1)</script></p><img src="x" onerror="alert(1)"><a href="javascript:alert(1)">x</a>';
  const clean = sanitizeRichHtml(dirty);
  assert.match(clean, /<h2>Bài 1<\/h2>/);
  assert.match(clean, /<strong>chào<\/strong>/);
  assert.doesNotMatch(clean, /script|onclick|onerror|javascript:/i);
});

test('editor callouts and tables survive', () => {
  const html = '<div style="border-left: 4px solid #2563eb; padding: 12px; background-color: #eff6ff"><strong style="display: block; color: #2563eb">Lưu ý</strong></div><table><tr><td colspan="2">A</td></tr></table>';
  const clean = sanitizeRichHtml(html);
  assert.match(clean, /border-left:4px solid #2563eb/);
  assert.match(clean, /colspan="2"/);
  assert.doesNotMatch(sanitizeRichHtml('<p style="background: url(javascript:alert(1))">x</p>'), /url\(/);
});

test('only video iframes from allowed hosts are kept', () => {
  assert.match(sanitizeRichHtml('<iframe src="https://www.youtube.com/embed/abc"></iframe>'), /youtube\.com\/embed\/abc/);
  assert.doesNotMatch(sanitizeRichHtml('<iframe src="https://evil.example/x"></iframe>'), /evil/);
});

test('URLs must be http(s)', () => {
  assert.equal(isHttpUrl('https://drive.google.com/x'), true);
  assert.equal(isHttpUrl('javascript:alert(1)'), false);
  assert.equal(isHttpUrl('data:text/html,hi'), false);
  assert.equal(httpUrl().safeParse('ftp://x').success, false);
  assert.equal(httpUrl().safeParse(' https://x.vn/a ').success, true);
});
