/**
 * Trạng thái nộp bài / làm quiz của một người cho các sự kiện lịch, dựng từ HAI truy vấn gộp
 * (mọi bài nộp và mọi lượt làm của người đó trong các khóa đang xem) thay vì một truy vấn cho mỗi sự kiện.
 */

export interface SubmissionRow {
  assignment_id: string;
  status: string;
  score: number | null;
  submitted_at: Date | null;
}

export interface AttemptRow {
  quiz_id: string;
  score: number;
  is_passed: boolean | null;
}

export interface SubmissionStatus {
  submission_status: string;
  score: number | null;
  is_submitted: boolean;
  submitted_at: Date | null;
}

export interface QuizAttemptStatus {
  attempts_count: number;
  is_submitted: boolean;
  is_passed: boolean;
  score: number | null;
}

export function indexSubmissions(rows: SubmissionRow[]): Map<string, SubmissionRow> {
  const map = new Map<string, SubmissionRow>();
  for (const row of rows) if (!map.has(row.assignment_id)) map.set(row.assignment_id, row);
  return map;
}

export function submissionStatus(row: SubmissionRow | undefined): SubmissionStatus {
  return {
    submission_status: row ? row.status : 'NOT_SUBMITTED',
    score: row?.score ?? null,
    is_submitted: !!row,
    submitted_at: row?.submitted_at ?? null,
  };
}

export function indexAttempts(rows: AttemptRow[]): Map<string, AttemptRow[]> {
  const map = new Map<string, AttemptRow[]>();
  for (const row of rows) {
    const list = map.get(row.quiz_id);
    if (list) list.push(row);
    else map.set(row.quiz_id, [row]);
  }
  return map;
}

/** Số lượt, đã đạt chưa và điểm cao nhất — đúng như cách tính cũ theo từng quiz. */
export function quizAttemptStatus(rows: AttemptRow[] | undefined): QuizAttemptStatus {
  const list = rows ?? [];
  return {
    attempts_count: list.length,
    is_submitted: list.length > 0,
    is_passed: list.some((a) => a.is_passed),
    score: list.length > 0 ? Math.max(...list.map((a) => a.score)) : null,
  };
}
