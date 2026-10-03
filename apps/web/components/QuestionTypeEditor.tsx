'use client';

import React, { useEffect, useRef, useState } from 'react';
import { ArrowRight, Check, Download, FileUp, ImagePlus, Info, Loader2, Plus, Trash2 } from 'lucide-react';
import { uploadFileApi } from '../lib/api';
import { CODE_TEST_CSV_TEMPLATE, MAX_CODE_TEST_CASES, MAX_CODE_TEST_CSV_BYTES, parseCodeTestCsv, type CodeTestCaseDraft } from '../lib/code-test-csv';
import { buildLikertAnswerScores, createQuizOptionId, formatDropdownOptionLabel, getLikertCorrectLevelId, parseMultilineList, QuestionDraft, setLikertCorrectLevel, type LikertItem } from '../lib/quiz-types';
import { btnSoft, compactFieldClass, Field, iconBtnDanger, Notice, SubHeading } from './quiz-builder/ui';

interface Props {
  question: QuestionDraft;
  answerOnly?: boolean;
  onChange: (question: QuestionDraft) => void;
}

type Update = (patch: Partial<QuestionDraft>) => void;

const optionId = (index: number) => String.fromCharCode(65 + index);
const textItems = (values: string[], prefix: string) => values.map((text, index) => ({ id: `${prefix}-${index + 1}`, text }));
const nextBlankId = (existing: Array<{ id: string }>) => {
  const used = new Set(existing.map((item) => item.id));
  let number = existing.length + 1;
  while (used.has(`blank-${number}`)) number += 1;
  return `blank-${number}`;
};
const cardClass = 'rounded-2xl border border-slate-200/80 bg-white p-3';
const codeAreaClass = 'block w-full resize-y rounded-xl border border-slate-800 bg-slate-950 p-3 font-mono text-xs leading-relaxed text-emerald-300 placeholder:text-slate-600 focus:outline-none focus:ring-2 focus:ring-brand-500/30 disabled:opacity-60';

