import { Router } from 'express';
import { Prisma, Role } from '@prisma/client';
import { z } from 'zod';
import { authenticateToken, AuthenticatedRequest, requireRole } from '../middlewares/auth.middleware';
import { prisma } from '../prisma';
import { questionInputSchema, QUESTION_TYPES, toLegacyCorrectAnswer } from '../modules/quiz/question.types';
import { questionBankRevisionData } from '../modules/quiz/question-bank-sync.service';

export const questionBankRouter = Router();
questionBankRouter.use(authenticateToken, requireRole([Role.INSTRUCTOR, Role.ADMIN]));

export const questionBankQuerySchema = z.object({
  course_id: z.string().uuid(),
  search: z.string().trim().max(200).optional(),
  type: z.enum(QUESTION_TYPES).optional(),
  difficulty: z.enum(['EASY', 'MEDIUM', 'HARD']).optional(),
  bloom_level: z.enum(['REMEMBER', 'UNDERSTAND', 'APPLY', 'ANALYZE', 'EVALUATE', 'CREATE']).optional(),
  topic_id: z.string().uuid().optional(),
  learning_outcome_id: z.string().uuid().optional(),
  owner_id: z.string().uuid().optional(),
  scope: z.enum(['available', 'mine', 'shared']).default('available'),
  cursor: z.string().uuid().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(30),
  sort: z.enum(['UPDATED_DESC', 'CREATED_DESC', 'TITLE_ASC']).default('UPDATED_DESC'),
});

export const questionBankBulkSchema = z.discriminatedUnion('action', [
  z.object({ course_id: z.string().uuid(), ids: z.array(z.string().uuid()).min(1).max(200), action: z.literal('ARCHIVE') }),
  z.object({ course_id: z.string().uuid(), ids: z.array(z.string().uuid()).min(1).max(200), action: z.literal('MOVE_TOPIC'), topic_id: z.string().uuid().nullable() }),
  z.object({ course_id: z.string().uuid(), ids: z.array(z.string().uuid()).min(1).max(200), action: z.literal('SET_TAGS'), tags: z.array(z.string().trim().min(1)).max(30) }),
]);

async function assertCourseOwner(courseId: string, req: AuthenticatedRequest) {
  const course = await prisma.courses.findUnique({ where: { id: courseId }, select: { instructor_id: true } });
  if (!course) throw Object.assign(new Error('Course not found.'), { status: 404 });
  if (req.user!.role !== Role.ADMIN && course.instructor_id !== req.user!.id) {
    throw Object.assign(new Error('You do not have permission to manage this course question bank.'), { status: 403 });
  }
}

export function questionBankScopeWhere(scope: 'available' | 'mine' | 'shared', userId: string): Prisma.Question_Bank_ItemsWhereInput {
  if (scope === 'mine') return { owner_id: userId };
  if (scope === 'shared') return { owner_id: { not: userId } };
  return {};
}

export function canManageQuestionBankItem(role: Role, userId: string, ownerId: string): boolean {
  return role === Role.ADMIN || userId === ownerId;
}

questionBankRouter.get('/', async (req: AuthenticatedRequest, res) => {
  try {
    const query = questionBankQuerySchema.parse(req.query);
    const courseId = query.course_id;
    await assertCourseOwner(courseId, req);
    const revisionFilter = query.type || query.difficulty || query.bloom_level || query.topic_id || query.learning_outcome_id ? {
      ...(query.type ? { type: query.type } : {}),
      ...(query.difficulty ? { difficulty: query.difficulty } : {}),
      ...(query.bloom_level ? { bloom_level: query.bloom_level } : {}),
      ...(query.topic_id ? { topic_id: query.topic_id } : {}),
      ...(query.learning_outcome_id ? { learning_outcome_id: query.learning_outcome_id } : {}),
    } : undefined;
    const where: Prisma.Question_Bank_ItemsWhereInput = {
      course_id: courseId,
      is_archived: false,
      ...(query.owner_id ? { owner_id: query.owner_id } : questionBankScopeWhere(query.scope, req.user!.id)),
      ...(query.search ? { OR: [
        { title: { contains: query.search, mode: 'insensitive' } },
        { revisions: { some: { content: { contains: query.search, mode: 'insensitive' } } } },
      ] } : {}),
      ...(revisionFilter ? { revisions: { some: revisionFilter } } : {}),
    };
    const orderBy: Prisma.Question_Bank_ItemsOrderByWithRelationInput = query.sort === 'TITLE_ASC'
      ? { title: 'asc' }
      : query.sort === 'CREATED_DESC' ? { created_at: 'desc' } : { updated_at: 'desc' };
    const items = await prisma.question_Bank_Items.findMany({
      where,
      include: {
        owner: { select: { id: true, full_name: true } },
        revisions: { orderBy: { version: 'desc' }, take: 1, include: { topic: true, learning_outcome: true } },
      },
      orderBy,
      ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
      take: query.limit + 1,
    });
    const hasMore = items.length > query.limit;
    const pageItems = hasMore ? items.slice(0, query.limit) : items;
    return res.json({ success: true, data: { items: pageItems, nextCursor: hasMore ? pageItems[pageItems.length - 1]?.id : null } });
  } catch (error: any) {
    if (error instanceof z.ZodError) return res.status(400).json({ success: false, message: error.errors[0].message });
    return res.status(error.status || 500).json({ success: false, message: error.message });
  }
});

