import { prisma } from '../../prisma';

export interface BlueprintValidationRow {
  rowId: string;
  targetCount: number;
  actualCount: number;
  targetPoints: number;
  actualPoints: number;
  matches: boolean;
}

export async function validateQuizBlueprint(quizId: string) {
  const quiz = await prisma.quizzes.findUnique({
    where: { id: quizId },
    include: { blueprint: { include: { rows: { orderBy: { order_index: 'asc' } } } }, questions: true },
  });
  if (!quiz) throw Object.assign(new Error('Quiz not found.'), { status: 404 });
  if (!quiz.blueprint) {
    return { valid: true, configured: false, rows: [], unmatchedQuestionIds: quiz.questions.map((question) => question.id), targetCount: 0, actualCount: quiz.questions.length, targetPoints: 0, actualPoints: quiz.questions.reduce((sum, question) => sum + question.points, 0) };
  }

  const matchedIds = new Set<string>();
  const rows: BlueprintValidationRow[] = quiz.blueprint.rows.map((row) => {
    const matching = quiz.questions.filter((question) => {
      const type = question.type === 'MCQ' ? 'SINGLE_CHOICE' : question.type;
      const expectedType = row.question_type === 'MCQ' ? 'SINGLE_CHOICE' : row.question_type;
      const matches = (!row.topic_id || question.topic_id === row.topic_id) &&
        (!row.learning_outcome_id || question.learning_outcome_id === row.learning_outcome_id) &&
        (!row.bloom_level || question.bloom_level === row.bloom_level) &&
        (!row.difficulty || question.difficulty === row.difficulty) &&
        (!expectedType || type === expectedType);
      if (matches) matchedIds.add(question.id);
      return matches;
    });
    const targetPoints = row.target_count * row.points_per_question;
    const actualPoints = matching.reduce((sum, question) => sum + question.points, 0);
    return {
      rowId: row.id,
      targetCount: row.target_count,
      actualCount: matching.length,
      targetPoints,
      actualPoints,
      matches: matching.length === row.target_count && Math.abs(actualPoints - targetPoints) < 0.0001,
    };
  });

  return {
    valid: rows.every((row) => row.matches),
    configured: true,
    rows,
    unmatchedQuestionIds: quiz.questions.filter((question) => !matchedIds.has(question.id)).map((question) => question.id),
    targetCount: rows.reduce((sum, row) => sum + row.targetCount, 0),
    actualCount: quiz.questions.length,
    targetPoints: rows.reduce((sum, row) => sum + row.targetPoints, 0),
    actualPoints: quiz.questions.reduce((sum, question) => sum + question.points, 0),
  };
}

