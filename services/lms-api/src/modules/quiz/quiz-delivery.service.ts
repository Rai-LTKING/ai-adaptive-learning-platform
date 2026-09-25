import { randomInt } from 'node:crypto';
import { QuizVersionQuestion, QuizVersionSnapshot } from './quiz-version.service';

export function chooseQuestionIds(snapshot: QuizVersionSnapshot, random: (max: number) => number = randomInt): string[] {
  const pool = [...snapshot.questions];
  const limit = snapshot.settings.question_limit;
  if (snapshot.settings.shuffle_questions || (limit != null && limit < pool.length)) {
    for (let index = pool.length - 1; index > 0; index--) {
      const other = random(index + 1);
      [pool[index], pool[other]] = [pool[other], pool[index]];
    }
  }
  return pool.slice(0, limit == null ? pool.length : Math.min(limit, pool.length)).map((question) => question.id);
}

export function selectedQuestions(questions: QuizVersionQuestion[], ids: string[] | null | undefined): QuizVersionQuestion[] {
  if (!ids?.length) return questions; // Attempts predating this feature used the complete version.
  const byId = new Map(questions.map((question) => [question.id, question]));
  return ids.flatMap((id) => {
    const question = byId.get(id);
    return question ? [question] : [];
  });
}