questionBankRouter.post('/bulk', async (req: AuthenticatedRequest, res) => {
  try {
    const body = questionBankBulkSchema.parse(req.body);
    await assertCourseOwner(body.course_id, req);
    const items = await prisma.question_Bank_Items.findMany({
      where: { id: { in: body.ids }, course_id: body.course_id, is_archived: false },
      include: { revisions: { orderBy: { version: 'desc' }, take: 1 } },
    });
    if (items.length !== new Set(body.ids).size) return res.status(404).json({ success: false, message: 'Một hoặc nhiều câu hỏi không tồn tại trong khóa học.' });
    if (items.some((item) => !canManageQuestionBankItem(req.user!.role, req.user!.id, item.owner_id))) {
      return res.status(403).json({ success: false, message: 'Bạn chỉ có thể thay đổi câu hỏi do mình sở hữu.' });
    }
    if (body.action === 'ARCHIVE') {
      await prisma.question_Bank_Items.updateMany({ where: { id: { in: body.ids }, course_id: body.course_id }, data: { is_archived: true } });
      return res.json({ success: true, data: { affected: items.length } });
    }
    if (body.action === 'MOVE_TOPIC' && body.topic_id) {
      const topic = await prisma.course_Question_Topics.findFirst({ where: { id: body.topic_id, course_id: body.course_id } });
      if (!topic) return res.status(400).json({ success: false, message: 'Chủ đề không thuộc khóa học này.' });
    }
    await prisma.$transaction(items.map((item) => {
      const revision = item.revisions[0];
      const version = item.current_version + 1;
      return prisma.question_Bank_Items.update({
        where: { id: item.id },
        data: {
          current_version: version,
          revisions: { create: {
            version,
            type: revision.type,
            content: revision.content,
            content_blocks: revision.content_blocks as Prisma.InputJsonValue | undefined,
            options: revision.options as Prisma.InputJsonValue,
            interaction_config: revision.interaction_config as Prisma.InputJsonValue,
            answer_key: revision.answer_key as Prisma.InputJsonValue,
            grading_config: revision.grading_config as Prisma.InputJsonValue,
            explanation: revision.explanation,
            explanation_blocks: revision.explanation_blocks as Prisma.InputJsonValue | undefined,
            points: revision.points,
            topic_id: body.action === 'MOVE_TOPIC' ? body.topic_id : revision.topic_id,
            learning_outcome_id: revision.learning_outcome_id,
            bloom_level: revision.bloom_level,
            difficulty: revision.difficulty,
            tags: body.action === 'SET_TAGS' ? body.tags : revision.tags as Prisma.InputJsonValue,
          } },
        },
      });
    }));
    return res.json({ success: true, data: { affected: items.length } });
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
        revisions: { create: questionBankRevisionData(body.question, 1) },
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
    if (!canManageQuestionBankItem(req.user!.role, req.user!.id, existing.owner_id)) return res.status(403).json({ success: false, message: 'Bạn chỉ có thể sửa câu hỏi do mình sở hữu.' });
    const version = existing.current_version + 1;
    const item = await prisma.question_Bank_Items.update({
      where: { id: existing.id },
      data: {
        title: body.title,
        current_version: version,
        revisions: { create: questionBankRevisionData(body.question, version) },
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
    if (!canManageQuestionBankItem(req.user!.role, req.user!.id, existing.owner_id)) return res.status(403).json({ success: false, message: 'Bạn chỉ có thể lưu trữ câu hỏi do mình sở hữu.' });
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
