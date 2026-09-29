import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import dotenv from 'dotenv';

const url = process.env.DATABASE_URL;
if (!url || !new URL(url).pathname.endsWith('_test')) throw new Error('Set DATABASE_URL to a dedicated *_test database. Refusing to write to LMS data.');
dotenv.config({ path: '.env' });
if (!process.env.JWT_SECRET) throw new Error('Set JWT_SECRET in local .env to smoke authenticated grading routes.');

const require = createRequire(import.meta.url);
const { prisma } = require('../services/lms-api/dist/prisma.js');
const { buildQuizVersionSnapshot } = require('../services/lms-api/dist/modules/quiz/quiz-version.service.js');
const { startQuizAttempt, gradeAttempt } = require('../services/lms-api/dist/modules/quiz/attempt.service.js');
const { claimCodeJob, completeCodeJob, failCodeJob, processCodeJob } = require('../services/lms-api/dist/modules/quiz/code-grading.worker.service.js');
const { CodeRunnerInfrastructureError } = require('../services/lms-api/dist/modules/quiz/code-runner.service.js');
const express = require('express');
const jwt = require('jsonwebtoken');
const { quizAttemptRouter } = require('../services/lms-api/dist/routes/quiz-attempt.routes.js');
const { quizAuthoringRouter } = require('../services/lms-api/dist/routes/quiz-authoring.routes.js');
const quizRoutes = require('../services/lms-api/dist/routes/quiz.routes.js').default;
const { gradeRouter } = require('../services/lms-api/dist/routes/grade.routes.js');
const courseRoutes = require('../services/lms-api/dist/routes/course.routes.js').default;

