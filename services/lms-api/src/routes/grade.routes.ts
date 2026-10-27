import { Router, Response } from 'express';
import { teachesStudent } from '../modules/course/course-access';
import { z } from 'zod';
import { Prisma, Role, AssessmentType, EnrollmentStatus } from '@prisma/client';
import { prisma } from '../prisma';
import { authenticateToken, requireRole, AuthenticatedRequest } from '../middlewares/auth.middleware';
import { resultAccess } from '../modules/quiz/result-visibility.service';
import { trackEvent } from '../services/learning-events.service';
import { groupGradesByCourse } from '../modules/gradebook/grade-groups';
import {
  DEFAULT_WEIGHT_BY_TYPE,
  GradeImportRejectedError,
  gradeImportSchema,
  gradeKey,
  groupUpdatesByScore,
  planGradeImport,
} from '../modules/gradebook/grade-import';

async function hiddenQuizAssessmentIds(assessments: Array<{ id: string; quiz_id: string | null }>): Promise<Set<string>> {
  const quizIds = assessments.flatMap((assessment) => assessment.quiz_id ? [assessment.quiz_id] : []);
  if (!quizIds.length) return new Set();
  const quizzes = await prisma.quizzes.findMany({ where: { id: { in: quizIds } }, select: { id: true, result_visibility: true, due_date: true, grades_released_at: true } });
  const hiddenQuizzes = new Set(quizzes.filter((quiz) => !resultAccess(quiz).showScore).map((quiz) => quiz.id));
  return new Set(assessments.filter((assessment) => assessment.quiz_id && hiddenQuizzes.has(assessment.quiz_id)).map((assessment) => assessment.id));
}

export const gradeRouter = Router({ mergeParams: true });

const createAssessmentSchema = z.object({
  title: z.string().min(2, 'Tên đầu điểm tối thiểu 2 ký tự'),
  type: z.enum(['ASSIGNMENT', 'QUIZ', 'MIDTERM', 'FINAL', 'OTHER', 'PRACTICE', 'REGULAR']).default('OTHER'),
  max_score: z.number().min(1).max(100).default(10.0),
  weight: z.number().min(0).max(100).default(10.0),
  due_date: z.string().datetime().optional().nullable(),
  assignment_id: z.string().uuid().optional().nullable(),
  quiz_id: z.string().uuid().optional().nullable(),
});

const updateAssessmentSchema = z.object({
  title: z.string().min(2, 'Tên đầu điểm tối thiểu 2 ký tự').optional(),
  type: z.enum(['ASSIGNMENT', 'QUIZ', 'MIDTERM', 'FINAL', 'OTHER', 'PRACTICE', 'REGULAR']).optional(),
  max_score: z.number().min(1).max(100).optional(),
  weight: z.number().min(0).max(100).optional(),
  due_date: z.string().datetime().optional().nullable(),
});

const enterGradeSchema = z.object({
  assessment_id: z.string().uuid(),
  student_id: z.string().uuid(),
  score: z.number().min(0),
  feedback: z.string().optional().nullable(),
});

export interface FinalGradeResult {
  finalScore: number | null;
  regularAvg: number | null;
  regularCount: number;
  midtermScore: number | null;
  finalExamScore: number | null;
  isPendingFinal: boolean;
  totalWeightWithGrades: number;
  totalWeightConfigured: number;
}

/**
 * Helper: Compute weighted final score on scale of 10.0
 * 4 loại hình đánh giá:
 * 1. Ôn tập (PRACTICE): 0% (không tính vào điểm tổng kết)
 * 2. Thường kỳ (REGULAR / ASSIGNMENT / QUIZ / OTHER): Lấy trung bình cộng các cột chiếm 20%
 * 3. Giữa kỳ (MIDTERM): 1 bài duy nhất, chiếm 30%
 * 4. Cuối kỳ (FINAL): 1 bài duy nhất, chiếm 50%
 * Yêu cầu: Phải có điểm của bài thi cuối kỳ (type === 'FINAL') thì mới hiện điểm tổng kết.
 */
