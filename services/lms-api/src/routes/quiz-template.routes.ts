import { createHash, randomBytes } from 'crypto';
import { NextFunction, Response, Router } from 'express';
import multer from 'multer';
import { AssessmentType, Role, TemplateStatus } from '@prisma/client';
import { z } from 'zod';
import { authenticateToken, AuthenticatedRequest, requireRole } from '../middlewares/auth.middleware';
import { prisma } from '../prisma';
import { createQuizXmlSnapshot, createUploadedQuizXmlSnapshot, downloadXmlSnapshot } from '../modules/quiz/quiz-snapshot.service';
import { inspectQuizTemplateXml, isInvalidTemplateCopyTarget, nextQuizCopyTitle, quizTemplateCopyInputSchema } from '../modules/quiz/quiz-template.service';
import { parseQuizPackageXml } from '../modules/quiz/quiz-xml.service';
import { toLegacyCorrectAnswer } from '../modules/quiz/question.types';
import { canChangeTemplateStatus, canManageQuizTemplate, quizTemplateReadWhere, quizTemplateScopeWhere } from '../modules/quiz/quiz-template.authorization';
import { classifyQuizTemplateUploadError } from '../modules/quiz/quiz-template-upload';
import { normalizeMaxAttempts } from '../modules/quiz/quiz-update.validation';
import { sendServerError } from '../middlewares/server-error';

export const quizTemplateRouter = Router();
const uploadXml = multer({ storage: multer.memoryStorage(), limits: { fileSize: 25 * 1024 * 1024 } });
const receiveXmlUpload = (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  uploadXml.single('file')(req, res, (error) => {
    if (!error) return next();
    const failure = classifyQuizTemplateUploadError(error);
    return res.status(failure.status).json({ success: false, code: failure.code, message: failure.message });
  });
};
quizTemplateRouter.use(authenticateToken, requireRole([Role.INSTRUCTOR, Role.ADMIN]));

const templateInputSchema = z.object({
  quiz_id: z.string().uuid(),
  title: z.string().trim().min(3).max(200),
  description: z.string().trim().max(5000).optional().nullable(),
  subject: z.string().trim().max(200).optional().nullable(),
  tags: z.array(z.string().trim().min(1).max(50)).max(30).default([]),
  visibility: z.enum(['PRIVATE', 'RESTRICTED', 'PUBLIC']).default('PRIVATE'),
});

const updateTemplateSchema = templateInputSchema.omit({ quiz_id: true }).partial();
const uploadedTemplateSchema = z.object({
  title: z.string().trim().min(3).max(200).optional(),
  description: z.string().trim().max(5000).optional(),
  subject: z.string().trim().max(200).optional(),
  visibility: z.enum(['PRIVATE', 'RESTRICTED', 'PUBLIC']).default('PRIVATE'),
});
const linkHash = (token: string) => createHash('sha256').update(token).digest('hex');

async function assertCourseOwner(courseId: string, user: NonNullable<AuthenticatedRequest['user']>) {
  const course = await prisma.courses.findUnique({ where: { id: courseId }, select: { instructor_id: true } });
  if (!course) throw Object.assign(new Error('Course not found.'), { status: 404 });
  if (user.role !== Role.ADMIN && course.instructor_id !== user.id) {
    throw Object.assign(new Error('You do not have permission to manage this course.'), { status: 403 });
  }
}

async function findAccessibleTemplate(id: string, userId: string, shareToken?: string) {
  const token = shareToken ? linkHash(shareToken) : undefined;
  return prisma.shared_Quiz_Templates.findFirst({
    where: {
      id,
      status: 'ACTIVE',
      ...quizTemplateReadWhere(userId, token),
    },
    include: {
      owner: { select: { id: true, full_name: true, avatar_url: true, department: true } },
      versions: { orderBy: { version: 'desc' }, include: { xml_snapshot: true } },
    },
  });
}

