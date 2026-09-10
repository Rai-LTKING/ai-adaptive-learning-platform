/**
 * Tiện ích đọc và phân tích file CSV danh sách sinh viên
 * - Hỗ trợ lọc cột MSSV không phân biệt hoa thường (MSSV, mssv, Mssv, Mã SV, Mã sinh viên, student_code, student_id...)
 * - Nhận diện định dạng phân cách: dấu phẩy (,), dấu chấm phẩy (;), tab (\t)
 * - Tự động trích xuất các mã số sinh viên hợp lệ, loại bỏ dòng trống và trùng lặp
 */

export interface CsvParseResult {
  validCodes: string[];
  totalRows: number;
  detectedColumnName: string | null;
  detectedColumnIndex: number;
  headers: string[];
  sampleRows: string[][];
  error?: string;
}

// Danh sách các từ khóa nhận diện cột MSSV (chuẩn hóa không dấu, chữ thường)
const MSSV_COLUMN_KEYWORDS = [
  'mssv',
  'masv',
  'ma sv',
  'ma_sv',
  'ma so sv',
  'ma_so_sv',
  'ma sinh vien',
  'ma_sinh_vien',
  'ma so sinh vien',
  'ma_so_sinh_vien',
  'student_code',
  'studentcode',
  'student code',
  'student_id',
  'studentid',
  'student id',
  'code',
  'mssv_code',
];

/**
 * Chuẩn hóa chuỗi (bỏ dấu tiếng Việt, viết thường, loại bỏ ký tự lạ) để so sánh
 */
function normalizeText(str: string): string {
  return str
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, ' ')
    .trim();
}

/**
 * Tách một dòng CSV thành các cột, xử lý an toàn trường hợp cột có dấu ngoặc kép chứa ký tự phân cách
 */
function parseCsvLine(line: string, delimiter: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (char === '"') {
      // Đảo cờ khi gặp dấu ngoặc kép
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++; // Bỏ qua dấu ngoặc kép thoát
      } else {
        inQuotes = !inQuotes;
      }
    } else if (char === delimiter && !inQuotes) {
      result.push(current.trim().replace(/^"(.*)"$/, '$1').trim());
      current = '';
    } else {
      current += char;
    }
  }
  result.push(current.trim().replace(/^"(.*)"$/, '$1').trim());
  return result;
}

/**
 * Phân tích nội dung CSV và lọc danh sách MSSV hợp lệ
 */