export default function QuestionTypeEditor({ question, answerOnly = false, onChange }: Props) {
  const fieldId = React.useId();
  const [uploading, setUploading] = useState(false);
  const [uploadingOptionId, setUploadingOptionId] = useState<string | null>(null);
  const [imageUploadError, setImageUploadError] = useState('');
  const update: Update = (patch) => onChange({ ...question, ...patch });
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
      {((question.type === 'IMAGE_CHOICE' && !answerOnly) || question.type === 'MULTIPLE_CHOICE') && <div className="grid gap-3 sm:grid-cols-2">
        {question.type === 'IMAGE_CHOICE' && !answerOnly && <Field label="Chế độ lựa chọn">
          <select value={question.interaction_config.selectionMode || 'SINGLE'} onChange={(event) => update({ interaction_config: { ...question.interaction_config, selectionMode: event.target.value }, answer_key: event.target.value === 'MULTIPLE' ? { optionIds: [] } : { optionId: question.options[0]?.id || '' }, correct_answers: [], correct_answer: event.target.value === 'MULTIPLE' ? '' : question.options[0]?.id || '' })} className={compactFieldClass}>
            <option value="SINGLE">Chọn một ảnh</option><option value="MULTIPLE">Chọn nhiều ảnh</option>
          </select>
        </Field>}
        {question.type === 'MULTIPLE_CHOICE' && <Field label="Cách chấm">
          <select value={question.grading_config.mode || 'PARTIAL_WITH_PENALTY'} onChange={(event) => update({ grading_config: { ...question.grading_config, mode: event.target.value } })} className={compactFieldClass}>
            <option value="ALL_OR_NOTHING">Đúng toàn bộ mới có điểm</option><option value="PARTIAL_NO_PENALTY">Điểm từng phần, không trừ lựa chọn sai</option><option value="PARTIAL_WITH_PENALTY">Điểm từng phần, trừ lựa chọn sai</option>
          </select>
        </Field>}
      </div>}
      <SubHeading action={!answerOnly && <button type="button" onClick={() => update({ options: [...question.options, { id: createQuizOptionId(), text: '' }] })} className={btnSoft}><Plus className="w-3.5 h-3.5" /> Thêm lựa chọn</button>}>
        {multipleChoice ? 'Lựa chọn · đánh dấu tất cả đáp án đúng' : 'Lựa chọn · đánh dấu đáp án đúng'}
      </SubHeading>
      {question.options.map((option, index) => {
        const id = option.id;
        const label = optionId(index);
        const checked = multipleChoice ? question.correct_answers.includes(id) : question.correct_answer === id;
        return <div key={id} className={`flex flex-col sm:flex-row gap-3 p-3 rounded-2xl border transition-colors ${checked ? 'border-emerald-300 bg-emerald-50/60' : 'border-slate-200/80 bg-white'}`}>
          <div className="flex flex-1 items-start gap-3 min-w-0">
            <label className="shrink-0 pt-1 cursor-pointer" title={checked ? 'Đáp án đúng' : 'Đánh dấu là đáp án đúng'}>
              <input type={multipleChoice ? 'checkbox' : 'radio'} name={`answer-${fieldId}`} checked={checked} onChange={() => setChoice(id, checked)} className="sr-only peer" aria-label={`Lựa chọn ${label} là đáp án đúng`} />
              <span className={`w-8 h-8 grid place-items-center border-2 text-xs font-black transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-emerald-500/40 ${multipleChoice ? 'rounded-xl' : 'rounded-full'} ${checked ? 'bg-emerald-500 border-emerald-500 text-white' : 'bg-white border-slate-300 text-slate-500 hover:border-emerald-400'}`}>{checked ? <Check className="w-4 h-4" /> : label}</span>
            </label>
            <textarea disabled={answerOnly} rows={2} value={option.text} onChange={(event) => updateOption(index, { text: event.target.value })} placeholder={`Nội dung lựa chọn ${label}`} className={`${compactFieldClass} flex-1 resize-y`} />
          </div>
          {question.type === 'IMAGE_CHOICE' && <div className="sm:w-60 space-y-2">
            {option.imageUrl ? <img src={option.imageUrl} alt={option.text || `Lựa chọn ${label}`} className="h-24 w-full rounded-xl border border-slate-200 bg-slate-50 object-contain" /> : <div className="h-24 rounded-xl border-2 border-dashed border-slate-200 grid place-items-center text-[11px] font-semibold text-slate-400">Chưa có ảnh</div>}
            <div className="flex gap-2">
              <input disabled={answerOnly || uploadingOptionId === id} value={option.imageUrl || ''} onChange={(event) => updateOption(index, { imageUrl: event.target.value })} placeholder="URL ảnh" className={`${compactFieldClass} min-w-0 flex-1`} />
              {!answerOnly && <label className="shrink-0 px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold cursor-pointer flex items-center gap-1 text-slate-700">
                {uploadingOptionId === id ? <Loader2 className="w-4 h-4 animate-spin" /> : <ImagePlus className="w-4 h-4" />} Tải
                <input type="file" accept="image/*" disabled={uploadingOptionId !== null} className="hidden" onChange={(event) => { void uploadChoiceImage(index, event.target.files?.[0]); event.currentTarget.value = ''; }} />
              </label>}
            </div>
          </div>}
          {!answerOnly && question.options.length > 2 && <button type="button" aria-label={`Xóa lựa chọn ${label}`} onClick={() => removeChoice(id)} className={`${iconBtnDanger} self-end sm:self-start`}><Trash2 className="w-4 h-4" /></button>}
        </div>;
      })}
      {question.type === 'IMAGE_CHOICE' && imageUploadError && <p role="alert" className="text-xs font-bold text-rose-600">{imageUploadError}</p>}
    </section>}

    {(question.type === 'TRUE_FALSE' || question.type === 'YES_NO') && <div>
      <span className="block text-xs font-bold text-slate-700 mb-1.5">Đáp án đúng</span>
      <div role="radiogroup" aria-label="Đáp án đúng" className="grid grid-cols-2 gap-2">
        {(question.type === 'TRUE_FALSE' ? [['true', 'Đúng'], ['false', 'Sai']] : [['yes', 'Có'], ['no', 'Không']]).map(([value, label]) => {
          const selected = (question.answer_key.value || question.correct_answer) === value;
          return <button key={value} type="button" role="radio" aria-checked={selected} onClick={() => update({ correct_answer: value, answer_key: { value } })} className={`rounded-2xl border px-4 py-3 text-sm font-black flex items-center justify-center gap-2 transition-all ${selected ? 'border-emerald-400 bg-emerald-50 text-emerald-800 ring-2 ring-emerald-500/15' : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'}`}>{selected && <Check className="w-4 h-4" />}{label}</button>;
        })}
      </div>
    </div>}

    {question.type === 'SHORT_ANSWER' && <TextAnswerEditor question={question} update={update} />}
    {question.type === 'FILL_BLANK' && <FillBlankEditor question={question} answerOnly={answerOnly} update={update} />}

    {question.type === 'NUMERIC' && <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
      <Field label="Giá trị đúng"><input type="number" step="any" value={question.answer_key.value ?? ''} onChange={(event) => update({ answer_key: { ...question.answer_key, value: Number(event.target.value) } })} className={compactFieldClass} /></Field>
      <Field label="Đơn vị (tùy chọn)"><input value={question.answer_key.unit || ''} onChange={(event) => update({ answer_key: { ...question.answer_key, unit: event.target.value } })} placeholder="VD: m/s" className={compactFieldClass} /></Field>
      <Field label="Sai số tuyệt đối"><input type="number" min="0" step="any" value={question.grading_config.absoluteTolerance ?? 0} onChange={(event) => update({ grading_config: { ...question.grading_config, absoluteTolerance: Number(event.target.value) } })} className={compactFieldClass} /></Field>
      <Field label="Sai số tương đối"><input type="number" min="0" step="any" value={question.grading_config.relativeTolerance ?? 0} onChange={(event) => update({ grading_config: { ...question.grading_config, relativeTolerance: Number(event.target.value) } })} className={compactFieldClass} /></Field>
      <p className="sm:col-span-2 xl:col-span-4 text-[11px] text-slate-400">Sai số tương đối tính theo tỉ lệ (0.05 = 5%). Đáp án được chấp nhận nếu nằm trong sai số lớn hơn trong hai loại.</p>
    </div>}

    {question.type === 'MATCHING' && <PairEditor question={question} answerOnly={answerOnly} mode="MATCHING" update={update} />}
    {question.type === 'DRAG_DROP' && <PairEditor question={question} answerOnly={answerOnly} mode="DRAG_DROP" update={update} />}

    {question.type === 'ORDERING' && <Field label="Các mục theo thứ tự đúng, mỗi dòng một mục" hint="Khi sinh viên làm bài, thứ tự các mục được xáo trộn tự động.">
      <MultilineListTextarea resetKey={`${question.client_key}-ordering`} disabled={answerOnly} rows={5} values={(question.interaction_config.items || question.options).map((item: any) => item.text)} onValuesChange={(values) => { const current = question.interaction_config.items || question.options; const items = values.map((text, index) => ({ id: current[index]?.id || createQuizOptionId(), text })); update({ options: items, interaction_config: { ...question.interaction_config, items }, answer_key: { order: items.map((item) => item.id) } }); }} placeholder={'Bước 1\nBước 2\nBước 3'} className={`${compactFieldClass} resize-y leading-relaxed`} />
    </Field>}

    {question.type === 'DROPDOWN' && <DropdownEditor question={question} answerOnly={answerOnly} update={update} />}

    {question.type === 'RATING' && <div className="space-y-3">
      <ScoredToggle question={question} update={update} />
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3"><NumberField label="Từ mức" value={question.interaction_config.min ?? 1} disabled={answerOnly} onChange={(value) => update({ interaction_config: { ...question.interaction_config, min: value } })} /><NumberField label="Đến mức" value={question.interaction_config.max ?? 5} disabled={answerOnly} onChange={(value) => update({ interaction_config: { ...question.interaction_config, max: value } })} />{question.grading_config.scored !== false && <NumberField label="Mức đúng" value={question.answer_key.value ?? 5} onChange={(value) => update({ answer_key: { value } })} />}</div>
      {!answerOnly && <div className="grid grid-cols-2 gap-3"><Field label="Nhãn mức thấp"><input value={question.interaction_config.minLabel || ''} onChange={(event) => update({ interaction_config: { ...question.interaction_config, minLabel: event.target.value } })} placeholder="VD: Rất kém" className={compactFieldClass} /></Field><Field label="Nhãn mức cao"><input value={question.interaction_config.maxLabel || ''} onChange={(event) => update({ interaction_config: { ...question.interaction_config, maxLabel: event.target.value } })} placeholder="VD: Rất tốt" className={compactFieldClass} /></Field></div>}
    </div>}

    {question.type === 'LIKERT' && <LikertEditor question={question} answerOnly={answerOnly} update={update} />}

    {question.type === 'HOTSPOT' && <section className="space-y-3">
      {!answerOnly && <div>
        <span className="block text-xs font-bold text-slate-700 mb-1.5">Ảnh nền</span>
        <div className="flex flex-col sm:flex-row gap-2"><input value={question.interaction_config.imageUrl || ''} onChange={(event) => update({ interaction_config: { ...question.interaction_config, imageUrl: event.target.value } })} placeholder="Dán URL ảnh (https://...) hoặc tải ảnh lên" className={`${compactFieldClass} flex-1`} /><label className="px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer flex items-center justify-center gap-1.5">{uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <ImagePlus className="w-4 h-4" />} {uploading ? 'Đang tải...' : 'Tải ảnh'}<input type="file" accept="image/*" disabled={uploading} className="hidden" onChange={(event) => uploadHotspotImage(event.target.files?.[0])} /></label></div>
      </div>}
      {question.interaction_config.imageUrl ? <HotspotRegionEditor question={question} update={update} /> : <div className="rounded-2xl border-2 border-dashed border-slate-200 py-8 text-center text-xs font-semibold text-slate-400">Thêm ảnh nền để đặt vùng đáp án đúng.</div>}
    </section>}

    {question.type === 'CODE' && <CodeEditor question={question} answerOnly={answerOnly} update={update} />}

    {question.type === 'ESSAY' && <div className="space-y-3">
      <Notice tone="brand" icon={Info}>Câu tự luận được giảng viên chấm thủ công sau khi sinh viên nộp bài.</Notice>
      <Field label="Rubric chấm điểm" hint="Mỗi dòng một tiêu chí, hiển thị khi giảng viên chấm bài."><MultilineListTextarea resetKey={`${question.client_key}-essay-rubric`} rows={4} values={question.grading_config.rubric || []} onValuesChange={(rubric) => update({ grading_config: { ...question.grading_config, mode: 'MANUAL', rubric } })} placeholder={'Nêu đúng khái niệm – 1 điểm\nCó ví dụ minh họa – 1 điểm'} className={`${compactFieldClass} resize-y leading-relaxed`} /></Field>
    </div>}

    {question.type === 'FILE_UPLOAD' && <div className="space-y-3">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3"><Field label="Định dạng cho phép" hint="Ngăn cách bằng dấu phẩy, VD: pdf, docx, zip"><input disabled={answerOnly} value={(question.interaction_config.allowedExtensions || ['pdf']).join(', ')} onChange={(event) => update({ interaction_config: { ...question.interaction_config, allowedExtensions: event.target.value.split(',').map((value) => value.trim().replace(/^\./, '')).filter(Boolean) } })} className={compactFieldClass} /></Field><NumberField label="Dung lượng tối đa (MB)" disabled={answerOnly} value={question.interaction_config.maxSizeMb || 25} onChange={(value) => update({ interaction_config: { ...question.interaction_config, maxSizeMb: value } })} /></div>
      <Field label="Rubric chấm điểm" hint="Mỗi dòng một tiêu chí."><MultilineListTextarea resetKey={`${question.client_key}-file-rubric`} rows={3} values={question.grading_config.rubric || []} onValuesChange={(rubric) => update({ grading_config: { ...question.grading_config, mode: 'MANUAL', rubric } })} className={`${compactFieldClass} resize-y leading-relaxed`} /></Field>
    </div>}
  </div>;
}

