/**
 * Địa chỉ 4 dịch vụ backend. Đặt trong apps/mobile/.env (xem .env.example).
 * Chế độ mock bật khi EXPO_PUBLIC_USE_MOCK=1 hoặc chưa cấu hình API — để duyệt UI
 * trên Expo Go mà không cần chạy backend.
 */
const env = process.env;

function trimSlash(value: string | undefined, fallback: string): string {
  return (value && value.trim() ? value.trim() : fallback).replace(/\/+$/, '');
}

export const config = {
  apiUrl: trimSlash(env.EXPO_PUBLIC_API_URL, 'http://10.0.2.2:4000/api'),
  collabUrl: trimSlash(env.EXPO_PUBLIC_COLLAB_URL, 'http://10.0.2.2:5002'),
  analyticsUrl: trimSlash(env.EXPO_PUBLIC_ANALYTICS_URL, 'http://10.0.2.2:5003/api/analytics'),
  aiUrl: trimSlash(env.EXPO_PUBLIC_AI_URL, 'http://10.0.2.2:8000/api/ai'),
  useMock: env.EXPO_PUBLIC_USE_MOCK === '1' || !env.EXPO_PUBLIC_API_URL,
};

/** Origin của collab-service cho Socket.IO và REST (`/api/...`). */
export const collabApiUrl = `${config.collabUrl}/api`;
