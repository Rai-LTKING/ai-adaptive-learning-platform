import { z } from 'zod';

export const GRADE_IMPORT_MAX_COLUMNS = 30;
export const GRADE_IMPORT_MAX_ROWS = 2000;

export const IMPORT_ASSESSMENT_TYPES = ['REGULAR', 'MIDTERM', 'FINAL', 'PRACTICE'] as const;
export type ImportAssessmentType = (typeof IMPORT_ASSESSMENT_TYPES)[number];

/** Cùng quy ước trọng số với cột điểm tự tạo từ Quiz (Thường kỳ 20 / Giữa kỳ 30 / Cuối kỳ 50 / Ôn tập 0). */
export const DEFAULT_WEIGHT_BY_TYPE: Record<ImportAssessmentType, number> = {
  REGULAR: 20,
  MIDTERM: 30,
  FINAL: 50,
  PRACTICE: 0,
};

const importColumnSchema = z
  .object({
    assessment_id: z.string().uuid().optional(),
    create: z
      .object({
        title: z.string().trim().min(2, 'Tên cột điểm mới tối thiểu 2 ký tự').max(200, 'Tên cột điểm mới tối đa 200 ký tự'),
        type: z.enum(IMPORT_ASSESSMENT_TYPES),
        max_score: z.number().min(1).max(100),
      })
      .optional(),
    scores: z
      .array(z.object({ student_id: z.string().uuid(), score: z.number().finite().min(0, 'Điểm không được âm') }))
      .max(GRADE_IMPORT_MAX_ROWS, `Mỗi cột chỉ nhập tối đa ${GRADE_IMPORT_MAX_ROWS} sinh viên`),
  })
  .refine((column) => Boolean(column.assessment_id) !== Boolean(column.create), {
    message: 'Mỗi cột nhập phải chọn đúng một cột điểm có sẵn hoặc tạo cột mới.',
  });

export const gradeImportSchema = z.object({
  overwrite: z.boolean().default(true),
  columns: z
    .array(importColumnSchema)
    .min(1, 'Chưa có cột điểm nào để nhập.')
    .max(GRADE_IMPORT_MAX_COLUMNS, `Mỗi lần chỉ nhập tối đa ${GRADE_IMPORT_MAX_COLUMNS} cột điểm.`),
});

export type GradeImportInput = z.infer<typeof gradeImportSchema>;

export interface GradeImportContext {
  assessments: ReadonlyArray<{ id: string; title: string; max_score: number }>;
  enrolledStudentIds: ReadonlySet<string>;
  /** Điểm hiện có, khóa `${assessment_id}:${student_id}`. */
  existingScores: ReadonlyMap<string, number>;
}

export interface PlannedScore {
  student_id: string;
  score: number;
}

export interface PlannedColumn {
  assessmentId: string | null;
  create: GradeImportInput['columns'][number]['create'] | null;
  creates: PlannedScore[];
  updates: PlannedScore[];
}

export interface GradeImportSummary {
  created: number;
  updated: number;
  unchanged: number;
  skipped_existing: number;
  new_assessments: number;
}

export interface GradeImportPlan {
  errors: string[];
  columns: PlannedColumn[];
  summary: GradeImportSummary;
}

export class GradeImportRejectedError extends Error {
  constructor(readonly errors: string[]) {
    super(errors[0] ?? 'Dữ liệu nhập điểm không hợp lệ.');
    this.name = 'GradeImportRejectedError';
  }
}

export function gradeKey(assessmentId: string, studentId: string): string {
  return `${assessmentId}:${studentId}`;
}

const MAX_LISTED_PROBLEMS = 5;

function listProblems(items: string[]): string {
  const shown = items.slice(0, MAX_LISTED_PROBLEMS).join(', ');
  return items.length > MAX_LISTED_PROBLEMS ? `${shown} và ${items.length - MAX_LISTED_PROBLEMS} mục khác` : shown;
}

/**
 * Kiểm tra toàn bộ yêu cầu nhập điểm và tính trước việc cần ghi (tạo mới / cập nhật / bỏ qua).
 * Có lỗi thì từ chối cả lô để sổ điểm không bị ghi dở dang.
 */
export function planGradeImport(input: GradeImportInput, context: GradeImportContext): GradeImportPlan {
  const errors: string[] = [];
  const assessmentsById = new Map(context.assessments.map((assessment) => [assessment.id, assessment]));
  const usedAssessments = new Set<string>();
  const notEnrolled = new Set<string>();
  const summary: GradeImportSummary = { created: 0, updated: 0, unchanged: 0, skipped_existing: 0, new_assessments: 0 };
  const columns: PlannedColumn[] = [];

  input.columns.forEach((column, columnIndex) => {
    const existing = column.assessment_id ? assessmentsById.get(column.assessment_id) : undefined;
    const label = existing ? `"${existing.title}"` : column.create ? `"${column.create.title}"` : `#${columnIndex + 1}`;

    if (column.assessment_id) {
      if (!existing) {
        errors.push(`Cột điểm ${label} không thuộc khóa học này.`);
        return;
      }
      if (usedAssessments.has(existing.id)) {
        errors.push(`Cột điểm ${label} được chọn nhiều lần trong cùng một lần nhập.`);
        return;
      }
      usedAssessments.add(existing.id);
    } else {
      summary.new_assessments += 1;
    }

    const maxScore = existing?.max_score ?? column.create!.max_score;
    const seen = new Set<string>();
    const duplicated: string[] = [];
    const overMax: string[] = [];
    const planned: PlannedColumn = { assessmentId: existing?.id ?? null, create: column.create ?? null, creates: [], updates: [] };

    for (const entry of column.scores) {
      if (seen.has(entry.student_id)) {
        duplicated.push(entry.student_id);
        continue;
      }
      seen.add(entry.student_id);
      if (!context.enrolledStudentIds.has(entry.student_id)) {
        notEnrolled.add(entry.student_id);
        continue;
      }
      if (entry.score > maxScore) {
        overMax.push(String(entry.score));
        continue;
      }
      const previous = existing ? context.existingScores.get(gradeKey(existing.id, entry.student_id)) : undefined;
      if (previous === undefined) {
        planned.creates.push(entry);
      } else if (previous === entry.score) {
        summary.unchanged += 1;
      } else if (!input.overwrite) {
        summary.skipped_existing += 1;
      } else {
        planned.updates.push(entry);
      }
    }

    if (duplicated.length) errors.push(`Cột điểm ${label} có ${duplicated.length} sinh viên bị lặp.`);
    if (overMax.length) errors.push(`Cột điểm ${label} có điểm vượt thang ${maxScore}: ${listProblems(overMax)}.`);
    summary.created += planned.creates.length;
    summary.updated += planned.updates.length;
    columns.push(planned);
  });

  if (notEnrolled.size) errors.push(`${notEnrolled.size} sinh viên không thuộc danh sách lớp của khóa học.`);

  return { errors, columns, summary };
}

/** Gom các ô cập nhật cùng giá trị để ghi bằng updateMany thay vì từng dòng. */
export function groupUpdatesByScore(updates: PlannedScore[]): Array<{ score: number; studentIds: string[] }> {
  const groups = new Map<number, string[]>();
  for (const update of updates) {
    const ids = groups.get(update.score) ?? [];
    ids.push(update.student_id);
    groups.set(update.score, ids);
  }
  return Array.from(groups, ([score, studentIds]) => ({ score, studentIds }));
}
