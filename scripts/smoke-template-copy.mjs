import 'dotenv/config';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { promisify } from 'node:util';
import dotenv from 'dotenv';

dotenv.config({ path: 'services/lms-api/.env' });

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

  const app = express();
  app.use(express.json());
  app.use('/api/quiz-templates', quizTemplateRouter);
  server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const address = server.address();
  const token = jwt.sign({ id: user.id, role: 'INSTRUCTOR' }, process.env.JWT_SECRET || 'khoaluanlms_jwt_secret_key_2026_tuantiep');
  const endpoint = `http://127.0.0.1:${address.port}/api/quiz-templates/${template.id}/copy`;
  const unauthenticated = await fetch(endpoint, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ course_id: course.id }),
  });
  assert.equal(unauthenticated.status, 401);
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
  console.log('XML template copy smoke test passed (HTTP 201, unique titles, draft questions).');
} finally {
  if (server) await promisify(server.close.bind(server))();
  if (templateId) await prisma.shared_Quiz_Template_Copies.deleteMany({ where: { template_id: templateId } });
  if (userId) await prisma.users.delete({ where: { id: userId } });
  if (snapshotId) await prisma.quiz_Xml_Snapshots.delete({ where: { id: snapshotId } });
  if (categoryId) await prisma.categories.delete({ where: { id: categoryId } });
  if (uploadedPublicId) {
    const removed = await cloudinary.uploader.destroy(uploadedPublicId, { resource_type: 'raw', type: 'authenticated' });
    if (removed.result !== 'ok') throw new Error('Cloudinary smoke-test XML cleanup failed.');
  }
  await prisma.$disconnect();
}
