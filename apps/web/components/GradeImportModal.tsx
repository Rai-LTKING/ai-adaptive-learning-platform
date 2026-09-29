'use client';

import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  ArrowRightLeft,
  CheckCircle2,
  ClipboardCopy,
  ClipboardPaste,
  FileUp,
  Link2,
  Search,
  Sheet,
  UserX,
  X,
} from 'lucide-react';
import { ApiError, fetchApi } from '../lib/api';
import { useModal } from '../lib/modal-context';
import {
  buildGradebookTsv,
  buildImportPayload,
  buildImportPreview,
  columnLetter,
  IDENTITY_FIELD_LABELS,
  NEW_ASSESSMENT_TYPE_LABELS,
  newColumnTarget,
  parseSpreadsheetText,
  profileColumns,
  suggestImportConfig,
  type CellPreview,
  type ColumnKind,
  type ColumnProfile,
  type ColumnTarget,
  type GradebookAssessment,
  type GradebookStudent,
  type GradeImportConfig,
  type IdentityField,
  type MatchRule,
  type NewAssessmentType,
  type ParsedSheet,
  type RowPreview,
  type RowStatus,
} from '../lib/grade-import';

interface GradeImportModalProps {
  courseId: string;
  courseTitle?: string;
  assessments: GradebookAssessment[];
  students: GradebookStudent[];
  onClose: () => void;
  onImported: () => void;
}

type HeaderMode = 'auto' | 'yes' | 'no';
type FilterKey = 'all' | RowStatus | 'missing';

const STATUS_META: Record<RowStatus, { label: string; className: string }> = {
  ready: { label: 'Sẵn sàng', className: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  has_errors: { label: 'Có ô lỗi', className: 'bg-amber-50 text-amber-700 border-amber-200' },
  mismatch: { label: 'Lệch đối chiếu', className: 'bg-orange-50 text-orange-700 border-orange-200' },
  unchanged: { label: 'Không đổi', className: 'bg-slate-100 text-slate-600 border-slate-200' },
  not_found: { label: 'Không có trong lớp', className: 'bg-rose-50 text-rose-700 border-rose-200' },
  ambiguous: { label: 'Khóa bị trùng', className: 'bg-rose-50 text-rose-700 border-rose-200' },
  duplicate: { label: 'Lặp sinh viên', className: 'bg-rose-50 text-rose-700 border-rose-200' },
  empty_key: { label: 'Thiếu khóa', className: 'bg-slate-100 text-slate-500 border-slate-200' },
};

const STATUS_ORDER: RowStatus[] = ['ready', 'has_errors', 'mismatch', 'unchanged', 'not_found', 'ambiguous', 'duplicate', 'empty_key'];

const KIND_HINTS: Partial<Record<ColumnKind, string>> = {
  index: 'Số thứ tự',
  student_code: 'Mã số sinh viên',
  email: 'Email',
  full_name: 'Họ và tên',
  last_name: 'Họ đệm',
  first_name: 'Tên',
  class: 'Lớp',
  note: 'Ghi chú',
  computed: 'Cột tổng kết — hệ thống tự tính',
  score: 'Dữ liệu điểm',
};

const ASSESSMENT_TYPE_LABELS: Record<string, string> = {
  PRACTICE: 'Ôn tập',
  MIDTERM: 'Giữa kỳ',
  FINAL: 'Cuối kỳ',
};

const SAMPLE_PLACEHOLDER = [
  'STT\tMSSV\tHọ và tên\tTK1\tTK2\tGK\tCK',
  '1\t22692271\tNguyễn Văn An\t8,5\t9\t7\t8',
  '2\t22692272\tTrần Thị Bình\t7\t8\t6,5\t7,5',
].join('\n');

const selectClass =
  'w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500';

function columnOptionLabel(profile: ColumnProfile): string {
  return `${profile.letter} · ${profile.header}`;
}

function targetValue(target: ColumnTarget): string {
  if (target.kind === 'existing') return `existing:${target.assessmentId}`;
  return target.kind;
}

function formatScore(value: number | null): string {
  return value === null ? '' : String(value);
}

async function readTextFile(file: File): Promise<string> {
  const buffer = await file.arrayBuffer();
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  } catch {
    // CSV lưu bằng Excel không chọn "UTF-8" dùng bảng mã Windows tiếng Việt.
    return new TextDecoder('windows-1258').decode(buffer);
  }
}

