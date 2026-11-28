'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { safeHref } from '../lib/safe-href';
import { AlertCircle, CheckCircle2, ChevronRight, ExternalLink, Loader2, Save, ShieldAlert, UserRound, X, XCircle } from 'lucide-react';
import { fetchApi } from '../lib/api';
import { useSocket } from '../lib/socket-context';
import {
  displayedAttemptScore,
  groupAttemptsByStudent,
  type GradingAttemptSummary,
  type StudentAttemptGroup,
} from '../lib/quiz-attempt-groups';
import { formatAttemptResponse, formatCorrectResponse, partitionAttemptAnswers } from '../lib/quiz-attempt-review';
import { useModal } from '../lib/modal-context';
import { QUESTION_TYPE_OPTIONS } from '../lib/quiz-types';
import { formatAwayDuration, integrityEventLabel, summarizeIntegrityEvents, type IntegrityLogEvent } from '../lib/quiz-integrity';
import { useEscapeClose } from './ui/Overlay';

interface Props {
  quiz: { id: string; title: string };
  onClose: () => void;
}

interface GradingAnswer {
  id: string;
  auto_score: number | null;
  final_score: number | null;
  manual_score: number | null;
  is_correct: boolean | null;
  feedback: string | null;
  answer_payload: Record<string, unknown> | null;
  question: {
    type: string;
    points: number;
    content: string;
    options?: unknown;
    interaction_config?: unknown;
    answer_key?: unknown;
    correct_answer?: string | null;
    grading_config?: { rubric?: unknown } | null;
  };
}

interface GradingAttempt extends GradingAttemptSummary {
  answers: GradingAnswer[];
  tab_switch_count?: number;
  integrity_events?: IntegrityLogEvent[];
}

type AttemptGroup = StudentAttemptGroup<GradingAttempt>;

function statusLabel(status: string): string {
  if (status === 'COMPLETED') return 'Đã hoàn tất';
  if (status === 'PENDING_MANUAL') return 'Chờ chấm';
  if (status === 'AUTO_GRADING') return 'Đang chấm mã';
  if (status === 'FAILED') return 'Cần xử lý';
  return status;
}

function initials(name: string | null): string {
  const normalized = name?.trim();
  if (!normalized) return 'SV';
  return normalized
    .split(/\s+/)
    .slice(-2)
    .map((part) => part[0]?.toLocaleUpperCase('vi-VN'))
    .join('');
}

function questionTypeLabel(type: string): string {
  return QUESTION_TYPE_OPTIONS.find(([value]) => value === type)?.[1] || type;
}

function IntegrityLog({ attempt }: { attempt: GradingAttempt }) {
  const events = (attempt.integrity_events || []).filter((event) => event.type !== 'RETURN');
  const summary = summarizeIntegrityEvents(events);
  if (!events.length && !attempt.tab_switch_count) {
    return <p className="text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2">Giám sát: không ghi nhận rời trang hay sao chép trong lượt làm này.</p>;
  }
  return (
    <details className="rounded-xl border border-rose-200 bg-rose-50/60 p-3 text-sm" open={(attempt.tab_switch_count || 0) > 0}>
      <summary className="cursor-pointer font-bold text-rose-800 flex flex-wrap items-center gap-2">
        <ShieldAlert className="w-4 h-4" />
        Giám sát làm bài: rời trang {attempt.tab_switch_count || summary.leaves} lần
        {summary.totalAwayMs > 0 && <span className="font-semibold text-rose-700">· tổng {formatAwayDuration(summary.totalAwayMs)}</span>}
        {summary.copies > 0 && <span className="font-semibold text-rose-700">· {summary.copies} lần cố sao chép</span>}
        {summary.pastes > 0 && <span className="font-semibold text-rose-700">· {summary.pastes} lần dán</span>}
      </summary>
      <ol className="mt-3 space-y-1.5 text-xs text-slate-700">
        {events.map((event, index) => (
          <li key={`${event.at}-${index}`} className="flex flex-wrap gap-x-2">
            <span className="font-mono text-slate-500">{new Date(event.at).toLocaleTimeString('vi-VN')}</span>
            <span className="font-semibold">{integrityEventLabel(event.type)}</span>
            {event.duration_ms !== undefined && <span className="text-rose-700">— rời đi {formatAwayDuration(event.duration_ms)}</span>}
          </li>
        ))}
      </ol>
    </details>
  );
}