quizTemplateRouter.get('/', async (req: AuthenticatedRequest, res) => {
  const user = req.user!;
  const scope = String(req.query.scope || 'available');
  const search = String(req.query.search || '').trim();
  const visibility = req.query.visibility ? String(req.query.visibility) : undefined;
  const sort = String(req.query.sort || 'UPDATED_DESC');
  const normalizedScope = ['mine', 'shared', 'removed'].includes(scope) ? scope as 'mine' | 'shared' | 'removed' : 'available';
  const where: any = { status: normalizedScope === 'removed' ? TemplateStatus.REMOVED : TemplateStatus.ACTIVE, ...quizTemplateScopeWhere(normalizedScope, user.id) };
  if (visibility && ['PRIVATE', 'RESTRICTED', 'PUBLIC'].includes(visibility)) where.visibility = visibility;
  if (search) {
    const searchFilter = [
      { title: { contains: search, mode: 'insensitive' } },
      { description: { contains: search, mode: 'insensitive' } },
      { subject: { contains: search, mode: 'insensitive' } },
      { owner: { full_name: { contains: search, mode: 'insensitive' } } },
    ];
    where.AND = [...(where.AND || []), { OR: searchFilter }];
  }

  const templates = await prisma.shared_Quiz_Templates.findMany({
    where,
    include: {
      owner: { select: { id: true, full_name: true, avatar_url: true, department: true } },
      versions: { orderBy: { version: 'desc' }, take: 1, select: { id: true, version: true, question_count: true, total_points: true, created_at: true } },
    },
    orderBy: sort === 'TITLE_ASC' ? { title: 'asc' } : sort === 'CREATED_DESC' ? { created_at: 'desc' } : { updated_at: 'desc' },
    take: 100,
  });
  return res.json({ success: true, data: { templates } });
});

quizTemplateRouter.post('/import-xml', receiveXmlUpload, async (req: AuthenticatedRequest, res) => {
  try {
    if (!req.file) return res.status(400).json({ success: false, code: 'XML_FILE_REQUIRED', message: 'An XML file is required.' });
    if (!req.file.originalname.toLowerCase().endsWith('.xml')) return res.status(400).json({ success: false, code: 'INVALID_XML_FILE_TYPE', message: 'Only .xml quiz packages are accepted.' });
    const input = uploadedTemplateSchema.parse(req.body);
    const inspected = inspectQuizTemplateXml(req.file.buffer);
    const snapshot = await createUploadedQuizXmlSnapshot(inspected.canonicalXml, req.user!.id);
    const template = await prisma.shared_Quiz_Templates.create({
      data: {
        owner_id: req.user!.id,
        title: input.title || inspected.document.metadata.title,
        description: input.description || inspected.document.metadata.description,
        subject: input.subject || inspected.document.metadata.subject,
        visibility: input.visibility,
        tags: [],
        versions: { create: { version: 1, xml_snapshot_id: snapshot.id, question_count: inspected.questionCount, total_points: inspected.totalPoints } },
      },
      include: { versions: true },
    });
    return res.status(201).json({ success: true, data: { template } });
  } catch (error: any) {
    if (error instanceof z.ZodError) return res.status(400).json({ success: false, code: 'INVALID_XML_METADATA', message: error.errors[0].message });
    return res.status(400).json({ success: false, code: 'INVALID_XML_PACKAGE', message: error.message });
  }
});

