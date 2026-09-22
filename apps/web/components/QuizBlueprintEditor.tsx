'use client';

import React, { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Download, Plus, Save, Share2, Trash2 } from 'lucide-react';
import { API_BASE_URL, fetchApi } from '../lib/api';
import { QUESTION_TYPE_OPTIONS } from '../lib/quiz-types';

interface Props { quizId: string; quizTitle: string; onPublished?: () => void }

const emptyRow = () => ({ topic_id: null, learning_outcome_id: null, bloom_level: 'REMEMBER', difficulty: 'MEDIUM', question_type: 'SINGLE_CHOICE', target_count: 1, points_per_question: 1 });

export default function QuizBlueprintEditor({ quizId, quizTitle, onPublished }: Props) {
  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [rows, setRows] = useState<any[]>([emptyRow()]);
  const [topics, setTopics] = useState<any[]>([]);
  const [outcomes, setOutcomes] = useState<any[]>([]);
  const [validation, setValidation] = useState<any>(null);
  const [saving, setSaving] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [message, setMessage] = useState('');

  const load = async () => {
    const [blueprintResponse, taxonomyResponse] = await Promise.all([fetchApi(`/quizzes/${quizId}/blueprint`), fetchApi(`/quizzes/${quizId}/taxonomy`)]);
    const blueprint = blueprintResponse.data.blueprint;
    if (blueprint) { setTitle(blueprint.title || ''); setNotes(blueprint.notes || ''); setRows(blueprint.rows?.length ? blueprint.rows : [emptyRow()]); }
    setValidation(blueprintResponse.data.validation);
    setTopics(taxonomyResponse.data.topics || []); setOutcomes(taxonomyResponse.data.outcomes || []);
  };
  useEffect(() => { load().catch((error) => setMessage(error.message)); }, [quizId]);

  const updateRow = (index: number, field: string, value: any) => setRows((current) => current.map((row, rowIndex) => rowIndex === index ? { ...row, [field]: value || null } : row));
  const save = async () => { setSaving(true); setMessage(''); try { const response = await fetchApi(`/quizzes/${quizId}/blueprint`, { method: 'PUT', body: JSON.stringify({ title, notes, rows: rows.map(({ id, blueprint_id, topic, learning_outcome, ...row }) => row) }) }); setValidation(response.data.validation); setMessage('Đã lưu và đối chiếu ma trận.'); } catch (error: any) { setMessage(error.message); } finally { setSaving(false); } };
  const download = async (kind: 'blueprint' | 'package') => { const token = localStorage.getItem('lms_token'); const response = await fetch(`${API_BASE_URL}/quizzes/${quizId}/export/${kind}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} }); if (!response.ok) return setMessage('Không thể xuất XML.'); const blob = await response.blob(); const url = URL.createObjectURL(blob); const link = document.createElement('a'); link.href = url; link.download = `quiz-${kind}.xml`; link.click(); URL.revokeObjectURL(url); };
  const publish = async () => { setSaving(true); try { const response = await fetchApi(`/quizzes/${quizId}/publish`, { method: 'POST', body: JSON.stringify({ acknowledge_blueprint_mismatch: true }) }); setValidation(response.data.validation); setMessage('Đã phát hành quiz và lưu snapshot XML.'); onPublished?.(); } catch (error: any) { setMessage(error.message); } finally { setSaving(false); } };
  const share = async () => { setSharing(true); setMessage(''); try { const response = await fetchApi('/quiz-templates', { method: 'POST', body: JSON.stringify({ quiz_id: quizId, title: quizTitle, visibility: 'PUBLIC', tags: [] }) }); setMessage(response.data.updated ? 'Đã cập nhật phiên bản XML mới trong ngân hàng chung.' : 'Đã chia sẻ gói đề XML vào ngân hàng chung.'); } catch (error: any) { setMessage(error.message); } finally { setSharing(false); } };

  return <div className="space-y-4">
    <div className="grid sm:grid-cols-2 gap-3"><label className="text-xs font-bold">Tên ma trận<input value={title} onChange={(event) => setTitle(event.target.value)} className="mt-1 w-full px-3 py-2 border rounded-xl" /></label><label className="text-xs font-bold">Ghi chú<input value={notes} onChange={(event) => setNotes(event.target.value)} className="mt-1 w-full px-3 py-2 border rounded-xl" /></label></div>
    <div className="overflow-x-auto"><table className="w-full min-w-[900px] text-xs"><thead><tr className="text-left text-slate-500"><th className="p-2">Chủ đề</th><th className="p-2">CLO</th><th className="p-2">Bloom</th><th className="p-2">Độ khó</th><th className="p-2">Loại câu</th><th className="p-2">Số câu</th><th className="p-2">Điểm/câu</th><th /></tr></thead><tbody>{rows.map((row, index) => <tr key={row.id || index} className="border-t"><td className="p-1"><select value={row.topic_id || ''} onChange={(event) => updateRow(index, 'topic_id', event.target.value)} className="w-full p-2 border rounded-lg"><option value="">Tất cả</option>{topics.map((topic) => <option key={topic.id} value={topic.id}>{topic.code || topic.name}</option>)}</select></td><td className="p-1"><select value={row.learning_outcome_id || ''} onChange={(event) => updateRow(index, 'learning_outcome_id', event.target.value)} className="w-full p-2 border rounded-lg"><option value="">Tất cả</option>{outcomes.map((outcome) => <option key={outcome.id} value={outcome.id}>{outcome.code}</option>)}</select></td><td className="p-1"><select value={row.bloom_level || ''} onChange={(event) => updateRow(index, 'bloom_level', event.target.value)} className="p-2 border rounded-lg">{['REMEMBER', 'UNDERSTAND', 'APPLY', 'ANALYZE', 'EVALUATE', 'CREATE'].map((value) => <option key={value}>{value}</option>)}</select></td><td className="p-1"><select value={row.difficulty || ''} onChange={(event) => updateRow(index, 'difficulty', event.target.value)} className="p-2 border rounded-lg">{['EASY', 'MEDIUM', 'HARD'].map((value) => <option key={value}>{value}</option>)}</select></td><td className="p-1"><select value={row.question_type || ''} onChange={(event) => updateRow(index, 'question_type', event.target.value)} className="p-2 border rounded-lg">{QUESTION_TYPE_OPTIONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></td><td className="p-1"><input type="number" min="0" value={row.target_count} onChange={(event) => updateRow(index, 'target_count', Number(event.target.value))} className="w-20 p-2 border rounded-lg" /></td><td className="p-1"><input type="number" min="0.1" step="0.1" value={row.points_per_question} onChange={(event) => updateRow(index, 'points_per_question', Number(event.target.value))} className="w-20 p-2 border rounded-lg" /></td><td><button type="button" onClick={() => setRows((current) => current.filter((_, rowIndex) => rowIndex !== index))} className="text-rose-500"><Trash2 className="w-4 h-4" /></button></td></tr>)}</tbody></table></div>
    <button type="button" onClick={() => setRows((current) => [...current, emptyRow()])} className="text-xs font-bold text-brand-600 flex items-center gap-1"><Plus className="w-4 h-4" /> Thêm dòng ma trận</button>
    {validation && <div className={`p-3 rounded-xl border text-xs flex gap-2 ${validation.valid ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-amber-50 border-amber-200 text-amber-800'}`}>{validation.valid ? <CheckCircle2 className="w-4 h-4" /> : <AlertTriangle className="w-4 h-4" />}<span>Mục tiêu: {validation.targetCount} câu / {validation.targetPoints} điểm · Thực tế: {validation.actualCount} câu / {validation.actualPoints} điểm{validation.valid ? ' — Đã khớp ma trận.' : ' — Có sai lệch, vẫn có thể xác nhận để phát hành.'}</span></div>}
    {message && <p className="text-xs font-semibold text-slate-600">{message}</p>}
    <div className="flex flex-wrap justify-end gap-2"><button type="button" onClick={() => download('blueprint')} className="px-3 py-2 border rounded-xl text-xs font-bold flex gap-1"><Download className="w-4 h-4" /> Ma trận XML</button><button type="button" onClick={() => download('package')} className="px-3 py-2 border rounded-xl text-xs font-bold flex gap-1"><Download className="w-4 h-4" /> Gói đề XML</button><button type="button" onClick={share} disabled={sharing} className="px-3 py-2 border border-indigo-200 bg-indigo-50 text-indigo-700 rounded-xl text-xs font-bold flex gap-1"><Share2 className="w-4 h-4" /> {sharing ? 'Đang chia sẻ...' : 'Chia sẻ ngân hàng'}</button><button type="button" onClick={save} disabled={saving} className="px-4 py-2 bg-slate-900 text-white rounded-xl text-xs font-bold flex gap-1"><Save className="w-4 h-4" /> Lưu ma trận</button><button type="button" onClick={publish} disabled={saving} className="px-4 py-2 bg-emerald-600 text-white rounded-xl text-xs font-bold">Phát hành & lưu XML</button></div>
  </div>;
}