const marker = randomUUID();
let courseId;
let instructorId;
let studentId;
let otherStudentId;
let categoryId;
let server;
try {
  const instructor = await prisma.users.create({ data: { full_name: 'Code smoke instructor', password_hash: 'test-only', role: 'INSTRUCTOR' } });
  instructorId = instructor.id;
  const student = await prisma.users.create({ data: { full_name: 'Code smoke student', password_hash: 'test-only', role: 'STUDENT' } });
  studentId = student.id;
  const otherStudent = await prisma.users.create({ data: { full_name: 'Code smoke other student', password_hash: 'test-only', role: 'STUDENT' } });
  otherStudentId = otherStudent.id;
  const category = await prisma.categories.create({ data: { name: 'Code smoke', slug: `code-smoke-${marker}` } });
  categoryId = category.id;
  const course = await prisma.courses.create({ data: { instructor_id: instructor.id, category_id: category.id, title: 'Code smoke', status: 'PUBLISHED' } });
  courseId = course.id;
  await prisma.enrollments.create({ data: { user_id: student.id, course_id: course.id, status: 'ACTIVE' } });
  const quiz = await prisma.quizzes.create({ data: { course_id: course.id, title: 'Code smoke quiz', status: 'PUBLISHED', total_points: 1, max_attempts: 1, allow_retake: false } });
  const question = await prisma.questions.create({ data: {
    quiz_id: quiz.id, content: 'Echo stdin', type: 'CODE', points: 1,
    interaction_config: { languages: ['python'] }, answer_key: {},
    grading_config: { mode: 'EXTERNAL', testCases: [{ stdin: 'HELLO\n', expectedOutput: 'HELLO', weight: 1, hidden: true }] },
  } });
  const fullQuiz = await prisma.quizzes.findUniqueOrThrow({ where: { id: quiz.id }, include: { questions: true } });
  const version = await prisma.quiz_Versions.create({ data: { quiz_id: quiz.id, version: 1, snapshot: buildQuizVersionSnapshot(fullQuiz) } });
  await prisma.quizzes.update({ where: { id: quiz.id }, data: { current_version: 1 } });

  const started = await startQuizAttempt(quiz.id, student.id);
  assert.equal(started.quiz_version_id, version.id);
  const submitted = await gradeAttempt(started.id, student.id, [{ questionId: question.id, answer: { language: 'python', code: 'print(input())' } }]);
  assert.equal(submitted.attempt.status, 'AUTO_GRADING');
  const duplicate = await gradeAttempt(started.id, student.id);
  assert.equal(duplicate.attempt.status, 'AUTO_GRADING');
  assert.equal(await prisma.code_Grading_Jobs.count({ where: { attempt_id: started.id } }), 1);
  const app = express();
  app.use(express.json());
  app.use('/api/quizzes', quizAttemptRouter);
  app.use('/api/quizzes', quizRoutes);
  app.use('/api/quizzes', quizAuthoringRouter);
  app.use('/api/courses', gradeRouter);
  app.use('/api/courses', courseRoutes);
  server = await new Promise((resolve) => { const listening = app.listen(0, '127.0.0.1', () => resolve(listening)); });
  const baseUrl = `http://127.0.0.1:${server.address().port}/api/quizzes/attempts/${started.id}`;
  const auth = (user) => ({ Authorization: `Bearer ${jwt.sign({ id: user.id, role: user.role }, process.env.JWT_SECRET)}` });
  const studentStatus = await fetch(`${baseUrl}/grading-status`, { headers: auth(student) });
  assert.equal(studentStatus.status, 200);
  const studentBody = await studentStatus.json();
  assert.equal(studentBody.data.attempt.status, 'AUTO_GRADING');
  assert.deepEqual(studentBody.data.reviewDetails, []);
  assert.equal(JSON.stringify(studentBody).includes('expectedOutput'), false);
  assert.equal((await fetch(`${baseUrl}/grading-status`, { headers: auth(otherStudent) })).status, 403);
  assert.equal((await fetch(`${baseUrl}/grading-status`, { headers: auth(instructor) })).status, 200);
  assert.equal((await fetch(`${baseUrl}/code-grading/retry`, { method: 'POST', headers: auth(student) })).status, 403);
  process.stdout.write('Grading status authorization and hidden tests: PASS\n');
  const job = await claimCodeJob();
  assert.ok(job);
  await processCodeJob(job);
  const completed = await prisma.quiz_Attempts.findUniqueOrThrow({ where: { id: started.id } });
  assert.equal(completed.status, 'COMPLETED');
  assert.equal(completed.score, 10);
  const grade = await prisma.grades.findFirstOrThrow({ where: { user_id: student.id, assessment: { quiz_id: quiz.id } } });
  assert.equal(grade.score, 10);
  const enrollment = await prisma.enrollments.findUniqueOrThrow({ where: { user_id_course_id: { user_id: student.id, course_id: course.id } } });
  assert.equal(enrollment.progress_percentage, 100);
  process.stdout.write('Code submit, idempotent queue, worker, gradebook and progress: PASS\n');

  await prisma.quizzes.update({ where: { id: quiz.id }, data: { result_visibility: 'HIDDEN' } });
  const hiddenStatus = await (await fetch(`${baseUrl}/grading-status`, { headers: auth(student) })).json();
  assert.equal(hiddenStatus.data.attempt.score, null);
  assert.deepEqual(hiddenStatus.data.reviewDetails, []);
  assert.deepEqual(hiddenStatus.data.jobs, []);
  const gradebookUrl = `http://127.0.0.1:${server.address().port}/api/courses/${course.id}/grades/gradebook`;
  const hiddenBook = await (await fetch(gradebookUrl, { headers: auth(student) })).json();
  assert.equal(hiddenBook.data.assessments.find((item) => item.assessment_id === grade.assessment_id).status, 'HIDDEN');
  assert.equal(hiddenBook.data.assessments.find((item) => item.assessment_id === grade.assessment_id).score, null);
  assert.equal(hiddenBook.data.final_score, null);
  const releaseUrl = `http://127.0.0.1:${server.address().port}/api/quizzes/${quiz.id}/results/release`;
  assert.equal((await fetch(releaseUrl, { method: 'POST', headers: auth(student) })).status, 403);
  assert.equal((await fetch(releaseUrl, { method: 'POST', headers: auth(instructor) })).status, 200);
  const releasedBook = await (await fetch(gradebookUrl, { headers: auth(student) })).json();
  assert.equal(releasedBook.data.assessments.find((item) => item.assessment_id === grade.assessment_id).score, 10);
  await prisma.quizzes.update({ where: { id: quiz.id }, data: { result_visibility: 'SCORE_ONLY' } });
  const scoreOnly = await (await fetch(`${baseUrl}/grading-status`, { headers: auth(student) })).json();
  assert.equal(scoreOnly.data.attempt.score, 10);
  assert.equal(scoreOnly.data.attempt.totalCorrect, null);
  assert.deepEqual(scoreOnly.data.reviewDetails, []);
  await prisma.quizzes.update({ where: { id: quiz.id }, data: { result_visibility: 'AFTER_DUE_DATE', due_date: new Date(Date.now() + 3600000) } });
  const beforeDue = await (await fetch(`${baseUrl}/grading-status`, { headers: auth(student) })).json();
  assert.equal(beforeDue.data.attempt.score, null);
  await prisma.quizzes.update({ where: { id: quiz.id }, data: { due_date: new Date(Date.now() - 3600000) } });
  const afterDue = await (await fetch(`${baseUrl}/grading-status`, { headers: auth(student) })).json();
  assert.equal(afterDue.data.attempt.score, 10);
  await prisma.quizzes.update({ where: { id: quiz.id }, data: { result_visibility: 'FULL_REVIEW', due_date: null } });
  process.stdout.write('Result visibility, gradebook masking and instructor release: PASS\n');

  const poolQuiz = await prisma.quizzes.create({ data: { course_id: course.id, title: 'Question pool smoke', status: 'PUBLISHED', question_limit: 2, shuffle_questions: true } });
  await prisma.questions.createMany({ data: Array.from({ length: 4 }, (_, index) => ({ quiz_id: poolQuiz.id, content: `Pick answer ${index}`, type: 'SINGLE_CHOICE', options: [{ id: 'a', text: 'A' }, { id: 'b', text: 'B' }], answer_key: { optionId: 'a' }, points: 1, order_index: index })) });
  const pool = await prisma.quizzes.findUniqueOrThrow({ where: { id: poolQuiz.id }, include: { questions: true } });
  await prisma.quiz_Versions.create({ data: { quiz_id: poolQuiz.id, version: 1, snapshot: buildQuizVersionSnapshot(pool) } });
  await prisma.quizzes.update({ where: { id: poolQuiz.id }, data: { current_version: 1 } });
  const poolUrl = `http://127.0.0.1:${server.address().port}/api/quizzes/${poolQuiz.id}`;
  const poolStart = await (await fetch(`${poolUrl}/attempts/start`, { method: 'POST', headers: auth(student) })).json();
  assert.equal(poolStart.data.questions.length, 2);
  assert.equal(poolStart.data.attempt.selected_question_ids.length, 2);
  assert.equal(JSON.stringify(poolStart).includes('answer_key'), false);
  const poolGet = await (await fetch(poolUrl, { headers: auth(student) })).json();
  assert.equal(poolGet.data.quiz.question_count, 2);
  assert.deepEqual(poolGet.data.quiz.questions.map((item) => item.id), poolStart.data.questions.map((item) => item.id));
  const publicCourse = await (await fetch(`http://127.0.0.1:${server.address().port}/api/courses/${course.id}`)).json();
  assert.equal(publicCourse.data.course.quizzes.find((item) => item.id === poolQuiz.id).questions, undefined);
  const studentQuizzesResponse = await fetch(`http://127.0.0.1:${server.address().port}/api/courses/${course.id}/quizzes`, { headers: auth(student) });
  const studentQuizzes = await studentQuizzesResponse.json();
  assert.equal(studentQuizzesResponse.status, 200, studentQuizzes.message);
  assert.equal(studentQuizzes.data.quizzes.find((item) => item.id === poolQuiz.id).questions, undefined);
  const unselected = pool.questions.find((item) => !poolStart.data.attempt.selected_question_ids.includes(item.id));
  const invalidAnswer = await fetch(`http://127.0.0.1:${server.address().port}/api/quizzes/attempts/${poolStart.data.attempt.id}/answers`, { method: 'PUT', headers: { ...auth(student), 'Content-Type': 'application/json' }, body: JSON.stringify({ answers: [{ questionId: unselected.id, answer: { optionId: 'a' } }] }) });
  assert.equal(invalidAnswer.status, 400);
  const resumed = await (await fetch(`${poolUrl}/attempts/start`, { method: 'POST', headers: auth(student) })).json();
  assert.deepEqual(resumed.data.questions.map((item) => item.id), poolStart.data.questions.map((item) => item.id));
  process.stdout.write('Question subset, stable resume and unselected-answer rejection: PASS\n');

  await prisma.questions.update({ where: { id: question.id }, data: { grading_config: { mode: 'EXTERNAL', testCases: [{ stdin: 'HELLO\n', expectedOutput: 'WRONG', weight: 1, hidden: true }] } } });
  const corrected = await gradeAttempt(started.id, undefined, [], true);
  assert.equal(corrected.attempt.status, 'AUTO_GRADING');
  assert.equal(await prisma.code_Grading_Jobs.count({ where: { attempt_id: started.id } }), 2);
  const correctionJob = await claimCodeJob();
  assert.ok(correctionJob);
  await processCodeJob(correctionJob);
  const regraded = await prisma.quiz_Attempts.findUniqueOrThrow({ where: { id: started.id } });
  assert.equal(regraded.status, 'COMPLETED');
  assert.equal(regraded.score, 0);
  const lowerGrade = await prisma.grades.findFirstOrThrow({ where: { user_id: student.id, assessment: { quiz_id: quiz.id } } });
  assert.equal(lowerGrade.score, 0);
  assert.equal(await prisma.notifications.count({ where: { user_id: student.id, title: 'Điểm quiz đã được cập nhật' } }), 1);
  process.stdout.write('Code correction lowers historical score and updates gradebook: PASS\n');

  // A prior generation may still finish after the answer key changes again.
  await prisma.questions.update({ where: { id: question.id }, data: { grading_config: { mode: 'EXTERNAL', testCases: [{ stdin: 'HELLO\n', expectedOutput: 'HELLO', weight: 1, hidden: true }] } } });
  await gradeAttempt(started.id, undefined, [], true);
  const staleJob = await claimCodeJob();
  assert.ok(staleJob);
  await prisma.questions.update({ where: { id: question.id }, data: { grading_config: { mode: 'EXTERNAL', testCases: [{ stdin: 'HELLO\n', expectedOutput: 'WRONG', weight: 1, hidden: true }] } } });
  await gradeAttempt(started.id, undefined, [], true);
  assert.equal(await completeCodeJob(staleJob, { tests: [{ passed: true, reason: 'PASSED', weight: 1, hidden: true }] }), false);
  const afterStale = await prisma.quiz_Attempts.findUniqueOrThrow({ where: { id: started.id } });
  assert.equal(afterStale.status, 'AUTO_GRADING');
  const latestJob = await claimCodeJob();
  assert.ok(latestJob);
  await processCodeJob(latestJob);
  assert.equal((await prisma.quiz_Attempts.findUniqueOrThrow({ where: { id: started.id } })).score, 0);
  process.stdout.write('Stale Code result cannot overwrite latest correction: PASS\n');

  await prisma.quiz_Attempt_Answers.updateMany({ where: { attempt_id: started.id, question_id: question.id }, data: { final_score: null, auto_score: null } });
  await prisma.quiz_Attempts.update({ where: { id: started.id }, data: { status: 'FAILED', grading_error: 'test infrastructure error' } });
  const retried = await fetch(`${baseUrl}/code-grading/retry`, { method: 'POST', headers: auth(instructor) });
  assert.equal(retried.status, 202);
  assert.equal((await retried.json()).data.attempt.status, 'AUTO_GRADING');
  const retryJob = await claimCodeJob();
  assert.ok(retryJob);
  await processCodeJob(retryJob);
  assert.equal((await prisma.quiz_Attempts.findUniqueOrThrow({ where: { id: started.id } })).status, 'COMPLETED');
  process.stdout.write('Instructor-only retry endpoint: PASS\n');

  await gradeAttempt(started.id, undefined, [], true);
  const abandoned = await claimCodeJob();
  assert.ok(abandoned);
  await prisma.code_Grading_Jobs.update({ where: { id: abandoned.id }, data: { lease_expires_at: new Date(0) } });
  const reclaimed = await claimCodeJob();
  assert.equal(reclaimed?.id, abandoned.id);
  assert.notEqual(reclaimed?.leaseToken, abandoned.leaseToken);
  assert.equal(await completeCodeJob(abandoned, { tests: [{ passed: true, reason: 'PASSED', weight: 1, hidden: true }] }), false);
  await processCodeJob(reclaimed);
  process.stdout.write('Expired lease rejects the old worker result: PASS\n');

  await gradeAttempt(started.id, undefined, [], true);
  for (let retry = 1; retry <= 3; retry++) {
    const failing = await claimCodeJob();
    assert.ok(failing);
    await failCodeJob(failing, new CodeRunnerInfrastructureError('Synthetic Docker outage'));
    const state = await prisma.code_Grading_Jobs.findUniqueOrThrow({ where: { id: failing.id } });
    assert.equal(state.status, retry === 3 ? 'FAILED' : 'RETRY_WAIT');
    if (retry < 3) await prisma.code_Grading_Jobs.update({ where: { id: failing.id }, data: { next_run_at: new Date(0) } });
  }
  const failed = await prisma.quiz_Attempts.findUniqueOrThrow({ where: { id: started.id }, include: { answers: true } });
  assert.equal(failed.status, 'FAILED');
  assert.equal(failed.answers.find((answer) => answer.question_id === question.id)?.final_score, null);
  process.stdout.write('Infrastructure retry exhaustion keeps Code ungraded: PASS\n');
} finally {
  if (server) await new Promise((resolve) => server.close(resolve));
  if (courseId) {
    await prisma.quiz_Attempts.deleteMany({ where: { quiz: { course_id: courseId } } });
    await prisma.courses.delete({ where: { id: courseId } });
  }
  if (studentId) await prisma.users.delete({ where: { id: studentId } });
  if (otherStudentId) await prisma.users.delete({ where: { id: otherStudentId } });
  if (instructorId) await prisma.users.delete({ where: { id: instructorId } });
  if (categoryId) await prisma.categories.delete({ where: { id: categoryId } });
  await prisma.$disconnect();
}
