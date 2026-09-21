'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, ExternalLink, Loader2, Save, X } from 'lucide-react';
import { fetchApi } from '../lib/api';
import { useModal } from '../lib/modal-context';

interface Props { quiz: { id: string; title: string }; onClose: () => void }

export default function QuizAttemptsGradingModal({ quiz, onClose }: Props) {
  const { showAlert } = useModal();
  const [attempts, setAttempts] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, { score: string; feedback: string }>>({});
  const [saving, setSaving] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const response = await fetchApi(`/quizzes/${quiz.id}/attempts/review`);
      const next = response.data.attempts || [];
      setAttempts(next); setSelectedId((current) => current && next.some((item: any) => item.id === current) ? current : next[0]?.id || null);
    } catch (error: any) { showAlert(error.message || 'Không thể tải bài làm.', 'error'); }
    finally { setLoading(false); }
  };
  useEffect(() => { load(); }, [quiz.id]);

  const selected = useMemo(() => attempts.find((attempt) => attempt.id === selectedId), [attempts, selectedId]);
  const manualAnswers = (selected?.answers || []).filter((answer: any) => ['ESSAY', 'FILE_UPLOAD'].includes(answer.question.type) || answer.final_score === null);

  const grade = async (answer: any) => {
    const draft = drafts[answer.id] || { score: answer.manual_score?.toString() || '', feedback: answer.feedback || '' };
    const score = Number(draft.score);
    if (!Number.isFinite(score) || score < 0 || score > answer.question.points) return showAlert(`Điểm phải từ 0 đến ${answer.question.points}.`, 'warning');
    setSaving(answer.id);
    try {
      await fetchApi(`/quizzes/attempts/${selected.id}/answers/${answer.id}/grade`, { method: 'PATCH', body: JSON.stringify({ score, feedback: draft.feedback || null }) });
      showAlert('Đã lưu điểm và cập nhật tổng điểm bài làm.', 'success'); await load();
    } catch (error: any) { showAlert(error.message, 'error'); }
    finally { setSaving(null); }
  };

  const responseView = (answer: any) => {
    const payload = answer.answer_payload || {};
    if (answer.question.type === 'FILE_UPLOAD') return payload.fileUrl ? <a href={payload.fileUrl} target="_blank" rel="noreferrer" className="inline-flex gap-1 text-indigo-600 font-bold">{payload.fileName || 'Mở file bài làm'} <ExternalLink className="w-3.5 h-3.5" /></a> : <span className="text-slate-400">Không có file</span>;
    if (answer.question.type === 'CODE') return <pre className="p-3 bg-slate-950 text-emerald-300 rounded-xl overflow-x-auto text-xs">{payload.code || '(trống)'}</pre>;
    return <div className="whitespace-pre-wrap p-3 bg-slate-50 border rounded-xl text-sm">{payload.text || JSON.stringify(payload)}</div>;
  };

  return <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
    <div className="bg-white w-full max-w-6xl max-h-[92vh] rounded-3xl shadow-2xl overflow-hidden flex flex-col">
      <header className="p-5 border-b flex items-center justify-between"><div><h2 className="font-black text-lg">Chấm bài: {quiz.title}</h2><p className="text-xs text-slate-500">Tự luận, file nộp và bài Code cần xử lý thủ công</p></div><button onClick={onClose} className="p-2"><X className="w-5 h-5" /></button></header>
      {loading ? <div className="py-24"><Loader2 className="w-7 h-7 animate-spin mx-auto" /></div> : attempts.length === 0 ? <div className="py-24 text-center text-slate-500">Chưa có bài làm cần xem.</div> : <div className="flex-1 min-h-0 grid md:grid-cols-[280px_1fr]">
        <aside className="border-r overflow-y-auto p-3 space-y-2">{attempts.map((attempt) => <button key={attempt.id} onClick={() => setSelectedId(attempt.id)} className={`w-full text-left p-3 rounded-xl border ${selectedId === attempt.id ? 'border-indigo-500 bg-indigo-50' : 'border-slate-200'}`}><strong className="block text-sm">{attempt.user.full_name}</strong><span className="text-[11px] text-slate-500">{attempt.user.student_code || attempt.user.email}</span><span className={`mt-2 block text-[10px] font-black ${attempt.status === 'COMPLETED' ? 'text-emerald-600' : 'text-amber-600'}`}>{attempt.status} · {attempt.provisional_score ?? attempt.score}/10</span></button>)}</aside>
        <main className="overflow-y-auto p-5 space-y-4">{selected && <><div className="flex justify-between items-center"><div><h3 className="font-black">{selected.user.full_name}</h3><p className="text-xs text-slate-500">Nộp lúc {selected.submitted_at ? new Date(selected.submitted_at).toLocaleString('vi-VN') : '—'}</p></div>{selected.status === 'COMPLETED' && <span className="text-emerald-600 font-bold text-xs flex gap-1"><CheckCircle2 className="w-4 h-4" /> Đã hoàn tất</span>}</div>{manualAnswers.length === 0 ? <p className="p-6 text-center bg-slate-50 rounded-2xl text-slate-500">Bài này không còn câu cần chấm thủ công.</p> : manualAnswers.map((answer: any, index: number) => {
          const draft = drafts[answer.id] || { score: answer.manual_score?.toString() || '', feedback: answer.feedback || '' };
          const rubric = Array.isArray(answer.question.grading_config?.rubric) ? answer.question.grading_config.rubric : [];
          return <article key={answer.id} className="border rounded-2xl p-4 space-y-3"><div className="flex justify-between gap-4"><h4 className="font-bold text-sm">Câu {index + 1}: {answer.question.content}</h4><span className="shrink-0 text-xs font-bold">Tối đa {answer.question.points} điểm</span></div>{rubric.length > 0 && <ul className="list-disc pl-5 text-xs text-slate-500">{rubric.map((item: string) => <li key={item}>{item}</li>)}</ul>}{responseView(answer)}<div className="grid sm:grid-cols-[120px_1fr_auto] gap-2"><input type="number" min="0" max={answer.question.points} step="0.1" value={draft.score} onChange={(event) => setDrafts((current) => ({ ...current, [answer.id]: { ...draft, score: event.target.value } }))} placeholder="Điểm" className="p-2.5 border rounded-xl" /><input value={draft.feedback} onChange={(event) => setDrafts((current) => ({ ...current, [answer.id]: { ...draft, feedback: event.target.value } }))} placeholder="Nhận xét cho học viên" className="p-2.5 border rounded-xl" /><button disabled={saving === answer.id} onClick={() => grade(answer)} className="px-4 py-2 bg-indigo-600 text-white rounded-xl font-bold flex items-center gap-1"><Save className="w-4 h-4" /> Lưu điểm</button></div></article>;
        })}</>}</main>
      </div>}
    </div>
  </div>;
}
