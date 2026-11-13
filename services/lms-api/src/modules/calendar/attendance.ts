/**
 * Điểm danh buổi học trực tuyến (Calendar_Events loại CLASS_SESSION có link phòng học).
 * Phần tính toán thuần (khung giờ vào lớp, thời lượng, tổng hợp có mặt / muộn / vắng) tách khỏi route để test.
 */

/** Được vào lớp sớm tối đa bấy nhiêu phút trước giờ bắt đầu. */
export const JOIN_EARLY_MINUTES = 15;
/** Vào sau giờ bắt đầu quá bấy nhiêu phút thì tính là đi muộn. */
export const LATE_AFTER_MINUTES = 15;

const MINUTE = 60_000;

export interface SessionTimes {
  start_time: Date;
  end_time: Date;
}

export type JoinWindow = 'TOO_EARLY' | 'OPEN' | 'ENDED';

export function joinWindow(session: SessionTimes, now: Date): JoinWindow {
  if (now.getTime() < session.start_time.getTime() - JOIN_EARLY_MINUTES * MINUTE) return 'TOO_EARLY';
  if (now.getTime() > session.end_time.getTime()) return 'ENDED';
  return 'OPEN';
}

const isHttpUrl = (v: string | null | undefined): v is string => !!v && /^https?:\/\//i.test(v.trim());

/** Link phòng học của buổi: `meeting_url`, hoặc `location_or_url` khi trường này là URL. */
export function meetingLink(event: { meeting_url: string | null; location_or_url: string | null }): string | null {
  if (isHttpUrl(event.meeting_url)) return event.meeting_url.trim();
  if (isHttpUrl(event.location_or_url)) return event.location_or_url.trim();
  return null;
}

export interface AttendanceLogLike {
  user_id: string;
  joined_at: Date;
  left_at: Date | null;
}

/**
 * Khoảng thời gian một lần vào lớp được tính, cắt theo giờ học. Chưa rời phòng thì tính tới hiện tại
 * (buổi đang diễn ra) hoặc tới giờ kết thúc (buổi đã xong, ví dụ đóng tab không gửi được "rời lớp").
 */
export function countedInterval(log: AttendanceLogLike, session: SessionTimes, now: Date): [number, number] | null {
  const start = Math.max(log.joined_at.getTime(), session.start_time.getTime());
  const rawEnd = log.left_at ? log.left_at.getTime() : Math.min(now.getTime(), session.end_time.getTime());
  const end = Math.min(rawEnd, session.end_time.getTime());
  return end > start ? [start, end] : null;
}

/** Tổng số phút có mặt, gộp các lần vào lớp chồng nhau (mở hai tab, vào lại) để không đếm hai lần. */
export function attendedMinutes(logs: AttendanceLogLike[], session: SessionTimes, now: Date): number {
  const intervals = logs
    .map((l) => countedInterval(l, session, now))
    .filter((i): i is [number, number] => i !== null)
    .sort((a, b) => a[0] - b[0]);
  let total = 0;
  let cur: [number, number] | null = null;
  for (const [s, e] of intervals) {
    if (cur && s <= cur[1]) cur[1] = Math.max(cur[1], e);
    else {
      if (cur) total += cur[1] - cur[0];
      cur = [s, e];
    }
  }
  if (cur) total += cur[1] - cur[0];
  return Math.round(total / MINUTE);
}

/** Thời lượng (phút) của một lần vào lớp, cắt theo giờ học; 0 nếu nằm ngoài giờ học. */
export function sessionDurationMinutes(log: AttendanceLogLike, session: SessionTimes, now: Date): number {
  const interval = countedInterval(log, session, now);
  return interval ? Math.round((interval[1] - interval[0]) / MINUTE) : 0;
}

export type AttendanceStatus = 'PRESENT' | 'LATE' | 'ABSENT';

export interface AttendanceStudent {
  id: string;
  full_name: string;
  email: string;
  student_code?: string | null;
}

export interface AttendanceRow {
  user_id: string;
  full_name: string;
  email: string;
  student_code: string | null;
  status: AttendanceStatus;
  first_joined_at: Date | null;
  last_left_at: Date | null;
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

export function summarizeAttendance(
  students: AttendanceStudent[],
  logs: AttendanceLogLike[],
  session: SessionTimes,
  now: Date,
): AttendanceSummary {
  const byUser = new Map<string, AttendanceLogLike[]>();
  for (const log of logs) {
    const list = byUser.get(log.user_id);
    if (list) list.push(log);
    else byUser.set(log.user_id, [log]);
  }
  const lateAfter = session.start_time.getTime() + LATE_AFTER_MINUTES * MINUTE;

  const rows: AttendanceRow[] = students.map((s) => {
    const own = byUser.get(s.id) ?? [];
    const first = own.reduce<Date | null>((min, l) => (!min || l.joined_at < min ? l.joined_at : min), null);
    const lastLeft = own.reduce<Date | null>((max, l) => (l.left_at && (!max || l.left_at > max) ? l.left_at : max), null);
    const status: AttendanceStatus = !first ? 'ABSENT' : first.getTime() > lateAfter ? 'LATE' : 'PRESENT';
    return {
      user_id: s.id,
      full_name: s.full_name,
      email: s.email,
      student_code: s.student_code ?? null,
      status,
      first_joined_at: first,
      last_left_at: lastLeft,
      join_count: own.length,
      attended_minutes: own.length ? attendedMinutes(own, session, now) : 0,
    };
  });

  const order: Record<AttendanceStatus, number> = { ABSENT: 0, LATE: 1, PRESENT: 2 };
  rows.sort((a, b) => order[a.status] - order[b.status] || a.full_name.localeCompare(b.full_name, 'vi'));

  return {
    total_students: rows.length,
    present: rows.filter((r) => r.status === 'PRESENT').length,
    late: rows.filter((r) => r.status === 'LATE').length,
    absent: rows.filter((r) => r.status === 'ABSENT').length,
    session_minutes: Math.max(0, Math.round((session.end_time.getTime() - session.start_time.getTime()) / MINUTE)),
    rows,
  };
}
