'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle2, Download, ExternalLink, UserCheck, Video, X } from 'lucide-react';
import { fetchApi } from '../lib/api';
import { safeHref } from '../lib/safe-href';
import { ATTENDANCE_LABEL, AttendanceSummary, attendanceCsv, attendanceRate, formatMinutes, jitsiEmbedUrl, jitsiRoom } from '../lib/class-attendance';
import { useEscapeClose } from './ui/Overlay';

interface SessionRef {
  id: string;
  title: string;
  meeting_url?: string | null;
}

type JoinState = { kind: 'joining' } | { kind: 'joined'; late: boolean; url: string } | { kind: 'error'; message: string };

/**
 * Sinh viên vào buổi học trực tuyến: ghi điểm danh trước, sau đó mở phòng học.
 * Phòng Jitsi được nhúng ngay trong trang nên biết lúc rời lớp (đóng modal, đóng tab); link khác (Zoom, Meet)
 * mở tab mới và chỉ ghi lúc vào, giờ ra tính theo giờ kết thúc buổi học.
 */
export function ClassMeetingModal({ session, onClose }: { session: SessionRef; onClose: () => void }) {
  const [state, setState] = useState<JoinState>({ kind: 'joining' });
  const joined = useRef(false);

  const leave = useCallback(() => {
    if (!joined.current) return;
    joined.current = false;
    // keepalive: request vẫn gửi được khi tab đang đóng.
    void fetchApi(`/calendar/events/${session.id}/attendance/leave`, { method: 'POST', keepalive: true }).catch(() => undefined);
  }, [session.id]);

  useEffect(() => {
    let cancelled = false;
    fetchApi(`/calendar/events/${session.id}/attendance/join`, { method: 'POST' })
      .then((res) => {
        if (cancelled) return;
        joined.current = Boolean(res.data?.recorded);
        setState({ kind: 'joined', late: Boolean(res.data?.late), url: res.data?.meeting_url || session.meeting_url || '' });
      })
      .catch((err: Error) => !cancelled && setState({ kind: 'error', message: err.message || 'Không vào được lớp học.' }));
    window.addEventListener('pagehide', leave);
    return () => {
      cancelled = true;
      window.removeEventListener('pagehide', leave);
      leave();
    };
  }, [session.id, session.meeting_url, leave]);

  const close = () => {
    leave();
    onClose();
  };
  useEscapeClose(true, close);

  const room = state.kind === 'joined' ? jitsiRoom(state.url) : null;

  return (
    <div className="fixed inset-0 z-[60] bg-black/80 backdrop-blur-md flex flex-col">
      <div className="h-12 bg-slate-900 px-4 flex items-center justify-between border-b border-slate-800 text-white">
        <div className="flex items-center gap-2 font-bold text-xs min-w-0">
          <Video className="w-4 h-4 text-emerald-400 shrink-0" />
          <span className="truncate">{session.title}</span>
          {state.kind === 'joined' && (
            <span className={`ml-2 px-2 py-0.5 rounded-full text-[11px] ${state.late ? 'bg-amber-500/20 text-amber-300' : 'bg-emerald-500/20 text-emerald-300'}`}>
              {state.late ? 'Đã điểm danh (muộn)' : 'Đã điểm danh'}
            </span>
          )}
        </div>
        <button onClick={close} aria-label="Rời lớp" className="p-1 text-slate-400 hover:text-white rounded-lg">
          <X className="w-5 h-5" />
        </button>
      </div>

      {state.kind === 'joining' && <div className="flex-1 flex items-center justify-center text-sm text-slate-300">Đang ghi nhận điểm danh…</div>}

      {state.kind === 'error' && (
        <div className="flex-1 flex items-center justify-center p-6">
          <div className="bg-white rounded-2xl p-6 max-w-sm text-center space-y-4">
            <p className="text-sm font-bold text-slate-800">{state.message}</p>
            <button onClick={onClose} className="px-4 py-2 text-xs font-bold bg-slate-900 text-white rounded-xl">
              Đóng
            </button>
          </div>
        </div>
      )}

      {state.kind === 'joined' && room && (
        <iframe src={jitsiEmbedUrl(room)} allow="camera; microphone; fullscreen; display-capture" className="flex-1 w-full h-full border-none" title="Phòng học trực tuyến" />
      )}

      {state.kind === 'joined' && !room && (
        <div className="flex-1 flex items-center justify-center p-6">
          <div className="bg-white rounded-2xl p-6 max-w-sm text-center space-y-4">
            <CheckCircle2 className="w-10 h-10 text-emerald-600 mx-auto" />
            <p className="text-sm font-bold text-slate-800">Đã ghi nhận bạn vào lớp.</p>
            <p className="text-xs text-slate-500">Phòng học dùng nền tảng bên ngoài nên được mở ở tab mới.</p>
            <a href={safeHref(state.url)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold bg-purple-600 hover:bg-purple-700 text-white rounded-xl">
              <ExternalLink className="w-3.5 h-3.5" />
              Mở phòng học
            </a>
          </div>
        </div>
      )}
    </div>
  );
}

const STATUS_STYLE = {
  PRESENT: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  LATE: 'bg-amber-50 text-amber-700 border-amber-200',
  ABSENT: 'bg-rose-50 text-rose-700 border-rose-200',
} as const;

const timeOf = (iso: string | null) => (iso ? new Date(iso).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }) : '—');