function computeWeightedFinalScore(
  assessments: { id: string; max_score: number; weight?: number; type?: AssessmentType | string }[],
  gradesMap: Map<string, number>
): FinalGradeResult {
  const regularItems: { id: string; max_score: number }[] = [];
  let midtermItem: { id: string; max_score: number } | null = null;
  let finalItem: { id: string; max_score: number } | null = null;

  for (const a of assessments) {
    const t = String(a.type || '').toUpperCase();
    if (t === 'PRACTICE') {
      continue;
    } else if (t === 'MIDTERM') {
      midtermItem = a;
    } else if (t === 'FINAL') {
      finalItem = a;
    } else {
      regularItems.push(a);
    }
  }

  // 1. Tính trung bình các bài thường kỳ
  const regularScoresOn10: number[] = [];
  for (const r of regularItems) {
    if (gradesMap.has(r.id)) {
      const raw = gradesMap.get(r.id)!;
      const on10 = (raw / (r.max_score || 10)) * 10;
      regularScoresOn10.push(on10);
    }
  }

  const regularAvg =
    regularScoresOn10.length > 0
      ? Math.round((regularScoresOn10.reduce((s, val) => s + val, 0) / regularScoresOn10.length) * 100) / 100
      : null;

  // 2. Tính điểm Giữa kỳ (hệ 10)
  let midtermScore: number | null = null;
  if (midtermItem && gradesMap.has(midtermItem.id)) {
    const raw = gradesMap.get(midtermItem.id)!;
    midtermScore = Math.round(((raw / (midtermItem.max_score || 10)) * 10) * 100) / 100;
  }

  // 3. Tính điểm Cuối kỳ (hệ 10)
  let finalExamScore: number | null = null;
  if (finalItem && gradesMap.has(finalItem.id)) {
    const raw = gradesMap.get(finalItem.id)!;
    finalExamScore = Math.round(((raw / (finalItem.max_score || 10)) * 10) * 100) / 100;
  }

  // 4. Kiểm tra điều kiện bài Cuối kỳ
  const hasFinalAssessment = Boolean(finalItem);
  const hasFinalGrade = finalExamScore !== null;
  const isPendingFinal = hasFinalAssessment && !hasFinalGrade;

  if (isPendingFinal) {
    return {
      finalScore: null,
      regularAvg,
      regularCount: regularScoresOn10.length,
      midtermScore,
      finalExamScore: null,
      isPendingFinal: true,
      totalWeightWithGrades: (regularAvg !== null ? 20 : 0) + (midtermScore !== null ? 30 : 0),
      totalWeightConfigured: (regularItems.length > 0 ? 20 : 0) + (midtermItem ? 30 : 0) + (finalItem ? 50 : 0),
    };
  }

  // 5. Tính điểm tổng kết theo công thức chuẩn: (TB Thường kỳ * 0.2) + (Giữa kỳ * 0.3) + (Cuối kỳ * 0.5)
  let weightedSum = 0;
  let activeWeights = 0;

  if (regularAvg !== null) {
    weightedSum += regularAvg * 0.20;
    activeWeights += 0.20;
  }
  if (midtermScore !== null) {
    weightedSum += midtermScore * 0.30;
    activeWeights += 0.30;
  }
  if (finalExamScore !== null) {
    weightedSum += finalExamScore * 0.50;
    activeWeights += 0.50;
  }

  let finalScore: number | null = null;
  if (activeWeights > 0 && finalExamScore !== null) {
    finalScore = Math.round((weightedSum / activeWeights) * 100) / 100;
  }

  return {
    finalScore,
    regularAvg,
    regularCount: regularScoresOn10.length,
    midtermScore,
    finalExamScore,
    isPendingFinal: false,
    totalWeightWithGrades: Math.round(activeWeights * 100),
    totalWeightConfigured: (regularItems.length > 0 ? 20 : 0) + (midtermItem ? 30 : 0) + (finalItem ? 50 : 0),
  };
}

export function getGradeConversion(scoreOn10: number | null): {
  letter: string;
  gpa4: number | null;
  classification: string;
  isPassed: boolean;
} {
  if (scoreOn10 === null) {
    return { letter: 'I', gpa4: null, classification: 'Chưa hoàn thành', isPassed: false };
  }
  if (scoreOn10 >= 8.5) return { letter: 'A', gpa4: 4.0, classification: 'Xuất sắc', isPassed: true };
  if (scoreOn10 >= 8.0) return { letter: 'B+', gpa4: 3.5, classification: 'Giỏi', isPassed: true };
  if (scoreOn10 >= 7.0) return { letter: 'B', gpa4: 3.0, classification: 'Khá', isPassed: true };
  if (scoreOn10 >= 6.5) return { letter: 'C+', gpa4: 2.5, classification: 'Trung bình khá', isPassed: true };
  if (scoreOn10 >= 5.5) return { letter: 'C', gpa4: 2.0, classification: 'Trung bình', isPassed: true };
  if (scoreOn10 >= 5.0) return { letter: 'D+', gpa4: 1.5, classification: 'Trung bình yếu', isPassed: true };
  if (scoreOn10 >= 4.0) return { letter: 'D', gpa4: 1.0, classification: 'Yếu (Đạt)', isPassed: true };
  return { letter: 'F', gpa4: 0.0, classification: 'Kém (Không đạt)', isPassed: false };
}

/**
 * GET /api/grades/student/academic-transcript
 * Complete Academic Transcript for a student (Personal view or Instructor/Admin inspecting student)
 */
