import type { Prisma } from '@prisma/client';

export type LoginIdentifierKind = 'EMAIL' | 'CODE';

export interface LoginLookup {
  kind: LoginIdentifierKind;
  where: Prisma.UsersWhereInput;
}

/**
 * Turn the free-form login identifier into a user lookup.
 * - Anything containing "@" is an email (stored lowercase).
 * - Otherwise it is a personal code: a student code (exact match) or an
 *   instructor code such as "GV202601" (case-insensitive, users type "gv...").
 * Codes live both on Users and on the Students/Instructors profile rows, so
 * both places are searched.
 */
export function buildLoginLookup(rawIdentifier: string): LoginLookup {
  const identifier = rawIdentifier.trim();
  if (identifier.includes('@')) {
    return { kind: 'EMAIL', where: { email: identifier.toLowerCase() } };
  }
  return {
    kind: 'CODE',
    where: {
      OR: [
        { student_code: identifier },
        { student: { student_code: identifier } },
        { instructor_code: { equals: identifier, mode: 'insensitive' } },
        { instructor: { instructor_code: { equals: identifier, mode: 'insensitive' } } },
      ],
    },
  };
}

export function loginNotFoundMessage(kind: LoginIdentifierKind): string {
  return kind === 'EMAIL'
    ? 'Email hoặc mật khẩu không chính xác.'
    : 'Mã số sinh viên/giảng viên hoặc mật khẩu không chính xác.';
}
