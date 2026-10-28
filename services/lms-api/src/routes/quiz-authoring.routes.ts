import { Router } from 'express';
import multer from 'multer';
import { Prisma, Role } from '@prisma/client';
import { z } from 'zod';
import { authenticateToken, AuthenticatedRequest, requireRole } from '../middlewares/auth.middleware';
import { prisma } from '../prisma';
import { validateQuizBlueprint } from '../modules/quiz/blueprint.service';
import { createQuizXmlSnapshot, renderQuizXml } from '../modules/quiz/quiz-snapshot.service';
import { parseQuizPackageXml } from '../modules/quiz/quiz-xml.service';
import { buildLegacyAnswerKey, normalizeOptions, QUESTION_TYPES, questionInputSchema, toLegacyCorrectAnswer } from '../modules/quiz/question.types';
import { validateQuestionsForPublish } from '../modules/quiz/quiz-publish.service';
import { aiDraftInsertSchema, selectAiDraftQuestions } from '../modules/quiz/ai-drafts.service';
import { aiBlueprintApplySchema, readBlueprintProposal, resolveBlueprintRows, resolveQuestionTags, uniqueCode } from '../modules/quiz/ai-blueprint.service';
import { createQuizVersionWithClient } from '../modules/quiz/quiz-version.service';
import { sendServerError } from '../middlewares/server-error';

export const quizAuthoringRouter = Router();
const uploadXml = multer({ storage: multer.memoryStorage(), limits: { fileSize: 25 * 1024 * 1024 } });
quizAuthoringRouter.use(authenticateToken, requireRole([Role.INSTRUCTOR, Role.ADMIN]));

const blueprintRowSchema = z.object({
  topic_id: z.string().uuid().optional().nullable(),
  learning_outcome_id: z.string().uuid().optional().nullable(),
  bloom_level: z.enum(['REMEMBER', 'UNDERSTAND', 'APPLY', 'ANALYZE', 'EVALUATE', 'CREATE']).optional().nullable(),
  difficulty: z.enum(['EASY', 'MEDIUM', 'HARD']).optional().nullable(),
  question_type: z.enum(['SINGLE_CHOICE', 'MULTIPLE_CHOICE', 'TRUE_FALSE', 'YES_NO', 'SHORT_ANSWER', 'FILL_BLANK', 'ESSAY', 'NUMERIC', 'MATCHING', 'ORDERING', 'DROPDOWN', 'RATING', 'LIKERT', 'IMAGE_CHOICE', 'HOTSPOT', 'DRAG_DROP', 'CODE', 'FILE_UPLOAD']).optional().nullable(),
  target_count: z.number().int().min(0),
  points_per_question: z.number().positive(),
});

async function ownedQuiz(quizId: string, req: AuthenticatedRequest) {
  const quiz = await prisma.quizzes.findUnique({ where: { id: quizId }, include: { course: true, lesson: { include: { course: true } }, _count: { select: { attempts: true, questions: { where: { is_active: true } } } } } });
  if (!quiz) throw Object.assign(new Error('Quiz not found.'), { status: 404 });
  if (req.user!.role !== Role.ADMIN && (quiz.course?.instructor_id || quiz.lesson?.course.instructor_id) !== req.user!.id) {
    throw Object.assign(new Error('You do not have permission to manage this quiz.'), { status: 403 });
  }
  return quiz;
}

function questionCreateData(quizId: string, input: z.infer<typeof questionInputSchema>, orderIndex: number) {
  const options = normalizeOptions(input.options);
  const answerKey = input.answer_key || buildLegacyAnswerKey(input.type, input.correct_answer, options) || {};
  return {
    quiz_id: quizId,
    content: input.content,
    content_blocks: input.content_blocks as Prisma.InputJsonValue | undefined,
    type: input.type,
    options: options as Prisma.InputJsonValue,
    interaction_config: (input.interaction_config || {}) as Prisma.InputJsonValue,
    answer_key: answerKey as Prisma.InputJsonValue,
    grading_config: (input.grading_config || {}) as Prisma.InputJsonValue,
    correct_answer: toLegacyCorrectAnswer(answerKey),
    explanation: input.explanation,
    points: input.points,
    order_index: input.order_index ?? orderIndex,
    bank_revision_id: input.bank_revision_id,
    topic_id: input.topic_id,
    learning_outcome_id: input.learning_outcome_id,
    bloom_level: input.bloom_level,
    difficulty: input.difficulty,
  };
}