gradeRouter.get(
  '/student/academic-transcript',
  authenticateToken,
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const user = req.user!;
      const requestedStudentId = (req.query.student_id as string) || user.id;

      // Sinh viên chỉ xem bảng điểm của mình; giảng viên chỉ xem sinh viên mình đang/đã dạy.
      if (
        requestedStudentId !== user.id &&
        (user.role === Role.STUDENT || (user.role === Role.INSTRUCTOR && !(await teachesStudent(user.id, requestedStudentId))))
      ) {
        return res.status(403).json({
          success: false,
          message: 'Bạn không có quyền xem kết quả học tập của sinh viên này.',
        });
      }

      const studentUser = await prisma.users.findUnique({
        where: { id: requestedStudentId },
        include: {
          student: true,
        },
      });

      if (!studentUser) {
        return res.status(404).json({ success: false, message: 'Không tìm thấy thông tin sinh viên.' });
      }

      // Fetch all enrollments
      const enrollments = await prisma.enrollments.findMany({
        where: { user_id: requestedStudentId },
        include: {
          course: {
            include: {
              instructor: {
                select: { id: true, full_name: true, academic_title: true, email: true },
              },
              assessments: {
                orderBy: [{ weight: 'asc' }, { created_at: 'asc' }],
              },
            },
          },
        },
        orderBy: { enrolled_at: 'desc' },
      });

      const courseResults: any[] = [];
      let totalScoreSum10 = 0;
      let totalGpaSum4 = 0;
      let gradedCoursesCount = 0;
      let totalPassedCredits = 0;
      const DEFAULT_CREDITS_PER_COURSE = 3; // Chuẩn 3 tín chỉ mỗi môn học

      // Một truy vấn điểm + một lần tra quiz ẩn điểm cho mọi khóa (trước đây 2 truy vấn mỗi khóa).
      const allAssessments = enrollments.flatMap((enr) => enr.course.assessments || []);
      const [studentGrades, hiddenAssessments] = await Promise.all([
        prisma.grades.findMany({
          where: { user_id: requestedStudentId, assessment: { course_id: { in: enrollments.map((enr) => enr.course_id) } } },
        }),
        user.role === Role.STUDENT ? hiddenQuizAssessmentIds(allAssessments) : Promise.resolve(new Set<string>()),
      ]);
      const gradesByCourse = groupGradesByCourse(studentGrades, allAssessments);

      for (const enr of enrollments) {
        const course = enr.course;
        const assessments = course.assessments || [];
        const grades = gradesByCourse.get(course.id) ?? [];

        const gradesMap = new Map<string, number>();
        const hasHiddenGrade = grades.some((grade) => hiddenAssessments.has(grade.assessment_id));
        for (const g of grades) {
          if (!hiddenAssessments.has(g.assessment_id)) gradesMap.set(g.assessment_id, g.score);
        }

        const calc = computeWeightedFinalScore(assessments, gradesMap);
        const conversion = getGradeConversion(hasHiddenGrade ? null : calc.finalScore);

        if (conversion.isPassed) {
          totalPassedCredits += DEFAULT_CREDITS_PER_COURSE;
        }

        if (calc.finalScore !== null && !hasHiddenGrade) {
          totalScoreSum10 += calc.finalScore;
          if (conversion.gpa4 !== null) totalGpaSum4 += conversion.gpa4;
          gradedCoursesCount++;
        }

        courseResults.push({
          enrollment_id: enr.id,
          course_id: course.id,
          title: course.title,
          course_title: course.title,
          code: course.course_code || `COURSE_${course.id.slice(0, 6).toUpperCase()}`,
          course_code: course.course_code || `COURSE_${course.id.slice(0, 6).toUpperCase()}`,
          thumbnail_url: course.thumbnail_url,
          instructor: course.instructor,
          instructor_name: course.instructor?.full_name || '',
          credits: DEFAULT_CREDITS_PER_COURSE,
          progress_percentage: enr.progress_percentage,
          status: enr.status,
          enrolled_at: enr.enrolled_at,
          regular_score: hasHiddenGrade ? null : calc.regularAvg,
          midterm_score: hasHiddenGrade ? null : calc.midtermScore,
          final_score: hasHiddenGrade ? null : calc.finalExamScore,
          weighted_final: hasHiddenGrade ? null : calc.finalScore,
          letter_grade: conversion.letter,
          gpa4: conversion.gpa4,
          is_passed: conversion.isPassed,
          calculation: {
            regularAvg: hasHiddenGrade ? null : calc.regularAvg,
            regularCount: calc.regularCount,
            midtermScore: hasHiddenGrade ? null : calc.midtermScore,
            finalExamScore: hasHiddenGrade ? null : calc.finalExamScore,
            finalScore: hasHiddenGrade ? null : calc.finalScore,
            isPendingFinal: calc.isPendingFinal,
            totalWeightWithGrades: calc.totalWeightWithGrades,
          },
          conversion,
          assessments: assessments.map((a) => ({
            id: a.id,
            title: a.title,
            type: a.type,
            max_score: a.max_score,
            weight: a.weight,
            score: gradesMap.get(a.id) ?? null,
            hidden: hiddenAssessments.has(a.id),
          })),
        });
      }

      const gpa10 = gradedCoursesCount > 0 ? Math.round((totalScoreSum10 / gradedCoursesCount) * 100) / 100 : null;
      const gpa4 = gradedCoursesCount > 0 ? Math.round((totalGpaSum4 / gradedCoursesCount) * 100) / 100 : null;
      const overallRanking = gpa10 !== null
        ? (gpa10 >= 8.5 ? 'Xuất sắc' : gpa10 >= 8.0 ? 'Giỏi' : gpa10 >= 7.0 ? 'Khá' : gpa10 >= 5.5 ? 'Trung bình' : 'Yếu')
        : 'Đang theo học';

      return res.json({
        success: true,
        data: {
          student: {
            id: studentUser.id,
            full_name: studentUser.full_name,
            email: studentUser.email,
            avatar_url: studentUser.avatar_url,
            student_code: studentUser.student_code,
            major: studentUser.student?.major,
            class_name: studentUser.student?.class_name,
          },
          summary: {
            totalCourses: enrollments.length,
            gradedCoursesCount,
            completedCourses: enrollments.filter((e) => e.status === 'COMPLETED').length,
            gpa10,
            cumulativeGpa10: gpa10,
            gpa4,
            cumulativeGpa4: gpa4,
            totalPassedCredits,
            ranking: overallRanking,
          },
          courses: courseResults,
        },
      });
    } catch (error: any) {
      console.error('Error fetching academic transcript:', error);
      return res.status(500).json({ success: false, message: error.message });
    }
  }
);

/**
 * GET /api/grades/instructor/teaching-analytics
 * Overall Teaching & Student Learning Analytics for an Instructor across their courses
 */
