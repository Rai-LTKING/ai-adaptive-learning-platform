export interface QuizTemplateUploadErrorResponse {
  status: number;
  code: 'XML_FILE_TOO_LARGE' | 'INVALID_XML_UPLOAD';
  message: string;
}

export function classifyQuizTemplateUploadError(error: unknown): QuizTemplateUploadErrorResponse {
  const code = error && typeof error === 'object' && 'code' in error
    ? String((error as { code?: unknown }).code || '')
    : '';

  if (code === 'LIMIT_FILE_SIZE') {
    return {
      status: 413,
      code: 'XML_FILE_TOO_LARGE',
      message: 'Tệp XML vượt quá giới hạn 25 MB.',
    };
  }

  return {
    status: 400,
    code: 'INVALID_XML_UPLOAD',
    message: error instanceof Error && error.message
      ? error.message
      : 'Không thể tải tệp XML lên.',
  };
}