quizAuthoringRouter.get('/:id/taxonomy', async (req: AuthenticatedRequest, res) => {
  try {
    const quiz = await ownedQuiz(req.params.id, req);
    if (!quiz.course_id) return res.status(400).json({ success: false, message: 'Quiz is not linked to a course.' });
    const [topics, outcomes] = await Promise.all([
      prisma.course_Question_Topics.findMany({ where: { course_id: quiz.course_id }, orderBy: { order_index: 'asc' } }),
      prisma.course_Learning_Outcomes.findMany({ where: { course_id: quiz.course_id }, orderBy: { code: 'asc' } }),
    ]);
    return res.json({ success: true, data: { topics, outcomes } });
  } catch (error: any) {
    return sendServerError(res, error);
  }
});

quizAuthoringRouter.put('/:id/taxonomy', async (req: AuthenticatedRequest, res) => {
  try {
    const quiz = await ownedQuiz(req.params.id, req);
    if (!quiz.course_id) return res.status(400).json({ success: false, message: 'Quiz is not linked to a course.' });
    const input = z.object({
      topics: z.array(z.object({ code: z.string().trim().min(1), name: z.string().trim().min(1), order_index: z.number().int().min(0).optional() })).default([]),
      outcomes: z.array(z.object({ code: z.string().trim().min(1), description: z.string().trim().min(1) })).default([]),
    }).parse(req.body);
    await prisma.$transaction(async (tx) => {
      for (const topic of input.topics) {
        await tx.course_Question_Topics.upsert({ where: { course_id_code: { course_id: quiz.course_id!, code: topic.code } }, update: { name: topic.name, order_index: topic.order_index || 0 }, create: { course_id: quiz.course_id!, ...topic } });
      }
      for (const outcome of input.outcomes) {
        await tx.course_Learning_Outcomes.upsert({ where: { course_id_code: { course_id: quiz.course_id!, code: outcome.code } }, update: { description: outcome.description }, create: { course_id: quiz.course_id!, ...outcome } });
      }
    });
    return res.json({ success: true });
  } catch (error: any) {
    if (error instanceof z.ZodError) return res.status(400).json({ success: false, message: error.errors[0].message });
    return sendServerError(res, error);
  }
});

quizAuthoringRouter.get('/:id/blueprint', async (req: AuthenticatedRequest, res) => {
  try {
    await ownedQuiz(req.params.id, req);
    const blueprint = await prisma.quiz_Blueprints.findUnique({ where: { quiz_id: req.params.id }, include: { rows: { include: { topic: true, learning_outcome: true }, orderBy: { order_index: 'asc' } } } });
    const validation = await validateQuizBlueprint(req.params.id);
    return res.json({ success: true, data: { blueprint, validation } });
  } catch (error: any) {
    return sendServerError(res, error);
  }
});

