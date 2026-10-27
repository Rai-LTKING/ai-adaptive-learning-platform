/**
 * Phiên đăng nhập: access + refresh JWT mang `tv` (token_version của tài khoản) và refresh mang `jti` dùng một lần.
 * - Tăng token_version (đặt lại mật khẩu, khóa, đổi vai trò, phát hiện refresh token bị dùng lại) → mọi phiên cũ
 *   hết hiệu lực ở cả 4 service và socket bị ngắt.
 * - Refresh xoay vòng: mỗi refresh token chỉ đổi được một lần; dùng lại lần hai bị coi là bị lộ → thu hồi tất cả.
 */
import { randomUUID } from 'node:crypto';
import * as jwt from 'jsonwebtoken';
import type { Role } from '@prisma/client';
import { jwtSecrets } from '../../config/auth-secrets';
import { prisma } from '../../prisma';
import { invalidateAuthUser } from '../../middlewares/auth.middleware';
import { getRedisClient, isRedisConnected } from '../../services/redis.service';
import { publishToUser } from '../../services/realtime-bridge.service';
import { tokenVersionOf } from './session-tokens';

export const ACCESS_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '1h';
export const REFRESH_EXPIRES_IN = process.env.JWT_REFRESH_EXPIRES_IN || '7d';
const REFRESH_REUSE_WINDOW_SECONDS = 8 * 24 * 3600;

export interface SessionUser {
  id: string;
  email?: string | null;
  role: Role;
  student_code?: string | null;
  token_version?: number | null;
}

export function issueSession(user: SessionUser): { accessToken: string; refreshToken: string } {
  const tv = user.token_version ?? 0;
  const accessToken = jwt.sign({ id: user.id, email: user.email, role: user.role, student_code: user.student_code, tv }, jwtSecrets.access, {
    expiresIn: ACCESS_EXPIRES_IN as jwt.SignOptions['expiresIn'],
  });
  const refreshToken = jwt.sign({ id: user.id, email: user.email, role: user.role, tv }, jwtSecrets.refresh, {
    expiresIn: REFRESH_EXPIRES_IN as jwt.SignOptions['expiresIn'],
    jwtid: randomUUID(),
  });
  return { accessToken, refreshToken };
}

/**
 * Đánh dấu refresh token đã dùng. Trả `false` nếu đã dùng trước đó (token bị lộ hoặc client gửi trùng).
 * Redis không sẵn sàng thì cho qua (không chặn người dùng vì sự cố hạ tầng).
 */
export async function claimRefreshToken(payload: unknown): Promise<boolean> {
  const jti = payload && typeof payload === 'object' ? (payload as { jti?: unknown }).jti : undefined;
  if (typeof jti !== 'string') return true; // token phát hành trước khi có jti
  const redis = getRedisClient();
  if (!redis || !isRedisConnected()) return true;
  try {
    const set = await redis.set(`rt:used:${jti}`, '1', 'EX', REFRESH_REUSE_WINDOW_SECONDS, 'NX');
    return set === 'OK';
  } catch (error) {
    console.error('refresh-token claim failed:', error);
    return true;
  }
}

export type RevokeReason = 'PASSWORD_RESET' | 'ACCOUNT_LOCKED' | 'ROLE_CHANGED' | 'ACCOUNT_DELETED' | 'TOKEN_REUSE' | 'PASSWORD_CHANGED';

/** Thu hồi mọi phiên của tài khoản; trả token_version mới. */
export async function revokeSessions(userId: string, reason: RevokeReason): Promise<number> {
  const updated = await prisma.users.update({ where: { id: userId }, data: { token_version: { increment: 1 } }, select: { token_version: true } });
  await invalidateAuthUser(userId);
  // collab-service phát `session_revoked` rồi ngắt mọi socket trong room user:<id>.
  void publishToUser(userId, 'session_revoked', { reason });
  return updated.token_version;
}

/** Token còn đúng phiên bản hiện tại của tài khoản không. */
export function matchesVersion(payload: unknown, currentVersion: number | null | undefined): boolean {
  return tokenVersionOf(payload) === (currentVersion ?? 0);
}
