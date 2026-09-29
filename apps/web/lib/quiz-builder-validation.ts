import { questionContractSchema } from '@khoaluanlms/quiz-domain';
import type { QuestionDraft } from './quiz-types';

export interface QuizBuilderSettings {
  title: string;
  timeLimit: number;
  passPercentage: number;
  startDate: string;
  dueDate: string;
  maxAttempts: number;
  questionLimit?: number | null;
  resultVisibility?: 'FULL_REVIEW' | 'SCORE_ONLY' | 'AFTER_DUE_DATE' | 'HIDDEN';
}

function hasContent(question: QuestionDraft): boolean {
  if (question.content.trim()) return true;
  return Boolean(question.content_blocks?.some((block) => {
    if (block.type === 'text') return Boolean(block.text.trim());
    if (block.type === 'code') return Boolean(block.code.trim());
    return Boolean(block.url.trim());
  }));
}

export function validateQuizSettings(settings: QuizBuilderSettings): string[] {
  const issues: string[] = [];
  if (settings.questionLimit != null && (!Number.isInteger(settings.questionLimit) || settings.questionLimit < 1)) issues.push('Số câu ra đề phải là số nguyên lớn hơn 0.');
  if (settings.resultVisibility === 'AFTER_DUE_DATE' && !settings.dueDate) issues.push('Cần đặt hạn đóng để xem điểm sau khi hết hạn.');
  if (settings.title.trim().length < 3) issues.push('Tiêu đề phải có ít nhất 3 ký tự.');
  if (!Number.isInteger(settings.timeLimit) || settings.timeLimit <= 0) issues.push('Thời gian làm bài phải là số phút lớn hơn 0.');
  if (!Number.isFinite(settings.passPercentage) || settings.passPercentage < 0 || settings.passPercentage > 100) issues.push('Điểm đạt phải nằm trong khoảng 0–100%.');
  if (!Number.isInteger(settings.maxAttempts) || settings.maxAttempts < 0) issues.push('Số lượt làm phải là số nguyên không âm.');
  if (settings.startDate && Number.isNaN(new Date(settings.startDate).getTime())) issues.push('Thời gian mở không hợp lệ.');
  if (settings.dueDate && Number.isNaN(new Date(settings.dueDate).getTime())) issues.push('Thời gian đóng không hợp lệ.');
  if (settings.startDate && settings.dueDate && new Date(settings.startDate) >= new Date(settings.dueDate)) {
    issues.push('Thời gian đóng phải sau thời gian mở.');
  }
  return issues;
}

function validateOptionReferences(question: QuestionDraft): string[] {
  if (!['SINGLE_CHOICE', 'MULTIPLE_CHOICE', 'IMAGE_CHOICE'].includes(question.type)) return [];
  const optionIds = new Set(question.options.map((option) => option.id));
  const requiredIds = typeof question.answer_key.optionId === 'string'
    ? [question.answer_key.optionId]
    : Array.isArray(question.answer_key.optionIds) ? question.answer_key.optionIds.map(String) : [];
  const issues: string[] = [];
  if (question.options.some((option) => !option.text.trim() && !option.imageUrl)) issues.push('còn lựa chọn chưa có nội dung');
  if (!requiredIds.length) issues.push('chưa chọn đáp án đúng');
  if (requiredIds.some((id) => !optionIds.has(id))) issues.push('đáp án đúng không còn tồn tại trong danh sách lựa chọn');
  return issues;
}

export function validateQuizQuestions(questions: QuestionDraft[]): string[] {
  if (!questions.length) return ['Quiz phải có ít nhất một câu hỏi.'];
  return questions.flatMap((question, index) => {
    const prefix = `Câu ${index + 1}`;
    if (!hasContent(question)) return [`${prefix} chưa có nội dung.`];
    const issues: string[] = [];
    if (!Number.isFinite(Number(question.points)) || Number(question.points) <= 0) issues.push('điểm phải lớn hơn 0');
    issues.push(...validateOptionReferences(question));
    if (question.type === 'LIKERT' && question.grading_config.scored !== false) {
      const statements = Array.isArray(question.interaction_config.statements) ? question.interaction_config.statements : [];
      const levels = Array.isArray(question.interaction_config.levels) ? question.interaction_config.levels : [];
      const scores = question.answer_key.scores && typeof question.answer_key.scores === 'object' ? question.answer_key.scores : {};
      const missingStandard = statements.some((statement: any, statementIndex: number) => {
        const statementId = typeof statement === 'string' ? `statement-${statementIndex + 1}` : String(statement.id);
        const row = scores[statementId];
        return !row || !levels.some((level: any, levelIndex: number) => {
          const levelId = typeof level === 'string' ? `level-${levelIndex + 1}` : String(level.id);
          return Number(row[levelId]) === 1;
        });
      });
      if (missingStandard) issues.push('chưa chọn đáp án chuẩn cho tất cả phát biểu Likert');
    }
    const interaction = { ...(question.interaction_config || {}) };
    if (['SINGLE_CHOICE', 'MULTIPLE_CHOICE', 'IMAGE_CHOICE'].includes(question.type)) interaction.options = question.options;
    const contract = questionContractSchema.safeParse({
      type: question.type,
      interaction,
      answerKey: question.answer_key || {},
      grading: question.grading_config || {},
    });
    if (!contract.success) {
      const contractIssues = contract.error.issues.filter((issue) => {
        if (question.type !== 'ORDERING') return true;
        const path = issue.path.join('.');
        return path !== 'interaction.items' && path !== 'answerKey.order';
      });
      if (question.type === 'ORDERING' && (question.interaction_config.items || []).length < 2) {
        issues.push('cần ít nhất 2 mục để sắp xếp');
      }
      issues.push(...contractIssues.map((issue) => `${issue.path.join('.') || 'cấu hình'}: ${issue.message}`));
    }
    return Array.from(new Set(issues)).map((issue) => `${prefix}: ${issue}.`);
  });
}

export function validateQuizBuilderStep(step: number, settings: QuizBuilderSettings, questions: QuestionDraft[]): string[] {
  if (step === 1) return validateQuizSettings(settings);
  const questionIssues = validateQuizQuestions(questions);
  if (settings.questionLimit != null && settings.questionLimit > questions.length) questionIssues.push('Số câu ra đề không được vượt quá số câu hiện có.');
  if (step === 2) return questionIssues;
  return [...validateQuizSettings(settings), ...questionIssues];
}
