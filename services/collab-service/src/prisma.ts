import { PrismaClient } from '@prisma/client';

declare global {
  // eslint-disable-next-line no-var
  var prismaGlobalCollab: PrismaClient | undefined;
}

export const prisma = globalThis.prismaGlobalCollab ?? new PrismaClient();

if (process.env.NODE_ENV !== 'production') {
  globalThis.prismaGlobalCollab = prisma;
}
