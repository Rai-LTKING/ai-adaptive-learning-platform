import 'dotenv/config';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { promisify } from 'node:util';
import dotenv from 'dotenv';

dotenv.config({ path: 'services/lms-api/.env' });

if (!process.env.JWT_SECRET?.trim()) {
  throw new Error('Set JWT_SECRET in a local ignored .env before running this smoke test.');
}

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl || !decodeURIComponent(new URL(databaseUrl).pathname.slice(1)).endsWith('_test')) {
  throw new Error('This smoke test requires a disposable PostgreSQL database whose name ends in _test.');
}

const require = createRequire(import.meta.url);
const express = require('express');
const jwt = require('jsonwebtoken');
const { v2: cloudinary } = require('cloudinary');
const { prisma } = require('../services/lms-api/dist/prisma.js');
const { quizTemplateRouter } = require('../services/lms-api/dist/routes/quiz-template.routes.js');
const { buildQuizPackageXml } = require('../services/lms-api/dist/modules/quiz/quiz-xml.service.js');
const { CloudinaryService } = require('../services/lms-api/dist/services/cloudinary.service.js');

const marker = randomUUID();
const title = `XML smoke ${marker.slice(0, 8)}`;
const xml = buildQuizPackageXml({
  schemaVersion: '1.0',
  metadata: { title },
  settings: { timeLimit: 20 },
  blueprint: { rows: [] },
  questions: [{
    type: 'SINGLE_CHOICE', orderIndex: 0, points: 1,
    content: '1 + 1 = ?',
    options: [{ id: 'A', text: '2' }, { id: 'B', text: '3' }],
    answerKey: { optionId: 'A' }, gradingConfig: {},
  }],
  media: [],
});

let userId;
let guestUserId;
let categoryId;
let snapshotId;
let templateId;
let uploadedPublicId;
let server;

