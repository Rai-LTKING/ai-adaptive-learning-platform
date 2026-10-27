'use client';

import React, { useState, useEffect } from 'react';
import { safeHref } from '../lib/safe-href';
import { ChevronLeft, ChevronRight, Download, ExternalLink, FileText, Minus, Plus, Save, Search, Users } from 'lucide-react';
import { ASSIGNMENT_STATUS_META } from '@khoaluanlms/ui-semantics';
import { Button, EmptyState, IconButton, Modal, SkeletonList, StackedProgress, StatusBadge } from './ui';
import { useAuth } from '../lib/auth-context';
import { useModal } from '../lib/modal-context';
import { downloadAttachmentApi, fetchApi } from '../lib/api';
import { submissionTimeline } from '../lib/course-structure';
import SubmissionTimelineInfo from './course/SubmissionTimelineInfo';

interface StudentSubmission {
  student: {
    id: string;
    student_code: string | null;
    full_name: string;
    email: string;
    avatar_url: string | null;
  };
  has_submitted: boolean;
  submission: {
    id: string;
    content: string | null;
    file_url: string | null;
    submitted_at: string;
    first_submitted_at?: string | null;
    last_edited_at?: string | null;
    edit_count?: number | null;
    graded_at?: string | null;
    score: number | null;
    feedback: string | null;
    status: string;
  } | null;
}

type GradeFilter = 'graded' | 'pending' | 'missing';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  assignment: any;
  onGraded?: () => void;
}

