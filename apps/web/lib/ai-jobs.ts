/** Tác vụ sinh nội dung AI (ai-service `/api/ai/generate`, `/api/ai/jobs/:id`). */
export type AiJobKind = 'SUMMARY' | 'NOTES' | 'QUIZ_DRAFT' | 'QUIZ_BLUEPRINT' | 'FLASHCARD_SET' | 'PRACTICE_SET';
export type AiJobStatus = 'QUEUED' | 'RUNNING' | 'READY' | 'FAILED' | 'APPROVED' | 'REJECTED';

export interface AiJob<C = Record<string, any>> {
  id: string;
  course_id: string;
  lesson_id: string | null;
  quiz_id: string | null;
  kind: AiJobKind;
  status: AiJobStatus;
  progress: number;
  params: Record<string, any> | null;
  content?: C | null;
  model: string | null;
  error: string | null;
  requested_by: string;
  approved_by: string | null;
  approved_at: string | null;
  created_at: string;
  updated_at: string;
}

export const ACTIVE_JOB_STATUSES: AiJobStatus[] = ['QUEUED', 'RUNNING'];

export function isJobActive(job: Pick<AiJob, 'status'> | null | undefined): boolean {
  return Boolean(job && ACTIVE_JOB_STATUSES.includes(job.status));
}

export function jobStatusText(job: Pick<AiJob, 'status' | 'progress'>): string {
  switch (job.status) {
    case 'QUEUED':
      return 'Đang xếp hàng...';
    case 'RUNNING':
      return job.progress >= 75 ? 'Đang tổng hợp kết quả...' : 'AI đang đọc nội dung bài...';
    case 'READY':
      return 'Đã tạo xong bản nháp';
    case 'APPROVED':
      return 'Đã duyệt';
    case 'REJECTED':
      return 'Đã bỏ / ẩn';
    default:
      return 'Tạo thất bại';
  }
}

/**
 * Áp sự kiện realtime `ai:job_updated` (không kèm nội dung) vào tác vụ đang theo dõi.
 * Trả về null nếu không liên quan hoặc cũ hơn bản đang có; `needsContent` = vừa xong, cần tải nội dung qua REST.
 */
export function applyJobEvent(current: AiJob | null, event: AiJob): { job: AiJob; needsContent: boolean } | null {
  if (!current || current.id !== event.id) return null;
  if (Date.parse(event.updated_at) < Date.parse(current.updated_at) && event.status === current.status) return null;
  const finished = !ACTIVE_JOB_STATUSES.includes(event.status);
  const needsContent = finished && event.status !== 'FAILED' && current.status !== event.status;
  return { job: { ...current, ...event, content: needsContent ? current.content : (event.content ?? current.content) }, needsContent };
}
