'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Download, FileUp, ImagePlus, Plus, Trash2 } from 'lucide-react';
import { uploadFileApi } from '../lib/api';
import { CODE_TEST_CSV_TEMPLATE, MAX_CODE_TEST_CASES, MAX_CODE_TEST_CSV_BYTES, parseCodeTestCsv, type CodeTestCaseDraft } from '../lib/code-test-csv';
import { buildLikertAnswerScores, createQuizOptionId, formatDropdownOptionLabel, getLikertCorrectLevelId, parseMultilineList, QuestionDraft, setLikertCorrectLevel, type LikertItem } from '../lib/quiz-types';

interface Props {
  question: QuestionDraft;
  answerOnly?: boolean;
  onChange: (question: QuestionDraft) => void;
}

const optionId = (index: number) => String.fromCharCode(65 + index);
const textItems = (values: string[], prefix: string) => values.map((text, index) => ({ id: `${prefix}-${index + 1}`, text }));

export default function QuestionTypeEditor({ question, answerOnly = false, onChange }: Props) {
  const fieldId = React.useId();
  const [uploading, setUploading] = useState(false);
  const [uploadingOptionId, setUploadingOptionId] = useState<string | null>(null);
  const [imageUploadError, setImageUploadError] = useState('');
  const update = (patch: Partial<QuestionDraft>) => onChange({ ...question, ...patch });
  const updateOption = (index: number, patch: { text?: string; imageUrl?: string }) => update({ options: question.options.map((option, current) => current === index ? { ...option, ...patch } : option) });
  const choiceType = ['SINGLE_CHOICE', 'MULTIPLE_CHOICE', 'IMAGE_CHOICE'].includes(question.type);
  const imageMultiple = question.type === 'IMAGE_CHOICE' && question.interaction_config.selectionMode === 'MULTIPLE';
  const multipleChoice = question.type === 'MULTIPLE_CHOICE' || imageMultiple;

  const setChoice = (id: string, checked: boolean) => {
    if (multipleChoice) {
      const current = question.correct_answers || [];
      const selected = checked ? current.filter((value) => value !== id) : [...current, id];
      update({ correct_answers: selected, correct_answer: selected.join(','), answer_key: { optionIds: selected } });
    } else {
      update({ correct_answer: id, correct_answers: [], answer_key: { optionId: id } });
    }
  };

  const removeChoice = (id: string) => {
    const options = question.options.filter((option) => option.id !== id);
    if (multipleChoice) {
      const selected = question.correct_answers.filter((optionId) => optionId !== id);
      update({ options, correct_answers: selected, correct_answer: selected.join(','), answer_key: { optionIds: selected } });
      return;
    }
    const nextCorrect = question.correct_answer === id ? options[0]?.id || '' : question.correct_answer;
    update({ options, correct_answer: nextCorrect, answer_key: { optionId: nextCorrect } });
  };

  const uploadHotspotImage = async (file?: File) => {
    if (!file) return;
    setUploading(true);
    try {
      const uploaded = await uploadFileApi(file, { folder: 'quiz-hotspots', type: 'image' });
      update({ interaction_config: { ...question.interaction_config, imageUrl: uploaded.secure_url } });
    } finally {
      setUploading(false);
    }
  };

  const uploadChoiceImage = async (index: number, file?: File) => {
    if (!file) return;
    const option = question.options[index];
    if (!option) return;
    setUploadingOptionId(option.id);
    setImageUploadError('');
    try {
      const uploaded = await uploadFileApi(file, { folder: 'quiz-image-choices', type: 'image' });
      updateOption(index, { imageUrl: uploaded.secure_url });
    } catch (error: unknown) {
      setImageUploadError(error instanceof Error ? error.message : 'Không thể tải ảnh lên.');
    } finally {
      setUploadingOptionId(null);
    }
  };

  return <div className="space-y-4">
    {choiceType && <section className="space-y-3">
      {question.type === 'IMAGE_CHOICE' && !answerOnly && <label className="block text-xs font-bold text-slate-700">Chế độ lựa chọn
        <select value={question.interaction_config.selectionMode || 'SINGLE'} onChange={(event) => update({ interaction_config: { ...question.interaction_config, selectionMode: event.target.value }, answer_key: event.target.value === 'MULTIPLE' ? { optionIds: [] } : { optionId: question.options[0]?.id || '' }, correct_answers: [], correct_answer: event.target.value === 'MULTIPLE' ? '' : question.options[0]?.id || '' })} className="mt-1 w-full px-3 py-2 border rounded-xl bg-white">
          <option value="SINGLE">Chọn một ảnh</option><option value="MULTIPLE">Chọn nhiều ảnh</option>
        </select>
      </label>}
      {question.type === 'MULTIPLE_CHOICE' && <label className="block text-xs font-bold text-slate-700">Cách chấm
        <select value={question.grading_config.mode || 'PARTIAL_WITH_PENALTY'} onChange={(event) => update({ grading_config: { ...question.grading_config, mode: event.target.value } })} className="mt-1 w-full px-3 py-2 border rounded-xl bg-white">
          <option value="ALL_OR_NOTHING">Đúng toàn bộ mới có điểm</option><option value="PARTIAL_NO_PENALTY">Điểm từng phần, không trừ lựa chọn sai</option><option value="PARTIAL_WITH_PENALTY">Điểm từng phần, trừ lựa chọn sai</option>
        </select>
      </label>}
      <div className="flex items-center justify-between"><span className="text-[11px] font-bold uppercase text-slate-500">Lựa chọn và đáp án</span>{!answerOnly && <button type="button" onClick={() => update({ options: [...question.options, { id: createQuizOptionId(), text: '' }] })} className="text-xs font-bold text-brand-600 flex items-center gap-1"><Plus className="w-3.5 h-3.5" /> Thêm lựa chọn</button>}</div>
      {question.options.map((option, index) => {
        const id = option.id;
        const label = optionId(index);
        const checked = multipleChoice ? question.correct_answers.includes(id) : question.correct_answer === id;
        return <div key={id} className="flex flex-col sm:flex-row gap-2 p-2 rounded-xl border border-slate-200">
          <label className="flex flex-1 items-center gap-2"><input type={multipleChoice ? 'checkbox' : 'radio'} name={`answer-${fieldId}`} checked={checked} onChange={() => setChoice(id, checked)} /><span className="w-5 font-black text-xs">{label}</span><textarea disabled={answerOnly} rows={2} value={option.text} onChange={(event) => updateOption(index, { text: event.target.value })} placeholder={`Nội dung lựa chọn ${label}`} className="flex-1 px-3 py-2 rounded-lg border bg-white text-xs disabled:bg-slate-100 resize-y" /></label>
          {question.type === 'IMAGE_CHOICE' && <div className="sm:w-64 space-y-2">
            {option.imageUrl && <img src={option.imageUrl} alt={option.text || `Lựa chọn ${label}`} className="h-24 w-full rounded-lg border bg-slate-50 object-contain" />}
            <div className="flex gap-2">
              <input disabled={answerOnly || uploadingOptionId === id} value={option.imageUrl || ''} onChange={(event) => updateOption(index, { imageUrl: event.target.value })} placeholder="URL ảnh" className="min-w-0 flex-1 px-3 py-2 rounded-lg border text-xs disabled:bg-slate-100" />
              {!answerOnly && <label className="shrink-0 px-3 py-2 rounded-lg border text-xs font-bold cursor-pointer flex items-center gap-1 hover:bg-slate-50">
                <ImagePlus className="w-4 h-4" /> {uploadingOptionId === id ? 'Đang tải...' : 'Tải ảnh'}
                <input type="file" accept="image/*" disabled={uploadingOptionId !== null} className="hidden" onChange={(event) => { void uploadChoiceImage(index, event.target.files?.[0]); event.currentTarget.value = ''; }} />
              </label>}
            </div>
          </div>}
          {!answerOnly && question.options.length > 2 && <button type="button" aria-label={`Xóa lựa chọn ${label}`} onClick={() => removeChoice(id)} className="self-end sm:self-center text-rose-500"><Trash2 className="w-4 h-4" /></button>}
        </div>;
      })}
      {question.type === 'IMAGE_CHOICE' && imageUploadError && <p role="alert" className="text-xs font-bold text-rose-600">{imageUploadError}</p>}
    </section>}

    {(question.type === 'TRUE_FALSE' || question.type === 'YES_NO') && <label className="block text-xs font-bold text-slate-700">Đáp án đúng
      <select value={question.answer_key.value || question.correct_answer} onChange={(event) => update({ correct_answer: event.target.value, answer_key: { value: event.target.value } })} className="mt-1 w-full px-3 py-2 rounded-xl border bg-white">
        {(question.type === 'TRUE_FALSE' ? [['true', 'Đúng'], ['false', 'Sai']] : [['yes', 'Có'], ['no', 'Không']]).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select>
    </label>}

    {question.type === 'SHORT_ANSWER' && <TextAnswerEditor question={question} update={update} />}
    {question.type === 'FILL_BLANK' && <FillBlankEditor question={question} answerOnly={answerOnly} update={update} />}

    {question.type === 'NUMERIC' && <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
      <label className="text-xs font-bold">Giá trị đúng<input type="number" step="any" value={question.answer_key.value ?? ''} onChange={(event) => update({ answer_key: { ...question.answer_key, value: Number(event.target.value) } })} className="mt-1 w-full px-3 py-2 rounded-xl border" /></label>
      <label className="text-xs font-bold">Đơn vị<input value={question.answer_key.unit || ''} onChange={(event) => update({ answer_key: { ...question.answer_key, unit: event.target.value } })} className="mt-1 w-full px-3 py-2 rounded-xl border" /></label>
      <label className="text-xs font-bold">Sai số tuyệt đối<input type="number" min="0" step="any" value={question.grading_config.absoluteTolerance ?? 0} onChange={(event) => update({ grading_config: { ...question.grading_config, absoluteTolerance: Number(event.target.value) } })} className="mt-1 w-full px-3 py-2 rounded-xl border" /></label>
      <label className="text-xs font-bold">Sai số tương đối<input type="number" min="0" step="any" value={question.grading_config.relativeTolerance ?? 0} onChange={(event) => update({ grading_config: { ...question.grading_config, relativeTolerance: Number(event.target.value) } })} className="mt-1 w-full px-3 py-2 rounded-xl border" /></label>
    </div>}

    {question.type === 'MATCHING' && <PairEditor question={question} answerOnly={answerOnly} mode="MATCHING" update={update} />}
    {question.type === 'DRAG_DROP' && <PairEditor question={question} answerOnly={answerOnly} mode="DRAG_DROP" update={update} />}

    {question.type === 'ORDERING' && <label className="block text-xs font-bold text-slate-700">Các mục theo thứ tự đúng, mỗi dòng một mục
      <MultilineListTextarea resetKey={`${question.client_key}-ordering`} disabled={answerOnly} rows={5} values={(question.interaction_config.items || question.options).map((item: any) => item.text)} onValuesChange={(values) => { const current = question.interaction_config.items || question.options; const items = values.map((text, index) => ({ id: current[index]?.id || createQuizOptionId(), text })); update({ options: items, interaction_config: { ...question.interaction_config, items }, answer_key: { order: items.map((item) => item.id) } }); }} className="mt-1 w-full px-3 py-2 rounded-xl border disabled:bg-slate-100" />
    </label>}

    {question.type === 'DROPDOWN' && <DropdownEditor question={question} answerOnly={answerOnly} update={update} />}

    {question.type === 'RATING' && <div className="space-y-3">
      <ScoredToggle question={question} update={update} />
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2"><NumberField label="Từ" value={question.interaction_config.min ?? 1} disabled={answerOnly} onChange={(value) => update({ interaction_config: { ...question.interaction_config, min: value } })} /><NumberField label="Đến" value={question.interaction_config.max ?? 5} disabled={answerOnly} onChange={(value) => update({ interaction_config: { ...question.interaction_config, max: value } })} />{question.grading_config.scored !== false && <NumberField label="Mức đúng" value={question.answer_key.value ?? 5} onChange={(value) => update({ answer_key: { value } })} />}</div>
      {!answerOnly && <div className="grid grid-cols-2 gap-2"><input value={question.interaction_config.minLabel || ''} onChange={(event) => update({ interaction_config: { ...question.interaction_config, minLabel: event.target.value } })} placeholder="Nhãn mức thấp" className="px-3 py-2 border rounded-xl text-xs" /><input value={question.interaction_config.maxLabel || ''} onChange={(event) => update({ interaction_config: { ...question.interaction_config, maxLabel: event.target.value } })} placeholder="Nhãn mức cao" className="px-3 py-2 border rounded-xl text-xs" /></div>}
    </div>}

    {question.type === 'LIKERT' && <LikertEditor question={question} answerOnly={answerOnly} update={update} />}

    {question.type === 'HOTSPOT' && <section className="space-y-3">
      {!answerOnly && <div className="flex flex-col sm:flex-row gap-2"><input value={question.interaction_config.imageUrl || ''} onChange={(event) => update({ interaction_config: { ...question.interaction_config, imageUrl: event.target.value } })} placeholder="URL ảnh nền" className="flex-1 px-3 py-2 border rounded-xl text-xs" /><label className="px-3 py-2 border rounded-xl text-xs font-bold cursor-pointer flex items-center justify-center gap-1"><ImagePlus className="w-4 h-4" /> {uploading ? 'Đang tải...' : 'Tải ảnh'}<input type="file" accept="image/*" disabled={uploading} className="hidden" onChange={(event) => uploadHotspotImage(event.target.files?.[0])} /></label></div>}
      {question.interaction_config.imageUrl && <HotspotRegionEditor question={question} update={update} />}
    </section>}

    {question.type === 'CODE' && <CodeEditor question={question} answerOnly={answerOnly} update={update} />}

    {question.type === 'ESSAY' && <label className="block text-xs font-bold">Rubric, mỗi dòng một tiêu chí<MultilineListTextarea resetKey={`${question.client_key}-essay-rubric`} rows={4} values={question.grading_config.rubric || []} onValuesChange={(rubric) => update({ grading_config: { ...question.grading_config, mode: 'MANUAL', rubric } })} className="mt-1 w-full px-3 py-2 border rounded-xl" /></label>}

    {question.type === 'FILE_UPLOAD' && <div className="space-y-2"><div className="grid grid-cols-1 sm:grid-cols-2 gap-2"><label className="text-xs font-bold">Định dạng cho phép<input disabled={answerOnly} value={(question.interaction_config.allowedExtensions || ['pdf']).join(', ')} onChange={(event) => update({ interaction_config: { ...question.interaction_config, allowedExtensions: event.target.value.split(',').map((value) => value.trim().replace(/^\./, '')).filter(Boolean) } })} className="mt-1 w-full px-3 py-2 border rounded-xl disabled:bg-slate-100" /></label><NumberField label="Dung lượng tối đa (MB)" disabled={answerOnly} value={question.interaction_config.maxSizeMb || 25} onChange={(value) => update({ interaction_config: { ...question.interaction_config, maxSizeMb: value } })} /></div><label className="block text-xs font-bold">Rubric<MultilineListTextarea resetKey={`${question.client_key}-file-rubric`} rows={3} values={question.grading_config.rubric || []} onValuesChange={(rubric) => update({ grading_config: { ...question.grading_config, mode: 'MANUAL', rubric } })} className="mt-1 w-full px-3 py-2 border rounded-xl" /></label></div>}
  </div>;
}

function TextAnswerEditor({ question, update }: { question: QuestionDraft; update: (patch: Partial<QuestionDraft>) => void }) {
  const answers: string[] = question.answer_key.acceptedAnswers || [''];
  return <section className="space-y-2"><div className="flex items-center justify-between"><span className="text-xs font-bold text-slate-700">Đáp án chấp nhận</span><button type="button" onClick={() => update({ answer_key: { acceptedAnswers: [...answers, ''] } })} className="text-xs font-bold text-brand-600"><Plus className="inline w-3.5 h-3.5" /> Thêm đáp án</button></div>{answers.map((answer, index) => <div key={index} className="flex gap-2"><textarea rows={2} value={answer} onChange={(event) => update({ answer_key: { acceptedAnswers: answers.map((item, current) => current === index ? event.target.value : item) } })} placeholder={`Đáp án ${index + 1} (có thể nhiều dòng)`} className="flex-1 px-3 py-2 rounded-xl border" />{answers.length > 1 && <button type="button" aria-label={`Xóa đáp án ${index + 1}`} onClick={() => update({ answer_key: { acceptedAnswers: answers.filter((_, current) => current !== index) } })} className="text-rose-500"><Trash2 className="w-4 h-4" /></button>}</div>)}<NormalizationOptions question={question} update={update} /></section>;
}

function NormalizationOptions({ question, update }: { question: QuestionDraft; update: (patch: Partial<QuestionDraft>) => void }) {
  return <span className="mt-2 flex flex-wrap gap-4 font-medium"><label><input type="checkbox" checked={Boolean(question.grading_config.caseSensitive)} onChange={(event) => update({ grading_config: { ...question.grading_config, caseSensitive: event.target.checked } })} /> Phân biệt hoa/thường</label><label><input type="checkbox" checked={question.grading_config.accentSensitive !== false} onChange={(event) => update({ grading_config: { ...question.grading_config, accentSensitive: event.target.checked } })} /> Phân biệt dấu</label></span>;
}

function FillBlankEditor({ question, answerOnly, update }: { question: QuestionDraft; answerOnly: boolean; update: (patch: Partial<QuestionDraft>) => void }) {
  const blanks = question.answer_key.blanks || [{ id: 'blank-1', acceptedAnswers: [] }];
  const configs = question.interaction_config.blanks || blanks.map((blank: any, index: number) => ({ id: blank.id, label: `Chỗ trống ${index + 1}`, text: '' }));
  const updateBlank = (index: number, label: string, acceptedAnswers: string[]) => {
    const nextConfigs = configs.map((blank: any, current: number) => current === index ? { ...blank, label } : blank);
    const nextAnswers = blanks.map((blank: any, current: number) => current === index ? { ...blank, acceptedAnswers } : blank);
    update({ interaction_config: { ...question.interaction_config, blanks: nextConfigs }, answer_key: { blanks: nextAnswers } });
  };
  return <section className="space-y-2"><div className="flex justify-between"><span className="text-xs font-bold">Các ô trống</span>{!answerOnly && <button type="button" onClick={() => { const id = `blank-${blanks.length + 1}`; update({ interaction_config: { ...question.interaction_config, blanks: [...configs, { id, label: `Chỗ trống ${blanks.length + 1}`, text: '' }] }, answer_key: { blanks: [...blanks, { id, acceptedAnswers: [''] }] } }); }} className="text-xs font-bold text-brand-600"><Plus className="inline w-3.5 h-3.5" /> Thêm ô</button>}</div>{blanks.map((blank: any, index: number) => { const answers: string[] = blank.acceptedAnswers?.length ? blank.acceptedAnswers : ['']; return <div key={blank.id} className="grid sm:grid-cols-2 gap-2 p-3 border rounded-xl"><input disabled={answerOnly} value={configs[index]?.label || ''} onChange={(event) => updateBlank(index, event.target.value, answers)} placeholder="Nhãn ô trống" className="px-3 py-2 border rounded-lg text-xs disabled:bg-slate-100" /><div className="space-y-2">{answers.map((answer, answerIndex) => <div key={answerIndex} className="flex gap-1"><textarea rows={2} value={answer} onChange={(event) => updateBlank(index, configs[index]?.label || '', answers.map((item, current) => current === answerIndex ? event.target.value : item))} placeholder={`Đáp án ${answerIndex + 1} (có thể nhiều dòng)`} className="flex-1 px-3 py-2 border rounded-lg text-xs" />{answers.length > 1 && <button type="button" onClick={() => updateBlank(index, configs[index]?.label || '', answers.filter((_, current) => current !== answerIndex))} className="text-rose-500"><Trash2 className="w-4 h-4" /></button>}</div>)}<button type="button" onClick={() => updateBlank(index, configs[index]?.label || '', [...answers, ''])} className="text-xs font-bold text-brand-600"><Plus className="inline w-3 h-3" /> Thêm đáp án</button></div></div>; })}<NormalizationOptions question={question} update={update} /></section>;
}

function PairEditor({ question, answerOnly, mode, update }: { question: QuestionDraft; answerOnly: boolean; mode: 'MATCHING' | 'DRAG_DROP'; update: (patch: Partial<QuestionDraft>) => void }) {
  const matching = mode === 'MATCHING';
  const legacy = question.interaction_config.pairs || [];
  const left = matching ? question.interaction_config.leftItems || legacy.map((pair: any) => ({ id: pair.leftId, text: pair.leftText })) : question.interaction_config.items || [];
  const right = matching ? question.interaction_config.rightItems || legacy.map((pair: any) => ({ id: pair.rightId, text: pair.rightText })) : question.interaction_config.zones || [];
  const count = Math.max(left.length, right.length, 1);
  const rows = Array.from({ length: count }, (_, index) => ({ leftId: left[index]?.id || `${matching ? 'left' : 'item'}-${index + 1}`, left: left[index]?.text || '', rightId: right[index]?.id || `${matching ? 'right' : 'zone'}-${index + 1}`, right: right[index]?.text || '' }));
  const apply = (next: typeof rows) => {
    const leftItems = next.map((row) => ({ id: row.leftId, text: row.left }));
    const rightItems = next.map((row) => ({ id: row.rightId, text: row.right }));
    update(matching ? { interaction_config: { ...question.interaction_config, leftItems, rightItems }, answer_key: { pairs: leftItems.map((item, index) => ({ leftId: item.id, rightId: rightItems[index].id })) } } : { interaction_config: { ...question.interaction_config, items: leftItems, zones: rightItems }, answer_key: { placements: leftItems.map((item, index) => ({ itemId: item.id, zoneId: rightItems[index].id })) } });
  };
  return <section className="space-y-2"><div className="grid grid-cols-2 gap-2 text-[11px] font-bold uppercase text-slate-500"><span>{matching ? 'Vế trái' : 'Mục kéo'}</span><span>{matching ? 'Vế phải đúng' : 'Vùng đích đúng'}</span></div>{rows.map((row, index) => <div key={row.leftId} className="grid grid-cols-2 gap-2"><textarea rows={2} disabled={answerOnly} value={row.left} onChange={(event) => apply(rows.map((item, current) => current === index ? { ...item, left: event.target.value } : item))} className="px-3 py-2 border rounded-xl text-xs disabled:bg-slate-100" /><textarea rows={2} disabled={answerOnly} value={row.right} onChange={(event) => apply(rows.map((item, current) => current === index ? { ...item, right: event.target.value } : item))} className="px-3 py-2 border rounded-xl text-xs disabled:bg-slate-100" /></div>)}{!answerOnly && <button type="button" onClick={() => apply([...rows, { leftId: createQuizOptionId(), left: '', rightId: createQuizOptionId(), right: '' }])} className="text-xs font-bold text-brand-600"><Plus className="inline w-3.5 h-3.5" /> Thêm cặp</button>}</section>;
}

function DropdownEditor({ question, answerOnly, update }: { question: QuestionDraft; answerOnly: boolean; update: (patch: Partial<QuestionDraft>) => void }) {
  const blanks = question.interaction_config.blanks || [{ id: 'blank-1', label: 'Lựa chọn 1', options: question.options }];
  const selections = question.answer_key.selections || { 'blank-1': question.answer_key.optionId || question.options[0]?.id || '' };
  const apply = (next: any[], nextSelections = selections) => update({ interaction_config: { ...question.interaction_config, blanks: next }, answer_key: { selections: nextSelections } });
  return <section className="space-y-3"><div className="flex justify-between"><span className="text-xs font-bold">Các danh sách trong câu</span>{!answerOnly && <button type="button" onClick={() => { const id = `blank-${blanks.length + 1}`; const firstId = createQuizOptionId(); apply([...blanks, { id, label: `Lựa chọn ${blanks.length + 1}`, options: [{ id: firstId, text: '' }, { id: createQuizOptionId(), text: '' }] }], { ...selections, [id]: firstId }); }} className="text-xs font-bold text-brand-600"><Plus className="inline w-3.5 h-3.5" /> Thêm danh sách</button>}</div>{blanks.map((blank: any, index: number) => <div key={blank.id} className="p-3 border rounded-xl space-y-2"><input disabled={answerOnly} value={blank.label || ''} onChange={(event) => apply(blanks.map((item: any, current: number) => current === index ? { ...item, label: event.target.value } : item))} placeholder="Nhãn vị trí" className="w-full px-3 py-2 border rounded-lg text-xs disabled:bg-slate-100" /><div className="grid sm:grid-cols-2 gap-2"><MultilineListTextarea resetKey={`${question.client_key}-dropdown-${blank.id}`} disabled={answerOnly} rows={3} values={(blank.options || []).map((option: any) => option.text)} onValuesChange={(values) => { const currentOptions = blank.options || []; const options = values.map((text, optionIndex) => ({ id: currentOptions[optionIndex]?.id || createQuizOptionId(), text })); const selectedId = options.some((option) => option.id === selections[blank.id]) ? selections[blank.id] : options[0]?.id || ''; apply(blanks.map((item: any, current: number) => current === index ? { ...item, options } : item), { ...selections, [blank.id]: selectedId }); }} placeholder="Mỗi dòng một lựa chọn" className="px-3 py-2 border rounded-lg text-xs disabled:bg-slate-100" /><select value={selections[blank.id] || ''} onChange={(event) => apply(blanks, { ...selections, [blank.id]: event.target.value })} className="px-3 py-2 border rounded-lg text-xs bg-white"><option value="">Đáp án đúng</option>{(blank.options || []).map((option: any, optionIndex: number) => <option key={option.id} value={option.id}>{formatDropdownOptionLabel(option, optionIndex)}</option>)}</select></div></div>)}</section>;
}

function ScoredToggle({ question, update }: { question: QuestionDraft; update: (patch: Partial<QuestionDraft>) => void }) {
  return <label className="text-xs font-bold"><input type="checkbox" checked={question.grading_config.scored !== false} onChange={(event) => update({ grading_config: { ...question.grading_config, scored: event.target.checked } })} /> Tính điểm câu hỏi này</label>;
}

function LikertEditor({ question, answerOnly, update }: { question: QuestionDraft; answerOnly: boolean; update: (patch: Partial<QuestionDraft>) => void }) {
  const statements: LikertItem[] = (question.interaction_config.statements || []).map((item: any, index: number) => typeof item === 'string' ? { id: `statement-${index + 1}`, text: item } : item);
  const levels: LikertItem[] = (question.interaction_config.levels || []).map((item: any, index: number) => typeof item === 'string' ? { id: `level-${index + 1}`, text: item } : item);
  const statementTexts = statements.map((item) => item.text);
  const levelTexts = levels.map((item) => item.text);
  const scores = question.answer_key.scores || {};
  const apply = (statementValues: string[], levelValues: string[]) => {
    const nextStatements = textItems(statementValues, 'statement');
    const nextLevels = textItems(levelValues, 'level');
    update({
      interaction_config: { ...question.interaction_config, statements: nextStatements, levels: nextLevels },
      answer_key: { scores: buildLikertAnswerScores(nextStatements, nextLevels, scores) },
    });
  };
  const scored = question.grading_config.scored !== false;
  return <section className="space-y-3">
    <label className="text-xs font-bold"><input type="checkbox" checked={scored} onChange={(event) => update({ grading_config: { ...question.grading_config, scored: event.target.checked }, ...(event.target.checked ? { answer_key: { scores: buildLikertAnswerScores(statements, levels, scores) } } : {}) })} /> Tính điểm câu hỏi này</label>
    <div className="grid sm:grid-cols-2 gap-2"><label className="text-xs font-bold">Phát biểu<MultilineListTextarea resetKey={`${question.client_key}-likert-statements`} disabled={answerOnly} rows={5} values={statementTexts} onValuesChange={(values) => apply(values, levelTexts)} className="mt-1 w-full px-3 py-2 border rounded-xl disabled:bg-slate-100" /></label><label className="text-xs font-bold">Các mức đánh giá<MultilineListTextarea resetKey={`${question.client_key}-likert-levels`} disabled={answerOnly} rows={5} values={levelTexts} onValuesChange={(values) => apply(statementTexts, values)} className="mt-1 w-full px-3 py-2 border rounded-xl disabled:bg-slate-100" /></label></div>
    {scored ? <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3 space-y-2">
      <p className="text-xs font-black text-emerald-800">Đáp án chuẩn theo từng phát biểu</p>
      {statements.map((statement) => <label key={statement.id} className="grid sm:grid-cols-[1fr_220px] gap-2 items-center text-xs"><span className="font-semibold text-slate-700">{statement.text || 'Phát biểu chưa có nội dung'}</span><select value={getLikertCorrectLevelId(scores, statement.id, levels)} onChange={(event) => update({ answer_key: { scores: setLikertCorrectLevel(scores, statement.id, levels, event.target.value) } })} className="px-3 py-2 border rounded-lg bg-white"><option value="">-- Chọn mức đúng --</option>{levels.map((level) => <option key={level.id} value={level.id}>{level.text}</option>)}</select></label>)}
    </div> : <p className="rounded-xl bg-slate-50 p-3 text-xs text-slate-500">Câu Likert đang ở chế độ khảo sát nên không có đáp án đúng và không tính điểm.</p>}
  </section>;
}

function MultilineListTextarea({ resetKey, values, onValuesChange, ...props }: {
  resetKey: string;
  values: string[];
  onValuesChange: (values: string[]) => void;
} & Omit<React.TextareaHTMLAttributes<HTMLTextAreaElement>, 'value' | 'onChange'>) {
  const externalText = values.join('\n');
  const [draft, setDraft] = useState(externalText);
  const emittedText = useRef(externalText);
  const previousResetKey = useRef(resetKey);

  useEffect(() => {
    if (previousResetKey.current !== resetKey || externalText !== emittedText.current) {
      previousResetKey.current = resetKey;
      emittedText.current = externalText;
      setDraft(externalText);
    }
  }, [externalText, resetKey]);

  return <textarea {...props} value={draft} onChange={(event) => {
    const nextDraft = event.target.value;
    const nextValues = parseMultilineList(nextDraft);
    setDraft(nextDraft);
    emittedText.current = nextValues.join('\n');
    onValuesChange(nextValues);
  }} />;
}

function HotspotRegionEditor({ question, update }: { question: QuestionDraft; update: (patch: Partial<QuestionDraft>) => void }) {
  const region = question.answer_key.regions?.[0] || { id: 'region-1', shape: 'rect', x: 0.25, y: 0.25, width: 0.5, height: 0.5 };
  const setRegion = (patch: Record<string, number>) => update({ answer_key: { regions: [{ ...region, id: region.id || 'region-1', shape: 'rect', ...patch }] } });
  return <div className="space-y-2"><div className="relative inline-block max-w-full"><img src={question.interaction_config.imageUrl} alt="Chọn tâm vùng đáp án" className="max-w-full rounded-xl border cursor-crosshair" onClick={(event) => { const rect = event.currentTarget.getBoundingClientRect(); const x = Math.max(0, Math.min(1 - region.width, (event.clientX - rect.left) / rect.width - region.width / 2)); const y = Math.max(0, Math.min(1 - region.height, (event.clientY - rect.top) / rect.height - region.height / 2)); setRegion({ x, y }); }} /><span className="absolute border-2 border-emerald-500 bg-emerald-400/20 pointer-events-none" style={{ left: `${region.x * 100}%`, top: `${region.y * 100}%`, width: `${region.width * 100}%`, height: `${region.height * 100}%` }} /></div><p className="text-xs text-slate-500">Nhấp lên ảnh để đặt tâm vùng đúng.</p><div className="grid grid-cols-2 gap-2"><label className="text-xs font-bold">Chiều rộng vùng<input type="range" min="0.05" max="1" step="0.01" value={region.width} onChange={(event) => setRegion({ width: Number(event.target.value) })} className="w-full" /></label><label className="text-xs font-bold">Chiều cao vùng<input type="range" min="0.05" max="1" step="0.01" value={region.height} onChange={(event) => setRegion({ height: Number(event.target.value) })} className="w-full" /></label></div></div>;
}

function CodeEditor({ question, answerOnly, update }: { question: QuestionDraft; answerOnly: boolean; update: (patch: Partial<QuestionDraft>) => void }) {
  const [importMode, setImportMode] = useState<'replace' | 'append'>('replace');
  const [importMessage, setImportMessage] = useState('');
  const [importError, setImportError] = useState('');
  const languages: string[] = question.interaction_config.languages || [question.interaction_config.language || 'java'];
  const tests: CodeTestCaseDraft[] = question.grading_config.testCases || [{ stdin: '', expectedOutput: '', weight: 1, hidden: false }];
  const saveTests = (next: CodeTestCaseDraft[]) => update({ grading_config: { ...question.grading_config, mode: 'EXTERNAL', testCases: next } });
  const updateTest = (index: number, patch: Partial<CodeTestCaseDraft>) => saveTests(tests.map((testCase, current) => current === index ? { ...testCase, ...patch } : testCase));
  const downloadTemplate = () => {
    const url = URL.createObjectURL(new Blob(['\uFEFF', CODE_TEST_CSV_TEMPLATE], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'mau-test-case-code.csv';
    link.click();
    URL.revokeObjectURL(url);
  };
  const importCsv = async (file?: File) => {
    if (!file) return;
    setImportError('');
    setImportMessage('');
    try {
      if (!file.name.toLowerCase().endsWith('.csv')) throw new Error('Chỉ nhận file .csv.');
      if (file.size > MAX_CODE_TEST_CSV_BYTES) throw new Error('File CSV vượt quá 1 MB.');
      const imported = parseCodeTestCsv(await file.text());
      const current = tests.length === 1 && !tests[0].stdin && !tests[0].expectedOutput ? [] : tests;
      const next = importMode === 'append' ? [...current, ...imported] : imported;
      if (next.length > MAX_CODE_TEST_CASES) throw new Error(`Chỉ hỗ trợ tối đa ${MAX_CODE_TEST_CASES} test case; hiện có ${current.length}, file mới có ${imported.length}.`);
      saveTests(next);
      setImportMessage(`Đã ${importMode === 'replace' ? 'thay bằng' : 'thêm'} ${imported.length} test case. Có thể sửa từng test trước khi lưu quiz.`);
    } catch (error) {
      setImportError(error instanceof Error ? error.message : 'Không thể đọc file CSV.');
    }
  };

  return <section className="space-y-4">
    <div className="rounded-xl border border-indigo-100 bg-indigo-50 p-3 text-xs text-indigo-900">Học viên viết chương trình đọc từ stdin và in kết quả ra stdout. Test case sẽ được dùng để chấm tự động khi bộ chấm Code được cấu hình; tối đa {MAX_CODE_TEST_CASES} test.</div>
    <fieldset disabled={answerOnly} className="space-y-2"><legend className="text-xs font-bold">Ngôn ngữ cho phép</legend><div className="flex flex-wrap gap-2">{([
      ['javascript', 'JavaScript'], ['typescript', 'TypeScript'], ['python', 'Python'], ['java', 'Java'], ['c', 'C'], ['cpp', 'C++'], ['csharp', 'C#'], ['go', 'Go'], ['rust', 'Rust'], ['kotlin', 'Kotlin'],
    ] as const).map(([value, label]) => <label key={value} className="px-2 py-1.5 rounded-lg border bg-white text-xs cursor-pointer"><input type="checkbox" checked={languages.includes(value)} onChange={(event) => update({ interaction_config: { ...question.interaction_config, languages: event.target.checked ? [...languages, value] : languages.filter((language) => language !== value) } })} className="mr-1" />{label}</label>)}</div><p className="text-[11px] text-slate-500">Chọn ít nhất một ngôn ngữ. Chấm Code đang tạm chờ tích hợp bộ chấm mới.</p></fieldset>
    <label className="block text-xs font-bold">Mã khởi tạo (tùy chọn)<textarea disabled={answerOnly} rows={4} value={question.interaction_config.starterCode || ''} onChange={(event) => update({ interaction_config: { ...question.interaction_config, starterCode: event.target.value } })} placeholder="Mã hiện sẵn khi học viên bắt đầu" className="mt-1 w-full px-3 py-2 border rounded-xl font-mono text-xs disabled:bg-slate-100" /></label>
    <div className="rounded-xl border p-3 space-y-3"><div className="flex flex-wrap items-center justify-between gap-2"><div><h3 className="text-xs font-bold">Test case tự chấm ({tests.length}/{MAX_CODE_TEST_CASES})</h3><p className="text-[11px] text-slate-500">Giữ nguyên xuống dòng trong stdin và expectedOutput. Ô kết quả không được để trống.</p></div><div className="flex gap-2"><button type="button" onClick={downloadTemplate} className="px-2 py-1.5 rounded-lg border text-xs font-semibold flex items-center gap-1"><Download className="w-3.5 h-3.5" /> Mẫu CSV</button><button type="button" disabled={tests.length >= MAX_CODE_TEST_CASES} onClick={() => saveTests([...tests, { stdin: '', expectedOutput: '', weight: 1, hidden: false }])} className="px-2 py-1.5 rounded-lg border text-xs font-semibold text-brand-600 disabled:opacity-50"><Plus className="inline w-3.5 h-3.5" /> Thêm test</button></div></div>
      <div className="flex flex-wrap items-center gap-3 rounded-lg bg-slate-50 p-2 text-xs"><label>Nhập CSV sẽ <select value={importMode} onChange={(event) => setImportMode(event.target.value as 'replace' | 'append')} className="ml-1 rounded border bg-white p-1"><option value="replace">thay toàn bộ test</option><option value="append">thêm vào test hiện có</option></select></label><label className="px-3 py-1.5 rounded-lg bg-brand-600 text-white font-semibold cursor-pointer flex items-center gap-1"><FileUp className="w-3.5 h-3.5" /> Chọn file CSV<input type="file" accept=".csv,text/csv" className="sr-only" onChange={(event) => { void importCsv(event.target.files?.[0]); event.currentTarget.value = ''; }} /></label><span className="text-slate-500">Cột: stdin, expectedOutput, weight, hidden</span></div>
      {importError && <p role="alert" className="text-xs text-rose-600 font-semibold">{importError}</p>}{importMessage && <p role="status" className="text-xs text-emerald-700 font-semibold">{importMessage}</p>}
      <div className="space-y-3">{tests.map((testCase, index) => <div key={index} className="rounded-xl border p-3 space-y-2"><div className="flex justify-between items-center"><strong className="text-xs">Test {index + 1}</strong>{tests.length > 1 && <button type="button" aria-label={`Xóa test ${index + 1}`} onClick={() => saveTests(tests.filter((_, current) => current !== index))} className="text-rose-600"><Trash2 className="w-4 h-4" /></button>}</div><div className="grid sm:grid-cols-2 gap-2"><label className="text-xs font-semibold">Dữ liệu vào (stdin)<textarea rows={3} value={testCase.stdin ?? ''} onChange={(event) => updateTest(index, { stdin: event.target.value })} placeholder="Ví dụ: 2 3" className="mt-1 block w-full px-3 py-2 border rounded-lg font-mono text-xs" /></label><label className="text-xs font-semibold">Kết quả mong đợi (stdout)<textarea rows={3} value={testCase.expectedOutput ?? ''} onChange={(event) => updateTest(index, { expectedOutput: event.target.value })} placeholder="Ví dụ: 5" className="mt-1 block w-full px-3 py-2 border rounded-lg font-mono text-xs" /></label></div><div className="flex items-end gap-4"><label className="text-xs font-semibold">Trọng số<input type="number" min="0.01" step="any" value={testCase.weight ?? 1} onChange={(event) => updateTest(index, { weight: Number(event.target.value) })} className="mt-1 block w-28 px-3 py-2 border rounded-lg" /></label><label className="text-xs font-semibold pb-2"><input type="checkbox" checked={Boolean(testCase.hidden)} onChange={(event) => updateTest(index, { hidden: event.target.checked })} className="mr-1" />Đánh dấu test ẩn</label></div></div>)}</div>
    </div>
  </section>;
}

function NumberField({ label, value, disabled, onChange }: { label: string; value: number; disabled?: boolean; onChange: (value: number) => void }) {
  return <label className="text-xs font-bold">{label}<input type="number" disabled={disabled} value={value} onChange={(event) => onChange(Number(event.target.value))} className="mt-1 w-full px-3 py-2 border rounded-xl disabled:bg-slate-100" /></label>;
}
