import assert from 'node:assert/strict';
import test from 'node:test';
import { safeHref } from './safe-href.ts';

test('only http(s) and mailto links are clickable', () => {
  assert.equal(safeHref('https://drive.google.com/file/1'), 'https://drive.google.com/file/1');
  assert.equal(safeHref(' mailto:gv@lms.edu.vn '), 'mailto:gv@lms.edu.vn');
  assert.equal(safeHref('javascript:alert(1)'), undefined);
  assert.equal(safeHref('JaVaScRiPt:alert(1)'), undefined);
  assert.equal(safeHref('data:text/html,<script>alert(1)</script>'), undefined);
  assert.equal(safeHref('/relative/path'), undefined);
  assert.equal(safeHref(null), undefined);
});
