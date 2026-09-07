import { Router } from 'express';
import { EnrollmentStatus } from '@prisma/client';
import { prisma } from '../prisma';
import { authenticateToken, AuthenticatedRequest } from '../middlewares/auth.middleware';

const router = Router();

// 1. Enroll in a Course (Student)
router.post('/:courseId', authenticateToken, async (req: AuthenticatedRequest, res) => {
  try {
    const { courseId } = req.params;
    const userId = req.user!.id;

    const course = await prisma.courses.findUnique({
      where: { id: courseId },
      include: { _count: { select: { lessons: true } } }
    });

    if (!course) {
      return res.status(404).json({ success: false, message: 'Khóa học không tồn tại.' });
    }

    const enrollment = await prisma.enrollments.upsert({
      where: {
        user_id_course_id: {
          user_id: userId,
          course_id: courseId
        }
      },
      update: {
        last_accessed_at: new Date()
      },
      create: {
        user_id: userId,
        course_id: courseId,
        progress_percentage: 0.0,
        status: EnrollmentStatus.ACTIVE
      },
      include: {
        course: {
          select: { id: true, title: true }
        }
      }
    });

    // Log Activity
    await prisma.activity_Logs.create({
      data: {
        user_id: userId,
        event_type: 'COURSE_ENROLL',
        entity_type: 'COURSE',
        entity_id: courseId,
        metadata: { course_title: course.title }
      }
    });

    return res.status(201).json({
      success: true,
      message: 'Ghi danh khóa học thành công!',
      data: { enrollment }
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, message: error.message });
  }
});

// 2. Get My Enrolled Courses
router.get('/my-courses', authenticateToken, async (req: AuthenticatedRequest, res) => {
  try {
    const userId = req.user!.id;

    const enrollments = await prisma.enrollments.findMany({
      where: { user_id: userId },
      include: {
        course: {
          include: {
            instructor: {
              select: { id: true, full_name: true, avatar_url: true }
            },
            category: true,
            _count: {
              select: { lessons: true }
            }
          }
        }
      },
      orderBy: { last_accessed_at: 'desc' }
    });

    return res.json({ success: true, data: { enrollments } });
  } catch (error: any) {
    return res.status(500).json({ success: false, message: error.message });
  }
});

// 3. Check Enrollment Status for a specific course
router.get('/:courseId/status', authenticateToken, async (req: AuthenticatedRequest, res) => {
  try {
    const { courseId } = req.params;
    const userId = req.user!.id;

    const enrollment = await prisma.enrollments.findUnique({
      where: {
        user_id_course_id: {
          user_id: userId,
          course_id: courseId
        }
      }
    });

    return res.json({
      success: true,
      data: {
        isEnrolled: !!enrollment,
        enrollment
      }
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, message: error.message });
  }
});

export default router;
