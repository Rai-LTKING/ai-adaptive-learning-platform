import { ApiError } from '@/lib/api/errors';
import { useDevStore } from '@/stores/dev';

export const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Bản sao sâu để màn hình không sửa trực tiếp "cơ sở dữ liệu" mock. */
export function clone<T>(value: T): T {
  return value === undefined ? value : (JSON.parse(JSON.stringify(value)) as T);
}

/**
 * Trả dữ liệu mock theo kịch bản đang chọn trong Component Gallery:
 * slow → trễ 2,2s (thấy skeleton) · error → ném lỗi (thấy nút Thử lại) · empty → dữ liệu rỗng.
 */
export async function mockQuery<T>(make: () => T, empty?: () => T): Promise<T> {
  const scenario = useDevStore.getState().scenario;
  await wait(scenario === 'slow' ? 2200 : 380);
  if (scenario === 'error') throw new ApiError('Máy chủ đang bận (dữ liệu mô phỏng). Vui lòng thử lại.', 503, 'MOCK_ERROR');
  if (scenario === 'empty' && empty) return clone(empty());
  return clone(make());
}

/** Thao tác ghi trong chế độ mock (chỉ chịu ảnh hưởng của kịch bản lỗi/chậm). */
export async function mockMutation<T>(run: () => T): Promise<T> {
  const scenario = useDevStore.getState().scenario;
  await wait(scenario === 'slow' ? 1500 : 300);
  if (scenario === 'error') throw new ApiError('Không lưu được (dữ liệu mô phỏng). Vui lòng thử lại.', 503, 'MOCK_ERROR');
  return clone(run());
}

let seq = 1000;
export const mockId = (prefix: string) => `${prefix}-${++seq}`;

export const isoMinutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
export const isoInHours = (hours: number) => new Date(Date.now() + hours * 3_600_000).toISOString();
export const isoInDays = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString();