quizTemplateRouter.post('/', async (req: AuthenticatedRequest, res) => {
  try {
    const input = templateInputSchema.parse(req.body);
    const quiz = await prisma.quizzes.findUnique({
      where: { id: input.quiz_id },
      include: { course: true, _count: { select: { questions: { where: { is_active: true } } } } },
    });
    if (!quiz || !quiz.course_id) return res.status(404).json({ success: false, message: 'Quiz or its course was not found.' });
    await assertCourseOwner(quiz.course_id, req.user!);
    if (!quiz._count.questions) return res.status(400).json({ success: false, message: 'A shared quiz template must contain at least one question.' });

    const snapshot = await createQuizXmlSnapshot(quiz.id, 'QUIZ_PACKAGE');
    const existing = await prisma.shared_Quiz_Templates.findFirst({
      where: { owner_id: req.user!.id, source_quiz_id: quiz.id, status: 'ACTIVE' },
    });
    if (existing) {
      const versionNumber = existing.current_version + 1;
      const template = await prisma.$transaction(async (tx) => {
        await tx.shared_Quiz_Template_Versions.create({
          data: {
            template_id: existing.id,
            version: versionNumber,
            xml_snapshot_id: snapshot.id,
            question_count: quiz._count.questions,
            total_points: quiz.total_points || quiz._count.questions,
          },
        });
        return tx.shared_Quiz_Templates.update({
          where: { id: existing.id },
          data: {
            title: input.title,
            description: input.description,
            subject: input.subject || quiz.course?.title,
            tags: input.tags,
            visibility: input.visibility,
            current_version: versionNumber,
          },
          include: { versions: { orderBy: { version: 'desc' }, take: 1 } },
        });
      });
      return res.json({ success: true, data: { template, updated: true } });
    }
    const template = await prisma.shared_Quiz_Templates.create({
      data: {
        owner_id: req.user!.id,
        course_id: quiz.course_id,
        source_quiz_id: quiz.id,
        title: input.title,
        description: input.description,
        subject: input.subject || quiz.course?.title,
        tags: input.tags,
        visibility: input.visibility,
        versions: {
          create: {
            version: 1,
            xml_snapshot_id: snapshot.id,
            question_count: quiz._count.questions,
            total_points: quiz.total_points || quiz._count.questions,
          },
        },
      },
      include: { versions: true },
    });
    return res.status(201).json({ success: true, data: { template } });
  } catch (error: any) {
    if (error instanceof z.ZodError) return res.status(400).json({ success: false, message: error.errors[0].message });
    return sendServerError(res, error);
  }
});

quizTemplateRouter.get('/shared/:token', async (req: AuthenticatedRequest, res) => {
  const access = await prisma.shared_Quiz_Template_Access.findUnique({
    where: { link_token_hash: linkHash(req.params.token) },
    include: { template: { include: { owner: { select: { id: true, full_name: true, department: true } }, versions: { orderBy: { version: 'desc' }, take: 1 } } } },
  });
  if (!access || access.revoked_at || (access.expires_at && access.expires_at <= new Date()) || access.template.status !== 'ACTIVE' || access.template.visibility === 'PRIVATE') {
    return res.status(404).json({ success: false, message: 'Share link is invalid or has expired.' });
  }
  await prisma.shared_Quiz_Templates.update({ where: { id: access.template_id }, data: { view_count: { increment: 1 } } });
  return res.json({ success: true, data: { template: access.template } });
});

quizTemplateRouter.get('/:id', async (req: AuthenticatedRequest, res) => {
  const template = await findAccessibleTemplate(req.params.id, req.user!.id, req.query.shareToken as string | undefined);
  if (!template) return res.status(404).json({ success: false, message: 'Template not found or access denied.' });
  await prisma.shared_Quiz_Templates.update({ where: { id: template.id }, data: { view_count: { increment: 1 } } });
  return res.json({ success: true, data: { template } });
});

quizTemplateRouter.patch('/:id', async (req: AuthenticatedRequest, res) => {
  try {
    const input = updateTemplateSchema.parse(req.body);
    const template = await prisma.shared_Quiz_Templates.findUnique({ where: { id: req.params.id } });
    if (!template) return res.status(404).json({ success: false, message: 'Template not found.' });
    if (!canManageQuizTemplate(req.user!.role, req.user!.id, template.owner_id)) return res.status(403).json({ success: false, code: 'TEMPLATE_OWNER_REQUIRED', message: 'Only the owner can edit this template.' });
    const updated = await prisma.shared_Quiz_Templates.update({ where: { id: template.id }, data: input as any });
    return res.json({ success: true, data: { template: updated } });
  } catch (error: any) {
    if (error instanceof z.ZodError) return res.status(400).json({ success: false, message: error.errors[0].message });
    return sendServerError(res, error);
  }
});

quizTemplateRouter.delete('/:id', async (req: AuthenticatedRequest, res) => {
  const template = await prisma.shared_Quiz_Templates.findUnique({ where: { id: req.params.id }, select: { owner_id: true, status: true } });
  if (!template) return res.status(404).json({ success: false, code: 'TEMPLATE_NOT_FOUND', message: 'Không tìm thấy đề trong ngân hàng.' });
  if (!canManageQuizTemplate(req.user!.role, req.user!.id, template.owner_id)) return res.status(403).json({ success: false, code: 'TEMPLATE_OWNER_REQUIRED', message: 'Chỉ chủ sở hữu mới có thể xóa đề.' });
  if (!canChangeTemplateStatus(template.status, 'remove')) return res.status(409).json({ success: false, code: 'TEMPLATE_NOT_ACTIVE', message: 'Chỉ có thể xóa đề đang hoạt động.' });
  await prisma.shared_Quiz_Templates.updateMany({ where: { id: req.params.id, status: TemplateStatus.ACTIVE }, data: { status: TemplateStatus.REMOVED } });
  return res.json({ success: true, message: 'Đã chuyển đề vào mục đã xóa.' });
});

