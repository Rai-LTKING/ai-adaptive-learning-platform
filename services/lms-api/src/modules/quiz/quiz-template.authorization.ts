import { Role } from '@prisma/client';

export function canManageQuizTemplate(role: Role, userId: string, ownerId: string): boolean {
  return role === Role.ADMIN || (role === Role.INSTRUCTOR && userId === ownerId);
}
