import { Router } from 'express';
import { z } from 'zod';
import { Role, CourseStatus, CourseLevel } from '@prisma/client';
import { prisma } from '../prisma';
import { authenticateToken, requireRole, AuthenticatedRequest } from '../middlewares/auth.middleware';

const router = Router();

const courseSchema = z.object({
  title: z.string().min(3, 'Tiêu đề khóa học tối thiểu 3 ký tự'),
  description: z.string().optional(),
  category_id: z.string().uuid('category_id không hợp lệ'),
  thumbnail_url: z.string().url().optional().or(z.literal('')),
  level: z.enum(['BEGINNER', 'INTERMEDIATE', 'ADVANCED']).default('BEGINNER'),
  status: z.enum(['DRAFT', 'PUBLISHED', 'ARCHIVED']).default('DRAFT')
});

// 1. Get all courses (Public catalog)
router.get('/', async (req, res) => {
  try {
    const { category_id, level, search, status } = req.query;

    const whereClause: any = {};

    // Default to PUBLISHED unless requested by admin/instructor
    if (status) {
      whereClause.status = status as CourseStatus;
    } else {
      whereClause.status = CourseStatus.PUBLISHED;
    }

    if (category_id) {
      whereClause.category_id = String(category_id);
    }

    if (level) {
      whereClause.level = level as CourseLevel;
    }

    if (search) {
      whereClause.OR = [
        { title: { contains: String(search), mode: 'insensitive' } },
        { description: { contains: String(search), mode: 'insensitive' } }
      ];
    }

    const courses = await prisma.courses.findMany({
      where: whereClause,
      include: {
        instructor: {
          select: { id: true, full_name: true, avatar_url: true }
        },
        category: {
          select: { id: true, name: true, slug: true }
        },
        _count: {
          select: { lessons: true, enrollments: true }
        }
      },
      orderBy: { created_at: 'desc' }
    });

    return res.json({ success: true, data: { courses } });
  } catch (error: any) {
    return res.status(500).json({ success: false, message: error.message });
  }
});

// 2. Get Courses created by current Instructor
router.get('/instructor/my-created', authenticateToken, requireRole([Role.INSTRUCTOR, Role.ADMIN]), async (req: AuthenticatedRequest, res) => {
  try {
    const courses = await prisma.courses.findMany({
      where: { instructor_id: req.user!.id },
      include: {
        category: true,
        _count: {
          select: { lessons: true, enrollments: true }
        }
      },
      orderBy: { created_at: 'desc' }
    });

    return res.json({ success: true, data: { courses } });
  } catch (error: any) {
    return res.status(500).json({ success: false, message: error.message });
  }
});

// 3. Get Course Detail by ID
router.get('/:id', async (req, res) => {
  try {
    const { id } = req.params;

    const course = await prisma.courses.findUnique({
      where: { id },
      include: {
        instructor: {
          select: { id: true, full_name: true, avatar_url: true, email: true }
        },
        category: true,
        lessons: {
          select: {
            id: true,
            title: true,
            order_index: true,
            is_preview: true,
            summary: true,
            quizzes: {
              select: { id: true, title: true, time_limit: true, pass_percentage: true }
            }
          },
          orderBy: { order_index: 'asc' }
        },
        _count: {
          select: { enrollments: true, lessons: true }
        }
      }
    });

    if (!course) {
      return res.status(404).json({ success: false, message: 'Khóa học không tồn tại.' });
    }

    return res.json({ success: true, data: { course } });
  } catch (error: any) {
    return res.status(500).json({ success: false, message: error.message });
  }
});

// 4. Create Course (Instructor or Admin)
router.post('/', authenticateToken, requireRole([Role.INSTRUCTOR, Role.ADMIN]), async (req: AuthenticatedRequest, res) => {
  try {
    const validated = courseSchema.parse(req.body);

    const course = await prisma.courses.create({
      data: {
        title: validated.title,
        description: validated.description,
        category_id: validated.category_id,
        thumbnail_url: validated.thumbnail_url || 'https://images.unsplash.com/photo-1516321318423-f06f85e504b3?w=600&auto=format&fit=crop&q=80',
        level: validated.level,
        status: validated.status,
        instructor_id: req.user!.id
      },
      include: {
        instructor: {
          select: { id: true, full_name: true }
        },
        category: true
      }
    });

    return res.status(201).json({ success: true, data: { course } });
  } catch (error: any) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, message: error.errors[0].message });
    }
    return res.status(500).json({ success: false, message: error.message });
  }
});

// 5. Update Course
router.put('/:id', authenticateToken, requireRole([Role.INSTRUCTOR, Role.ADMIN]), async (req: AuthenticatedRequest, res) => {
  try {
    const { id } = req.params;

    const existingCourse = await prisma.courses.findUnique({ where: { id } });
    if (!existingCourse) {
      return res.status(404).json({ success: false, message: 'Khóa học không tồn tại.' });
    }

    // Check ownership if instructor
    if (req.user!.role === Role.INSTRUCTOR && existingCourse.instructor_id !== req.user!.id) {
      return res.status(403).json({ success: false, message: 'Bạn không có quyền chỉnh sửa khóa học này.' });
    }

    const validated = courseSchema.partial().parse(req.body);

    const updatedCourse = await prisma.courses.update({
      where: { id },
      data: validated
    });

    return res.json({ success: true, data: { course: updatedCourse } });
  } catch (error: any) {
    return res.status(500).json({ success: false, message: error.message });
  }
});

// 6. Delete Course
router.delete('/:id', authenticateToken, requireRole([Role.INSTRUCTOR, Role.ADMIN]), async (req: AuthenticatedRequest, res) => {
  try {
    const { id } = req.params;

    const existingCourse = await prisma.courses.findUnique({ where: { id } });
    if (!existingCourse) {
      return res.status(404).json({ success: false, message: 'Khóa học không tồn tại.' });
    }

    if (req.user!.role === Role.INSTRUCTOR && existingCourse.instructor_id !== req.user!.id) {
      return res.status(403).json({ success: false, message: 'Bạn không có quyền xóa khóa học này.' });
    }

    await prisma.courses.delete({ where: { id } });

    return res.json({ success: true, message: 'Đã xóa khóa học thành công.' });
  } catch (error: any) {
    return res.status(500).json({ success: false, message: error.message });
  }
});

export default router;
