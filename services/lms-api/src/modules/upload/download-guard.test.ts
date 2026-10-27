import test from 'node:test';
import assert from 'node:assert/strict';
import { isAllowedDownloadUrl, safeDownloadName } from './download-guard';

test('only https files inside our Cloudinary account are allowed', () => {
  const cloud = 'demo-cloud';
  assert.equal(isAllowedDownloadUrl('https://res.cloudinary.com/demo-cloud/raw/upload/v1/a.pdf', cloud), true);
  for (const bad of [
    'http://res.cloudinary.com/demo-cloud/raw/upload/a.pdf',
    'https://res.cloudinary.com/other-cloud/raw/upload/a.pdf',
    'https://res.cloudinary.com.evil.com/demo-cloud/a.pdf',
    'https://user:pw@res.cloudinary.com/demo-cloud/a.pdf',
    'https://res.cloudinary.com:8443/demo-cloud/a.pdf',
    'http://127.0.0.1:5003/internal',
    'http://169.254.169.254/latest/meta-data',
    'file:///etc/passwd',
    'not a url',
  ]) {
    assert.equal(isAllowedDownloadUrl(bad, cloud), false, bad);
  }
  assert.equal(isAllowedDownloadUrl('https://res.cloudinary.com/demo-cloud/a.pdf', ''), false);
});

test('download names cannot break the Content-Disposition header', () => {
  assert.equal(safeDownloadName('Bài tập 1.pdf', 'https://x/y.pdf'), 'Bài tập 1.pdf');
  assert.equal(safeDownloadName('a"\r\nSet-Cookie: x.pdf', 'https://x/y.pdf'), 'aSet-Cookie: x.pdf');
  assert.equal(safeDownloadName('../../etc/passwd', 'https://x/y.pdf'), 'etcpasswd');
  assert.equal(safeDownloadName(undefined, 'https://res.cloudinary.com/c/raw/upload/b%C3%A0i.pdf'), 'bài.pdf');
  assert.equal(safeDownloadName('', 'nope'), 'tep-tai-ve');
});
