import { createHash } from 'crypto';
import { prisma } from '../../prisma';
import { CloudinaryService } from '../../services/cloudinary.service';
import { buildBlueprintXml, buildQuizPackageXml, QuizPackageDocument } from './quiz-xml.service';
import { buildLegacyAnswerKey, normalizeOptions } from './question.types';

function asRecord(value: unknown): Record<string, any> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, any> : null;
}

export async function loadQuizPackageDocument(quizId: string): Promise<QuizPackageDocument> {
  const quiz = await prisma.quizzes.findUnique({
    where: { id: quizId },
    include: {
      course: { include: { instructor: { select: { full_name: true } } } },
      questions: {
        where: { is_active: true },
        include: { topic: true, learning_outcome: true },
        orderBy: { order_index: 'asc' },
      },
      blueprint: {
        include: {
          rows: {
            include: { topic: true, learning_outcome: true },
            orderBy: { order_index: 'asc' },
          },
        },
      },
    },
  });
  if (!quiz) throw new Error('Quiz not found.');

  const questions = quiz.questions.map((question, index) => {
    const normalizedType = question.type === 'MCQ' ? 'SINGLE_CHOICE' : question.type;
    const options = normalizeOptions(Array.isArray(question.options) ? question.options as any : []);
    return {
      id: question.id,
      type: normalizedType,
      orderIndex: question.order_index ?? index,
      points: question.points,
      content: question.content,
      contentBlocks: question.content_blocks,
      options,
      interactionConfig: question.interaction_config,
      answerKey: asRecord(question.answer_key) || buildLegacyAnswerKey(normalizedType as any, question.correct_answer, options),
      gradingConfig: asRecord(question.grading_config) || {},
      explanation: question.explanation,
      taxonomy: {
        topicCode: question.topic?.code,
        topicName: question.topic?.name,
        outcomeCode: question.learning_outcome?.code,
        outcomeDescription: question.learning_outcome?.description,
        bloomLevel: question.bloom_level,
        difficulty: question.difficulty,
      },
    };
  });

  return {
    schemaVersion: '1.0',
    metadata: {
      id: quiz.id,
      title: quiz.title,
      subject: quiz.course?.title,
      author: quiz.course?.instructor.full_name,
      generatedAt: new Date().toISOString(),
    },
    settings: {
      timeLimit: quiz.time_limit,
      passPercentage: quiz.pass_percentage,
      quizType: quiz.quiz_type,
      shuffleOptions: quiz.shuffle_options,
      allowRetake: quiz.allow_retake,
      maxAttempts: quiz.max_attempts,
    },
    blueprint: {
      title: quiz.blueprint?.title,
      notes: quiz.blueprint?.notes,
      rows: (quiz.blueprint?.rows || []).map((row) => ({
        topicCode: row.topic?.code,
        topicName: row.topic?.name,
        outcomeCode: row.learning_outcome?.code,
        outcomeDescription: row.learning_outcome?.description,
        bloomLevel: row.bloom_level,
        difficulty: row.difficulty,
        questionType: row.question_type === 'MCQ' ? 'SINGLE_CHOICE' : row.question_type,
        targetCount: row.target_count,
        pointsPerQuestion: row.points_per_question,
      })),
    },
    questions,
    media: [],
  };
}

export async function renderQuizXml(quizId: string, kind: 'BLUEPRINT' | 'QUIZ_PACKAGE'): Promise<string> {
  const document = await loadQuizPackageDocument(quizId);
  return kind === 'BLUEPRINT' ? buildBlueprintXml(document) : buildQuizPackageXml(document);
}

export async function createQuizXmlSnapshot(quizId: string, kind: 'BLUEPRINT' | 'QUIZ_PACKAGE') {
  const xml = await renderQuizXml(quizId, kind);
  const checksum = createHash('sha256').update(xml).digest('hex');
  const latest = await prisma.quiz_Xml_Snapshots.findFirst({
    where: { quiz_id: quizId, kind },
    orderBy: { version: 'desc' },
    select: { version: true },
  });
  const version = (latest?.version || 0) + 1;
  const fileName = `${kind.toLowerCase()}_v${version}_${Date.now()}.xml`;
  const upload = await CloudinaryService.uploadBuffer(Buffer.from(xml, 'utf8'), {
    folder: `quiz-xml/${quizId}`,
    resource_type: 'raw',
    delivery_type: 'authenticated',
    public_id: fileName,
    overwrite: false,
  });

  return prisma.quiz_Xml_Snapshots.create({
    data: {
      quiz_id: quizId,
      kind,
      version,
      storage_url: upload.secure_url,
      storage_public_id: upload.public_id,
      checksum,
      byte_size: Buffer.byteLength(xml),
    },
  });
}

export async function createUploadedQuizXmlSnapshot(xml: string, ownerId: string) {
  const checksum = createHash('sha256').update(xml).digest('hex');
  const fileName = `quiz_package_${Date.now()}.xml`;
  const upload = await CloudinaryService.uploadBuffer(Buffer.from(xml, 'utf8'), {
    folder: `quiz-xml/imports/${ownerId}`,
    resource_type: 'raw',
    delivery_type: 'authenticated',
    public_id: fileName,
    overwrite: false,
  });

  return prisma.quiz_Xml_Snapshots.create({
    data: {
      kind: 'QUIZ_PACKAGE',
      version: 1,
      storage_url: upload.secure_url,
      storage_public_id: upload.public_id,
      checksum,
      byte_size: Buffer.byteLength(xml),
    },
  });
}

export async function downloadXmlSnapshot(publicId: string): Promise<Buffer> {
  const signedUrl = CloudinaryService.createSignedDownloadUrl(publicId, { resourceType: 'raw', deliveryType: 'authenticated' });
  const response = await fetch(signedUrl);
  if (!response.ok) throw new Error(`Unable to download XML snapshot (${response.status}).`);
  return Buffer.from(await response.arrayBuffer());
}
