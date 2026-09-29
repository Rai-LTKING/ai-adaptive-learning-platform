import { AttemptStatus, CodeGradingJobStatus } from '@prisma/client';

export function codeAttemptStatus(latestJobStatuses: CodeGradingJobStatus[], hasUnscoredAnswers: boolean): AttemptStatus {
  if (latestJobStatuses.some((status) => status === CodeGradingJobStatus.QUEUED || status === CodeGradingJobStatus.RUNNING || status === CodeGradingJobStatus.RETRY_WAIT)) return AttemptStatus.AUTO_GRADING;
  if (latestJobStatuses.includes(CodeGradingJobStatus.FAILED)) return AttemptStatus.FAILED;
  return hasUnscoredAnswers ? AttemptStatus.PENDING_MANUAL : AttemptStatus.COMPLETED;
}
