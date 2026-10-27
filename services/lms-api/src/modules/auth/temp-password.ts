/**
 * Mật khẩu tạm cho tài khoản do quản trị tạo/import/đặt lại: ngẫu nhiên, dễ đọc (bỏ ký tự dễ nhầm 0/O, 1/l/I),
 * luôn có chữ hoa, chữ thường, số và ký tự đặc biệt. Chỉ trả về một lần; sinh viên phải đổi khi đăng nhập lần đầu.
 */
import { randomInt } from 'node:crypto';

const UPPER = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const LOWER = 'abcdefghijkmnpqrstuvwxyz';
const DIGITS = '23456789';
const SPECIAL = '@#$%&*!?';
const ALL = UPPER + LOWER + DIGITS;

export const TEMP_PASSWORD_LENGTH = 10;

function pick(chars: string): string {
  return chars[randomInt(chars.length)];
}

export function generateTempPassword(length: number = TEMP_PASSWORD_LENGTH): string {
  const chars = [pick(UPPER), pick(LOWER), pick(DIGITS), pick(SPECIAL)];
  while (chars.length < length) chars.push(pick(ALL));
  // Fisher–Yates để vị trí các nhóm ký tự không cố định.
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}