try {
  const user = await prisma.users.create({
    data: { email: `quiz-smoke-${marker}@example.invalid`, password_hash: 'unused-smoke-password', full_name: 'Quiz Smoke Instructor', role: 'INSTRUCTOR' },
  });
  userId = user.id;
  const category = await prisma.categories.create({ data: { name: 'Quiz smoke category', slug: `quiz-smoke-${marker}` } });
  categoryId = category.id;
  const course = await prisma.courses.create({ data: { title: 'Quiz smoke course', instructor_id: user.id, category_id: category.id } });
  const guest = await prisma.users.create({
    data: { email: `quiz-smoke-guest-${marker}@example.invalid`, password_hash: 'unused-smoke-password', full_name: 'Quiz Smoke Guest', role: 'INSTRUCTOR' },
  });
  guestUserId = guest.id;
  const guestCourse = await prisma.courses.create({ data: { title: 'Guest smoke course', instructor_id: guest.id, category_id: category.id } });
  await prisma.quizzes.create({ data: { title, course_id: course.id } });

  const uploaded = await CloudinaryService.uploadBuffer(Buffer.from(xml, 'utf8'), {
    folder: 'smoke-tests', resource_type: 'raw', delivery_type: 'authenticated', public_id: `quiz-copy-${marker}.xml`, overwrite: false,
  });
  uploadedPublicId = uploaded.public_id;
  const snapshot = await prisma.quiz_Xml_Snapshots.create({
    data: { kind: 'QUIZ_PACKAGE', version: 1, storage_url: uploaded.secure_url, storage_public_id: uploaded.public_id, checksum: marker, byte_size: Buffer.byteLength(xml) },
  });
  snapshotId = snapshot.id;
  const template = await prisma.shared_Quiz_Templates.create({
    data: {
      owner_id: user.id, course_id: course.id, title, visibility: 'PRIVATE',
      versions: { create: { version: 1, xml_snapshot_id: snapshot.id, question_count: 1, total_points: 1 } },
    },
  });
  templateId = template.id;
  await prisma.shared_Quiz_Template_Access.create({ data: { template_id: template.id, grantee_id: guest.id } });

  const app = express();
  app.use(express.json());
  app.use('/api/quiz-templates', quizTemplateRouter);
  server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const address = server.address();
  const token = jwt.sign({ id: user.id, role: 'INSTRUCTOR' }, process.env.JWT_SECRET);
  const guestToken = jwt.sign({ id: guest.id, role: 'INSTRUCTOR' }, process.env.JWT_SECRET);
  const baseUrl = `http://127.0.0.1:${address.port}/api/quiz-templates`;
  const endpoint = `http://127.0.0.1:${address.port}/api/quiz-templates/${template.id}/copy`;
  const guestGet = (path) => fetch(`${baseUrl}${path}`, { headers: { authorization: `Bearer ${guestToken}` } });
  const guestCopy = (shareToken) => fetch(endpoint, {
    method: 'POST', headers: { authorization: `Bearer ${guestToken}`, 'content-type': 'application/json' },
    body: JSON.stringify({ course_id: guestCourse.id, ...(shareToken ? { share_token: shareToken } : {}) }),
  });
  const unauthenticated = await fetch(endpoint, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ course_id: course.id }),
  });
  assert.equal(unauthenticated.status, 401);
  assert.equal((await guestGet(`/${template.id}`)).status, 404);
  assert.equal((await guestCopy()).status, 404);
  const privateList = await (await guestGet('?scope=available')).json();
  assert.equal(privateList.data.templates.some((item) => item.id === template.id), false);
  const privateLink = await fetch(`${baseUrl}/${template.id}/share-link`, {
    method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: '{}',
  });
  assert.equal(privateLink.status, 409);
  for (const number of [2, 3]) {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify({ course_id: course.id }),
    });
    assert.equal(response.status, 201, `copy ${number} should create a draft, not reject a missing target`);
    const result = await response.json();
    assert.equal(result.data.quiz.title, `${title} (${number})`);
    assert.equal(result.data.quiz.status, 'DRAFT');
    assert.equal(await prisma.questions.count({ where: { quiz_id: result.data.quiz.id } }), 1);
  }
  const unchangedTemplate = await prisma.shared_Quiz_Templates.findUniqueOrThrow({ where: { id: template.id } });
  assert.equal(unchangedTemplate.current_version, 1);
  assert.equal(unchangedTemplate.use_count, 2);
  assert.equal(await prisma.quizzes.count({ where: { course_id: course.id, title } }), 1);

  await prisma.shared_Quiz_Templates.update({ where: { id: template.id }, data: { visibility: 'RESTRICTED' } });
  assert.equal((await guestGet(`/${template.id}`)).status, 404);
  const restrictedList = await (await guestGet('?scope=shared')).json();
  assert.equal(restrictedList.data.templates.some((item) => item.id === template.id), false);
  const directShare = await fetch(`${baseUrl}/${template.id}/share`, {
    method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ grantee_id: guest.id }),
  });
  assert.equal(directShare.status, 409);
  const linkResponse = await fetch(`${baseUrl}/${template.id}/share-link`, {
    method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: '{}',
  });
  assert.equal(linkResponse.status, 201);
  const { token: shareToken, accessId } = (await linkResponse.json()).data;
  assert.equal((await guestGet(`/shared/${encodeURIComponent(shareToken)}`)).status, 200);
  assert.equal((await guestGet(`/${template.id}?shareToken=${encodeURIComponent(shareToken)}`)).status, 200);
  assert.equal((await guestGet(`/${template.id}/download?shareToken=${encodeURIComponent(shareToken)}`)).status, 200);
  assert.equal((await guestCopy()).status, 404);
  assert.equal((await guestCopy(shareToken)).status, 201);
  await prisma.shared_Quiz_Template_Access.update({ where: { id: accessId }, data: { expires_at: new Date(0) } });
  assert.equal((await guestGet(`/shared/${encodeURIComponent(shareToken)}`)).status, 404);
  assert.equal((await guestGet(`/${template.id}?shareToken=${encodeURIComponent(shareToken)}`)).status, 404);
  await prisma.shared_Quiz_Template_Access.update({ where: { id: accessId }, data: { expires_at: null } });

  await prisma.shared_Quiz_Templates.update({ where: { id: template.id }, data: { visibility: 'PRIVATE' } });
  assert.equal((await guestGet(`/shared/${encodeURIComponent(shareToken)}`)).status, 404);
  assert.equal((await guestGet(`/${template.id}?shareToken=${encodeURIComponent(shareToken)}`)).status, 404);
  assert.equal((await guestGet(`/${template.id}/download?shareToken=${encodeURIComponent(shareToken)}`)).status, 404);
  assert.equal((await guestCopy(shareToken)).status, 404);
  await prisma.shared_Quiz_Templates.update({ where: { id: template.id }, data: { visibility: 'PUBLIC' } });
  const publicList = await (await guestGet('?scope=shared')).json();
  assert.equal(publicList.data.templates.some((item) => item.id === template.id), true);
  assert.equal((await guestGet(`/${template.id}`)).status, 200);
  assert.equal((await guestGet(`/shared/${encodeURIComponent(shareToken)}`)).status, 200);
  console.log('XML template smoke test passed (private, link-only, public, copying and cleanup).');
} finally {
  if (server) await promisify(server.close.bind(server))();
  if (templateId) await prisma.shared_Quiz_Template_Copies.deleteMany({ where: { template_id: templateId } });
  if (guestUserId) await prisma.users.delete({ where: { id: guestUserId } });
  if (userId) await prisma.users.delete({ where: { id: userId } });
  if (snapshotId) await prisma.quiz_Xml_Snapshots.delete({ where: { id: snapshotId } });
  if (categoryId) await prisma.categories.delete({ where: { id: categoryId } });
  if (uploadedPublicId) {
    const removed = await cloudinary.uploader.destroy(uploadedPublicId, { resource_type: 'raw', type: 'authenticated' });
    if (removed.result !== 'ok') throw new Error('Cloudinary smoke-test XML cleanup failed.');
  }
  await prisma.$disconnect();
}
