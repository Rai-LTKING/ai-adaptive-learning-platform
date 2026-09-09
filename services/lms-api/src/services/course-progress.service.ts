import { EnrollmentStatus } from '@prisma/client';
import { prisma } from '../prisma';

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
export async function recalculateCourseProgress(userId: string, courseId: string): Promise<CourseProgressResult> {
  // 1. Total & completed lessons
  const totalLessons = await prisma.lessons.count({
    where: { course_id: courseId },
  });

  const completedLessons = await prisma.lesson_Completions.count({
    where: {
      user_id: userId,
      lesson: { course_id: courseId },
    },
  });

  // 2. Total & completed assignments
  const totalAssignments = await prisma.assignments.count({
    where: { course_id: courseId },
  });

  const completedAssignments = await prisma.assignment_Submissions.count({
    where: {
      user_id: userId,
      assignment: { course_id: courseId },
      status: { in: ['SUBMITTED', 'GRADED', 'LATE'] },
    },
  });

  // 3. Total & completed quizzes
  const courseQuizzes = await prisma.quizzes.findMany({
    where: {
      OR: [
        { course_id: courseId },
        { lesson: { course_id: courseId } },
      ],
    },
    select: { id: true },
  });
  const totalQuizzes = courseQuizzes.length;

  const passedAttempts = await prisma.quiz_Attempts.findMany({
    where: {
      user_id: userId,
      is_passed: true,
      quiz_id: { in: courseQuizzes.map((q) => q.id) },
    },
    select: { quiz_id: true },
    distinct: ['quiz_id'],
  });
  const completedQuizzes = passedAttempts.length;

  // 4. Equal weighting calculation across all components
  const totalItems = totalLessons + totalAssignments + totalQuizzes;
  const validCompletedLessons = Math.min(totalLessons, completedLessons);
  const validCompletedAssignments = Math.min(totalAssignments, completedAssignments);
  const validCompletedQuizzes = Math.min(totalQuizzes, completedQuizzes);

  const completedItems = validCompletedLessons + validCompletedAssignments + validCompletedQuizzes;

  let progressPercentage = 0;
  if (totalItems > 0) {
    progressPercentage = Math.min(100, Math.round((completedItems / totalItems) * 100));
  }

  const isCompleted = totalItems > 0 && completedItems >= totalItems;

  // 5. Update user's enrollment record
  await prisma.enrollments.updateMany({
    where: {
      user_id: userId,
      course_id: courseId,
    },
    data: {
      progress_percentage: progressPercentage,
      status: isCompleted ? EnrollmentStatus.COMPLETED : EnrollmentStatus.ACTIVE,
      completed_at: isCompleted ? new Date() : undefined,
      last_accessed_at: new Date(),
    },
  });

  return {
    progressPercentage,
    totalItems,
    completedItems,
    totalLessons,
    completedLessons: validCompletedLessons,
    totalAssignments,
    completedAssignments: validCompletedAssignments,
    totalQuizzes,
    completedQuizzes: validCompletedQuizzes,
    isCompleted,
  };
}