quizAuthoringRouter.put('/:id/blueprint', async (req: AuthenticatedRequest, res) => {
  try {
    await ownedQuiz(req.params.id, req);
    const input = z.object({ title: z.string().trim().max(200).optional().nullable(), notes: z.string().trim().max(5000).optional().nullable(), rows: z.array(blueprintRowSchema).max(500) }).parse(req.body);
    const blueprint = await prisma.$transaction(async (tx) => {
      const existing = await tx.quiz_Blueprints.upsert({
        where: { quiz_id: req.params.id },
        update: { title: input.title, notes: input.notes, version: { increment: 1 } },
        create: { quiz_id: req.params.id, title: input.title, notes: input.notes },
      });
      await tx.quiz_Blueprint_Rows.deleteMany({ where: { blueprint_id: existing.id } });
      if (input.rows.length) await tx.quiz_Blueprint_Rows.createMany({ data: input.rows.map((row, index) => ({ ...row, blueprint_id: existing.id, order_index: index })) as any });
      return tx.quiz_Blueprints.findUnique({ where: { id: existing.id }, include: { rows: { orderBy: { order_index: 'asc' } } } });
    });
    const validation = await validateQuizBlueprint(req.params.id);
    return res.json({ success: true, data: { blueprint, validation } });
  } catch (error: any) {
    if (error instanceof z.ZodError) return res.status(400).json({ success: false, message: error.errors[0].message });
    return sendServerError(res, error);
  }
});

// Ma trận của các quiz khác trong cùng khóa để dùng lại (chủ đề / CLO là danh mục của khóa nên chép sang được nguyên vẹn).
quizAuthoringRouter.get('/:id/blueprint/sources', async (req: AuthenticatedRequest, res) => {
  try {
    const quiz = await ownedQuiz(req.params.id, req);
    const courseId = quiz.course_id || quiz.lesson?.course_id;
    if (!courseId) return res.json({ success: true, data: { sources: [] } });
    const blueprints = await prisma.quiz_Blueprints.findMany({
      where: { quiz_id: { not: quiz.id }, rows: { some: {} }, quiz: { OR: [{ course_id: courseId }, { lesson: { course_id: courseId } }] } },
      include: { quiz: { select: { id: true, title: true, status: true } }, rows: { select: { target_count: true, points_per_question: true } } },
      orderBy: { updated_at: 'desc' },
      take: 50,
    });
    const sources = blueprints.map((blueprint) => ({
      quiz_id: blueprint.quiz.id,
      quiz_title: blueprint.quiz.title,
      quiz_status: blueprint.quiz.status,
      title: blueprint.title,
      rows: blueprint.rows.length,
      target_count: blueprint.rows.reduce((sum, row) => sum + row.target_count, 0),
      target_points: blueprint.rows.reduce((sum, row) => sum + row.target_count * row.points_per_question, 0),
      updated_at: blueprint.updated_at,
    }));
    return res.json({ success: true, data: { sources } });
  } catch (error: any) {
    return sendServerError(res, error);
  }
});

// Chép ma trận của quiz khác (cùng khóa) sang quiz này, thay ma trận hiện tại.
quizAuthoringRouter.post('/:id/blueprint/copy', async (req: AuthenticatedRequest, res) => {
  try {
    const quiz = await ownedQuiz(req.params.id, req);
    const { source_quiz_id } = z.object({ source_quiz_id: z.string().uuid() }).parse(req.body);
    const source = await ownedQuiz(source_quiz_id, req);
    const courseId = quiz.course_id || quiz.lesson?.course_id;
    if (!courseId || (source.course_id || source.lesson?.course_id) !== courseId) {
      return res.status(400).json({ success: false, message: 'Chỉ chép được ma trận từ quiz cùng khóa học.' });
    }
    const from = await prisma.quiz_Blueprints.findUnique({ where: { quiz_id: source.id }, include: { rows: { orderBy: { order_index: 'asc' } } } });
    if (!from?.rows.length) return res.status(404).json({ success: false, message: 'Quiz nguồn chưa có ma trận.' });
    const blueprint = await prisma.$transaction(async (tx) => {
      const target = await tx.quiz_Blueprints.upsert({
        where: { quiz_id: quiz.id },
        update: { title: from.title, notes: from.notes, version: { increment: 1 } },
        create: { quiz_id: quiz.id, title: from.title, notes: from.notes },
      });
      await tx.quiz_Blueprint_Rows.deleteMany({ where: { blueprint_id: target.id } });
      await tx.quiz_Blueprint_Rows.createMany({
        data: from.rows.map((row, index) => ({
          blueprint_id: target.id,
          order_index: index,
          topic_id: row.topic_id,
          learning_outcome_id: row.learning_outcome_id,
          bloom_level: row.bloom_level,
          difficulty: row.difficulty,
          question_type: row.question_type,
          target_count: row.target_count,
          points_per_question: row.points_per_question,
        })),
      });
      return tx.quiz_Blueprints.findUnique({ where: { id: target.id }, include: { rows: { orderBy: { order_index: 'asc' } } } });
    });
    const validation = await validateQuizBlueprint(quiz.id);
    return res.json({ success: true, data: { blueprint, validation } });
  } catch (error: any) {
    if (error instanceof z.ZodError) return res.status(400).json({ success: false, message: error.errors[0].message });
    return sendServerError(res, error);
  }
});

