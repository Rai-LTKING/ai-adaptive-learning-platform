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
 * Calculates and updates course progress for a student.
 * Every learning item (lesson, assignment, quiz) has equal weight in progress percentage.
 * Example: 1 lesson, 1 assignment, 1 quiz -> each is 33.3%, total 100%.
 */
export async function recalculateCourseProgress(userId: string, courseId: string, database: Prisma.TransactionClient = prisma): Promise<CourseProgressResult> {
  // 1. Total & completed lessons
  const totalLessons = await database.lessons.count({
    where: { course_id: courseId },
  });

  const completedLessons = await database.lesson_Completions.count({
    where: {
      user_id: userId,
      lesson: { course_id: courseId },
    },
  });

  // 2. Total & completed assignments
  const totalAssignments = await database.assignments.count({
    where: { course_id: courseId },
  });

  const completedAssignments = await database.assignment_Submissions.count({
    where: {
      user_id: userId,
      assignment: { course_id: courseId },
      status: { in: ['SUBMITTED', 'GRADED', 'LATE'] },
    },
  });

  // 3. Total & completed quizzes
  const courseQuizzes = await database.quizzes.findMany({
    where: {
      status: 'PUBLISHED',
      OR: [
        { course_id: courseId },
        { lesson: { course_id: courseId } },
      ],
    },
    select: { id: true },
  });
  const totalQuizzes = courseQuizzes.length;

  const submittedAttempts = await database.quiz_Attempts.findMany({
    where: {
      user_id: userId,
      status: { in: submittedQuizStatuses },
      quiz_id: { in: courseQuizzes.map((q) => q.id) },
    },
    select: { quiz_id: true },
    distinct: ['quiz_id'],
  });
  const completedQuizzes = submittedAttempts.length;

  // 4. Equal weighting calculation across all components
  const summary = summarizeCourseProgress({
    totalLessons, completedLessons,
    totalAssignments, completedAssignments,
    totalQuizzes, completedQuizzes,
  });

  // 5. Update user's enrollment record
  await database.enrollments.updateMany({
    where: {
      user_id: userId,
      course_id: courseId,
    },
    data: {
      progress_percentage: summary.progressPercentage,
      status: summary.isCompleted ? EnrollmentStatus.COMPLETED : EnrollmentStatus.ACTIVE,
      completed_at: summary.isCompleted ? new Date() : undefined,
      last_accessed_at: new Date(),
    },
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
