'use client';

import React from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { QuestionDraft } from '../lib/quiz-types';

interface Props {
  question: QuestionDraft;
  answerOnly?: boolean;
  onChange: (question: QuestionDraft) => void;
}

const lines = (value: string) => value.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
const ids = (count: number) => Array.from({ length: count }, (_, index) => String.fromCharCode(65 + index));

export default function QuestionTypeEditor({ question, answerOnly = false, onChange }: Props) {
  const fieldId = React.useId();
  const update = (patch: Partial<QuestionDraft>) => onChange({ ...question, ...patch });
  const updateOption = (index: number, value: string) => update({ options: question.options.map((option, optionIndex) => optionIndex === index ? value : option) });
  const choiceType = ['SINGLE_CHOICE', 'MULTIPLE_CHOICE', 'DROPDOWN', 'IMAGE_CHOICE'].includes(question.type);

  return (
    <div className="space-y-3">
      {choiceType && (
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase text-slate-500">Lựa chọn và đáp án</span>
            {!answerOnly && <button type="button" onClick={() => update({ options: [...question.options, ''] })} className="text-[11px] font-bold text-brand-600 flex items-center gap-1"><Plus className="w-3 h-3" /> Thêm lựa chọn</button>}
          </div>
          {question.options.map((option, index) => {
            const id = String.fromCharCode(65 + index);
            const checked = question.type === 'MULTIPLE_CHOICE' ? question.correct_answers.includes(id) : question.correct_answer === id;
            return (
              <div key={id} className="flex items-center gap-2">
                <input
                  type={question.type === 'MULTIPLE_CHOICE' ? 'checkbox' : 'radio'}
                  name={`answer-${fieldId}`}
                  checked={checked}
                  onChange={() => {
                    if (question.type === 'MULTIPLE_CHOICE') {
                      const selected = checked ? question.correct_answers.filter((value) => value !== id) : [...question.correct_answers, id];
                      update({ correct_answers: selected, correct_answer: selected.join(','), answer_key: { optionIds: selected } });
                    } else update({ correct_answer: id, answer_key: { optionId: id } });
                  }}
                />
                <span className="w-5 font-black text-xs">{id}</span>
                <input disabled={answerOnly} value={option} onChange={(event) => updateOption(index, event.target.value)} placeholder={`Lựa chọn ${id}`} className="flex-1 px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs disabled:bg-slate-100 disabled:text-slate-600" />
                {question.type === 'IMAGE_CHOICE' && !answerOnly && <input value={question.interaction_config?.optionImages?.[index] || ''} onChange={(event) => update({ interaction_config: { ...question.interaction_config, optionImages: { ...(question.interaction_config.optionImages || {}), [index]: event.target.value } } })} placeholder="URL ảnh" className="w-40 px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs" />}
                {!answerOnly && question.options.length > 2 && <button type="button" onClick={() => update({ options: question.options.filter((_, i) => i !== index) })} className="text-rose-500"><Trash2 className="w-4 h-4" /></button>}
              </div>
            );
          })}
        </div>
      )}

      {(question.type === 'TRUE_FALSE' || question.type === 'YES_NO') && (
        <label className="block text-[11px] font-bold text-slate-600">Đáp án đúng
          <select value={question.answer_key.value || question.correct_answer} onChange={(event) => update({ correct_answer: event.target.value, answer_key: { value: event.target.value } })} className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs">
            {(question.type === 'TRUE_FALSE' ? [['true', 'Đúng'], ['false', 'Sai']] : [['yes', 'Có'], ['no', 'Không']]).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
      )}

      {(question.type === 'SHORT_ANSWER' || question.type === 'FILL_BLANK') && (
        <label className="block text-[11px] font-bold text-slate-600">Đáp án chấp nhận (mỗi dòng một đáp án)
          <textarea rows={3} value={(question.answer_key.acceptedAnswers || question.answer_key.blanks?.[0]?.acceptedAnswers || []).join('\n')} onChange={(event) => {
            const acceptedAnswers = lines(event.target.value);
            update({ answer_key: question.type === 'FILL_BLANK' ? { blanks: [{ id: 'blank-1', acceptedAnswers }] } : { acceptedAnswers } });
          }} className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs" />
          <span className="mt-1 flex gap-3 font-medium"><label><input type="checkbox" checked={Boolean(question.grading_config.caseSensitive)} onChange={(event) => update({ grading_config: { ...question.grading_config, caseSensitive: event.target.checked } })} /> Phân biệt hoa/thường</label><label><input type="checkbox" checked={question.grading_config.accentSensitive !== false} onChange={(event) => update({ grading_config: { ...question.grading_config, accentSensitive: event.target.checked } })} /> Phân biệt dấu</label></span>
        </label>
      )}

      {question.type === 'NUMERIC' && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          <input type="number" value={question.answer_key.value ?? ''} onChange={(event) => update({ answer_key: { ...question.answer_key, value: Number(event.target.value) } })} placeholder="Giá trị đúng" className="px-3 py-2 rounded-xl border border-slate-200 text-xs" />
          <input value={question.answer_key.unit || ''} onChange={(event) => update({ answer_key: { ...question.answer_key, unit: event.target.value } })} placeholder="Đơn vị" className="px-3 py-2 rounded-xl border border-slate-200 text-xs" />
          <input type="number" step="any" value={question.grading_config.absoluteTolerance ?? 0} onChange={(event) => update({ grading_config: { ...question.grading_config, absoluteTolerance: Number(event.target.value) } })} placeholder="Sai số tuyệt đối" className="px-3 py-2 rounded-xl border border-slate-200 text-xs" />
          <input type="number" step="any" value={question.grading_config.relativeTolerance ?? 0} onChange={(event) => update({ grading_config: { ...question.grading_config, relativeTolerance: Number(event.target.value) } })} placeholder="Sai số tương đối" className="px-3 py-2 rounded-xl border border-slate-200 text-xs" />
        </div>
      )}

      {(question.type === 'MATCHING' || question.type === 'DRAG_DROP') && answerOnly && (
        <label className="block text-[11px] font-bold text-slate-600">Ánh xạ đáp án (JSON)
          <textarea key={JSON.stringify(question.answer_key)} rows={4} defaultValue={JSON.stringify(question.answer_key, null, 2)} onBlur={(event) => { try { update({ answer_key: JSON.parse(event.target.value) }); } catch { event.currentTarget.setCustomValidity('JSON đáp án không hợp lệ.'); event.currentTarget.reportValidity(); } }} onInput={(event) => event.currentTarget.setCustomValidity('')} className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200 bg-white font-mono text-xs" />
        </label>
      )}

      {(question.type === 'MATCHING' || question.type === 'DRAG_DROP') && !answerOnly && (
        <label className="block text-[11px] font-bold text-slate-600">Cặp ghép (vế trái =&gt; vế phải)
          <textarea rows={4} value={(question.answer_key.pairs || question.answer_key.placements || []).map((pair: any) => `${pair.leftText || pair.leftId} => ${pair.rightText || pair.rightId}`).join('\n')} onChange={(event) => {
            const pairs = lines(event.target.value).map((line, index) => { const [left, right] = line.split('=>').map((part) => part.trim()); return { leftId: `left-${index + 1}`, rightId: `right-${index + 1}`, leftText: left || '', rightText: right || '' }; });
            update({ interaction_config: { pairs }, answer_key: { pairs: pairs.map(({ leftId, rightId }) => ({ leftId, rightId })) } });
          }} className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs" />
        </label>
      )}

      {question.type === 'ORDERING' && answerOnly && (
        <label className="block text-[11px] font-bold text-slate-600">Thứ tự ID đúng (phân tách bằng dấu phẩy)
          <input value={(question.answer_key.order || []).join(', ')} onChange={(event) => update({ answer_key: { ...question.answer_key, order: event.target.value.split(',').map((value) => value.trim()).filter(Boolean) } })} className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs" />
        </label>
      )}

      {question.type === 'ORDERING' && !answerOnly && (
        <label className="block text-[11px] font-bold text-slate-600">Thứ tự đúng (mỗi dòng một mục)
          <textarea rows={4} value={question.options.join('\n')} onChange={(event) => { const options = lines(event.target.value); update({ options, answer_key: { order: ids(options.length) }, interaction_config: { items: options.map((text, index) => ({ id: ids(options.length)[index], text })) } }); }} className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs" />
        </label>
      )}

      {(question.type === 'RATING' || question.type === 'LIKERT') && (
        <div className="space-y-2">
          <label className="text-[11px] font-bold"><input type="checkbox" checked={question.grading_config.scored !== false} onChange={(event) => update({ grading_config: { ...question.grading_config, scored: event.target.checked } })} /> Tính điểm câu này</label>
          {question.type === 'RATING' ? <div className="grid grid-cols-3 gap-2"><input disabled={answerOnly} type="number" value={question.interaction_config.min ?? 1} onChange={(event) => update({ interaction_config: { ...question.interaction_config, min: Number(event.target.value) } })} className="px-3 py-2 border rounded-xl text-xs disabled:bg-slate-100" placeholder="Min" /><input disabled={answerOnly} type="number" value={question.interaction_config.max ?? 5} onChange={(event) => update({ interaction_config: { ...question.interaction_config, max: Number(event.target.value) } })} className="px-3 py-2 border rounded-xl text-xs disabled:bg-slate-100" placeholder="Max" /><input type="number" value={question.answer_key.value ?? 5} onChange={(event) => update({ answer_key: { value: Number(event.target.value) } })} className="px-3 py-2 border rounded-xl text-xs" placeholder="Mức đúng" /></div>
            : answerOnly ? <textarea key={JSON.stringify(question.answer_key)} rows={4} defaultValue={JSON.stringify(question.answer_key, null, 2)} onBlur={(event) => { try { update({ answer_key: JSON.parse(event.target.value) }); } catch { event.currentTarget.setCustomValidity('JSON đáp án không hợp lệ.'); event.currentTarget.reportValidity(); } }} onInput={(event) => event.currentTarget.setCustomValidity('')} className="w-full px-3 py-2 border rounded-xl font-mono text-xs" /> : <textarea rows={3} value={(question.interaction_config.statements || []).join('\n')} onChange={(event) => {
              const statements = lines(event.target.value);
              const levels = ['Rất không đồng ý', 'Không đồng ý', 'Trung lập', 'Đồng ý', 'Rất đồng ý'];
              const scores = Object.fromEntries(statements.map((_, index) => [`statement-${index + 1}`, Object.fromEntries(levels.map((level, levelIndex) => [level, levelIndex / (levels.length - 1)]))]));
              update({ interaction_config: { ...question.interaction_config, statements, levels }, answer_key: { scores } });
            }} placeholder="Mỗi dòng một phát biểu" className="w-full px-3 py-2 border rounded-xl text-xs" />}
        </div>
      )}

      {question.type === 'HOTSPOT' && (
        <div className="grid grid-cols-1 sm:grid-cols-5 gap-2">
          {!answerOnly && <input value={question.interaction_config.imageUrl || ''} onChange={(event) => update({ interaction_config: { ...question.interaction_config, imageUrl: event.target.value } })} placeholder="URL ảnh" className="sm:col-span-5 px-3 py-2 border rounded-xl text-xs" />}
          {['x', 'y', 'width', 'height'].map((field) => <input key={field} type="number" min="0" max="1" step="0.01" value={question.answer_key.regions?.[0]?.[field] ?? 0} onChange={(event) => update({ answer_key: { regions: [{ ...(question.answer_key.regions?.[0] || { shape: 'rect' }), shape: 'rect', [field]: Number(event.target.value) }] } })} placeholder={field} className="px-3 py-2 border rounded-xl text-xs" />)}
        </div>
      )}

      {question.type === 'CODE' && (
        <div className="space-y-2">
          <select value={question.interaction_config.language || 'java'} onChange={(event) => update({ interaction_config: { ...question.interaction_config, language: event.target.value } })} className="w-full px-3 py-2 border rounded-xl text-xs"><option value="java">Java</option><option value="python">Python</option><option value="javascript">JavaScript</option><option value="typescript">TypeScript</option><option value="cpp">C++</option><option value="csharp">C#</option><option value="go">Go</option><option value="rust">Rust</option><option value="kotlin">Kotlin</option></select>
          <textarea key={JSON.stringify(question.grading_config.testCases || [])} rows={5} defaultValue={JSON.stringify(question.grading_config.testCases || [{ stdin: '', expectedOutput: '', weight: 1, hidden: false }], null, 2)} onBlur={(event) => { try { update({ grading_config: { ...question.grading_config, testCases: JSON.parse(event.target.value) } }); } catch { event.currentTarget.setCustomValidity('JSON test case không hợp lệ.'); event.currentTarget.reportValidity(); } }} onInput={(event) => event.currentTarget.setCustomValidity('')} className="w-full px-3 py-2 border rounded-xl font-mono text-xs" />
        </div>
      )}

      {(question.type === 'ESSAY' || question.type === 'FILE_UPLOAD') && !answerOnly && (
        <div className="space-y-2">
          {question.type === 'ESSAY' ? <textarea rows={3} value={(question.grading_config.rubric || []).join('\n')} onChange={(event) => update({ grading_config: { ...question.grading_config, mode: 'MANUAL', rubric: lines(event.target.value) } })} placeholder="Rubric (mỗi dòng một tiêu chí)" className="w-full px-3 py-2 border rounded-xl text-xs" />
            : <div className="grid grid-cols-2 gap-2"><input value={(question.interaction_config.allowedExtensions || ['pdf', 'docx', 'java']).join(',')} onChange={(event) => update({ interaction_config: { ...question.interaction_config, allowedExtensions: event.target.value.split(',').map((value) => value.trim()).filter(Boolean) } })} placeholder="pdf,docx,java" className="px-3 py-2 border rounded-xl text-xs" /><input type="number" value={question.interaction_config.maxSizeMb || 25} onChange={(event) => update({ interaction_config: { ...question.interaction_config, maxSizeMb: Number(event.target.value) } })} placeholder="MB tối đa" className="px-3 py-2 border rounded-xl text-xs" /></div>}
        </div>
      )}

      {(question.type === 'ESSAY' || question.type === 'FILE_UPLOAD') && answerOnly && <p className="text-xs text-slate-500">Loại câu hỏi này được chấm thủ công và không có đáp án tự động để hiệu chỉnh.</p>}
    </div>
  );
}