quizAuthoringRouter.get('/:id/blueprint/validate', async (req: AuthenticatedRequest, res) => {
  try {
    await ownedQuiz(req.params.id, req);
    return res.json({ success: true, data: { validation: await validateQuizBlueprint(req.params.id) } });
  } catch (error: any) {
    return sendServerError(res, error);
  }
});

quizAuthoringRouter.get('/:id/export/:kind', async (req: AuthenticatedRequest, res) => {
  try {
    const quiz = await ownedQuiz(req.params.id, req);
    const kind = req.params.kind === 'blueprint' ? 'BLUEPRINT' : req.params.kind === 'package' ? 'QUIZ_PACKAGE' : null;
    if (!kind) return res.status(400).json({ success: false, message: 'Export kind must be blueprint or package.' });
    const xml = await renderQuizXml(quiz.id, kind);
    const safeName = quiz.title.replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 80) || 'quiz';
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${safeName}-${req.params.kind}.xml"`);
    return res.send(xml);
  } catch (error: any) {
    return sendServerError(res, error);
  }
});

quizAuthoringRouter.post('/:id/questions/structured', async (req: AuthenticatedRequest, res) => {
  try {
    const quiz = await ownedQuiz(req.params.id, req);
    if (quiz.status !== 'DRAFT') return res.status(409).json({ success: false, message: 'Published quiz content is immutable.' });
    const input = questionInputSchema.parse(req.body);
    const question = await prisma.questions.create({ data: questionCreateData(quiz.id, input, quiz._count.questions) });
    await prisma.quizzes.update({ where: { id: quiz.id }, data: { total_points: { increment: input.points } } });
    return res.status(201).json({ success: true, data: { question } });
  } catch (error: any) {
    if (error instanceof z.ZodError) return res.status(400).json({ success: false, message: error.errors[0].message });
    return sendServerError(res, error);
  }
});

