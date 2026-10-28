import test from 'node:test';
import assert from 'node:assert/strict';
import { checkUpload, judgeUpload, safeUploadFolder } from './upload-check';

const PNG = Buffer.from('89504e470d0a1a0a0000000d4948445200000001000000010806000000', 'hex');
const PDF = Buffer.from('%PDF-1.4\n%âãÏÓ\n1 0 obj\n<<>>\nendobj\n', 'latin1');
const EXE = Buffer.concat([Buffer.from('MZ'), Buffer.alloc(200)]);
const SVG = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
const HTML = Buffer.from('<!doctype html><html><script>alert(1)</script></html>');

test('images must really be images, whatever the browser claims', async () => {
  assert.deepEqual(await checkUpload('image', PNG, 'avatar.png'), { ok: true, mime: 'image/png' });
  assert.equal((await checkUpload('image', PDF, 'fake.png')).ok, false, 'PDF renamed to .png');
  assert.equal((await checkUpload('image', SVG, 'logo.svg')).ok, false, 'SVG can carry scripts');
});

test('documents: binary signatures pass, executables and markup do not', async () => {
  assert.deepEqual(await checkUpload('file', PDF, 'de-cuong.pdf'), { ok: true, mime: 'application/pdf' });
  assert.equal((await checkUpload('file', EXE, 'bai-nop.pdf')).ok, false, 'Windows executable renamed to .pdf');
  assert.equal((await checkUpload('file', HTML, 'trang.html')).ok, false);
  assert.equal((await checkUpload('file', SVG, 'hinh.svg')).ok, false);
});

test('plain text is accepted only for known text extensions and without binary bytes', async () => {
  assert.deepEqual(await checkUpload('file', Buffer.from('print("xin chào")\n'), 'main.py'), { ok: true, mime: 'text/plain' });
  assert.equal((await checkUpload('file', Buffer.from('random'), 'notes.unknown')).ok, false);
  assert.equal(judgeUpload('file', undefined, 'data.csv', Buffer.from([0x61, 0x00, 0x62])).ok, false);
  assert.equal((await checkUpload('file', Buffer.from('alert(1)'), 'app.js')).ok, false);
});

test('videos accept video and audio containers only', () => {
  assert.equal(judgeUpload('video', { mime: 'video/mp4', ext: 'mp4' }, 'bai-giang.mp4', Buffer.alloc(0)).ok, true);
  assert.equal(judgeUpload('video', { mime: 'audio/webm', ext: 'webm' }, 'voice.webm', Buffer.alloc(0)).ok, true);
  assert.equal(judgeUpload('video', { mime: 'image/png', ext: 'png' }, 'x.mp4', Buffer.alloc(0)).ok, false);
});

test('upload folders stay inside the known Cloudinary folders', () => {
  assert.equal(safeUploadFolder('lessons/content-images', 'general'), 'lessons/content-images');
  assert.equal(safeUploadFolder('Avatars', 'general'), 'avatars');
  assert.equal(safeUploadFolder('../../other-app', 'general'), 'general');
  assert.equal(safeUploadFolder('evil', 'general'), 'general');
  assert.equal(safeUploadFolder(undefined, 'images'), 'images');
});
