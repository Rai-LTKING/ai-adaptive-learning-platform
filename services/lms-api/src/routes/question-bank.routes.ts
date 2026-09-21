import { Router } from 'express';
import { Prisma, Role } from '@prisma/client';
import { z } from 'zod';
import { authenticateToken, AuthenticatedRequest, requireRole } from '../middlewares/auth.middleware';
import { prisma } from '../prisma';
import { buildLegacyAnswerKey, normalizeOptions, questionInputSchema, toLegacyCorrectAnswer } from '../modules/quiz/question.types';

export const questionBankRouter = Router();
questionBankRouter.use(authenticateToken, requireRole([Role.INSTRUCTOR, Role.ADMIN]));

async function assertCourseOwner(courseId: string, req: AuthenticatedRequest) {
  const course = await prisma.courses.findUnique({ where: { id: courseId }, select: { instructor_id: true } });
  if (!course) throw Object.assign(new Error('Course not found.'), { status: 404 });
  if (req.user!.role !== Role.ADMIN && course.instructor_id !== req.user!.id) {
    throw Object.assign(new Error('You do not have permission to manage this course question bank.'), { status: 403 });
  }
}

function revisionData(input: z.infer<typeof questionInputSchema>, version: number) {
  const options = normalizeOptions(input.options);
  const answerKey = input.answer_key || buildLegacyAnswerKey(input.type, input.correct_answer, options) || {};
  return {
    version,
    type: input.type,
    content: input.content,
    content_blocks: input.content_blocks as Prisma.InputJsonValue | undefined,
    options: options as Prisma.InputJsonValue,
    interaction_config: (input.interaction_config || {}) as Prisma.InputJsonValue,
    answer_key: answerKey as Prisma.InputJsonValue,
    grading_config: (input.grading_config || {}) as Prisma.InputJsonValue,
    explanation: input.explanation,
    points: input.points,
    topic_id: input.topic_id,
    learning_outcome_id: input.learning_outcome_id,
    bloom_level: input.bloom_level,
    difficulty: input.difficulty,
    tags: (input.tags || []) as Prisma.InputJsonValue,
  };
}

questionBankRouter.get('/', async (req: AuthenticatedRequest, res) => {
  try {
    const courseId = z.string().uuid().parse(req.query.course_id);
    await assertCourseOwner(courseId, req);
    const search = String(req.query.search || '').trim();
    const type = req.query.type ? String(req.query.type) : undefined;
    const difficulty = req.query.difficulty ? String(req.query.difficulty) : undefined;
    const bloom = req.query.bloom_level ? String(req.query.bloom_level) : undefined;
    const items = await prisma.question_Bank_Items.findMany({
      where: {
        course_id: courseId,
        is_archived: false,
        ...(search ? { title: { contains: search, mode: 'insensitive' } } : {}),
        ...((type || difficulty || bloom) ? { revisions: { some: {
          ...(type ? { type: type as any } : {}),
          ...(difficulty ? { difficulty: difficulty as any } : {}),
          ...(bloom ? { bloom_level: bloom as any } : {}),
        } } } : {}),
      },
      include: {
        owner: { select: { id: true, full_name: true } },
        revisions: { orderBy: { version: 'desc' }, take: 1, include: { topic: true, learning_outcome: true } },
      },
      orderBy: { updated_at: 'desc' },
      take: 200,
    });
    return res.json({ success: true, data: { items } });
  } catch (error: any) {
    if (error instanceof z.ZodError) return res.status(400).json({ success: false, message: error.errors[0].message });
    return res.status(error.status || 500).json({ success: false, message: error.message });
  }
});

questionBankRouter.post('/', async (req: AuthenticatedRequest, res) => {
  try {
    const body = z.object({ course_id: z.string().uuid(), title: z.string().trim().min(3), question: questionInputSchema }).parse(req.body);
    await assertCourseOwner(body.course_id, req);
    const item = await prisma.question_Bank_Items.create({
      data: {
        course_id: body.course_id,
        owner_id: req.user!.id,
        title: body.title,
        revisions: { create: revisionData(body.question, 1) },
      },
      include: { revisions: true },
    });
    return res.status(201).json({ success: true, data: { item } });
  } catch (error: any) {
    if (error instanceof z.ZodError) return res.status(400).json({ success: false, message: error.errors[0].message });
    return res.status(error.status || 500).json({ success: false, message: error.message });
  }
});

