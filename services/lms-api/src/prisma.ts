import { PrismaClient } from '@prisma/client';

declare global {
  // eslint-disable-next-line no-var
  var prismaGlobalApi: PrismaClient | undefined;
}

export const prisma = globalThis.prismaGlobalApi ?? new PrismaClient();

if (process.env.NODE_ENV !== 'production') {
  globalThis.prismaGlobalApi = prisma;
}