quizTemplateRouter.post('/:id/restore', async (req: AuthenticatedRequest, res) => {
  const template = await prisma.shared_Quiz_Templates.findUnique({ where: { id: req.params.id }, select: { owner_id: true, status: true } });
  if (!template) return res.status(404).json({ success: false, code: 'TEMPLATE_NOT_FOUND', message: 'Không tìm thấy đề trong ngân hàng.' });
  if (!canManageQuizTemplate(req.user!.role, req.user!.id, template.owner_id)) return res.status(403).json({ success: false, code: 'TEMPLATE_OWNER_REQUIRED', message: 'Chỉ chủ sở hữu mới có thể khôi phục đề.' });
  if (!canChangeTemplateStatus(template.status, 'restore')) return res.status(409).json({ success: false, code: 'TEMPLATE_NOT_REMOVED', message: 'Đề này không nằm trong mục đã xóa.' });
  await prisma.shared_Quiz_Templates.updateMany({ where: { id: req.params.id, status: TemplateStatus.REMOVED }, data: { status: TemplateStatus.ACTIVE } });
  return res.json({ success: true, message: 'Đã khôi phục đề.' });
});

quizTemplateRouter.post('/:id/versions', async (req: AuthenticatedRequest, res) => {
  const template = await prisma.shared_Quiz_Templates.findUnique({ where: { id: req.params.id }, include: { source_quiz: { include: { _count: { select: { questions: { where: { is_active: true } } } } } } } });
  if (!template || !template.source_quiz_id || !template.source_quiz) return res.status(404).json({ success: false, message: 'Template source quiz not found.' });
  if (req.user!.role !== Role.ADMIN && template.owner_id !== req.user!.id) return res.status(403).json({ success: false, message: 'Only the owner can publish a new version.' });
  const snapshot = await createQuizXmlSnapshot(template.source_quiz_id, 'QUIZ_PACKAGE');
  const versionNumber = template.current_version + 1;
  const version = await prisma.$transaction(async (tx) => {
    const created = await tx.shared_Quiz_Template_Versions.create({
      data: { template_id: template.id, version: versionNumber, xml_snapshot_id: snapshot.id, question_count: template.source_quiz!._count.questions, total_points: template.source_quiz!.total_points },
    });
    await tx.shared_Quiz_Templates.update({ where: { id: template.id }, data: { current_version: versionNumber } });
    return created;
  });
  return res.status(201).json({ success: true, data: { version } });
});

quizTemplateRouter.get('/:id/download', async (req: AuthenticatedRequest, res) => {
  try {
    const template = await findAccessibleTemplate(req.params.id, req.user!.id, req.query.shareToken as string | undefined);
    if (!template) return res.status(404).json({ success: false, message: 'Template not found or access denied.' });
    const requestedVersion = req.query.version ? Number(req.query.version) : template.current_version;
    const version = template.versions.find((item) => item.version === requestedVersion);
    if (!version) return res.status(404).json({ success: false, message: 'Template version not found.' });
    const xml = await downloadXmlSnapshot(version.xml_snapshot.storage_public_id);
    await prisma.shared_Quiz_Templates.update({ where: { id: template.id }, data: { download_count: { increment: 1 } } });
    const safeName = template.title.replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 80) || 'quiz-template';
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${safeName}-v${version.version}.xml"`);
    return res.send(xml);
  } catch (error: any) {
    return sendServerError(res, error);
  }
});

