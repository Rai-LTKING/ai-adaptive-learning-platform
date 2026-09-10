import { PrismaClient } from '@prisma/client';

/**
 * Tự động tạo mã số sinh viên (MSSV) gồm 8 chữ số:
 * - 2 chữ số đầu: 2 số cuối của năm hiện tại (VD: 2026 -> 26)
 * - 6 chữ số sau: số ngẫu nhiên đảm bảo tính duy nhất trong hệ thống
 */
export async function generateStudentCode(prismaClient: PrismaClient): Promise<string> {
  const currentYear = new Date().getFullYear();
  const yearPrefix = currentYear.toString().slice(-2); // VD: "26" cho năm 2026

  let isUnique = false;
  let attempts = 0;
  let generatedCode = '';

  while (!isUnique && attempts < 30) {
    attempts++;
    // Tạo 6 chữ số ngẫu nhiên từ 100000 đến 999999
    const randomSuffix = Math.floor(100000 + Math.random() * 900000).toString();
    generatedCode = `${yearPrefix}${randomSuffix}`;

    // Kiểm tra trùng lặp trong cả bảng users và bảng students
    const existingUser = await prismaClient.users.findFirst({
      where: {
        OR: [
          { student_code: generatedCode },
          { student: { student_code: generatedCode } },
        ],
      },
      select: { id: true },
    });

    if (!existingUser) {
      isUnique = true;
    }
  }

  if (!isUnique) {
    throw new Error('Không thể khởi tạo mã sinh viên duy nhất lúc này. Vui lòng thử lại.');
  }

  return generatedCode;
}
