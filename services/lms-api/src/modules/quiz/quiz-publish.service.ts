import { questionContractSchema } from '@khoaluanlms/quiz-domain';
import { normalizeOptions } from './question.types';

export interface PublishQuestionRecord {
  id: string;
  type: string;
  content: string;
  options: unknown;
  interaction_config: unknown;
  answer_key: unknown;
  grading_config: unknown;
}

export interface PublishQuestionIssue {
  questionId: string;
  questionNumber: number;
  path: string;
  message: string;
}

export function validateQuestionsForPublish(questions: PublishQuestionRecord[]): PublishQuestionIssue[] {
  return questions.flatMap((question, index) => {
    const interaction = question.interaction_config && typeof question.interaction_config === 'object'
      ? { ...(question.interaction_config as Record<string, unknown>) }
      : {};
    if (['SINGLE_CHOICE', 'MULTIPLE_CHOICE', 'IMAGE_CHOICE', 'MCQ'].includes(question.type)) {
      interaction.options = normalizeOptions(question.options as any);
    }
    const result = questionContractSchema.safeParse({
      type: question.type === 'MCQ' ? 'SINGLE_CHOICE' : question.type,
      interaction,
      answerKey: question.answer_key || {},
      grading: question.grading_config || {},
    });
    if (result.success) return [];
    return result.error.issues.map((issue) => ({
      questionId: question.id,
      questionNumber: index + 1,
      path: issue.path.join('.'),
      message: issue.message,
    }));
  });
}