function ScoreCell({ cell }: { cell: CellPreview }) {
  switch (cell.state) {
    case 'new':
      return <span className="inline-block px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 font-black">{formatScore(cell.score)}</span>;
    case 'changed':
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-brand-50 whitespace-nowrap">
          <span className="line-through text-slate-400">{formatScore(cell.previous)}</span>
          <ArrowRight className="w-3 h-3 text-brand-500" />
          <span className="font-black text-brand-700">{formatScore(cell.score)}</span>
        </span>
      );
    case 'same':
      return <span className="text-slate-400 font-semibold" title="Trùng với điểm hiện tại">{formatScore(cell.score)}</span>;
    case 'kept':
      return (
        <span className="inline-flex items-center gap-1 whitespace-nowrap" title={`Đã có điểm ${cell.previous}, không ghi đè bằng ${cell.score}`}>
          <span className="font-bold text-slate-600">{formatScore(cell.previous)}</span>
          <span className="text-[10px] font-bold text-slate-400">giữ</span>
        </span>
      );
    case 'invalid':
      return (
        <span className="inline-block px-2 py-0.5 rounded-md bg-rose-50 text-rose-700 font-bold border border-rose-200 max-w-[120px] truncate" title={cell.error}>
          {cell.raw}
        </span>
      );
    default:
      return (
        <span className="text-slate-300" title={cell.previous !== null ? `Ô trống — giữ điểm hiện tại ${cell.previous}` : 'Ô trống'}>
          {cell.previous !== null ? <span className="text-slate-400">({cell.previous})</span> : '—'}
        </span>
      );
  }
}