export default function QuizAttemptsGradingModal({ quiz, onClose }: Props) {
  // Esc để đóng (như mọi hộp thoại khác).
  useEscapeClose(true, onClose);
  const { showAlert } = useModal();
  const { socket } = useSocket();
  const [attempts, setAttempts] = useState<GradingAttempt[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedStudentId, setSelectedStudentId] = useState<string | null>(null);
  const [selectedAttemptId, setSelectedAttemptId] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, { score: string; feedback: string }>>({});
  const [saving, setSaving] = useState<string | null>(null);
  const [retrying, setRetrying] = useState(false);

  const load = useCallback(async (showLoading = true) => {
    if (showLoading) setLoading(true);
    try {
      const response = await fetchApi(`/quizzes/${quiz.id}/attempts/review`);
      const next = Array.isArray(response.data?.attempts) ? response.data.attempts as GradingAttempt[] : [];
      const nextGroups = groupAttemptsByStudent(next);

      setAttempts(next);
      setSelectedStudentId((current) => (
        current && nextGroups.some((group) => group.studentId === current)
          ? current
          : null
      ));
      setSelectedAttemptId((current) => (
        current && next.some((attempt) => attempt.id === current)
          ? current
          : null
      ));
    } catch (error: unknown) {
      showAlert(error instanceof Error ? error.message : 'Không thể tải bài làm.', 'error');
    } finally {
      if (showLoading) setLoading(false);
    }
  }, [quiz.id, showAlert]);

  useEffect(() => {
    void load();
  }, [load]);

  // Bài chấm xong được đẩy qua socket (`quiz:graded`); poll 15s khi còn bài đang chấm Code chỉ là dự phòng.
  useEffect(() => {
    if (!socket) return;
    const onGraded = (data: { quiz_id?: string }) => {
      if (data?.quiz_id === quiz.id) void load(false);
    };
    socket.on('quiz:graded', onGraded);
    return () => {
      socket.off('quiz:graded', onGraded);
    };
  }, [socket, quiz.id, load]);

  useEffect(() => {
    if (!attempts.some((attempt) => attempt.status === 'AUTO_GRADING')) return;
    const timer = window.setInterval(() => {
      if (!document.hidden) void load(false);
    }, 15000);
    return () => window.clearInterval(timer);
  }, [attempts, load]);

  const studentGroups = useMemo(() => groupAttemptsByStudent(attempts), [attempts]);
  const selectedGroup = useMemo(
    () => studentGroups.find((group) => group.studentId === selectedStudentId) || null,
    [studentGroups, selectedStudentId],
  );

  useEffect(() => {
    if (!selectedGroup) return;
    if (!selectedAttemptId || !selectedGroup.attempts.some((attempt) => attempt.id === selectedAttemptId)) {
      setSelectedAttemptId(selectedGroup.attempts[0]?.id || null);
    }
  }, [selectedAttemptId, selectedGroup]);

  const selected = useMemo(
    () => selectedGroup?.attempts.find((attempt) => attempt.id === selectedAttemptId) || null,
    [selectedAttemptId, selectedGroup],
  );
  const answerGroups = useMemo(
    () => partitionAttemptAnswers(selected?.answers || []),
    [selected],
  );

  const selectStudent = (group: AttemptGroup) => {
    setSelectedStudentId(group.studentId);
    setSelectedAttemptId(group.attempts[0]?.id || null);
  };

  const grade = async (answer: GradingAnswer) => {
    if (!selected) return;
    const draft = drafts[answer.id] || {
      score: answer.manual_score?.toString() || '',
      feedback: answer.feedback || '',
    };
    const score = Number(draft.score);
    if (!Number.isFinite(score) || score < 0 || score > answer.question.points) {
      showAlert(`Điểm phải từ 0 đến ${answer.question.points}.`, 'warning');
      return;
    }

    setSaving(answer.id);
    try {
      await fetchApi(`/quizzes/attempts/${selected.id}/answers/${answer.id}/grade`, {
        method: 'PATCH',
        body: JSON.stringify({ score, feedback: draft.feedback || null }),
      });
      showAlert('Đã lưu điểm và cập nhật tổng điểm bài làm.', 'success');
      await load(false);
    } catch (error: unknown) {
      showAlert(error instanceof Error ? error.message : 'Không thể lưu điểm.', 'error');
    } finally {
      setSaving(null);
    }
  };

  const retryCode = async () => {
    if (!selected || retrying) return;
    setRetrying(true);
    try {
      await fetchApi(`/quizzes/attempts/${selected.id}/code-grading/retry`, { method: 'POST' });
      showAlert('Đã đưa bài Code vào hàng đợi chấm lại.', 'success');
      await load(false);
    } catch (error: unknown) {
      showAlert(error instanceof Error ? error.message : 'Không thể chấm lại bài Code.', 'error');
    } finally {
      setRetrying(false);
    }
  };

  const responseView = (answer: GradingAnswer) => {
    const payload = answer.answer_payload || {};
    const fileUrl = typeof payload.fileUrl === 'string' ? payload.fileUrl : '';
    const fileName = typeof payload.fileName === 'string' ? payload.fileName : '';
    const code = typeof payload.code === 'string' ? payload.code : '';

    if (answer.question.type === 'FILE_UPLOAD') {
      return fileUrl ? (
        <a href={safeHref(fileUrl)} target="_blank" rel="noreferrer" className="inline-flex gap-1 text-indigo-600 font-bold">
          {fileName || 'Mở file bài làm'} <ExternalLink className="w-3.5 h-3.5" />
        </a>
      ) : <span className="text-slate-500">Không có file</span>;
    }
    if (answer.question.type === 'CODE') {
      return <pre className="p-3 bg-slate-950 text-emerald-300 rounded-xl overflow-x-auto text-xs">{code || '(trống)'}</pre>;
    }
    return (
      <div className="whitespace-pre-wrap p-3 bg-slate-50 border rounded-xl text-sm">
        {formatAttemptResponse(answer)}
      </div>
    );
  };

  const answerCard = (
    answer: GradingAnswer,
    questionNumber: number,
    category: 'manual' | 'retry' | 'reviewed',
  ) => {
    const needsGrading = category === 'manual';
    const needsRetry = category === 'retry';
    const draft = drafts[answer.id] || {
      score: answer.manual_score?.toString() || '',
      feedback: answer.feedback || '',
    };
    const rubric = Array.isArray(answer.question.grading_config?.rubric)
      ? answer.question.grading_config.rubric.filter((item): item is string => typeof item === 'string')
      : [];
    const correctResponse = formatCorrectResponse(answer.question);
    const canAdjustManualScore = ['ESSAY', 'FILE_UPLOAD'].includes(answer.question.type);

    return (
      <article
        key={answer.id}
        className={`border rounded-2xl p-4 space-y-3 ${needsGrading ? 'border-amber-200 bg-amber-50/20' : needsRetry ? 'border-rose-200 bg-rose-50/20' : 'border-slate-200'}`}
      >
        <div className="flex flex-wrap justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h6 className="font-bold text-sm">Câu {questionNumber}: {answer.question.content}</h6>
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-bold text-slate-600">
                {questionTypeLabel(answer.question.type)}
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-500">Tối đa {answer.question.points} điểm</p>
          </div>
          <div className="flex items-center gap-2">
            {needsRetry ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2.5 py-1 text-xs font-bold text-rose-700">
                <AlertCircle className="w-3.5 h-3.5" /> Chờ bộ chấm Code
              </span>
            ) : needsGrading ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-1 text-xs font-bold text-amber-700">
                <AlertCircle className="w-3.5 h-3.5" /> Cần chấm
              </span>
            ) : answer.is_correct === true ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-bold text-emerald-700">
                <CheckCircle2 className="w-3.5 h-3.5" /> Đúng
              </span>
            ) : answer.is_correct === false ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2.5 py-1 text-xs font-bold text-rose-700">
                <XCircle className="w-3.5 h-3.5" /> Sai
              </span>
            ) : (
              <span className="rounded-full bg-indigo-100 px-2.5 py-1 text-xs font-bold text-indigo-700">Đã chấm</span>
            )}
            <strong className="text-xs text-slate-700">{answer.final_score ?? '—'}/{answer.question.points} điểm</strong>
          </div>
        </div>

        {rubric.length > 0 && (
          <div className="rounded-xl border border-slate-200 bg-white p-3">
            <p className="mb-1 text-xs font-bold text-slate-500">Rubric</p>
            <ul className="list-disc pl-5 text-xs text-slate-600">
              {rubric.map((item) => <li key={item}>{item}</li>)}
            </ul>
          </div>
        )}

        <div className={`grid gap-3 ${correctResponse ? 'lg:grid-cols-2' : ''}`}>
          <div>
            <p className="mb-1 text-xs font-bold text-slate-500">Câu trả lời của sinh viên</p>
            {responseView(answer)}
          </div>
          {correctResponse && (
            <div>
              <p className="mb-1 text-xs font-bold text-emerald-700">Đáp án đúng</p>
              <div className="whitespace-pre-wrap rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">
                {correctResponse}
              </div>
            </div>
          )}
        </div>

        {!canAdjustManualScore && answer.feedback && (
          <div className="rounded-xl bg-slate-50 p-3 text-xs text-slate-600">
            <strong>Nhận xét:</strong> {answer.feedback}
          </div>
        )}

        {canAdjustManualScore && (
          <div className="grid sm:grid-cols-[120px_1fr_auto] gap-2">
            <input
              type="number"
              min="0"
              max={answer.question.points}
              step="0.1"
              value={draft.score}
              onChange={(event) => setDrafts((current) => ({
                ...current,
                [answer.id]: { ...draft, score: event.target.value },
              }))}
              placeholder="Điểm"
              aria-label={`Điểm câu ${questionNumber}`}
              className="p-2.5 border rounded-xl bg-white"
            />
            <input
              value={draft.feedback}
              onChange={(event) => setDrafts((current) => ({
                ...current,
                [answer.id]: { ...draft, feedback: event.target.value },
              }))}
              placeholder="Nhận xét cho học viên"
              aria-label={`Nhận xét câu ${questionNumber}`}
              className="p-2.5 border rounded-xl bg-white"
            />
            <button
              type="button"
              disabled={saving === answer.id}
              onClick={() => void grade(answer)}
              className="px-4 py-2 bg-indigo-600 text-white rounded-xl font-bold flex items-center justify-center gap-1 disabled:opacity-60"
            >
              {saving === answer.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              {needsGrading ? 'Lưu điểm' : 'Cập nhật điểm'}
            </button>
          </div>
        )}
      </article>
    );
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-2 sm:p-4">
      <div className="bg-white w-full max-w-7xl max-h-[94vh] rounded-2xl sm:rounded-3xl shadow-2xl overflow-hidden flex flex-col">
        <header className="p-4 sm:p-5 border-b flex items-center justify-between gap-4">
          <div>
            <h2 className="font-bold text-lg">Chấm bài: {quiz.title}</h2>
          </div>
          <button onClick={onClose} className="p-2 rounded-lg hover:bg-slate-100" aria-label="Đóng cửa sổ chấm bài">
            <X className="w-5 h-5" />
          </button>
        </header>

        {loading ? (
          <div className="py-24"><Loader2 className="w-7 h-7 animate-spin mx-auto" /></div>
        ) : attempts.length === 0 ? (
          <div className="py-24 text-center text-slate-500">Chưa có bài làm cần xem.</div>
        ) : (
          <div className="flex-1 min-h-0 grid md:grid-cols-[300px_minmax(0,1fr)]">
            <aside className="border-b md:border-b-0 md:border-r overflow-y-auto p-3 max-h-56 md:max-h-none" aria-label="Danh sách sinh viên">
              <div className="flex items-center justify-between px-1 pb-3">
                <div>
                  <p className="text-xs font-bold tracking-wide text-slate-500">Sinh viên</p>
                  <p className="text-xs text-slate-500">{studentGroups.length} sinh viên · {attempts.length} lượt làm</p>
                </div>
              </div>
              <div className="space-y-2">
                {studentGroups.map((group) => {
                  const isSelected = selectedStudentId === group.studentId;
                  const latestScore = displayedAttemptScore(group.latestAttempt);
                  return (
                    <button
                      key={group.studentId}
                      type="button"
                      onClick={() => selectStudent(group)}
                      aria-pressed={isSelected}
                      className={`w-full text-left p-3 rounded-2xl border transition-colors ${
                        isSelected
                          ? 'border-indigo-500 bg-indigo-50 shadow-sm'
                          : 'border-slate-200 hover:border-indigo-200 hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <div className={`w-10 h-10 rounded-full grid place-items-center shrink-0 text-xs font-bold ${
                          isSelected ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-600'
                        }`}>
                          {group.user.avatar_url ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={group.user.avatar_url} alt="" className="w-full h-full rounded-full object-cover" />
                          ) : initials(group.user.full_name)}
                        </div>
                        <div className="min-w-0 flex-1">
                          <strong className="block text-sm truncate">{group.user.full_name || 'Sinh viên'}</strong>
                          <span className="block text-xs text-slate-500 truncate">
                            {group.user.student_code || group.user.email}
                          </span>
                        </div>
                        <ChevronRight className={`w-4 h-4 shrink-0 ${isSelected ? 'text-indigo-600' : 'text-slate-300'}`} />
                      </div>
                      <div className="mt-3 flex items-center justify-between gap-2 text-xs">
                        <span className="font-bold text-slate-600">{group.attempts.length} lần làm</span>
                        {group.failedCount > 0 ? (
                          <span className="rounded-full bg-rose-100 px-2 py-1 font-bold text-rose-700">
                            {group.failedCount} cần thử lại
                          </span>
                        ) : group.pendingCount > 0 ? (
                          <span className="rounded-full bg-amber-100 px-2 py-1 font-bold text-amber-700">
                            {group.pendingCount} cần chấm
                          </span>
                        ) : (
                          <span className="rounded-full bg-emerald-100 px-2 py-1 font-bold text-emerald-700">Đã chấm xong</span>
                        )}
                      </div>
                      {(group.latestAttempt.tab_switch_count || 0) > 0 && (
                        <p className="mt-2 inline-flex items-center gap-1 rounded-full bg-rose-50 border border-rose-200 px-2 py-0.5 text-xs font-bold text-rose-700">
                          <ShieldAlert className="w-3 h-3" /> Lượt gần nhất rời trang {group.latestAttempt.tab_switch_count} lần
                        </p>
                      )}
                      {latestScore !== null && (
                        <p className="mt-2 text-xs text-slate-500">{group.latestAttempt.status === 'COMPLETED' ? 'Điểm lượt gần nhất' : 'Điểm tạm tính'}: <strong>{latestScore}/10</strong></p>
                      )}
                    </button>
                  );
                })}
              </div>
            </aside>

            <main className="overflow-y-auto p-4 sm:p-5 space-y-5">
              {!selectedGroup ? (
                <div className="h-full min-h-72 grid place-items-center text-center">
                  <div className="max-w-sm">
                    <div className="mx-auto mb-3 w-12 h-12 rounded-full bg-indigo-50 text-indigo-600 grid place-items-center">
                      <UserRound className="w-6 h-6" />
                    </div>
                    <h3 className="font-bold text-slate-800">Chọn một sinh viên</h3>
                    <p className="mt-1 text-sm text-slate-500">
                      Chọn một sinh viên bên trái.
                    </p>
                  </div>
                </div>
              ) : (
                <>
                  <section className="space-y-3">
                    <div className="flex items-center gap-3">
                      <div className="w-11 h-11 rounded-full bg-indigo-100 text-indigo-700 grid place-items-center shrink-0">
                        <UserRound className="w-5 h-5" />
                      </div>
                      <div>
                        <h3 className="font-bold">{selectedGroup.user.full_name || 'Sinh viên'}</h3>
                        <p className="text-xs text-slate-500">
                          {selectedGroup.user.student_code || selectedGroup.user.email} · {selectedGroup.attempts.length} lần làm
                        </p>
                      </div>
                    </div>

                    <div>
                      <p className="mb-2 text-xs font-bold tracking-wide text-slate-500">Các lần làm</p>
                      <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-2">
                        {selectedGroup.attempts.map((attempt, index) => {
                          const score = displayedAttemptScore(attempt);
                          const isSelected = attempt.id === selectedAttemptId;
                          const attemptNumber = selectedGroup.attempts.length - index;
                          return (
                            <button
                              key={attempt.id}
                              type="button"
                              onClick={() => setSelectedAttemptId(attempt.id)}
                              aria-pressed={isSelected}
                              className={`rounded-xl border p-3 text-left transition-colors ${
                                isSelected
                                  ? 'border-indigo-500 bg-indigo-50 ring-1 ring-indigo-200'
                                  : 'border-slate-200 hover:border-indigo-200'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <strong className="text-sm">Lần {attemptNumber}</strong>
                                <span className={`text-xs font-bold ${
                                  attempt.status === 'COMPLETED' ? 'text-emerald-600' : 'text-amber-600'
                                }`}>
                                  {statusLabel(attempt.status)}
                                </span>
                              </div>
                              <p className="mt-1 text-xs text-slate-500">
                                {attempt.submitted_at ? new Date(attempt.submitted_at).toLocaleString('vi-VN') : 'Chưa có thời gian nộp'}
                              </p>
                              <p className="mt-2 text-xs font-bold text-slate-700">Điểm: {score ?? '—'}/10</p>
                              {(attempt.tab_switch_count || 0) > 0 && (
                                <p className="mt-1 text-xs font-bold text-rose-600">Rời trang {attempt.tab_switch_count} lần</p>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </section>

                  {selected && (
                    <section className="space-y-4 border-t pt-5">
                      <div className="flex flex-wrap justify-between items-center gap-2">
                        <div>
                          <h4 className="font-bold">Chi tiết lần làm đã chọn</h4>
                          <p className="text-xs text-slate-500">
                            Nộp lúc {selected.submitted_at ? new Date(selected.submitted_at).toLocaleString('vi-VN') : '—'}
                          </p>
                        </div>
                        {selected.status === 'COMPLETED' && (
                          <span className="text-emerald-600 font-bold text-xs flex gap-1">
                            <CheckCircle2 className="w-4 h-4" /> Đã hoàn tất
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap gap-2">
                        <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-bold text-slate-700">
                          Tất cả: {selected.answers.length} câu
                        </span>
                        <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-700">
                          Cần chấm: {answerGroups.needsGrading.length}
                        </span>
                        {answerGroups.needsRetry.length > 0 && <span className="rounded-full bg-rose-100 px-3 py-1 text-xs font-bold text-rose-700">
                          Chờ bộ chấm Code: {answerGroups.needsRetry.length}
                        </span>}
                        <span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-700">
                          Đã chấm / tự động: {answerGroups.reviewed.length}
                        </span>
                      </div>

                      <IntegrityLog attempt={selected} />

                      {selected.status === 'FAILED' && <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900">
                        <strong>Chấm code tự động chưa hoàn tất.</strong>
                        <p className="mt-1">Bài làm đã lưu, sinh viên không cần nộp lại.</p>
                        <button type="button" onClick={() => { void retryCode(); }} disabled={retrying} className="mt-3 rounded-lg bg-rose-700 px-3 py-2 font-bold text-white disabled:opacity-50">{retrying ? 'Đang gửi...' : 'Chấm lại Code'}</button>
                      </div>}
                      {selected.status === 'AUTO_GRADING' && <div className="rounded-xl border border-indigo-200 bg-indigo-50 p-4 text-sm text-indigo-900" role="status">Worker đang chấm bài Code. Danh sách tự cập nhật khi có kết quả.</div>}

                      {selected.answers.length === 0 ? (
                        <p className="p-6 text-center bg-slate-50 rounded-2xl text-slate-500">
                          Lần làm này chưa có câu trả lời nào.
                        </p>
                      ) : (
                        <div className="space-y-6">
                          {answerGroups.needsGrading.length > 0 && (
                            <section className="space-y-3" aria-labelledby="needs-grading-heading">
                              <div className="flex items-center gap-2 border-b border-amber-200 pb-2">
                                <AlertCircle className="w-4 h-4 text-amber-600" />
                                <h5 id="needs-grading-heading" className="font-bold text-sm text-amber-800">
                                  Cần chấm thủ công ({answerGroups.needsGrading.length})
                                </h5>
                              </div>
                              {answerGroups.needsGrading.map(({ answer, questionNumber }) => (
                                answerCard(answer, questionNumber, 'manual')
                              ))}
                            </section>
                          )}

                          {answerGroups.needsRetry.length > 0 && <section className="space-y-3" aria-labelledby="needs-retry-heading">
                            <div className="flex items-center gap-2 border-b border-rose-200 pb-2"><AlertCircle className="w-4 h-4 text-rose-600" /><h5 id="needs-retry-heading" className="font-bold text-sm text-rose-800">Chờ bộ chấm Code ({answerGroups.needsRetry.length})</h5></div>
                            {answerGroups.needsRetry.map(({ answer, questionNumber }) => answerCard(answer, questionNumber, 'retry'))}
                          </section>}

                          <section className="space-y-3" aria-labelledby="reviewed-answers-heading">
                            <div className="flex items-center gap-2 border-b border-emerald-200 pb-2">
                              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                              <h5 id="reviewed-answers-heading" className="font-bold text-sm text-emerald-800">
                                Đã chấm hoặc không cần chấm ({answerGroups.reviewed.length})
                              </h5>
                            </div>
                            {answerGroups.reviewed.length === 0 ? (
                              <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-500">
                                Chưa có câu nào được chấm tự động hoặc hoàn tất chấm điểm.
                              </p>
                            ) : answerGroups.reviewed.map(({ answer, questionNumber }) => (
                              answerCard(answer, questionNumber, 'reviewed')
                            ))}
                          </section>
                        </div>
                      )}
                    </section>
                  )}
                </>
              )}
            </main>
          </div>
        )}
      </div>
    </div>
  );
}
