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
        { OR: [{ visibility: 'PUBLIC' }, { access_entries: { some: { grantee_id: userId, revoked_at: null } } }] },
      ],
    };
  }
  return { OR: [{ owner_id: userId }, { visibility: 'PUBLIC' }, { access_entries: { some: { grantee_id: userId, revoked_at: null } } }] };
}

export function canChangeTemplateStatus(current: TemplateStatus, action: 'remove' | 'restore'): boolean {
  return action === 'remove' ? current === TemplateStatus.ACTIVE : current === TemplateStatus.REMOVED;
}
