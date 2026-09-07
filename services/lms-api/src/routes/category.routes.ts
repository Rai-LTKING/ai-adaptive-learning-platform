import { Router } from 'express';
import { z } from 'zod';
import { Role } from '@prisma/client';
import { prisma } from '../prisma';
import { authenticateToken, requireRole } from '../middlewares/auth.middleware';

const router = Router();

const categorySchema = z.object({
  name: z.string().min(2, 'Tên danh mục tối thiểu 2 ký tự'),
  slug: z.string().min(2, 'Slug tối thiểu 2 ký tự'),
  description: z.string().optional()
});

// Get all categories
router.get('/', async (req, res) => {
  try {
    const categories = await prisma.categories.findMany({
      include: {
        _count: {
          select: { courses: true }
        }
      },
      orderBy: { name: 'asc' }
    });

    return res.json({ success: true, data: { categories } });
  } catch (error: any) {
    return res.status(500).json({ success: false, message: error.message });
  }
});

// Create Category (Admin only)
router.post('/', authenticateToken, requireRole([Role.ADMIN]), async (req, res) => {
  try {
    const validated = categorySchema.parse(req.body);

    const category = await prisma.categories.create({
      data: validated
    });

    return res.status(201).json({ success: true, data: { category } });
  } catch (error: any) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, message: error.errors[0].message });
    }
    return res.status(500).json({ success: false, message: error.message });
  }
});

export default router;
