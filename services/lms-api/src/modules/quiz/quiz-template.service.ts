import { buildQuizPackageXml, parseQuizPackageXml, QuizPackageDocument } from './quiz-xml.service';
import { questionInputSchema } from './question.types';

export interface InspectedQuizTemplateXml {
  document: QuizPackageDocument;
  canonicalXml: string;
  questionCount: number;
  totalPoints: number;
}

export function inspectQuizTemplateXml(xml: string | Buffer): InspectedQuizTemplateXml {
  const document = parseQuizPackageXml(xml);
  document.questions.forEach((question, index) => {
    const parsed = questionInputSchema.parse({
      type: question.type,
      content: question.content,
      content_blocks: question.contentBlocks,
      options: question.options,
      interaction_config: question.interactionConfig,
      answer_key: question.answerKey,
      grading_config: question.gradingConfig,
      explanation: question.explanation,
      points: question.points,
      order_index: question.orderIndex ?? index,
      bloom_level: question.taxonomy?.bloomLevel,
      difficulty: question.taxonomy?.difficulty,
    });
    const manuallyOrExternallyGraded = ['ESSAY', 'FILE_UPLOAD', 'CODE', 'LIKERT'].includes(parsed.type);
    if (!manuallyOrExternallyGraded && !parsed.correct_answer && Object.keys(parsed.answer_key || {}).length === 0) {
      throw new Error(`Question ${index + 1} requires a usable answer key.`);
    }
  });

  return {
    document,
    canonicalXml: buildQuizPackageXml(document),
    questionCount: document.questions.length,
    totalPoints: document.questions.reduce((sum, question) => sum + question.points, 0),
  };
}