gradeRouter.get(
  '/instructor/teaching-analytics',
  authenticateToken,
  requireRole([Role.INSTRUCTOR, Role.ADMIN]),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const user = req.user!;
      const whereCourse: any = user.role === Role.ADMIN ? { deleted_at: null } : { instructor_id: user.id, deleted_at: null };

      const courses = await prisma.courses.findMany({
        where: whereCourse,
        include: {
          enrollments: {
            include: {
              user: {
                select: { id: true, full_name: true, student_code: true, email: true, avatar_url: true },
              },
            },
          },
          assessments: true,
        },
        orderBy: { created_at: 'desc' },
      });

      let totalEnrolledStudents = 0;
      let totalCompletedStudents = 0;
      let totalClassScoresSum = 0;
      let totalScoredClassesCount = 0;
      let totalPassingStudents = 0;
      let totalEvaluatedStudents = 0;

      const courseAnalytics: any[] = [];
      const atRiskStudents: any[] = [];
      const topStudents: any[] = [];

      // Điểm của mọi khóa trong một truy vấn (trước đây một truy vấn mỗi khóa).
      const teachingAssessments = courses.flatMap((c) => c.assessments || []);
      const teachingGrades = courses.length
        ? await prisma.grades.findMany({
            where: { assessment: { course_id: { in: courses.map((c) => c.id) } } },
            select: { user_id: true, assessment_id: true, score: true },
          })
        : [];
      const teachingGradesByCourse = groupGradesByCourse(teachingGrades, teachingAssessments);

      for (const c of courses) {
        const enrollments = c.enrollments || [];
        const assessments = c.assessments || [];
        totalEnrolledStudents += enrollments.length;

        const allGrades = teachingGradesByCourse.get(c.id) ?? [];

        // Group grades by student
        const studentGradesMap = new Map<string, Map<string, number>>();
        for (const g of allGrades) {
          if (!studentGradesMap.has(g.user_id)) {
            studentGradesMap.set(g.user_id, new Map());
          }
          studentGradesMap.get(g.user_id)!.set(g.assessment_id, g.score);
        }

        const studentFinalScores: number[] = [];
        let coursePassedCount = 0;
        let courseFailedCount = 0;

        for (const enr of enrollments) {
          if (enr.status === EnrollmentStatus.COMPLETED) {
            totalCompletedStudents++;
          }

          const sMap = studentGradesMap.get(enr.user_id) || new Map();
          const calc = computeWeightedFinalScore(assessments, sMap);
          const conversion = getGradeConversion(calc.finalScore);

          if (calc.finalScore !== null) {
            studentFinalScores.push(calc.finalScore);
            totalEvaluatedStudents++;

            if (conversion.isPassed) {
              coursePassedCount++;
              totalPassingStudents++;
            } else {
              courseFailedCount++;
            }

            // Top performers (score >= 8.5)
            if (calc.finalScore >= 8.5) {
              topStudents.push({
                student: enr.user,
                student_id: enr.user?.id,
                full_name: enr.user?.full_name,
                student_code: enr.user?.student_code,
                avatar_url: enr.user?.avatar_url,
                course_id: c.id,
                course_title: c.title,
                final_score: calc.finalScore,
                grade: calc.finalScore,
                letter: conversion.letter,
              });
            }

            // At risk (< 5.0)
            if (calc.finalScore < 5.0) {
              atRiskStudents.push({
                student: enr.user,
                student_id: enr.user?.id,
                full_name: enr.user?.full_name,
                student_code: enr.user?.student_code,
                avatar_url: enr.user?.avatar_url,
                course_id: c.id,
                course_title: c.title,
                final_score: calc.finalScore,
                grade: calc.finalScore,
                letter: conversion.letter,
                reason: 'Điểm tổng kết môn hiện tại dưới 5.0',
                progress: enr.progress_percentage,
                progress_percentage: enr.progress_percentage,
              });
            }
          } else if (enr.progress_percentage < 30) {
            // At risk because inactive / low progress
            atRiskStudents.push({
              student: enr.user,
              student_id: enr.user?.id,
              full_name: enr.user?.full_name,
              student_code: enr.user?.student_code,
              avatar_url: enr.user?.avatar_url,
              course_id: c.id,
              course_title: c.title,
              final_score: null,
              grade: null,
              letter: 'I',
              reason: `Tiến độ học mới đạt ${enr.progress_percentage}%, chưa hoàn thành các bài thi`,
              progress: enr.progress_percentage,
              progress_percentage: enr.progress_percentage,
            });
          }
        }

        const avgScore =
          studentFinalScores.length > 0
            ? Math.round((studentFinalScores.reduce((a, b) => a + b, 0) / studentFinalScores.length) * 100) / 100
            : null;

        const maxScore = studentFinalScores.length > 0 ? Math.max(...studentFinalScores) : null;
        const minScore = studentFinalScores.length > 0 ? Math.min(...studentFinalScores) : null;
        const passRate =
          studentFinalScores.length > 0
            ? Math.round((coursePassedCount / studentFinalScores.length) * 100)
            : null;

        if (avgScore !== null) {
          totalClassScoresSum += avgScore;
          totalScoredClassesCount++;
        }

        courseAnalytics.push({
          id: c.id,
          course_id: c.id,
          title: c.title,
          course_title: c.title,
          code: c.course_code || `COURSE_${c.id.slice(0, 6).toUpperCase()}`,
          course_code: c.course_code || `COURSE_${c.id.slice(0, 6).toUpperCase()}`,
          status: c.status,
          total_enrolled: enrollments.length,
          total_assessments: assessments.length,
          graded_students_count: studentFinalScores.length,
          average_score: avgScore,
          average_grade: avgScore !== null ? avgScore : '0.00',
          highest_score: maxScore,
          lowest_score: minScore,
          passed_count: coursePassedCount,
          failed_count: courseFailedCount,
          pass_rate: passRate !== null ? passRate : 0,
        });
      }

      const overallAvg =
        totalScoredClassesCount > 0
          ? Math.round((totalClassScoresSum / totalScoredClassesCount) * 100) / 100
          : null;

      const overallPassRate =
        totalEvaluatedStudents > 0
          ? Math.round((totalPassingStudents / totalEvaluatedStudents) * 100)
          : null;

      return res.json({
        success: true,
        data: {
          summary: {
            totalCourses: courses.length,
            totalStudents: totalEnrolledStudents,
            totalCompleted: totalCompletedStudents,
            overallAverageGrade: overallAvg !== null ? overallAvg : '0.00',
            overallPassRate: overallPassRate !== null ? overallPassRate : 0,
          },
          overallStats: {
            totalCourses: courses.length,
            totalStudents: totalEnrolledStudents,
            totalCompleted: totalCompletedStudents,
            overallAverageGrade: overallAvg !== null ? overallAvg : '0.00',
            overallPassRate: overallPassRate !== null ? overallPassRate : 0,
          },
          courses: courseAnalytics,
          topStudents: topStudents.slice(0, 10),
          atRiskStudents: atRiskStudents.slice(0, 15),
        },
      });
    } catch (error: any) {
      console.error('Error fetching teaching analytics:', error);
      return res.status(500).json({ success: false, message: error.message });
    }
  }
);

