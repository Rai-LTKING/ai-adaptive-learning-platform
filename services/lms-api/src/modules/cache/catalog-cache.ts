import type { NextFunction, Response } from 'express';
import type { AuthenticatedRequest } from '../../middlewares/auth.middleware';
import { bumpCacheVersion, cacheVersion } from '../../services/redis.service';

/**
 * Cache danh mục khóa học công khai, danh mục và trang chi tiết khóa (bản cho sinh viên / khách).
 * Mọi khóa cache gắn số phiên bản "catalog"; giảng viên / admin ghi thành công vào khóa học, bài học, quiz,
 * tài liệu hay danh mục thì số phiên bản tăng và toàn bộ cache cũ hết hiệu lực ngay (không cần quét khóa).
 * Thao tác của sinh viên (hoàn thành bài, nhịp xem video, ghi danh) không làm mất cache; số đếm ghi danh
 * trong danh mục có thể trễ tối đa bằng TTL.
 */
export const CATALOG_TTL_SECONDS = 60;
export const CATEGORIES_TTL_SECONDS = 300;
const STAFF_ROLES = new Set(['INSTRUCTOR', 'ADMIN']);

export function shouldInvalidateCatalog(method: string, statusCode: number, role: string | undefined): boolean {
  return method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS' && statusCode < 400 && !!role && STAFF_ROLES.has(role);
}

/** Gắn trước các router có thể đổi nội dung khóa học. */
export function invalidateCatalogOnWrite() {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    if (req.method !== 'GET') {
      res.on('finish', () => {
        if (shouldInvalidateCatalog(req.method, res.statusCode, req.user?.role)) void bumpCacheVersion('catalog');
      });
    }
    next();
  };
}

export function catalogListKey(version: string, query: { category_id?: unknown; level?: unknown; search?: unknown }): string {
  const part = (value: unknown) => (typeof value === 'string' ? value.trim().toLowerCase() : '');
  return `cache:catalog:v${version}:${part(query.category_id)}:${part(query.level)}:${encodeURIComponent(part(query.search))}`;
}

export const catalogVersion = () => cacheVersion('catalog');