quizTemplateRouter.post('/:id/share-link', async (req: AuthenticatedRequest, res) => {
  const template = await prisma.shared_Quiz_Templates.findUnique({ where: { id: req.params.id } });
  if (!template) return res.status(404).json({ success: false, message: 'Template not found.' });
  if (req.user!.role !== Role.ADMIN && template.owner_id !== req.user!.id) return res.status(403).json({ success: false, message: 'Only the owner can create share links.' });
  if (template.status !== 'ACTIVE' || template.visibility !== 'RESTRICTED') return res.status(409).json({ success: false, code: 'TEMPLATE_LINK_NOT_ALLOWED', message: 'Chỉ đề đang ở mức Theo link mới có thể tạo link chia sẻ.' });
  const token = randomBytes(32).toString('base64url');
  const expiresAt = req.body?.expires_at ? new Date(req.body.expires_at) : null;
  const access = await prisma.shared_Quiz_Template_Access.create({ data: { template_id: template.id, link_token_hash: linkHash(token), expires_at: expiresAt } });
  return res.status(201).json({ success: true, data: { accessId: access.id, token, expiresAt } });
});

quizTemplateRouter.post('/:id/share', async (req: AuthenticatedRequest, res) => {
  const template = await prisma.shared_Quiz_Templates.findUnique({ where: { id: req.params.id } });
  if (!template) return res.status(404).json({ success: false, message: 'Template not found.' });
  if (req.user!.role !== Role.ADMIN && template.owner_id !== req.user!.id) return res.status(403).json({ success: false, message: 'Only the owner can share this template.' });
  return res.status(409).json({ success: false, code: 'SHARE_LINK_REQUIRED', message: 'Không hỗ trợ chia sẻ trực tiếp theo tài khoản. Hãy chuyển đề sang Theo link và tạo link chia sẻ.' });
});

quizTemplateRouter.delete('/:id/access/:accessId', async (req: AuthenticatedRequest, res) => {
  const template = await prisma.shared_Quiz_Templates.findUnique({ where: { id: req.params.id } });
  if (!template) return res.status(404).json({ success: false, message: 'Template not found.' });
  if (req.user!.role !== Role.ADMIN && template.owner_id !== req.user!.id) return res.status(403).json({ success: false, message: 'Only the owner can revoke access.' });
  await prisma.shared_Quiz_Template_Access.updateMany({ where: { id: req.params.accessId, template_id: template.id }, data: { revoked_at: new Date() } });
  return res.json({ success: true });
});

