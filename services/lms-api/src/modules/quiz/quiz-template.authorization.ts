import { Prisma, Role, TemplateStatus } from '@prisma/client';

export function canManageQuizTemplate(role: Role, userId: string, ownerId: string): boolean {
  return role === Role.ADMIN || (role === Role.INSTRUCTOR && userId === ownerId);
}

export function quizTemplateScopeWhere(scope: 'available' | 'mine' | 'shared' | 'removed', userId: string): Prisma.Shared_Quiz_TemplatesWhereInput {
  if (scope === 'removed') return { owner_id: userId, status: TemplateStatus.REMOVED };
  if (scope === 'mine') return { owner_id: userId };
  if (scope === 'shared') {
    return {
      AND: [
        { owner_id: { not: userId } },
        { visibility: 'PUBLIC' },
      ],
    };
  }
  return { OR: [{ owner_id: userId }, { visibility: 'PUBLIC' }] };
}

export function quizTemplateReadWhere(userId: string, tokenHash?: string, now = new Date()): Prisma.Shared_Quiz_TemplatesWhereInput {
  return {
    OR: [
      { owner_id: userId },
      { visibility: 'PUBLIC' },
      ...(tokenHash ? [{
        visibility: 'RESTRICTED' as const,
        access_entries: { some: {
          link_token_hash: tokenHash,
          revoked_at: null,
          OR: [{ expires_at: null }, { expires_at: { gt: now } }],
        } },
      }] : []),
    ],
  };
}

export function canChangeTemplateStatus(current: TemplateStatus, action: 'remove' | 'restore'): boolean {
  return action === 'remove' ? current === TemplateStatus.ACTIVE : current === TemplateStatus.REMOVED;
}
