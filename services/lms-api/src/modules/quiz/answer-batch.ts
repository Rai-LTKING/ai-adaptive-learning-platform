/** Một câu xuất hiện nhiều lần trong cùng lần lưu: giữ đáp án sau cùng (ON CONFLICT không cho ghi một dòng hai lần). */
export function latestAnswers<T extends { questionId: string }>(answers: T[]): T[] {
  const byId = new Map<string, T>();
  for (const answer of answers) {
    byId.delete(answer.questionId);
    byId.set(answer.questionId, answer);
  }
  return [...byId.values()];
}