quizTemplateRouter.post('/:id/copy', async (req: AuthenticatedRequest, res) => {
  try {
    const input = quizTemplateCopyInputSchema.parse(req.body);
    await assertCourseOwner(input.course_id, req.user!);
    const targetQuiz = input.target_quiz_id ? await prisma.quizzes.findFirst({
      where: { id: input.target_quiz_id, course_id: input.course_id },
      select: { id: true, status: true },
    }) : null;
    if (input.target_quiz_id && !targetQuiz) return res.status(404).json({ success: false, message: 'Quiz đích không tồn tại trong khóa học.' });
    if (isInvalidTemplateCopyTarget(input.target_quiz_id, targetQuiz)) return res.status(409).json({ success: false, code: 'TARGET_QUIZ_NOT_DRAFT', message: 'Chỉ có thể thay thế toàn bộ một quiz đang ở trạng thái bản nháp.' });
    const template = await findAccessibleTemplate(req.params.id, req.user!.id, input.share_token);
    if (!template) return res.status(404).json({ success: false, message: 'Template not found or access denied.' });
    const versionNumber = input.version || template.current_version;
    const version = template.versions.find((item) => item.version === versionNumber);
    if (!version) return res.status(404).json({ success: false, message: 'Template version not found.' });
    const document = parseQuizPackageXml(await downloadXmlSnapshot(version.xml_snapshot.storage_public_id));
    const settings: any = document.settings || {};

    const created = await prisma.$transaction(async (tx) => {
      const topicIds = new Map<string, string>();
      const outcomeIds = new Map<string, string>();
      const resolveTopic = async (taxonomy: any) => {
        if (!taxonomy?.topicCode) return null;
        if (topicIds.has(taxonomy.topicCode)) return topicIds.get(taxonomy.topicCode)!;
        const topic = await tx.course_Question_Topics.upsert({
          where: { course_id_code: { course_id: input.course_id, code: taxonomy.topicCode } },
          update: { name: taxonomy.topicName || taxonomy.topicCode },
          create: { course_id: input.course_id, code: taxonomy.topicCode, name: taxonomy.topicName || taxonomy.topicCode },
        });
        topicIds.set(taxonomy.topicCode, topic.id);
        return topic.id;
      };
      const resolveOutcome = async (taxonomy: any) => {
        if (!taxonomy?.outcomeCode) return null;
        if (outcomeIds.has(taxonomy.outcomeCode)) return outcomeIds.get(taxonomy.outcomeCode)!;
        const outcome = await tx.course_Learning_Outcomes.upsert({
          where: { course_id_code: { course_id: input.course_id, code: taxonomy.outcomeCode } },
          update: { description: taxonomy.outcomeDescription || taxonomy.outcomeCode },
          create: { course_id: input.course_id, code: taxonomy.outcomeCode, description: taxonomy.outcomeDescription || taxonomy.outcomeCode },
        });
        outcomeIds.set(taxonomy.outcomeCode, outcome.id);
        return outcome.id;
      };

      // Chỉ lấy câu hỏi: thêm sau các câu đang có của quiz đích.
      const appendOnly = Boolean(input.questions_only && targetQuiz);
      if (appendOnly && input.replace_questions) await tx.questions.deleteMany({ where: { quiz_id: targetQuiz!.id } });
      const offset = appendOnly ? await tx.questions.count({ where: { quiz_id: targetQuiz!.id, is_active: true } }) : 0;
      const questionData: any[] = [];
      for (const [index, question] of document.questions.entries()) {
        const options = Array.isArray(question.options) ? question.options : [];
        questionData.push({
          content: question.content,
          content_blocks: question.contentBlocks as any,
          type: question.type as any,
          options: options as any,
          interaction_config: question.interactionConfig as any,
          answer_key: question.answerKey as any,
          grading_config: question.gradingConfig as any,
          correct_answer: toLegacyCorrectAnswer(question.answerKey as any),
          explanation: question.explanation,
          points: question.points,
          order_index: offset + (question.orderIndex ?? index),
          topic_id: await resolveTopic(question.taxonomy),
          learning_outcome_id: await resolveOutcome(question.taxonomy),
          bloom_level: question.taxonomy?.bloomLevel as any,
          difficulty: question.taxonomy?.difficulty as any,
        });
      }

      const existingTitles = targetQuiz ? [] : await tx.quizzes.findMany({
        where: { OR: [{ course_id: input.course_id }, { lesson: { course_id: input.course_id } }] },
        select: { title: true },
      });
      const quizData = {
          course_id: input.course_id,
          title: targetQuiz ? (input.title || document.metadata.title) : nextQuizCopyTitle(input.title || template.title, existingTitles.map((item) => item.title)),
          time_limit: Number(settings.timeLimit) || 15,
          pass_percentage: Number(settings.passPercentage) || 60,
          quiz_type: settings.quizType || 'REGULAR',
          shuffle_options: Boolean(settings.shuffleOptions),
          allow_retake: settings.allowRetake !== false,
          max_attempts: normalizeMaxAttempts(settings.allowRetake !== false, Number(settings.maxAttempts) || 0),
          status: 'DRAFT',
          total_points: questionData.reduce((sum, question) => sum + question.points, 0),
          questions: { create: questionData },
      };
      let quiz;
      if (appendOnly) {
        await tx.questions.createMany({ data: questionData.map((question) => ({ ...question, quiz_id: targetQuiz!.id })) });
        const total = await tx.questions.aggregate({ where: { quiz_id: targetQuiz!.id, is_active: true }, _sum: { points: true } });
        quiz = await tx.quizzes.update({ where: { id: targetQuiz!.id }, data: { total_points: total._sum.points || 0 } });
      } else if (targetQuiz) {
        await tx.questions.deleteMany({ where: { quiz_id: targetQuiz.id } });
        await tx.quiz_Blueprints.deleteMany({ where: { quiz_id: targetQuiz.id } });
        quiz = await tx.quizzes.update({
          where: { id: targetQuiz.id },
          data: {
            title: quizData.title,
            time_limit: quizData.time_limit,
            pass_percentage: quizData.pass_percentage,
            quiz_type: quizData.quiz_type,
            shuffle_options: quizData.shuffle_options,
            allow_retake: quizData.allow_retake,
            max_attempts: quizData.max_attempts,
            total_points: quizData.total_points,
            questions: quizData.questions,
          },
        });
        const assessmentType = quiz.quiz_type === 'PRACTICE' ? AssessmentType.PRACTICE
          : quiz.quiz_type === 'MIDTERM' ? AssessmentType.MIDTERM
            : quiz.quiz_type === 'FINAL' ? AssessmentType.FINAL : AssessmentType.REGULAR;
        const assessmentWeight = quiz.quiz_type === 'PRACTICE' ? 0 : quiz.quiz_type === 'MIDTERM' ? 30 : quiz.quiz_type === 'FINAL' ? 50 : 20;
        await tx.assessments.updateMany({ where: { quiz_id: quiz.id }, data: { title: quiz.title, type: assessmentType, weight: assessmentWeight } });
      } else {
        quiz = await tx.quizzes.create({ data: quizData as any });
      }

      const keepBlueprint = appendOnly && Boolean(await tx.quiz_Blueprints.findUnique({ where: { quiz_id: quiz.id }, select: { id: true } }));
      if (document.blueprint.rows.length && !keepBlueprint) {
        const rows: any[] = [];
        for (const [index, row] of document.blueprint.rows.entries()) {
          rows.push({
            topic_id: await resolveTopic(row),
            learning_outcome_id: await resolveOutcome(row),
            bloom_level: row.bloomLevel as any,
            difficulty: row.difficulty as any,
            question_type: row.questionType as any,
            target_count: Number(row.targetCount) || 0,
            points_per_question: Number(row.pointsPerQuestion) || 0,
            order_index: index,
          });
        }
        await tx.quiz_Blueprints.create({ data: { quiz_id: quiz.id, title: document.blueprint.title, notes: document.blueprint.notes, rows: { create: rows } } });
      }

      await tx.shared_Quiz_Template_Copies.upsert({
        where: { template_version_id_target_quiz_id: { template_version_id: version.id, target_quiz_id: quiz.id } },
        update: { copied_by: req.user!.id },
        create: { template_id: template.id, template_version_id: version.id, target_quiz_id: quiz.id, copied_by: req.user!.id },
      });
      await tx.shared_Quiz_Templates.update({ where: { id: template.id }, data: { use_count: { increment: 1 } } });
      return quiz;
    });

    return res.status(targetQuiz ? 200 : 201).json({ success: true, data: { quiz: created, replaced: Boolean(targetQuiz) } });
  } catch (error: any) {
    if (error instanceof z.ZodError) return res.status(400).json({ success: false, message: error.errors[0].message });
    return sendServerError(res, error);
  }
});