/**
 * GET /api/courses/:courseId/grades/gradebook
 * Course Gradebook (Instructor: full matrix; Student: personal grades only)
 */
gradeRouter.get(
  '/:courseId/grades/gradebook',
  authenticateToken,
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const user = req.user!;
      const { courseId } = req.params;

      const course = await prisma.courses.findUnique({
        where: { id: courseId },
        select: { id: true, title: true, course_code: true, instructor_id: true },
      });

      if (!course) {
        return res.status(404).json({ success: false, message: 'Khóa học không tồn tại.' });
      }

      // 1. Get all assessments for this course
      const assessments = await prisma.assessments.findMany({
        where: { course_id: courseId },
        orderBy: [{ weight: 'asc' }, { created_at: 'asc' }],
      });

      // CASE 1: STUDENT VIEW (Strict privacy guard)
      if (user.role === Role.STUDENT) {
        // Verify student enrollment
        const enrollment = await prisma.enrollments.findUnique({
          where: {
            user_id_course_id: {
              user_id: user.id,
              course_id: courseId,
            },
          },
        });

        if (!enrollment) {
          return res.status(403).json({
            success: false,
            message: 'Bạn chưa ghi danh vào khóa học này.',
          });
        }

        // Fetch student's grades
        const grades = await prisma.grades.findMany({
          where: {
            assessment: { course_id: courseId },
            user_id: user.id,
          },
        });

        const gradesMap = new Map<string, number>();
        const gradeDetails: Record<string, any> = {};
        const hiddenAssessments = await hiddenQuizAssessmentIds(assessments);
        const hasHiddenGrade = grades.some((grade) => hiddenAssessments.has(grade.assessment_id));

        for (const g of grades) {
          if (hiddenAssessments.has(g.assessment_id)) {
            gradeDetails[g.assessment_id] = { score: null, feedback: null, graded_at: null, status: 'HIDDEN' };
            continue;
          }
          gradesMap.set(g.assessment_id, g.score);
          gradeDetails[g.assessment_id] = {
            score: g.score,
            feedback: g.feedback,
            graded_at: g.graded_at,
          };
        }

        const calculation = computeWeightedFinalScore(
          assessments,
          gradesMap
        );

        const formattedAssessments = assessments.map((a) => {
          const g = gradeDetails[a.id];
          const score = g?.score !== undefined ? g.score : null;
          const score_on_10 =
            score !== null ? Number(((score / (a.max_score || 10)) * 10).toFixed(2)) : null;
          return {
            assessment_id: a.id,
            assessment_title: a.title,
            type: a.type,
            weight: a.weight,
            max_score: a.max_score,
            score,
            score_on_10,
            feedback: g?.feedback || null,
            graded_at: g?.graded_at || null,
            due_date: a.due_date,
            status: hiddenAssessments.has(a.id) && g ? 'HIDDEN' : score !== null ? 'GRADED' : 'PENDING',
          };
        });

        return res.json({
          success: true,
          data: {
            view_mode: 'STUDENT',
            isInstructor: false,
            course_title: course.title,
            course_code: course.course_code,
            assessments: formattedAssessments,
            studentGrades: gradeDetails,
            final_score: hasHiddenGrade ? null : calculation.finalScore,
            finalScore: hasHiddenGrade ? null : calculation.finalScore,
            regularAvg: hasHiddenGrade ? null : calculation.regularAvg,
            regularCount: calculation.regularCount,
            midtermScore: hasHiddenGrade ? null : calculation.midtermScore,
            finalExamScore: hasHiddenGrade ? null : calculation.finalExamScore,
            isPendingFinal: calculation.isPendingFinal,
            totalWeightWithGrades: calculation.totalWeightWithGrades,
            totalWeightConfigured: calculation.totalWeightConfigured,
            progressPercentage: enrollment.progress_percentage, // Progress != Grade
          },
        });
      }

      // CASE 2: INSTRUCTOR & ADMIN VIEW (Full Course Gradebook Matrix)
      if (user.role === Role.INSTRUCTOR && course.instructor_id !== user.id) {
        return res.status(403).json({
          success: false,
          message: 'Bạn không có quyền truy cập Sổ điểm của khóa học này.',
        });
      }

      // Fetch all enrolled students (both ACTIVE and COMPLETED)
      const enrollments = await prisma.enrollments.findMany({
        where: {
          course_id: courseId,
          status: { in: [EnrollmentStatus.ACTIVE, EnrollmentStatus.COMPLETED] },
        },
        include: {
          user: {
            select: {
              id: true,
              full_name: true,
              student_code: true,
              email: true,
              avatar_url: true,
              student: {
                select: { student_code: true, class_name: true, major: true },
              },
            },
          },
        },
        orderBy: { user: { full_name: 'asc' } },
      });

      // Fetch all grades for all students in this course
      const allGrades = await prisma.grades.findMany({
        where: {
          assessment: { course_id: courseId },
        },
      });

      // Group grades by student
      const studentGradesMap = new Map<string, Map<string, number>>();
      const studentGradeObjects = new Map<string, Record<string, any>>();

      for (const g of allGrades) {
        if (!studentGradesMap.has(g.user_id)) {
          studentGradesMap.set(g.user_id, new Map());
          studentGradeObjects.set(g.user_id, {});
        }
        studentGradesMap.get(g.user_id)!.set(g.assessment_id, g.score);
        studentGradeObjects.get(g.user_id)![g.assessment_id] = {
          score: g.score,
          feedback: g.feedback,
          graded_at: g.graded_at,
        };
      }

      // Build student rows with calculated weighted totals
      const studentRows = enrollments.map((enr) => {
        const student = enr.user;
        const gMap = studentGradesMap.get(student.id) || new Map();
        const gObj = studentGradeObjects.get(student.id) || {};

        const calculation = computeWeightedFinalScore(assessments, gMap);

        return {
          student_id: student.id,
          student_code: student.student_code || student.student?.student_code || '---',
          full_name: student.full_name,
          email: student.email,
          avatar_url: student.avatar_url,
          class_name: student.student?.class_name || '---',
          enrollmentId: enr.id,
          progressPercentage: enr.progress_percentage,
          grades: gObj,
          final_score: calculation.finalScore,
          finalScore: calculation.finalScore,
          regularAvg: calculation.regularAvg,
          midtermScore: calculation.midtermScore,
          finalExamScore: calculation.finalExamScore,
          isPendingFinal: calculation.isPendingFinal,
          totalWeightWithGrades: calculation.totalWeightWithGrades,
        };
      });

      return res.json({
        success: true,
        data: {
          view_mode: 'INSTRUCTOR',
          course,
          isInstructor: true,
          assessments,
          students: studentRows,
          totalStudents: studentRows.length,
        },
      });
    } catch (error: any) {
      console.error('Error fetching gradebook:', error);
      return res.status(500).json({ success: false, message: error.message });
    }
  }
);