// Thêm câu hỏi do AI soạn (đã được giảng viên chọn trong hộp thoại "Tạo câu hỏi bằng AI") vào quiz nháp.
quizAuthoringRouter.post('/:id/ai-drafts', async (req: AuthenticatedRequest, res) => {
  try {
    const quiz = await ownedQuiz(req.params.id, req);
    if (quiz.status !== 'DRAFT') {
      return res.status(409).json({ success: false, message: 'Chỉ thêm câu hỏi AI vào quiz đang ở trạng thái nháp. Quiz đã công bố không bị AI thay đổi.' });
    }
    const { job_id, indices } = aiDraftInsertSchema.parse(req.body);
    const courseId = quiz.course_id || quiz.lesson?.course_id;
    const job = await prisma.aI_Generated_Contents.findUnique({ where: { id: job_id } });
    if (!job || job.kind !== 'QUIZ_DRAFT' || job.course_id !== courseId) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy bộ câu hỏi AI của khóa học này.' });
    }
    if (job.quiz_id && job.quiz_id !== quiz.id) return res.status(409).json({ success: false, message: 'Bộ câu hỏi này được tạo cho một quiz khác.' });
    if (!['READY', 'APPROVED'].includes(job.status)) return res.status(409).json({ success: false, message: 'Bộ câu hỏi AI chưa tạo xong.' });

    const selection = selectAiDraftQuestions(job.content, indices);
    if (!selection.accepted.length) {
      const reason = selection.skipped.length ? 'Các câu đã chọn đã được thêm vào quiz trước đó.' : selection.rejected[0]?.reason || 'Chưa chọn câu hỏi nào.';
      return res.status(selection.skipped.length ? 409 : 400).json({ success: false, message: reason, data: { rejected: selection.rejected } });
    }
    const content = (job.content || {}) as Record<string, any>;
    const created = await prisma.$transaction(async (tx) => {
      const base = await tx.questions.count({ where: { quiz_id: quiz.id, is_active: true } });
      const rows = [];
      for (const [offset, item] of selection.accepted.entries()) {
        rows.push(await tx.questions.create({
          data: {
            ...questionCreateData(quiz.id, item.input, base + offset),
            is_ai_generated: true,
            ai_source: (item.source ?? Prisma.JsonNull) as Prisma.InputJsonValue,
          },
        }));
      }
      const total = await tx.questions.aggregate({ where: { quiz_id: quiz.id, is_active: true }, _sum: { points: true } });
      await tx.quizzes.update({ where: { id: quiz.id }, data: { total_points: total._sum.points || 0 } });
      const inserted = Array.from(new Set([...(Array.isArray(content.inserted) ? content.inserted : []), ...selection.accepted.map((item) => item.index)]));
      await tx.aI_Generated_Contents.update({
        where: { id: job.id },
        data: { status: 'APPROVED', approved_by: req.user!.id, approved_at: new Date(), quiz_id: quiz.id, content: { ...content, inserted } as Prisma.InputJsonValue },
      });
      return rows;
    });
    return res.status(201).json({ success: true, data: { created: created.length, questions: created, rejected: selection.rejected } });
  } catch (error: any) {
    if (error instanceof z.ZodError) return res.status(400).json({ success: false, message: error.errors[0].message });
    return sendServerError(res, error);
  }
});