export function parseStudentCodesFromCsv(csvContent: string): CsvParseResult {
  if (!csvContent || !csvContent.trim()) {
    return {
      validCodes: [],
      totalRows: 0,
      detectedColumnName: null,
      detectedColumnIndex: -1,
      headers: [],
      sampleRows: [],
      error: 'Nội dung file CSV rỗng hoặc không có dữ liệu.',
    };
  }

  // Tách dòng
  const rawLines = csvContent.split(/\r\n|\n|\r/);
  const lines = rawLines.map((l) => l.trim()).filter((l) => l.length > 0);

  if (lines.length === 0) {
    return {
      validCodes: [],
      totalRows: 0,
      detectedColumnName: null,
      detectedColumnIndex: -1,
      headers: [],
      sampleRows: [],
      error: 'File CSV không chứa dòng dữ liệu nào.',
    };
  }

  // Nhận diện dấu phân cách từ dòng đầu tiên (chấm phẩy, tab, hoặc phẩy)
  const firstLine = lines[0];
  const countComma = (firstLine.match(/,/g) || []).length;
  const countSemicolon = (firstLine.match(/;/g) || []).length;
  const countTab = (firstLine.match(/\t/g) || []).length;

  let delimiter = ',';
  if (countSemicolon > countComma && countSemicolon > countTab) {
    delimiter = ';';
  } else if (countTab > countComma && countTab > countSemicolon) {
    delimiter = '\t';
  }

  // Parse dòng đầu tiên để lấy danh sách header
  const rawHeaders = parseCsvLine(lines[0], delimiter);
  const headers = rawHeaders.map((h) => h.replace(/^\uFEFF/, '').trim()); // Xóa BOM nếu có

  let targetColIndex = -1;
  let detectedColumnName: string | null = null;

  // Bước 1: Tìm cột khớp với các từ khóa MSSV trong header
  for (let i = 0; i < headers.length; i++) {
    const norm = normalizeText(headers[i]);
    const isMatch = MSSV_COLUMN_KEYWORDS.some((kw) => {
      return norm === kw || norm.startsWith(`${kw} `) || norm.endsWith(` ${kw}`) || norm.includes(` ${kw} `);
    });

    if (isMatch) {
      targetColIndex = i;
      detectedColumnName = headers[i];
      break;
    }
  }

  // Bước 2: Nếu chưa tìm thấy theo header, quét các dòng dữ liệu để suy đoán cột chứa mã sinh viên (chuỗi số 7-10 ký tự)
  if (targetColIndex === -1) {
    const colMatches: number[] = new Array(headers.length).fill(0);
    const inspectRows = lines.slice(1, Math.min(lines.length, 15));

    for (const rowLine of inspectRows) {
      const cols = parseCsvLine(rowLine, delimiter);
      cols.forEach((val, idx) => {
        const clean = val.replace(/['"]/g, '').trim();
        // Kiểm tra xem giá trị có khớp định dạng mã sinh viên (chữ số từ 7-10 ký tự, VD 22692271, 26928566)
        if (/^\d{7,10}$/.test(clean)) {
          colMatches[idx] = (colMatches[idx] || 0) + 1;
        }
      });
    }

    let maxMatch = 0;
    let bestIndex = -1;
    colMatches.forEach((count, idx) => {
      if (count > maxMatch) {
        maxMatch = count;
        bestIndex = idx;
      }
    });

    if (bestIndex !== -1 && maxMatch > 0) {
      targetColIndex = bestIndex;
      detectedColumnName = headers[bestIndex] || `Cột ${bestIndex + 1}`;
    }
  }

  // Bước 3: Nếu file chỉ có 1 cột duy nhất
  if (targetColIndex === -1 && headers.length === 1) {
    targetColIndex = 0;
    detectedColumnName = headers[0];
  }

  if (targetColIndex === -1) {
    return {
      validCodes: [],
      totalRows: lines.length - 1,
      detectedColumnName: null,
      detectedColumnIndex: -1,
      headers,
      sampleRows: lines.slice(1, 4).map((l) => parseCsvLine(l, delimiter)),
      error: `Không thể tìm thấy cột Mã số sinh viên (MSSV) trong file CSV. Các cột hiện có: [${headers.join(', ')}]. Vui lòng đặt tên cột là "MSSV", "Mã SV" hoặc "student_code".`,
    };
  }

  // Xác định dòng bắt đầu đọc dữ liệu: nếu dòng đầu chứa chuỗi số 8 chữ số thì dòng đầu là dữ liệu, ngược lại là header
  const isFirstRowPureData = /^\d{8}$/.test(headers[targetColIndex]);
  const startRowIndex = isFirstRowPureData ? 0 : 1;

  const validCodesSet = new Set<string>();
  const sampleRows: string[][] = [];

  for (let i = startRowIndex; i < lines.length; i++) {
    const cols = parseCsvLine(lines[i], delimiter);
    if (cols.length > targetColIndex) {
      const rawCode = cols[targetColIndex];
      const cleanCode = rawCode ? rawCode.trim().replace(/['"]/g, '') : '';

      // Tiêu chuẩn mã số sinh viên hợp lệ: độ dài từ 4 đến 20, không chứa dấu cách
      if (cleanCode && cleanCode.length >= 4 && cleanCode.length <= 25 && !cleanCode.includes(' ')) {
        const normCode = normalizeText(cleanCode);
        // Đảm bảo không phải là dòng tiêu đề lặp lại
        if (!MSSV_COLUMN_KEYWORDS.includes(normCode)) {
          validCodesSet.add(cleanCode);
        }
      }
    }

    if (sampleRows.length < 5 && i >= startRowIndex) {
      sampleRows.push(cols);
    }
  }

  const validCodes = Array.from(validCodesSet);

  return {
    validCodes,
    totalRows: lines.length - startRowIndex,
    detectedColumnName: detectedColumnName || `Cột ${targetColIndex + 1}`,
    detectedColumnIndex: targetColIndex,
    headers,
    sampleRows,
    error:
      validCodes.length === 0
        ? `Không tìm thấy mã số sinh viên hợp lệ nào trong cột "${detectedColumnName}". Vui lòng kiểm tra lại định dạng dữ liệu.`
        : undefined,
  };
}