questionBankRouter.get('/:id', async (req: AuthenticatedRequest, res) => {
  const item = await prisma.question_Bank_Items.findUnique({ where: { id: req.params.id }, include: { revisions: { orderBy: { version: 'desc' }, include: { topic: true, learning_outcome: true } }, owner: { select: { id: true, full_name: true } } } });
  if (!item) return res.status(404).json({ success: false, message: 'Question bank item not found.' });
  try {
    await assertCourseOwner(item.course_id, req);
    return res.json({ success: true, data: { item } });
  } catch (error: any) {
    return res.status(error.status || 500).json({ success: false, message: error.message });
  }
});

questionBankRouter.put('/:id', async (req: AuthenticatedRequest, res) => {
  try {
    const body = z.object({ title: z.string().trim().min(3).optional(), question: questionInputSchema }).parse(req.body);
    const existing = await prisma.question_Bank_Items.findUnique({ where: { id: req.params.id } });
    if (!existing) return res.status(404).json({ success: false, message: 'Question bank item not found.' });
    await assertCourseOwner(existing.course_id, req);
    const version = existing.current_version + 1;
    const item = await prisma.question_Bank_Items.update({
      where: { id: existing.id },
      data: {
        title: body.title,
        current_version: version,
        revisions: { create: revisionData(body.question, version) },
      },
      include: { revisions: { orderBy: { version: 'desc' }, take: 1 } },
    });
    return res.json({ success: true, data: { item } });
  } catch (error: any) {
    if (error instanceof z.ZodError) return res.status(400).json({ success: false, message: error.errors[0].message });
    return res.status(error.status || 500).json({ success: false, message: error.message });
  }
});

questionBankRouter.delete('/:id', async (req: AuthenticatedRequest, res) => {
  const existing = await prisma.question_Bank_Items.findUnique({ where: { id: req.params.id } });
  if (!existing) return res.status(404).json({ success: false, message: 'Question bank item not found.' });
  try {
    await assertCourseOwner(existing.course_id, req);
    await prisma.question_Bank_Items.update({ where: { id: existing.id }, data: { is_archived: true } });
    return res.json({ success: true });
  } catch (error: any) {
    return res.status(error.status || 500).json({ success: false, message: error.message });
  }
});

questionBankRouter.post('/:id/add-to-quiz', async (req: AuthenticatedRequest, res) => {
  try {
    const body = z.object({ quiz_id: z.string().uuid(), revision: z.number().int().positive().optional() }).parse(req.body);
    const item = await prisma.question_Bank_Items.findUnique({ where: { id: req.params.id }, include: { revisions: { orderBy: { version: 'desc' } } } });
    if (!item) return res.status(404).json({ success: false, message: 'Question bank item not found.' });
    const quiz = await prisma.quizzes.findUnique({ where: { id: body.quiz_id }, include: { _count: { select: { questions: true } } } });
    if (!quiz || !quiz.course_id || quiz.course_id !== item.course_id) return res.status(400).json({ success: false, message: 'Question and quiz must belong to the same course.' });
    await assertCourseOwner(quiz.course_id, req);
    if (quiz.status !== 'DRAFT') return res.status(409).json({ success: false, message: 'Published quizzes cannot accept new questions.' });
    const revision = body.revision ? item.revisions.find((entry) => entry.version === body.revision) : item.revisions[0];
    if (!revision) return res.status(404).json({ success: false, message: 'Question revision not found.' });
    const answerKey = revision.answer_key as Record<string, unknown>;
    const question = await prisma.questions.create({
      data: {
        quiz_id: quiz.id,
        bank_revision_id: revision.id,
        content: revision.content,
        content_blocks: revision.content_blocks as Prisma.InputJsonValue | undefined,
        type: revision.type,
        options: revision.options as Prisma.InputJsonValue,
        interaction_config: revision.interaction_config as Prisma.InputJsonValue,
        answer_key: revision.answer_key as Prisma.InputJsonValue,
        grading_config: revision.grading_config as Prisma.InputJsonValue,
        correct_answer: toLegacyCorrectAnswer(answerKey),
        explanation: revision.explanation,
        points: revision.points,
        order_index: quiz._count.questions,
        topic_id: revision.topic_id,
        learning_outcome_id: revision.learning_outcome_id,
        bloom_level: revision.bloom_level,
        difficulty: revision.difficulty,
      },
    });
    await prisma.quizzes.update({ where: { id: quiz.id }, data: { total_points: { increment: revision.points } } });
    return res.status(201).json({ success: true, data: { question } });
  } catch (error: any) {
    if (error instanceof z.ZodError) return res.status(400).json({ success: false, message: error.errors[0].message });
    return res.status(error.status || 500).json({ success: false, message: error.message });
  }
});

