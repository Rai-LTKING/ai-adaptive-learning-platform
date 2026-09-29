'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, ShieldAlert, ShieldCheck } from 'lucide-react';
import { fetchApi } from '../lib/api';
import {
  formatAwayDuration,
  integrityStatusLabel,
  isEditableTarget,
  LEAVE_GRACE_MS,
  remainingLeavesBeforeSubmit,
} from '../lib/quiz-integrity';

type IntegrityEventType = 'LEAVE_TAB' | 'LEAVE_WINDOW' | 'RETURN' | 'COPY' | 'PASTE' | 'CONTEXT_MENU';

export interface IntegrityWarning {
  count: number;
  max: number;
  awayMs: number;
  autoSubmitted: boolean;
}

interface UseQuizIntegrityOptions {
  attemptId: string | null;
  /** Chỉ giám sát khi sinh viên đang làm bài (đã bắt đầu, chưa nộp). */
  active: boolean;
  maxTabSwitches: number;
  initialCount: number;
  getAnswers: () => Record<string, unknown>;
  onAutoSubmitted: (submission: any) => void;
}

const LOG_THROTTLE_MS = 5000;

/**
 * Theo dõi sinh viên rời trang làm bài (chuyển tab / cửa sổ), chặn sao chép nội dung đề
 * và báo về server. Server đếm vi phạm và tự nộp bài khi vượt giới hạn của quiz.
 */
export function useQuizIntegrity({ attemptId, active, maxTabSwitches, initialCount, getAnswers, onAutoSubmitted }: UseQuizIntegrityOptions) {
  const [count, setCount] = useState(initialCount);
  const [warning, setWarning] = useState<IntegrityWarning | null>(null);

  const awaySince = useRef<number | null>(null);
  const leaveTimer = useRef<number | null>(null);
  const leaveReported = useRef(false);
  const leaveResult = useRef<Promise<{ count: number; autoSubmitted: boolean } | null> | null>(null);
  const filePickerOpen = useRef(false);
  const lastLogged = useRef<Record<string, number>>({});
  const latest = useRef({ getAnswers, onAutoSubmitted, count, maxTabSwitches });
  latest.current = { getAnswers, onAutoSubmitted, count, maxTabSwitches };

  useEffect(() => {
    setCount(initialCount);
  }, [attemptId, initialCount]);

  const send = useCallback(async (type: IntegrityEventType, extra: Record<string, unknown> = {}) => {
    if (!attemptId) return null;
    try {
      const res = await fetchApi(`/quizzes/attempts/${attemptId}/integrity-events`, {
        method: 'POST',
        body: JSON.stringify({ type, ...extra }),
        keepalive: true,
      });
      const data = res.data || {};
      if (typeof data.tab_switch_count === 'number') setCount(data.tab_switch_count);
      if (data.auto_submitted && data.submission) {
        // Có thể xảy ra khi sinh viên còn ở tab khác: hiện thông báo ngay để thấy khi quay lại.
        setWarning({ count: data.tab_switch_count, max: latest.current.maxTabSwitches, awayMs: 0, autoSubmitted: true });
        latest.current.onAutoSubmitted(data.submission);
      }
      return { count: Number(data.tab_switch_count ?? latest.current.count), autoSubmitted: Boolean(data.auto_submitted) };
    } catch {
      return null;
    }
  }, [attemptId]);

  const logOnce = useCallback((type: IntegrityEventType) => {
    const now = Date.now();
    if (now - (lastLogged.current[type] || 0) < LOG_THROTTLE_MS) return;
    lastLogged.current[type] = now;
    void send(type);
  }, [send]);

  useEffect(() => {
    if (!active || !attemptId) return;

    const handleLeave = (source: 'blur' | 'hidden') => {
      if (awaySince.current !== null) return;
      // Bấm vào video/iframe trong đề hoặc mở hộp chọn file bài làm: vẫn đang ở trang làm bài.
      if (source === 'blur' && (filePickerOpen.current || document.activeElement?.tagName === 'IFRAME')) return;
      awaySince.current = Date.now();
      leaveReported.current = false;
      leaveTimer.current = window.setTimeout(() => {
        leaveReported.current = true;
        const answers = Object.entries(latest.current.getAnswers()).map(([questionId, answer]) => ({ questionId, answer }));
        leaveResult.current = send(document.hidden ? 'LEAVE_TAB' : 'LEAVE_WINDOW', { answers });
      }, LEAVE_GRACE_MS);
    };

    const handleReturn = () => {
      if (document.hidden || !document.hasFocus()) return;
      filePickerOpen.current = false;
      if (awaySince.current === null) return;
      const awayMs = Date.now() - awaySince.current;
      awaySince.current = null;
      if (leaveTimer.current !== null) window.clearTimeout(leaveTimer.current);
      if (!leaveReported.current) return;
      void send('RETURN', { duration_ms: Math.round(awayMs) });
      const reported = leaveResult.current;
      void (reported ?? Promise.resolve(null)).then((outcome) => {
        setWarning({
          count: outcome?.count ?? latest.current.count + 1,
          max: maxTabSwitches,
          awayMs,
          autoSubmitted: Boolean(outcome?.autoSubmitted),
        });
      });
    };

    const onVisibility = () => (document.hidden ? handleLeave('hidden') : handleReturn());
    const onBlur = () => handleLeave('blur');
    const onClick = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      const picksFile = target?.closest?.('input[type="file"]') || target?.closest?.('label')?.querySelector('input[type="file"]');
      if (picksFile) filePickerOpen.current = true;
    };
    const onCopy = (event: ClipboardEvent) => {
      if (isEditableTarget(event.target as HTMLElement | null)) return;
      event.preventDefault();
      logOnce('COPY');
    };
    const onContextMenu = (event: MouseEvent) => {
      if (isEditableTarget(event.target as HTMLElement | null)) return;
      event.preventDefault();
      logOnce('CONTEXT_MENU');
    };
    const onPaste = () => logOnce('PASTE');

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('blur', onBlur);
    window.addEventListener('focus', handleReturn);
    document.addEventListener('click', onClick, true);
    document.addEventListener('copy', onCopy);
    document.addEventListener('cut', onCopy);
    document.addEventListener('contextmenu', onContextMenu);
    document.addEventListener('paste', onPaste);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('focus', handleReturn);
      document.removeEventListener('click', onClick, true);
      document.removeEventListener('copy', onCopy);
      document.removeEventListener('cut', onCopy);
      document.removeEventListener('contextmenu', onContextMenu);
      document.removeEventListener('paste', onPaste);
      if (leaveTimer.current !== null) window.clearTimeout(leaveTimer.current);
      awaySince.current = null;
    };
  }, [active, attemptId, maxTabSwitches, send, logOnce]);

  return { count, warning, dismissWarning: () => setWarning(null) };
}

