// Bản sao của services/lms-api/src/middlewares/server-error.ts — giữ đồng bộ khi sửa.
import { randomUUID } from 'crypto';
import type { Response } from 'express';

export const GENERIC_SERVER_ERROR = 'Đã xảy ra lỗi máy chủ. Vui lòng thử lại.';

/** Prisma ném lỗi có `code` P2xxx; các mã này là lỗi dữ liệu của người gọi chứ không phải lỗi máy chủ. */
const PRISMA_ERRORS: Record<string, { status: number; message: string }> = {
  P2002: { status: 409, message: 'Dữ liệu đã tồn tại.' },
  P2003: { status: 409, message: 'Dữ liệu đang được tham chiếu ở nơi khác.' },
  P2025: { status: 404, message: 'Không tìm thấy dữ liệu.' },
};

export interface ServerErrorReply {
  status: number;
  body: { success: false; message: string; code?: string };
}

/**
 * Chuyển lỗi bắt được trong route thành phản hồi an toàn: lỗi nghiệp vụ có `status` 4xx giữ nguyên thông điệp,
 * lỗi Prisma quen thuộc thành 404/409, còn lại là 500 với câu chung (không lộ chi tiết nội bộ).
 */
export function describeServerError(error: unknown): ServerErrorReply {
  const err = (error ?? {}) as { status?: unknown; message?: unknown; code?: unknown };
  if (typeof err.status === 'number' && err.status >= 400 && err.status < 500 && typeof err.message === 'string' && err.message) {
    return { status: err.status, body: { success: false, message: err.message, ...(typeof err.code === 'string' ? { code: err.code } : {}) } };
  }
  if (typeof err.code === 'string' && PRISMA_ERRORS[err.code]) {
    const known = PRISMA_ERRORS[err.code];
    return { status: known.status, body: { success: false, message: known.message } };
  }
  return { status: 500, body: { success: false, message: GENERIC_SERVER_ERROR } };
}

/** Gửi phản hồi lỗi; lỗi 500 được ghi log kèm mã yêu cầu để đối chiếu với phản hồi. */
export function sendServerError(res: Response, error: unknown) {
  const { status, body } = describeServerError(error);
  if (status >= 500) {
    const requestId = randomUUID().slice(0, 8);
    console.error(`[server-error ${requestId}] ${res.req?.method ?? ''} ${res.req?.originalUrl ?? ''}`, error);
    return res.status(status).json({ ...body, requestId });
  }
  return res.status(status).json(body);
}