// Áp dụng ma trận đề AI đề xuất từ các câu đang có (kind QUIZ_BLUEPRINT): tạo chủ đề / CLO mới, lưu ma trận, trả về
// nhãn từng câu để trình soạn quiz gắn vào câu hỏi.
quizAuthoringRouter.post('/:id/ai-blueprint', async (req: AuthenticatedRequest, res) => {
  try {
    const quiz = await ownedQuiz(req.params.id, req);
    const courseId = quiz.course_id || quiz.lesson?.course_id;
    if (!courseId) return res.status(400).json({ success: false, message: 'Quiz chưa gắn với khóa học.' });
    const { job_id, title } = aiBlueprintApplySchema.parse(req.body);
    const job = await prisma.aI_Generated_Contents.findUnique({ where: { id: job_id } });
    if (!job || job.kind !== 'QUIZ_BLUEPRINT' || job.quiz_id !== quiz.id) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy ma trận AI đề xuất cho quiz này.' });
    }
    if (!['READY', 'APPROVED'].includes(job.status)) return res.status(409).json({ success: false, message: 'AI chưa lập xong ma trận.' });
    const proposal = readBlueprintProposal(job.content);
    if (!proposal) return res.status(422).json({ success: false, message: 'Ma trận AI đề xuất không hợp lệ, hãy cho AI lập lại.' });

    const result = await prisma.$transaction(async (tx) => {
      const [topics, outcomes] = await Promise.all([
        tx.course_Question_Topics.findMany({ where: { course_id: courseId }, select: { id: true, code: true, order_index: true } }),
        tx.course_Learning_Outcomes.findMany({ where: { course_id: courseId }, select: { id: true, code: true } }),
      ]);
      const topicIds = new Set(topics.map((topic) => topic.id));
      const outcomeIds = new Set(outcomes.map((outcome) => outcome.id));
      const maps = { topics: new Map<string, string>(), outcomes: new Map<string, string>() };
      const takenTopics = new Set(topics.flatMap((topic) => (topic.code ? [topic.code.toLowerCase()] : [])));
      const takenOutcomes = new Set(outcomes.map((outcome) => outcome.code.toLowerCase()));
      let order = topics.reduce((max, topic) => Math.max(max, topic.order_index), -1);
      for (const topic of proposal.topics) {
        if (!topic.new) {
          if (topic.id && topicIds.has(topic.id)) maps.topics.set(topic.key, topic.id);
          continue;
        }
        order += 1;
        const created = await tx.course_Question_Topics.create({ data: { course_id: courseId, name: topic.name, code: uniqueCode(topic.code, 'C', takenTopics), order_index: order } });
        maps.topics.set(topic.key, created.id);
      }
      for (const outcome of proposal.outcomes) {
        if (!outcome.new) {
          if (outcome.id && outcomeIds.has(outcome.id)) maps.outcomes.set(outcome.key, outcome.id);
          continue;
        }
        const created = await tx.course_Learning_Outcomes.create({ data: { course_id: courseId, code: uniqueCode(outcome.code, 'CLO', takenOutcomes), description: outcome.description } });
        maps.outcomes.set(outcome.key, created.id);
      }
      const rows = resolveBlueprintRows(proposal, maps, QUESTION_TYPES);
      const blueprintTitle = title?.trim() || proposal.title || null;
      const existing = await tx.quiz_Blueprints.upsert({
        where: { quiz_id: quiz.id },
        update: { title: blueprintTitle, version: { increment: 1 } },
        create: { quiz_id: quiz.id, title: blueprintTitle },
      });
      await tx.quiz_Blueprint_Rows.deleteMany({ where: { blueprint_id: existing.id } });
      await tx.quiz_Blueprint_Rows.createMany({ data: rows.map((row, index) => ({ ...row, blueprint_id: existing.id, order_index: index })) as any });
      await tx.aI_Generated_Contents.update({ where: { id: job.id }, data: { status: 'APPROVED', approved_by: req.user!.id, approved_at: new Date() } });
      const blueprint = await tx.quiz_Blueprints.findUnique({ where: { id: existing.id }, include: { rows: { orderBy: { order_index: 'asc' } } } });
      return { blueprint, questionTags: resolveQuestionTags(proposal, maps) };
    });
    const validation = await validateQuizBlueprint(quiz.id);
    return res.json({ success: true, data: { blueprint: result.blueprint, validation, question_tags: result.questionTags } });
  } catch (error: any) {
    if (error instanceof z.ZodError) return res.status(400).json({ success: false, message: error.errors[0].message });
    return sendServerError(res, error);
  }
});

quizAuthoringRouter.post('/:id/import-xml', uploadXml.single('file'), async (req: AuthenticatedRequest, res) => {
  try {
    const quiz = await ownedQuiz(req.params.id, req);
    if (quiz.status !== 'DRAFT') return res.status(409).json({ success: false, message: 'XML can only be imported into a draft quiz.' });
    if (!req.file) return res.status(400).json({ success: false, message: 'An XML file is required.' });
    const mode = req.body.mode === 'replace' ? 'replace' : 'append';
    const document = parseQuizPackageXml(req.file.buffer);
    const inputs = document.questions.map((question, index) => questionInputSchema.parse({
      type: question.type,
      content: question.content,
      content_blocks: question.contentBlocks,
      options: question.options,
      interaction_config: question.interactionConfig,
      answer_key: question.answerKey,
      grading_config: question.gradingConfig,
      explanation: question.explanation,
      points: question.points,
      order_index: mode === 'append' ? quiz._count.questions + index : index,
      bloom_level: question.taxonomy?.bloomLevel,
      difficulty: question.taxonomy?.difficulty,
    }));
    await prisma.$transaction(async (tx) => {
      if (mode === 'replace') await tx.questions.deleteMany({ where: { quiz_id: quiz.id } });
      await tx.questions.createMany({ data: inputs.map((input, index) => questionCreateData(quiz.id, input, index)) });
      const total = await tx.questions.aggregate({ where: { quiz_id: quiz.id }, _sum: { points: true } });
      await tx.quizzes.update({ where: { id: quiz.id }, data: { total_points: total._sum.points || 0 } });
    });
    return res.status(201).json({ success: true, data: { imported: inputs.length, metadata: document.metadata } });
  } catch (error: any) {
    if (error instanceof z.ZodError) return res.status(400).json({ success: false, message: error.errors[0].message });
    return sendServerError(res, error);
  }
});

