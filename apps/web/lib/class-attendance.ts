/** Điểm danh buổi học trực tuyến: các hàm thuần dùng cho modal vào lớp và bảng điểm danh. */

export type AttendanceStatus = 'PRESENT' | 'LATE' | 'ABSENT';

export interface AttendanceRow {
  user_id: string;
  full_name: string;
  email: string;
  student_code: string | null;
  status: AttendanceStatus;
  first_joined_at: string | null;
  last_left_at: string | null;
  join_count: number;
  attended_minutes: number;
}

export interface AttendanceSummary {
  total_students: number;
  present: number;
  late: number;
  absent: number;
  session_minutes: number;
  rows: AttendanceRow[];
}

/** Mã phòng Jitsi nếu link là phòng meet.jit.si (nhúng được bằng iframe); null với Zoom, Google Meet… */
export function jitsiRoom(url: string | null | undefined): string | null {
  if (!url) return null;
  const m = /^https?:\/\/meet\.jit\.si\/([A-Za-z0-9_-]+)/i.exec(url.trim());
  return m ? m[1] : null;
}

/**
 * Link nhúng phòng meet.jit.si với giao diện tiếng Việt. Không có `lang`, Jitsi lấy ngôn ngữ của máy/trình duyệt
 * (máy đặt locale tiếng Nhật thì ra tiếng Nhật); tham số `?lang=` được ưu tiên hơn cả cài đặt đã lưu.
 */
export function jitsiEmbedUrl(room: string): string {
  return `https://meet.jit.si/${encodeURIComponent(room)}?lang=vi`;
}

export const ATTENDANCE_LABEL: Record<AttendanceStatus, string> = {
  PRESENT: 'Có mặt',
  LATE: 'Đi muộn',
  ABSENT: 'Vắng',
};

export function formatMinutes(minutes: number): string {
  if (!Number.isFinite(minutes) || minutes <= 0) return '0 phút';
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes % 60);
  if (!h) return `${m} phút`;
  return m ? `${h} giờ ${m} phút` : `${h} giờ`;
}

/** Tỷ lệ có mặt (tính cả đi muộn), làm tròn phần trăm. */
export function attendanceRate(summary: Pick<AttendanceSummary, 'total_students' | 'present' | 'late'>): number {
  if (!summary.total_students) return 0;
  return Math.round(((summary.present + summary.late) / summary.total_students) * 100);
}

/** CSV điểm danh (UTF-8 BOM để Excel đọc đúng tiếng Việt). */
export function attendanceCsv(rows: AttendanceRow[]): string {
  const esc = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  const lines = [['MSSV', 'Họ tên', 'Email', 'Trạng thái', 'Số lần vào', 'Số phút có mặt'].join(',')];
  for (const r of rows) {
    lines.push([r.student_code ?? '', r.full_name, r.email, ATTENDANCE_LABEL[r.status], String(r.join_count), String(r.attended_minutes)].map(esc).join(','));
  }
  return '﻿' + lines.join('\n');
}