export function QuizIntegrityBadge({ count, max }: { count: number; max: number }) {
  const danger = count > 0;
  return (
    <span
      className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border inline-flex items-center gap-1 ${danger ? 'bg-rose-50 text-rose-700 border-rose-200' : 'bg-slate-50 text-slate-600 border-slate-200'}`}
      title="Mỗi lần chuyển sang tab hoặc cửa sổ khác đều bị ghi nhận"
    >
      {danger ? <ShieldAlert className="w-3 h-3" /> : <ShieldCheck className="w-3 h-3" />}
      Giám sát · {integrityStatusLabel(count, max)}
    </span>
  );
}

export function QuizIntegrityWarningDialog({ warning, onDismiss }: { warning: IntegrityWarning; onDismiss: () => void }) {
  const remaining = remainingLeavesBeforeSubmit(warning.count, warning.max);
  return (
    <div className="fixed inset-0 z-[70] bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-4" role="alertdialog" aria-modal="true" aria-labelledby="integrity-warning-title">
      <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-rose-200 text-center space-y-4 animate-in fade-in zoom-in duration-150">
        <div className="w-14 h-14 mx-auto rounded-2xl bg-rose-50 text-rose-600 border border-rose-200 flex items-center justify-center">
          <AlertTriangle className="w-7 h-7" />
        </div>
        <div className="space-y-2">
          <h3 id="integrity-warning-title" className="text-lg font-black text-slate-900">
            {warning.autoSubmitted ? 'Bài làm đã được tự động nộp' : 'Cảnh báo: bạn vừa rời khỏi trang làm bài'}
          </h3>
          <p className="text-sm text-slate-600 leading-relaxed">
            {warning.autoSubmitted
              ? `Bạn đã rời trang ${warning.count} lần, vượt giới hạn ${warning.max} lần của bài kiểm tra này.`
              : `Bạn đã rời trang ${warning.count} lần${warning.max > 0 ? ` (tối đa ${warning.max})` : ''}. Lần này kéo dài ${formatAwayDuration(warning.awayMs)}.`}
          </p>
          <p className="text-xs text-slate-500">Hành vi này đã được ghi lại và giảng viên có thể xem trong kết quả bài làm.</p>
          {remaining !== null && !warning.autoSubmitted && (
            <p className="text-xs font-bold text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">
              {remaining === 0
                ? 'Rời trang thêm 1 lần nữa, bài sẽ tự động được nộp.'
                : `Còn ${remaining} lần rời trang trước khi bài bị tự động nộp.`}
            </p>
          )}
        </div>
        <button
          type="button"
          autoFocus
          onClick={onDismiss}
          className="w-full py-2.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl font-bold text-sm transition-colors"
        >
          {warning.autoSubmitted ? 'Xem kết quả' : 'Tôi đã hiểu, tiếp tục làm bài'}
        </button>
      </div>
    </div>
  );
}