export default function AssignmentSubmissionsModal({
  isOpen,
  onClose,
  assignment,
  onGraded
}: Props) {
  const { token } = useAuth();
  const { showAlert } = useModal();
  const [submissions, setSubmissions] = useState<StudentSubmission[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<GradeFilter | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  // Grading states per student: studentId -> { score, feedback, saving }
  const [gradingState, setGradingState] = useState<Record<string, { score: string; feedback: string; saving: boolean }>>({});

  const fetchSubmissions = async () => {
    if (!token || !assignment?.id) return;
    setLoading(true);
    try {
      const data = await fetchApi(`/assignments/${assignment.id}/submissions`);
      if (data.success && data.data) {
        setSubmissions(data.data.submissions || []);
        
        // Populate initial grade inputs
        const initialStates: Record<string, { score: string; feedback: string; saving: boolean }> = {};
        for (const sub of data.data.submissions || []) {
          initialStates[sub.student.id] = {
            score: sub.submission?.score !== null && sub.submission?.score !== undefined ? String(sub.submission.score) : '',
            feedback: sub.submission?.feedback || '',
            saving: false
          };
        }
        setGradingState(initialStates);
      }
    } catch (err) {
      console.error('Error fetching submissions', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen && assignment?.id) {
      fetchSubmissions();
    }
  }, [isOpen, assignment?.id]);

  if (!assignment) return null;

  const handleScoreChange = (studentId: string, val: string) => {
    setGradingState(prev => {
      const existing = prev[studentId] || { score: '', feedback: '', saving: false };
      return {
        ...prev,
        [studentId]: {
          ...existing,
          score: val
        }
      };
    });
  };

  const handleFeedbackChange = (studentId: string, val: string) => {
    setGradingState(prev => {
      const existing = prev[studentId] || { score: '', feedback: '', saving: false };
      return {
        ...prev,
        [studentId]: {
          ...existing,
          feedback: val
        }
      };
    });
  };

  const handleSaveGrade = async (studentId: string): Promise<boolean> => {
    if (!token) return false;
    const current = gradingState[studentId] || { score: '', feedback: '', saving: false };
    const rawScore = String(current.score ?? '').trim().replace(',', '.');
    if (rawScore === '') {
      showAlert('Nhập điểm trước khi lưu.', 'warning');
      return false;
    }

    const numScore = parseFloat(rawScore);
    if (isNaN(numScore) || numScore < 0 || numScore > assignment.max_score) {
      showAlert(`Điểm từ 0 đến ${assignment.max_score}.`, 'warning');
      return false;
    }

    setGradingState(prev => ({
      ...prev,
      [studentId]: { ...(prev[studentId] || { score: rawScore, feedback: '', saving: false }), saving: true }
    }));

    try {
      const data = await fetchApi(`/assignments/${assignment.id}/grade`, {
        method: 'POST',
        body: JSON.stringify({
          student_id: studentId,
          score: numScore,
          feedback: (current.feedback || '').trim() || undefined
        })
      });

      if (data.success) {
        showAlert('Đã lưu điểm', 'success');
        
        // Update local submission score
        setSubmissions(prev =>
          prev.map(s => {
            if (s.student.id === studentId) {
              return {
                ...s,
                submission: s.submission
                  ? { ...s.submission, score: numScore, feedback: current.feedback, status: 'GRADED', graded_at: new Date().toISOString() }
                  : {
                      id: 'new',
                      content: null,
                      file_url: null,
                      submitted_at: new Date().toISOString(),
                      score: numScore,
                      feedback: current.feedback,
                      status: 'GRADED'
                    }
              };
            }
            return s;
          })
        );

        if (onGraded) onGraded();
        return true;
      }
      showAlert(data.message || 'Không lưu được điểm.', 'error');
      return false;
    } catch (err: any) {
      showAlert(err.message || 'Không lưu được điểm.', 'error');
      return false;
    } finally {
      setGradingState(prev => ({
        ...prev,
        [studentId]: { ...prev[studentId], saving: false }
      }));
    }
  };

  const isGradedItem = (item: StudentSubmission) => item.submission?.score !== null && item.submission?.score !== undefined;
  const statusOf = (item: StudentSubmission): GradeFilter => (isGradedItem(item) ? 'graded' : item.has_submitted ? 'pending' : 'missing');
  const counts = { graded: 0, pending: 0, missing: 0 };
  submissions.forEach((item) => (counts[statusOf(item)] += 1));

  const needle = search.trim().toLowerCase();
  const filteredList = submissions.filter((item) => {
    const matchQuery = !needle || item.student.full_name.toLowerCase().includes(needle) || (item.student.student_code ?? '').toLowerCase().includes(needle);
    return matchQuery && (!filter || statusOf(item) === filter);
  });
  const selected = filteredList.find((item) => item.student.id === selectedId) ?? filteredList[0] ?? null;
  const selectedIndex = selected ? filteredList.indexOf(selected) : -1;
  const goTo = (offset: number) => {
    const next = filteredList[selectedIndex + offset];
    if (next) setSelectedId(next.student.id);
  };
  const saveAndNext = async () => {
    if (!selected) return;
    if (!(await handleSaveGrade(selected.student.id))) return;
    const after = filteredList.slice(selectedIndex + 1).find((item) => statusOf(item) === 'pending' && item.student.id !== selected.student.id);
    if (after) setSelectedId(after.student.id);
  };
  const step = (delta: number) => {
    if (!selected) return;
    const current = parseFloat(String(gradingState[selected.student.id]?.score ?? '').replace(',', '.'));
    const base = Number.isFinite(current) ? current : 0;
    const next = Math.min(assignment.max_score, Math.max(0, Math.round((base + delta) * 10) / 10));
    handleScoreChange(selected.student.id, String(next));
  };

  const sub = selected?.submission ?? null;
  const fileName = (() => {
    if (!sub?.file_url) return '';
    try {
      return decodeURIComponent(new URL(sub.file_url).pathname.split('/').pop() || '') || 'Tệp đính kèm';
    } catch {
      return 'Tệp đính kèm';
    }
  })();
  const state = selected ? gradingState[selected.student.id] || { score: '', feedback: '', saving: false } : null;

  return (
    <Modal
      open={isOpen}
      onClose={onClose}
      size="xl"
      title={assignment.title}
      description={`Thang ${assignment.max_score} · hạn ${new Date(assignment.due_date).toLocaleString('vi-VN', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}`}
    >
      {loading ? (
        <SkeletonList count={4} />
      ) : submissions.length === 0 ? (
        <EmptyState icon={Users} title="Chưa có sinh viên" />
      ) : (
        <div className="space-y-4">
          <StackedProgress
            selected={filter}
            onSelect={setFilter}
            segments={[
              { key: 'graded', label: 'Đã chấm', value: counts.graded, tone: 'success' },
              { key: 'pending', label: 'Chờ chấm', value: counts.pending, tone: 'warning' },
              { key: 'missing', label: 'Chưa nộp', value: counts.missing, tone: 'neutral' },
            ]}
          />
          <div className="grid gap-4 md:grid-cols-[260px_minmax(0,1fr)]">
            <div className="space-y-2">
              <label className="relative block">
                <span className="sr-only">Tìm sinh viên</span>
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden />
                <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Tìm tên, MSSV" className="h-9 w-full rounded-control border border-slate-200 pl-9 pr-3 text-sm focus:border-brand-400 focus:outline-none focus:ring-2 focus:ring-brand-500/20" />
              </label>
              <ul className="max-h-[50vh] divide-y divide-slate-100 overflow-y-auto rounded-chip border border-slate-200">
                {filteredList.map((item) => {
                  const status = statusOf(item);
                  const active = item.student.id === selected?.student.id;
                  return (
                    <li key={item.student.id}>
                      <button type="button" onClick={() => setSelectedId(item.student.id)} aria-current={active ? 'true' : undefined} className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-left ${active ? 'bg-brand-50' : 'hover:bg-slate-50'}`}>
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-semibold text-slate-900">{item.student.full_name}</span>
                          <span className="block font-mono text-xs text-slate-500">{item.student.student_code || '—'}</span>
                        </span>
                        {status === 'graded' ? (
                          <span className="shrink-0 text-xs font-bold text-emerald-700">{item.submission?.score}</span>
                        ) : status === 'pending' ? (
                          <span className="h-2 w-2 shrink-0 rounded-full bg-amber-500" aria-label="Chờ chấm" />
                        ) : null}
                      </button>
                    </li>
                  );
                })}
                {filteredList.length === 0 ? <li className="px-3 py-6 text-center text-xs text-slate-500">Không có sinh viên phù hợp.</li> : null}
              </ul>
            </div>

            {selected && state ? (
              <section aria-label={`Bài của ${selected.student.full_name}`} className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="truncate text-base font-bold text-slate-900">{selected.student.full_name}</h3>
                    <div className="mt-1 flex flex-wrap gap-1.5">
                      {selected.has_submitted && sub ? <SubmissionTimelineInfo submission={sub} dueDate={assignment.due_date} showGradingWarning /> : <StatusBadge meta={ASSIGNMENT_STATUS_META.missed} label="Chưa nộp" />}
                    </div>
                  </div>
                  <div className="flex shrink-0 gap-1">
                    <IconButton icon={ChevronLeft} label="Bài trước" size="sm" disabled={selectedIndex <= 0} onClick={() => goTo(-1)} />
                    <IconButton icon={ChevronRight} label="Bài sau" size="sm" disabled={selectedIndex >= filteredList.length - 1} onClick={() => goTo(1)} />
                  </div>
                </div>

                {selected.has_submitted && sub ? (
                  <div className="space-y-2 rounded-chip border border-slate-200 bg-slate-50 p-3 text-sm">
                    {sub.file_url ? (
                      <div className="flex flex-wrap items-center gap-2">
                        <a href={safeHref(sub.file_url)} target="_blank" rel="noopener noreferrer" className="inline-flex max-w-[260px] items-center gap-1 truncate font-semibold text-brand-700 hover:underline" title={fileName}>
                          <FileText className="h-4 w-4 shrink-0" aria-hidden />
                          <span className="truncate">{fileName}</span>
                          <ExternalLink className="h-3 w-3 shrink-0" aria-hidden />
                        </a>
                        <Button variant="ghost" size="sm" icon={Download} onClick={() => downloadAttachmentApi(sub.file_url!, fileName).catch((error) => showAlert(error instanceof Error ? error.message : 'Không tải được tệp.', 'error'))}>
                          Tải về
                        </Button>
                      </div>
                    ) : null}
                    {sub.content ? <p className="whitespace-pre-line leading-relaxed text-slate-700">{sub.content}</p> : null}
                  </div>
                ) : null}

                <div className="flex flex-wrap items-end gap-3">
                  <div>
                    <span className="mb-1.5 block text-xs font-semibold text-slate-700">Điểm / {assignment.max_score}</span>
                    <div className="flex items-center gap-1">
                      <IconButton icon={Minus} label="Giảm 0,5" size="sm" onClick={() => step(-0.5)} />
                      <input
                        type="number"
                        step="0.1"
                        min="0"
                        max={assignment.max_score}
                        aria-label="Điểm"
                        value={state.score}
                        onChange={(e) => handleScoreChange(selected.student.id, e.target.value)}
                        className="h-10 w-20 rounded-control border border-slate-200 text-center text-base font-bold focus:border-brand-400 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
                      />
                      <IconButton icon={Plus} label="Tăng 0,5" size="sm" onClick={() => step(0.5)} />
                    </div>
                  </div>
                  <label className="min-w-[200px] flex-1">
                    <span className="mb-1.5 block text-xs font-semibold text-slate-700">Nhận xét</span>
                    <input value={state.feedback} onChange={(e) => handleFeedbackChange(selected.student.id, e.target.value)} className="h-10 w-full rounded-control border border-slate-200 px-3 text-sm focus:border-brand-400 focus:outline-none focus:ring-2 focus:ring-brand-500/20" />
                  </label>
                </div>
                <div className="flex justify-end gap-2">
                  <Button variant="secondary" icon={Save} loading={state.saving} onClick={() => void handleSaveGrade(selected.student.id)}>
                    Lưu
                  </Button>
                  <Button icon={ChevronRight} loading={state.saving} onClick={() => void saveAndNext()}>
                    Lưu & bài kế
                  </Button>
                </div>
              </section>
            ) : null}
          </div>
        </div>
      )}
    </Modal>
  );
}
