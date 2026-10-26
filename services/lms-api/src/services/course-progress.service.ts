import { EnrollmentStatus, Prisma } from '@prisma/client';
import { prisma } from '../prisma';
import { submittedQuizStatuses, summarizeCourseProgress } from './course-progress.utils';

export interface CourseProgressResult {
  progressPercentage: number;
  totalItems: number;
  completedItems: number;
  totalLessons: number;
  completedLessons: number;
  totalAssignments: number;
  completedAssignments: number;
  totalQuizzes: number;
  completedQuizzes: number;
  isCompleted: boolean;
}

/**
 * Tính tiến độ khóa học của một sinh viên (chỉ đọc). Mỗi mục học (bài, bài tập, quiz) có trọng số bằng nhau.
 * Ví dụ: 1 bài, 1 bài tập, 1 quiz -> mỗi mục 33,3%. Các phép đếm độc lập chạy song song.
 */
export async function computeCourseProgress(userId: string, courseId: string, database: Prisma.TransactionClient = prisma): Promise<CourseProgressResult> {
  const [totalLessons, completedLessons, totalAssignments, completedAssignments, courseQuizzes] = await Promise.all([
    database.lessons.count({ where: { course_id: courseId } }),
    database.lesson_Completions.count({ where: { user_id: userId, lesson: { course_id: courseId } } }),
    database.assignments.count({ where: { course_id: courseId } }),
    database.assignment_Submissions.count({
      where: { user_id: userId, assignment: { course_id: courseId }, status: { in: ['SUBMITTED', 'GRADED', 'LATE'] } },
    }),
    database.quizzes.findMany({
      where: { status: 'PUBLISHED', OR: [{ course_id: courseId }, { lesson: { course_id: courseId } }] },
      select: { id: true },
    }),
  ]);
  const totalQuizzes = courseQuizzes.length;
  const completedQuizzes = totalQuizzes
    ? (
        await database.quiz_Attempts.findMany({
          where: { user_id: userId, status: { in: submittedQuizStatuses }, quiz_id: { in: courseQuizzes.map((q) => q.id) } },
          select: { quiz_id: true },
          distinct: ['quiz_id'],
        })
      ).length
    : 0;

  const summary = summarizeCourseProgress({
    totalLessons, completedLessons,
    totalAssignments, completedAssignments,
    totalQuizzes, completedQuizzes,
  });

  return {
    progressPercentage: summary.progressPercentage,
    totalItems: summary.totalItems,
    completedItems: summary.completedItems,
    totalLessons,
    completedLessons: summary.completedLessons,
    totalAssignments,
    completedAssignments: summary.completedAssignments,
    totalQuizzes,
    completedQuizzes: summary.completedQuizzes,
    isCompleted: summary.isCompleted,
  };
}

/** Lưu tiến độ đã tính vào ghi danh. */
export async function persistCourseProgress(userId: string, courseId: string, result: CourseProgressResult, database: Prisma.TransactionClient = prisma): Promise<CourseProgressResult> {
  await database.enrollments.updateMany({
    where: { user_id: userId, course_id: courseId },
    data: {
      progress_percentage: result.progressPercentage,
      status: result.isCompleted ? EnrollmentStatus.COMPLETED : EnrollmentStatus.ACTIVE,
      completed_at: result.isCompleted ? new Date() : undefined,
      last_accessed_at: new Date(),
    },
  });
  return result;
}

/** Tính và lưu tiến độ (sau khi hoàn thành bài, nộp bài, chấm quiz…). */
export async function recalculateCourseProgress(userId: string, courseId: string, database: Prisma.TransactionClient = prisma): Promise<CourseProgressResult> {
  return persistCourseProgress(userId, courseId, await computeCourseProgress(userId, courseId, database), database);
}