function CheckChip({ checked, onChange, label }: { checked: boolean; onChange: (checked: boolean) => void; label: string }) {
  return <label className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs font-semibold cursor-pointer transition-colors ${checked ? 'border-brand-200 bg-brand-50 text-brand-700' : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'}`}><input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} className="w-3.5 h-3.5 accent-brand-600" />{label}</label>;
}

function TextAnswerEditor({ question, update }: { question: QuestionDraft; update: Update }) {
  const answers: string[] = question.answer_key.acceptedAnswers || [''];
  return <section className="space-y-2">
    <SubHeading action={<button type="button" onClick={() => update({ answer_key: { acceptedAnswers: [...answers, ''] } })} className={btnSoft}><Plus className="w-3.5 h-3.5" /> Thêm đáp án</button>}>Đáp án được chấp nhận</SubHeading>
    {answers.map((answer, index) => <div key={index} className="flex items-start gap-2"><span className="mt-2 w-6 shrink-0 text-center text-[11px] font-black text-slate-400">{index + 1}</span><textarea rows={2} value={answer} onChange={(event) => update({ answer_key: { acceptedAnswers: answers.map((item, current) => current === index ? event.target.value : item) } })} placeholder={`Đáp án ${index + 1} (có thể nhiều dòng)`} className={`${compactFieldClass} flex-1 resize-y`} />{answers.length > 1 && <button type="button" aria-label={`Xóa đáp án ${index + 1}`} onClick={() => update({ answer_key: { acceptedAnswers: answers.filter((_, current) => current !== index) } })} className={iconBtnDanger}><Trash2 className="w-4 h-4" /></button>}</div>)}
    <NormalizationOptions question={question} update={update} />
  </section>;
}

function NormalizationOptions({ question, update }: { question: QuestionDraft; update: Update }) {
  return <div className="flex flex-wrap items-center gap-2 pt-1">
    <span className="text-[11px] font-bold text-slate-500">Khi so khớp:</span>
    <CheckChip checked={Boolean(question.grading_config.caseSensitive)} onChange={(checked) => update({ grading_config: { ...question.grading_config, caseSensitive: checked } })} label="Phân biệt hoa/thường" />
    <CheckChip checked={question.grading_config.accentSensitive !== false} onChange={(checked) => update({ grading_config: { ...question.grading_config, accentSensitive: checked } })} label="Phân biệt dấu tiếng Việt" />
  </div>;
}

function FillBlankEditor({ question, answerOnly, update }: { question: QuestionDraft; answerOnly: boolean; update: Update }) {
  const blanks = question.answer_key.blanks || [{ id: 'blank-1', acceptedAnswers: [] }];
  const configs = question.interaction_config.blanks || blanks.map((blank: any, index: number) => ({ id: blank.id, label: `Chỗ trống ${index + 1}`, text: '' }));
  const updateBlank = (index: number, label: string, acceptedAnswers: string[]) => {
    const nextConfigs = configs.map((blank: any, current: number) => current === index ? { ...blank, label } : blank);
    const nextAnswers = blanks.map((blank: any, current: number) => current === index ? { ...blank, acceptedAnswers } : blank);
    update({ interaction_config: { ...question.interaction_config, blanks: nextConfigs }, answer_key: { blanks: nextAnswers } });
  };
  const addBlank = () => {
    const id = nextBlankId(blanks);
    update({ interaction_config: { ...question.interaction_config, blanks: [...configs, { id, label: `Chỗ trống ${blanks.length + 1}`, text: '' }] }, answer_key: { blanks: [...blanks, { id, acceptedAnswers: [''] }] } });
  };
  const removeBlank = (index: number) => update({ interaction_config: { ...question.interaction_config, blanks: configs.filter((_: any, current: number) => current !== index) }, answer_key: { blanks: blanks.filter((_: any, current: number) => current !== index) } });
  return <section className="space-y-3">
    <SubHeading action={!answerOnly && <button type="button" onClick={addBlank} className={btnSoft}><Plus className="w-3.5 h-3.5" /> Thêm chỗ trống</button>}>Các chỗ trống</SubHeading>
    {blanks.map((blank: any, index: number) => {
      const answers: string[] = blank.acceptedAnswers?.length ? blank.acceptedAnswers : [''];
      return <div key={blank.id} className={`${cardClass} grid gap-3 sm:grid-cols-[200px_minmax(0,1fr)]`}>
        <div className="space-y-1.5">
          <div className="flex items-center justify-between"><span className="text-[11px] font-black uppercase tracking-wider text-slate-400">Ô {index + 1}</span>{!answerOnly && blanks.length > 1 && <button type="button" aria-label={`Xóa chỗ trống ${index + 1}`} onClick={() => removeBlank(index)} className={iconBtnDanger}><Trash2 className="w-3.5 h-3.5" /></button>}</div>
          <input disabled={answerOnly} value={configs[index]?.label || ''} onChange={(event) => updateBlank(index, event.target.value, answers)} placeholder="Nhãn ô trống" className={compactFieldClass} />
        </div>
        <div className="space-y-2">
          {answers.map((answer, answerIndex) => <div key={answerIndex} className="flex gap-1.5"><textarea rows={2} value={answer} onChange={(event) => updateBlank(index, configs[index]?.label || '', answers.map((item, current) => current === answerIndex ? event.target.value : item))} placeholder={`Đáp án ${answerIndex + 1} (có thể nhiều dòng)`} className={`${compactFieldClass} flex-1 resize-y`} />{answers.length > 1 && <button type="button" aria-label={`Xóa đáp án ${answerIndex + 1}`} onClick={() => updateBlank(index, configs[index]?.label || '', answers.filter((_, current) => current !== answerIndex))} className={iconBtnDanger}><Trash2 className="w-4 h-4" /></button>}</div>)}
          <button type="button" onClick={() => updateBlank(index, configs[index]?.label || '', [...answers, ''])} className="text-xs font-bold text-brand-600 hover:text-brand-700 flex items-center gap-1"><Plus className="w-3.5 h-3.5" /> Thêm đáp án chấp nhận</button>
        </div>
      </div>;
    })}
    <NormalizationOptions question={question} update={update} />
  </section>;
}

function PairEditor({ question, answerOnly, mode, update }: { question: QuestionDraft; answerOnly: boolean; mode: 'MATCHING' | 'DRAG_DROP'; update: Update }) {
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
  return <section className="space-y-2">
    <SubHeading action={!answerOnly && <button type="button" onClick={() => apply([...rows, { leftId: createQuizOptionId(), left: '', rightId: createQuizOptionId(), right: '' }])} className={btnSoft}><Plus className="w-3.5 h-3.5" /> {matching ? 'Thêm cặp' : 'Thêm mục'}</button>}>{matching ? 'Các cặp ghép đúng' : 'Mục kéo và vùng đích đúng'}</SubHeading>
    <div className="hidden sm:grid grid-cols-[minmax(0,1fr)_20px_minmax(0,1fr)_32px] gap-2 px-1 text-[10px] font-black uppercase tracking-wider text-slate-400"><span>{matching ? 'Vế trái' : 'Mục kéo'}</span><span /><span>{matching ? 'Vế phải đúng' : 'Vùng đích đúng'}</span><span /></div>
    {rows.map((row, index) => <div key={row.leftId} className="grid grid-cols-[minmax(0,1fr)_20px_minmax(0,1fr)_32px] items-center gap-2">
      <textarea rows={2} disabled={answerOnly} value={row.left} onChange={(event) => apply(rows.map((item, current) => current === index ? { ...item, left: event.target.value } : item))} placeholder={matching ? `Vế trái ${index + 1}` : `Mục ${index + 1}`} className={`${compactFieldClass} resize-y`} />
      <ArrowRight className="w-4 h-4 text-slate-300 mx-auto" />
      <textarea rows={2} disabled={answerOnly} value={row.right} onChange={(event) => apply(rows.map((item, current) => current === index ? { ...item, right: event.target.value } : item))} placeholder={matching ? `Vế phải ${index + 1}` : `Vùng đích ${index + 1}`} className={`${compactFieldClass} resize-y`} />
      {!answerOnly && rows.length > 1 ? <button type="button" aria-label={`Xóa dòng ${index + 1}`} onClick={() => apply(rows.filter((_, current) => current !== index))} className={iconBtnDanger}><Trash2 className="w-4 h-4" /></button> : <span />}
    </div>)}
    <p className="text-[11px] text-slate-400">Mỗi dòng là một cặp đúng. Khi làm bài, sinh viên chọn {matching ? 'vế phải' : 'vùng đích'} cho từng {matching ? 'vế trái' : 'mục'}.</p>
  </section>;
}

function DropdownEditor({ question, answerOnly, update }: { question: QuestionDraft; answerOnly: boolean; update: Update }) {
  const blanks = question.interaction_config.blanks || [{ id: 'blank-1', label: 'Lựa chọn 1', options: question.options }];
  const selections = question.answer_key.selections || { 'blank-1': question.answer_key.optionId || question.options[0]?.id || '' };
  const apply = (next: any[], nextSelections = selections) => update({ interaction_config: { ...question.interaction_config, blanks: next }, answer_key: { selections: nextSelections } });
  const addList = () => { const id = nextBlankId(blanks); const firstId = createQuizOptionId(); apply([...blanks, { id, label: `Lựa chọn ${blanks.length + 1}`, options: [{ id: firstId, text: '' }, { id: createQuizOptionId(), text: '' }] }], { ...selections, [id]: firstId }); };
  const removeList = (index: number) => { const removed = blanks[index]; const nextSelections = { ...selections }; delete nextSelections[removed.id]; apply(blanks.filter((_: any, current: number) => current !== index), nextSelections); };
  return <section className="space-y-3">
    <SubHeading action={!answerOnly && <button type="button" onClick={addList} className={btnSoft}><Plus className="w-3.5 h-3.5" /> Thêm danh sách</button>}>Các danh sách trong câu</SubHeading>
    {blanks.map((blank: any, index: number) => <div key={blank.id} className={`${cardClass} space-y-3`}>
      <div className="flex items-center gap-2"><span className="w-6 h-6 shrink-0 rounded-lg bg-slate-100 text-slate-600 text-[11px] font-black grid place-items-center">{index + 1}</span><input disabled={answerOnly} value={blank.label || ''} onChange={(event) => apply(blanks.map((item: any, current: number) => current === index ? { ...item, label: event.target.value } : item))} placeholder="Nhãn vị trí, VD: Vị trí (1)" className={`${compactFieldClass} flex-1`} />{!answerOnly && blanks.length > 1 && <button type="button" aria-label={`Xóa danh sách ${index + 1}`} onClick={() => removeList(index)} className={iconBtnDanger}><Trash2 className="w-4 h-4" /></button>}</div>
      <div className="grid sm:grid-cols-2 gap-3">
        <Field label="Các lựa chọn" hint="Mỗi dòng một lựa chọn."><MultilineListTextarea resetKey={`${question.client_key}-dropdown-${blank.id}`} disabled={answerOnly} rows={3} values={(blank.options || []).map((option: any) => option.text)} onValuesChange={(values) => { const currentOptions = blank.options || []; const options = values.map((text, optionIndex) => ({ id: currentOptions[optionIndex]?.id || createQuizOptionId(), text })); const selectedId = options.some((option) => option.id === selections[blank.id]) ? selections[blank.id] : options[0]?.id || ''; apply(blanks.map((item: any, current: number) => current === index ? { ...item, options } : item), { ...selections, [blank.id]: selectedId }); }} placeholder="Mỗi dòng một lựa chọn" className={`${compactFieldClass} resize-y`} /></Field>
        <Field label="Đáp án đúng"><select value={selections[blank.id] || ''} onChange={(event) => apply(blanks, { ...selections, [blank.id]: event.target.value })} className={compactFieldClass}><option value="">-- Chọn đáp án đúng --</option>{(blank.options || []).map((option: any, optionIndex: number) => <option key={option.id} value={option.id}>{formatDropdownOptionLabel(option, optionIndex)}</option>)}</select></Field>
      </div>
    </div>)}
  </section>;
}

function ScoredToggle({ question, update }: { question: QuestionDraft; update: Update }) {
  return <CheckChip checked={question.grading_config.scored !== false} onChange={(checked) => update({ grading_config: { ...question.grading_config, scored: checked } })} label="Tính điểm câu hỏi này" />;
}

function LikertEditor({ question, answerOnly, update }: { question: QuestionDraft; answerOnly: boolean; update: Update }) {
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
    <CheckChip checked={scored} onChange={(checked) => update({ grading_config: { ...question.grading_config, scored: checked }, ...(checked ? { answer_key: { scores: buildLikertAnswerScores(statements, levels, scores) } } : {}) })} label="Tính điểm câu hỏi này" />
    <div className="grid sm:grid-cols-2 gap-3"><Field label="Phát biểu" hint="Mỗi dòng một phát biểu."><MultilineListTextarea resetKey={`${question.client_key}-likert-statements`} disabled={answerOnly} rows={5} values={statementTexts} onValuesChange={(values) => apply(values, levelTexts)} className={`${compactFieldClass} resize-y`} /></Field><Field label="Các mức đánh giá" hint="Mỗi dòng một mức, từ thấp đến cao."><MultilineListTextarea resetKey={`${question.client_key}-likert-levels`} disabled={answerOnly} rows={5} values={levelTexts} onValuesChange={(values) => apply(statementTexts, values)} className={`${compactFieldClass} resize-y`} /></Field></div>
    {scored ? <div className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-3 space-y-2">
      <p className="text-xs font-black text-emerald-800">Đáp án chuẩn theo từng phát biểu</p>
      {statements.map((statement) => <label key={statement.id} className="grid sm:grid-cols-[minmax(0,1fr)_220px] gap-2 items-center text-xs"><span className="font-semibold text-slate-700">{statement.text || 'Phát biểu chưa có nội dung'}</span><select value={getLikertCorrectLevelId(scores, statement.id, levels)} onChange={(event) => update({ answer_key: { scores: setLikertCorrectLevel(scores, statement.id, levels, event.target.value) } })} className={compactFieldClass}><option value="">-- Chọn mức đúng --</option>{levels.map((level) => <option key={level.id} value={level.id}>{level.text}</option>)}</select></label>)}
    </div> : <p className="rounded-2xl bg-slate-100/70 px-3 py-2.5 text-xs text-slate-500">Câu Likert đang ở chế độ khảo sát nên không có đáp án đúng và không tính điểm.</p>}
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

function HotspotRegionEditor({ question, update }: { question: QuestionDraft; update: Update }) {
  const region = question.answer_key.regions?.[0] || { id: 'region-1', shape: 'rect', x: 0.25, y: 0.25, width: 0.5, height: 0.5 };
  const setRegion = (patch: Record<string, number>) => update({ answer_key: { regions: [{ ...region, id: region.id || 'region-1', shape: 'rect', ...patch }] } });
  return <div className="space-y-3">
    <div className="rounded-2xl border border-slate-200 bg-slate-50 p-2 text-center"><div className="relative inline-block max-w-full"><img src={question.interaction_config.imageUrl} alt="Chọn tâm vùng đáp án" className="max-w-full rounded-xl cursor-crosshair" onClick={(event) => { const rect = event.currentTarget.getBoundingClientRect(); const x = Math.max(0, Math.min(1 - region.width, (event.clientX - rect.left) / rect.width - region.width / 2)); const y = Math.max(0, Math.min(1 - region.height, (event.clientY - rect.top) / rect.height - region.height / 2)); setRegion({ x, y }); }} /><span className="absolute rounded-md border-2 border-emerald-500 bg-emerald-400/25 pointer-events-none" style={{ left: `${region.x * 100}%`, top: `${region.y * 100}%`, width: `${region.width * 100}%`, height: `${region.height * 100}%` }} /></div></div>
    <p className="text-[11px] text-slate-500">Nhấp lên ảnh để đặt tâm vùng đáp án đúng (khung xanh), rồi chỉnh kích thước bên dưới.</p>
    <div className="grid grid-cols-2 gap-4"><label className="text-xs font-bold text-slate-700">Chiều rộng vùng <span className="font-medium text-slate-400">{Math.round(region.width * 100)}%</span><input type="range" min="0.05" max="1" step="0.01" value={region.width} onChange={(event) => setRegion({ width: Number(event.target.value) })} className="mt-1 w-full accent-brand-600" /></label><label className="text-xs font-bold text-slate-700">Chiều cao vùng <span className="font-medium text-slate-400">{Math.round(region.height * 100)}%</span><input type="range" min="0.05" max="1" step="0.01" value={region.height} onChange={(event) => setRegion({ height: Number(event.target.value) })} className="mt-1 w-full accent-brand-600" /></label></div>
  </div>;
}

const CODE_LANGUAGE_CHOICES = [
  ['javascript', 'JavaScript'], ['typescript', 'TypeScript'], ['python', 'Python'], ['java', 'Java'], ['c', 'C'], ['cpp', 'C++'], ['csharp', 'C#'], ['go', 'Go'], ['rust', 'Rust'], ['kotlin', 'Kotlin'],
] as const;

function CodeEditor({ question, answerOnly, update }: { question: QuestionDraft; answerOnly: boolean; update: Update }) {
  const [importMode, setImportMode] = useState<'replace' | 'append'>('replace');
  const [importMessage, setImportMessage] = useState('');
  const [importError, setImportError] = useState('');
  const languages: string[] = question.interaction_config.languages || [question.interaction_config.language || 'java'];
  const tests: CodeTestCaseDraft[] = question.grading_config.testCases || [{ stdin: '', expectedOutput: '', weight: 1, hidden: false }];
  const saveTests = (next: CodeTestCaseDraft[]) => update({ grading_config: { ...question.grading_config, mode: 'EXTERNAL', testCases: next } });
  const updateTest = (index: number, patch: Partial<CodeTestCaseDraft>) => saveTests(tests.map((testCase, current) => current === index ? { ...testCase, ...patch } : testCase));
  const downloadTemplate = () => {
    const url = URL.createObjectURL(new Blob(['﻿', CODE_TEST_CSV_TEMPLATE], { type: 'text/csv;charset=utf-8' }));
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
  const totalWeight = tests.reduce((sum, testCase) => sum + (Number(testCase.weight) || 0), 0);

  return <section className="space-y-4">
    <Notice tone="brand" icon={Info}>Học viên viết chương trình đọc dữ liệu từ <strong>stdin</strong> và in kết quả ra <strong>stdout</strong>. Bộ chấm chạy từng test case trong sandbox; điểm = tổng trọng số test đạt / tổng trọng số. Tối đa {MAX_CODE_TEST_CASES} test.</Notice>
    <fieldset disabled={answerOnly} className="space-y-2">
      <legend className="text-xs font-bold text-slate-700 mb-1.5">Ngôn ngữ cho phép</legend>
      <div className="flex flex-wrap gap-2">{CODE_LANGUAGE_CHOICES.map(([value, label]) => { const active = languages.includes(value); return <label key={value} className={`px-3 py-1.5 rounded-xl border text-xs font-bold cursor-pointer transition-colors flex items-center gap-1.5 ${active ? 'border-brand-300 bg-brand-50 text-brand-700' : 'border-slate-200 bg-white text-slate-500 hover:bg-slate-50'}`}><input type="checkbox" checked={active} onChange={(event) => update({ interaction_config: { ...question.interaction_config, languages: event.target.checked ? [...languages, value] : languages.filter((language) => language !== value) } })} className="sr-only" />{active && <Check className="w-3.5 h-3.5" />}{label}</label>; })}</div>
      <p className="text-[11px] text-slate-400">Chọn ít nhất một ngôn ngữ. Với Java/Kotlin, lớp hoặc tệp chính phải tên là <code className="font-mono">Main</code>.</p>
    </fieldset>
    <Field label="Mã khởi tạo (tùy chọn)" hint="Hiện sẵn trong ô làm bài khi học viên bắt đầu.">
      <textarea disabled={answerOnly} rows={5} value={question.interaction_config.starterCode || ''} onChange={(event) => update({ interaction_config: { ...question.interaction_config, starterCode: event.target.value } })} placeholder="// Mã hiện sẵn khi học viên bắt đầu" spellCheck={false} className={codeAreaClass} />
    </Field>
    <div className="rounded-2xl border border-slate-200/80 bg-white p-4 space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div><h3 className="text-xs font-black text-slate-800">Test case tự chấm <span className="font-bold text-slate-400">({tests.length}/{MAX_CODE_TEST_CASES} · tổng trọng số {totalWeight})</span></h3><p className="text-[11px] text-slate-400 mt-0.5">Giữ nguyên xuống dòng trong stdin và kết quả. Ô kết quả không được để trống.</p></div>
        <div className="flex gap-2"><button type="button" onClick={downloadTemplate} className="px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 flex items-center gap-1.5"><Download className="w-3.5 h-3.5" /> Mẫu CSV</button><button type="button" disabled={tests.length >= MAX_CODE_TEST_CASES} onClick={() => saveTests([...tests, { stdin: '', expectedOutput: '', weight: 1, hidden: false }])} className={btnSoft}><Plus className="w-3.5 h-3.5" /> Thêm test</button></div>
      </div>
      <div className="flex flex-wrap items-center gap-2 rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-600">
        <label className="flex items-center gap-1.5">Nhập CSV sẽ<select value={importMode} onChange={(event) => setImportMode(event.target.value as 'replace' | 'append')} className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-semibold"><option value="replace">thay toàn bộ test</option><option value="append">thêm vào test hiện có</option></select></label>
        <label className="px-3 py-1.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white font-bold cursor-pointer flex items-center gap-1.5"><FileUp className="w-3.5 h-3.5" /> Chọn file CSV<input type="file" accept=".csv,text/csv" className="sr-only" onChange={(event) => { void importCsv(event.target.files?.[0]); event.currentTarget.value = ''; }} /></label>
        <span className="text-slate-400">Cột: stdin, expectedOutput, weight, hidden</span>
      </div>
      {importError && <p role="alert" className="text-xs text-rose-600 font-semibold">{importError}</p>}{importMessage && <p role="status" className="text-xs text-emerald-700 font-semibold">{importMessage}</p>}
      <div className="space-y-3">{tests.map((testCase, index) => <div key={index} className={`rounded-2xl border p-3 space-y-2 ${testCase.hidden ? 'border-violet-200 bg-violet-50/40' : 'border-slate-200/80 bg-slate-50/40'}`}>
        <div className="flex justify-between items-center"><strong className="text-xs text-slate-800 flex items-center gap-2">Test {index + 1}{testCase.hidden && <span className="px-2 py-0.5 rounded-full bg-violet-100 text-violet-700 text-[10px] font-bold">Ẩn</span>}</strong>{tests.length > 1 && <button type="button" aria-label={`Xóa test ${index + 1}`} onClick={() => saveTests(tests.filter((_, current) => current !== index))} className={iconBtnDanger}><Trash2 className="w-4 h-4" /></button>}</div>
        <div className="grid sm:grid-cols-2 gap-2"><label className="text-[11px] font-bold text-slate-600">Dữ liệu vào (stdin)<textarea rows={3} value={testCase.stdin ?? ''} onChange={(event) => updateTest(index, { stdin: event.target.value })} placeholder="Ví dụ: 2 3" spellCheck={false} className={`${codeAreaClass} mt-1`} /></label><label className="text-[11px] font-bold text-slate-600">Kết quả mong đợi (stdout)<textarea rows={3} value={testCase.expectedOutput ?? ''} onChange={(event) => updateTest(index, { expectedOutput: event.target.value })} placeholder="Ví dụ: 5" spellCheck={false} className={`${codeAreaClass} mt-1`} /></label></div>
        <div className="flex flex-wrap items-end gap-4"><label className="block w-28 text-[11px] font-bold text-slate-600">Trọng số<input type="number" min="0.01" step="any" value={testCase.weight ?? 1} onChange={(event) => updateTest(index, { weight: Number(event.target.value) })} className={`${compactFieldClass} mt-1`} /></label><CheckChip checked={Boolean(testCase.hidden)} onChange={(checked) => updateTest(index, { hidden: checked })} label="Test ẩn (không hiện dữ liệu cho học viên)" /></div>
      </div>)}</div>
    </div>
  </section>;
}

function NumberField({ label, value, disabled, onChange }: { label: string; value: number; disabled?: boolean; onChange: (value: number) => void }) {
  return <Field label={label}><input type="number" disabled={disabled} value={value} onChange={(event) => onChange(Number(event.target.value))} className={compactFieldClass} /></Field>;
}