/**
 * POST /api/courses/:courseId/grades/assessments
 * Create a new Assessment column in Gradebook
 */
gradeRouter.post(
  '/:courseId/grades/assessments',
  authenticateToken,
  requireRole([Role.INSTRUCTOR, Role.ADMIN]),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const user = req.user!;
      const { courseId } = req.params;
      const validated = createAssessmentSchema.parse(req.body);

      const course = await prisma.courses.findUnique({
        where: { id: courseId },
        select: { instructor_id: true },
      });

      if (!course) {
        return res.status(404).json({ success: false, message: 'Khóa học không tồn tại.' });
      }

      if (user.role === Role.INSTRUCTOR && course.instructor_id !== user.id) {
        return res.status(403).json({
          success: false,
          message: 'Bạn không có quyền quản lý đánh giá của khóa học này.',
        });
      }

      // Validate total weight does not exceed 100%
      const existingAssessments = await prisma.assessments.findMany({
        where: { course_id: courseId },
        select: { weight: true }
      });
      const currentTotalWeight = existingAssessments.reduce((sum, a) => sum + (a.weight || 0), 0);
      if (currentTotalWeight + validated.weight > 100) {
        return res.status(400).json({
          success: false,
          message: `Tổng trọng số các cột điểm không được vượt quá 100%. Hiện tại đã là ${currentTotalWeight}%, bạn chỉ có thể thêm tối đa ${Math.max(0, 100 - currentTotalWeight)}%.`
        });
      }

      const assessment = await prisma.assessments.create({
        data: {
          course_id: courseId,
          title: validated.title,
          type: validated.type as AssessmentType,
          max_score: validated.max_score,
          weight: validated.weight,
          due_date: validated.due_date ? new Date(validated.due_date) : null,
          assignment_id: validated.assignment_id || null,
          quiz_id: validated.quiz_id || null,
        },
      });

      return res.status(201).json({
        success: true,
        message: 'Thêm cột điểm đánh giá thành công!',
        data: { assessment },
      });
    } catch (error: any) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ success: false, message: error.errors[0].message });
      }
      return res.status(500).json({ success: false, message: error.message });
    }
  }
);

/**
 * PUT /api/courses/:courseId/grades/assessments/:assessmentId
 * Update an assessment column
 */
