import { AttemptStatus, EnrollmentStatus } from '@prisma/client';

// A quiz contributes to learning progress once the learner has submitted it.
// Passing is a grading outcome, and manual/external grading may still be pending.
export const submittedQuizStatuses: AttemptStatus[] = [
  AttemptStatus.COMPLETED,
  AttemptStatus.PENDING_MANUAL,
  AttemptStatus.FAILED,
];

export interface CourseProgressCounts {
  totalLessons: number;
  completedLessons: number;
  totalAssignments: number;
  completedAssignments: number;
  totalQuizzes: number;
  completedQuizzes: number;
}

export function summarizeCourseProgress(counts: CourseProgressCounts) {
  const completedLessons = Math.min(counts.totalLessons, counts.completedLessons);
  const completedAssignments = Math.min(counts.totalAssignments, counts.completedAssignments);
  const completedQuizzes = Math.min(counts.totalQuizzes, counts.completedQuizzes);
  const totalItems = counts.totalLessons + counts.totalAssignments + counts.totalQuizzes;
  const completedItems = completedLessons + completedAssignments + completedQuizzes;
  return {
    totalItems,
    completedItems,
    completedLessons,
    completedAssignments,
    completedQuizzes,
    progressPercentage: totalItems > 0 ? Math.min(100, Math.round((completedItems / totalItems) * 100)) : 0,
    isCompleted: totalItems > 0 && completedItems >= totalItems,
  };
}

/** Có cần ghi lại ghi danh không: chỉ khi phần trăm hoặc trạng thái hoàn thành thực sự đổi. */
export function progressChanged(enrollment: { progress_percentage: number; status: EnrollmentStatus }, result: { progressPercentage: number; isCompleted: boolean }): boolean {
  const nextStatus = result.isCompleted ? EnrollmentStatus.COMPLETED : EnrollmentStatus.ACTIVE;
  return Math.abs(enrollment.progress_percentage - result.progressPercentage) > 0.001 || (enrollment.status !== nextStatus && enrollment.status !== EnrollmentStatus.DROPPED);
}