export default function GradeImportModal({ courseId, courseTitle, assessments, students, onClose, onImported }: GradeImportModalProps) {
  const { showAlert, showConfirm } = useModal();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [step, setStep] = useState<1 | 2>(1);
  const [rawText, setRawText] = useState('');
  const [headerMode, setHeaderMode] = useState<HeaderMode>('auto');
  const [config, setConfig] = useState<GradeImportConfig | null>(null);
  const [configSignature, setConfigSignature] = useState('');
  const [selection, setSelection] = useState<Record<number, boolean>>({});
  const [filter, setFilter] = useState<FilterKey>('all');
  const [query, setQuery] = useState('');
  const [copied, setCopied] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<{ message: string; details: string[] } | null>(null);

  const parsed = useMemo((): { sheet: ParsedSheet | null; error: string | null } => {
    if (!rawText.trim()) return { sheet: null, error: null };
    try {
      const hasHeader = headerMode === 'auto' ? undefined : headerMode === 'yes';
      return { sheet: parseSpreadsheetText(rawText, { hasHeader }), error: null };
    } catch (err: any) {
      return { sheet: null, error: err.message };
    }
  }, [rawText, headerMode]);
  const sheet = parsed.sheet;
  const profiles = useMemo(() => (sheet ? profileColumns(sheet) : []), [sheet]);

  const preview = useMemo(
    () => (sheet && config ? buildImportPreview(sheet, config, students, assessments) : null),
    [sheet, config, students, assessments],
  );

  const isSelected = (row: RowPreview) => row.selectable && (selection[row.line] ?? row.defaultSelected);

  const totals = { rows: 0, created: 0, updated: 0, newColumns: 0 };
  preview?.rows.forEach((row) => {
    if (!isSelected(row)) return;
    totals.rows += 1;
    row.cells.forEach((cell) => {
      if (cell.state === 'new') totals.created += 1;
      if (cell.state === 'changed') totals.updated += 1;
    });
  });
  totals.newColumns = preview ? preview.columns.filter((column) => column.target.kind === 'new').length : 0;
  const writes = totals.created + totals.updated;

  const visibleRows = useMemo(() => {
    if (!preview || filter === 'missing') return [];
    const q = query.trim().toLowerCase();
    return preview.rows.filter((row) => {
      if (filter !== 'all' && row.status !== filter) return false;
      if (!q) return true;
      return [row.keyRaw, row.verifyRaw, row.student?.full_name, row.student?.student_code]
        .some((value) => value?.toLowerCase().includes(q));
    });
  }, [preview, filter, query]);

  /** Đổi cách nhận diện sinh viên thì dòng ↔ sinh viên thay đổi, nên bỏ các lựa chọn dòng đã tick tay. */
  const updateConfig = (next: GradeImportConfig, identityChanged = false) => {
    setConfig(next);
    if (identityChanged) setSelection({});
    setSubmitError(null);
  };

  const goToMapping = () => {
    if (!sheet) return;
    // Quay lại bước 1 mà không đổi cấu trúc cột thì giữ nguyên phần ghép cột đã chỉnh tay.
    const signature = `${sheet.hasHeader}|${sheet.headers.join('\u0001')}`;
    if (!config || signature !== configSignature) {
      updateConfig(suggestImportConfig(sheet, profiles, assessments), true);
      setConfigSignature(signature);
    }
    setFilter('all');
    setQuery('');
    setStep(2);
  };

  const handleCopyTemplate = async () => {
    const decimalSeparator = (1.5).toLocaleString().includes(',') ? ',' : '.';
    try {
      await navigator.clipboard.writeText(buildGradebookTsv(students, assessments, decimalSeparator));
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      showAlert('Trình duyệt không cho phép sao chép tự động. Hãy dùng Ctrl+C trên bảng điểm.', 'error');
    }
  };

  const handleFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      showAlert('File quá lớn (tối đa 2 MB).', 'error');
      return;
    }
    setRawText(await readTextFile(file));
  };

  // --- Cấu hình nhận diện sinh viên ---------------------------------------------------------
  const setKeyColumn = (column: number) => {
    if (!config) return;
    const verify = config.verify ? { ...config.verify, columns: config.verify.columns.filter((c) => c !== column) } : null;
    updateConfig({ ...config, key: { ...config.key, columns: [column] }, verify: verify?.columns.length ? verify : null }, true);
  };
  const setKeyField = (field: IdentityField) => {
    if (!config) return;
    const verify = config.verify?.field === field
      ? { ...config.verify, field: (Object.keys(IDENTITY_FIELD_LABELS) as IdentityField[]).find((other) => other !== field)! }
      : config.verify;
    updateConfig({ ...config, key: { ...config.key, field }, verify }, true);
  };
  const setVerify = (verify: MatchRule | null) => {
    if (!config) return;
    updateConfig({ ...config, verify }, true);
  };
  const setVerifyColumn = (position: 0 | 1, value: string) => {
    if (!config) return;
    const current = config.verify?.columns ?? [];
    const next = [...current];
    if (value === '') next.splice(position, position === 0 ? next.length : 1);
    else next[position] = Number(value);
    const columns = next.filter((c, i) => Number.isInteger(c) && next.indexOf(c) === i);
    const defaultField: IdentityField = config.key.field === 'full_name' ? 'email' : 'full_name';
    setVerify(columns.length ? { columns, field: config.verify?.field ?? defaultField } : null);
  };

  // --- Liên kết cột điểm ----------------------------------------------------------------------
  const setTarget = (column: number, target: ColumnTarget) => {
    if (!config) return;
    const targets = [...config.targets];
    targets[column] = target;
    updateConfig({ ...config, targets });
  };
  const handleTargetSelect = (profile: ColumnProfile, value: string) => {
    if (value === 'ignore') setTarget(profile.index, { kind: 'ignore' });
    else if (value === 'new') setTarget(profile.index, newColumnTarget(profile));
    else setTarget(profile.index, { kind: 'existing', assessmentId: value.slice('existing:'.length) });
  };

  const identityColumns = new Set(config ? [...config.key.columns, ...(config.verify?.columns ?? [])] : []);
  const usedBy = new Map<string, number>();
  config?.targets.forEach((target, column) => {
    if (target.kind === 'existing' && !identityColumns.has(column)) usedBy.set(target.assessmentId, column);
  });

  // --- Chọn dòng -------------------------------------------------------------------------------
  const selectableVisible = visibleRows.filter((row) => row.selectable);
  const allVisibleSelected = selectableVisible.length > 0 && selectableVisible.every(isSelected);
  const toggleVisible = () => {
    const next = { ...selection };
    selectableVisible.forEach((row) => {
      next[row.line] = !allVisibleSelected;
    });
    setSelection(next);
  };

  const handleSubmit = async () => {
    if (!preview || !config) return;
    const payload = buildImportPayload(preview, config, isSelected);
    const parts = [`Ghi ${writes} điểm (${totals.created} mới, ${totals.updated} cập nhật) cho ${totals.rows} sinh viên`];
    if (totals.newColumns) parts.push(`tạo ${totals.newColumns} cột điểm mới`);
    const confirmed = await showConfirm({
      title: 'Xác nhận nhập điểm',
      message: `${parts.join(', ')} trên ma trận điểm. Tiếp tục?`,
      type: 'info',
      confirmText: 'Nhập điểm',
    });
    if (!confirmed) return;

    setSubmitting(true);
    setSubmitError(null);
    try {
      const res = await fetchApi(`/courses/${courseId}/grades/import`, { method: 'POST', body: JSON.stringify(payload) });
      onImported();
      onClose();
      showAlert(res.message || 'Nhập điểm thành công!', 'success');
    } catch (err: any) {
      const details = err instanceof ApiError && Array.isArray(err.details) ? (err.details as string[]) : [];
      setSubmitError({ message: err.message || 'Không thể nhập điểm.', details: details.slice(1) });
    } finally {
      setSubmitting(false);
    }
  };

  const canSubmit = Boolean(preview && !preview.configErrors.length && (writes > 0 || totals.newColumns > 0) && !submitting);

  return (
    <div className="fixed inset-0 z-[60] bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-0 sm:p-4">
      <div className="bg-white w-full h-full sm:h-[92vh] sm:max-w-7xl sm:rounded-3xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden animate-in fade-in zoom-in duration-150">
        {/* Header */}
        <div className="px-5 sm:px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center border border-emerald-200 shrink-0">
              <Sheet className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-black text-slate-900 truncate">
                Nhập điểm từ Excel
                {courseTitle && <span className="font-semibold text-slate-500"> · {courseTitle}</span>}
              </h3>
              <div className="flex items-center gap-2 text-[11px] font-bold mt-0.5">
                <span className={step === 1 ? 'text-brand-600' : 'text-slate-400'}>1. Dán dữ liệu</span>
                <ArrowRight className="w-3 h-3 text-slate-300" />
                <span className={step === 2 ? 'text-brand-600' : 'text-slate-400'}>2. Ghép cột & kiểm tra</span>
              </div>
            </div>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600 p-1.5 rounded-xl hover:bg-slate-100" aria-label="Đóng">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* ===================== STEP 1: PASTE ===================== */}
        {step === 1 && (
          <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5">
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              <div className="lg:col-span-2 space-y-2">
                <label htmlFor="grade-import-text" className="flex items-center gap-2 text-xs font-bold text-slate-700">
                  <ClipboardPaste className="w-4 h-4 text-brand-600" />
                  Dán vùng dữ liệu từ Excel / Google Sheets
                </label>
                <textarea
                  id="grade-import-text"
                  value={rawText}
                  onChange={(e) => setRawText(e.target.value)}
                  placeholder={SAMPLE_PLACEHOLDER}
                  spellCheck={false}
                  wrap="off"
                  className="w-full h-56 px-3.5 py-3 rounded-2xl border border-slate-200 bg-slate-50/60 font-mono text-xs leading-relaxed focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500 focus:bg-white resize-y"
                />
              </div>
              <div className="space-y-3 text-xs">
                <div className="p-4 rounded-2xl bg-brand-50/60 border border-brand-100 space-y-2 text-slate-700 leading-relaxed">
                  <p className="font-black text-brand-900">Cách làm</p>
                  <ol className="list-decimal pl-4 space-y-1">
                    <li>Trong Excel, bôi đen vùng điểm <strong>kèm dòng tiêu đề</strong> (MSSV, Họ tên, TK1, GK, CK...).</li>
                    <li>Nhấn <kbd className="px-1 py-0.5 rounded bg-white border border-slate-200 font-mono text-[10px]">Ctrl</kbd>+<kbd className="px-1 py-0.5 rounded bg-white border border-slate-200 font-mono text-[10px]">C</kbd>, rồi dán vào ô bên cạnh.</li>
                    <li>Bước sau hệ thống tự ghép cột và đối chiếu sinh viên để bạn kiểm tra trước khi ghi.</li>
                  </ol>
                </div>
                <button
                  type="button"
                  onClick={handleCopyTemplate}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 hover:border-brand-300 hover:bg-brand-50 text-slate-700 font-bold flex items-center gap-2 transition-colors"
                >
                  {copied ? <CheckCircle2 className="w-4 h-4 text-emerald-600" /> : <ClipboardCopy className="w-4 h-4 text-brand-600" />}
                  <span className="text-left">
                    {copied ? 'Đã sao chép — mở Excel và dán (Ctrl+V)' : `Sao chép danh sách lớp (${students.length} SV) làm mẫu`}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 hover:border-brand-300 hover:bg-brand-50 text-slate-700 font-bold flex items-center gap-2 transition-colors"
                >
                  <FileUp className="w-4 h-4 text-brand-600" />
                  Hoặc chọn file CSV
                </button>
                <input ref={fileInputRef} type="file" accept=".csv,.tsv,.txt,text/csv,text/plain" className="hidden" onChange={handleFile} />
              </div>
            </div>

            {parsed.error && (
              <div className="p-3 bg-rose-50 text-rose-700 text-xs font-semibold rounded-2xl border border-rose-200 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                {parsed.error}
              </div>
            )}

            {sheet && (
              <div className="rounded-2xl border border-slate-200 overflow-hidden">
                <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <span className="font-bold text-slate-700">
                    Nhận được <strong className="text-brand-700">{sheet.rows.length}</strong> dòng × <strong className="text-brand-700">{sheet.headers.length}</strong> cột
                  </span>
                  <label className="flex items-center gap-2 text-slate-600 font-semibold">
                    Dòng đầu tiên:
                    <select value={headerMode} onChange={(e) => setHeaderMode(e.target.value as HeaderMode)} className="px-2 py-1 rounded-lg border border-slate-200 bg-white text-xs font-semibold">
                      <option value="auto">Tự nhận diện ({sheet.hasHeader ? 'tiêu đề' : 'dữ liệu'})</option>
                      <option value="yes">Là dòng tiêu đề</option>
                      <option value="no">Là dữ liệu</option>
                    </select>
                  </label>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-white text-slate-500">
                      <tr>
                        <th className="px-3 py-2 text-left font-bold w-12">Dòng</th>
                        {profiles.map((profile) => (
                          <th key={profile.index} className="px-3 py-2 text-left font-bold whitespace-nowrap">
                            <span className="text-slate-400 font-mono mr-1">{profile.letter}</span>
                            <span className="text-slate-800">{profile.header}</span>
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {sheet.rows.slice(0, 5).map((row) => (
                        <tr key={row.line}>
                          <td className="px-3 py-1.5 text-slate-400 font-mono">{row.line}</td>
                          {row.cells.map((cell, index) => (
                            <td key={index} className="px-3 py-1.5 text-slate-700 whitespace-nowrap max-w-[220px] truncate">{cell}</td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {sheet.rows.length > 5 && (
                  <div className="px-4 py-2 text-[11px] text-slate-400 border-t border-slate-100">… và {sheet.rows.length - 5} dòng khác</div>
                )}
              </div>
            )}
          </div>
        )}

        {/* ===================== STEP 2: MAP & VERIFY ===================== */}
        {step === 2 && sheet && config && preview && (
          <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5">
            <div className="grid grid-cols-1 xl:grid-cols-5 gap-4">
              {/* Identity */}
              <section className="xl:col-span-2 rounded-2xl border border-slate-200 p-4 space-y-4">
                <div>
                  <h4 className="text-sm font-black text-slate-900 flex items-center gap-2">
                    <ArrowRightLeft className="w-4 h-4 text-brand-600" />
                    Nhận diện sinh viên
                  </h4>
                  <p className="text-[11px] text-slate-500 mt-0.5">Mỗi dòng được khớp với một sinh viên trong lớp theo cột khóa.</p>
                </div>

                <div className="space-y-1.5">
                  <span className="block text-[11px] font-bold text-slate-600 uppercase tracking-wider">Cột khóa</span>
                  <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
                    <select aria-label="Cột khóa trong dữ liệu" value={config.key.columns[0] ?? ''} onChange={(e) => setKeyColumn(Number(e.target.value))} className={selectClass}>
                      {profiles.map((profile) => (
                        <option key={profile.index} value={profile.index}>{columnOptionLabel(profile)}</option>
                      ))}
                    </select>
                    <span className="text-[11px] font-bold text-slate-400">khớp với</span>
                    <select aria-label="Trường khóa trên hệ thống" value={config.key.field} onChange={(e) => setKeyField(e.target.value as IdentityField)} className={selectClass}>
                      {(Object.keys(IDENTITY_FIELD_LABELS) as IdentityField[]).map((field) => (
                        <option key={field} value={field}>{IDENTITY_FIELD_LABELS[field]}</option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <span className="block text-[11px] font-bold text-slate-600 uppercase tracking-wider">Đối chiếu thêm (khuyến nghị)</span>
                  <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
                    <div className="space-y-1.5">
                      <select aria-label="Cột đối chiếu" value={config.verify?.columns[0] ?? ''} onChange={(e) => setVerifyColumn(0, e.target.value)} className={selectClass}>
                        <option value="">Không đối chiếu</option>
                        {profiles.filter((profile) => !config.key.columns.includes(profile.index)).map((profile) => (
                          <option key={profile.index} value={profile.index}>{columnOptionLabel(profile)}</option>
                        ))}
                      </select>
                      {config.verify && (
                        <select aria-label="Ghép thêm cột đối chiếu" value={config.verify.columns[1] ?? ''} onChange={(e) => setVerifyColumn(1, e.target.value)} className={`${selectClass} text-slate-500`}>
                          <option value="">+ Ghép thêm cột (VD: Họ đệm + Tên)</option>
                          {profiles
                            .filter((profile) => !config.key.columns.includes(profile.index) && profile.index !== config.verify!.columns[0])
                            .map((profile) => (
                              <option key={profile.index} value={profile.index}>+ {columnOptionLabel(profile)}</option>
                            ))}
                        </select>
                      )}
                    </div>
                    <span className="text-[11px] font-bold text-slate-400">phải trùng</span>
                    <select
                      aria-label="Trường đối chiếu trên hệ thống"
                      value={config.verify?.field ?? 'full_name'}
                      disabled={!config.verify}
                      onChange={(e) => config.verify && setVerify({ ...config.verify, field: e.target.value as IdentityField })}
                      className={`${selectClass} disabled:bg-slate-50 disabled:text-slate-400 self-start`}
                    >
                      {(Object.keys(IDENTITY_FIELD_LABELS) as IdentityField[])
                        .filter((field) => field !== config.key.field)
                        .map((field) => (
                          <option key={field} value={field}>{IDENTITY_FIELD_LABELS[field]}</option>
                        ))}
                    </select>
                  </div>
                  <p className="text-[11px] text-slate-500 leading-relaxed">
                    Dòng có khóa khớp nhưng cột đối chiếu khác (VD: đúng MSSV nhưng sai họ tên) sẽ được đánh dấu <strong className="text-orange-700">Lệch đối chiếu</strong> và không tự nhập.
                    So sánh họ tên không phân biệt dấu, hoa thường; cột chỉ có “Tên” cũng được chấp nhận.
                  </p>
                </div>

                <label className="flex items-start gap-2.5 p-3 rounded-xl bg-slate-50 border border-slate-100 text-xs cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.overwrite}
                    onChange={(e) => updateConfig({ ...config, overwrite: e.target.checked })}
                    className="mt-0.5 accent-brand-600"
                  />
                  <span>
                    <span className="font-bold text-slate-800 block">Ghi đè điểm đã có</span>
                    <span className="text-slate-500">Bỏ chọn để chỉ điền vào các ô chưa có điểm trên ma trận.</span>
                  </span>
                </label>
              </section>

              {/* Column mapping */}
              <section className="xl:col-span-3 rounded-2xl border border-slate-200 p-4 space-y-3 min-w-0">
                <div>
                  <h4 className="text-sm font-black text-slate-900 flex items-center gap-2">
                    <Link2 className="w-4 h-4 text-brand-600" />
                    Liên kết cột dữ liệu với cột trên ma trận điểm
                  </h4>
                  <p className="text-[11px] text-slate-500 mt-0.5">Hệ thống tự ghép theo tên tiêu đề (TK1, GK, CK...). Kiểm tra và chỉnh lại nếu cần.</p>
                </div>
                <div className="divide-y divide-slate-100 border border-slate-100 rounded-xl">
                  {profiles.map((profile) => {
                    const target = config.targets[profile.index] ?? { kind: 'ignore' };
                    const isIdentity = identityColumns.has(profile.index);
                    const hint = KIND_HINTS[profile.kind];
                    return (
                      <div key={profile.index} className="p-3 grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] gap-2 md:gap-4 items-start">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="w-6 h-6 shrink-0 rounded-md bg-slate-100 text-slate-500 font-mono text-[11px] font-bold flex items-center justify-center">{profile.letter}</span>
                            <span className="font-bold text-slate-900 text-xs truncate" title={profile.header}>{profile.header}</span>
                            {hint && <span className="text-[10px] font-semibold text-slate-400 whitespace-nowrap">· {hint}</span>}
                          </div>
                          <div className="text-[11px] text-slate-500 truncate mt-1 pl-8" title={profile.samples.join(', ')}>
                            {profile.samples.length ? profile.samples.join(' · ') : <span className="italic text-slate-400">Cột trống</span>}
                          </div>
                        </div>
                        {isIdentity ? (
                          <div className="px-3 py-2 rounded-xl bg-brand-50 border border-brand-100 text-[11px] font-bold text-brand-700">
                            Dùng để {config.key.columns.includes(profile.index) ? 'nhận diện sinh viên' : 'đối chiếu'}
                          </div>
                        ) : (
                          <div className="space-y-2">
                            <select
                              aria-label={`Liên kết cột ${profile.header}`}
                              value={targetValue(target)}
                              onChange={(e) => handleTargetSelect(profile, e.target.value)}
                              className={`${selectClass} ${target.kind === 'ignore' ? 'text-slate-400' : 'text-slate-900 border-brand-300 bg-brand-50/40'}`}
                            >
                              <option value="ignore">— Bỏ qua cột này —</option>
                              {assessments.length > 0 && (
                                <optgroup label="Cột điểm trên ma trận">
                                  {assessments.map((assessment) => {
                                    const owner = usedBy.get(assessment.id);
                                    const takenElsewhere = owner !== undefined && owner !== profile.index;
                                    const typeLabel = ASSESSMENT_TYPE_LABELS[assessment.type] ?? 'Thường kỳ';
                                    return (
                                      <option key={assessment.id} value={`existing:${assessment.id}`} disabled={takenElsewhere}>
                                        {assessment.title} · {typeLabel} · /{assessment.max_score}
                                        {assessment.quiz_id ? ' · Quiz' : assessment.assignment_id ? ' · Bài tập' : ''}
                                        {takenElsewhere ? ` (đang dùng cho cột ${columnLetter(owner!)})` : ''}
                                      </option>
                                    );
                                  })}
                                </optgroup>
                              )}
                              <option value="new">+ Tạo cột điểm mới</option>
                            </select>
                            {target.kind === 'new' && (
                              <div className="grid grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_76px] gap-2">
                                <input
                                  aria-label="Tên cột điểm mới"
                                  value={target.title}
                                  onChange={(e) => setTarget(profile.index, { ...target, title: e.target.value })}
                                  className={selectClass}
                                  placeholder="Tên cột điểm"
                                />
                                <select
                                  aria-label="Loại cột điểm mới"
                                  value={target.type}
                                  onChange={(e) => setTarget(profile.index, { ...target, type: e.target.value as NewAssessmentType })}
                                  className={selectClass}
                                >
                                  {(Object.keys(NEW_ASSESSMENT_TYPE_LABELS) as NewAssessmentType[]).map((type) => (
                                    <option key={type} value={type}>{NEW_ASSESSMENT_TYPE_LABELS[type]}</option>
                                  ))}
                                </select>
                                <input
                                  aria-label="Thang điểm tối đa"
                                  type="number"
                                  min={1}
                                  max={100}
                                  value={target.maxScore}
                                  onChange={(e) => setTarget(profile.index, { ...target, maxScore: Number(e.target.value) })}
                                  className={selectClass}
                                  title="Thang điểm tối đa"
                                />
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            </div>

            {(preview.configErrors.length > 0 || preview.warnings.length > 0) && (
              <div className="space-y-2">
                {preview.configErrors.map((message) => (
                  <div key={message} className="p-3 bg-rose-50 text-rose-700 text-xs font-semibold rounded-xl border border-rose-200 flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-px" />
                    {message}
                  </div>
                ))}
                {preview.warnings.map((message) => (
                  <div key={message} className="p-3 bg-amber-50 text-amber-800 text-xs font-semibold rounded-xl border border-amber-200 flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-px" />
                    {message}
                  </div>
                ))}
              </div>
            )}

            {/* Verification results */}
            <section className="rounded-2xl border border-slate-200 overflow-hidden">
              <div className="p-4 border-b border-slate-100 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => setFilter('all')}
                    className={`px-3 py-1.5 rounded-full text-[11px] font-bold border transition-colors ${filter === 'all' ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'}`}
                  >
                    Tất cả · {preview.rows.length}
                  </button>
                  {STATUS_ORDER.filter((status) => preview.counts[status] > 0).map((status) => (
                    <button
                      key={status}
                      type="button"
                      onClick={() => setFilter(status)}
                      className={`px-3 py-1.5 rounded-full text-[11px] font-bold border transition-colors ${filter === status ? 'ring-2 ring-offset-1 ring-slate-300' : ''} ${STATUS_META[status].className}`}
                    >
                      {STATUS_META[status].label} · {preview.counts[status]}
                    </button>
                  ))}
                  {preview.missingStudents.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setFilter('missing')}
                      className={`px-3 py-1.5 rounded-full text-[11px] font-bold border bg-white text-slate-600 border-dashed border-slate-300 flex items-center gap-1 ${filter === 'missing' ? 'ring-2 ring-offset-1 ring-slate-300' : ''}`}
                    >
                      <UserX className="w-3 h-3" />
                      SV lớp không có trong dữ liệu · {preview.missingStudents.length}
                    </button>
                  )}
                </div>
                {filter !== 'missing' && (
                  <div className="relative w-full lg:w-60 shrink-0">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      placeholder="Tìm MSSV, họ tên..."
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500"
                    />
                  </div>
                )}
              </div>

              {filter === 'missing' ? (
                <div className="p-4">
                  <p className="text-[11px] text-slate-500 mb-3">Các sinh viên này có trong lớp nhưng không khớp với dòng nào trong dữ liệu dán — điểm của họ giữ nguyên.</p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                    {preview.missingStudents.map((student) => (
                      <div key={student.student_id} className="px-3 py-2 rounded-xl border border-slate-100 bg-slate-50 text-xs">
                        <span className="font-bold text-slate-800 block truncate">{student.full_name}</span>
                        <span className="text-[11px] text-slate-500 font-mono">{student.student_code || student.email}</span>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="overflow-x-auto max-h-[55vh]">
                  <table className="w-full text-xs border-separate border-spacing-0">
                    <thead className="bg-slate-50 text-slate-600 text-[11px] sticky top-0 z-10">
                      <tr>
                        <th className="px-3 py-2.5 border-b border-slate-200 w-10 text-center">
                          <input
                            type="checkbox"
                            aria-label="Chọn tất cả dòng đang hiển thị"
                            checked={allVisibleSelected}
                            disabled={!selectableVisible.length}
                            onChange={toggleVisible}
                            className="accent-brand-600"
                          />
                        </th>
                        <th className="px-2 py-2.5 border-b border-slate-200 text-left font-bold w-12">Dòng</th>
                        <th className="px-3 py-2.5 border-b border-slate-200 text-left font-bold min-w-[180px]">Trạng thái</th>
                        <th className="px-3 py-2.5 border-b border-slate-200 text-left font-bold min-w-[160px]">Dữ liệu dán</th>
                        <th className="px-3 py-2.5 border-b border-slate-200 text-left font-bold min-w-[180px]">Sinh viên trên hệ thống</th>
                        {preview.columns.map((column) => (
                          <th key={column.column} className="px-3 py-2.5 border-b border-slate-200 text-center font-bold min-w-[110px]">
                            <div className="text-slate-400 font-mono text-[10px] truncate" title={column.header}>{columnLetter(column.column)} · {column.header}</div>
                            <div className="text-slate-900 truncate max-w-[160px] mx-auto" title={column.title}>
                              {column.target.kind === 'new' && <span className="text-emerald-600">+ </span>}
                              {column.title || '(chưa đặt tên)'}
                              <span className="text-slate-400 font-normal"> /{column.maxScore}</span>
                            </div>
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {visibleRows.length === 0 ? (
                        <tr>
                          <td colSpan={5 + preview.columns.length} className="py-12 text-center text-slate-400 font-medium">Không có dòng nào.</td>
                        </tr>
                      ) : (
                        visibleRows.map((row) => {
                          const selected = isSelected(row);
                          return (
                            <tr key={row.line} className={`${selected ? 'bg-white' : 'bg-slate-50/60'} hover:bg-brand-50/30`}>
                              <td className="px-3 py-2 border-b border-slate-100 text-center">
                                <input
                                  type="checkbox"
                                  aria-label={`Chọn dòng ${row.line}`}
                                  checked={selected}
                                  disabled={!row.selectable}
                                  onChange={(e) => setSelection({ ...selection, [row.line]: e.target.checked })}
                                  className="accent-brand-600 disabled:opacity-30"
                                />
                              </td>
                              <td className="px-2 py-2 border-b border-slate-100 text-slate-400 font-mono">{row.line}</td>
                              <td className="px-3 py-2 border-b border-slate-100">
                                <span className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold border whitespace-nowrap ${STATUS_META[row.status].className}`}>
                                  {STATUS_META[row.status].label}
                                </span>
                                {row.issues.map((issue) => (
                                  <div key={issue} className="text-[10px] text-slate-500 mt-1 leading-snug max-w-[260px]">{issue}</div>
                                ))}
                              </td>
                              <td className="px-3 py-2 border-b border-slate-100">
                                <div className="font-mono font-bold text-slate-800">{row.keyRaw || '—'}</div>
                                {row.verifyRaw && <div className="text-[11px] text-slate-500 truncate max-w-[200px]">{row.verifyRaw}</div>}
                              </td>
                              <td className="px-3 py-2 border-b border-slate-100">
                                {row.student ? (
                                  <>
                                    <div className="font-bold text-slate-900 truncate max-w-[220px]">{row.student.full_name}</div>
                                    <div className="text-[11px] text-slate-500 font-mono">{row.student.student_code || row.student.email}</div>
                                  </>
                                ) : (
                                  <span className="text-slate-300">—</span>
                                )}
                              </td>
                              {row.cells.map((cell, index) => (
                                <td key={index} className="px-3 py-2 border-b border-slate-100 text-center">
                                  <ScoreCell cell={cell} />
                                </td>
                              ))}
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            {submitError && (
              <div className="p-3 bg-rose-50 text-rose-700 text-xs font-semibold rounded-xl border border-rose-200 space-y-1">
                <div className="flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  {submitError.message}
                </div>
                {submitError.details.map((detail) => (
                  <div key={detail} className="pl-6">{detail}</div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Footer */}
        <div className="px-5 sm:px-6 py-4 border-t border-slate-100 bg-slate-50/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
          {step === 1 ? (
            <>
              <span className="text-[11px] text-slate-500">Dữ liệu chỉ được ghi sau khi bạn kiểm tra và xác nhận ở bước 2.</span>
              <div className="flex items-center justify-end gap-3">
                <button type="button" onClick={onClose} className="px-4 py-2.5 rounded-xl text-slate-600 hover:bg-slate-100 font-bold text-xs">
                  Hủy bỏ
                </button>
                <button
                  type="button"
                  onClick={goToMapping}
                  disabled={!sheet}
                  className="px-5 py-2.5 bg-brand-600 hover:bg-brand-700 text-white rounded-xl font-bold text-xs shadow-md shadow-brand-500/20 transition-all disabled:opacity-50 flex items-center gap-1.5"
                >
                  Tiếp tục
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </>
          ) : (
            <>
              <div className="text-xs text-slate-600">
                Sẽ ghi <strong className="text-slate-900">{writes}</strong> điểm
                (<span className="text-emerald-700 font-bold">{totals.created} mới</span>, <span className="text-brand-700 font-bold">{totals.updated} cập nhật</span>)
                cho <strong className="text-slate-900">{totals.rows}</strong> sinh viên
                {totals.newColumns > 0 && <>, tạo <strong className="text-emerald-700">{totals.newColumns}</strong> cột mới</>}
              </div>
              <div className="flex items-center justify-end gap-3">
                <button type="button" onClick={() => setStep(1)} className="px-4 py-2.5 rounded-xl text-slate-600 hover:bg-slate-100 font-bold text-xs flex items-center gap-1.5">
                  <ArrowLeft className="w-4 h-4" />
                  Dán lại
                </button>
                <button
                  type="button"
                  onClick={handleSubmit}
                  disabled={!canSubmit}
                  className="px-5 py-2.5 bg-brand-600 hover:bg-brand-700 text-white rounded-xl font-bold text-xs shadow-md shadow-brand-500/20 transition-all disabled:opacity-50 flex items-center gap-1.5"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  {submitting ? 'Đang nhập...' : 'Nhập điểm vào sổ'}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