gradeRouter.put(
  '/:courseId/grades/assessments/:assessmentId',
  authenticateToken,
  requireRole([Role.INSTRUCTOR, Role.ADMIN]),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const user = req.user!;
      const { courseId, assessmentId } = req.params;
      const validated = updateAssessmentSchema.parse(req.body);

      const course = await prisma.courses.findUnique({
        where: { id: courseId },
        select: { instructor_id: true },
      });

      if (!course) {
        return res.status(404).json({ success: false, message: 'Khóa học không tồn tại.' });
      }

      if (user.role === Role.INSTRUCTOR && course.instructor_id !== user.id) {
        return res.status(403).json({
          success: false,
          message: 'Bạn không có quyền chỉnh sửa cột điểm của khóa học này.',
        });
      }

      const assessment = await prisma.assessments.findUnique({
        where: { id: assessmentId },
      });

      if (!assessment || assessment.course_id !== courseId) {
        return res.status(404).json({
          success: false,
          message: 'Cột điểm đánh giá không tồn tại trong khóa học này.',
        });
      }

      if (validated.weight !== undefined) {
        const otherAssessments = await prisma.assessments.findMany({
          where: { course_id: courseId, id: { not: assessmentId } },
          select: { weight: true },
        });
        const currentTotalWeight = otherAssessments.reduce((sum, a) => sum + (a.weight || 0), 0);
        if (currentTotalWeight + validated.weight > 100) {
          return res.status(400).json({
            success: false,
            message: `Tổng trọng số các cột điểm không được vượt quá 100%. Các cột khác đã là ${currentTotalWeight}%, bạn chỉ có thể đặt tối đa ${Math.max(0, 100 - currentTotalWeight)}%.`,
          });
        }
      }

      const updated = await prisma.assessments.update({
        where: { id: assessmentId },
        data: {
          title: validated.title ?? assessment.title,
          type: (validated.type as AssessmentType) ?? assessment.type,
          max_score: validated.max_score ?? assessment.max_score,
          weight: validated.weight ?? assessment.weight,
          due_date: validated.due_date !== undefined ? (validated.due_date ? new Date(validated.due_date) : null) : assessment.due_date,
        },
      });

      return res.json({
        success: true,
        message: 'Cập nhật cột điểm thành công!',
        data: { assessment: updated },
      });
    } catch (error: any) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ success: false, message: error.errors[0].message });
      }
      return res.status(500).json({ success: false, message: error.message });
    }
  }
);

/**
 * DELETE /api/courses/:courseId/grades/assessments/:assessmentId
 * Delete an assessment column and its grades
 */
gradeRouter.delete(
  '/:courseId/grades/assessments/:assessmentId',
  authenticateToken,
  requireRole([Role.INSTRUCTOR, Role.ADMIN]),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const user = req.user!;
      const { courseId, assessmentId } = req.params;

      const course = await prisma.courses.findUnique({
        where: { id: courseId },
        select: { instructor_id: true },
      });

      if (!course) {
        return res.status(404).json({ success: false, message: 'Khóa học không tồn tại.' });
      }

      if (user.role === Role.INSTRUCTOR && course.instructor_id !== user.id) {
        return res.status(403).json({
          success: false,
          message: 'Bạn không có quyền xóa cột điểm của khóa học này.',
        });
      }

      const assessment = await prisma.assessments.findUnique({
        where: { id: assessmentId },
      });

      if (!assessment || assessment.course_id !== courseId) {
        return res.status(404).json({
          success: false,
          message: 'Cột điểm đánh giá không tồn tại trong khóa học này.',
        });
      }

      await prisma.assessments.delete({
        where: { id: assessmentId },
      });

      return res.json({
        success: true,
        message: `Đã xóa cột điểm "${assessment.title}" thành công!`,
      });
    } catch (error: any) {
      return res.status(500).json({ success: false, message: error.message });
    }
  }
);

/**
 * POST /api/courses/:courseId/grades/entry
 * Enter or update a student's grade in the Gradebook
 */
gradeRouter.post(
  '/:courseId/grades/entry',
  authenticateToken,
  requireRole([Role.INSTRUCTOR, Role.ADMIN]),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const user = req.user!;
      const { courseId } = req.params;
      const validated = enterGradeSchema.parse(req.body);

      const course = await prisma.courses.findUnique({
        where: { id: courseId },
        select: { instructor_id: true },
      });

      if (!course) {
        return res.status(404).json({ success: false, message: 'Khóa học không tồn tại.' });
      }

      if (user.role === Role.INSTRUCTOR && course.instructor_id !== user.id) {
        return res.status(403).json({
          success: false,
          message: 'Bạn không có quyền sửa điểm khóa học này.',
        });
      }

      const assessment = await prisma.assessments.findUnique({
        where: { id: validated.assessment_id },
      });

      if (!assessment || assessment.course_id !== courseId) {
        return res.status(400).json({
          success: false,
          message: 'Cột điểm đánh giá không thuộc khóa học này.',
        });
      }

      if (validated.score > assessment.max_score) {
        return res.status(400).json({
          success: false,
          message: `Điểm số không được vượt quá điểm tối đa (${assessment.max_score} điểm).`,
        });
      }

      const grade = await prisma.grades.upsert({
        where: {
          assessment_id_user_id: {
            assessment_id: validated.assessment_id,
            user_id: validated.student_id,
          },
        },
        update: {
          score: validated.score,
          feedback: validated.feedback || null,
          graded_at: new Date(),
          graded_by: user.id,
        },
        create: {
          assessment_id: validated.assessment_id,
          user_id: validated.student_id,
          score: validated.score,
          feedback: validated.feedback || null,
          graded_at: new Date(),
          graded_by: user.id,
        },
      });

      void trackEvent({
        event_type: 'GRADE_RECORDED',
        user_id: validated.student_id,
        actor_role: 'STUDENT',
        course_id: courseId,
        entity_type: 'COURSE',
        entity_id: courseId,
        metadata: { assessment_id: assessment.id, assessment_type: assessment.type, score: validated.score, max_score: assessment.max_score, graded_by: user.id },
      });

      return res.json({
        success: true,
        message: 'Lưu điểm vào Sổ điểm thành công!',
        data: { grade },
      });
    } catch (error: any) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ success: false, message: error.errors[0].message });
      }
      return res.status(500).json({ success: false, message: error.message });
    }
  }
);