quizTemplateRouter.post('/:id/reports', async (req: AuthenticatedRequest, res) => {
  const reason = z.string().trim().min(10).max(2000).parse(req.body?.reason);
  const template = await findAccessibleTemplate(req.params.id, req.user!.id);
  if (!template) return res.status(404).json({ success: false, message: 'Template not found or access denied.' });
  const report = await prisma.shared_Quiz_Template_Reports.upsert({
    where: { template_id_reporter_id: { template_id: template.id, reporter_id: req.user!.id } },
    update: { reason, status: 'OPEN', resolution: null, resolved_at: null },
    create: { template_id: template.id, reporter_id: req.user!.id, reason },
  });
  return res.status(201).json({ success: true, data: { report } });
});

quizTemplateRouter.patch('/:id/moderation', requireRole([Role.ADMIN]), async (req: AuthenticatedRequest, res) => {
  const input = z.object({ status: z.enum(['ACTIVE', 'HIDDEN', 'REMOVED']), resolution: z.string().trim().max(2000).optional() }).parse(req.body);
  const template = await prisma.shared_Quiz_Templates.update({ where: { id: req.params.id }, data: { status: input.status } });
  if (input.resolution) {
    await prisma.shared_Quiz_Template_Reports.updateMany({ where: { template_id: template.id, status: 'OPEN' }, data: { status: 'RESOLVED', resolution: input.resolution, resolved_at: new Date() } });
  }
  return res.json({ success: true, data: { template } });
});
