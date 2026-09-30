/**
 * Nộp / sửa bài tập: giữ lại thời điểm nộp lần đầu và ghi nhận mỗi lần sinh viên sửa bài sau khi đã nộp,
 * để giảng viên biết bài có bị thay đổi sau khi nộp (sau hạn, sau khi đã chấm...).
 */

export interface SubmissionInput {
  content?: string | null;
  file_url?: string | null;
}

export interface ExistingSubmission {
  content: string | null;
  file_url: string | null;
  submitted_at: Date;
  first_submitted_at: Date | null;
  edit_count: number;
}

export interface SubmissionWrite {
  content: string | null;
  file_url: string | null;
  status: 'SUBMITTED' | 'LATE';
  submitted_at: Date;
  first_submitted_at: Date;
  last_edited_at: Date | null;
  edit_count: number;
}

export type SubmissionPlan =
  | { kind: 'unchanged' }
  | { kind: 'first' | 'edit'; data: SubmissionWrite };

function clean(value: string | null | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

/** Bản ghi chỉ có điểm (giảng viên chấm khi sinh viên chưa nộp) không tính là bài đã nộp. */
export function hasSubmittedWork(submission: Pick<ExistingSubmission, 'content' | 'file_url'> | null): boolean {
  return Boolean(submission && (clean(submission.content) || clean(submission.file_url)));
}

export function planSubmission(
  existing: ExistingSubmission | null,
  input: SubmissionInput,
  now: Date,
  dueDate: Date,
): SubmissionPlan {
  const content = clean(input.content);
  const fileUrl = clean(input.file_url);
  const status = now.getTime() > dueDate.getTime() ? 'LATE' : 'SUBMITTED';

  if (!existing || !hasSubmittedWork(existing)) {
    return {
      kind: 'first',
      data: { content, file_url: fileUrl, status, submitted_at: now, first_submitted_at: now, last_edited_at: null, edit_count: 0 },
    };
  }

  if (clean(existing.content) === content && clean(existing.file_url) === fileUrl) return { kind: 'unchanged' };

  return {
    kind: 'edit',
    data: {
      content,
      file_url: fileUrl,
      status,
      submitted_at: now,
      first_submitted_at: existing.first_submitted_at ?? existing.submitted_at,
      last_edited_at: now,
      edit_count: existing.edit_count + 1,
    },
  };
}