quizAuthoringRouter.post('/:id/results/release', async (req: AuthenticatedRequest, res) => {
  try {
    const quiz = await ownedQuiz(req.params.id, req);
    if (quiz.status !== 'PUBLISHED' || quiz.result_visibility !== 'HIDDEN') return res.status(409).json({ success: false, code: 'RESULT_RELEASE_NOT_ALLOWED', message: 'Chỉ quiz đã phát hành ở chế độ ẩn điểm mới có thể công bố.' });
    const updated = await prisma.quizzes.update({ where: { id: quiz.id }, data: { grades_released_at: quiz.grades_released_at || new Date() } });
    return res.json({ success: true, data: { gradesReleasedAt: updated.grades_released_at } });
  } catch (error: any) {
    return sendServerError(res, error);
  }
});

quizAuthoringRouter.post('/:id/publish', async (req: AuthenticatedRequest, res) => {
  try {
    const quiz = await ownedQuiz(req.params.id, req);
    if (!quiz._count.questions) return res.status(400).json({ success: false, message: 'A quiz must contain at least one question before publication.' });
    if (quiz.status !== 'DRAFT') return res.status(409).json({ success: false, code: 'QUIZ_NOT_DRAFT', message: 'Chỉ có thể phát hành quiz đang ở trạng thái bản nháp.' });
    const questions = await prisma.questions.findMany({ where: { quiz_id: quiz.id, is_active: true }, orderBy: { order_index: 'asc' } });
    if (quiz.question_limit && quiz.question_limit > questions.length) return res.status(400).json({ success: false, code: 'INVALID_QUESTION_LIMIT', message: 'Số câu ra đề vượt quá số câu có trong quiz.' });
    if (quiz.result_visibility === 'AFTER_DUE_DATE' && !quiz.due_date) return res.status(400).json({ success: false, code: 'DUE_DATE_REQUIRED', message: 'Cần đặt hạn làm bài để công bố điểm sau khi hết hạn.' });
    const questionIssues = validateQuestionsForPublish(questions);
    if (questionIssues.length) {
      return res.status(400).json({
        success: false,
        code: 'QUESTION_VALIDATION_FAILED',
        message: 'Một số câu hỏi chưa đủ dữ liệu để phát hành.',
        details: { issues: questionIssues },
      });
    }
    const validation = await validateQuizBlueprint(quiz.id);
    if (validation.configured && !validation.valid && req.body?.acknowledge_blueprint_mismatch !== true) {
      return res.status(409).json({ success: false, code: 'BLUEPRINT_MISMATCH', message: 'The quiz does not match its blueprint. Confirm the mismatch to publish.', data: { validation } });
    }
    const [blueprintSnapshot, packageSnapshot] = await Promise.all([
      createQuizXmlSnapshot(quiz.id, 'BLUEPRINT'),
      createQuizXmlSnapshot(quiz.id, 'QUIZ_PACKAGE'),
    ]);
    const { updated, version } = await prisma.$transaction(async (tx) => {
      const updatedQuiz = await tx.quizzes.update({ where: { id: quiz.id }, data: { status: 'PUBLISHED' } });
      const createdVersion = await createQuizVersionWithClient(tx, quiz.id, req.user!.id, 'Initial publication');
      return { updated: updatedQuiz, version: createdVersion };
    });
    return res.json({ success: true, data: { quiz: updated, version, validation, snapshots: [blueprintSnapshot, packageSnapshot] } });
  } catch (error: any) {
    return sendServerError(res, error);
  }
});
