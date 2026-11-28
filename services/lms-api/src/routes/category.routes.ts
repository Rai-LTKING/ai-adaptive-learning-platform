import { Router } from 'express';
import { z } from 'zod';
import { Role } from '@prisma/client';
import { prisma } from '../prisma';
import { authenticateToken, requireRole } from '../middlewares/auth.middleware';
import { CATEGORIES_TTL_SECONDS, catalogVersion } from '../modules/cache/catalog-cache';
import { cached } from '../services/redis.service';
import { sendServerError } from '../middlewares/server-error';

const router = Router();

const categorySchema = z.object({
  name: z.string().min(2, 'Tên danh mục tối thiểu 2 ký tự'),
  slug: z.string().min(2, 'Slug tối thiểu 2 ký tự'),
  description: z.string().optional()
});

// Get all categories
router.get('/', async (req, res) => {
  try {
    const categories = await cached(`cache:categories:v${await catalogVersion()}`, CATEGORIES_TTL_SECONDS, () =>
      prisma.categories.findMany({
        include: {
          _count: {
            select: { courses: true }
          }
        },
        orderBy: { name: 'asc' }
      }),
    );

    return res.json({ success: true, data: { categories } });
  } catch (error: any) {
    return sendServerError(res, error);
  }
});

// Create Category (Admin only)
router.post('/', authenticateToken, requireRole([Role.ADMIN]), async (req, res) => {
  try {
    let { name, slug, description } = req.body;
    if (!name || name.trim().length < 2) {
      return res.status(400).json({ success: false, message: 'Tên danh mục tối thiểu 2 ký tự' });
    }
    // Trùng tên (không phân biệt hoa thường) → báo lỗi, tránh 2 lựa chọn y hệt nhau trong dropdown của giảng viên.
    const sameName = await prisma.categories.findFirst({
      where: { name: { equals: name.trim(), mode: 'insensitive' } },
      select: { id: true },
    });
    if (sameName) {
      return res.status(409).json({ success: false, message: `Danh mục "${name.trim()}" đã tồn tại.` });
    }

    const slugProvided = Boolean(slug && slug.trim().length >= 2);
    if (!slugProvided) {
      // Auto-generate slug from name
      slug = name
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/đ/g, 'd')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '');
    }

    // Slug do admin tự nhập mà trùng thì báo lỗi; slug tự sinh trùng (tên khác nhưng cùng dạng không dấu) thì thêm hậu tố.
    const existing = await prisma.categories.findUnique({ where: { slug } });
    if (existing) {
      if (slugProvided) {
        return res.status(409).json({ success: false, message: 'Đường dẫn (slug) đã tồn tại.' });
      }
      slug = `${slug}-${Date.now().toString().slice(-4)}`;
    }

    const category = await prisma.categories.create({
      data: {
        name: name.trim(),
        slug: slug.trim(),
        description: description?.trim() || null
      }
    });

    return res.status(201).json({ success: true, data: { category } });
  } catch (error: any) {
    return sendServerError(res, error);
  }
});

// Update Category (Admin only)
router.put('/:id', authenticateToken, requireRole([Role.ADMIN]), async (req, res) => {
  try {
    const { id } = req.params;
    const { name, slug, description } = req.body;

    const existing = await prisma.categories.findUnique({ where: { id } });
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy danh mục' });
    }

    const updateData: any = {};
    if (name) {
      const sameName = await prisma.categories.findFirst({
        where: { name: { equals: name.trim(), mode: 'insensitive' }, NOT: { id } },
        select: { id: true },
      });
      if (sameName) {
        return res.status(409).json({ success: false, message: `Danh mục "${name.trim()}" đã tồn tại.` });
      }
      updateData.name = name.trim();
    }
    if (slug) {
      const slugExisting = await prisma.categories.findFirst({
        where: { slug: slug.trim(), NOT: { id } }
      });
      if (slugExisting) {
        return res.status(400).json({ success: false, message: 'Đường dẫn (slug) đã tồn tại' });
      }
      updateData.slug = slug.trim();
    }
    if (description !== undefined) updateData.description = description?.trim() || null;

    const category = await prisma.categories.update({
      where: { id },
      data: updateData
    });

    return res.json({ success: true, data: { category } });
  } catch (error: any) {
    return sendServerError(res, error);
  }
});

// Delete Category (Admin only)
router.delete('/:id', authenticateToken, requireRole([Role.ADMIN]), async (req, res) => {
  try {
    const { id } = req.params;

    const category = await prisma.categories.findUnique({
      where: { id },
      include: {
        _count: {
          select: { courses: true }
        }
      }
    });

    if (!category) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy danh mục' });
    }

    if (category._count.courses > 0) {
      return res.status(400).json({
        success: false,
        message: `Không thể xóa danh mục này vì đang có ${category._count.courses} khóa học thuộc danh mục. Vui lòng chuyển khóa học sang danh mục khác trước khi xóa.`
      });
    }

    await prisma.categories.delete({ where: { id } });

    return res.json({ success: true, message: 'Xóa danh mục thành công' });
  } catch (error: any) {
    return sendServerError(res, error);
  }
});

export default router;

