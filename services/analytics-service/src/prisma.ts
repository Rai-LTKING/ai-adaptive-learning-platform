import { PrismaClient } from '@prisma/client';

declare global {
  // eslint-disable-next-line no-var
  var prismaGlobalAnalytics: PrismaClient | undefined;
}

export const prisma = globalThis.prismaGlobalAnalytics ?? new PrismaClient();

if (process.env.NODE_ENV !== 'production') {
  globalThis.prismaGlobalAnalytics = prisma;
}