/**
 * POST /api/courses/:courseId/grades/import
 * Nhập điểm hàng loạt (dán từ Excel) vào nhiều cột của ma trận điểm, có thể tạo cột mới.
 * Toàn bộ lô được kiểm tra lại ở server và ghi trong một transaction: lỗi một ô thì không ghi gì.
 */
gradeRouter.post(
  '/:courseId/grades/import',
  authenticateToken,
  requireRole([Role.INSTRUCTOR, Role.ADMIN]),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const user = req.user!;
      const { courseId } = req.params;
      const input = gradeImportSchema.parse(req.body);

      const course = await prisma.courses.findUnique({
        where: { id: courseId },
        select: { instructor_id: true },
      });

      if (!course) {
        return res.status(404).json({ success: false, message: 'Khóa học không tồn tại.' });
      }

      if (user.role === Role.INSTRUCTOR && course.instructor_id !== user.id) {
        return res.status(403).json({
          success: false,
          message: 'Bạn không có quyền nhập điểm cho khóa học này.',
        });
      }

      const assessmentIds = input.columns.flatMap((column) => (column.assessment_id ? [column.assessment_id] : []));
      const studentIds = Array.from(new Set(input.columns.flatMap((column) => column.scores.map((entry) => entry.student_id))));

      const result = await prisma.$transaction(async (tx) => {
        const [assessments, enrollments, existingGrades] = await Promise.all([
          tx.assessments.findMany({ where: { course_id: courseId }, select: { id: true, title: true, max_score: true } }),
          tx.enrollments.findMany({
            where: {
              course_id: courseId,
              user_id: { in: studentIds },
              status: { in: [EnrollmentStatus.ACTIVE, EnrollmentStatus.COMPLETED] },
            },
            select: { user_id: true },
          }),
          tx.grades.findMany({
            where: { assessment_id: { in: assessmentIds }, user_id: { in: studentIds } },
            select: { assessment_id: true, user_id: true, score: true },
          }),
        ]);

        const plan = planGradeImport(input, {
          assessments,
          enrolledStudentIds: new Set(enrollments.map((enrollment) => enrollment.user_id)),
          existingScores: new Map(existingGrades.map((grade) => [gradeKey(grade.assessment_id, grade.user_id), grade.score])),
        });
        if (plan.errors.length) throw new GradeImportRejectedError(plan.errors);

        const now = new Date();
        const createdAssessments: Array<{ id: string; title: string; type: AssessmentType; max_score: number }> = [];
        for (const column of plan.columns) {
          let assessmentId = column.assessmentId;
          if (!assessmentId && column.create) {
            const created = await tx.assessments.create({
              data: {
                course_id: courseId,
                title: column.create.title,
                type: column.create.type as AssessmentType,
                max_score: column.create.max_score,
                weight: DEFAULT_WEIGHT_BY_TYPE[column.create.type],
              },
              select: { id: true, title: true, type: true, max_score: true },
            });
            createdAssessments.push(created);
            assessmentId = created.id;
          }
          if (!assessmentId) continue;

          if (column.creates.length) {
            await tx.grades.createMany({
              data: column.creates.map((entry) => ({
                assessment_id: assessmentId!,
                user_id: entry.student_id,
                score: entry.score,
                graded_at: now,
                graded_by: user.id,
              })),
            });
          }
          for (const group of groupUpdatesByScore(column.updates)) {
            await tx.grades.updateMany({
              where: { assessment_id: assessmentId, user_id: { in: group.studentIds } },
              data: { score: group.score, graded_at: now, graded_by: user.id },
            });
          }
        }

        const affectedStudentIds = Array.from(new Set(plan.columns.flatMap((column) => [...column.creates, ...column.updates].map((entry) => entry.student_id))));
        return { summary: plan.summary, createdAssessments, affectedStudentIds };
      }, { timeout: 30_000 });

      for (const studentId of result.affectedStudentIds) {
        void trackEvent({
          event_type: 'GRADE_RECORDED',
          user_id: studentId,
          actor_role: 'STUDENT',
          course_id: courseId,
          entity_type: 'COURSE',
          entity_id: courseId,
          metadata: { imported: true, graded_by: user.id },
        });
      }

      const { summary } = result;
      return res.json({
        success: true,
        message: `Đã nhập ${summary.created + summary.updated} điểm (${summary.created} mới, ${summary.updated} cập nhật).`,
        data: { ...summary, created_assessments: result.createdAssessments },
      });
    } catch (error: any) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ success: false, message: error.errors[0].message });
      }
      if (error instanceof GradeImportRejectedError) {
        return res.status(400).json({ success: false, message: error.message, details: error.errors });
      }
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        return res.status(409).json({
          success: false,
          message: 'Sổ điểm vừa được cập nhật bởi thao tác khác. Vui lòng tải lại và nhập lại.',
        });
      }
      console.error('Error importing grades:', error);
      return res.status(500).json({ success: false, message: error.message });
    }
  }
);
