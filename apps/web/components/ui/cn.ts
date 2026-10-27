import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

/** Ghép lớp Tailwind, lớp sau thắng lớp trước cùng nhóm. */
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}