/** Giảng viên xem điểm danh một buổi học: tổng hợp, danh sách từng sinh viên, xuất CSV. */
export function AttendanceRollModal({ session, onClose }: { session: SessionRef; onClose: () => void }) {
  const [summary, setSummary] = useState<AttendanceSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEscapeClose(true, onClose);

  useEffect(() => {
    fetchApi(`/calendar/events/${session.id}/attendance`)
      .then((res) => setSummary(res.data))
      .catch((err: Error) => setError(err.message || 'Không tải được điểm danh.'));
  }, [session.id]);

  const exportCsv = () => {
    if (!summary) return;
    const blob = new Blob([attendanceCsv(summary.rows)], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `diem-danh-${session.title.replace(/[^\p{L}\p{N}]+/gu, '-').toLowerCase()}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <div className="fixed inset-0 z-[60] bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-3xl max-w-2xl w-full max-h-[85vh] flex flex-col shadow-2xl border border-slate-200">
        <div className="flex items-center justify-between p-5 border-b border-slate-100">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center border border-emerald-200 shrink-0">
              <UserCheck className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-slate-900">Điểm danh buổi học</h3>
              <p className="text-xs text-slate-500 truncate">{session.title}</p>
            </div>
          </div>
          <button onClick={onClose} aria-label="Đóng" className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg">
            <X className="w-5 h-5" />
          </button>
        </div>

        {error && <p className="p-5 text-sm text-rose-600">{error}</p>}
        {!summary && !error && <p className="p-5 text-sm text-slate-500">Đang tải…</p>}

        {summary && (
          <>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 p-5">
              {[
                ['Sĩ số', String(summary.total_students)],
                ['Có mặt', String(summary.present)],
                ['Đi muộn', String(summary.late)],
                ['Vắng', String(summary.absent)],
              ].map(([label, value]) => (
                <div key={label} className="rounded-2xl border border-slate-200 p-3">
                  <p className="text-[11px] text-slate-500">{label}</p>
                  <p className="text-lg font-bold text-slate-900 tabular-nums">{value}</p>
                </div>
              ))}
            </div>
            <p className="px-5 -mt-2 pb-3 text-xs text-slate-500">
              Tỷ lệ tham dự {attendanceRate(summary)}% · Thời lượng buổi học {formatMinutes(summary.session_minutes)}
            </p>
            <div className="overflow-auto px-5 flex-1">
              <table className="w-full text-xs">
                <thead className="text-slate-500 text-left sticky top-0 bg-white">
                  <tr>
                    <th className="py-2 font-semibold">Sinh viên</th>
                    <th className="py-2 font-semibold">Trạng thái</th>
                    <th className="py-2 font-semibold">Vào lúc</th>
                    <th className="py-2 font-semibold text-right">Có mặt</th>
                  </tr>
                </thead>
                <tbody>
                  {summary.rows.map((r) => (
                    <tr key={r.user_id} className="border-t border-slate-100">
                      <td className="py-2">
                        <p className="font-semibold text-slate-800">{r.full_name}</p>
                        <p className="text-slate-400">{r.student_code || r.email}</p>
                      </td>
                      <td className="py-2">
                        <span className={`px-2 py-0.5 rounded-full border font-bold ${STATUS_STYLE[r.status]}`}>{ATTENDANCE_LABEL[r.status]}</span>
                      </td>
                      <td className="py-2 tabular-nums">{timeOf(r.first_joined_at)}</td>
                      <td className="py-2 text-right tabular-nums">{r.status === 'ABSENT' ? '—' : formatMinutes(r.attended_minutes)}</td>
                    </tr>
                  ))}
                  {!summary.rows.length && (
                    <tr>
                      <td colSpan={4} className="py-6 text-center text-slate-500">
                        Khóa học chưa có sinh viên.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            <div className="flex justify-end gap-2 p-5 border-t border-slate-100">
              <button onClick={exportCsv} disabled={!summary.rows.length} className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold border border-slate-200 rounded-xl hover:bg-slate-50 disabled:opacity-50">
                <Download className="w-3.5 h-3.5" />
                Xuất CSV
              </button>
              <button onClick={onClose} className="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-xl">
                Đóng
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
